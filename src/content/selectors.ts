export const INSTAGRAM_SELECTORS = {
  primaryNavigation: 'nav',
  mainContent: 'main[role="main"], main',
  profileHeader: 'main[role="main"] header, main header',
  profileHeaderImages: 'main[role="main"] header img[alt], main header img[alt]',
  feedPosts: 'article',
  postProfileLinks: 'a[href]',
  postHeaderImages: 'header img[alt]',
  postSaveIcons: '[aria-label="Save"]',
  openGraphUrl: 'meta[property="og:url"]',
  openGraphTitle: 'meta[property="og:title"]',
  openGraphImage: 'meta[property="og:image"]',
  navigationContainers: 'main[role="main"], main, main[role="main"] header, main header, article',
} as const;
