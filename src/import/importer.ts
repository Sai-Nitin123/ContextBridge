import { ContextBundle } from '../types/bundle';
import { AIAdapter } from '../adapters/base/adapter';
import { ImportParser, ParseResult } from './parser';
import { ClipboardManager } from './clipboard';

export interface ApplyContextResult {
  success: boolean;
  method: 'direct-injection' | 'clipboard-copied' | 'none';
  message: string;
}

export class ContextImporter {
  /**
   * Parses raw file content string from file input or drag-and-drop.
   */
  static parseBundle(rawJson: string): ParseResult {
    return ImportParser.parse(rawJson);
  }

  /**
   * Applies an imported ContextBundle:
   * 1. Attempts direct injection into current AI composer if adapter is supplied.
   * 2. If injection succeeds, returns method: 'direct-injection'.
   * 3. If direct injection fails or is unsupported, copies prompt to clipboard (method: 'clipboard-copied').
   */
  static async applyBundle(
    bundle: ContextBundle,
    adapter?: AIAdapter,
    doc: Document = document
  ): Promise<ApplyContextResult> {
    const prompt = bundle.continuation.continuationPrompt;

    if (!prompt) {
      return {
        success: false,
        method: 'none',
        message: 'No continuation prompt found in bundle.',
      };
    }

    // Attempt direct injection if adapter supports it
    if (adapter && adapter.injectPrompt) {
      try {
        const injected = await adapter.injectPrompt(prompt, doc);
        if (injected) {
          return {
            success: true,
            method: 'direct-injection',
            message: `Context injected directly into ${adapter.name} composer.`,
          };
        }
      } catch (err) {
        console.warn(`Direct injection with adapter ${adapter.id} failed, falling back to clipboard:`, err);
      }
    }

    // Universal Fallback: copy to clipboard
    const copied = await ClipboardManager.copyText(prompt, doc);
    if (copied) {
      return {
        success: true,
        method: 'clipboard-copied',
        message: 'Continuation prompt copied to clipboard! Paste it into your AI chat.',
      };
    }

    return {
      success: false,
      method: 'none',
      message: 'Failed to inject or copy continuation prompt.',
    };
  }
}
