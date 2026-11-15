import { Conversation } from './conversation';

export type ExportMode = 'smart' | 'full';

export interface ContextSummary {
  goal?: string;
  requirements: string[];
  decisions: string[];
  constraints: string[];
  currentState?: string;
  openTasks: string[];
  preferences: string[];
  resources?: string[];
}

export interface Continuation {
  resumePoint?: string;
  lastUserMessage?: string;
  lastAssistantMessage?: string;
  continuationPrompt: string;
}

export interface SecurityMetadata {
  redactionApplied: boolean;
  redactedPatterns: string[];
  secretsDetectedCount: number;
  scanTimestamp: string;
}

export interface BundleIntegrity {
  messageCount: number;
  checksum?: string;
}

export interface BundleMetadata {
  id: string;
  createdAt: string;
  generator: string;
  generatorVersion: string;
  exportMode: ExportMode;
}

export interface SourceMetadata {
  platform: string;
  model?: string;
  url?: string;
  capturedAt: string;
}

export interface ContextBundle {
  format: 'aicx';
  version: '1.0';
  metadata: BundleMetadata;
  source: SourceMetadata;
  conversation: Conversation;
  context: ContextSummary;
  continuation: Continuation;
  security?: SecurityMetadata;
  integrity?: BundleIntegrity;
}
