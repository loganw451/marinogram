import { describe, expect, it } from 'vitest';

import { classifyInstagramUrl } from './page-context';

describe('classifyInstagramUrl', () => {
  it.each([
    ['https://www.instagram.com/alice/', 'alice'],
    ['https://www.instagram.com/Alice.Smith_2', 'alice.smith_2'],
    ['https://www.instagram.com/alice/?hl=en#bio', 'alice'],
    ['/relative_user/', 'relative_user'],
  ])('classifies profile URL %s', (url, username) => {
    expect(classifyInstagramUrl(url)).toEqual({ kind: 'profile', username });
  });

  it.each([
    'https://www.instagram.com/',
    'https://www.instagram.com/explore/',
    'https://www.instagram.com/reels/',
    'https://www.instagram.com/reel/ABC123/',
    'https://www.instagram.com/direct/inbox/',
    'https://www.instagram.com/accounts/login/',
    'https://www.instagram.com/p/ABC123/',
    'https://www.instagram.com/stories/alice/123/',
    'https://www.instagram.com/alice/followers/',
    'https://www.instagram.com/bad-name/',
    'https://instagram.com/alice/',
    'https://example.com/alice/',
    'not a valid username path',
  ])('classifies non-profile URL %s', (url) => {
    expect(classifyInstagramUrl(url)).toEqual({ kind: 'non-profile' });
  });
});
