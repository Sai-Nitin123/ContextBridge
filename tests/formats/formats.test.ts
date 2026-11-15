import { describe, it, expect } from 'vitest';
import { ContextBundle } from '../../src/types/bundle';
import { serializeAicx, parseAicx, validateAicx } from '../../src/formats/aicx';
import { serializeToMarkdown } from '../../src/formats/markdown';
import { serializeToJson } from '../../src/formats/json';

const mockBundle: ContextBundle = {
  format: 'aicx',
  version: '1.0',
  metadata: {
    id: 'test-bundle-123',
    createdAt: '2026-09-09T12:00:00.000Z',
    generator: 'ContextBridge',
    generatorVersion: '0.1.0',
    exportMode: 'smart',
  },
  source: {
    platform: 'chatgpt',
    model: 'gpt-4o',
    url: 'https://chatgpt.com/c/test-chat',
    capturedAt: '2026-09-09T12:00:00.000Z',
  },
  conversation: {
    id: 'test-chat',
    title: 'ContextBridge Architecture Discussion',
    platform: 'chatgpt',
    messages: [
      {
        id: 'msg_01',
        role: 'user',
        content: [{ type: 'text', text: 'How should we architect the extension?' }],
      },
      {
        id: 'msg_02',
        role: 'assistant',
        content: [
          { type: 'text', text: 'We should use a modular adapter architecture:' },
          {
            type: 'code',
            language: 'typescript',
            text: 'export interface AIAdapter { detect(): boolean; }',
          },
        ],
      },
    ],
  },
  context: {
    goal: 'Build ContextBridge Manifest V3 extension',
    requirements: ['Support ChatGPT', 'Local-first architecture'],
    decisions: ['Use TypeScript', 'Use Vite for bundling'],
    constraints: ['Zero cloud dependencies', 'Minimal browser permissions'],
    openTasks: ['Implement ChatGPT DOM extractor'],
    preferences: ['Dark mode UI'],
  },
  continuation: {
    resumePoint: 'Implement ChatGPT DOM extractor',
    lastUserMessage: 'How should we architect the extension?',
    lastAssistantMessage: 'We should use a modular adapter architecture...',
    continuationPrompt:
      'You are continuing an ongoing project.\nGoal: Build ContextBridge.\nResume Point: Implement ChatGPT DOM extractor.',
  },
  security: {
    redactionApplied: true,
    redactedPatterns: ['API_KEY'],
    secretsDetectedCount: 1,
    scanTimestamp: '2026-09-09T12:00:00.000Z',
  },
};

describe('AICX Format Serialization and Validation', () => {
  it('should validate a compliant ContextBundle', () => {
    const result = validateAicx(mockBundle);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should detect missing or invalid format fields', () => {
    const invalid = { ...mockBundle, format: 'invalid-format' };
    const result = validateAicx(invalid);
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toContain("Expected 'aicx'");
  });

  it('should serialize to valid JSON string and parse back identically', () => {
    const serialized = serializeAicx(mockBundle);
    expect(typeof serialized).toBe('string');

    const parsed = parseAicx(serialized);
    expect(parsed.format).toBe('aicx');
    expect(parsed.version).toBe('1.0');
    expect(parsed.metadata.id).toBe('test-bundle-123');
    expect(parsed.conversation.messages).toHaveLength(2);
    expect(parsed.context.decisions).toContain('Use TypeScript');
  });

  it('should throw when attempting to parse malformed JSON or invalid schema', () => {
    expect(() => parseAicx('not valid json')).toThrow('Failed to parse AICX JSON');
    expect(() => parseAicx('{"format": "wrong"}')).toThrow('Invalid AICX bundle schema');
  });
});

describe('Markdown and JSON Export Formats', () => {
  it('should serialize ContextBundle to Markdown with all key sections', () => {
    const md = serializeToMarkdown(mockBundle);
    expect(md).toContain('# ContextBridge Export: ContextBridge Architecture Discussion');
    expect(md).toContain('## Metadata');
    expect(md).toContain('## Continuation Instruction');
    expect(md).toContain('## Working Context');
    expect(md).toContain('### 🎯 Project Goal');
    expect(md).toContain('### ⚖️ Key Decisions');
    expect(md).toContain('### ⏳ Open Tasks');
    expect(md).toContain('```typescript');
    expect(md).toContain('export interface AIAdapter');
  });

  it('should serialize to standard JSON', () => {
    const jsonStr = serializeToJson(mockBundle);
    const parsed = JSON.parse(jsonStr);
    expect(parsed.format).toBe('aicx');
  });
});
