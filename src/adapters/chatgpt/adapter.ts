import { BaseAdapter } from '../base/adapter';
import { Conversation, Message, Role } from '../../types/conversation';

export class ChatGPTAdapter extends BaseAdapter {
  readonly id = 'chatgpt';
  readonly name = 'ChatGPT';

  detect(url = window.location.href, doc: Document = document): boolean {
    const isUrlMatch =
      url.includes('chatgpt.com') ||
      url.includes('chat.openai.com') ||
      url.includes('oaistatic.com');
    const hasDomSignatures =
      doc.querySelector('[data-message-author-role]') !== null ||
      doc.querySelector('[data-message-id]') !== null ||
      doc.querySelector('[data-testid^="conversation-turn"]') !== null ||
      doc.querySelector('[data-turn="user"], [data-turn="assistant"]') !== null ||
      doc.querySelector('.agent-turn, .user-turn') !== null ||
      doc.querySelector('#prompt-textarea') !== null;

    return isUrlMatch || hasDomSignatures;
  }

  async getConversation(doc: Document = document): Promise<Conversation> {
    const messages: Message[] = [];

    // Prioritized candidate turn selectors for ChatGPT's evolving DOM
    let turnElements: HTMLElement[] = [];

    // 1. Direct message author role and modern 2024-2026 turn wrappers
    const modernTurns = Array.from(
      doc.querySelectorAll('[data-message-author-role], .agent-turn, .user-turn, [data-message-id]')
    ) as HTMLElement[];

    // Also include 2025/2026 turn containers that may not carry [data-message-author-role] on every turn
    const explicitTurns = Array.from(
      doc.querySelectorAll('[data-testid^="conversation-turn"], [data-turn="user"], [data-turn="assistant"]')
    ) as HTMLElement[];

    if (modernTurns.length > 0) {
      turnElements = [...modernTurns];
      // Add any explicit turn container that does NOT already contain or sit inside a modernTurn
      for (const turn of explicitTurns) {
        const overlapsModern = modernTurns.some(
          (m) => m === turn || turn.contains(m) || m.contains(turn)
        );
        if (!overlapsModern) {
          turnElements.push(turn);
        }
      }
      // Preserve document order if combined (4 = DOCUMENT_POSITION_FOLLOWING, 2 = DOCUMENT_POSITION_PRECEDING)
      if (turnElements.length > modernTurns.length) {
        turnElements.sort((a, b) => {
          const pos = a.compareDocumentPosition(b);
          if (pos & 4) return -1;
          if (pos & 2) return 1;
          return 0;
        });
      }
    }

    // 2. Official conversation-turn container articles
    if (turnElements.length === 0) {
      const turns = Array.from(
        doc.querySelectorAll('article, [data-testid^="conversation-turn"], [data-turn], div[class*="conversation-turn"]')
      ) as HTMLElement[];
      if (turns.length > 0) {
        turnElements = turns;
      }
    }

    // 3. Fallback: message rows and bubbles
    if (turnElements.length === 0) {
      turnElements = Array.from(
        doc.querySelectorAll('.text-message, .markdown, div[class*="text-message"], div[class*="conversation-turn"]')
      ) as HTMLElement[];
    }

    // Deduplicate nested elements
    const deduplicated = turnElements.filter((el) => {
      return !turnElements.some((other) => other !== el && other.contains(el));
    });

    let index = 0;
    for (const el of deduplicated) {
      const role = this.detectRole(el);
      const contentContainer = this.findContentContainer(el);
      let blocks = this.extractContentBlocks(contentContainer);

      if (blocks.length === 0) {
        const text = (contentContainer.textContent || el.textContent || '').trim();
        if (text) {
          blocks = [{ type: 'text', text }];
        }
      }

      if (blocks.length > 0) {
        messages.push(this.createMessage(`chatgpt_msg_${++index}`, role, blocks));
      }
    }

    const title = this.extractTitle(doc, messages);
    const currentUrl = doc.defaultView?.location.href || doc.URL || '';

    return {
      id: this.extractConversationId(currentUrl),
      title,
      platform: 'chatgpt',
      url: currentUrl || undefined,
      messages,
      metadata: {
        title,
        platform: 'chatgpt',
        messageCount: messages.length,
      },
    };
  }

  async injectPrompt(prompt: string, doc: Document = document): Promise<boolean> {
    const view = doc.defaultView || window;
    const composer =
      (doc.querySelector('#prompt-textarea') as HTMLElement | null) ||
      (doc.querySelector('textarea[data-id="root"]') as HTMLElement | null) ||
      (doc.querySelector('div[contenteditable="true"]') as HTMLElement | null) ||
      (doc.querySelector('textarea') as HTMLElement | null);

    if (!composer) return false;

    try {
      composer.focus();
    } catch {
      // Ignore if focus fails in non-interactive environment
    }

    // 1. If composer is a standard textarea
    if (composer.tagName.toLowerCase() === 'textarea') {
      return this.dispatchInput(composer, prompt, doc);
    }

    // 2. For ChatGPT's contenteditable Lexical editor:
    // Step A: Focus and select existing contents
    try {
      const selection = view.getSelection();
      if (selection) {
        selection.removeAllRanges();
        const range = doc.createRange();
        range.selectNodeContents(composer);
        selection.addRange(range);
      }
      if (doc.execCommand) {
        doc.execCommand('delete', false);
      }
    } catch {
      // Ignore
    }

    // Step B: Dispatch synthetic paste event with DataTransfer (Meta's Lexical natively handles paste)
    let pasteWorked = false;
    try {
      const dt = new (view.DataTransfer || DataTransfer)();
      dt.setData('text/plain', prompt);
      const pasteEvt = new (view.ClipboardEvent || ClipboardEvent)('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dt,
      });
      // Target either inner paragraph or root composer
      const target = composer.querySelector('p') || composer;
      target.dispatchEvent(pasteEvt);
      if (composer.textContent && composer.textContent.trim().length > 0 && !composer.textContent.includes('Ask ChatGPT')) {
        pasteWorked = true;
      }
    } catch {
      pasteWorked = false;
    }

    // Step C: Line-by-line native execCommand so Lexical / ProseMirror mutation observer registers all blocks
    if (!pasteWorked && doc.execCommand) {
      try {
        const lines = prompt.split('\n');
        for (let i = 0; i < lines.length; i++) {
          if (i > 0) {
            doc.execCommand('insertParagraph', false);
          }
          if (lines[i]) {
            doc.execCommand('insertText', false, lines[i]);
          }
        }
        if (composer.textContent && composer.textContent.trim().length > 0 && !composer.textContent.includes('Ask ChatGPT')) {
          pasteWorked = true;
        }
      } catch {
        pasteWorked = false;
      }
    }

    // Step D: Fallback paragraph injection if execCommand did not populate
    if (!pasteWorked || !composer.textContent?.trim() || composer.textContent.includes('Ask ChatGPT')) {
      composer.innerHTML = '';
      const lines = prompt.split('\n');
      lines.forEach((line) => {
        const p = doc.createElement('p');
        if (!line.trim()) {
          p.innerHTML = '<br>';
        } else {
          p.textContent = line;
        }
        composer.appendChild(p);
      });
    }

    // Step E: Dispatch beforeinput, input, and change events so React/Lexical synchronize
    try {
      const dt = new (view.DataTransfer || DataTransfer)();
      dt.setData('text/plain', prompt);
      const beforeInputEvt = (view.InputEvent && typeof view.InputEvent === 'function')
        ? new view.InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertFromPaste', dataTransfer: dt })
        : new view.Event('beforeinput', { bubbles: true, cancelable: true });
      composer.dispatchEvent(beforeInputEvt);
    } catch {
      // Ignored
    }

    const inputEvt = (view.InputEvent && typeof view.InputEvent === 'function')
      ? new view.InputEvent('input', { bubbles: true, inputType: 'insertText', data: prompt })
      : new view.Event('input', { bubbles: true });
    composer.dispatchEvent(inputEvt);
    composer.dispatchEvent(new view.Event('change', { bubbles: true }));

    // Step F: Activate the Send button by removing disabled attributes
    const activateSendButton = () => {
      const sendButtonSelectors = [
        'button[data-testid="send-button"]',
        'button[data-testid="fruitjuice-send-button"]',
        'button[aria-label*="Send"]',
        'button[aria-label*="Submit"]',
        'form button:last-of-type',
      ];
      for (const sel of sendButtonSelectors) {
        const btn = doc.querySelector(sel) as HTMLButtonElement | null;
        if (btn) {
          btn.disabled = false;
          btn.removeAttribute('disabled');
          btn.classList.remove('opacity-50', 'disabled');
        }
      }
    };

    activateSendButton();
    setTimeout(activateSendButton, 50);
    setTimeout(activateSendButton, 200);

    return true;
  }

  private detectRole(element: HTMLElement): Role {
    const authorRole = element.getAttribute('data-message-author-role');
    if (authorRole === 'user') return 'user';
    if (authorRole === 'assistant') return 'assistant';

    // Check data-turn attribute on element or ancestor turn wrapper
    const dataTurn = element.getAttribute('data-turn') || element.closest('[data-turn]')?.getAttribute('data-turn');
    if (dataTurn === 'user') return 'user';
    if (dataTurn === 'assistant') return 'assistant';

    // Check inner role attributes
    const childRole = element.querySelector('[data-message-author-role]');
    if (childRole) {
      const cr = childRole.getAttribute('data-message-author-role');
      if (cr === 'user' || cr === 'assistant') return cr;
    }

    // Check turn classes on element or parents
    const classList = `${element.className} ${element.parentElement?.className || ''} ${element.parentElement?.parentElement?.className || ''}`.toLowerCase();
    if (classList.includes('user-turn') || classList.includes('is-user')) return 'user';
    if (classList.includes('agent-turn') || classList.includes('is-assistant')) return 'assistant';

    // Check test IDs
    const testId = `${element.getAttribute('data-testid') || ''}`.toLowerCase();
    if (testId.includes('user') || testId.includes('human')) return 'user';
    if (testId.includes('assistant') || testId.includes('agent') || testId.includes('bot')) return 'assistant';

    if (element.querySelector('.markdown') || element.classList.contains('markdown')) {
      return 'assistant';
    }

    if (element.querySelector('.whitespace-pre-wrap') || element.classList.contains('whitespace-pre-wrap')) {
      return 'user';
    }

    return 'unknown';
  }

  private findContentContainer(element: HTMLElement): HTMLElement {
    // If element contains attachments or multiple .markdown blocks, keep the full container
    const hasAttachments =
      element.querySelector('[data-testid*="attachment"], [data-testid*="file"], [class*="attachment"], img[alt]:not([class*="avatar"])') !== null;
    const markdownBlocks = element.querySelectorAll('.markdown');

    if (hasAttachments || markdownBlocks.length > 1) {
      const roleContainer = element.querySelector('[data-message-author-role]') as HTMLElement | null;
      return roleContainer || element;
    }

    if (markdownBlocks.length === 1) {
      return markdownBlocks[0] as HTMLElement;
    }

    const userText = element.querySelector('.whitespace-pre-wrap') as HTMLElement | null;
    if (userText) return userText;

    const roleContainer = element.querySelector('[data-message-author-role]') as HTMLElement | null;
    if (roleContainer) return roleContainer;

    const msgIdContainer = element.querySelector('[data-message-id]') as HTMLElement | null;
    if (msgIdContainer) return msgIdContainer;

    return element;
  }

  private extractTitle(doc: Document, messages: Message[] = []): string {
    // 1. Try top header title dropdown
    const headerTitleBtn = doc.querySelector('header button h1, header h1, [data-testid*="conversation-title"]');
    if (headerTitleBtn?.textContent?.trim()) {
      return headerTitleBtn.textContent.trim();
    }

    // 2. Try navigation sidebar active chat title
    const activeNavTitle = doc.querySelector('nav li[data-active="true"] a, nav .bg-token-sidebar-surface-secondary, nav a[class*="selected"]');
    if (activeNavTitle?.textContent?.trim()) {
      return activeNavTitle.textContent.trim();
    }

    // 3. Try document title
    const docTitle = this.extractDocumentTitle(doc, '');
    if (docTitle && docTitle !== 'ChatGPT' && docTitle !== 'New chat') {
      return docTitle;
    }

    // 4. Fallback to first user message snippet
    const firstUserMsg = messages.find((m) => m.role === 'user');
    if (firstUserMsg && firstUserMsg.rawText) {
      const firstLine = firstUserMsg.rawText.split('\n')[0].trim();
      if (firstLine.length > 5) {
        return firstLine.slice(0, 40);
      }
    }

    return 'ChatGPT Conversation';
  }

  private extractConversationId(url: string): string | undefined {
    // Matches /c/UUID or direct /UUID or /g/g-xxx/c/UUID
    const match = url.match(/(?:\/c\/|\/)([a-f0-9-]{36}|[a-zA-Z0-9_-]{12,})/);
    return match ? match[1] : undefined;
  }
}
