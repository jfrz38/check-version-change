import * as core from '@actions/core';
import * as github from '@actions/github';
import type { ActionOutputs } from './types';
import { CargoEcosystem } from './ecosystems/cargo/ecosystem';
import { parseCargoToml } from './ecosystems/cargo/parser';
import { fetchCratesIoPublishedVersion } from './ecosystems/cargo/registry';
import { ecosystemRegistry, EcosystemRegistry, parseLocalPackageFile, detectRegistryFromFile, parseLocalPackageFileForRegistry } from './ecosystems/ecosystem-registry';
import { GoEcosystem } from './ecosystems/go/ecosystem';
import { parseGoMod } from './ecosystems/go/parser';
import { fetchGoProxyPublishedVersion } from './ecosystems/go/registry';
import { MavenCentralEcosystem } from './ecosystems/maven-central/ecosystem';
import { parseGradleBuildFile } from './ecosystems/maven-central/gradle';
import { parsePomXml } from './ecosystems/maven-central/pom';
import { fetchMavenCentralPublishedVersion } from './ecosystems/maven-central/registry';
import { NpmEcosystem } from './ecosystems/npm/ecosystem';
import { parsePackageJson } from './ecosystems/npm/parser';
import { fetchNpmPublishedVersion } from './ecosystems/npm/registry';
import { PypiEcosystem } from './ecosystems/pypi/ecosystem';
import { parsePyProjectToml } from './ecosystems/pypi/pyproject';
import { fetchPypiPublishedVersion } from './ecosystems/pypi/registry';
import { parseSetupPy } from './ecosystems/pypi/setup-py';
import { VsCodeMarketplaceEcosystem } from './ecosystems/vscode-marketplace/ecosystem';
import { parseVsCodeExtensionPackageJson } from './ecosystems/vscode-marketplace/parser';
import { fetchVsCodeMarketplacePublishedVersion } from './ecosystems/vscode-marketplace/registry';
import { compareSemverVersions } from './utils/semver';
import { listFilesAtGitRef, readFileAtGitRef, resolveCompareFilePathAtGitRef, resolveGitCompareRef } from './utils/git';
import { fetchJsonWithRetry } from './utils/http';
import { extractVersionFromPattern, countCaptureGroups } from './utils/version-pattern';
import { parseLocalPackageContent, parseLocalPackageContentForRegistry } from './ecosystems/ecosystem-registry';
import { CompareVersionRequest } from './application/compare-version-request';
import { compareVersion, executeCompareVersion } from './application/compare-version-use-case';
import { assertVersionFailurePolicy, type VersionFailurePolicy } from './application/version-failure-policy';
import { CompareSource } from './domain/value-objects/compare-source';
import { FileFormat } from './domain/value-objects/file-format';

function getBooleanInput(name: string, defaultValue: boolean): boolean {
  const rawValue = core.getInput(name);
  if (!rawValue) {
    return defaultValue;
  }

  const normalized = rawValue.trim().toLowerCase();
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }

  throw new Error(`Input "${name}" must be either "true" or "false".`);
}

function setOutputs(outputs: ActionOutputs): void {
  core.setOutput('changed', String(outputs.changed));
  core.setOutput('local-version', outputs.localVersion);
  core.setOutput('compared-version', outputs.comparedVersion);
  core.setOutput('published-version', outputs.publishedVersion);
  core.setOutput('is-higher', String(outputs.isHigher));
  core.setOutput('registry-detected', outputs.registryDetected);
  core.setOutput('package-name-detected', outputs.packageNameDetected);
  core.setOutput('comparison-source-detected', outputs.comparisonSourceDetected);
  core.setOutput('compare-ref-resolved', outputs.compareRefResolved);
  core.setOutput('compare-file-path-resolved', outputs.compareFilePathResolved);
  core.setOutput('oci-tag-exists', String(outputs.ociTagExists));
  core.setOutput('oci-manifest-digest', outputs.ociManifestDigest);
  core.setOutput('oci-reference-resolved', outputs.ociReferenceResolved);
}

export const internal = {
  compareSemverVersions,
  countCaptureGroups,
  detectRegistryFromFile,
  ecosystemRegistry,
  EcosystemRegistry,
  CargoEcosystem,
  GoEcosystem,
  extractVersionFromPattern,
  fetchCratesIoPublishedVersion,
  fetchGoProxyPublishedVersion,
  fetchJsonWithRetry,
  fetchMavenCentralPublishedVersion,
  fetchNpmPublishedVersion,
  fetchPypiPublishedVersion,
  fetchVsCodeMarketplacePublishedVersion,
  MavenCentralEcosystem,
  NpmEcosystem,
  parseCargoToml,
  parseGoMod,
  parseLocalPackageContent,
  parseLocalPackageContentForRegistry,
  parseLocalPackageFile,
  parseLocalPackageFileForRegistry,
  parseGradleBuildFile,
  parsePackageJson,
  parsePomXml,
  parsePyProjectToml,
  parseSetupPy,
  parseVsCodeExtensionPackageJson,
  PypiEcosystem,
  VsCodeMarketplaceEcosystem,
  readFileAtGitRef,
  listFilesAtGitRef,
  resolveCompareFilePathAtGitRef,
  resolveGitCompareRef,
  CompareSource,
  FileFormat,
  CompareVersionRequest,
  assertVersionFailurePolicy,
  compareVersion,
  executeCompareVersion,
};

export async function run(): Promise<ActionOutputs> {
  const failurePolicy: VersionFailurePolicy = {
    failOnUnchanged: getBooleanInput('fail-on-unchanged', false),
    failOnNotHigher: getBooleanInput('fail-on-not-higher', false),
  };
  const ociToken = core.getInput('oci-token').trim();
  if (ociToken) {
    core.setSecret(ociToken);
  }
  const request = new CompareVersionRequest({
    compareUrl: core.getInput('compare-url'),
    compareVersionPattern: core.getInput('compare-version-pattern'),
    compareJsonPointer: core.getInput('compare-json-pointer'),
    compareHttpHeaders: core.getInput('compare-http-headers'),
    cwd: process.cwd(),
    registry: (core.getInput('registry') || 'auto').trim().toLowerCase() as never,
    compareSource: CompareSource.fromInput(core.getInput('compare-source')),
    fileFormat: FileFormat.fromInput(core.getInput('file-format')),
    filePath: core.getInput('file-path', { required: true }).trim(),
    compareFilePath: core.getInput('compare-file-path').trim(),
    packageNameOverride: core.getInput('package-name').trim(),
    compareRef: core.getInput('compare-ref').trim(),
    allowMissingCompareFile: getBooleanInput('allow-missing-compare-file', false),
    versionPattern: core.getInput('version-pattern').trim(),
    compareSemver: getBooleanInput('compare-semver', true),
    ociRepository: core.getInput('oci-repository'),
    ociTagPattern: core.getInput('oci-tag-pattern'),
    ociUsername: core.getInput('oci-username').trim() || github.context.actor,
    ociToken,
  });
  for (const value of Object.values(request.httpOptions?.headers ?? {})) {
    if (value) {
      core.setSecret(value);
    }
  }
  if (request.compareSource.isOci() && failurePolicy.failOnNotHigher) {
    throw new Error('The "fail-on-not-higher" input cannot be used with compare-source "oci".');
  }
  const result = await executeCompareVersion(request);
  if (result.warning) {
    core.warning(`Semver comparison skipped: ${result.warning}`);
  }
  const outputs = result.outputs;

  setOutputs(outputs);
  assertVersionFailurePolicy(outputs, failurePolicy);
  return outputs;
}

if (require.main === module) {
  run().catch((error) => {
    core.setFailed(error instanceof Error ? error.message : String(error));
  });
}
