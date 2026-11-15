import { BaseAdapter } from '../base/adapter';
import { Conversation, Message, Role } from '../../types/conversation';

/**
 * Universal Generic AI Chat Adapter
 * Provides robust heuristic extraction and composer injection for ANY AI chat interface:
 * Copilot, Perplexity, DeepSeek, Mistral, Grok, Poe, HuggingChat, v0, Bolt, Lovable,
 * Local Web UIs (Ollama/OpenWebUI), custom enterprise AI agents, and embedded chat widgets.
 */
export class GenericChatAdapter extends BaseAdapter {
  readonly id = 'generic';
  readonly name = 'Universal AI Agent';

  detect(_url = window.location.href, doc: Document = document): boolean {
    const hasChatElements =
      doc.querySelector('[role="log"]') !== null ||
      doc.querySelector('[role="feed"]') !== null ||
      doc.querySelector('[class*="chat"]') !== null ||
      doc.querySelector('[class*="conversation"]') !== null ||
      doc.querySelector('[class*="message"]') !== null ||
      doc.querySelector('textarea') !== null ||
      doc.querySelector('[contenteditable="true"]') !== null ||
      doc.querySelector('[role="textbox"]') !== null;

    return hasChatElements;
  }

  async getConversation(doc: Document = document): Promise<Conversation> {
    const messages: Message[] = [];

    // Candidate message selectors commonly used across modern chat and agent UIs
    const candidateSelectors = [
      '[role="article"]',
      '[data-role]',
      '[data-message-author-role]',
      '[data-testid*="message"]',
      '[data-testid*="turn"]',
      '[class*="message-row"]',
      '[class*="message-item"]',
      '[class*="chat-message"]',
      '[class*="chat-turn"]',
      '[class*="bubble"]',
      'div[class*="Message"]',
      'div[class*="chat-bubble"]',
      'div[class*="ChatMessage"]',
      'div[class*="conversation-item"]',
    ];

    let foundElements: HTMLElement[] = [];
    for (const selector of candidateSelectors) {
      const els = Array.from(doc.querySelectorAll(selector)) as HTMLElement[];
      // Filter out nested duplicates: if el contains another matched el, prefer the inner or outer consistently
      const validEls = els.filter((el) => {
        const text = el.textContent?.trim() || '';
        return text.length > 0;
      });

      if (validEls.length >= 2) {
        foundElements = validEls;
        break;
      }
    }

    // Fallback: search within elements that look like message wrappers
    if (foundElements.length === 0) {
      const container =
        doc.querySelector('[role="log"]') ||
        doc.querySelector('[role="feed"]') ||
        doc.querySelector('main') ||
        doc.body;
      const divs = Array.from(container.querySelectorAll('div, section, article')) as HTMLElement[];
      foundElements = divs
        .filter((d) => {
          const text = d.innerText?.trim() || '';
          const hasCode = d.querySelector('pre') !== null;
          return (text.length > 15 || hasCode) && d.children.length < 8;
        })
        .slice(0, 100);
    }

    // Filter out parent elements when child elements are already included
    const deduplicated = foundElements.filter((el) => {
      return !foundElements.some((other) => other !== el && el.contains(other));
    });

    let msgIndex = 0;
    let alternatingRole: Role = 'user';

    for (const el of deduplicated) {
      const blocks = this.extractContentBlocks(el);
      if (blocks.length === 0) continue;

      const detectedRole: Role = this.detectRoleHeuristic(el);
      const finalRole: Role = detectedRole !== 'unknown' ? detectedRole : alternatingRole;

      messages.push(this.createMessage(`gen_msg_${++msgIndex}`, finalRole, blocks));
      // Flip alternating role for next turn if unknown
      alternatingRole = finalRole === 'user' ? 'assistant' : 'user';
    }

    const title = this.extractDocumentTitle(doc, 'AI Conversation');

    return {
      title,
      platform: 'universal-web-ai',
      url: doc.defaultView?.location.href,
      messages,
      metadata: {
        title,
        platform: 'universal-web-ai',
        messageCount: messages.length,
      },
    };
  }

  async injectPrompt(prompt: string, doc: Document = document): Promise<boolean> {
    // 1. Try finding prominent textarea
    const textareas = Array.from(doc.querySelectorAll('textarea')) as HTMLTextAreaElement[];
    const visibleTextarea = textareas.find((t) => {
      return !t.disabled && !t.readOnly && t.offsetParent !== null;
    }) || textareas[0];

    if (visibleTextarea) {
      return this.dispatchInput(visibleTextarea, prompt, doc);
    }

    // 2. Try contenteditable elements (ProseMirror, Lexical, Quill, Monaco, etc.)
    const editables = Array.from(doc.querySelectorAll('[contenteditable="true"]')) as HTMLElement[];
    const visibleEditable = editables.find((e) => e.offsetParent !== null) || editables[0];

    if (visibleEditable) {
      return this.dispatchInput(visibleEditable, prompt, doc);
    }

    // 3. Try standard input elements
    const inputs = Array.from(doc.querySelectorAll('input[type="text"], input:not([type]), [role="textbox"]')) as HTMLElement[];
    const visibleInput = inputs.find((i) => (i as HTMLInputElement).offsetParent !== null) || inputs[0];

    if (visibleInput) {
      return this.dispatchInput(visibleInput, prompt, doc);
    }

    return false;
  }

  private detectRoleHeuristic(element: HTMLElement): Role {
    const raw = `${element.className} ${element.getAttribute('data-role') || ''} ${element.getAttribute('data-message-author-role') || ''} ${element.getAttribute('data-author') || ''} ${element.getAttribute('data-sender') || ''} ${element.getAttribute('aria-label') || ''}`.toLowerCase();

    // Use word boundaries and tokens for user detection
    if (/\b(user|human|me|outgoing|client|sender|prompt)\b/i.test(raw) || raw.includes('user-') || raw.includes('is-user')) {
      return 'user';
    }
    // Use word boundaries and tokens for assistant/agent detection
    if (/\b(bot|assistant|ai|model|incoming|agent|copilot|claude|gemini|gpt|deepseek|system)\b/i.test(raw) || raw.includes('bot-') || raw.includes('agent-') || raw.includes('assistant-')) {
      return 'assistant';
    }

    return 'unknown';
  }
}
