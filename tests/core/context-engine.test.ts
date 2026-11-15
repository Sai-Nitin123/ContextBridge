import { describe, it, expect } from 'vitest';
import { MessageNormalizer } from '../../src/core/normalizer';
import { ContextEngine } from '../../src/core/context-engine';
import { BundleBuilder } from '../../src/core/bundle-builder';
import { validateAicx } from '../../src/formats/aicx';
import { Conversation, Message } from '../../src/types/conversation';

describe('MessageNormalizer', () => {
  it('should clean redundant whitespace and estimate tokens', () => {
    const rawMessages: Message[] = [
      {
        id: '1',
        role: 'user',
        content: [
          {
            type: 'text',
            text: 'Hello    world!   \n\n\nHow are   you?',
          },
        ],
      },
    ];

    const normalized = MessageNormalizer.normalize(rawMessages);
    expect(normalized).toHaveLength(1);
    expect(normalized[0].content[0].text).toBe('Hello world!\n\nHow are you?');
    expect(normalized[0].metadata?.tokensEstimated).toBeGreaterThan(0);
  });

  it('should deduplicate consecutive identical user messages', () => {
    const messages: Message[] = [
      {
        id: '1',
        role: 'user',
        content: [{ type: 'text', text: 'Run the build' }],
      },
      {
        id: '2',
        role: 'user',
        content: [{ type: 'text', text: 'Run the build' }],
      },
      {
        id: '3',
        role: 'assistant',
        content: [{ type: 'text', text: 'Build completed successfully.' }],
      },
    ];

    const normalized = MessageNormalizer.normalize(messages);
    expect(normalized).toHaveLength(2);
    expect(normalized[0].role).toBe('user');
    expect(normalized[1].role).toBe('assistant');
  });
});

describe('ContextEngine Knowledge Distillation', () => {
  const sampleConversation: Conversation = {
    title: 'ContextBridge Architecture',
    platform: 'chatgpt',
    messages: [
      {
        id: 'm1',
        role: 'user',
        content: [
          {
            type: 'text',
            text: 'I want to build a portable AI context browser extension. The project requires support for all AI chatbots.',
          },
        ],
        rawText: 'I want to build a portable AI context browser extension. The project requires support for all AI chatbots.',
      },
      {
        id: 'm2',
        role: 'assistant',
        content: [
          {
            type: 'text',
            text: "Great plan. We decided to use Manifest V3 and TypeScript. We must not send any conversation content to cloud servers.",
          },
        ],
        rawText: "Great plan. We decided to use Manifest V3 and TypeScript. We must not send any conversation content to cloud servers.",
      },
      {
        id: 'm3',
        role: 'user',
        content: [
          {
            type: 'text',
            text: 'I prefer minimal dark mode styling without unnecessary UI clutter.',
          },
        ],
        rawText: 'I prefer minimal dark mode styling without unnecessary UI clutter.',
      },
      {
        id: 'm4',
        role: 'assistant',
        content: [
          {
            type: 'text',
            text: 'Got it. Next step: implement the continuation prompt engine.',
          },
        ],
        rawText: 'Got it. Next step: implement the continuation prompt engine.',
      },
    ],
  };

  it('should extract goals, decisions, requirements, constraints, open tasks, and preferences', () => {
    const summary = ContextEngine.extractContextSummary(sampleConversation);

    expect(summary.goal).toContain('ContextBridge Architecture');
    expect(summary.decisions.some((d) => d.includes('Manifest V3'))).toBe(true);
    expect(summary.requirements.some((r) => r.includes('support for all AI chatbots'))).toBe(true);
    expect(summary.constraints.some((c) => c.includes('send any conversation content'))).toBe(true);
    expect(summary.openTasks.some((t) => t.includes('continuation prompt engine'))).toBe(true);
    expect(summary.preferences.some((p) => p.includes('minimal dark mode'))).toBe(true);
  });
});

describe('BundleBuilder Smart vs Full Export', () => {
  // Generate a long conversation with 20 turns
  const longMessages: Message[] = [];
  for (let i = 1; i <= 20; i++) {
    const isUser = i % 2 === 1;
    longMessages.push({
      id: `turn_${i}`,
      role: isUser ? 'user' : 'assistant',
      content: [{ type: 'text', text: `Turn ${i} message content discussing project milestones.` }],
      rawText: `Turn ${i} message content discussing project milestones.`,
    });
  }

  const longConversation: Conversation = {
    title: 'Long Running AI Project',
    platform: 'chatgpt',
    messages: longMessages,
  };

  it('should compress message history in Smart Export mode', () => {
    const smartBundle = BundleBuilder.build(longConversation, {
      exportMode: 'smart',
      maxRecentMessages: 6,
    });

    expect(smartBundle.metadata.exportMode).toBe('smart');
    // First message (initial intent) + 6 recent messages = 7 total
    expect(smartBundle.conversation.messages.length).toBe(7);
    expect(smartBundle.conversation.messages[0].id).toBe('turn_1');
    expect(smartBundle.conversation.messages[6].id).toBe('turn_20');

    // Verify valid AICX schema
    const validation = validateAicx(smartBundle);
    expect(validation.valid).toBe(true);
    expect(validation.errors).toHaveLength(0);
  });

  it('should preserve all messages in Full Export mode', () => {
    const fullBundle = BundleBuilder.build(longConversation, {
      exportMode: 'full',
    });

    expect(fullBundle.metadata.exportMode).toBe('full');
    expect(fullBundle.conversation.messages.length).toBe(20);

    const validation = validateAicx(fullBundle);
    expect(validation.valid).toBe(true);
    expect(validation.errors).toHaveLength(0);
  });
});
