export type Role = 'user' | 'assistant' | 'system' | 'tool' | 'unknown';

export type ContentBlockType = 'text' | 'code' | 'attachment';

export interface ContentBlock {
  type: ContentBlockType;
  text: string;
  language?: string; // For code blocks
  metadata?: Record<string, unknown>;
}

export interface Message {
  id: string;
  role: Role;
  content: ContentBlock[];
  rawText?: string;
  timestamp?: string;
  metadata?: {
    model?: string;
    index?: number;
    tokensEstimated?: number;
  };
}

export interface ConversationMetadata {
  id?: string;
  title: string;
  platform: string;
  url?: string;
  createdAt?: string;
  updatedAt?: string;
  messageCount: number;
  tokenEstimate?: number;
}

export interface Conversation {
  id?: string;
  title: string;
  platform: string;
  url?: string;
  messages: Message[];
  metadata?: ConversationMetadata;
}
