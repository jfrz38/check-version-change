import { validateJsonPointer } from '../utils/json-pointer';
import { countCaptureGroups } from '../utils/version-pattern';

export interface HttpComparisonInputs {
  compareUrl?: string;
  compareVersionPattern?: string;
  compareJsonPointer?: string;
  compareHttpHeaders?: string;
}

export class HttpComparisonOptions {
  readonly url: string;
  readonly pattern?: string;
  readonly pointer?: string;
  readonly headers: Record<string, string>;

  constructor(inputs: HttpComparisonInputs) {
    let url: URL;
    try {
      url = new URL(inputs.compareUrl || '');
    } catch {
      throw new Error('The "compare-url" input must be an absolute HTTPS URL.');
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.href.includes('#')) {
      throw new Error('The "compare-url" input must use HTTPS without embedded credentials or a fragment.');
    }
    this.url = url.href;
    this.pattern = inputs.compareVersionPattern?.trim() || undefined;
    this.pointer = inputs.compareJsonPointer;
    if (Boolean(this.pattern) === Boolean(this.pointer)) {
      throw new Error('Provide exactly one of "compare-version-pattern" or "compare-json-pointer".');
    }
    if (this.pointer) {
      validateJsonPointer(this.pointer);
    }
    if (this.pattern) {
      try {
        new RegExp(this.pattern, 'm');
        if (countCaptureGroups(this.pattern) !== 1) {
          throw new Error();
        }
      } catch {
        throw new Error('The "compare-version-pattern" input must be a valid regex with exactly one capture group.');
      }
    }
    let headers: unknown;
    try {
      headers = JSON.parse(inputs.compareHttpHeaders || '{}');
    } catch {
      throw new Error('The "compare-http-headers" input must be a JSON object of string values.');
    }
    if (!headers || typeof headers !== 'object' || Array.isArray(headers)) {
      throw new Error('The "compare-http-headers" input must be a JSON object of string values.');
    }
    const forbidden = new Set(['host', 'content-length', 'connection', 'transfer-encoding', 'upgrade', 'trailer', 'te', 'keep-alive', 'proxy-connection']);
    this.headers = Object.create(null) as Record<string, string>;
    for (const [name, value] of Object.entries(headers)) {
      if (typeof value !== 'string' || !/^[!#$%&'*+.^_`|~0-9a-z-]+$/iu.test(name)
        || forbidden.has(name.toLowerCase())) {
        throw new Error('Invalid or unsupported HTTP comparison header.');
      }
      try {
        new Headers({ [name]: value });
      } catch {
        throw new Error('Invalid HTTP comparison header value.');
      }
      this.headers[name.toLowerCase()] = value;
    }
  }
}
