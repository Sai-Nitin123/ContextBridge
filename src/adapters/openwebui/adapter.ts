import { BaseAdapter } from '../base/adapter';
import { Conversation, Message, Role } from '../../types/conversation';

/**
 * Adapter for Local AI Web UIs (Open WebUI, LibreChat, Ollama Web, LocalAI)
 */
export class OpenWebUIAdapter extends BaseAdapter {
  readonly id = 'openwebui';
  readonly name = 'Open WebUI / Local AI';

  detect(url = window.location.href, doc: Document = document): boolean {
    const isLocalUrl =
      url.includes('localhost') ||
      url.includes('127.0.0.1') ||
      url.includes(':8080') ||
      url.includes(':3000') ||
      url.includes(':11434');

    const titleLower = (doc.title || '').toLowerCase();
    const isTitleMatch =
      titleLower.includes('open webui') ||
      titleLower.includes('librechat') ||
      titleLower.includes('ollama');

    const hasDomSignatures =
      doc.querySelector('#chat-textarea') !== null ||
      doc.querySelector('#messages-container') !== null ||
      doc.querySelector('[data-testid="chat-message"]') !== null;

    return (isLocalUrl && hasDomSignatures) || isTitleMatch || hasDomSignatures;
  }

  async getConversation(doc: Document = document): Promise<Conversation> {
    const messages: Message[] = [];

    const turns = Array.from(
      doc.querySelectorAll('#messages-container > div, div[id^="message-"], div[class*="chat-message"]')
    ) as HTMLElement[];

    let index = 0;
    for (const el of turns) {
      const role = this.detectRole(el);
      const blocks = this.extractContentBlocks(el);

      if (blocks.length > 0) {
        messages.push(this.createMessage(`local_msg_${++index}`, role, blocks));
      }
    }

    const title = this.extractDocumentTitle(doc, 'Local AI Chat');

    return {
      title,
      platform: 'openwebui',
      url: doc.defaultView?.location.href,
      messages,
      metadata: {
        title,
        platform: 'openwebui',
        messageCount: messages.length,
      },
    };
  }

  async injectPrompt(prompt: string, doc: Document = document): Promise<boolean> {
    const composer =
      (doc.querySelector('#chat-textarea') as HTMLElement | null) ||
      (doc.querySelector('#chat-input') as HTMLElement | null) ||
      (doc.querySelector('textarea') as HTMLElement | null) ||
      (doc.querySelector('div[contenteditable="true"]') as HTMLElement | null);

    if (!composer) return false;
    return this.dispatchInput(composer, prompt, doc);
  }

  private detectRole(element: HTMLElement): Role {
    const raw = `${element.id} ${element.className} ${element.getAttribute('data-role') || ''}`.toLowerCase();
    if (raw.includes('user') || raw.includes('human')) return 'user';
    if (raw.includes('assistant') || raw.includes('bot') || raw.includes('model')) return 'assistant';
    return 'unknown';
  }
}
