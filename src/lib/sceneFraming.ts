import { CameraPresetId, CharacterViewAngle } from '../types/game';
import { normalizeViewAngle } from './characterStyles';

/**
 * Shared full-scene framing standard (B5.4.13, projected-edge fix B5.4.14).
 *
 * MINH ANH is the first character with a complete full-scene set, but this
 * module is deliberately character-agnostic: every future full-scene set uses
 * the same camera, cover calculation, overscan and face-safe anchors instead
 * of each style builder inventing its own fixed scale.
 */
export const FULL_SCENE_PLANE_SIZE = 3.65;
export const SCENE_CAMERA_FOV_DEG = 40;

export interface SceneCameraTarget {
  pos: readonly [number, number, number];
  target: readonly [number, number, number];
}

export const SCENE_CAMERA_TARGETS: Record<CameraPresetId, SceneCameraTarget> = {
  front: { pos: [0, 0.55, 5.45], target: [0, -0.25, -0.05] },
  angle: { pos: [1.25, 1.05, 3.85], target: [0, -0.12, -0.05] },
};

export interface FullSceneFrameSpec {
  angle: 'front' | 'left';
  aspect: number;
  scale: number;
  planeSize: number;
  centerX: number;
  centerY: number;
  centerZ: number;
  rotationX: number;
  rotationY: number;
  visibleWidth: number;
  visibleHeight: number;
  /** World-unit distance each image edge sits outside the visible frame. */
  edgeOverscan: {
    left: number;
    right: number;
    top: number;
    bottom: number;
  };
  /** Projected plane bounds in NDC; the viewport itself is [-1, 1]. */
  projectedEdges: {
    left: number;
    right: number;
    top: number;
    bottom: number;
  };
  /** -1 = bottom edge, 0 = camera target, +1 = top edge. */
  faceAnchorOffset: number;
  hairTopOffset: number;
}

const FULL_SCENE_CENTER_Z: Record<'front' | 'left', number> = {
  // The straight-on camera sits farther away, so bring only the full-scene
  // plane forward. This keeps the required cover zoom (and face size) close
  // to the angled view instead of forcing a much larger fixed scale.
  front: 0.55,
  left: 0.1,
};

const MIN_FULL_SCENE_SCALE = 1.18;
const MAX_FULL_SCENE_SCALE = 2.6;
const COVER_OVERSCAN = 1.035;
const TOP_EDGE_MARGIN = 0.24;
const FACE_ANCHOR_V = 0.62;
const HAIR_TOP_V = 0.86;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function cameraPresetForViewAngle(angle: CharacterViewAngle): CameraPresetId {
  return normalizeViewAngle(angle) === 'front' ? 'front' : 'angle';
}

export function getFullSceneFrameSpec(
  angle: CharacterViewAngle,
  viewportAspect = 1
): FullSceneFrameSpec {
  const safeAngle = normalizeViewAngle(angle) === 'front' ? 'front' : 'left';
  const aspect = clamp(
    Number.isFinite(viewportAspect) && viewportAspect > 0 ? viewportAspect : 1,
    0.45,
    2.4
  );
  const camera = SCENE_CAMERA_TARGETS[safeAngle === 'front' ? 'front' : 'angle'];
  const centerZ = FULL_SCENE_CENTER_Z[safeAngle];
  const targetY = camera.target[1];
  const distance = Math.hypot(
    camera.pos[0],
    camera.pos[1] - targetY,
    camera.pos[2] - centerZ
  );
  const visibleHeight =
    2 * distance * Math.tan((SCENE_CAMERA_FOV_DEG * Math.PI) / 360);
  const visibleWidth = visibleHeight * aspect;
  const coverScale =
    (Math.max(visibleWidth, visibleHeight) / FULL_SCENE_PLANE_SIZE) *
    COVER_OVERSCAN;
  let scale = clamp(coverScale, MIN_FULL_SCENE_SCALE, MAX_FULL_SCENE_SCALE);
  let planeSize = FULL_SCENE_PLANE_SIZE * scale;
  let centerX = 0;

  // Anchor the top edge just outside the frame. The square scene then has
  // its remaining overscan at the bottom (blanket/foreground), while the
  // face and hair stay well below the top edge at every supported aspect.
  let centerY = targetY + (visibleHeight - planeSize) / 2 + TOP_EDGE_MARGIN;

  // Yaw the plane toward the active camera. Without this, the angled
  // camera sees the square image in perspective as a tilted trapezoid even
  // when its edges are technically outside the viewport. Keep pitch at zero:
  // pitching the top edge away reopens a wedge-shaped gap at the top.
  const rotationY = Math.atan2(camera.pos[0], camera.pos[2] - centerZ);
  const rotationX = 0;

  // The simple cover formula treats the plane as if it were parallel to the
  // screen. In the angled view the yawed plane's right edge is farther from
  // the camera and projects inward, leaving a pink strip even though the
  // world-space width looks sufficient. Project the actual corners and
  // recenter/rescale until every projected edge clears the viewport.
  const tanHalfFov = Math.tan((SCENE_CAMERA_FOV_DEG * Math.PI) / 360);
  const forwardRaw = [
    camera.target[0] - camera.pos[0],
    camera.target[1] - camera.pos[1],
    camera.target[2] - camera.pos[2],
  ];
  const forwardLen = Math.hypot(...forwardRaw);
  const forward = forwardRaw.map((v) => v / forwardLen);
  const rightRaw = [-forward[2], 0, forward[0]];
  const rightLen = Math.hypot(...rightRaw);
  const right = rightRaw.map((v) => v / rightLen);
  const up = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  const projectEdges = () => {
    const half = planeSize / 2;
    const cosY = Math.cos(rotationY);
    const sinY = Math.sin(rotationY);
    let left = Infinity;
    let rightEdge = -Infinity;
    let top = -Infinity;
    let bottom = Infinity;
    for (const localX of [-half, half]) {
      for (const localY of [-half, half]) {
        const point = [
          centerX + localX * cosY,
          centerY + localY,
          centerZ - localX * sinY,
        ];
        const d = [
          point[0] - camera.pos[0],
          point[1] - camera.pos[1],
          point[2] - camera.pos[2],
        ];
        const depth = d[0] * forward[0] + d[1] * forward[1] + d[2] * forward[2];
        const ndcX =
          (d[0] * right[0] + d[1] * right[1] + d[2] * right[2]) /
          (depth * tanHalfFov * aspect);
        const ndcY =
          (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / (depth * tanHalfFov);
        left = Math.min(left, ndcX);
        rightEdge = Math.max(rightEdge, ndcX);
        top = Math.max(top, ndcY);
        bottom = Math.min(bottom, ndcY);
      }
    }
    return { left, right: rightEdge, top, bottom };
  };

  let projectedEdges = projectEdges();
  for (let i = 0; i < 4; i++) {
    const projectedWidth = projectedEdges.right - projectedEdges.left;
    const projectedCenterX = (projectedEdges.left + projectedEdges.right) / 2;
    const needsWidth = projectedWidth < 2.08;
    const needsRecenter = Math.abs(projectedCenterX) > 0.01;
    if (!needsWidth && !needsRecenter) break;
    if (needsRecenter) {
      centerX -= (projectedCenterX * visibleWidth) / 2;
    }
    if (needsWidth) {
      scale = clamp(scale * (2.08 / projectedWidth), MIN_FULL_SCENE_SCALE, MAX_FULL_SCENE_SCALE);
      planeSize = FULL_SCENE_PLANE_SIZE * scale;
      centerY = targetY + (visibleHeight - planeSize) / 2 + TOP_EDGE_MARGIN;
    }
    projectedEdges = projectEdges();
  }

  const verticalOffset = (v: number) =>
    (centerY + (v - 0.5) * planeSize - targetY) / (visibleHeight / 2);

  return {
    angle: safeAngle,
    aspect,
    scale,
    planeSize,
    centerX,
    centerY,
    centerZ,
    rotationX,
    rotationY,
    visibleWidth,
    visibleHeight,
    edgeOverscan: {
      left: (-1 - projectedEdges.left) * (visibleWidth / 2),
      right: (projectedEdges.right - 1) * (visibleWidth / 2),
      top: (projectedEdges.top - 1) * (visibleHeight / 2),
      bottom: (-1 - projectedEdges.bottom) * (visibleHeight / 2),
    },
    projectedEdges,
    faceAnchorOffset: verticalOffset(FACE_ANCHOR_V),
    hairTopOffset: verticalOffset(HAIR_TOP_V),
  };
}
