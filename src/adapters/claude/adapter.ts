import { BaseAdapter } from '../base/adapter';
import { Conversation, Message, Role } from '../../types/conversation';

export class ClaudeAdapter extends BaseAdapter {
  readonly id = 'claude';
  readonly name = 'Claude';

  detect(url = window.location.href, doc: Document = document): boolean {
    const isUrlMatch = url.includes('claude.ai');
    const hasDomSignatures =
      doc.querySelector('[data-testid*="user-message"]') !== null ||
      doc.querySelector('.font-claude-message') !== null ||
      doc.querySelector('[data-testid="chat-message"]') !== null;

    return isUrlMatch || hasDomSignatures;
  }

  async getConversation(doc: Document = document): Promise<Conversation> {
    const messages: Message[] = [];

    // Claude message containers
    const turnElements = Array.from(
      doc.querySelectorAll(
        '[data-testid="user-message"], [data-testid="chat-message"], .font-claude-message, [data-is-streaming]'
      )
    ) as HTMLElement[];

    let index = 0;
    for (const el of turnElements) {
      const role = this.detectRole(el);
      const blocks = this.extractContentBlocks(el);

      if (blocks.length > 0) {
        messages.push(this.createMessage(`claude_msg_${++index}`, role, blocks));
      }
    }

    const title = this.extractTitle(doc);

    return {
      title,
      platform: 'claude',
      url: doc.defaultView?.location.href,
      messages,
      metadata: {
        title,
        platform: 'claude',
        messageCount: messages.length,
      },
    };
  }

  async injectPrompt(prompt: string, doc: Document = document): Promise<boolean> {
    const composer =
      (doc.querySelector('div.ProseMirror[contenteditable="true"]') as HTMLElement | null) ||
      (doc.querySelector('div[contenteditable="true"]') as HTMLElement | null);

    if (!composer) return false;
    return this.dispatchInput(composer, prompt, doc);
  }


  private detectRole(element: HTMLElement): Role {
    const testId = element.getAttribute('data-testid') || '';
    if (testId.includes('user')) return 'user';
    if (testId.includes('assistant') || testId.includes('claude')) return 'assistant';

    const className = element.className || '';
    if (className.includes('user')) return 'user';
    if (className.includes('claude')) return 'assistant';

    return 'unknown';
  }

  private extractTitle(doc: Document): string {
    return this.extractDocumentTitle(doc, 'Claude Conversation');
  }
}
