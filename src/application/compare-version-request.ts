import path from 'node:path';
import { CompareSource } from '../domain/value-objects/compare-source';
import { FileFormat } from '../domain/value-objects/file-format';
import type { RegistryInput } from '../types';
import { HttpComparisonOptions, type HttpComparisonInputs } from './http-comparison-options';

export interface CompareVersionRequestProps extends HttpComparisonInputs {
  cwd: string;
  filePath: string;
  compareFilePath?: string;
  packageNameOverride?: string;
  registry: RegistryInput;
  compareSource: CompareSource;
  fileFormat: FileFormat;
  compareRef?: string;
  allowMissingCompareFile: boolean;
  versionPattern?: string;
  compareSemver: boolean;
  ociRepository?: string;
  ociTagPattern?: string;
  ociUsername?: string;
  ociToken?: string;
}

export class CompareVersionRequest {
  readonly httpOptions?: HttpComparisonOptions;
  readonly cwd: string;
  readonly filePath: string;
  readonly compareFilePath: string;
  readonly hasExplicitCompareFilePath: boolean;
  readonly packageNameOverride: string;
  readonly registry: RegistryInput;
  readonly compareSource: CompareSource;
  readonly fileFormat: FileFormat;
  readonly compareRef: string;
  readonly allowMissingCompareFile: boolean;
  readonly versionPattern?: string;
  readonly compareSemver: boolean;
  readonly ociRepository: string;
  readonly ociTagPattern: string;
  readonly ociUsername: string;
  readonly ociToken: string;

  constructor(props: CompareVersionRequestProps) {
    if (props.compareSource.isHttp()) {
      this.httpOptions = new HttpComparisonOptions(props);
    } else if ([props.compareUrl, props.compareVersionPattern, props.compareJsonPointer, props.compareHttpHeaders].some((value) => value !== undefined && value !== '')) {
      throw new Error('HTTP comparison inputs require compare-source "http".');
    }
    this.cwd = props.cwd;
    this.filePath = path.resolve(props.cwd, props.filePath);
    this.hasExplicitCompareFilePath = Boolean(props.compareFilePath?.trim());
    this.compareFilePath = path.resolve(props.cwd, props.compareFilePath || props.filePath);
    this.packageNameOverride = props.packageNameOverride?.trim() || '';
    this.registry = props.registry;
    this.compareSource = props.compareSource;
    this.fileFormat = props.fileFormat;
    this.compareRef = props.compareRef?.trim() || '';
    this.allowMissingCompareFile = props.allowMissingCompareFile;
    this.versionPattern = props.versionPattern?.trim() || undefined;
    this.compareSemver = props.compareSemver;
    this.ociRepository = props.ociRepository?.trim() || '';
    this.ociTagPattern = props.ociTagPattern?.trim() || '{version}';
    this.ociUsername = props.ociUsername?.trim() || '';
    this.ociToken = props.ociToken?.trim() || '';
  }
}
