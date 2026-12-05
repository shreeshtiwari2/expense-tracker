/**
 * Non-negotiable #1: the only network destinations are Google OAuth / Gmail and the signed
 * rule-pack host. Everything else is refused.
 */
export const ALLOWED_HOSTS: readonly string[] = [
  'accounts.google.com',
  'oauth2.googleapis.com',
  'openidconnect.googleapis.com',
  'gmail.googleapis.com',
  // Rule-pack host is not chosen yet (PRD 7: static CDN or GitHub Releases). Add the exact
  // host here in Phase 4. See DECISIONS.md D-009.
];

const DEV_HOST =
  /^(localhost|127\.0\.0\.1|10\.0\.2\.2|10\.0\.3\.2|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/;

export function isAllowedUrl(url: string, { dev }: { dev: boolean }): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  // Metro, the dev client and Hermes inspector live on the dev machine. Dev builds only.
  if (
    dev &&
    (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'ws:')
  ) {
    if (DEV_HOST.test(host)) return true;
  }
  if (parsed.protocol !== 'https:') return false;
  return ALLOWED_HOSTS.includes(host);
}
