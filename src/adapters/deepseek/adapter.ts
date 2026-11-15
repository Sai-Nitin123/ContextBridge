import { BaseAdapter } from '../base/adapter';
import { Conversation, Message, Role } from '../../types/conversation';

/**
 * Adapter for DeepSeek AI Chat (chat.deepseek.com)
 */
export class DeepSeekAdapter extends BaseAdapter {
  readonly id = 'deepseek';
  readonly name = 'DeepSeek';

  detect(url = window.location.href, doc: Document = document): boolean {
    const isUrlMatch = url.includes('deepseek.com');
    const hasDomSignatures =
      doc.querySelector('.ds-markdown') !== null ||
      doc.querySelector('#chat-input') !== null ||
      doc.querySelector('[class*="ds-message"]') !== null;

    return isUrlMatch || hasDomSignatures;
  }

  async getConversation(doc: Document = document): Promise<Conversation> {
    const messages: Message[] = [];

    // DeepSeek message turn selectors
    const turnElements = Array.from(
      doc.querySelectorAll('[class*="chat-message"], [class*="ds-message"], div[class*="message-bubble"]')
    ) as HTMLElement[];

    // Fallback: look for markdown blocks or role tags
    const targetElements =
      turnElements.length > 0
        ? turnElements
        : (Array.from(doc.querySelectorAll('.ds-markdown, [class*="userMessage"]')) as HTMLElement[]);

    let index = 0;
    for (const el of targetElements) {
      const role = this.detectRole(el);
      const blocks = this.extractContentBlocks(el);

      if (blocks.length > 0) {
        messages.push(this.createMessage(`deepseek_msg_${++index}`, role, blocks));
      }
    }

    const title = this.extractDocumentTitle(doc, 'DeepSeek Chat');

    return {
      title,
      platform: 'deepseek',
      url: doc.defaultView?.location.href,
      messages,
      metadata: {
        title,
        platform: 'deepseek',
        messageCount: messages.length,
      },
    };
  }

  async injectPrompt(prompt: string, doc: Document = document): Promise<boolean> {
    const composer =
      (doc.querySelector('#chat-input') as HTMLElement | null) ||
      (doc.querySelector('textarea[placeholder*="DeepSeek"]') as HTMLElement | null) ||
      (doc.querySelector('textarea') as HTMLElement | null) ||
      (doc.querySelector('div[contenteditable="true"]') as HTMLElement | null);

    if (!composer) return false;
    return this.dispatchInput(composer, prompt, doc);
  }

  private detectRole(element: HTMLElement): Role {
    const className = element.className || '';
    const testId = element.getAttribute('data-testid') || '';
    const raw = `${className} ${testId}`.toLowerCase();

    if (raw.includes('user') || raw.includes('human')) return 'user';
    if (raw.includes('assistant') || raw.includes('bot') || raw.includes('ds-markdown') || raw.includes('ai')) return 'assistant';

    return 'unknown';
  }
}
