export interface SecretPattern {
  id: string;
  name: string;
  pattern: RegExp;
  mask: string;
}

export interface DetectedSecret {
  patternId: string;
  name: string;
  match: string;
  mask: string;
  index: number;
}

export const KNOWN_SECRET_PATTERNS: SecretPattern[] = [
  {
    id: 'openai-api-key',
    name: 'OpenAI API Key',
    pattern: /\b(?:sk-proj-[a-zA-Z0-9_-]{20,}|sk-[a-zA-Z0-9]{20,})\b/g,
    mask: '[REDACTED_OPENAI_KEY]',
  },
  {
    id: 'anthropic-api-key',
    name: 'Anthropic API Key',
    pattern: /\bsk-ant-api[a-zA-Z0-9_-]{20,}\b/g,
    mask: '[REDACTED_ANTHROPIC_KEY]',
  },
  {
    id: 'aws-access-key',
    name: 'AWS Access Key ID',
    pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    mask: '[REDACTED_AWS_ACCESS_KEY]',
  },
  {
    id: 'github-token',
    name: 'GitHub Personal Token',
    pattern: /\b(?:ghp_[a-zA-Z0-9]{36}|gho_[a-zA-Z0-9]{36}|github_pat_[a-zA-Z0-9_]{50,})\b/g,
    mask: '[REDACTED_GITHUB_TOKEN]',
  },
  {
    id: 'jwt-token',
    name: 'JSON Web Token (JWT)',
    pattern: /\beyJ[a-zA-Z0-9_-]{10,}\.eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\b/g,
    mask: '[REDACTED_JWT_TOKEN]',
  },
  {
    id: 'bearer-token',
    name: 'Bearer Authorization Token',
    pattern: /Bearer\s+([a-zA-Z0-9_\-\.]{25,})/gi,
    mask: 'Bearer [REDACTED_BEARER_TOKEN]',
  },
  {
    id: 'private-key',
    name: 'Private Key Block',
    pattern: /-----BEGIN (?:[A-Z0-9 ]+)?PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z0-9 ]+)?PRIVATE KEY-----/g,
    mask: '[REDACTED_PRIVATE_KEY]',
  },
  {
    id: 'db-connection-string',
    name: 'Database Connection String with Password',
    pattern: /(?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis):\/\/[a-zA-Z0-9_.-]+:([^@\s]+)@[a-zA-Z0-9_.-]+/gi,
    mask: '[REDACTED_DATABASE_CONNECTION_URI]',
  },
];

export class SecretDetector {
  /**
   * Scans text for known sensitive patterns.
   */
  static scan(text: string): DetectedSecret[] {
    if (!text) return [];

    const detected: DetectedSecret[] = [];

    for (const secretDef of KNOWN_SECRET_PATTERNS) {
      // Create a fresh regex to avoid lastIndex state issues
      const regex = new RegExp(secretDef.pattern.source, secretDef.pattern.flags);
      let match: RegExpExecArray | null;

      while ((match = regex.exec(text)) !== null) {
        detected.push({
          patternId: secretDef.id,
          name: secretDef.name,
          match: match[0],
          mask: secretDef.mask,
          index: match.index,
        });
      }
    }

    return detected;
  }
}
