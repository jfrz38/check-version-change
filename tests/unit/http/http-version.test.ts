import { describe, expect, it, vi } from 'vitest';
import { HttpComparisonOptions } from '../../../src/application/http-comparison-options';
import { fetchVersionText } from '../../../src/utils/http-version';

const options = new HttpComparisonOptions({
  compareUrl: 'https://example.test/version?key=fake-url-secret',
  compareJsonPointer: '/version',
  compareHttpHeaders: '{"Authorization":"Bearer fake-header-secret"}',
});

describe('HTTP version transport', () => {
  it('uses GET and refuses redirects while sending configured headers', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"version":"1.0.0"}'));
    expect(await fetchVersionText(options, fetchImpl)).toBe('{"version":"1.0.0"}');
    expect(fetchImpl).toHaveBeenCalledWith(options.url, expect.objectContaining({
      method: 'GET', redirect: 'manual',
      headers: expect.objectContaining({ authorization: 'Bearer fake-header-secret', accept: 'application/json' }),
    }));
  });

  it.each([301, 302, 307, 400, 401, 403, 404])('does not retry or follow status %s', async (status) => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response('private response', { status }));
    await expect(fetchVersionText(options, fetchImpl)).rejects.toThrow(`status ${status}`);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('retries a server error once', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response('1.0.0'));
    expect(await fetchVersionText(options, fetchImpl)).toBe('1.0.0');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('stops after two server errors', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () => new Response('', { status: 500 }));
    await expect(fetchVersionText(options, fetchImpl)).rejects.toThrow('status 500');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('sanitizes network failures after two attempts', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new Error('fake-url-secret fake-header-secret'));
    await expect(fetchVersionText(options, fetchImpl)).rejects.toThrow(/^The HTTP comparison request failed\.$/);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('retries a transient network failure', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(new Response('ok'));
    expect(await fetchVersionText(options, fetchImpl)).toBe('ok');
  });

  it.each([true, false])('limits response bytes with Content-Length=%s', async (withLength) => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new Uint8Array(1024 * 1024 + 1)); },
      cancel,
    });
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(stream, {
      headers: withLength ? { 'content-length': String(1024 * 1024 + 1) } : {},
    }));
    await expect(fetchVersionText(options, fetchImpl)).rejects.toThrow('exceeds 1 MiB');
    expect(cancel).toHaveBeenCalled();
  });

  it('sanitizes body read errors', async () => {
    const stream = new ReadableStream({ start(controller) { controller.error(new Error('private response')); } });
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(stream));
    await expect(fetchVersionText(options, fetchImpl)).rejects.toThrow(/^The HTTP comparison response could not be read\.$/);
  });

  it('decodes UTF-8 characters split across chunks and accepts the exact size limit', async () => {
    const bytes = new TextEncoder().encode('é');
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 1));
        controller.enqueue(bytes.slice(1));
        controller.enqueue(new TextEncoder().encode('a'.repeat(1024 * 1024 - 2)));
        controller.close();
      },
    });
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(stream));
    const text = await fetchVersionText(options, fetchImpl);
    expect(text.startsWith('é')).toBe(true);
    expect(new TextEncoder().encode(text).byteLength).toBe(1024 * 1024);
  });

  it('aborts a stalled request without retrying', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('secret')), { once: true });
    }));
    await expect(fetchVersionText(options, fetchImpl, 5)).rejects.toThrow('timed out');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('shares the time budget across retries and body reading', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockImplementationOnce(async (_url, init) => new Response(new ReadableStream({
        start(controller) {
          init?.signal?.addEventListener('abort', () => controller.error(new Error('secret')), { once: true });
        },
      })));
    await expect(fetchVersionText(options, fetchImpl, 10)).rejects.toThrow('timed out');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
