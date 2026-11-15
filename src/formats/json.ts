import { ContextBundle } from '../types/bundle';

/**
 * Exports ContextBundle as a standard JSON string.
 */
export function serializeToJson(bundle: ContextBundle, pretty = true): string {
  return JSON.stringify(bundle, null, pretty ? 2 : undefined);
}
