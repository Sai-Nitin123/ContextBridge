import { BaseAdapter } from '../base/adapter';
import { Conversation, Message, Role } from '../../types/conversation';

export class GeminiAdapter extends BaseAdapter {
  readonly id = 'gemini';
  readonly name = 'Google Gemini';

  detect(url = window.location.href, doc: Document = document): boolean {
    const isUrlMatch = url.includes('gemini.google.com');
    const hasDomSignatures =
      doc.querySelector('user-query') !== null ||
      doc.querySelector('model-response') !== null ||
      doc.querySelector('.query-content') !== null;

    return isUrlMatch || hasDomSignatures;
  }

  async getConversation(doc: Document = document): Promise<Conversation> {
    const messages: Message[] = [];

    const turnElements = Array.from(
      doc.querySelectorAll('user-query, model-response, .query-content, .response-content')
    ) as HTMLElement[];

    let index = 0;
    for (const el of turnElements) {
      const role = this.detectRole(el);
      const blocks = this.extractContentBlocks(el);

      if (blocks.length > 0) {
        messages.push(this.createMessage(`gemini_msg_${++index}`, role, blocks));
      }
    }

    const title = this.extractTitle(doc);

    return {
      title,
      platform: 'gemini',
      url: doc.defaultView?.location.href,
      messages,
      metadata: {
        title,
        platform: 'gemini',
        messageCount: messages.length,
      },
    };
  }

  async injectPrompt(prompt: string, doc: Document = document): Promise<boolean> {
    const composer =
      (doc.querySelector('div.ql-editor[contenteditable="true"]') as HTMLElement | null) ||
      (doc.querySelector('div[contenteditable="true"]') as HTMLElement | null) ||
      (doc.querySelector('rich-textarea textarea') as HTMLElement | null) ||
      (doc.querySelector('textarea') as HTMLElement | null);

    if (!composer) return false;
    return this.dispatchInput(composer, prompt, doc);
  }

  private detectRole(element: HTMLElement): Role {
    const tagName = element.tagName.toLowerCase();
    if (tagName === 'user-query' || element.classList.contains('query-content')) {
      return 'user';
    }
    if (tagName === 'model-response' || element.classList.contains('response-content')) {
      return 'assistant';
    }
    return 'unknown';
  }

  private extractTitle(doc: Document): string {
    return this.extractDocumentTitle(doc, 'Gemini Conversation');
  }
}
