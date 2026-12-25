export const INSTAGRAM_SELECTORS = {
  // The logo also links to "/", but its label is the brand name in any language.
  homeLink: 'a[href="/"]:not(:has([aria-label="Instagram"]))',
  mainContent: 'main[role="main"], main',
  profileHeader: 'main[role="main"] header, main header',
  profileHeaderImages: 'main[role="main"] header img[alt], main header img[alt]',
  feedPosts: 'article',
  postProfileLinks: 'a[href]',
  postImages: 'img[alt]',
  // Labels are translated, so also match the bookmark icon's outline and filled
  // (already saved) shapes, which are the same in every language.
  postSaveIcons: [
    '[aria-label="Save"]',
    'svg[aria-label="Remove"]',
    'svg polygon[points="20 21 12 13.44 4 21 4 3 20 3 20 21"]',
    'svg path[d^="M20 22a.999.999"]',
  ].join(', '),
  openGraphUrl: 'meta[property="og:url"]',
  openGraphTitle: 'meta[property="og:title"]',
  openGraphImage: 'meta[property="og:image"]',
  navigationContainers: 'main[role="main"], main, main[role="main"] header, main header, article',
} as const;
