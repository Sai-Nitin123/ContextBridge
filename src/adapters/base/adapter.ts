import { Conversation, Message, Role, ContentBlock } from '../../types/conversation';

export interface AIAdapter {
  id: string;
  name: string;
  
  /**
   * Returns true if this adapter matches the given URL or page structure.
   */
  detect(url?: string, doc?: Document): boolean;

  /**
   * Extracts the entire conversation available in the page DOM.
   */
  getConversation(doc?: Document): Promise<Conversation>;

  /**
   * Injects a continuation prompt into the chat's composer if supported.
   */
  injectPrompt?(prompt: string, doc?: Document): Promise<boolean>;
}

export abstract class BaseAdapter implements AIAdapter {
  abstract id: string;
  abstract name: string;

  abstract detect(url?: string, doc?: Document): boolean;
  abstract getConversation(doc?: Document): Promise<Conversation>;

  /**
   * High-precision extractor that captures text, Markdown formatting, tables,
   * uploaded resources/attachments, and deeply nested code blocks while filtering out noisy UI artifacts.
   */
  protected extractContentBlocks(element: HTMLElement): ContentBlock[] {
    const blocks: ContentBlock[] = [];

    // Clone element to avoid modifying the live webpage DOM
    const clone = element.cloneNode(true) as HTMLElement;

    // 1. Identify and extract uploaded files, attachments, and image resources BEFORE stripping UI buttons
    const attachmentData: {
      fileName: string;
      fileType?: string;
      fileSize?: string;
      content?: string;
      url?: string;
      altText?: string;
    }[] = [];

    const attachmentSelectors = [
      '[data-testid*="attachment"]',
      '[data-testid*="file-preview"]',
      '[data-testid*="artifact"]',
      '[class*="attachment"]',
      '[class*="file-preview"]',
      '[class*="file-chip"]',
      'div[class*="file-"]',
      'a[download]',
      'img[alt]:not([class*="avatar"])',
    ];

    const foundAttachments = Array.from(
      clone.querySelectorAll(attachmentSelectors.join(', '))
    ) as HTMLElement[];

    foundAttachments.forEach((attEl) => {
      // Avoid processing children of already identified attachments
      if (foundAttachments.some((other) => other !== attEl && other.contains(attEl))) {
        return;
      }

      const res = this.extractAttachmentMetadata(attEl);
      if (res) {
        const attIdx = attachmentData.length;
        attachmentData.push(res);
        const placeholder = clone.ownerDocument.createTextNode(`\n\n___CB_ATTACHMENT_${attIdx}___\n\n`);
        attEl.parentNode?.replaceChild(placeholder, attEl);
      }
    });

    // 2. Remove non-content UI noise (copy buttons, feedback widgets, action toolbars, SVGs, sr-only labels)
    const noiseSelectors = [
      'button',
      'svg',
      '.sr-only',
      '[aria-label*="Copy"]',
      '.copy-button',
      '[role="toolbar"]',
      '.feedback-container',
      '.action-bar',
      '.hover-actions',
    ];
    noiseSelectors.forEach((sel) => {
      clone.querySelectorAll(sel).forEach((el) => el.remove());
    });

    // 3. Identify all code blocks (even if deeply nested in modern UI wrappers)
    const preElements = Array.from(clone.querySelectorAll('pre')) as HTMLElement[];

    // 4. Extract code and language, and replace <pre> in DOM with unique sequential tokens
    const codeData: { language?: string; text: string }[] = [];
    preElements.forEach((pre, idx) => {
      const codeEl = pre.querySelector('code') || pre;
      const language = this.extractLanguage(pre, codeEl);
      const codeText = (codeEl.textContent || '').replace(/\r\n/g, '\n').trim();
      codeData.push({ language, text: codeText });

      const placeholder = clone.ownerDocument.createTextNode(`\n\n___CB_CODE_${idx}___\n\n`);
      pre.parentNode?.replaceChild(placeholder, pre);
    });

    // 5. Convert outer DOM to structured Markdown
    const renderedMarkdown = this.htmlToMarkdown(clone).trim();

    // 6. Split by placeholder tokens to reconstruct precise sequential order of text, attachments, and code
    const tokenRegex = /___CB_(CODE|ATTACHMENT)_(\d+)___/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = tokenRegex.exec(renderedMarkdown)) !== null) {
      const textBefore = renderedMarkdown.slice(lastIndex, match.index).trim();
      if (textBefore) {
        blocks.push({ type: 'text', text: textBefore });
      }

      const tokenType = match[1];
      const tokenIdx = parseInt(match[2], 10);

      if (tokenType === 'CODE') {
        const codeItem = codeData[tokenIdx];
        if (codeItem) {
          blocks.push({
            type: 'code',
            language: codeItem.language,
            text: codeItem.text,
          });
        }
      } else if (tokenType === 'ATTACHMENT') {
        const attItem = attachmentData[tokenIdx];
        if (attItem) {
          blocks.push({
            type: 'attachment',
            text: `[Uploaded Resource: ${attItem.fileName}]`,
            metadata: {
              fileName: attItem.fileName,
              fileType: attItem.fileType,
              fileSize: attItem.fileSize,
              content: attItem.content,
              url: attItem.url,
              altText: attItem.altText,
            },
          });
        }
      }

      lastIndex = match.index + match[0].length;
    }

    const textAfter = renderedMarkdown.slice(lastIndex).trim();
    if (textAfter) {
      blocks.push({ type: 'text', text: textAfter });
    }

    // Fallback if blocks is somehow empty
    if (blocks.length === 0) {
      const fallbackText = clone.textContent?.trim() || '';
      if (fallbackText) {
        blocks.push({ type: 'text', text: fallbackText });
      }
    }

    return blocks;
  }

  /**
   * Helper to extract filename, file type, file size, and preview content from an attachment element.
   */
  protected extractAttachmentMetadata(element: HTMLElement): {
    fileName: string;
    fileType?: string;
    fileSize?: string;
    content?: string;
    url?: string;
    altText?: string;
  } | null {
    // If it's an uploaded image
    if (element.tagName.toLowerCase() === 'img') {
      const img = element as HTMLImageElement;
      const alt = img.getAttribute('alt')?.trim();
      const src = img.getAttribute('src')?.trim();
      if (!alt && (!src || src.startsWith('data:image/svg'))) return null;

      const fileName = alt || 'uploaded_image.png';
      return {
        fileName,
        fileType: fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() : 'image',
        altText: alt,
        url: src && !src.startsWith('blob:') ? src : undefined,
      };
    }

    // Check download or filename attributes
    const downloadAttr = element.getAttribute('download') || element.getAttribute('data-filename') || element.getAttribute('title');
    const rawText = element.textContent?.trim() || '';
    const cleanText = rawText.replace(/[\uE000-\uF8FF\uFFF0-\uFFFF\uFFFD▯]/g, '').trim();

    const fileMatch =
      cleanText.match(/\b([a-zA-Z0-9_\s().-]+\.(docx|pdf|txt|csv|xlsx|json|md|py|js|ts|html|css|xml|yaml|yml|zip))\b/i) ||
      cleanText.match(/\b([\w.-]+\.([a-zA-Z0-9]{1,10}))\b/);

    const matchedName = downloadAttr || (fileMatch ? fileMatch[1].trim() : undefined);
    const fileName = matchedName ? matchedName.replace(/\s*\b\d+(?:\.\d+)?\s*(?:KB|MB|GB|bytes)\b/i, '').trim() : undefined;

    if (!fileName && !element.getAttribute('data-testid')?.includes('file') && !element.className.includes('attachment')) {
      return null;
    }

    const finalFileName = fileName || 'uploaded_document';
    const ext = finalFileName.includes('.') ? finalFileName.split('.').pop()?.toLowerCase() : undefined;

    const sizeMatch = cleanText.match(/\b(\d+(?:\.\d+)?\s*(?:KB|MB|GB|bytes))\b/i);
    const fileSize = sizeMatch ? sizeMatch[1] : undefined;

    const pre = element.querySelector('pre, code, .file-content, .code-block, [data-testid*="content"]');
    const content = pre ? pre.textContent?.replace(/[\uE000-\uF8FF\uFFF0-\uFFFF\uFFFD▯]/g, '').trim() : undefined;

    return {
      fileName: finalFileName,
      fileType: ext,
      fileSize,
      content,
    };
  }

  /**
   * Converts HTML DOM nodes into formatted Markdown, preserving headers,
   * bold, italics, tables, and lists.
   */
  protected htmlToMarkdown(element: HTMLElement): string {
    // Process tables into clean Markdown tables
    element.querySelectorAll('table').forEach((table) => {
      const rows = Array.from(table.querySelectorAll('tr'));
      if (rows.length === 0) return;

      const mdTableLines: string[] = [];
      let isFirstRow = true;

      rows.forEach((row) => {
        const cells = Array.from(row.querySelectorAll('th, td'));
        const cellTexts = cells.map((c) => c.textContent?.trim().replace(/\|/g, '\\|') || '');
        mdTableLines.push(`| ${cellTexts.join(' | ')} |`);

        if (isFirstRow) {
          const dividers = cells.map(() => '---');
          mdTableLines.push(`| ${dividers.join(' | ')} |`);
          isFirstRow = false;
        }
      });

      const tableReplacement = element.ownerDocument.createTextNode(`\n\n${mdTableLines.join('\n')}\n\n`);
      table.parentNode?.replaceChild(tableReplacement, table);
    });

    // Process lists
    element.querySelectorAll('li').forEach((li) => {
      const bullet = element.ownerDocument.createTextNode(`\n* ${li.textContent?.trim()}`);
      li.parentNode?.replaceChild(bullet, li);
    });

    // Process headers
    for (let level = 1; level <= 6; level++) {
      const hashes = '#'.repeat(level);
      element.querySelectorAll(`h${level}`).forEach((h) => {
        const heading = element.ownerDocument.createTextNode(`\n\n${hashes} ${h.textContent?.trim()}\n\n`);
        h.parentNode?.replaceChild(heading, h);
      });
    }

    // Process paragraphs and blockquotes
    element.querySelectorAll('p').forEach((p) => {
      const pText = element.ownerDocument.createTextNode(`\n\n${p.textContent?.trim()}\n\n`);
      p.parentNode?.replaceChild(pText, p);
    });

    // Process line breaks
    element.querySelectorAll('br').forEach((br) => {
      const brNode = element.ownerDocument.createTextNode('\n');
      br.parentNode?.replaceChild(brNode, br);
    });

    return (element.textContent || '')
      .replace(/[\uE000-\uF8FF\uFFF0-\uFFFF\uFFFD▯]/g, '')
      .replace(/\n{3,}/g, '\n\n');
  }

  /**
   * Helper to detect programming language from code element classes.
   */
  protected extractLanguage(pre: HTMLElement, code: HTMLElement): string | undefined {
    const classNames = `${pre.className} ${code.className}`;
    const langMatch = classNames.match(/language-([a-zA-Z0-9_-]+)|lang-([a-zA-Z0-9_-]+)/i);
    return langMatch ? (langMatch[1] || langMatch[2]).toLowerCase() : undefined;
  }

  /**
   * Safe helper to get conversation title from document.
   */
  protected extractDocumentTitle(doc: Document, fallback = 'AI Conversation'): string {
    const title = doc.title?.replace(/( - ChatGPT| - Claude| - Gemini| \| Perplexity)$/i, '').trim();
    return title && title !== 'ChatGPT' && title !== 'Claude' && title !== 'Gemini'
      ? title
      : fallback;
  }

  /**
   * Universal DOM composer injector that works across modern React, Vue, Angular,
   * ProseMirror, Quill, Lexical, and vanilla inputs by setting the native prototype property
   * and firing standard synthetic events.
   */
  protected dispatchInput(element: HTMLElement, text: string, doc: Document = element.ownerDocument || document): boolean {
    const view = doc.defaultView || window;
    try {
      element.focus();
    } catch {
      // Focus may not be available in headless test environments
    }

    const tagName = element.tagName.toLowerCase();

    if (element instanceof (view.HTMLTextAreaElement || HTMLTextAreaElement) || tagName === 'textarea') {
      const textarea = element as HTMLTextAreaElement;
      const proto = (view.HTMLTextAreaElement || HTMLTextAreaElement).prototype;
      const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (nativeSetter) {
        nativeSetter.call(textarea, text);
      } else {
        textarea.value = text;
      }
      textarea.dispatchEvent(new view.Event('input', { bubbles: true }));
      textarea.dispatchEvent(new view.Event('change', { bubbles: true }));
      return true;
    }

    if (element instanceof (view.HTMLInputElement || HTMLInputElement) || tagName === 'input') {
      const input = element as HTMLInputElement;
      const proto = (view.HTMLInputElement || HTMLInputElement).prototype;
      const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (nativeSetter) {
        nativeSetter.call(input, text);
      } else {
        input.value = text;
      }
      input.dispatchEvent(new view.Event('input', { bubbles: true }));
      input.dispatchEvent(new view.Event('change', { bubbles: true }));
      return true;
    }

    if (element.isContentEditable || element.getAttribute('contenteditable') === 'true') {
      let handled = false;
      try {
        if (doc.execCommand) {
          handled = doc.execCommand('insertText', false, text);
        }
      } catch {
        handled = false;
      }

      if (!handled) {
        element.textContent = text;
      }

      const inputEvt = (view.InputEvent && typeof view.InputEvent === 'function')
        ? new view.InputEvent('input', { bubbles: true, inputType: 'insertText', data: text })
        : new view.Event('input', { bubbles: true });
      element.dispatchEvent(inputEvt);
      element.dispatchEvent(new view.Event('change', { bubbles: true }));
      return true;
    }

    return false;
  }

  /**
   * Helper to generate a clean Message object.
   */
  protected createMessage(
    id: string,
    role: Role,
    content: ContentBlock[],
    timestamp = new Date().toISOString()
  ): Message {
    const rawText = content.map((c) => c.text).join('\n');
    return {
      id,
      role,
      content,
      rawText,
      timestamp,
    };
  }
}
