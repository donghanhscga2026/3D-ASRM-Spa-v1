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

  // Solid black base (alphaMap .g = 0 -> transparent)
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  // Inner oval core (opaque across every face landmark, hair, and ears)
  const headGrad = ctx.createRadialGradient(256, 238, 134, 256, 252, 240);
  headGrad.addColorStop(0, 'rgba(255,255,255,1)');
  headGrad.addColorStop(0.74, 'rgba(255,255,255,1)');
  headGrad.addColorStop(0.9, 'rgba(255,255,255,0.62)');
  headGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = headGrad;
  ctx.fillRect(0, 0, size, size);

  // Soft shoulder continuation flowing behind the draped foreground blanket
  const bodyGrad = ctx.createRadialGradient(256, 392, 92, 256, 408, 218);
  bodyGrad.addColorStop(0, 'rgba(255,255,255,0.96)');
  bodyGrad.addColorStop(0.76, 'rgba(255,255,255,0.62)');
  bodyGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(0, 238, size, size - 238);

  // Smooth RGB-to-black edge fades using source-over (NOT destination-in!)
  const pad = Math.max(0, edgePadPx);
  const f = Math.max(8, featherPx);

  // Top edge fade
  const topFade = ctx.createLinearGradient(0, pad, 0, pad + f);
  topFade.addColorStop(0, 'rgba(0,0,0,1)');
  topFade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topFade;
  ctx.fillRect(0, pad, size, f);

  // Left edge fade
  const leftFade = ctx.createLinearGradient(pad, 0, pad + f, 0);
  leftFade.addColorStop(0, 'rgba(0,0,0,1)');
  leftFade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = leftFade;
  ctx.fillRect(pad, 0, f, size);

  // Right edge fade
  const rightFade = ctx.createLinearGradient(size - pad - f, 0, size - pad, 0);
  rightFade.addColorStop(0, 'rgba(0,0,0,0)');
  rightFade.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = rightFade;
  ctx.fillRect(size - pad - f, 0, f, size);

  // Hard zero outer padding margin (in RGB)
  if (pad > 0) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, pad);
    ctx.fillRect(0, 0, pad, size);
    ctx.fillRect(size - pad, 0, pad, size);
  }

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
