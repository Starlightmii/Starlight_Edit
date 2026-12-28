/**
 * Runtime protocol & embedded-asset helpers so the standalone single-file HTML,
 * portable launchers, and native Rust binary all render the FULL UI artwork
 * and FULL demo project (including images, BGM, and voiceovers) offline.
 */

declare global {
  interface Window {
    __STAREDIT_EMBEDDED_ASSETS__?: Record<string, string>;
  }
}

function readProtocol(protocolOverride?: string): string {
  if (typeof protocolOverride === 'string') return protocolOverride;
  if (typeof window !== 'undefined' && window.location?.protocol) {
    return window.location.protocol;
  }
  return '';
}

export function isFileProtocol(protocolOverride?: string): boolean {
  return readProtocol(protocolOverride) === 'file:';
}

export function isLocalServerOrigin(protocolOverride?: string): boolean {
  const proto = readProtocol(protocolOverride);
  return proto === 'http:' || proto === 'https:';
}

export function getEmbeddedAssetDataUri(
  rawUrl: string | null | undefined,
  embeddedMapOverride?: Record<string, string>,
): string | null {
  if (!rawUrl) return null;
  const map =
    embeddedMapOverride ??
    (typeof window !== 'undefined' ? window.__STAREDIT_EMBEDDED_ASSETS__ : undefined);
  if (!map) return null;
  const hit = map[rawUrl];
  return typeof hit === 'string' && hit.startsWith('data:') ? hit : null;
}

export function decodeDataUriToArrayBuffer(dataUri: string): ArrayBuffer | null {
  if (!dataUri.startsWith('data:')) return null;
  const commaIdx = dataUri.indexOf(',');
  if (commaIdx === -1) return null;
  const meta = dataUri.slice(0, commaIdx);
  const body = dataUri.slice(commaIdx + 1);
  if (!meta.includes(';base64')) return null;
  try {
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  } catch {
    return null;
  }
}

export function resolveBrowserAssetUrl(
  rawUrl: string | null | undefined,
  protocolOverride?: string,
  embeddedMapOverride?: Record<string, string>,
): string | null {
  if (!rawUrl) return null;
  if (
    rawUrl.startsWith('data:') ||
    rawUrl.startsWith('blob:') ||
    rawUrl.startsWith('http://') ||
    rawUrl.startsWith('https://')
  ) {
    return rawUrl;
  }
  const embedded = getEmbeddedAssetDataUri(rawUrl, embeddedMapOverride);
  if (embedded) {
    return embedded;
  }
  if (isFileProtocol(protocolOverride) && rawUrl.startsWith('/')) {
    return null;
  }
  return rawUrl;
}

export function resolveProjectMediaUrl(
  rawUrl: string | null | undefined,
  projectId: string | null | undefined,
  protocolOverride?: string,
  embeddedMapOverride?: Record<string, string>,
): string | null {
  if (!rawUrl) return null;
  if (rawUrl.startsWith('procedural://')) return null;
  const direct = resolveBrowserAssetUrl(rawUrl, protocolOverride, embeddedMapOverride);
  if (
    rawUrl.startsWith('data:') ||
    rawUrl.startsWith('blob:') ||
    rawUrl.startsWith('http://') ||
    rawUrl.startsWith('https://') ||
    rawUrl.startsWith('/api/assets/file/') ||
    rawUrl.startsWith('/src/assets/') ||
    rawUrl.startsWith('/assets/')
  ) {
    return direct;
  }
  // Map relative project asset paths (e.g. "assets/song.mp3", "renders/clip.mp4")
  // straight to the Range-capable backend asset streaming route.
  if (projectId && isLocalServerOrigin(protocolOverride)) {
    const cleanRel = rawUrl.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
    if (cleanRel && !cleanRel.includes('..')) {
      const encodedPath = cleanRel
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');
      return `/api/assets/file/${encodeURIComponent(projectId)}/${encodedPath}`;
    }
  }
  return direct;
}
