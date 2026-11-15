import { BaseAdapter } from '../base/adapter';
import { Conversation, Message, Role } from '../../types/conversation';

/**
 * Adapter for xAI Grok (grok.com, x.com/i/grok)
 */
export class GrokAdapter extends BaseAdapter {
  readonly id = 'grok';
  readonly name = 'xAI Grok';

  detect(url = window.location.href, doc: Document = document): boolean {
    const isUrlMatch = url.includes('grok.com') || url.includes('/i/grok');
    const hasDomSignatures =
      doc.querySelector('[class*="grok"]') !== null ||
      doc.querySelector('textarea[placeholder*="Ask Grok"]') !== null;

    return isUrlMatch || hasDomSignatures;
  }

  async getConversation(doc: Document = document): Promise<Conversation> {
    const messages: Message[] = [];

    const turns = Array.from(
      doc.querySelectorAll('div[class*="message-bubble"], div[class*="chat-turn"], div[data-testid*="message"]')
    ) as HTMLElement[];

    let index = 0;
    for (const el of turns) {
      const role = this.detectRole(el);
      const blocks = this.extractContentBlocks(el);

      if (blocks.length > 0) {
        messages.push(this.createMessage(`grok_msg_${++index}`, role, blocks));
      }
    }

    const title = this.extractDocumentTitle(doc, 'Grok Chat');

    return {
      title,
      platform: 'grok',
      url: doc.defaultView?.location.href,
      messages,
      metadata: {
        title,
        platform: 'grok',
        messageCount: messages.length,
      },
    };
  }

  async injectPrompt(prompt: string, doc: Document = document): Promise<boolean> {
    const composer =
      (doc.querySelector('textarea[placeholder*="Ask Grok"]') as HTMLElement | null) ||
      (doc.querySelector('textarea') as HTMLElement | null) ||
      (doc.querySelector('div[contenteditable="true"]') as HTMLElement | null);

    if (!composer) return false;
    return this.dispatchInput(composer, prompt, doc);
  }

  private detectRole(element: HTMLElement): Role {
    const raw = `${element.className} ${element.getAttribute('data-testid') || ''}`.toLowerCase();
    if (raw.includes('user') || raw.includes('human')) return 'user';
    if (raw.includes('grok') || raw.includes('assistant') || raw.includes('bot')) return 'assistant';
    return 'unknown';
  }
}
