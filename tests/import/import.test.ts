import { describe, it, expect, vi } from 'vitest';
import { JSDOM } from 'jsdom';
import { ImportParser } from '../../src/import/parser';
import { ContextImporter } from '../../src/import/importer';
import { ClipboardManager } from '../../src/import/clipboard';
import { ContextBundle } from '../../src/types/bundle';
import { AIAdapter } from '../../src/adapters/base/adapter';

const validBundleJson = JSON.stringify({
  format: 'aicx',
  version: '1.0',
  metadata: {
    id: 'test_bundle_456',
    createdAt: '2026-09-09T14:00:00Z',
    generator: 'ContextBridge',
    generatorVersion: '0.1.0',
    exportMode: 'smart',
  },
  source: {
    platform: 'chatgpt',
    model: 'gpt-4o',
    url: 'https://chatgpt.com/c/1234',
    capturedAt: '2026-09-09T14:00:00Z',
  },
  conversation: {
    title: 'Distributed Tracing Project',
    platform: 'chatgpt',
    messages: [
      {
        id: 'msg_1',
        role: 'user',
        content: [{ type: 'text', text: 'How do we configure OpenTelemetry?' }],
      },
    ],
  },
  context: {
    goal: 'Configure OpenTelemetry for microservices',
    requirements: ['Support Go and Node.js'],
    decisions: ['Use OTLP gRPC exporter', 'Sample at 10%'],
    constraints: ['Low memory footprint'],
    openTasks: ['Deploy collector daemonset'],
    preferences: ['Structured JSON logging'],
  },
  continuation: {
    resumePoint: 'Deploy collector daemonset',
    continuationPrompt: 'Continue project: Deploy collector daemonset',
  },
});

describe('ImportParser', () => {
  it('should parse valid .aicx JSON and construct a complete preview', () => {
    const res = ImportParser.parse(validBundleJson);
    expect(res.success).toBe(true);
    expect(res.bundle).toBeDefined();
    expect(res.preview).toBeDefined();

    expect(res.preview?.title).toBe('Distributed Tracing Project');
    expect(res.preview?.sourcePlatform).toBe('chatgpt');
    expect(res.preview?.decisionCount).toBe(2);
    expect(res.preview?.openTasksCount).toBe(1);
    expect(res.preview?.resumePoint).toBe('Deploy collector daemonset');
    expect(res.preview?.continuationPrompt).toContain('Deploy collector daemonset');
  });

  it('should reject invalid or malformed bundle contents', () => {
    const emptyRes = ImportParser.parse('');
    expect(emptyRes.success).toBe(false);
    expect(emptyRes.error).toContain('empty');

    const corruptedRes = ImportParser.parse('{ "format": "not-aicx" }');
    expect(corruptedRes.success).toBe(false);
    expect(corruptedRes.error).toContain('Invalid ContextBridge bundle schema');
  });
});

describe('ContextImporter Workflow', () => {
  const dom = new JSDOM('<!DOCTYPE html><html><body><textarea id="composer"></textarea></body></html>', {
    url: 'https://example.com/chat',
  });
  const doc = dom.window.document;

  const bundle: ContextBundle = JSON.parse(validBundleJson);

  it('should inject directly into composer if adapter injection succeeds', async () => {
    const mockAdapter: AIAdapter = {
      id: 'mock-ai',
      name: 'Mock AI',
      detect: () => true,
      getConversation: async () => ({ title: 'Test', platform: 'mock', messages: [] }),
      injectPrompt: async (prompt, d) => {
        const textarea = (d || doc).querySelector('#composer') as HTMLTextAreaElement;
        textarea.value = prompt;
        return true;
      },
    };

    const result = await ContextImporter.applyBundle(bundle, mockAdapter, doc);
    expect(result.success).toBe(true);
    expect(result.method).toBe('direct-injection');
    expect(result.message).toContain('injected directly into Mock AI');

    const textarea = doc.querySelector('#composer') as HTMLTextAreaElement;
    expect(textarea.value).toBe(bundle.continuation.continuationPrompt);
  });

  it('should fallback to clipboard when direct injection is not available', async () => {
    const mockCopy = vi.spyOn(ClipboardManager, 'copyText').mockResolvedValue(true);

    const adapterWithoutInjection: AIAdapter = {
      id: 'no-inject',
      name: 'Generic AI',
      detect: () => true,
      getConversation: async () => ({ title: 'Test', platform: 'generic', messages: [] }),
    };

    const result = await ContextImporter.applyBundle(bundle, adapterWithoutInjection, doc);
    expect(result.success).toBe(true);
    expect(result.method).toBe('clipboard-copied');
    expect(result.message).toContain('copied to clipboard');
    expect(mockCopy).toHaveBeenCalledWith(bundle.continuation.continuationPrompt, doc);

    mockCopy.mockRestore();
  });
});
