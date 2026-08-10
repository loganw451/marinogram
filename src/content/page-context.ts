const INSTAGRAM_ORIGIN = 'https://www.instagram.com';

const NON_PROFILE_ROUTES = new Set([
  'accounts',
  'about',
  'challenge',
  'developer',
  'direct',
  'emails',
  'explore',
  'legal',
  'oauth',
  'p',
  'reel',
  'reels',
  'settings',
  'stories',
  'your_activity',
]);

const USERNAME_PATTERN = /^[a-z0-9._]{1,30}$/i;

export type PageContext =
  | { kind: 'profile'; username: string }
  | { kind: 'non-profile' };

export function classifyInstagramUrl(input: string | URL): PageContext {
  let url: URL;
  try {
    url = input instanceof URL ? input : new URL(input, INSTAGRAM_ORIGIN);
  } catch {
    return { kind: 'non-profile' };
  }

  if (url.protocol !== 'https:' || url.hostname !== 'www.instagram.com') {
    return { kind: 'non-profile' };
  }

  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length !== 1) {
    return { kind: 'non-profile' };
  }

  const candidate = segments[0];
  if (
    candidate === undefined ||
    NON_PROFILE_ROUTES.has(candidate.toLowerCase()) ||
    !USERNAME_PATTERN.test(candidate)
  ) {
    return { kind: 'non-profile' };
  }

  return { kind: 'profile', username: candidate.toLowerCase() };
}
