import { Message, ContentBlock } from '../types/conversation';
import { SecurityMetadata } from '../types/bundle';
import { KNOWN_SECRET_PATTERNS } from './secret-detector';

export interface RedactionResult<T> {
  result: T;
  security: SecurityMetadata;
}

export class SecretRedactor {
  /**
   * Redacts secrets in an arbitrary text string.
   */
  static redactText(text: string): {
    redacted: string;
    detectedCount: number;
    redactedPatterns: string[];
  } {
    if (!text) {
      return { redacted: '', detectedCount: 0, redactedPatterns: [] };
    }

    let redacted = text;
    let detectedCount = 0;
    const matchedPatterns: Set<string> = new Set();

    for (const secretDef of KNOWN_SECRET_PATTERNS) {
      const regex = new RegExp(secretDef.pattern.source, secretDef.pattern.flags);
      if (regex.test(redacted)) {
        // Reset regex state after test
        regex.lastIndex = 0;
        const matches = redacted.match(regex);
        if (matches) {
          detectedCount += matches.length;
          matchedPatterns.add(secretDef.name);
          redacted = redacted.replace(regex, secretDef.mask);
        }
      }
    }

    return {
      redacted,
      detectedCount,
      redactedPatterns: Array.from(matchedPatterns),
    };
  }

  /**
   * Redacts secrets across an array of messages and returns updated messages
   * with complete SecurityMetadata.
   */
  static redactMessages(messages: Message[]): RedactionResult<Message[]> {
    let totalDetected = 0;
    const allPatterns: Set<string> = new Set();

    const redactedMessages: Message[] = messages.map((msg) => {
      const newBlocks: ContentBlock[] = msg.content.map((block) => {
        const { redacted, detectedCount, redactedPatterns } = this.redactText(block.text);
        if (detectedCount > 0) {
          totalDetected += detectedCount;
          redactedPatterns.forEach((p) => allPatterns.add(p));
        }
        return {
          ...block,
          text: redacted,
        };
      });

      const rawText = newBlocks.map((b) => b.text).join('\n');

      return {
        ...msg,
        content: newBlocks,
        rawText,
      };
    });

    const security: SecurityMetadata = {
      redactionApplied: totalDetected > 0,
      redactedPatterns: Array.from(allPatterns),
      secretsDetectedCount: totalDetected,
      scanTimestamp: new Date().toISOString(),
    };

    return {
      result: redactedMessages,
      security,
    };
  }
}
