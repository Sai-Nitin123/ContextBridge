import { AIAdapter } from './base/adapter';
import { ChatGPTAdapter } from './chatgpt/adapter';
import { ClaudeAdapter } from './claude/adapter';
import { GeminiAdapter } from './gemini/adapter';
import { DeepSeekAdapter } from './deepseek/adapter';
import { PerplexityAdapter } from './perplexity/adapter';
import { CopilotAdapter } from './copilot/adapter';
import { GrokAdapter } from './grok/adapter';
import { MistralAdapter } from './mistral/adapter';
import { OpenWebUIAdapter } from './openwebui/adapter';
import { GenericChatAdapter } from './generic/adapter';

export * from './base/adapter';
export * from './chatgpt/adapter';
export * from './claude/adapter';
export * from './gemini/adapter';
export * from './deepseek/adapter';
export * from './perplexity/adapter';
export * from './copilot/adapter';
export * from './grok/adapter';
export * from './mistral/adapter';
export * from './openwebui/adapter';
export * from './generic/adapter';

export class AdapterRegistry {
  private adapters: AIAdapter[] = [];
  private fallbackAdapter: AIAdapter;

  constructor() {
    this.adapters = [
      new ChatGPTAdapter(),
      new ClaudeAdapter(),
      new GeminiAdapter(),
      new DeepSeekAdapter(),
      new PerplexityAdapter(),
      new CopilotAdapter(),
      new GrokAdapter(),
      new MistralAdapter(),
      new OpenWebUIAdapter(),
    ];
    this.fallbackAdapter = new GenericChatAdapter();
  }

  /**
   * Register a custom adapter with high priority.
   */
  register(adapter: AIAdapter): void {
    this.adapters.unshift(adapter);
  }

  /**
   * Finds the most appropriate adapter for the given URL and document context.
   */
  findAdapter(url?: string, doc?: Document): AIAdapter {
    for (const adapter of this.adapters) {
      if (adapter.detect(url, doc)) {
        return adapter;
      }
    }
    return this.fallbackAdapter;
  }

  /**
   * Returns all registered adapters.
   */
  getAll(): AIAdapter[] {
    return [...this.adapters, this.fallbackAdapter];
  }
}

export const registry = new AdapterRegistry();

/**
 * Convenience method to quickly resolve an adapter for the current page.
 */
export function getAdapterForCurrentPage(url?: string, doc?: Document): AIAdapter {
  return registry.findAdapter(url, doc);
}
