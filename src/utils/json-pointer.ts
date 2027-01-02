export function validateJsonPointer(pointer: string): void {
  if (!pointer.startsWith('/') || /~(?![01])/u.test(pointer)) {
    throw new Error('The "compare-json-pointer" input must be a non-empty JSON Pointer with valid ~0 and ~1 escapes.');
  }
}

export function extractVersionFromJsonPointer(content: string, pointer: string): string {
  validateJsonPointer(pointer);
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    throw new Error('The HTTP response is not valid JSON.');
  }
  for (const token of pointer.slice(1).split('/')) {
    const key = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (value === null || typeof value !== 'object'
      || (Array.isArray(value) && !/^(0|[1-9][0-9]*)$/u.test(key))
      || !Object.hasOwn(value, key)) {
      throw new Error('The JSON Pointer does not identify a value in the HTTP response.');
    }
    value = (value as Record<string, unknown>)[key];
  }
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('The JSON Pointer must select a non-empty version string.');
  }
  return value.trim();
}
