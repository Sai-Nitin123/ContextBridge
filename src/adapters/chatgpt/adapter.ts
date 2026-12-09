import { BaseAdapter } from '../base/adapter';
import { Conversation, Message, Role } from '../../types/conversation';

function deepQuerySelectorAll(root: Document | ShadowRoot | Element, selector: string): Element[] {
  const results: Element[] = [];
  const elements = root.querySelectorAll(selector);
  results.push(...Array.from(elements));

  // Recursively search Shadow DOM
  const allElements = root.querySelectorAll('*');
  for (const el of Array.from(allElements)) {
    if (el.shadowRoot) {
      results.push(...deepQuerySelectorAll(el.shadowRoot, selector));
    }
  }
  return results;
}

function deepQuerySelector(root: Document | ShadowRoot | Element, selector: string): Element | null {
  const direct = root.querySelector(selector);
  if (direct) return direct;

  const allElements = root.querySelectorAll('*');
  for (const el of Array.from(allElements)) {
    if (el.shadowRoot) {
      const found = deepQuerySelector(el.shadowRoot, selector);
      if (found) return found;
    }
  }
  return null;
}

export class ChatGPTAdapter extends BaseAdapter {
  readonly id = 'chatgpt';
  readonly name = 'ChatGPT';

  detect(url = window.location.href, doc: Document = document): boolean {
    const isUrlMatch =
      url.includes('chatgpt.com') ||
      url.includes('chat.openai.com') ||
      url.includes('oaistatic.com');

    // Check both light DOM and Shadow DOM
    const hasDomSignatures =
      deepQuerySelector(doc, '[data-message-author-role]') !== null ||
      deepQuerySelector(doc, '[data-message-id]') !== null ||
      deepQuerySelector(doc, '[data-testid^="conversation-turn"]') !== null ||
      deepQuerySelector(doc, '[data-turn="user"], [data-turn="assistant"]') !== null ||
      deepQuerySelector(doc, '.agent-turn, .user-turn') !== null ||
      deepQuerySelector(doc, '#prompt-textarea') !== null ||
      deepQuerySelector(doc, 'div[class*="conversation-turn"]') !== null ||
      deepQuerySelector(doc, 'div[class*="group/conversation-turn"]') !== null ||
      deepQuerySelector(doc, 'div[class*="message"]') !== null ||
      deepQuerySelector(doc, 'article') !== null;

    return isUrlMatch || hasDomSignatures;
  }

  async getConversation(doc: Document = document): Promise<Conversation> {
    const messages: Message[] = [];

    // Comprehensive turn selectors covering all known ChatGPT DOM patterns (2024-2025)
    const TURN_SELECTORS = [
      // Modern 2024-2025 patterns
      '[data-message-author-role]',
      '[data-testid^="conversation-turn"]',
      '[data-turn="user"]',
      '[data-turn="assistant"]',
      'div[class*="conversation-turn"]',
      'div[class*="group/conversation-turn"]',
      '.agent-turn',
      '.user-turn',
      '[data-message-id]',

      // Article/wrapper patterns
      'article[data-testid]',
      'div[class*="turn"]',
      'div[class*="message"]',

      // Additional 2025 patterns
      'div[role="article"]',
      'div[role="presentation"][class*="message"]',
      '[class*="message-content"]',
      '[class*="message-text"]',
      '[class*="conversation-message"]',
      '[class*="chat-message"]',
      '[class*="user-message"]',
      '[class*="assistant-message"]',

      // Legacy/fallback
      '.text-message',
      '.markdown',
      'div[class*="text-message"]',
    ].join(', ');

    // Search both light DOM and Shadow DOM
    let turnElements = deepQuerySelectorAll(doc, TURN_SELECTORS) as HTMLElement[];

    console.log('[ChatGPTAdapter] Primary selector matches:', turnElements.length);

    // BROAD SCAN FALLBACK: if no turns found with specific selectors,
    // scan all elements for message-like patterns
    if (turnElements.length === 0) {
      console.log('[ChatGPTAdapter] No primary matches — running broad scan fallback');
      turnElements = this.broadScanForMessages(doc);
      console.log('[ChatGPTAdapter] Broad scan found:', turnElements.length);
    }

    // Deduplicate: keep only outermost elements
    const deduplicated = turnElements.filter((el) => {
      return !turnElements.some((other) => other !== el && other.contains(el));
    });

    // Sort by document order
    deduplicated.sort((a, b) => {
      const pos = a.compareDocumentPosition(b);
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      return 0;
    });

    console.log('[ChatGPTAdapter] Final turn elements:', deduplicated.length, deduplicated.map(el => ({
      tag: el.tagName,
      classes: el.className.slice(0, 80),
      testId: el.getAttribute('data-testid'),
      role: el.getAttribute('data-message-author-role'),
      turn: el.getAttribute('data-turn'),
      textLen: (el.textContent || '').trim().length,
    })));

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

  /**
   * Broad scan fallback: finds message-like elements when specific selectors fail.
   * Looks for any element with role/message attributes or substantial text content
   * in message-like containers.
   */
  private broadScanForMessages(doc: Document): HTMLElement[] {
    const candidates: HTMLElement[] = [];

    // 1. Any element with message/turn/role attributes
    const attrSelectors = [
      '[data-message-author-role]',
      '[data-turn]',
      '[data-message-id]',
      '[data-testid*="message"]',
      '[data-testid*="turn"]',
      '[data-testid*="conversation"]',
    ];
    for (const sel of attrSelectors) {
      try {
        const found = doc.querySelectorAll(sel);
        candidates.push(...Array.from(found) as HTMLElement[]);
      } catch {
        // Ignore invalid selectors
      }
    }

    // 2. Any div/article with message-like class names
    const classSelectors = [
      'div[class*="message"]',
      'div[class*="turn"]',
      'div[class*="conversation"]',
      'div[class*="chat"]',
      'article',
      'div[role="article"]',
    ];
    for (const sel of classSelectors) {
      try {
        const found = doc.querySelectorAll(sel);
        candidates.push(...Array.from(found) as HTMLElement[]);
      } catch {
        // Ignore invalid selectors
      }
    }

    // 3. Filter: only elements with substantial text content (> 5 chars)
    const withText = candidates.filter((el) => {
      const text = (el.textContent || '').trim();
      return text.length > 5;
    });

    // 4. Exclude obvious UI chrome (nav, header, footer, sidebar, buttons)
    const filtered = withText.filter((el) => {
      const tag = el.tagName.toLowerCase();
      if (tag === 'nav' || tag === 'header' || tag === 'footer') return false;
      const classes = (el.className || '').toLowerCase();
      if (
        classes.includes('nav') ||
        classes.includes('sidebar') ||
        classes.includes('header') ||
        classes.includes('footer') ||
        classes.includes('toolbar') ||
        classes.includes('button') ||
        classes.includes('composer') ||
        classes.includes('input')
      ) {
        return false;
      }
      return true;
    });

    // 5. Deduplicate: keep only outermost
    const deduped = filtered.filter((el, idx, arr) => {
      return !arr.some((other, otherIdx) => otherIdx !== idx && other.contains(el));
    });

    return deduped;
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

    // Step B: Dispatch synthetic paste event with DataTransfer
    let pasteWorked = false;
    try {
      const dt = new (view.DataTransfer || DataTransfer)();
      dt.setData('text/plain', prompt);
      const pasteEvt = new (view.ClipboardEvent || ClipboardEvent)('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dt,
      });
      const target = composer.querySelector('p') || composer;
      target.dispatchEvent(pasteEvt);
      if (composer.textContent && composer.textContent.trim().length > 0 && !composer.textContent.includes('Ask ChatGPT')) {
        pasteWorked = true;
      }
    } catch {
      pasteWorked = false;
    }

    // Step C: Line-by-line native execCommand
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

    // Step D: Fallback paragraph injection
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

    // Step E: Dispatch beforeinput, input, and change events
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

    // Step F: Activate the Send button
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

    // Heuristic: if element contains .markdown, it's likely assistant
    if (element.querySelector('.markdown') || element.classList.contains('markdown')) {
      return 'assistant';
    }

    // Heuristic: if element contains .whitespace-pre-wrap, it's likely user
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