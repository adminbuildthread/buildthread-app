/**
 * Printed QR codes and in-app scans all use this address.
 * Change it here only. Codes already on site keep the previous address until they are reprinted.
 */
export const locationLinkConfig = {
  webOrigin: 'https://buildthread.uk',
  path: '/l',
  appScheme: 'buildthreadapp',
} as const;

export type LocationLinkTarget = {
  projectId: string;
  locationId: string;
};

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function configuredHost(): string {
  return new URL(locationLinkConfig.webOrigin).host;
}

function hostMatches(hostname: string): boolean {
  const host = configuredHost();
  return hostname === host || hostname === `www.${host}`;
}

function decodeSegment(value: string): string | null {
  try {
    const decoded = decodeURIComponent(value);
    return ID_PATTERN.test(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

export function parseLocationPath(pathname: string): LocationLinkTarget | null {
  const parts = pathname.split('/').filter(Boolean);
  const prefix = locationLinkConfig.path.replace(/^\/+|\/+$/g, '');
  if (parts.length !== 3 || parts[0] !== prefix) {
    return null;
  }
  const projectId = decodeSegment(parts[1] ?? '');
  const locationId = decodeSegment(parts[2] ?? '');
  if (!projectId || !locationId) {
    return null;
  }
  return { projectId, locationId };
}

export function parseLocationLink(value: string): LocationLinkTarget | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith('/')) {
    return parseLocationPath(trimmed.split('?')[0]?.split('#')[0] ?? trimmed);
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  if (url.protocol === 'https:' || url.protocol === 'http:') {
    if (!hostMatches(url.hostname)) {
      return null;
    }
    return parseLocationPath(url.pathname);
  }

  if (url.protocol === `${locationLinkConfig.appScheme}:`) {
    const path = url.hostname ? `/${url.hostname}${url.pathname}` : url.pathname;
    return parseLocationPath(path);
  }

  return null;
}

export function locationRecordUrl(projectId: string, locationId: string): string {
  return `${locationLinkConfig.webOrigin}${locationLinkConfig.path}/${encodeURIComponent(projectId)}/${encodeURIComponent(locationId)}`;
}

export function locationAppUrl(projectId: string, locationId: string): string {
  const prefix = locationLinkConfig.path.replace(/^\/+/, '');
  return `${locationLinkConfig.appScheme}://${prefix}/${encodeURIComponent(projectId)}/${encodeURIComponent(locationId)}`;
}

export function shortLocationId(locationId: string): string {
  const trimmed = locationId.trim();
  if (trimmed.length <= 6) {
    return trimmed.toUpperCase();
  }
  return trimmed.slice(-6).toUpperCase();
}
