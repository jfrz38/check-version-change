import { extractVersionFromJsonPointer } from '../utils/json-pointer';
import { extractVersionFromPattern } from '../utils/version-pattern';
import { fetchVersionText } from '../utils/http-version';
import type { HttpComparisonOptions } from './http-comparison-options';

export async function resolveHttpVersion(options: HttpComparisonOptions): Promise<string> {
  const content = await fetchVersionText(options);
  if (options.pointer) {
    return extractVersionFromJsonPointer(content, options.pointer);
  }
  try {
    return extractVersionFromPattern(content, options.pattern!);
  } catch {
    throw new Error('The "compare-version-pattern" input did not extract a non-empty version from the HTTP response.');
  }
}
