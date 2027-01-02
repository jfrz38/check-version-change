import { describe, expect, it } from 'vitest';
import { extractVersionFromJsonPointer } from '../../../src/utils/json-pointer';

describe('JSON Pointer version extraction', () => {
  it.each([
    ['{"version":" 1.2.0 "}', '/version'],
    ['{"build":{"version":"1.2.0"}}', '/build/version'],
    ['{"releases":[{"version":"1.2.0"}]}', '/releases/0/version'],
    ['{"a/b":{"~key":"1.2.0"}}', '/a~1b/~0key'],
    ['{"":"1.2.0"}', '/'],
    ['{"__proto__":"1.2.0"}', '/__proto__'],
  ])('selects a string from %s at %s', (body, pointer) => {
    expect(extractVersionFromJsonPointer(body, pointer)).toBe('1.2.0');
  });

  it.each(['', '#/version', 'version', '/bad~', '/bad~2'])('rejects invalid pointer %s', (pointer) => {
    expect(() => extractVersionFromJsonPointer('{}', pointer)).toThrow('JSON Pointer');
  });

  it.each([
    ['{}', '/toString'],
    ['{}', '/missing'],
    ['{"v":[]}', '/v/length'],
    ['{"v":["1"]}', '/v/00'],
    ['{"v":["1"]}', '/v/-'],
    ['{"v":null}', '/v/x'],
    ['{"v":"1"}', '/v/x'],
  ])('rejects missing or non-own paths', (body, pointer) => {
    expect(() => extractVersionFromJsonPointer(body, pointer)).toThrow('does not identify');
  });

  it.each(['1', 'true', 'null', '{}', '[]', '""', '"  "'])('rejects non-version value %s', (value) => {
    expect(() => extractVersionFromJsonPointer(`{"v":${value}}`, '/v')).toThrow('non-empty version string');
  });

  it('does not expose malformed response data', () => {
    expect(() => extractVersionFromJsonPointer('private-response-data', '/v')).toThrow('The HTTP response is not valid JSON.');
  });
});
