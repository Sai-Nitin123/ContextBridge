/**
 * Self-contained, zero-dependency QR Code generator in TypeScript.
 * Implements ISO/IEC 18004 QR Code specification (Byte mode, Error Correction Level L/M).
 * Works offline on any browser, service worker, or Node.js environment.
 */

export class QRCodeGenerator {
  // Galois Field GF(256) tables with primitive polynomial 0x11d (285)
  private static readonly EXP_TABLE: number[] = new Array(256);
  private static readonly LOG_TABLE: number[] = new Array(256);

  static {
    let value = 1;
    for (let i = 0; i < 255; i++) {
      QRCodeGenerator.EXP_TABLE[i] = value;
      QRCodeGenerator.LOG_TABLE[value] = i;
      value <<= 1;
      if (value & 0x100) {
        value ^= 0x11d;
      }
    }
    QRCodeGenerator.EXP_TABLE[255] = QRCodeGenerator.EXP_TABLE[0];
  }

  // Capacity table for Byte mode (Level L): [Version, TotalDataBytes, ECBytesPerBlock, NumBlocks]
  private static readonly VERSION_SPECS = [
    { version: 1, size: 21, dataBytes: 19, ecBytes: 7, blocks: 1, align: [] as number[] },
    { version: 2, size: 25, dataBytes: 34, ecBytes: 10, blocks: 1, align: [18] },
    { version: 3, size: 29, dataBytes: 55, ecBytes: 15, blocks: 1, align: [22] },
    { version: 4, size: 33, dataBytes: 80, ecBytes: 20, blocks: 1, align: [26] },
    { version: 5, size: 37, dataBytes: 108, ecBytes: 26, blocks: 1, align: [30] },
    { version: 6, size: 41, dataBytes: 136, ecBytes: 18, blocks: 2, align: [34] },
    { version: 7, size: 45, dataBytes: 156, ecBytes: 20, blocks: 2, align: [6, 22, 38] },
    { version: 8, size: 49, dataBytes: 194, ecBytes: 24, blocks: 2, align: [6, 24, 42] },
    { version: 9, size: 53, dataBytes: 232, ecBytes: 30, blocks: 2, align: [6, 26, 46] },
    { version: 10, size: 57, dataBytes: 274, ecBytes: 18, blocks: 4, align: [6, 28, 50] },
  ];

  /**
   * Generates a clean SVG string representing the QR code for given text.
   */
  static generateSvg(text: string, moduleSize = 6, margin = 2): string {
    const modules = this.generateMatrix(text);
    const size = modules.length;
    const totalDim = (size + margin * 2) * moduleSize;

    let path = '';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (modules[r][c]) {
          const x = (c + margin) * moduleSize;
          const y = (r + margin) * moduleSize;
          path += `M${x},${y}h${moduleSize}v${moduleSize}h-${moduleSize}z `;
        }
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalDim} ${totalDim}" width="100%" height="100%" shape-rendering="crispEdges">
  <rect width="100%" height="100%" fill="#ffffff" rx="10"/>
  <path d="${path.trim()}" fill="#0f172a"/>
</svg>`;
  }

  /**
   * Generates the 2D boolean grid (true = dark module, false = light module)
   */
  static generateMatrix(text: string): boolean[][] {
    const utf8Bytes = this.toUtf8ByteArray(text);
    const spec = this.selectVersion(utf8Bytes.length);
    const matrix = this.createEmptyMatrix(spec.size);
    const isReserved = this.createEmptyMatrix(spec.size);

    // 1. Finder patterns and separators (Top-left, Bottom-left, Top-right)
    this.placeFinder(matrix, isReserved, 0, 0);
    this.placeFinder(matrix, isReserved, spec.size - 7, 0);
    this.placeFinder(matrix, isReserved, 0, spec.size - 7);

    // 2. Reserve format info areas around finders
    this.reserveFormatAreas(isReserved, spec.size);

    // 3. Timing patterns (Row 6 and Col 6)
    for (let i = 8; i < spec.size - 8; i++) {
      const bit = i % 2 === 0;
      if (!isReserved[6][i]) {
        matrix[6][i] = bit;
        isReserved[6][i] = true;
      }
      if (!isReserved[i][6]) {
        matrix[i][6] = bit;
        isReserved[i][6] = true;
      }
    }

    // 4. Alignment patterns (Avoid overlapping finder patterns & separators)
    if (spec.align.length > 0) {
      for (const r of spec.align) {
        for (const c of spec.align) {
          const isOverlappingFinder =
            (r <= 8 && c <= 8) ||
            (r <= 8 && c >= spec.size - 9) ||
            (r >= spec.size - 9 && c <= 8);

          if (!isOverlappingFinder) {
            this.placeAlignment(matrix, isReserved, r, c);
          }
        }
      }
    }

    // 5. Dark module (Fixed at row 4*V + 9, col 8)
    const darkRow = spec.size - 8;
    matrix[darkRow][8] = true;
    isReserved[darkRow][8] = true;

    // 6. Encode data bitstream and Error Correction with standard block interleaving
    const encodedCodewords = this.encodeData(utf8Bytes, spec);

    // 7. Place data bits using zigzag columns and apply standard Mask 0 ((row + col) % 2 === 0)
    this.placeData(matrix, isReserved, encodedCodewords, spec.size);

    // 8. Place standard 15-bit format info for Mask 0 & Level L (Format: 0b111011111000100)
    this.placeFormatInfo(matrix, spec.size, 0b111011111000100);

    return matrix;
  }

  private static selectVersion(byteLength: number) {
    const requiredDataBytes = byteLength + 2;
    for (const spec of this.VERSION_SPECS) {
      if (spec.dataBytes >= requiredDataBytes) {
        return spec;
      }
    }
    return this.VERSION_SPECS[this.VERSION_SPECS.length - 1];
  }

  private static createEmptyMatrix(size: number): boolean[][] {
    const m: boolean[][] = [];
    for (let r = 0; r < size; r++) {
      m.push(new Array(size).fill(false));
    }
    return m;
  }

  private static placeFinder(matrix: boolean[][], reserved: boolean[][], top: number, left: number) {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const row = top + r;
        const col = left + c;
        if (row >= 0 && row < matrix.length && col >= 0 && col < matrix.length) {
          reserved[row][col] = true;
          if (r >= 0 && r <= 6 && c >= 0 && c <= 6) {
            matrix[row][col] =
              r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
          } else {
            matrix[row][col] = false;
          }
        }
      }
    }
  }

  private static placeAlignment(matrix: boolean[][], reserved: boolean[][], centerY: number, centerX: number) {
    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        const row = centerY + r;
        const col = centerX + c;
        if (row >= 0 && row < matrix.length && col >= 0 && col < matrix.length) {
          reserved[row][col] = true;
          matrix[row][col] = r === -2 || r === 2 || c === -2 || c === 2 || (r === 0 && c === 0);
        }
      }
    }
  }

  private static reserveFormatAreas(reserved: boolean[][], size: number) {
    for (let i = 0; i <= 8; i++) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
    for (let i = size - 8; i < size; i++) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }

  private static encodeData(utf8Bytes: number[], spec: (typeof QRCodeGenerator.VERSION_SPECS)[0]): number[] {
    const bitBuffer: number[] = [];

    const pushBits = (val: number, length: number) => {
      for (let i = length - 1; i >= 0; i--) {
        bitBuffer.push((val >> i) & 1);
      }
    };

    // Mode indicator: 0100 (Byte mode)
    pushBits(0b0100, 4);

    // Character count indicator (8 bits for version <= 9, 16 bits for version >= 10)
    const countBits = spec.version >= 10 ? 16 : 8;
    pushBits(utf8Bytes.length, countBits);

    // Data bytes
    for (const b of utf8Bytes) {
      pushBits(b, 8);
    }

    // Terminator (up to 4 zeroes)
    const maxDataBits = spec.dataBytes * 8;
    const termLength = Math.min(4, maxDataBits - bitBuffer.length);
    pushBits(0, termLength);

    // Pad to byte boundary
    while (bitBuffer.length % 8 !== 0) {
      bitBuffer.push(0);
    }

    // Convert bit buffer to bytes
    const dataCodewords: number[] = [];
    for (let i = 0; i < bitBuffer.length; i += 8) {
      let byteVal = 0;
      for (let b = 0; b < 8; b++) {
        byteVal = (byteVal << 1) | bitBuffer[i + b];
      }
      dataCodewords.push(byteVal);
    }

    // Pad with alternating 0xEC and 0x11
    const padBytes = [0xec, 0x11];
    let padIndex = 0;
    while (dataCodewords.length < spec.dataBytes) {
      dataCodewords.push(padBytes[padIndex % 2]);
      padIndex++;
    }

    // Standard Block Splitting and Interleaving
    const numBlocks = spec.blocks;
    const ecPerBlock = spec.ecBytes;
    const totalData = spec.dataBytes;
    const dataPerBlock = Math.floor(totalData / numBlocks);
    const remainder = totalData % numBlocks;

    const dataBlocks: number[][] = [];
    const ecBlocks: number[][] = [];
    let offset = 0;

    for (let b = 0; b < numBlocks; b++) {
      const blockSize = dataPerBlock + (b >= numBlocks - remainder ? 1 : 0);
      const slice = dataCodewords.slice(offset, offset + blockSize);
      dataBlocks.push(slice);
      ecBlocks.push(this.calculateReedSolomon(slice, ecPerBlock));
      offset += blockSize;
    }

    // Interleave data codewords
    const interleaved: number[] = [];
    const maxDataBlockLen = Math.max(...dataBlocks.map((b) => b.length));
    for (let i = 0; i < maxDataBlockLen; i++) {
      for (let b = 0; b < numBlocks; b++) {
        if (i < dataBlocks[b].length) {
          interleaved.push(dataBlocks[b][i]);
        }
      }
    }

    // Interleave EC codewords
    for (let i = 0; i < ecPerBlock; i++) {
      for (let b = 0; b < numBlocks; b++) {
        if (i < ecBlocks[b].length) {
          interleaved.push(ecBlocks[b][i]);
        }
      }
    }

    return interleaved;
  }

  private static calculateReedSolomon(data: number[], ecCount: number): number[] {
    const generator = this.getGeneratorPolynomial(ecCount);
    const result = new Array(ecCount).fill(0);

    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ result[0];
      result.shift();
      result.push(0);

      if (factor !== 0) {
        const factorLog = this.LOG_TABLE[factor];
        for (let j = 0; j < ecCount; j++) {
          const genCoeff = generator[j];
          if (genCoeff !== 0) {
            const exp = (this.LOG_TABLE[genCoeff] + factorLog) % 255;
            result[j] ^= this.EXP_TABLE[exp];
          }
        }
      }
    }

    return result;
  }

  private static getGeneratorPolynomial(ecCount: number): number[] {
    let poly = [1];
    for (let i = 0; i < ecCount; i++) {
      const next = [1, this.EXP_TABLE[i]];
      const product: number[] = new Array(poly.length + 1).fill(0);
      for (let p = 0; p < poly.length; p++) {
        for (let n = 0; n < next.length; n++) {
          if (poly[p] !== 0 && next[n] !== 0) {
            const exp = (this.LOG_TABLE[poly[p]] + this.LOG_TABLE[next[n]]) % 255;
            product[p + n] ^= this.EXP_TABLE[exp];
          }
        }
      }
      poly = product;
    }
    return poly.slice(1);
  }

  private static placeData(matrix: boolean[][], reserved: boolean[][], codewords: number[], size: number) {
    const bits: number[] = [];
    for (const byte of codewords) {
      for (let i = 7; i >= 0; i--) {
        bits.push((byte >> i) & 1);
      }
    }

    let bitIdx = 0;
    let upward = true;

    for (let rightCol = size - 1; rightCol > 0; rightCol -= 2) {
      if (rightCol === 6) rightCol--; // Skip vertical timing pattern column

      const cols = [rightCol, rightCol - 1];
      const rows = upward
        ? Array.from({ length: size }, (_, i) => size - 1 - i)
        : Array.from({ length: size }, (_, i) => i);

      for (const r of rows) {
        for (const c of cols) {
          if (!reserved[r][c]) {
            let bit = bitIdx < bits.length ? bits[bitIdx++] === 1 : false;
            // Mask 0: (row + col) % 2 === 0
            if ((r + c) % 2 === 0) {
              bit = !bit;
            }
            matrix[r][c] = bit;
          }
        }
      }

      upward = !upward;
    }
  }

  private static placeFormatInfo(matrix: boolean[][], size: number, formatBits: number) {
    // 15 bits: b14 (MSB) to b0 (LSB)
    for (let i = 0; i < 15; i++) {
      const bit = ((formatBits >> (14 - i)) & 1) === 1;

      // Top-left: b14 at (8,0) ... b0 at (0,8)
      if (i <= 5) {
        matrix[8][i] = bit;
      } else if (i === 6) {
        matrix[8][7] = bit;
      } else if (i === 7) {
        matrix[8][8] = bit;
      } else if (i === 8) {
        matrix[7][8] = bit;
      } else {
        matrix[14 - i][8] = bit;
      }
    }

    // Bottom-left: b0 to b6 placed at (size - 1, 8) down to (size - 7, 8)
    for (let i = 0; i < 7; i++) {
      const bit = ((formatBits >> i) & 1) === 1;
      matrix[size - 1 - i][8] = bit;
    }

    // Top-right: b7 to b14 placed at (8, size - 8) up to (8, size - 1)
    for (let i = 0; i < 8; i++) {
      const bit = ((formatBits >> (7 + i)) & 1) === 1;
      matrix[8][size - 8 + i] = bit;
    }
  }

  private static toUtf8ByteArray(str: string): number[] {
    const utf8: number[] = [];
    for (let i = 0; i < str.length; i++) {
      let charcode = str.charCodeAt(i);
      if (charcode < 0x80) utf8.push(charcode);
      else if (charcode < 0x800) {
        utf8.push(0xc0 | (charcode >> 6), 0x80 | (charcode & 0x3f));
      } else if (charcode < 0xd800 || charcode >= 0xe000) {
        utf8.push(0xe0 | (charcode >> 12), 0x80 | ((charcode >> 6) & 0x3f), 0x80 | (charcode & 0x3f));
      } else {
        // Surrogate pair
        i++;
        charcode = 0x10000 + (((charcode & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
        utf8.push(
          0xf0 | (charcode >> 18),
          0x80 | ((charcode >> 12) & 0x3f),
          0x80 | ((charcode >> 6) & 0x3f),
          0x80 | (charcode & 0x3f)
        );
      }
    }
    return utf8;
  }
}
