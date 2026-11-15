import { BaseAdapter } from '../base/adapter';
import { Conversation, Message, Role } from '../../types/conversation';

/**
 * Adapter for Microsoft Copilot (copilot.microsoft.com, bing.com/chat)
 */
export class CopilotAdapter extends BaseAdapter {
  readonly id = 'copilot';
  readonly name = 'Microsoft Copilot';

  detect(url = window.location.href, doc: Document = document): boolean {
    const isUrlMatch = url.includes('copilot.microsoft.com') || url.includes('bing.com/chat');
    const hasDomSignatures =
      doc.querySelector('cib-serp') !== null ||
      doc.querySelector('cib-chat-turn') !== null ||
      doc.querySelector('#searchbox') !== null ||
      doc.querySelector('[data-author]') !== null;

    return isUrlMatch || hasDomSignatures;
  }

  async getConversation(doc: Document = document): Promise<Conversation> {
    const messages: Message[] = [];

    const turns = Array.from(
      doc.querySelectorAll('cib-chat-turn, cib-message-group, [data-role], div[class*="message-item"]')
    ) as HTMLElement[];

    let index = 0;
    for (const el of turns) {
      const role = this.detectRole(el);
      const blocks = this.extractContentBlocks(el);

      if (blocks.length > 0) {
        messages.push(this.createMessage(`copilot_msg_${++index}`, role, blocks));
      }
    }

    const title = this.extractDocumentTitle(doc, 'Copilot Session');

    return {
      title,
      platform: 'copilot',
      url: doc.defaultView?.location.href,
      messages,
      metadata: {
        title,
        platform: 'copilot',
        messageCount: messages.length,
      },
    };
  }

  async injectPrompt(prompt: string, doc: Document = document): Promise<boolean> {
    const composer =
      (doc.querySelector('#searchbox') as HTMLElement | null) ||
      (doc.querySelector('textarea[aria-label*="Ask"]') as HTMLElement | null) ||
      (doc.querySelector('textarea') as HTMLElement | null) ||
      (doc.querySelector('div[contenteditable="true"]') as HTMLElement | null);

    if (!composer) return false;
    return this.dispatchInput(composer, prompt, doc);
  }

  private detectRole(element: HTMLElement): Role {
    const source = (
      element.getAttribute('source') ||
      element.getAttribute('data-author') ||
      element.getAttribute('data-role') ||
      element.className ||
      ''
    ).toLowerCase();

    if (source.includes('user') || source.includes('human')) return 'user';
    if (source.includes('bot') || source.includes('assistant') || source.includes('copilot')) return 'assistant';

    return 'unknown';
  }
}
