import { ContextBundle } from '../types/bundle';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validates whether an object conforms to the ContextBundle (.aicx) specification.
 */
export function validateAicx(data: unknown): ValidationResult {
  const errors: string[] = [];

  if (!data || typeof data !== 'object') {
    return { valid: false, errors: ['Input is not a valid JSON object'] };
  }

  const bundle = data as Partial<ContextBundle>;

  if (bundle.format !== 'aicx') {
    errors.push(`Invalid or missing 'format'. Expected 'aicx', received '${bundle.format}'`);
  }

  if (bundle.version !== '1.0') {
    errors.push(`Unsupported or missing 'version'. Expected '1.0', received '${bundle.version}'`);
  }

  if (!bundle.metadata || typeof bundle.metadata !== 'object') {
    errors.push("Missing or invalid 'metadata' section");
  } else {
    if (!bundle.metadata.id) errors.push("Missing 'metadata.id'");
    if (!bundle.metadata.createdAt) errors.push("Missing 'metadata.createdAt'");
    if (!bundle.metadata.generator) errors.push("Missing 'metadata.generator'");
  }

  if (!bundle.source || typeof bundle.source !== 'object') {
    errors.push("Missing or invalid 'source' section");
  } else {
    if (!bundle.source.platform) errors.push("Missing 'source.platform'");
  }

  if (!bundle.conversation || typeof bundle.conversation !== 'object') {
    errors.push("Missing or invalid 'conversation' section");
  } else {
    if (!Array.isArray(bundle.conversation.messages)) {
      errors.push("Missing or invalid 'conversation.messages' array");
    }
  }

  if (!bundle.context || typeof bundle.context !== 'object') {
    errors.push("Missing or invalid 'context' section");
  }

  if (!bundle.continuation || typeof bundle.continuation !== 'object') {
    errors.push("Missing or invalid 'continuation' section");
  } else {
    if (typeof bundle.continuation.continuationPrompt !== 'string') {
      errors.push("Missing or invalid 'continuation.continuationPrompt'");
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Serializes a ContextBundle to a formatted .aicx JSON string.
 */
export function serializeAicx(bundle: ContextBundle, pretty = true): string {
  const validation = validateAicx(bundle);
  if (!validation.valid) {
    throw new Error(`Cannot serialize invalid ContextBundle: ${validation.errors.join(', ')}`);
  }
  return JSON.stringify(bundle, null, pretty ? 2 : undefined);
}

/**
 * Parses and validates raw JSON text into a typed ContextBundle.
 */
export function parseAicx(rawJson: string): ContextBundle {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to parse AICX JSON: ${message}`);
  }

  const validation = validateAicx(parsed);
  if (!validation.valid) {
    throw new Error(`Invalid AICX bundle schema:\n- ${validation.errors.join('\n- ')}`);
  }

  return parsed as ContextBundle;
}
