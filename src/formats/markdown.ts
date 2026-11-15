import { ContextBundle } from '../types/bundle';

/**
 * Converts a ContextBundle into clean, human-readable Markdown suitable for inspection,
 * sharing, or pasting directly into AI chats.
 */
export function serializeToMarkdown(bundle: ContextBundle): string {
  const { metadata, source, conversation, context, continuation, security } = bundle;

  const lines: string[] = [];

  // Header
  lines.push(`# ContextBridge Export: ${conversation.title || 'Conversation Context'}`);
  lines.push('');
  lines.push(`> **Portable AI Working Context** generated on ${new Date(metadata.createdAt).toLocaleString()} via ContextBridge.`);
  lines.push('');

  // Metadata Table
  lines.push('## Metadata');
  lines.push('');
  lines.push(`| Property | Value |`);
  lines.push(`| :--- | :--- |`);
  lines.push(`| **Platform** | ${source.platform} |`);
  if (source.model) lines.push(`| **Model** | ${source.model} |`);
  if (source.url) lines.push(`| **Source URL** | ${source.url} |`);
  lines.push(`| **Export Mode** | ${metadata.exportMode} |`);
  lines.push(`| **Messages Count** | ${conversation.messages.length} |`);
  lines.push(`| **Bundle ID** | \`${metadata.id}\` |`);
  if (security?.redactionApplied) {
    lines.push(`| **Security Redaction** | Applied (${security.secretsDetectedCount} secrets masked) |`);
  }
  lines.push('');

  // Continuation Instructions
  lines.push('---');
  lines.push('## Continuation Instruction');
  lines.push('');
  lines.push('```text');
  lines.push(continuation.continuationPrompt.trim());
  lines.push('```');
  lines.push('');

  // Working Context
  lines.push('---');
  lines.push('## Working Context');
  lines.push('');

  if (context.goal) {
    lines.push(`### 🎯 Project Goal`);
    lines.push(context.goal);
    lines.push('');
  }

  if (context.decisions && context.decisions.length > 0) {
    lines.push(`### ⚖️ Key Decisions`);
    context.decisions.forEach((d) => lines.push(`* ${d}`));
    lines.push('');
  }

  if (context.requirements && context.requirements.length > 0) {
    lines.push(`### 📋 Requirements`);
    context.requirements.forEach((r) => lines.push(`* ${r}`));
    lines.push('');
  }

  if (context.constraints && context.constraints.length > 0) {
    lines.push(`### 🚧 Constraints`);
    context.constraints.forEach((c) => lines.push(`* ${c}`));
    lines.push('');
  }

  if (context.openTasks && context.openTasks.length > 0) {
    lines.push(`### ⏳ Open Tasks`);
    context.openTasks.forEach((t) => lines.push(`* [ ] ${t}`));
    lines.push('');
  }

  if (context.resources && context.resources.length > 0) {
    lines.push(`### 📁 Uploaded Resources`);
    context.resources.forEach((res) => lines.push(`* 📎 \`${res}\``));
    lines.push('');
  }

  // Conversation Transcript
  lines.push('---');
  lines.push('## Conversation Transcript');
  lines.push('');

  for (const msg of conversation.messages) {
    const roleName = msg.role.toUpperCase();
    const timeStr = msg.timestamp ? ` (${new Date(msg.timestamp).toLocaleTimeString()})` : '';
    lines.push(`### [${roleName}]${timeStr}`);
    lines.push('');

    for (const block of msg.content) {
      if (block.type === 'code') {
        lines.push(`\`\`\`${block.language || ''}`);
        lines.push(block.text);
        lines.push('```');
        lines.push('');
      } else if (block.type === 'attachment') {
        lines.push(`> 📎 **Uploaded Resource:** \`${block.metadata?.fileName || block.text}\``);
        if (block.metadata?.content) {
          lines.push(`\`\`\`${block.metadata?.fileType || ''}`);
          lines.push(String(block.metadata.content));
          lines.push('```');
        }
        lines.push('');
      } else {
        lines.push(block.text);
        lines.push('');
      }
    }
  }

  return lines.join('\n');
}
