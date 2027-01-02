import type { CompareSource as CompareSourceValue } from '../../types';

export class CompareSource {
  readonly value: CompareSourceValue;

  private constructor(value: CompareSourceValue) {
    this.value = value;
  }

  static fromInput(rawValue: string): CompareSource {
    const normalized = rawValue.trim().toLowerCase();
    if (!normalized || normalized === 'git-ref') {
      return new CompareSource('git-ref');
    }

    if (normalized === 'registry') {
      return new CompareSource('registry');
    }

    if (normalized === 'oci') {
      return new CompareSource('oci');
    }

    if (normalized === 'http') {
      return new CompareSource('http');
    }

    throw new Error(`Unsupported compare-source "${rawValue}". Expected "registry", "git-ref", "oci", or "http".`);
  }

  isRegistry(): boolean {
    return this.value === 'registry';
  }

  isGitRef(): boolean {
    return this.value === 'git-ref';
  }

  isOci(): boolean {
    return this.value === 'oci';
  }

  isHttp(): boolean {
    return this.value === 'http';
  }
}
