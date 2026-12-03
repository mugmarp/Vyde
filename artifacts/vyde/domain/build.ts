export interface BuildIdentity { sourceCommit: string | null; runUrl: string | null; variant: 'debug' | 'release' | null }

/** Validate legacy/untrusted extra data before displaying it or opening a link. */
export function installedBuildIdentity(value: unknown): BuildIdentity {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const sourceCommit = typeof raw.sourceCommit === 'string' && /^[a-f0-9]{40}$/i.test(raw.sourceCommit) ? raw.sourceCommit : null;
  const runUrl = sourceCommit && typeof raw.runUrl === 'string'
    && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+$/.test(raw.runUrl) ? raw.runUrl : null;
  return { sourceCommit, runUrl, variant: raw.variant === 'debug' || raw.variant === 'release' ? raw.variant : null };
}
