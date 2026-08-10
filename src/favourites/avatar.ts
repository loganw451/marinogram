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
