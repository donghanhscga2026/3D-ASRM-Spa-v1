import * as THREE from 'three';

/**
 * Deterministic renderOrder constants for layered 3D portrait meshes
 * so transparent face overlays never z-fight or occlude the character texture.
 */
export const PORTRAIT_RENDER_ORDER = {
  portrait: 1,
  paint: 2,
  cheek: 3,
  moodVeil: 4,
  blemish: 5,
} as const;

/**
 * Pure source-over feathered oval alpha mask for Three.js `alphaMap`.
 *
 * IMPORTANT: Three.js `alphaMap` ONLY reads the GREEN channel (`.g`) of the
 * texture and ignores canvas alpha (`a`). Previous `destination-in` calls left
 * RGB unchanged on edge fades — this version writes genuine RGB grayscale so
 * `.g` smoothly fades 255 (center face) -> 0 (outer borders) while keeping all
 * facial landmarks 100% opaque.
 */
export function createFeatheredPortraitAlpha(
  edgePadPx = 18,
  featherPx = 46
): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  const pad = Math.max(0, edgePadPx);
  const feather = Math.max(18, featherPx);

  // Organic head/shoulder silhouette. The source illustrations include themed
  // rooms and upright bodies; keeping only head, hair and shoulders lets the
  // 3D pillow/bed/blanket define the reclining spa pose instead of showing a
  // rectangular picture. AlphaMap reads green, so write grayscale RGB.
  const organicHeadShoulderMask = (x: number, y: number): number => {
    const head = Math.hypot((x - 256) / 198, (y - 238) / 212);
    const shoulders = Math.hypot((x - 256) / 218, (y - 402) / 112);
    const d = Math.min(head, shoulders);
    let a = Math.max(0, Math.min(1, (1.04 - d) / 0.16));
    // Fade the themed torso/props out before the foreground blanket.
    if (y > 300) {
      const sideLimit = Math.max(118, 218 - (y - 300) * 0.62);
      const dx = Math.abs(x - 256);
      if (dx > sideLimit) a *= Math.max(0, 1 - (dx - sideLimit) / 34);
    }
    if (y > 365) a *= Math.max(0, 1 - (y - 365) / 58);
    if (x < pad + feather) a *= Math.max(0, (x - pad) / feather);
    if (x > size - pad - feather) a *= Math.max(0, (size - pad - x) / feather);
    if (y < pad + feather) a *= Math.max(0, (y - pad) / feather);
    return a;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const v = Math.round(organicHeadShoulderMask(x, y) * 255);
      image.data[i] = v;
      image.data[i + 1] = v;
      image.data[i + 2] = v;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tiny 1x1 warm-cream placeholder DataTexture so portrait `MeshStandardMaterial`
 * always compiles with `USE_MAP` enabled from frame 0 — prevents stale unmapped
 * shader programs when `renderer.compile()` runs before the async portrait arrives.
 */
export function createPortraitPlaceholderTexture(): THREE.DataTexture {
  const data = new Uint8Array([248, 236, 240, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function isSameOriginUrl(url: string): boolean {
  if (typeof window === 'undefined') return true;
  if (url.startsWith('data:') || url.startsWith('blob:')) return true;
  try {
    return new URL(url, window.location.href).origin === window.location.origin;
  } catch {
    return true;
  }
}

function deriveThumbUrl(url: string): string | null {
  if (url.startsWith('/src/assets/images/') && !url.includes('/thumbs/')) {
    return url.replace('/src/assets/images/', '/src/assets/images/thumbs/');
  }
  return null;
}

function loadImageAttempt(
  url: string,
  crossOriginMode: 'none' | 'anonymous' | 'use-credentials'
): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    // CRITICAL: Do NOT assign img.crossOrigin = '' (HTML5 treats '' as 'anonymous').
    // Only set crossOrigin when explicitly requested so same-origin requests keep
    // cookies and avoid CORS rejection on proxied public URLs (matches CharacterAvatar).
    if (crossOriginMode === 'anonymous' || crossOriginMode === 'use-credentials') {
      img.crossOrigin = crossOriginMode;
    }

    let settled = false;
    const done = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };

    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        done(img);
      } else {
        done(null);
      }
    };
    img.onerror = () => done(null);
    img.src = url;
  });
}

/**
 * Loads a character portrait as a Three.js texture reliably on both local dev
 * and proxied/public deployments.
 *
 * Root cause fixed: `THREE.TextureLoader` defaults to `crossOrigin = 'anonymous'`,
 * which strips same-origin cookies and triggers CORS failures behind auth proxies
 * (e.g. shared preview URLs), leaving `portraitMat.map` null (a blank white oval).
 */
export function loadSafePortraitTexture(
  url: string,
  maxAnisotropy: number,
  onLoaded: (tex: THREE.Texture | null) => void
): void {
  if (!url) {
    onLoaded(null);
    return;
  }

  const sameOrigin = isSameOriginUrl(url);
  const thumbUrl = deriveThumbUrl(url);
  const attempts: Array<{ src: string; mode: 'none' | 'anonymous' | 'use-credentials' }> = sameOrigin
    ? [
        { src: url, mode: 'none' },
        { src: url, mode: 'use-credentials' },
        { src: url, mode: 'anonymous' },
        ...(thumbUrl ? [{ src: thumbUrl, mode: 'none' as const }] : []),
      ]
    : [
        { src: url, mode: 'anonymous' },
        { src: url, mode: 'use-credentials' },
        ...(thumbUrl ? [{ src: thumbUrl, mode: 'anonymous' as const }] : []),
      ];

  void (async () => {
    for (const attempt of attempts) {
      const img = await loadImageAttempt(attempt.src, attempt.mode);
      if (img) {
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = true;
        tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
        tex.needsUpdate = true;
        onLoaded(tex);
        return;
      }
    }
    onLoaded(null);
  })();
}

export function createFullSceneAlpha(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const edge = Math.min(x, y, size - 1 - x, size - 1 - y);
    const v = Math.round(Math.max(0, Math.min(1, edge / 10)) * 255);
    const i = (y * size + x) * 4;
    image.data[i] = v; image.data[i + 1] = v; image.data[i + 2] = v; image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const tex = new THREE.CanvasTexture(c); tex.needsUpdate = true; return tex;
}
export const isFullSpaSceneUrl = (url: string) => url.includes('_spa_scene_b540') || url.includes('_topdown_b544');
