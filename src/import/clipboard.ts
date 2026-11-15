/**
 * ClipboardManager provides reliable clipboard copying for extension popups and content scripts.
 */
export class ClipboardManager {
  /**
   * Copies text to the system clipboard.
   */
  static async copyText(text: string, doc: Document = document): Promise<boolean> {
    if (!text) return false;

    // 1. Try modern navigator.clipboard API
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (err) {
        console.warn('navigator.clipboard.writeText failed, falling back to execCommand:', err);
      }
    }

    // 2. Fallback: temporary hidden textarea with execCommand('copy')
    try {
      const textarea = doc.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '-9999px';
      textarea.setAttribute('readonly', '');
      doc.body.appendChild(textarea);
      textarea.select();

      const successful = doc.execCommand('copy');
      doc.body.removeChild(textarea);
      return successful;
    } catch (err) {
      console.error('Fallback clipboard copy failed:', err);
      return false;
    }
  }
}
