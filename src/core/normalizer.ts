import { Message, ContentBlock } from '../types/conversation';

/**
 * Message normalizer that cleans up whitespace, normalizes newlines,
 * removes redundant UI fragments, and deduplicates consecutive duplicate messages.
 */
export class MessageNormalizer {
  /**
   * Normalizes an array of messages.
   */
  static normalize(messages: Message[]): Message[] {
    const cleaned: Message[] = [];

    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      const normalizedBlocks = this.normalizeBlocks(msg.content);

      if (normalizedBlocks.length === 0) continue;

      const rawText = normalizedBlocks.map((b) => b.text).join('\n').trim();
      if (!rawText) continue;

      // Skip exact duplicate of previous message if from same role (e.g. repeated click/retry)
      const prev = cleaned[cleaned.length - 1];
      if (prev && prev.role === msg.role && prev.rawText === rawText) {
        continue;
      }

      cleaned.push({
        ...msg,
        content: normalizedBlocks,
        rawText,
        metadata: {
          ...msg.metadata,
          tokensEstimated: this.estimateTokens(rawText),
        },
      });
    }

    return cleaned;
  }

  private static normalizeBlocks(blocks: ContentBlock[]): ContentBlock[] {
    return blocks
      .map((block) => {
        if (block.type === 'code') {
          return {
            ...block,
            text: block.text.replace(/\r\n/g, '\n').trim(),
            language: block.language?.toLowerCase().trim() || undefined,
          };
        }

        // Clean regular text: collapse spaces, strip line-end spaces, collapse extra newlines
        const cleanedText = block.text
          .replace(/\r\n/g, '\n')
          .replace(/[ \t]+/g, ' ')
          .replace(/[ \t]*\n[ \t]*/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim();


        return {
          ...block,
          text: cleanedText,
        };
      })
      .filter((block) => block.text.length > 0);
  }

  /**
   * Fast rule-of-thumb token estimator (approx 4 chars per token).
   */
  static estimateTokens(text: string): number {
    if (!text) return 0;
    return Math.ceil(text.length / 4);
  }
}
