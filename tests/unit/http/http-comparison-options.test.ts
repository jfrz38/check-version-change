import { describe, expect, it } from 'vitest';
import { HttpComparisonOptions } from '../../../src/application/http-comparison-options';
import { CompareVersionRequest } from '../../../src/application/compare-version-request';
import { CompareSource } from '../../../src/domain/value-objects/compare-source';
import { FileFormat } from '../../../src/domain/value-objects/file-format';

const valid = { compareUrl: 'https://example.test/version', compareJsonPointer: '/version' };

describe('HTTP comparison inputs', () => {
  it.each(['', '/relative', 'http://example.test', 'file:///secret', 'https://user:pass@example.test', 'https://example.test/#v', 'https://example.test/#'])('rejects URL %s', (compareUrl) => {
    expect(() => new HttpComparisonOptions({ ...valid, compareUrl })).toThrow();
  });

  it('requires exactly one extractor', () => {
    expect(() => new HttpComparisonOptions({ compareUrl: valid.compareUrl })).toThrow('exactly one');
    expect(() => new HttpComparisonOptions({ ...valid, compareVersionPattern: '(.*)' })).toThrow('exactly one');
  });

  it.each(['[', 'version', '(a)(b)'])('validates regex before fetching', (compareVersionPattern) => {
    expect(() => new HttpComparisonOptions({ compareUrl: valid.compareUrl, compareVersionPattern })).toThrow('valid regex');
  });

  it('does not count lookbehind assertions as capture groups', () => {
    expect(new HttpComparisonOptions({
      compareUrl: valid.compareUrl, compareVersionPattern: '(?<=release: )(\\S+)',
    }).pattern).toBe('(?<=release: )(\\S+)');
  });

  it.each(['bad-json', 'null', '[]', '{"Authorization":12}', '{"Host":"evil.test"}', '{"Connection":"keep-alive"}', '{"Bad Name":"x"}', '{"Authorization":"a\\r\\nb"}'])('rejects invalid headers without echoing them', (compareHttpHeaders) => {
    expect(() => new HttpComparisonOptions({ ...valid, compareHttpHeaders })).toThrow();
    try {
      new HttpComparisonOptions({ ...valid, compareHttpHeaders });
    } catch (error) {
      expect(String(error)).not.toContain(compareHttpHeaders);
    }
  });

  it('accepts and normalizes optional headers', () => {
    expect(new HttpComparisonOptions({
      ...valid,
      compareHttpHeaders: '{"Authorization":"Bearer fake-secret","X-Environment":"production"}',
    }).headers).toEqual({ authorization: 'Bearer fake-secret', 'x-environment': 'production' });
  });

  it('rejects HTTP inputs for another source', () => {
    expect(() => new CompareVersionRequest({
      cwd: '.', filePath: 'package.json', registry: 'auto',
      compareSource: CompareSource.fromInput('git-ref'), fileFormat: FileFormat.fromInput('auto'),
      allowMissingCompareFile: false, compareSemver: true, ...valid,
    })).toThrow('require compare-source "http"');
  });
});
