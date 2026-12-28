import { CharacterStyle, CharacterViewAngle } from '../types/game';

export interface CharacterStyleMeta {
  id: CharacterStyle;
  label: string;
  shortLabel: string;
  badgeClass: string;
  desc: string;
}

export interface CharacterAngleMeta {
  id: CharacterViewAngle;
  label: string;
  shortLabel: string;
}

/**
 * Single source of truth for the 3 wholesome fictional illustrated character styles:
 * (1) realistic  = fictional realistic illustration (NEVER real people's photos)
 * (2) anime2d    = Japanese anime 2D illustration
 * (3) pixar3d    = Pixar-style 3D illustration
 */
export const CHARACTER_STYLE_LIST: CharacterStyle[] = ['realistic', 'anime2d', 'pixar3d'];

export const CHARACTER_STYLE_META: Record<CharacterStyle, CharacterStyleMeta> = {
  realistic: {
    id: 'realistic',
    label: 'Minh họa tả thực',
    shortLabel: 'Tả thực',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-200',
    desc: 'Minh họa hư cấu tả thực nhẹ nhàng (không phải ảnh người thật)',
  },
  anime2d: {
    id: 'anime2d',
    label: 'Hoạt hình 2D Nhật',
    shortLabel: 'Anime 2D',
    badgeClass: 'bg-fuchsia-100 text-fuchsia-900 border-fuchsia-200',
    desc: 'Minh họa hư cấu phong cách Anime 2D Nhật Bản',
  },
  pixar3d: {
    id: 'pixar3d',
    label: 'Hoạt hình 3D Pixar',
    shortLabel: '3D Pixar',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-200',
    desc: 'Minh họa hư cấu phong cách 3D Pixar ấm áp',
  },
};

export const CHARACTER_VIEW_ANGLES: CharacterAngleMeta[] = [
  { id: 'front', label: 'Chính diện', shortLabel: 'Trước' },
  { id: 'left', label: 'Nghiêng trái', shortLabel: 'Trái' },
  { id: 'right', label: 'Nghiêng phải', shortLabel: 'Phải' },
  { id: 'closeup', label: 'Cận cảnh', shortLabel: 'Cận' },
];

export const CHARACTER_VIEW_ANGLE_MAP: Record<CharacterViewAngle, CharacterAngleMeta> = {
  front: CHARACTER_VIEW_ANGLES[0],
  left: CHARACTER_VIEW_ANGLES[1],
  right: CHARACTER_VIEW_ANGLES[2],
  closeup: CHARACTER_VIEW_ANGLES[3],
};

export function normalizeCharacterStyle(raw: unknown): CharacterStyle {
  if (raw === 'anime2d') return 'anime2d';
  if (raw === 'pixar3d' || raw === 'voxel') return 'pixar3d';
  return 'realistic';
}

export function normalizeViewAngle(raw: unknown): CharacterViewAngle {
  if (raw === 'left' || raw === 'right' || raw === 'closeup') return raw;
  return 'front';
}

export function getStyleShortLabel(style: CharacterStyle): string {
  return CHARACTER_STYLE_META[normalizeCharacterStyle(style)].shortLabel;
}

export function getStyleLabel(style: CharacterStyle): string {
  return CHARACTER_STYLE_META[normalizeCharacterStyle(style)].label;
}

export function getAngleLabel(angle?: CharacterViewAngle): string {
  return CHARACTER_VIEW_ANGLE_MAP[normalizeViewAngle(angle)].label;
}

export function getAngleShortLabel(angle?: CharacterViewAngle): string {
  return CHARACTER_VIEW_ANGLE_MAP[normalizeViewAngle(angle)].shortLabel;
}

/**
 * Returns safe framing classes so every style & angle fits completely inside its frame
 * without clipping faces on desktop or phone widths.
 * Note: 'realistic' story_*_char_*.jpg images have a thin white margin, so a mild base scale hides it cleanly.
 */
export function getAvatarImageClass(
  style: CharacterStyle,
  angle: CharacterViewAngle = 'front'
): string {
  const safeStyle = normalizeCharacterStyle(style);
  const safeAngle = normalizeViewAngle(angle);

  if (safeStyle === 'realistic') {
    switch (safeAngle) {
      case 'left':
        return 'h-full w-full object-cover object-[28%_38%] scale-[1.32] translate-x-[5%] -rotate-[3deg] transition-transform duration-200';
      case 'right':
        return 'h-full w-full object-cover object-[72%_38%] scale-[1.32] -translate-x-[5%] rotate-[3deg] transition-transform duration-200';
      case 'closeup':
        return 'h-full w-full object-cover object-[50%_32%] scale-[1.36] transition-transform duration-200';
      default:
        return 'h-full w-full object-cover object-[50%_40%] scale-[1.14] transition-transform duration-200';
    }
  }

  // anime2d & pixar3d portraits already fill edge-to-edge with head centered slightly above middle
  switch (safeAngle) {
    case 'left':
      return 'h-full w-full object-cover object-[28%_36%] scale-[1.28] translate-x-[5%] -rotate-[3deg] transition-transform duration-200';
    case 'right':
      return 'h-full w-full object-cover object-[72%_36%] scale-[1.28] -translate-x-[5%] rotate-[3deg] transition-transform duration-200';
    case 'closeup':
      return 'h-full w-full object-cover object-[50%_31%] scale-[1.34] transition-transform duration-200';
    default:
      return 'h-full w-full object-cover object-[50%_38%] scale-[1.1] transition-transform duration-200';
  }
}

/**
 * Picks a randomized (charId, charStyle, viewAngle) look so players in the same room
 * easily end up with different styles, characters, and angles.
 */
export function pickRandomCharacterLook(
  availableCharIds: string[],
  options?: {
    currentCharId?: string;
    currentStyle?: CharacterStyle;
    currentAngle?: CharacterViewAngle;
    takenCombos?: Array<{ charId: string; charStyle: CharacterStyle; viewAngle?: CharacterViewAngle }>;
  }
): { charId: string; charStyle: CharacterStyle; viewAngle: CharacterViewAngle } {
  const pool = availableCharIds.length > 0 ? availableCharIds : ['mai', 'minhanh'];
  const angles: CharacterViewAngle[] = ['front', 'left', 'right', 'closeup'];
  const takenSet = new Set(
    (options?.takenCombos || []).map(
      (t) => `${t.charId}|${normalizeCharacterStyle(t.charStyle)}|${normalizeViewAngle(t.viewAngle)}`
    )
  );
  const takenStyles = new Set(
    (options?.takenCombos || []).map((t) => normalizeCharacterStyle(t.charStyle))
  );
  const currentKey = options?.currentCharId
    ? `${options.currentCharId}|${normalizeCharacterStyle(options.currentStyle)}|${normalizeViewAngle(options.currentAngle)}`
    : '';

  // First try picking a style not yet used by other players in the room
  const unusedStyles = CHARACTER_STYLE_LIST.filter((s) => !takenStyles.has(s));
  const preferredStyles = unusedStyles.length > 0 ? unusedStyles : CHARACTER_STYLE_LIST;

  for (let attempt = 0; attempt < 24; attempt++) {
    const charStyle = preferredStyles[Math.floor(Math.random() * preferredStyles.length)];
    const charId = pool[Math.floor(Math.random() * pool.length)];
    const viewAngle = angles[Math.floor(Math.random() * angles.length)];
    const key = `${charId}|${charStyle}|${viewAngle}`;
    if (key !== currentKey && !takenSet.has(key)) {
      return { charId, charStyle, viewAngle };
    }
  }

  // Fallback across all combos
  const charStyle =
    CHARACTER_STYLE_LIST.find((s) => s !== options?.currentStyle) ||
    CHARACTER_STYLE_LIST[Math.floor(Math.random() * CHARACTER_STYLE_LIST.length)];
  const charId =
    pool.find((id) => id !== options?.currentCharId) ||
    pool[Math.floor(Math.random() * pool.length)];
  const viewAngle =
    angles.find((a) => a !== options?.currentAngle) ||
    angles[Math.floor(Math.random() * angles.length)];
  return { charId, charStyle, viewAngle };
}

/**
 * Deterministic safe fictional character fallback for legacy leaderboard/market rows
 * that do not yet carry a persisted charId. Never exposes Google photos or letter badges.
 */
export function pickDeterministicCharId(seed: string, validIds: string[]): string {
  const pool = validIds.length > 0 ? validIds : ['mai'];
  const src = String(seed || 'mai');
  let hash = 0;
  for (let i = 0; i < src.length; i++) {
    hash = (hash * 31 + src.charCodeAt(i)) >>> 0;
  }
  return pool[hash % pool.length];
}

/**
 * Resolves the bundled safe illustration portrait URL for a character and style.
 */
export function resolveCharacterPortraitUrl(
  ch: { portraitUrl: string; animePortraitUrl: string; pixarPortraitUrl: string },
  style: unknown
): string {
  const safeStyle = normalizeCharacterStyle(style);
  if (safeStyle === 'anime2d') return ch.animePortraitUrl || ch.portraitUrl;
  if (safeStyle === 'pixar3d') return ch.pixarPortraitUrl || ch.portraitUrl;
  return ch.portraitUrl;
}

/**
 * Resolves the matching optional CSS filter for a character and style so avatars,
 * large arena renders, Before/After cards, and PNG exports stay visually identical.
 */
export function resolveCharacterFilter(
  ch: {
    portraitCssFilter?: string;
    animePortraitCssFilter?: string;
    pixarPortraitCssFilter?: string;
  },
  style: unknown
): string | undefined {
  const safeStyle = normalizeCharacterStyle(style);
  if (safeStyle === 'anime2d') return ch.animePortraitCssFilter;
  if (safeStyle === 'pixar3d') return ch.pixarPortraitCssFilter;
  return ch.portraitCssFilter;
}

