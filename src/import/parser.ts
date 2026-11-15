import { ContextBundle } from '../types/bundle';
import { validateAicx } from '../formats/aicx';

export interface ImportPreview {
  title: string;
  sourcePlatform: string;
  createdAt: string;
  exportMode: string;
  messageCount: number;
  goal?: string;
  decisionCount: number;
  openTasksCount: number;
  resumePoint: string;
  continuationPrompt: string;
}

export interface ParseResult {
  success: boolean;
  bundle?: ContextBundle;
  preview?: ImportPreview;
  error?: string;
}

export class ImportParser {
  /**
   * Safely parses and validates a raw .aicx file content string.
   */
  static parse(rawContent: string): ParseResult {
    if (!rawContent || !rawContent.trim()) {
      return { success: false, error: 'File is empty.' };
    }

    try {
      // 1. Parse JSON strictly without executing any embedded content
      const parsed = JSON.parse(rawContent);

      // 2. Validate schema
      const validation = validateAicx(parsed);
      if (!validation.valid) {
        return {
          success: false,
          error: `Invalid ContextBridge bundle schema:\n${validation.errors.join('\n')}`,
        };
      }

      const bundle = parsed as ContextBundle;

      // 3. Generate sanitized preview metadata
      const preview: ImportPreview = {
        title: this.sanitize(bundle.conversation.title || 'Imported AI Context'),
        sourcePlatform: this.sanitize(bundle.source.platform),
        createdAt: bundle.metadata.createdAt,
        exportMode: bundle.metadata.exportMode,
        messageCount: bundle.conversation.messages.length,
        goal: bundle.context.goal ? this.sanitize(bundle.context.goal) : undefined,
        decisionCount: bundle.context.decisions?.length || 0,
        openTasksCount: bundle.context.openTasks?.length || 0,
        resumePoint: this.sanitize(bundle.continuation.resumePoint || 'Latest conversation point'),
        continuationPrompt: bundle.continuation.continuationPrompt,
      };

      return {
        success: true,
        bundle,
        preview,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        error: `Could not read bundle file: ${msg}`,
      };
    }
  }

  private static sanitize(text: string): string {
    return text.replace(/[<>]/g, '').trim();
  }
}
