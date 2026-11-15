import { describe, it, expect } from 'vitest';
import { QRCodeGenerator } from '../../src/utils/qr';

describe('QRCodeGenerator', () => {
  it('should generate a valid QR matrix with finders and timing patterns', () => {
    const text = 'https://contextbridge.app';
    const matrix = QRCodeGenerator.generateMatrix(text);

    expect(matrix.length).toBeGreaterThanOrEqual(21);
    expect(matrix[0].length).toBe(matrix.length);

    // Verify top-left finder pattern center (row 3, col 3) is true
    expect(matrix[3][3]).toBe(true);
    // Verify top-left finder ring boundary
    expect(matrix[0][0]).toBe(true);
    expect(matrix[0][6]).toBe(true);
    expect(matrix[6][0]).toBe(true);
    expect(matrix[6][6]).toBe(true);
  });

  it('should generate clean SVG output containing svg and path tags', () => {
    const svg = QRCodeGenerator.generateSvg('ContextBridge Portable Context');
    expect(svg).toContain('<svg');
    expect(svg).toContain('viewBox=');
    expect(svg).toContain('<path');
    expect(svg).toContain('</svg>');
  });

  it('should support longer mobile transfer payloads with block interleaving and valid format bits', () => {
    const longPayload = 'https://chatgpt.com/?q=[ContextBridge]%20Resume%20ATS%20Task%20Decisions%20Made';
    const matrix = QRCodeGenerator.generateMatrix(longPayload);

    // Matrix size should scale with content length
    expect(matrix.length).toBeGreaterThanOrEqual(25);
    const size = matrix.length;

    // Verify format info bits consistency between Top-Left and (Bottom-Left + Top-Right)
    const tlBits = [
      matrix[8][0], matrix[8][1], matrix[8][2], matrix[8][3], matrix[8][4], matrix[8][5],
      matrix[8][7], matrix[8][8], matrix[7][8], matrix[5][8], matrix[4][8], matrix[3][8],
      matrix[2][8], matrix[1][8], matrix[0][8]
    ];

    const bl_trBits = [
      matrix[size - 1][8], matrix[size - 2][8], matrix[size - 3][8], matrix[size - 4][8],
      matrix[size - 5][8], matrix[size - 6][8], matrix[size - 7][8],
      matrix[8][size - 8], matrix[8][size - 7], matrix[8][size - 6], matrix[8][size - 5],
      matrix[8][size - 4], matrix[8][size - 3], matrix[8][size - 2], matrix[8][size - 1]
    ];

    // Standard ISO/IEC 18004 requirement: primary and secondary format bits must match
    expect(tlBits).toEqual(bl_trBits.slice().reverse());
  });
});
