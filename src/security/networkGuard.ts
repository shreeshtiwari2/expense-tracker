import { isAllowedUrl } from './networkPolicy';

export class BlockedRequestError extends Error {
  constructor(url: string) {
    super(`Blocked network request to a host outside the allowlist: ${safeOrigin(url)}`);
    this.name = 'BlockedRequestError';
  }
}

function safeOrigin(url: string): string {
  // Log the origin only: paths and query strings may carry user data.
  try {
    return new URL(url).origin;
  } catch {
    return '<unparseable url>';
  }
}

function urlOf(input: unknown): string {
  if (typeof input === 'string') return input;
  if (typeof input === 'object' && input !== null) {
    if ('href' in input && typeof input.href === 'string') return input.href; // URL
    if ('url' in input && typeof input.url === 'string') return input.url; // Request
  }
  return '';
}

let installed = false;

/**
 * Wraps global fetch so any request to a host outside the allowlist fails. Installed in every
 * build (see DECISIONS.md D-008); in dev it also logs loudly so a violation is noticed.
 * Native SDKs that do their own networking (Google Sign-In) are not covered; they are audited
 * per library instead.
 */
export function installNetworkGuard({ dev }: { dev: boolean }): void {
  if (installed) return;
  installed = true;
  const original = globalThis.fetch.bind(globalThis);
  const guardedFetch: typeof fetch = (...args) => {
    const url = urlOf(args[0]);
    if (!isAllowedUrl(url, { dev })) {
      const error = new BlockedRequestError(url);
      if (dev) console.error(`[network-guard] ${error.message}`);
      return Promise.reject(error);
    }
    return original(...args);
  };
  globalThis.fetch = guardedFetch;

  // React Native's fetch is built on XMLHttpRequest, and some libraries use XHR directly.
  const xhr = globalThis.XMLHttpRequest as typeof XMLHttpRequest | undefined;
  if (xhr) {
    const originalOpen = xhr.prototype.open;
    xhr.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
      const url = String(args[1]);
      if (!isAllowedUrl(url, { dev })) {
        const error = new BlockedRequestError(url);
        if (dev) console.error(`[network-guard] ${error.message}`);
        throw error;
      }
      return (originalOpen as (...a: unknown[]) => void).apply(this, args);
    } as typeof xhr.prototype.open;
  }
}
