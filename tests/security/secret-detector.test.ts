import { describe, it, expect } from 'vitest';
import { SecretDetector } from '../../src/security/secret-detector';
import { SecretRedactor } from '../../src/security/redactor';
import { BundleBuilder } from '../../src/core/bundle-builder';
import { Conversation } from '../../src/types/conversation';

describe('SecretDetector', () => {
  it('should detect OpenAI API keys', () => {
    const text = 'Here is the key: sk-proj-abcdefghijklmnopqrstuvwxyz1234567890_ABCD';
    const detected = SecretDetector.scan(text);
    expect(detected.some((d) => d.patternId === 'openai-api-key')).toBe(true);
  });

  it('should detect Anthropic API keys', () => {
    const text = 'ANTHROPIC_KEY=sk-ant-api03-abcdefghijklmnopqrstuvwxyz1234567890';
    const detected = SecretDetector.scan(text);
    expect(detected.some((d) => d.patternId === 'anthropic-api-key')).toBe(true);
  });

  it('should detect AWS Access Keys', () => {
    const text = 'aws_access_key_id = AKIAIOSFODNN7EXAMPLE';
    const detected = SecretDetector.scan(text);
    expect(detected.some((d) => d.patternId === 'aws-access-key')).toBe(true);
  });

  it('should detect GitHub personal tokens', () => {
    const text = 'token: ghp_abcdefghijklmnopqrstuvwxyz1234567890';
    const detected = SecretDetector.scan(text);
    expect(detected.some((d) => d.patternId === 'github-token')).toBe(true);
  });

  it('should detect JWT tokens', () => {
    const text = 'Authorization: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozGz44vGs1L9e';
    const detected = SecretDetector.scan(text);
    expect(detected.some((d) => d.patternId === 'jwt-token')).toBe(true);
  });

  it('should detect private key blocks', () => {
    const text = `
-----BEGIN RSA PRIVATE KEY-----
MIIEowIBAAKCAQEA0Y1v8d
-----END RSA PRIVATE KEY-----`;
    const detected = SecretDetector.scan(text);
    expect(detected.some((d) => d.patternId === 'private-key')).toBe(true);
  });

  it('should detect database connection strings with passwords', () => {
    const text = 'DATABASE_URL=postgres://admin:superSecretP@ssword123@db.example.com:5432/mydb';
    const detected = SecretDetector.scan(text);
    expect(detected.some((d) => d.patternId === 'db-connection-string')).toBe(true);
  });

  it('should NOT falsely flag standard text or normal code', () => {
    const text = 'The user asks how to skydive or run ski slopes. Function task() { return true; }';
    const detected = SecretDetector.scan(text);
    expect(detected).toHaveLength(0);
  });
});

describe('SecretRedactor', () => {
  it('should replace secrets with clean redaction masks', () => {
    const input = 'Use key sk-proj-1234567890abcdefghijklmnopqrstuvwxyz and token ghp_1234567890abcdefghijklmnopqrstuvwxyz';
    const { redacted, detectedCount, redactedPatterns } = SecretRedactor.redactText(input);

    expect(detectedCount).toBe(2);
    expect(redactedPatterns).toContain('OpenAI API Key');
    expect(redactedPatterns).toContain('GitHub Personal Token');
    expect(redacted).toContain('[REDACTED_OPENAI_KEY]');
    expect(redacted).toContain('[REDACTED_GITHUB_TOKEN]');
    expect(redacted).not.toContain('sk-proj-');
    expect(redacted).not.toContain('ghp_');
  });

  it('should automatically redact sensitive data during BundleBuilder execution', () => {
    const conversationWithSecrets: Conversation = {
      title: 'Secret Debugging Session',
      platform: 'chatgpt',
      messages: [
        {
          id: '1',
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'My AWS key AKIAIOSFODNN7EXAMPLE is throwing an authentication error.',
            },
          ],
          rawText: 'My AWS key AKIAIOSFODNN7EXAMPLE is throwing an authentication error.',
        },
      ],
    };

    const bundle = BundleBuilder.build(conversationWithSecrets, { redactSecrets: true });

    expect(bundle.security?.redactionApplied).toBe(true);
    expect(bundle.security?.secretsDetectedCount).toBe(1);
    expect(bundle.security?.redactedPatterns).toContain('AWS Access Key ID');

    const firstMsgText = bundle.conversation.messages[0].content[0].text;
    expect(firstMsgText).toContain('[REDACTED_AWS_ACCESS_KEY]');
    expect(firstMsgText).not.toContain('AKIAIOSFODNN7EXAMPLE');
  });
});
