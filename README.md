# Check Version Change

[![CI](https://github.com/jfrz38/check-version-change/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/jfrz38/check-version-change/actions/workflows/ci.yml)
[![GitHub release](https://img.shields.io/github/v/release/jfrz38/check-version-change?display_name=tag)](https://github.com/jfrz38/check-version-change/releases)
[![GitHub Marketplace](https://img.shields.io/badge/marketplace-check--version--change-blue?logo=githubactions)](https://github.com/marketplace/actions/check-version-change)
[![License](https://img.shields.io/github/license/jfrz38/check-version-change)](LICENSE)

`check-version-change` is a production-oriented GitHub Action that compares a version declared in your repository with either the latest version published to a package registry or marketplace, an exact OCI tag, a version exposed at an HTTPS URL, or the version stored in another Git ref, then exposes the result as workflow outputs.

Use it to gate publish jobs, detect whether a package version changed in a pull request, check whether its OCI tag already exists, or compare the current project version against `npm`, `PyPI`, `Maven Central`, `crates.io`, the `Go module proxy`, or the `VS Code Marketplace`.

## Quick Start

Compare the version in `package.json` against the version in the pull request base ref:

```yaml
name: Check version

on:
  pull_request:

jobs:
  version:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - id: version-check
        uses: jfrz38/check-version-change@v1
        with:
          file-path: package.json

      - name: Print result
        run: |
          echo "changed=${{ steps.version-check.outputs.changed }}"
          echo "local=${{ steps.version-check.outputs.local-version }}"
          echo "compared=${{ steps.version-check.outputs.compared-version }}"
          echo "is-higher=${{ steps.version-check.outputs.is-higher }}"
```

By default, the action uses `compare-source: git-ref`. On pull requests it compares against the base commit or base branch.

## Publish Gate Example

Run a publish step only when the local version is different and semver-greater than the version in the target ref:

```yaml
name: Publish when version changes

on:
  push:
    branches: [main]

jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - id: version-check
        uses: jfrz38/check-version-change@v1
        with:
          file-path: package.json
          compare-ref: HEAD^

      - name: Publish package
        if: steps.version-check.outputs.changed == 'true' && steps.version-check.outputs.is-higher == 'true'
        run: npm publish
```

## Registry Example

Compare the local version against the latest version published to the matching registry:

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: pyproject.toml
    compare-source: registry
```

When `registry: auto`, the registry is detected from the file type.

For VS Code extensions, pass the registry explicitly because `package.json` defaults to npm detection:

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: package.json
    compare-source: registry
    registry: vscode-marketplace
```

## Raw File Example

Use `file-format: raw` to compare a version extracted from any file against the same file in another Git ref or a version exposed at an HTTPS URL. Raw mode requires `compare-source: git-ref` or `http` and a `version-pattern` with exactly one capture group:

```yaml
- id: generator-version
  uses: jfrz38/check-version-change@v1
  with:
    file-path: wrapper/openapitools.json
    compare-source: git-ref
    compare-ref: HEAD^
    file-format: raw
    version-pattern: '"version"\s*:\s*"([^"]+)"'
```

For example, this extracts `7.14.0` from a nested value without interpreting the file as `package.json`:

```json
{
  "generator-cli": {
    "version": "7.14.0"
  }
}
```

Raw mode accepts any filename or extension, does not select or query a registry, and does not require a package name. `package-name-detected` is empty unless `package-name` is provided explicitly.

## OCI / GHCR Example

Check whether the OCI tag corresponding to the local package version already exists:

```yaml
permissions:
  contents: read
  packages: read

steps:
  - uses: actions/checkout@v4

  - id: version-check
    uses: jfrz38/check-version-change@v1
    with:
      file-path: package.json
      compare-source: oci
      oci-repository: ghcr.io/acme/my-plugin
      oci-tag-pattern: 'v{version}'
      oci-token: ${{ secrets.GITHUB_TOKEN }}

  - name: Create release
    if: steps.version-check.outputs.oci-tag-exists == 'false'
    run: ./create-release.sh
```

When `package.json` contains version `1.2.3`, this checks `ghcr.io/acme/my-plugin:v1.2.3`. Public repositories can omit `oci-token`. The action only checks tag existence and returns its manifest digest; it does not download or compare artifact contents.

## HTTP Comparison

Compare a local version with a version exposed at any HTTPS URL. The URL and response format are chosen by you: `/version` is not a standard endpoint and is not created by this action or by Cloudflare Workers.

For JSON, use a **JSON Pointer** to select a non-empty string:

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: package.json
    compare-source: http
    compare-url: https://app.example.com/metadata
    compare-json-pointer: /build/version
    compare-http-headers: |
      {"Authorization": ${{ toJSON(format('Bearer {0}', secrets.VERSION_ENDPOINT_TOKEN)) }}}
```

For `{"build":{"version":"1.2.3"}}`, `/build/version` selects `1.2.3`. Arrays use indices, such as `/releases/0/version`. Escape `/` in a key as `~1` and `~` as `~0`. JSON Pointer is not jq or JSONPath: filters, transformations, URI fragments (`#/version`) and selecting the document root are not supported. Numbers, objects, arrays, booleans and null are rejected rather than converted to strings. Omit `compare-http-headers` for public endpoints.

For text, use a regex with exactly one capture group:

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: VERSION
    file-format: raw
    version-pattern: 'local = (\S+)'
    compare-source: http
    compare-url: https://app.example.com/release.txt
    compare-version-pattern: 'release: (\S+)'
```

The local `version-pattern` and remote `compare-version-pattern` are independent. Remote regex uses JavaScript syntax with the multiline flag and extracts the first match. Provide exactly one of `compare-version-pattern` or `compare-json-pointer`; HTTP-specific inputs are rejected with other comparison sources.

HTTP comparisons reuse `changed`, `compared-version`, `published-version`, `is-higher` and the existing failure policies. `comparison-source-detected` is `http`; Git, registry and OCI outputs retain their neutral values. This compares the version **reported by the URL**, not code or artifact identity, nor every version participating in a gradual deployment.

### HTTP limits and security

- GET over HTTPS only, with no embedded URL credentials or fragments. Redirects are rejected: configure the final URL.
- A 10-second total timeout covers the request, retry and body reading. Network failures before receiving a response and 5xx statuses are retried once; other statuses and body-reading errors fail without retry.
- Responses are limited to 1 MiB. A 404, invalid JSON, missing field, empty version or failed regex is an error, not an initial version. `allow-missing-compare-file` applies only to Git.
- Optional headers must be a JSON object of string values. Transport headers such as `Host`, `Content-Length`, `Connection` and `Transfer-Encoding` cannot be overridden. Header values are masked as secrets; request URLs, headers and response bodies are not included in HTTP errors.
- Keep credentials in GitHub Secrets and use `toJSON` when interpolating them into the header object. No Cloudflare Account ID or API token is needed unless the URL you choose itself requires them.
- Treat URLs and extraction patterns as trusted workflow configuration. Never use untrusted PR-controlled configuration with privileged secrets or access to private runner networks.
- The action requests `Cache-Control: no-cache`, but cannot guarantee the origin or intermediary returns current metadata. Publish accurate version metadata and configure caching appropriately.

## Supported Files

| File | Registry |
| --- | --- |
| `package.json` | npm |
| `pyproject.toml` | PyPI |
| `setup.py` | PyPI |
| `pom.xml` | Maven Central |
| `build.gradle` | Maven Central |
| `build.gradle.kts` | Maven Central |
| `Cargo.toml` | crates.io |
| `go.mod` | Go module proxy |
| `package.json` with `registry: vscode-marketplace` | VS Code Marketplace |

With `file-format: raw`, any text file can be used when comparing against a Git ref or an HTTPS URL.

Cargo packages may inherit their version from `[workspace.package]` by declaring `version.workspace = true`. The action resolves both automatically discovered parent workspaces and an explicit `[package].workspace` path, including when reading the package from another Git ref.

## Inputs

| Input | Required | Default | Description |
| --- | --- | --- | --- |
| `file-path` | Yes | - | Path to a supported package manifest, or any file when `file-format=raw`. |
| `file-format` | No | `auto` | `auto` uses a supported ecosystem parser. `raw` extracts with `version-pattern` and is only valid with `compare-source=git-ref` or `http`. |
| `package-name` | No | detected | Override the package name used for registry lookup. |
| `registry` | No | `auto` | Registry to query: `auto`, `npm`, `pypi`, `maven-central`, `crates-io`, `go-proxy`, or `vscode-marketplace`. |
| `compare-source` | No | `git-ref` | Comparison source: `git-ref`, `registry`, `oci`, or `http`. |
| `compare-url` | With HTTP | - | Absolute HTTPS URL. Embedded credentials, fragments and redirects are not supported. |
| `compare-version-pattern` | One HTTP extractor | - | Regex with exactly one capture group extracting the remote version. |
| `compare-json-pointer` | One HTTP extractor | - | Non-empty JSON Pointer selecting a remote version string; mutually exclusive with `compare-version-pattern`. |
| `compare-http-headers` | No | - | JSON object of string-valued request headers, only valid with HTTP. |
| `compare-ref` | No | PR base ref | Git ref to compare against when `compare-source=git-ref`. |
| `compare-file-path` | No | `file-path` | File path to read from the target ref when `compare-source=git-ref`. |
| `allow-missing-compare-file` | No | `false` | When `true`, treat a missing comparison file at the target Git ref as an initial version instead of failing. |
| `version-pattern` | No | parser default | Custom regex used to extract the version. Required with `file-format=raw` and must contain exactly one capture group. |
| `compare-semver` | No | `true` | Compute `is-higher` with semver when both versions are semver-compatible. |
| `fail-on-unchanged` | No | `false` | Fail the action when the local version does not differ from the compared version. This is the main publish-gate input for preventing duplicate versions. |
| `fail-on-not-higher` | No | `false` | Optional stricter policy: fail when a compared version exists and the local version is not semver-greater. Useful only when your release process requires monotonically increasing versions. |
| `oci-repository` | With OCI | - | OCI repository without a scheme or tag, for example `ghcr.io/acme/my-plugin`. |
| `oci-tag-pattern` | No | `{version}` | OCI tag template. It must contain `{version}`, for example `v{version}`. |
| `oci-username` | No | GitHub actor | Username used when exchanging `oci-token` for registry access. |
| `oci-token` | No | - | Token for a private OCI repository. GHCR accepts `GITHUB_TOKEN` when the workflow has package access. |

## Outputs

| Output | Description |
| --- | --- |
| `changed` | `true` when the local version differs from the compared version, or when no compared version exists. |
| `local-version` | Version detected in the repository file. |
| `compared-version` | Version used as the comparison target. |
| `published-version` | Legacy alias for `compared-version`. |
| `is-higher` | `true` when `compare-semver=true` and the local version is semver-greater than the compared version. |
| `registry-detected` | Registry used for lookup, or an empty string for other comparison sources. |
| `package-name-detected` | Package name used for lookup. In raw mode, the explicit `package-name` or an empty string. |
| `comparison-source-detected` | Comparison source used by the action. |
| `compare-ref-resolved` | Resolved Git ref used when `compare-source=git-ref`. |
| `compare-file-path-resolved` | Resolved file path used when `compare-source=git-ref`. |
| `oci-tag-exists` | `true` when the resolved OCI tag exists. |
| `oci-manifest-digest` | Digest of the existing OCI manifest, otherwise empty. |
| `oci-reference-resolved` | Fully resolved OCI repository and tag, otherwise empty. |

## Comparison Modes

### Git Ref

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: package.json
    compare-source: git-ref
```

This is the default mode. The action reads the same project file from another Git ref and compares that version with the current workspace.

On `pull_request` events, `compare-ref` can be omitted because the action uses the pull request base ref. For other events, pass `compare-ref` explicitly:

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: package.json
    compare-source: git-ref
    compare-ref: origin/main
```

Use `fetch-depth: 0` with `actions/checkout` when comparing against another branch or commit.

When introducing a package for the first time, the file may not exist in the target ref. Set `allow-missing-compare-file: true` to complete successfully with `changed: true`, an empty `compared-version`, and `is-higher: false`. The default is `false`, which preserves the error for a missing file.

For a manually dispatched workflow, expose the action input as a boolean:

```yaml
on:
  workflow_dispatch:
    inputs:
      allow_missing_compare_file:
        description: Allow an initial version when the file is absent from the comparison ref
        required: true
        default: false
        type: boolean

# ...
- uses: jfrz38/check-version-change@v1
  with:
    file-path: package.json
    compare-ref: main
    allow-missing-compare-file: ${{ inputs.allow_missing_compare_file }}
```

### Registry

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: package.json
    compare-source: registry
```

Registry mode compares the local version with the latest published package version.

### OCI Tag

OCI mode checks the exact tag generated from the local version rather than searching for a latest version:

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: Cargo.toml
    compare-source: oci
    oci-repository: ghcr.io/acme/my-component
    oci-tag-pattern: '{version}'
```

If the tag does not exist, `changed` is `true` and `compared-version` is empty. If it exists, `changed` is `false`, `compared-version` equals the local version, and `oci-manifest-digest` contains the digest returned by the registry.

`fail-on-unchanged: true` can be used to fail when the tag already exists. `fail-on-not-higher` is not supported in OCI mode because this mode checks one exact tag and does not order registry versions.

## More Examples

### npm

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: package.json
    compare-source: registry
```

### PyPI

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: pyproject.toml
    compare-source: registry
```

### Maven Central

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: pom.xml
    compare-source: registry
```

For Gradle projects:

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: build.gradle
    compare-source: registry
```

### crates.io

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: Cargo.toml
    compare-source: registry
```

### Go Modules

`go.mod` does not define a standard local package version field, so provide `version-pattern`:

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: go.mod
    compare-source: registry
    version-pattern: 'version\s*=\s*"([^"]+)"'
```

### VS Code Marketplace

For VS Code extensions, use `registry: vscode-marketplace` explicitly. The action reads `version` from `package.json` and looks up the Marketplace extension using `publisher.name`.

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: package.json
    compare-source: registry
    registry: vscode-marketplace
```

### Custom Version Pattern

Use `version-pattern` when the version is stored in a custom field:

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: pyproject.toml
    version-pattern: 'build_version\s*=\s*"([^"]+)"'
```

The regex is applied to the full file contents and must contain exactly one capture group. With the default `file-format: auto`, the file must still be a supported package manifest. Use `file-format: raw` to bypass ecosystem parsing and compare an arbitrary file against another Git ref.

### Different File In Target Ref

```yaml
- id: version-check
  uses: jfrz38/check-version-change@v1
  with:
    file-path: apps/web/package.json
    compare-source: git-ref
    compare-ref: origin/main
    compare-file-path: package.json
```

## Version Comparison

`changed` uses exact string comparison:

| Local version | Compared version | `changed` |
| --- | --- | --- |
| `1.2.0` | `1.1.0` | `true` |
| `1.2.0` | `1.2.0` | `false` |
| `1.2.0` | none | `true` |

`is-higher` is only `true` when:

- `compare-semver` is `true`
- both versions are semver-compatible
- the local version is greater than the compared version

This lets you distinguish "changed" from "safe to publish as a higher semver version".

## Failing Publish Gates

For publish workflows, enable `fail-on-unchanged` to make the action fail when the local version already exists in the comparison source:

```yaml
- id: version-check
  name: Check version can be published
  uses: jfrz38/check-version-change@v1
  with:
    file-path: package.json
    package-name: my-package
    compare-source: registry
    registry: npm
    fail-on-unchanged: true
```

`fail-on-unchanged` is the main publish-gate flag. It prevents publishing the exact same version twice while still allowing valid workflows such as backports, maintaining older major versions, prerelease channels, or registry-specific version policies.

If your project also requires every published version to be semver-greater than the compared version, enable the stricter optional policy:

```yaml
fail-on-not-higher: true
```

`fail-on-not-higher` is intentionally opt-in and more niche. It can reject valid publish workflows when the latest published version is not the only version line you maintain.

Outputs are still set before the action fails, so diagnostic steps can inspect values such as `local-version`, `compared-version`, `changed`, and `is-higher`.
