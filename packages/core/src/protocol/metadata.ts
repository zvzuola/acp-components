/** ACP v2 metadata patches replace top-level keys; null clears or removes. */
export function mergeMetadata(previous: Record<string, unknown> | null | undefined, patch: unknown): Record<string, unknown> | null | undefined {
  if (patch === undefined) return previous;
  if (patch === null) return null;
  if (typeof patch !== 'object' || Array.isArray(patch)) return previous;
  const result = { ...previous };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete result[key];
    else Object.defineProperty(result, key, { value, enumerable: true, configurable: true, writable: true });
  }
  return result;
}
