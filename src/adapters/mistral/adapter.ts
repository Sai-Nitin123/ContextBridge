import { BaseAdapter } from '../base/adapter';
import { Conversation, Message, Role } from '../../types/conversation';

/**
 * Adapter for Mistral Le Chat (chat.mistral.ai)
 */
export class MistralAdapter extends BaseAdapter {
  readonly id = 'mistral';
  readonly name = 'Mistral Le Chat';

  detect(url = window.location.href, doc: Document = document): boolean {
    const isUrlMatch = url.includes('mistral.ai');
    const hasDomSignatures =
      doc.querySelector('[data-testid="chat-container"]') !== null ||
      doc.querySelector('textarea[placeholder*="Mistral"]') !== null;

    return isUrlMatch || hasDomSignatures;
  }

  async getConversation(doc: Document = document): Promise<Conversation> {
    const messages: Message[] = [];

    const turns = Array.from(
      doc.querySelectorAll('[data-testid*="message"], div[class*="chat-message"], div[class*="bubble"]')
    ) as HTMLElement[];

    let index = 0;
    for (const el of turns) {
      const role = this.detectRole(el);
      const blocks = this.extractContentBlocks(el);

      if (blocks.length > 0) {
        messages.push(this.createMessage(`mistral_msg_${++index}`, role, blocks));
      }
    }

    const title = this.extractDocumentTitle(doc, 'Mistral Chat');

    return {
      title,
      platform: 'mistral',
      url: doc.defaultView?.location.href,
      messages,
      metadata: {
        title,
        platform: 'mistral',
        messageCount: messages.length,
      },
    };
  }

  async injectPrompt(prompt: string, doc: Document = document): Promise<boolean> {
    const composer =
      (doc.querySelector('textarea[placeholder*="Mistral"]') as HTMLElement | null) ||
      (doc.querySelector('textarea') as HTMLElement | null) ||
      (doc.querySelector('div[contenteditable="true"]') as HTMLElement | null);

    if (!composer) return false;
    return this.dispatchInput(composer, prompt, doc);
  }

  private detectRole(element: HTMLElement): Role {
    const raw = `${element.className} ${element.getAttribute('data-testid') || ''}`.toLowerCase();
    if (raw.includes('user') || raw.includes('human')) return 'user';
    if (raw.includes('assistant') || raw.includes('bot') || raw.includes('mistral')) return 'assistant';
    return 'unknown';
  }
}
