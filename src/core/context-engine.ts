import { Conversation, Message } from '../types/conversation';
import { ContextSummary } from '../types/bundle';

/**
 * Intelligent context engine that distills working context (goals, decisions,
 * requirements, constraints, open tasks) from conversation timelines.
 */
export class ContextEngine {
  /**
   * Analyzes conversation messages and generates a structured ContextSummary.
   */
  static extractContextSummary(conversation: Conversation): ContextSummary {
    const messages = conversation.messages;

    return {
      goal: this.extractGoal(conversation),
      requirements: this.extractRequirements(messages),
      decisions: this.extractDecisions(messages),
      constraints: this.extractConstraints(messages),
      openTasks: this.extractOpenTasks(messages),
      preferences: this.extractPreferences(messages),
      resources: this.extractUploadedResources(messages),
    };
  }

  private static extractGoal(conversation: Conversation): string {
    // 1. Check if the conversation title itself provides a strong goal
    if (conversation.title && conversation.title !== 'AI Conversation' && conversation.title !== 'Web AI Chat') {
      // 2. Check the first 2 user messages for an expanded problem statement
      const firstUserMsg = conversation.messages.find((m) => m.role === 'user');
      if (firstUserMsg && firstUserMsg.rawText) {
        const firstLine = firstUserMsg.rawText.split('\n')[0].trim();
        if (firstLine.length > 10 && firstLine.length < 150) {
          return `${conversation.title}: ${firstLine}`;
        }
      }
      return conversation.title;
    }

    // Fallback: look at first user message
    const firstUserMsg = conversation.messages.find((m) => m.role === 'user');
    if (firstUserMsg && firstUserMsg.rawText) {
      const match = firstUserMsg.rawText.match(/(?:i want to build|goal is to|working on|objective is to|trying to)\s+([^.?!]+[.?!]?)/i);
      if (match) {
        return match[0].trim();
      }
      return firstUserMsg.rawText.split('\n')[0].slice(0, 120);
    }

    return 'Ongoing AI conversation';
  }

  private static extractDecisions(messages: Message[]): string[] {
    const decisions: Set<string> = new Set();

    const decisionPatterns = [
      /(?:we decided to|decided on|decision:|we will use|let's use|agreed to|going with|architecture choice:?)\s+([^.\n]+)/gi,
      /(?:we'll proceed with|standardize on)\s+([^.\n]+)/gi,
    ];

    for (const msg of messages) {
      const text = msg.rawText || '';
      for (const pattern of decisionPatterns) {
        const matches = text.matchAll(pattern);
        for (const match of matches) {
          const item = match[1]?.trim();
          if (item && item.length > 5 && item.length < 150) {
            decisions.add(this.cleanBullet(item));
          }
        }
      }
    }

    return Array.from(decisions).slice(0, 10);
  }

  private static extractRequirements(messages: Message[]): string[] {
    const requirements: Set<string> = new Set();

    const reqPatterns = [
      /(?:must have|requires|requirement:|needs to support|must be|should include|essential:?)\s+([^.\n]+)/gi,
    ];

    for (const msg of messages) {
      const text = msg.rawText || '';
      for (const pattern of reqPatterns) {
        const matches = text.matchAll(pattern);
        for (const match of matches) {
          const item = match[1]?.trim();
          if (item && item.length > 5 && item.length < 150) {
            requirements.add(this.cleanBullet(item));
          }
        }
      }
    }

    return Array.from(requirements).slice(0, 10);
  }

  private static extractConstraints(messages: Message[]): string[] {
    const constraints: Set<string> = new Set();

    const constraintPatterns = [
      /(?:must not|cannot use|do not use|avoid|constraint:|no cloud|without using|never)\s+([^.\n]+)/gi,
    ];

    for (const msg of messages) {
      const text = msg.rawText || '';
      for (const pattern of constraintPatterns) {
        const matches = text.matchAll(pattern);
        for (const match of matches) {
          const item = match[1]?.trim();
          if (item && item.length > 5 && item.length < 150) {
            constraints.add(this.cleanBullet(item));
          }
        }
      }
    }

    return Array.from(constraints).slice(0, 8);
  }

  private static extractOpenTasks(messages: Message[]): string[] {
    const tasks: Set<string> = new Set();

    // Check recent assistant and user messages (last 6 messages) for active tasks
    const recent = messages.slice(-6);

    const taskPatterns = [
      /(?:todo:?|next step:?|pending:?|we still need to|remaining task:?|next we should)\s+([^.\n]+)/gi,
      /(?:\[ \]|\[\])\s+([^.\n]+)/gi,
    ];

    for (const msg of recent) {
      const text = msg.rawText || '';
      for (const pattern of taskPatterns) {
        const matches = text.matchAll(pattern);
        for (const match of matches) {
          const item = match[1]?.trim();
          if (item && item.length > 5 && item.length < 150) {
            tasks.add(this.cleanBullet(item));
          }
        }
      }
    }

    return Array.from(tasks).slice(0, 8);
  }

  private static extractPreferences(messages: Message[]): string[] {
    const preferences: Set<string> = new Set();

    const prefPatterns = [
      /(?:i prefer|preference:|prefer using|keep it|style:)\s+([^.\n]+)/gi,
    ];

    for (const msg of messages) {
      const text = msg.rawText || '';
      for (const pattern of prefPatterns) {
        const matches = text.matchAll(pattern);
        for (const match of matches) {
          const item = match[1]?.trim();
          if (item && item.length > 4 && item.length < 100) {
            preferences.add(this.cleanBullet(item));
          }
        }
      }
    }

    return Array.from(preferences).slice(0, 5);
  }

  private static extractUploadedResources(messages: Message[]): string[] {
    const resources: Set<string> = new Set();

    for (const msg of messages) {
      for (const block of msg.content) {
        if (block.type === 'attachment') {
          const fileName = block.metadata?.fileName || block.text;
          const size = block.metadata?.fileSize ? ` (${block.metadata.fileSize})` : '';
          resources.add(`${fileName}${size}`);
        }
      }

      const text = msg.rawText || '';
      const fileMentionPatterns = [
        /(?:uploaded|attached|provided file|see attached|uploaded file:?)\s+[`"']?([a-zA-Z0-9_.-]+\.[a-zA-Z0-9]{2,5})[`"']?/gi,
      ];
      for (const pattern of fileMentionPatterns) {
        const matches = text.matchAll(pattern);
        for (const match of matches) {
          if (match[1]) {
            resources.add(match[1]);
          }
        }
      }
    }

    return Array.from(resources).slice(0, 10);
  }

  private static cleanBullet(text: string): string {
    return text.replace(/^[-*•]\s*/, '').replace(/[.,;]$/, '').trim();
  }
}
