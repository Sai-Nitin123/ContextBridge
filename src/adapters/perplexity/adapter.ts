import { BaseAdapter } from '../base/adapter';
import { Conversation, Message, Role } from '../../types/conversation';

/**
 * Adapter for Perplexity AI (perplexity.ai)
 */
export class PerplexityAdapter extends BaseAdapter {
  readonly id = 'perplexity';
  readonly name = 'Perplexity AI';

  detect(url = window.location.href, doc: Document = document): boolean {
    const isUrlMatch = url.includes('perplexity.ai');
    const hasDomSignatures =
      doc.querySelector('[data-testid="thread-title"]') !== null ||
      doc.querySelector('textarea[placeholder*="Ask"]') !== null ||
      doc.querySelector('.font-display') !== null;

    return isUrlMatch || hasDomSignatures;
  }

  async getConversation(doc: Document = document): Promise<Conversation> {
    const messages: Message[] = [];

    // Perplexity query + answer pairs
    const turns = Array.from(
      doc.querySelectorAll('[data-testid="thread-query"], [data-testid="thread-answer"], div[class*="query"], div[class*="prose"]')
    ) as HTMLElement[];

    let index = 0;
    for (const el of turns) {
      const role = this.detectRole(el);
      const blocks = this.extractContentBlocks(el);

      if (blocks.length > 0) {
        messages.push(this.createMessage(`pplx_msg_${++index}`, role, blocks));
      }
    }

    const title = this.extractDocumentTitle(doc, 'Perplexity Thread');

    return {
      title,
      platform: 'perplexity',
      url: doc.defaultView?.location.href,
      messages,
      metadata: {
        title,
        platform: 'perplexity',
        messageCount: messages.length,
      },
    };
  }

  async injectPrompt(prompt: string, doc: Document = document): Promise<boolean> {
    const composer =
      (doc.querySelector('textarea[placeholder*="Ask"]') as HTMLElement | null) ||
      (doc.querySelector('textarea') as HTMLElement | null) ||
      (doc.querySelector('div[contenteditable="true"]') as HTMLElement | null);

    if (!composer) return false;
    return this.dispatchInput(composer, prompt, doc);
  }

  private detectRole(element: HTMLElement): Role {
    const testId = element.getAttribute('data-testid') || '';
    const className = element.className || '';
    const raw = `${testId} ${className}`.toLowerCase();

    if (raw.includes('query') || raw.includes('user') || raw.includes('question')) return 'user';
    if (raw.includes('answer') || raw.includes('prose') || raw.includes('response')) return 'assistant';

    return 'unknown';
  }
}
