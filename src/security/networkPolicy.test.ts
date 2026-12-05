import { isAllowedUrl } from './networkPolicy';

const prod = { dev: false };
const dev = { dev: true };

describe('isAllowedUrl', () => {
  it.each([
    'https://gmail.googleapis.com/gmail/v1/users/me/messages',
    'https://oauth2.googleapis.com/token',
    'https://accounts.google.com/o/oauth2/v2/auth',
  ])('allows %s', (url) => {
    expect(isAllowedUrl(url, prod)).toBe(true);
  });

  it.each([
    'https://api.segment.io/v1/track',
    'https://sentry.io/api/1/store',
    'https://firebaselogging.googleapis.com/x',
    'https://gmail.googleapis.com.evil.example/x',
    'https://evil.example/?u=https://gmail.googleapis.com',
    'http://gmail.googleapis.com/insecure',
    'not a url',
    '',
  ])('blocks %s', (url) => {
    expect(isAllowedUrl(url, prod)).toBe(false);
    expect(isAllowedUrl(url, dev)).toBe(false);
  });

  it('allows the Metro dev server only in dev builds', () => {
    expect(isAllowedUrl('http://10.0.2.2:8081/status', dev)).toBe(true);
    expect(isAllowedUrl('http://localhost:8081/symbolicate', dev)).toBe(true);
    expect(isAllowedUrl('http://10.0.2.2:8081/status', prod)).toBe(false);
    expect(isAllowedUrl('http://localhost:8081/symbolicate', prod)).toBe(false);
  });
});
