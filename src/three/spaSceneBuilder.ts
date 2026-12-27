import * as THREE from 'three';
import { CharacterData, CharacterStyle, LightingPreset, MoodId, ToolId } from '../types/game';
import { ProceduralTextureSet } from './proceduralTextures';
import { buildAnime2DCharacter } from './anime2dCharacterBuilder';
import { buildPixar3DCharacter } from './pixar3dCharacterBuilder';

export interface BlemishSpot {
  id: number;
  mesh: THREE.Mesh;
  baseScale: number;
  cleared: boolean;
  clearAnim: number;
}

export interface SpaSceneRig {
  root: THREE.Group;
  headGroup: THREE.Group;
  wallMat: THREE.MeshStandardMaterial;
  candleLight: THREE.PointLight;
  candleFlames: THREE.Mesh[];
  fairyBulbs: THREE.Mesh[];
  decorLightsGroup: THREE.Group;
  decorCandlesGroup: THREE.Group;
  decorPlantGroup: THREE.Group;
  accGroups: Record<string, THREE.Group>;
  getHitMesh: () => THREE.Mesh;
  getBlemishes: () => BlemishSpot[];
  setCharacterStyle: (style: CharacterStyle) => void;
  setMoodVisual: (mood: MoodId, glowFactor: number) => void;
  setCharacter: (char: CharacterData, onLoaded?: () => void) => void;
  setEquipped: (head: string | null, decor: string[]) => void;
  setLightingColors: (preset: LightingPreset) => void;
  paintStroke: (uv: THREE.Vector2 | undefined, tool: ToolId) => void;
  clearSkincareLayer: (keepBlush?: boolean) => void;
  fadeOverlaysForFinish: () => void;
  updateMoodExpressions: (time: number, blinkAmount: number) => void;
  resetBlemishes: () => void;
  dispose: () => void;
}

const PORTRAIT_SIZE = 3.85;
const PAINT_RES = 512;

/**
 * Smooth 3D relief heightfield matching the centered portrait framing:
 * face center around UV (0.50, 0.55), subtle pillow bend, oval face dome,
 * delicate nose bridge and soft cheek fullness for genuine 3D parallax.
 */
function getReliefZ(u: number, v: number): number {
  const dxAll = (u - 0.5) / 0.52;
  const dyAll = (v - 0.5) / 0.52;
  const edgeFade = Math.max(0, 1 - Math.pow(Math.max(Math.abs(dxAll), Math.abs(dyAll)), 3.2));

  // Broad soft pillow curvature
  const pillowDome = Math.exp(-((u - 0.5) ** 2 / 0.24 + (v - 0.52) ** 2 / 0.24)) * 0.14;

  // Sculpted face oval
  const faceDx = (u - 0.5) / 0.19;
  const faceDy = (v - 0.55) / 0.24;
  const faceDome = Math.exp(-(faceDx * faceDx + faceDy * faceDy)) * 0.22;

  // Delicate nose ridge
  const noseDx = (u - 0.5) / 0.042;
  const noseDy = (v - 0.53) / 0.08;
  const noseBridge = Math.exp(-(noseDx * noseDx + noseDy * noseDy)) * 0.095;

  // Soft cheek contours
  const cheekL = Math.exp(-(((u - 0.415) / 0.075) ** 2 + ((v - 0.525) / 0.07) ** 2)) * 0.048;
  const cheekR = Math.exp(-(((u - 0.585) / 0.075) ** 2 + ((v - 0.525) / 0.07) ** 2)) * 0.048;

  // Subtle chin curve
  const chin = Math.exp(-(((u - 0.5) / 0.075) ** 2 + ((v - 0.39) / 0.045) ** 2)) * 0.04;

  return (pillowDome + faceDome + noseBridge + cheekL + cheekR + chin) * edgeFade;
}

function buildCurvedPortraitGeometry(size: number, segs: number, zOffset = 0): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    pos.setZ(i, getReliefZ(u, v) + zOffset);
  }
  geo.computeVertexNormals();
  return geo;
}

function uvToLocal(u: number, v: number, zOffset = 0): THREE.Vector3 {
  return new THREE.Vector3(
    (u - 0.5) * PORTRAIT_SIZE,
    (v - 0.5) * PORTRAIT_SIZE,
    getReliefZ(u, v) + zOffset
  );
}

/**
 * Generates a soft rounded-rectangle alpha map so the portrait blends softly
 * inside its sculpted 3D frame without harsh square box corners.
 */
function createRoundedAlphaTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 512, 512);

  const pad = 10;
  const radius = 64;
  ctx.save();
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(pad + radius, pad);
  ctx.lineTo(512 - pad - radius, pad);
  ctx.quadraticCurveTo(512 - pad, pad, 512 - pad, pad + radius);
  ctx.lineTo(512 - pad, 512 - pad - radius);
  ctx.quadraticCurveTo(512 - pad, 512 - pad, 512 - pad - radius, 512 - pad);
  ctx.lineTo(pad + radius, 512 - pad);
  ctx.quadraticCurveTo(pad, 512 - pad, pad, 512 - pad - radius);
  ctx.lineTo(pad, pad + radius);
  ctx.quadraticCurveTo(pad, pad, pad + radius, pad);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft radial rosy/golden cheek glow texture for mood & glow-up radiance.
 */
function createSoftGlowTexture(r: number, g: number, b: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, `rgba(${r},${g},${b},0.65)`);
  grad.addColorStop(0.5, `rgba(${r},${g},${b},0.24)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createZzzTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.font = 'italic 800 58px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(139, 92, 246, 0.9)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.lineWidth = 6;
  ctx.strokeText('Z', 64, 64);
  ctx.fillText('Z', 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildSpaScene(
  textures: ProceduralTextureSet,
  maxAnisotropy = 4
): SpaSceneRig {
  const root = new THREE.Group();
  const textureLoader = new THREE.TextureLoader();
  const portraitCache = new Map<string, THREE.Texture>();
  let activePortraitToken = 0;

  // ================= 1. COZY 3D SPA ROOM BACKDROP =================
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xe8d6df,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(20, 13), wallMat);
  backWall.position.set(0, 1.8, -3.6);
  backWall.receiveShadow = true;
  root.add(backWall);

  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    color: 0xe6cbb2,
    roughness: 0.72,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });

  // Floor & Spa Console Shelf
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshStandardMaterial({ color: 0xd9c5d0, roughness: 0.9, envMapIntensity: 0.1 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.45;
  floor.receiveShadow = true;
  root.add(floor);

  const bedLedge = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.55, 2.2), woodMat);
  bedLedge.position.set(0, -2.08, -0.55);
  bedLedge.receiveShadow = true;
  root.add(bedLedge);

  // Side accent trays holding candles, serum bottles, and Monstera plant
  const sideTrayLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.09, 32), woodMat);
  sideTrayLeft.position.set(-2.68, -1.68, -0.1);
  sideTrayLeft.receiveShadow = true;
  root.add(sideTrayLeft);

  const sideTrayRight = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.09, 32), woodMat);
  sideTrayRight.position.set(2.68, -1.68, -0.1);
  sideTrayRight.receiveShadow = true;
  root.add(sideTrayRight);

  // Aesthetic pink glass serum bottle on left tray
  const bottleBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.36, 20),
    new THREE.MeshPhysicalMaterial({
      color: 0xf9a8d4,
      roughness: 0.15,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.85,
    })
  );
  bottleBody.position.set(-2.98, -1.46, 0.12);
  const bottleCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.075, 0.13, 16),
    new THREE.MeshStandardMaterial({ color: 0xf3cf7e, metalness: 0.85, roughness: 0.25 })
  );
  bottleCap.position.set(-2.98, -1.22, 0.12);
  root.add(bottleBody, bottleCap);

  // ================= 2. EQUIPPED 3D DECOR GROUPS =================
  // Fairy Lights Arch framing top of portrait
  const decorLightsGroup = new THREE.Group();
  const fairyBulbs: THREE.Mesh[] = [];
  const wireCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.65, 1.55, -0.35),
    new THREE.Vector3(-1.55, 2.22, -0.25),
    new THREE.Vector3(0, 2.42, -0.2),
    new THREE.Vector3(1.55, 2.22, -0.25),
    new THREE.Vector3(2.65, 1.55, -0.35),
  ]);
  const wireMesh = new THREE.Mesh(
    new THREE.TubeGeometry(wireCurve, 36, 0.014, 8, false),
    new THREE.MeshStandardMaterial({ color: 0xcab09e, roughness: 0.7 })
  );
  decorLightsGroup.add(wireMesh);

  for (let i = 0; i < 11; i++) {
    const pt = wireCurve.getPoint(i / 10);
    const bulbColor = i % 2 === 0 ? 0xfef08a : 0xfbcfe8;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.072, 14, 12),
      new THREE.MeshStandardMaterial({
        color: bulbColor,
        emissive: bulbColor,
        emissiveIntensity: 1.35,
        roughness: 0.18,
      })
    );
    bulb.position.copy(pt).add(new THREE.Vector3(0, -0.08, 0.04));
    decorLightsGroup.add(bulb);
    fairyBulbs.push(bulb);
  }
  root.add(decorLightsGroup);

  // Aromatic Candles on side trays
  const decorCandlesGroup = new THREE.Group();
  const candleFlames: THREE.Mesh[] = [];
  const candleSpecs: [number, number, number, number][] = [
    [-2.52, -1.64, -0.18, 0.44],
    [-2.28, -1.64, 0.1, 0.3],
    [2.42, -1.64, 0.08, 0.38],
  ];
  candleSpecs.forEach(([x, y, z, h]) => {
    const jar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.13, h * 0.78, 20),
      new THREE.MeshStandardMaterial({ color: 0xf7f1f8, roughness: 0.42 })
    );
    jar.position.set(x, y + (h * 0.78) / 2, z);
    const wax = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, h * 0.1, 18),
      new THREE.MeshStandardMaterial({ color: 0xe9d5ff, roughness: 0.55 })
    );
    wax.position.set(x, y + h * 0.78, z);
    const flame = new THREE.Mesh(
      new THREE.SphereGeometry(0.046, 12, 10),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 2.0,
        roughness: 0.2,
      })
    );
    flame.scale.set(0.74, 1.8, 0.74);
    flame.position.set(x, y + h * 0.88 + 0.05, z);
    decorCandlesGroup.add(jar, wax, flame);
    candleFlames.push(flame);
  });
  const candleLight = new THREE.PointLight(0xffcf87, 0.9, 7, 2);
  candleLight.position.set(-2.35, -0.95, 0.2);
  decorCandlesGroup.add(candleLight);
  decorCandlesGroup.visible = false;
  root.add(decorCandlesGroup);

  // Potted Monstera Plant on right side
  const decorPlantGroup = new THREE.Group();
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.18, 0.36, 22),
    new THREE.MeshStandardMaterial({ color: 0xfbf4f3, roughness: 0.52 })
  );
  pot.position.set(2.74, -1.46, -0.2);
  decorPlantGroup.add(pot);
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x3b8c66,
    roughness: 0.5,
    side: THREE.DoubleSide,
  });
  const leafAngles = [-0.6, -0.1, 0.45, 1.1, 2.0, -1.6];
  leafAngles.forEach((ang, idx) => {
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.018, 0.58 + (idx % 2) * 0.14, 8),
      leafMat
    );
    stem.position.set(2.74 + Math.cos(ang) * 0.12, -1.06, -0.2 + Math.sin(ang) * 0.12);
    stem.rotation.z = -Math.cos(ang) * 0.42;
    stem.rotation.x = Math.sin(ang) * 0.38;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), leafMat);
    leaf.scale.set(0.88, 0.12, 1.25);
    leaf.position.set(
      2.74 + Math.cos(ang) * 0.32,
      -0.78 + (idx % 2) * 0.12,
      -0.2 + Math.sin(ang) * 0.32
    );
    leaf.rotation.y = -ang;
    leaf.rotation.x = 0.32;
    decorPlantGroup.add(stem, leaf);
  });
  decorPlantGroup.visible = false;
  root.add(decorPlantGroup);

  // ================= 3. SCULPTED 3D PORTRAIT RELIEF & VOXEL CHARACTER =================
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.08, 0);
  root.add(headGroup);

  // Wrapper for realistic portrait style
  const realisticGroup = new THREE.Group();
  headGroup.add(realisticGroup);

  // Sibling Hoạt hình 2D kiểu Nhật Bản rig
  const animeRig = buildAnime2DCharacter(woodMat);
  animeRig.group.visible = false;
  headGroup.add(animeRig.group);

  // Sibling Hoạt hình 3D Pixar rig (CGI portrait relief + animated expressions)
  const pixarRig = buildPixar3DCharacter(woodMat, maxAnisotropy);
  pixarRig.group.visible = false;
  headGroup.add(pixarRig.group);

  let currentStyle: CharacterStyle = 'realistic';

  // Soft wooden backing halo behind portrait for luxury mirror depth
  const backingFrame = new THREE.Mesh(
    new THREE.BoxGeometry(PORTRAIT_SIZE + 0.18, PORTRAIT_SIZE + 0.18, 0.14),
    woodMat
  );
  backingFrame.position.set(0, 0, -0.09);
  realisticGroup.add(backingFrame);

  // Soft cream inner bezel
  const bezel = new THREE.Mesh(
    new THREE.BoxGeometry(PORTRAIT_SIZE + 0.05, PORTRAIT_SIZE + 0.05, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xfff8f6, roughness: 0.85, envMapIntensity: 0.1 })
  );
  bezel.position.set(0, 0, -0.045);
  realisticGroup.add(bezel);

  // Soft rounded alpha mask for seamless portrait presentation
  const roundedAlpha = createRoundedAlphaTexture();

  // Main Photorealistic Curved Portrait Mesh
  const portraitGeo = buildCurvedPortraitGeometry(PORTRAIT_SIZE, 48, 0);
  const portraitMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    alphaMap: roundedAlpha,
    transparent: true,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.08,
  });
  const portraitMesh = new THREE.Mesh(portraitGeo, portraitMat);
  realisticGroup.add(portraitMesh);

  // Raycast hit mesh sharing exact curved geometry & UV mapping
  const faceHitMesh = portraitMesh;

  // Interactive 512x512 CanvasTexture Layer for Live Foam, Clay Mask, Mist, Blush & Gloss Painting!
  const paintCanvas = document.createElement('canvas');
  paintCanvas.width = PAINT_RES;
  paintCanvas.height = PAINT_RES;
  const paintCtx = paintCanvas.getContext('2d')!;
  const paintTex = new THREE.CanvasTexture(paintCanvas);
  paintTex.colorSpace = THREE.SRGBColorSpace;
  paintTex.needsUpdate = true;

  const paintGeo = buildCurvedPortraitGeometry(PORTRAIT_SIZE, 48, 0.014);
  const paintMat = new THREE.MeshStandardMaterial({
    map: paintTex,
    alphaMap: roundedAlpha,
    transparent: true,
    opacity: 0.96,
    roughness: 0.48,
    metalness: 0.0,
    envMapIntensity: 0.16,
    depthWrite: false,
  });
  const paintMesh = new THREE.Mesh(paintGeo, paintMat);
  realisticGroup.add(paintMesh);

  // Subtle Ambient Rosy Glow Cheeks & Radiance Layer (reacts to mood + glowFactor)
  const cheekGlowTex = createSoftGlowTexture(251, 113, 133);
  const cheekGlowMat = new THREE.MeshBasicMaterial({
    map: cheekGlowTex,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const cheekL = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.46), cheekGlowMat);
  cheekL.position.copy(uvToLocal(0.415, 0.525, 0.022));
  const cheekR = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.46), cheekGlowMat);
  cheekR.position.copy(uvToLocal(0.585, 0.525, 0.022));
  realisticGroup.add(cheekL, cheekR);

  // Subtle mood tint veil (cool lavender when sleepy, soft sky-blue when sad)
  const moodVeilMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    alphaMap: roundedAlpha,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const moodVeilMesh = new THREE.Mesh(
    buildCurvedPortraitGeometry(PORTRAIT_SIZE, 24, 0.026),
    moodVeilMat
  );
  realisticGroup.add(moodVeilMesh);

  // ================= 4. TASTEFUL 3D MOOD EFFECTS (7 MOODS) =================
  // Love: Floating Crystalline 3D Hearts beside temples
  const loveHeartsGroup = new THREE.Group();
  const heartShape = new THREE.Shape();
  heartShape.moveTo(0, -0.09);
  heartShape.bezierCurveTo(-0.14, 0.02, -0.14, 0.14, -0.04, 0.14);
  heartShape.bezierCurveTo(0, 0.14, 0, 0.1, 0, 0.08);
  heartShape.bezierCurveTo(0, 0.1, 0, 0.14, 0.04, 0.14);
  heartShape.bezierCurveTo(0.14, 0.14, 0.14, 0.02, 0, -0.09);
  const heartGeo = new THREE.ExtrudeGeometry(heartShape, {
    depth: 0.035,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  const heartMat = new THREE.MeshPhysicalMaterial({
    color: 0xf43f5e,
    emissive: 0xf472b6,
    emissiveIntensity: 0.45,
    roughness: 0.18,
    clearcoat: 0.9,
  });
  const heartPositions: [number, number, number][] = [
    [-0.98, 0.72, 0.25],
    [0.98, 0.72, 0.25],
    [-0.78, 1.04, 0.22],
    [0.8, 1.06, 0.22],
  ];
  heartPositions.forEach(([x, y, z], i) => {
    const hm = new THREE.Mesh(heartGeo, heartMat);
    hm.position.set(x, y, z);
    hm.rotation.z = i % 2 === 0 ? 0.18 : -0.18;
    hm.scale.setScalar(i >= 2 ? 0.72 : 0.92);
    loveHeartsGroup.add(hm);
  });
  loveHeartsGroup.visible = false;
  realisticGroup.add(loveHeartsGroup);

  // Sleepy: Rising translucent Zzz sprites near top-right temple
  const zzzTex = createZzzTexture();
  const sleepyGroup = new THREE.Group();
  const zzzSprites: THREE.Sprite[] = [];
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: zzzTex,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    sp.position.set(0.86 + i * 0.18, 0.65 + i * 0.24, 0.3);
    const sc = 0.22 + i * 0.08;
    sp.scale.set(sc, sc, 1);
    sleepyGroup.add(sp);
    zzzSprites.push(sp);
  }
  sleepyGroup.visible = false;
  realisticGroup.add(sleepyGroup);

  // Surprised: Dewy Aqua Shimmer Ring expanding gently
  const surprisedRingMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const surprisedRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.03, 48),
    surprisedRingMat
  );
  surprisedRing.position.set(0, 0.18, 0.34);
  surprisedRing.visible = false;
  realisticGroup.add(surprisedRing);

  // Sad: Glossy 3D teardrop gliding softly down from left lash line (UV 0.415, 0.585)
  const tearMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.88,
  });
  const tearDrop = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 12), tearMat);
  tearDrop.scale.set(0.75, 1.4, 0.75);
  const tearStart = uvToLocal(0.415, 0.582, 0.04);
  tearDrop.position.copy(tearStart);
  tearDrop.visible = false;
  realisticGroup.add(tearDrop);

  // Happy / Tickle: Soft floating golden sparkle stars near temples
  const sparkleGroup = new THREE.Group();
  const sparkleMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.92,
  });
  const sparkleCoords: [number, number, number][] = [
    [-1.02, 0.56, 0.28],
    [1.04, 0.52, 0.28],
    [-0.86, 0.98, 0.24],
    [0.88, 0.96, 0.24],
    [-1.12, 0.14, 0.26],
    [1.12, 0.18, 0.26],
  ];
  const sparkleGeo = new THREE.OctahedronGeometry(0.065, 0);
  sparkleCoords.forEach(([x, y, z], idx) => {
    const sp = new THREE.Mesh(sparkleGeo, sparkleMat);
    sp.position.set(x, y, z);
    sp.scale.set(idx % 2 === 0 ? 1.0 : 0.72, idx % 2 === 0 ? 1.35 : 0.95, 0.45);
    sparkleGroup.add(sp);
  });
  sparkleGroup.visible = false;
  realisticGroup.add(sparkleGroup);

  // ================= 5. EQUIPPED 3D HEAD ACCESSORIES =================
  const accGroups: Record<string, THREE.Group> = {};

  // Kẹp Hoa Đào 3D — positioned cleanly on her right hair temple (UV 0.655, 0.70)
  const accFlower = new THREE.Group();
  const petalMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.42 });
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 12), petalMat);
    petal.scale.set(1, 0.9, 0.52);
    petal.position.set(Math.cos(ang) * 0.11, Math.sin(ang) * 0.11, 0);
    accFlower.add(petal);
  }
  const fCenter = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 14, 12),
    new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.35 })
  );
  fCenter.position.z = 0.035;
  accFlower.add(fCenter);
  accFlower.position.copy(uvToLocal(0.65, 0.705, 0.08));
  accFlower.rotation.set(-0.18, 0.25, -0.2);
  accFlower.visible = false;
  realisticGroup.add(accFlower);
  accGroups['acc_flower'] = accFlower;

  // Băng Đô Tai Thỏ 3D — curved cleanly across crown (UV center 0.50, 0.77)
  const accBunny = new THREE.Group();
  const bandMat = new THREE.MeshPhysicalMaterial({
    color: 0xf9a8d4,
    roughness: 0.85,
    sheen: 0.75,
    sheenColor: new THREE.Color(0xffffff),
  });
  const band = new THREE.Mesh(
    new THREE.TorusGeometry(0.79, 0.085, 14, 38, Math.PI * 0.96),
    bandMat
  );
  band.rotation.z = 0.06;
  band.position.set(0, 0.62, 0.28);
  accBunny.add(band);
  [-1, 1].forEach((side) => {
    const earOuter = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.36, 10, 16), bandMat);
    earOuter.scale.set(1, 1, 0.48);
    earOuter.position.set(side * 0.34, 1.48, 0.26);
    earOuter.rotation.z = -side * 0.28;
    const earIn = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.058, 0.26, 8, 12),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.8 })
    );
    earIn.scale.set(1, 1, 0.4);
    earIn.position.set(side * 0.345, 1.47, 0.31);
    earIn.rotation.z = -side * 0.28;
    accBunny.add(earOuter, earIn);
  });
  accBunny.visible = false;
  realisticGroup.add(accBunny);
  accGroups['acc_bunny'] = accBunny;

  // Tai Nghe Studio 3D — framing ears cleanly at UV (0.31 / 0.69, 0.56)
  const accPhones = new THREE.Group();
  const hpBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.86, 0.065, 14, 40, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xc084fc, roughness: 0.28, metalness: 0.35 })
  );
  hpBand.position.set(0, 0.44, 0.28);
  accPhones.add(hpBand);
  [-1, 1].forEach((side) => {
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.16, 24),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.24, metalness: 0.35 })
    );
    cup.rotation.z = Math.PI / 2;
    cup.position.copy(uvToLocal(side < 0 ? 0.295 : 0.705, 0.555, 0.1));
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.165, 0.024, 10, 24),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf472b6,
        emissiveIntensity: 1.35,
      })
    );
    ring.rotation.y = Math.PI / 2;
    ring.position.copy(cup.position).add(new THREE.Vector3(side * 0.085, 0, 0));
    accPhones.add(cup, ring);
  });
  accPhones.visible = false;
  realisticGroup.add(accPhones);
  accGroups['acc_phones'] = accPhones;

  // Vương Miện Vàng 3D — perched gracefully on top crown (UV 0.50, 0.83)
  const accCrown = new THREE.Group();
  const crownGold = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    metalness: 0.92,
    roughness: 0.18,
  });
  const cBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.27, 0.14, 24, 1, true), crownGold);
  cBase.material.side = THREE.DoubleSide;
  accCrown.add(cBase);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 12), crownGold);
    spike.position.set(Math.cos(a) * 0.285, 0.15, Math.sin(a) * 0.285);
    const gem = new THREE.Mesh(
      new THREE.SphereGeometry(0.04, 10, 10),
      new THREE.MeshPhysicalMaterial({
        color: i % 2 === 0 ? 0xf472b6 : 0x38bdf8,
        roughness: 0.08,
        clearcoat: 1.0,
      })
    );
    gem.position.set(Math.cos(a) * 0.285, 0.26, Math.sin(a) * 0.285);
    accCrown.add(spike, gem);
  }
  accCrown.position.copy(uvToLocal(0.5, 0.83, 0.16));
  accCrown.rotation.x = -0.14;
  accCrown.visible = false;
  realisticGroup.add(accCrown);
  accGroups['acc_crown'] = accCrown;

  // ================= 6. INTERACTIVE 3D BLEMISH / PORE SPOTS =================
  // Carefully mapped to forehead, cheeks, nose wing & chin (never blocking eyes/lips!)
  const blemishUVs: [number, number][] = [
    [0.44, 0.695], // left forehead
    [0.545, 0.71], // right forehead
    [0.395, 0.535], // left outer cheek
    [0.435, 0.485], // left lower cheek
    [0.605, 0.535], // right outer cheek
    [0.565, 0.485], // right lower cheek
    [0.478, 0.502], // subtle left nose wing pore
    [0.515, 0.395], // chin
  ];
  const blemishes: BlemishSpot[] = blemishUVs.map(([u, v], id) => {
    const mat = new THREE.MeshStandardMaterial({
      color: id % 2 === 0 ? 0xd9807c : 0xb57c6c,
      roughness: 0.58,
      metalness: 0.04,
      transparent: true,
      opacity: 0.9,
    });
    const baseScale = id === 6 ? 0.028 : 0.034 + (id % 3) * 0.005;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(baseScale, 12, 10), mat);
    mesh.scale.set(1.0, 1.0, 0.45);
    mesh.position.copy(uvToLocal(u, v, 0.018));
    mesh.userData.blemishId = id;
    realisticGroup.add(mesh);
    return { id, mesh, baseScale, cleared: false, clearAnim: 0 };
  });

  // ================= 7. LIVE INTERACTIVE SKINCARE CANVAS PAINTING =================
  const paintStroke = (uv: THREE.Vector2 | undefined, tool: ToolId) => {
    if (currentStyle === 'anime2d') {
      animeRig.paintStroke(uv, tool);
      return;
    }
    if (currentStyle === 'pixar3d') {
      pixarRig.paintStroke(uv, tool);
      return;
    }
    if (!uv) return;
    const px = uv.x * PAINT_RES;
    const py = (1 - uv.y) * PAINT_RES;
    // Clamp gently to facial zone so players don't paint over the wooden frame
    const distFace = Math.hypot((uv.x - 0.5) / 0.24, (uv.y - 0.55) / 0.28);
    if (distFace > 1.25) return;

    paintCtx.save();
    if (tool === 'foam') {
      // Fluffy soft white bubbles right under pointer
      for (let i = 0; i < 4; i++) {
        const ox = (Math.random() - 0.5) * 28;
        const oy = (Math.random() - 0.5) * 28;
        const r = 9 + Math.random() * 14;
        const g = paintCtx.createRadialGradient(px + ox, py + oy, 1, px + ox, py + oy, r);
        g.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
        g.addColorStop(0.7, 'rgba(232, 246, 255, 0.48)');
        g.addColorStop(1, 'rgba(232, 246, 255, 0)');
        paintCtx.fillStyle = g;
        paintCtx.beginPath();
        paintCtx.arc(px + ox, py + oy, r, 0, Math.PI * 2);
        paintCtx.fill();
      }
    } else if (tool === 'mist') {
      // Rinse foam gently + leave tiny dewy mist highlights
      paintCtx.globalCompositeOperation = 'destination-out';
      const erase = paintCtx.createRadialGradient(px, py, 6, px, py, 44);
      erase.addColorStop(0, 'rgba(0,0,0,0.48)');
      erase.addColorStop(1, 'rgba(0,0,0,0)');
      paintCtx.fillStyle = erase;
      paintCtx.beginPath();
      paintCtx.arc(px, py, 44, 0, Math.PI * 2);
      paintCtx.fill();

      paintCtx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 2; i++) {
        const ox = (Math.random() - 0.5) * 30;
        const oy = (Math.random() - 0.5) * 30;
        paintCtx.fillStyle = 'rgba(210, 245, 255, 0.42)';
        paintCtx.beginPath();
        paintCtx.arc(px + ox, py + oy, 2.5 + Math.random() * 2.5, 0, Math.PI * 2);
        paintCtx.fill();
      }
    } else if (tool === 'mask') {
      // Translucent cooling sage-mint jelly clay mask
      const r = 24;
      const g = paintCtx.createRadialGradient(px, py, 4, px, py, r);
      g.addColorStop(0, 'rgba(134, 239, 212, 0.44)');
      g.addColorStop(0.75, 'rgba(153, 246, 228, 0.28)');
      g.addColorStop(1, 'rgba(153, 246, 228, 0)');
      paintCtx.fillStyle = g;
      paintCtx.beginPath();
      paintCtx.arc(px, py, r, 0, Math.PI * 2);
      paintCtx.fill();
    } else if (tool === 'roller') {
      // Massage & absorb mask smoothly
      paintCtx.globalCompositeOperation = 'destination-out';
      const erase = paintCtx.createRadialGradient(px, py, 4, px, py, 36);
      erase.addColorStop(0, 'rgba(0,0,0,0.42)');
      erase.addColorStop(1, 'rgba(0,0,0,0)');
      paintCtx.fillStyle = erase;
      paintCtx.beginPath();
      paintCtx.arc(px, py, 36, 0, Math.PI * 2);
      paintCtx.fill();
    } else if (tool === 'brush') {
      // Delicate soft rosy peach blush stroke
      const g = paintCtx.createRadialGradient(px, py, 2, px, py, 22);
      g.addColorStop(0, 'rgba(251, 130, 152, 0.14)');
      g.addColorStop(1, 'rgba(251, 130, 152, 0)');
      paintCtx.fillStyle = g;
      paintCtx.beginPath();
      paintCtx.arc(px, py, 22, 0, Math.PI * 2);
      paintCtx.fill();
    } else if (tool === 'gloss') {
      // Subtle pearly-pink glossy sheen droplets (brightest on lips!)
      const g = paintCtx.createRadialGradient(px, py, 1, px, py, 12);
      g.addColorStop(0, 'rgba(255, 210, 224, 0.34)');
      g.addColorStop(1, 'rgba(255, 210, 224, 0)');
      paintCtx.fillStyle = g;
      paintCtx.beginPath();
      paintCtx.arc(px, py, 12, 0, Math.PI * 2);
      paintCtx.fill();
    }
    paintCtx.restore();
    paintTex.needsUpdate = true;
  };

  const clearSkincareLayer = () => {
    paintCtx.clearRect(0, 0, PAINT_RES, PAINT_RES);
    paintTex.needsUpdate = true;
    paintMat.opacity = 0.96;
    animeRig.clearSkincareLayer();
    pixarRig.clearSkincareLayer();
  };

  const fadeOverlaysForFinish = () => {
    // Keep soft rosy glow but fade heavy foam/mask residues so Before/After looks radiant!
    paintMat.opacity = 0.28;
    animeRig.fadeOverlaysForFinish();
    pixarRig.fadeOverlaysForFinish();
  };

  // ================= 8. MOOD, CHARACTER & LIGHTING SETTERS =================
  let currentMood: MoodId = 'idle';
  let currentGlow = 0;

  const setMoodVisual = (mood: MoodId, glowFactor: number) => {
    currentMood = mood;
    currentGlow = glowFactor;
    animeRig.setMoodVisual(mood, glowFactor);
    pixarRig.setMoodVisual(mood, glowFactor);

    loveHeartsGroup.visible = mood === 'love';
    sleepyGroup.visible = mood === 'sleepy';
    surprisedRing.visible = mood === 'surprised';
    tearDrop.visible = mood === 'sad';
    sparkleGroup.visible = mood === 'happy' || mood === 'tickle';

    if (mood === 'sleepy') {
      moodVeilMat.color.setHex(0xc4b5fd);
      moodVeilMat.opacity = 0.14;
    } else if (mood === 'sad') {
      moodVeilMat.color.setHex(0x93c5fd);
      moodVeilMat.opacity = 0.16;
    } else if (mood === 'love') {
      moodVeilMat.color.setHex(0xfbcfe8);
      moodVeilMat.opacity = 0.1;
    } else if (mood === 'happy') {
      moodVeilMat.color.setHex(0xfef3c7);
      moodVeilMat.opacity = 0.06;
    } else {
      moodVeilMat.opacity = 0;
    }

    const baseBlush =
      mood === 'love' || mood === 'happy'
        ? 0.24
        : mood === 'tickle'
          ? 0.2
          : mood === 'sad'
            ? 0.04
            : 0.08;
    cheekGlowMat.opacity = Math.min(0.45, baseBlush + glowFactor * 0.22);
  };

  const setCharacter = (char: CharacterData, onLoaded?: () => void) => {
    animeRig.setCharacter(char);
    pixarRig.setCharacter(char);
    const token = ++activePortraitToken;
    portraitMat.color.set(char.portraitTint || '#ffffff');

    const cached = portraitCache.get(char.portraitUrl);
    if (cached) {
      portraitMat.map = cached;
      portraitMat.needsUpdate = true;
      onLoaded?.();
      return;
    }

    textureLoader.load(
      char.portraitUrl,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(8, maxAnisotropy);
        tex.needsUpdate = true;
        portraitCache.set(char.portraitUrl, tex);
        if (token === activePortraitToken) {
          portraitMat.map = tex;
          portraitMat.needsUpdate = true;
          onLoaded?.();
        }
      },
      undefined,
      () => {
        onLoaded?.();
      }
    );
  };

  const setCharacterStyle = (style: CharacterStyle) => {
    currentStyle = style;
    realisticGroup.visible = style === 'realistic';
    animeRig.group.visible = style === 'anime2d';
    pixarRig.group.visible = style === 'pixar3d';
    if (style === 'anime2d') {
      animeRig.setMoodVisual(currentMood, currentGlow);
    } else if (style === 'pixar3d') {
      pixarRig.setMoodVisual(currentMood, currentGlow);
    }
  };

  const setEquipped = (head: string | null, decor: string[]) => {
    Object.keys(accGroups).forEach((key) => {
      accGroups[key].visible = key === head;
    });
    animeRig.setEquipped(head);
    pixarRig.setEquipped(head);
    decorLightsGroup.visible = decor.includes('dec_lights');
    decorCandlesGroup.visible = decor.includes('dec_candle');
    decorPlantGroup.visible = decor.includes('dec_plant');
  };

  const setLightingColors = (preset: LightingPreset) => {
    wallMat.color.setHex(preset.wallColor);
  };

  const updateMoodExpressions = (time: number) => {
    // Love hearts gentle float & pulse
    if (currentMood === 'love') {
      loveHeartsGroup.children.forEach((c, idx) => {
        const s = (idx >= 2 ? 0.72 : 0.92) * (1 + Math.sin(time * 5 + idx) * 0.08);
        c.scale.setScalar(s);
        c.position.y = heartPositions[idx][1] + Math.sin(time * 2.8 + idx * 1.1) * 0.05;
      });
    }
    // Sleepy Zzz float up softly
    if (currentMood === 'sleepy') {
      zzzSprites.forEach((sp, idx) => {
        const phase = (time * 0.55 + idx * 0.34) % 1;
        sp.position.y = 0.55 + phase * 0.75;
        sp.position.x = 0.85 + idx * 0.16 + Math.sin(time * 2.4 + idx) * 0.04;
        (sp.material as THREE.SpriteMaterial).opacity = Math.sin(phase * Math.PI) * 0.9;
      });
    }
    // Surprised expanding aqua ring
    if (currentMood === 'surprised') {
      const p = (time * 1.2) % 1;
      const sc = 0.72 + p * 0.52;
      surprisedRing.scale.set(sc, sc, 1);
      surprisedRingMat.opacity = (1 - p) * 0.5;
    }
    // Sad teardrop gliding gently down cheek
    if (currentMood === 'sad') {
      const drop = (time * 0.36) % 1;
      tearDrop.position.y = tearStart.y - drop * 0.28;
      tearMat.opacity = 0.9 * (1 - drop * 0.5);
    }
    // Candle flame flicker
    candleFlames.forEach((f, idx) => {
      const flick = 1 + Math.sin(time * 9 + idx * 2.1) * 0.12;
      f.scale.set(0.74, 1.78 * flick, 0.74);
    });
    candleLight.intensity = 0.85 + Math.sin(time * 7.5) * 0.14;

    // Fairy bulbs gentle twinkle
    fairyBulbs.forEach((b, idx) => {
      const mat = b.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 1.05 + Math.sin(time * 2.6 + idx * 0.9) * 0.42;
    });

    // Blemish shrink pop animation when cleared
    blemishes.forEach((spot) => {
      if (spot.cleared && spot.clearAnim < 1) {
        spot.clearAnim = Math.min(1, spot.clearAnim + 0.09);
        const s = Math.max(0.001, 1 - spot.clearAnim);
        spot.mesh.scale.set(s, s, s * 0.45);
        if (spot.clearAnim >= 1) {
          spot.mesh.visible = false;
        }
      }
    });

    // Subtle pearly cheek glow pulse
    if (currentGlow > 0.4) {
      cheekGlowMat.opacity = Math.min(
        0.48,
        0.18 + currentGlow * 0.22 + Math.sin(time * 2.2) * 0.03
      );
    }

    // Happy / Tickle golden sparkle twinkle
    if (sparkleGroup.visible) {
      sparkleGroup.children.forEach((sp, idx) => {
        const pulse = 0.72 + Math.abs(Math.sin(time * (currentMood === 'tickle' ? 7.5 : 3.8) + idx * 1.3)) * 0.6;
        sp.scale.set(pulse * 0.85, pulse * 1.25, 0.45);
        sp.position.y = sparkleCoords[idx][1] + Math.sin(time * 3.2 + idx) * 0.05;
        sp.rotation.z = time * (idx % 2 === 0 ? 1.2 : -1.2);
      });
    }

    if (currentStyle === 'anime2d') {
      animeRig.update(time);
    } else if (currentStyle === 'pixar3d') {
      pixarRig.update(time);
    }
  };

  const resetBlemishes = () => {
    blemishes.forEach((spot) => {
      spot.cleared = false;
      spot.clearAnim = 0;
      spot.mesh.visible = true;
      spot.mesh.scale.set(1.0, 1.0, 0.45);
    });
    animeRig.resetBlemishes();
    pixarRig.resetBlemishes();
    clearSkincareLayer();
  };

  const getHitMesh = () => {
    if (currentStyle === 'anime2d') return animeRig.hitMesh;
    if (currentStyle === 'pixar3d') return pixarRig.hitMesh;
    return faceHitMesh;
  };
  const getBlemishes = () => {
    if (currentStyle === 'anime2d') return animeRig.blemishes;
    if (currentStyle === 'pixar3d') return pixarRig.blemishes;
    return blemishes;
  };

  const dispose = () => {
    portraitCache.forEach((tex) => tex.dispose());
    portraitCache.clear();
    roundedAlpha.dispose();
    paintTex.dispose();
    cheekGlowTex.dispose();
    zzzTex.dispose();
    portraitGeo.dispose();
    paintGeo.dispose();
    heartGeo.dispose();
    sparkleGeo.dispose();
    animeRig.dispose();
    pixarRig.dispose();
  };

  setMoodVisual('idle', 0);

  return {
    root,
    headGroup,
    wallMat,
    candleLight,
    candleFlames,
    fairyBulbs,
    decorLightsGroup,
    decorCandlesGroup,
    decorPlantGroup,
    accGroups,
    getHitMesh,
    getBlemishes,
    setCharacterStyle,
    setMoodVisual,
    setCharacter,
    setEquipped,
    setLightingColors,
    paintStroke,
    clearSkincareLayer,
    fadeOverlaysForFinish,
    updateMoodExpressions,
    resetBlemishes,
    dispose,
  };
}
