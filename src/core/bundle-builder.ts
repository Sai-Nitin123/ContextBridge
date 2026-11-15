import { Conversation, Message } from '../types/conversation';
import { ContextBundle, ExportMode } from '../types/bundle';
import { MessageNormalizer } from './normalizer';
import { ContextEngine } from './context-engine';
import { ContinuationEngine } from './continuation-engine';
import { SecretRedactor } from '../security/redactor';

export interface BundleBuilderOptions {
  exportMode?: ExportMode;
  maxRecentMessages?: number;
  generatorVersion?: string;
  sourceUrl?: string;
  model?: string;
  redactSecrets?: boolean;
}

export class BundleBuilder {
  private static readonly DEFAULT_GENERATOR_VERSION = '0.1.0';
  private static readonly DEFAULT_MAX_RECENT_SMART = 8;

  /**
   * Builds a finalized ContextBundle from a conversation.
   */
  static build(
    rawConversation: Conversation,
    options: BundleBuilderOptions = {}
  ): ContextBundle {
    const exportMode: ExportMode = options.exportMode || 'full';
    const generatorVersion = options.generatorVersion || this.DEFAULT_GENERATOR_VERSION;
    const maxRecent = options.maxRecentMessages || this.DEFAULT_MAX_RECENT_SMART;
    const shouldRedact = options.redactSecrets !== false;

    // 1. Normalize conversation messages
    const normalizedMessages = MessageNormalizer.normalize(rawConversation.messages);
    const normalizedConversation: Conversation = {
      ...rawConversation,
      messages: normalizedMessages,
    };

    // 2. Extract high-level structured context
    const contextSummary = ContextEngine.extractContextSummary(normalizedConversation);

    // 3. Select messages according to export mode (Smart vs Full)
    let exportMessages =
      exportMode === 'smart'
        ? this.selectSmartMessages(normalizedMessages, maxRecent)
        : normalizedMessages;

    // 4. Scan & Redact Secrets if enabled
    let securityMetadata = undefined;
    if (shouldRedact) {
      const redaction = SecretRedactor.redactMessages(exportMessages);
      exportMessages = redaction.result;
      securityMetadata = redaction.security;
    }

    // 5. Generate secured continuation with anti-prompt-injection fences
    const continuation = ContinuationEngine.generate({
      conversation: { ...normalizedConversation, messages: exportMessages },
      context: contextSummary,
      style: options.exportMode === 'smart' ? 'standard' : 'detailed',
    });

    const bundleId = this.generateBundleId();
    const now = new Date().toISOString();



    return {
      format: 'aicx',
      version: '1.0',
      metadata: {
        id: bundleId,
        createdAt: now,
        generator: 'ContextBridge',
        generatorVersion,
        exportMode,
      },
      source: {
        platform: rawConversation.platform,
        model: options.model,
        url: options.sourceUrl || rawConversation.url,
        capturedAt: now,
      },
      conversation: {
        id: rawConversation.id,
        title: rawConversation.title,
        platform: rawConversation.platform,
        messages: exportMessages,
        metadata: {
          title: rawConversation.title,
          platform: rawConversation.platform,
          messageCount: exportMessages.length,
          tokenEstimate: exportMessages.reduce(
            (acc, m) => acc + (m.metadata?.tokensEstimated || 0),
            0
          ),
        },
      },
      context: contextSummary,
      continuation,
      security: securityMetadata,
      integrity: {
        messageCount: exportMessages.length,
      },
    };
  }


  /**
   * Smart message pruning:
   * Keeps the very first user message (project intent) + the last N turns.
   * If total messages <= maxRecent + 1, all messages are preserved.
   */
  private static selectSmartMessages(messages: Message[], maxRecent: number): Message[] {
    if (messages.length <= maxRecent + 1) {
      return messages;
    }

    const firstMsg = messages[0];
    const recentMessages = messages.slice(-maxRecent);

    // If first message is already in recentMessages, just return recent
    if (recentMessages.some((m) => m.id === firstMsg.id)) {
      return recentMessages;
    }

    return [firstMsg, ...recentMessages];
  }

  private static generateBundleId(): string {

    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 8);
    return `aicx_${timestamp}_${random}`;
  }
}
