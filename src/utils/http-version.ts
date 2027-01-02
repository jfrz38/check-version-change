import type { HttpComparisonOptions } from '../application/http-comparison-options';

const MAX_BODY_BYTES = 1024 * 1024;
class HttpComparisonError extends Error {}

async function readBody(response: Response): Promise<string> {
  if (Number(response.headers.get('content-length')) > MAX_BODY_BYTES) {
    await response.body?.cancel();
    throw new HttpComparisonError('The HTTP comparison response exceeds 1 MiB.');
  }
  if (!response.body) {
    return '';
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        return text + decoder.decode();
      }
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new HttpComparisonError('The HTTP comparison response exceeds 1 MiB.');
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

export async function fetchVersionText(
  options: HttpComparisonOptions,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 10000,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      let response: Response;
      try {
        response = await fetchImpl(options.url, {
          method: 'GET',
          redirect: 'manual',
          headers: {
            accept: options.pointer ? 'application/json' : 'text/plain, */*',
            'cache-control': 'no-cache',
            ...options.headers,
          },
          signal: controller.signal,
        });
      } catch {
        if (controller.signal.aborted) {
          throw new HttpComparisonError('The HTTP comparison request timed out.');
        }
        if (attempt === 1) {
          continue;
        }
        throw new HttpComparisonError('The HTTP comparison request failed.');
      }
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status >= 500 && attempt === 1) {
          continue;
        }
        throw new HttpComparisonError(`The HTTP comparison request returned status ${response.status}. Redirects are not followed.`);
      }
      return await readBody(response);
    }
    throw new HttpComparisonError('The HTTP comparison request failed.');
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error('The HTTP comparison request timed out.');
    }
    // Never propagate fetch/body errors containing URLs, headers or response data.
    if (error instanceof HttpComparisonError) {
      throw error;
    }
    throw new Error('The HTTP comparison response could not be read.');
  } finally {
    clearTimeout(timer);
  }
}
