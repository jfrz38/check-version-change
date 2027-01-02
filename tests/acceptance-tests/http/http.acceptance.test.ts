import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTemporaryProject, runActionWithInputs } from '../../helpers/action-test-harness';

describe('HTTP version comparison acceptance', () => {
  let project: ReturnType<typeof createTemporaryProject> | undefined;
  afterEach(() => {
    project?.cleanup();
    vi.unstubAllGlobals();
  });

  function inputs(extra: Record<string, string> = {}) {
    project = createTemporaryProject({
      'package.json': '{"name":"example","version":"2.0.0"}',
      'VERSION': 'local = 2.0.0',
    });
    return {
      'file-path': project.filePath('package.json'),
      'compare-source': 'http',
      'compare-url': 'https://example.test/metadata',
      'compare-json-pointer': '/build/version',
      ...extra,
    };
  }

  it('compares a local manifest with JSON metadata using authentication', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"build":{"version":"1.0.0"}}'));
    vi.stubGlobal('fetch', fetchImpl);
    const { outputs } = await runActionWithInputs(inputs({
      'compare-http-headers': '{"Authorization":"Bearer fake-secret"}',
    }));
    expect(outputs).toMatchObject({
      changed: 'true', 'local-version': '2.0.0', 'compared-version': '1.0.0',
      'published-version': '1.0.0', 'is-higher': 'true', 'comparison-source-detected': 'http',
      'registry-detected': '', 'compare-ref-resolved': '', 'compare-file-path-resolved': '',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('supports independent local and remote regex patterns', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response('release: 2.0.0')));
    const config = inputs({
      'file-format': 'raw', 'version-pattern': 'local = (\\S+)',
      'compare-json-pointer': '', 'compare-version-pattern': 'release: (\\S+)',
    });
    config['file-path'] = project!.filePath('VERSION');
    const { outputs } = await runActionWithInputs(config);
    expect(outputs).toMatchObject({ changed: 'false', 'is-higher': 'false', 'package-name-detected': '' });
  });

  it.each(['fail-on-unchanged', 'fail-on-not-higher'])('enforces %s', async (policy) => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response('{"build":{"version":"2.0.0"}}')));
    await expect(runActionWithInputs(inputs({ [policy]: 'true' }))).rejects.toThrow();
  });

  it('supports disabling semver', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response('{"build":{"version":"1.0.0"}}')));
    const { outputs } = await runActionWithInputs(inputs({ 'compare-semver': 'false' }));
    expect(outputs).toMatchObject({ changed: 'true', 'is-higher': 'false' });
  });

  it('does not treat HTTP 404 as an initial version', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 404 })));
    await expect(runActionWithInputs(inputs({ 'allow-missing-compare-file': 'true' }))).rejects.toThrow('status 404');
  });

  it.each(['', 'release: '])('rejects an empty regex extraction from %s', async (body) => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response(body)));
    await expect(runActionWithInputs(inputs({
      'compare-json-pointer': '', 'compare-version-pattern': 'release: (.*)',
    }))).rejects.toThrow('non-empty version');
  });
});
