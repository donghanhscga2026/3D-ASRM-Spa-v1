import { CharacterStyle, CharacterViewAngle } from '../types/game';
import {
  getAvatarFramingSpec,
  normalizeCharacterStyle,
  normalizeViewAngle,
} from './characterStyles';

export type UVPoint = readonly [number, number]; // [u, v] where u: left->right (0..1), v: bottom->top (0..1)

export interface FaceBoundsUV {
  minU: number;
  maxU: number;
  minV: number;
  maxV: number;
}

export interface CharacterFaceLandmarks {
  faceCenter: UVPoint;
  cheekLeft: UVPoint;
  cheekRight: UVPoint;
  faceBounds: FaceBoundsUV;
  /** 8 exact skincare landmark spots: [0,1] forehead, [2,3] left cheek, [4,5] right cheek, [6] nose wing, [7] chin */
  blemishes: readonly [
    UVPoint,
    UVPoint,
    UVPoint,
    UVPoint,
    UVPoint,
    UVPoint,
    UVPoint,
    UVPoint,
  ];
}

// Shared default spa-pillow portrait landmarks per style
const DEFAULT_REALISTIC_LANDMARKS: CharacterFaceLandmarks = {
  faceCenter: [0.5, 0.54],
  cheekLeft: [0.395, 0.51],
  cheekRight: [0.605, 0.51],
  faceBounds: { minU: 0.34, maxU: 0.66, minV: 0.38, maxV: 0.75 },
  blemishes: [
    [0.445, 0.68], // forehead L
    [0.555, 0.685], // forehead R
    [0.39, 0.52], // cheek L outer
    [0.43, 0.475], // cheek L lower
    [0.61, 0.52], // cheek R outer
    [0.57, 0.475], // cheek R lower
    [0.482, 0.51], // nose wing
    [0.505, 0.42], // chin
  ],
};

const DEFAULT_PIXAR_LANDMARKS: CharacterFaceLandmarks = {
  faceCenter: [0.5, 0.5],
  cheekLeft: [0.39, 0.475],
  cheekRight: [0.61, 0.475],
  faceBounds: { minU: 0.34, maxU: 0.66, minV: 0.35, maxV: 0.68 },
  blemishes: [
    [0.445, 0.635], // forehead L
    [0.555, 0.64], // forehead R
    [0.382, 0.475], // cheek L outer
    [0.425, 0.44], // cheek L lower
    [0.618, 0.475], // cheek R outer
    [0.575, 0.44], // cheek R lower
    [0.484, 0.505], // nose wing
    [0.506, 0.375], // chin
  ],
};

const DEFAULT_ANIME_LANDMARKS: CharacterFaceLandmarks = {
  faceCenter: [0.5, 0.44],
  cheekLeft: [0.375, 0.42],
  cheekRight: [0.625, 0.42],
  faceBounds: { minU: 0.33, maxU: 0.67, minV: 0.32, maxV: 0.64 },
  blemishes: [
    [0.435, 0.575], // forehead L
    [0.55, 0.565], // forehead R
    [0.37, 0.42], // cheek L outer (below large anime eye)
    [0.42, 0.39], // cheek L lower
    [0.63, 0.42], // cheek R outer
    [0.58, 0.39], // cheek R lower
    [0.492, 0.44], // nose bridge tip
    [0.504, 0.355], // chin
  ],
};

/**
 * Hand-mapped exact face landmarks for all 10 fictional characters × 3 illustration styles.
 * Coordinates are in normalized image UV space (u: 0 left -> 1 right, v: 0 bottom -> 1 top)
 * and carefully keep dots on skin cheeks/forehead/nose/chin — never over eyes, lips, glasses, or bangs.
 */
export const FACE_LANDMARKS_BY_LOOK: Record<
  string,
  Record<CharacterStyle, CharacterFaceLandmarks>
> = {
  mai: {
    realistic: {
      faceCenter: [0.5, 0.49],
      cheekLeft: [0.4, 0.45],
      cheekRight: [0.6, 0.48],
      faceBounds: { minU: 0.34, maxU: 0.64, minV: 0.32, maxV: 0.66 },
      blemishes: [
        [0.43, 0.57],
        [0.55, 0.6],
        [0.4, 0.45],
        [0.44, 0.4],
        [0.6, 0.48],
        [0.57, 0.42],
        [0.5, 0.46],
        [0.52, 0.36],
      ],
    },
    pixar3d: DEFAULT_PIXAR_LANDMARKS,
    anime2d: DEFAULT_ANIME_LANDMARKS,
  },
  minhanh: {
    realistic: {
      faceCenter: [0.565, 0.66], cheekLeft: [0.51, 0.644], cheekRight: [0.61, 0.644],
      faceBounds: { minU: 0.47, maxU: 0.66, minV: 0.56, maxV: 0.76 },
      blemishes: [[0.535,0.731],[0.6,0.731],[0.51,0.644],[0.535,0.614],[0.61,0.644],[0.59,0.614],[0.565,0.648],[0.565,0.575]],
    },
    pixar3d: {
      faceCenter: [0.51, 0.69], cheekLeft: [0.45, 0.678], cheekRight: [0.555, 0.678],
      faceBounds: { minU: 0.41, maxU: 0.6, minV: 0.6, maxV: 0.79 },
      blemishes: [[0.475,0.745],[0.535,0.765],[0.45,0.678],[0.475,0.644],[0.555,0.678],[0.535,0.644],[0.51,0.673],[0.515,0.64]],
    },
    anime2d: {
      faceCenter: [0.585, 0.61], cheekLeft: [0.525, 0.59], cheekRight: [0.645, 0.59],
      faceBounds: { minU: 0.49, maxU: 0.68, minV: 0.51, maxV: 0.71 },
      blemishes: [[0.555,0.682],[0.615,0.682],[0.52,0.604],[0.55,0.565],[0.635,0.585],[0.61,0.565],[0.585,0.59],[0.59,0.536]],
    },
  },
  linh: {
    realistic: {
      faceCenter: [0.36, 0.6],
      cheekLeft: [0.3, 0.58],
      cheekRight: [0.42, 0.61],
      faceBounds: { minU: 0.24, maxU: 0.46, minV: 0.5, maxV: 0.74 },
      blemishes: [
        [0.29, 0.6],
        [0.36, 0.61],
        [0.25, 0.62],
        [0.28, 0.66],
        [0.37, 0.65],
        [0.35, 0.69],
        [0.305, 0.63],
        [0.315, 0.72],
      ],
    },
    pixar3d: DEFAULT_PIXAR_LANDMARKS,
    anime2d: DEFAULT_ANIME_LANDMARKS,
  },
  // Trang wears round glasses in realistic style — cheek spots sit clearly BELOW glasses rim
  char4: {
    realistic: {
      faceCenter: [0.5, 0.545],
      cheekLeft: [0.4, 0.485],
      cheekRight: [0.6, 0.485],
      faceBounds: { minU: 0.35, maxU: 0.65, minV: 0.39, maxV: 0.74 },
      blemishes: [
        [0.45, 0.68],
        [0.55, 0.69],
        [0.395, 0.488],
        [0.435, 0.455],
        [0.605, 0.488],
        [0.565, 0.455],
        [0.482, 0.495],
        [0.502, 0.42],
      ],
    },
    pixar3d: DEFAULT_PIXAR_LANDMARKS,
    anime2d: DEFAULT_ANIME_LANDMARKS,
  },
  vy: {
    realistic: {
      faceCenter: [0.5, 0.565],
      cheekLeft: [0.388, 0.53],
      cheekRight: [0.612, 0.53],
      faceBounds: { minU: 0.34, maxU: 0.66, minV: 0.43, maxV: 0.73 },
      blemishes: [
        [0.445, 0.685],
        [0.555, 0.69],
        [0.385, 0.535],
        [0.428, 0.492],
        [0.615, 0.535],
        [0.572, 0.492],
        [0.484, 0.53],
        [0.502, 0.468],
      ],
    },
    pixar3d: DEFAULT_PIXAR_LANDMARKS,
    anime2d: DEFAULT_ANIME_LANDMARKS,
  },
  // Ngọc has a wide open laughing mouth — chin spot stays clearly below mouth (v=0.395)
  ngoc: {
    realistic: {
      faceCenter: [0.5, 0.535],
      cheekLeft: [0.39, 0.515],
      cheekRight: [0.61, 0.515],
      faceBounds: { minU: 0.34, maxU: 0.66, minV: 0.37, maxV: 0.73 },
      blemishes: [
        [0.445, 0.68],
        [0.555, 0.685],
        [0.388, 0.522],
        [0.422, 0.482],
        [0.612, 0.522],
        [0.578, 0.482],
        [0.484, 0.512],
        [0.502, 0.395],
      ],
    },
    pixar3d: DEFAULT_PIXAR_LANDMARKS,
    anime2d: DEFAULT_ANIME_LANDMARKS,
  },
  ha: {
    realistic: {
      faceCenter: [0.5, 0.565],
      cheekLeft: [0.388, 0.52],
      cheekRight: [0.612, 0.52],
      faceBounds: { minU: 0.34, maxU: 0.66, minV: 0.42, maxV: 0.71 },
      blemishes: [
        [0.445, 0.668],
        [0.555, 0.672],
        [0.385, 0.525],
        [0.428, 0.482],
        [0.615, 0.525],
        [0.572, 0.482],
        [0.484, 0.52],
        [0.502, 0.45],
      ],
    },
    pixar3d: DEFAULT_PIXAR_LANDMARKS,
    anime2d: DEFAULT_ANIME_LANDMARKS,
  },
  // Phương's head sits slightly lower in the realistic portrait frame
  phuong: {
    realistic: {
      faceCenter: [0.5, 0.495],
      cheekLeft: [0.388, 0.46],
      cheekRight: [0.612, 0.46],
      faceBounds: { minU: 0.34, maxU: 0.66, minV: 0.37, maxV: 0.7 },
      blemishes: [
        [0.445, 0.642],
        [0.555, 0.65],
        [0.386, 0.468],
        [0.428, 0.428],
        [0.614, 0.468],
        [0.572, 0.428],
        [0.484, 0.468],
        [0.502, 0.402],
      ],
    },
    pixar3d: DEFAULT_PIXAR_LANDMARKS,
    anime2d: DEFAULT_ANIME_LANDMARKS,
  },
  // Chi's face sits higher above a cozy scarf (scarf edge ~v=0.54)
  chi: {
    realistic: {
      faceCenter: [0.5, 0.64],
      cheekLeft: [0.418, 0.61],
      cheekRight: [0.582, 0.61],
      faceBounds: { minU: 0.37, maxU: 0.63, minV: 0.545, maxV: 0.78 },
      blemishes: [
        [0.455, 0.735],
        [0.545, 0.74],
        [0.415, 0.615],
        [0.445, 0.58],
        [0.585, 0.615],
        [0.555, 0.58],
        [0.488, 0.615],
        [0.502, 0.562],
      ],
    },
    pixar3d: DEFAULT_PIXAR_LANDMARKS,
    anime2d: DEFAULT_ANIME_LANDMARKS,
  },
  // An is slightly tilted/turned across all 3 styles
  an: {
    realistic: {
      faceCenter: [0.445, 0.535],
      cheekLeft: [0.355, 0.505],
      cheekRight: [0.525, 0.478],
      faceBounds: { minU: 0.31, maxU: 0.58, minV: 0.41, maxV: 0.75 },
      blemishes: [
        [0.428, 0.692],
        [0.498, 0.715],
        [0.355, 0.505],
        [0.39, 0.468],
        [0.525, 0.48],
        [0.492, 0.455],
        [0.432, 0.52],
        [0.442, 0.438],
      ],
    },
    pixar3d: {
      faceCenter: [0.515, 0.62],
      cheekLeft: [0.43, 0.582],
      cheekRight: [0.598, 0.578],
      faceBounds: { minU: 0.38, maxU: 0.65, minV: 0.46, maxV: 0.78 },
      blemishes: [
        [0.465, 0.735],
        [0.57, 0.74],
        [0.428, 0.588],
        [0.46, 0.542],
        [0.598, 0.582],
        [0.568, 0.54],
        [0.522, 0.598],
        [0.532, 0.495],
      ],
    },
    anime2d: {
      faceCenter: [0.5, 0.565],
      cheekLeft: [0.392, 0.52],
      cheekRight: [0.608, 0.52],
      faceBounds: { minU: 0.34, maxU: 0.66, minV: 0.42, maxV: 0.75 },
      blemishes: [
        [0.445, 0.705],
        [0.555, 0.71],
        [0.39, 0.525],
        [0.43, 0.482],
        [0.61, 0.525],
        [0.57, 0.482],
        [0.49, 0.535],
        [0.502, 0.45],
      ],
    },
  },
};

const MINHANH_TOPDOWN: Record<CharacterStyle, CharacterFaceLandmarks> = {
  realistic: { faceCenter:[0.5,0.56], cheekLeft:[0.42,0.545], cheekRight:[0.58,0.545], faceBounds:{minU:0.36,maxU:0.64,minV:0.44,maxV:0.71}, blemishes:[[0.46,0.68],[0.54,0.68],[0.42,0.545],[0.45,0.505],[0.58,0.545],[0.55,0.505],[0.495,0.535],[0.5,0.41]] },
  anime2d: { faceCenter:[0.52,0.62], cheekLeft:[0.465,0.605], cheekRight:[0.575,0.605], faceBounds:{minU:0.42,maxU:0.62,minV:0.51,maxV:0.73}, blemishes:[[0.49,0.67],[0.55,0.67],[0.465,0.605],[0.49,0.565],[0.575,0.605],[0.55,0.565],[0.52,0.585],[0.52,0.565]] },
  pixar3d: { faceCenter:[0.5,0.65], cheekLeft:[0.45,0.635], cheekRight:[0.55,0.635], faceBounds:{minU:0.4,maxU:0.6,minV:0.54,maxV:0.75}, blemishes:[[0.47,0.70],[0.53,0.70],[0.45,0.635],[0.475,0.595],[0.55,0.635],[0.525,0.595],[0.5,0.615],[0.5,0.59]] },
};
const TOPDOWN_REALISTIC: Record<string, CharacterFaceLandmarks> = {
  mai: { faceCenter:[0.5,0.52], cheekLeft:[0.39,0.525], cheekRight:[0.61,0.525], faceBounds:{minU:0.35,maxU:0.65,minV:0.41,maxV:0.69}, blemishes:[[0.445,0.635],[0.555,0.635],[0.39,0.525],[0.42,0.48],[0.61,0.525],[0.58,0.48],[0.485,0.53],[0.505,0.445]] },
  linh: { faceCenter:[0.5,0.68], cheekLeft:[0.43,0.67], cheekRight:[0.57,0.67], faceBounds:{minU:0.4,maxU:0.6,minV:0.58,maxV:0.8}, blemishes:[[0.4,0.66],[0.48,0.66],[0.37,0.72],[0.395,0.76],[0.51,0.72],[0.485,0.76],[0.43,0.715],[0.44,0.8]] },
};

const ANGLED_ANIME_PIXAR: Record<string, CharacterFaceLandmarks> = {
  mai: { faceCenter:[0.31,0.7], cheekLeft:[0.25,0.68], cheekRight:[0.37,0.71], faceBounds:{minU:0.2,maxU:0.42,minV:0.58,maxV:0.82}, blemishes:[[0.27,0.62],[0.35,0.63],[0.25,0.68],[0.28,0.72],[0.37,0.71],[0.35,0.75],[0.305,0.69],[0.315,0.78]] },
  linh: { faceCenter:[0.32,0.7], cheekLeft:[0.26,0.68], cheekRight:[0.38,0.71], faceBounds:{minU:0.21,maxU:0.43,minV:0.58,maxV:0.82}, blemishes:[[0.28,0.62],[0.36,0.63],[0.26,0.68],[0.29,0.72],[0.38,0.71],[0.36,0.75],[0.315,0.69],[0.325,0.78]] },
  'linh-pixar3d': { faceCenter:[0.41,0.73], cheekLeft:[0.35,0.71], cheekRight:[0.47,0.74], faceBounds:{minU:0.3,maxU:0.52,minV:0.61,maxV:0.85}, blemishes:[[0.37,0.65],[0.45,0.66],[0.35,0.71],[0.38,0.75],[0.47,0.74],[0.45,0.78],[0.405,0.72],[0.415,0.81]] },
};

export const STANDARD_FACE_LANDMARKS: CharacterFaceLandmarks = {
  faceCenter: [0.5, 0.62],
  cheekLeft: [0.43, 0.6],
  cheekRight: [0.57, 0.6],
  faceBounds: { minU: 0.34, maxU: 0.66, minV: 0.44, maxV: 0.8 },
  blemishes: [
    [0.45, 0.55],
    [0.55, 0.55],
    [0.43, 0.6],
    [0.435, 0.63],
    [0.57, 0.6],
    [0.565, 0.63],
    [0.49, 0.595],
    [0.5, 0.69],
  ],
};

export function getFaceLandmarksForLook(
  charId: string,
  style: CharacterStyle,
  angle: CharacterViewAngle = 'front'
): CharacterFaceLandmarks {
  // B5.5.0: one standardized front composition for all 10 characters and
  // all styles, so dots are identical everywhere and cannot drift per angle.
  void charId; void style; void angle;
  return STANDARD_FACE_LANDMARKS;
  const safeStyle = normalizeCharacterStyle(style);
  if (charId === 'minhanh' && normalizeViewAngle(angle) === 'front') return MINHANH_TOPDOWN[safeStyle];
  if (safeStyle === 'realistic' && normalizeViewAngle(angle) === 'front' && TOPDOWN_REALISTIC[charId]) {
    return TOPDOWN_REALISTIC[charId];
  }
  if (safeStyle !== 'realistic' && normalizeViewAngle(angle) === 'left' && ANGLED_ANIME_PIXAR[`${charId}-${safeStyle}`] || ANGLED_ANIME_PIXAR[charId]) {
    return ANGLED_ANIME_PIXAR[`${charId}-${safeStyle}`] || ANGLED_ANIME_PIXAR[charId];
  }
  const entry = FACE_LANDMARKS_BY_LOOK[charId];
  if (entry && entry[safeStyle]) return entry[safeStyle];
  if (safeStyle === 'anime2d') return DEFAULT_ANIME_LANDMARKS;
  if (safeStyle === 'pixar3d') return DEFAULT_PIXAR_LANDMARKS;
  return DEFAULT_REALISTIC_LANDMARKS;
}

export function getBlemishUVsForLook(
  charId: string,
  style: CharacterStyle,
  angle: CharacterViewAngle = 'left'
): readonly UVPoint[] {
  return getFaceLandmarksForLook(charId, style, angle).blemishes;
}

/**
 * 6 well-spaced landmark spots for Multiplayer 2D bed (2 forehead, 2 outer cheek, 2 lower cheek/chin).
 */
export function getMultiplayerBlemishUVs(
  charId: string,
  style: CharacterStyle
): UVPoint[] {
  const all = getBlemishUVsForLook(charId, style);
  return [all[0], all[1], all[2], all[4], all[3], all[5]];
}

/**
 * Projects a normalized image UV landmark (u: 0..1 left->right, v: 0..1 bottom->top)
 * through the EXACT same transform math used by CharacterAvatar's CSS framing spec
 * (for a square 1:1 portrait rendered in a square 1:1 bed container).
 * Returns top-left percentages { x, y } in 0..100 space.
 */
export function projectLandmarkToBedPercent(
  uv: UVPoint,
  style: CharacterStyle,
  angle: CharacterViewAngle = 'front'
): { x: number; y: number } {
  const spec = getAvatarFramingSpec(
    normalizeCharacterStyle(style),
    normalizeViewAngle(angle)
  );
  // Pre-transform position relative to container center (0.5, 0.5)
  const dx = uv[0] - 0.5;
  const dy = 1 - uv[1] - 0.5;

  // CSS transform order: translateX(...) rotate(...) scale(...) -> S then R then T
  const sx = dx * spec.scale;
  const sy = dy * spec.scale;

  const rad = (spec.rotateDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = sx * cos - sy * sin;
  const ry = sx * sin + sy * cos;

  const x = (0.5 + rx + spec.translateXPct / 100) * 100;
  const y = (0.5 + ry) * 100;
  return { x, y };
}
