export function trustedInstagramAvatarUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' || !isInstagramImageHost(url.hostname)) {
    return undefined;
  }
  return url.href;
}

function isInstagramImageHost(hostname: string): boolean {
  return (
    hostname === 'cdninstagram.com' ||
    hostname.endsWith('.cdninstagram.com') ||
    hostname === 'fbcdn.net' ||
    hostname.endsWith('.fbcdn.net')
  );
}

/**
 * Instagram serves profile pictures from paths such as `/v/t51.2885-19/`. Unlike
 * the "profile picture" alt text, that marker is not translated.
 */
export function profilePictureUrl(
  image: HTMLImageElement,
  username: string,
): string | undefined {
  const label = image.alt.toLowerCase();
  if (!label.includes(username.toLowerCase())) return undefined;
  const avatarUrl = trustedInstagramAvatarUrl(image.currentSrc || image.src);
  if (avatarUrl === undefined) return undefined;
  return label.includes('profile picture') ||
    /\/t\d+\.\d+-19\//.test(new URL(avatarUrl).pathname)
    ? avatarUrl
    : undefined;
}
