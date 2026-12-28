import * as THREE from 'three';
import { CharacterData, MoodId, ToolId } from '../types/game';
import { getBlemishUVsForLook, getFaceLandmarksForLook } from '../lib/faceLandmarks';
import { BlemishSpot } from './spaSceneBuilder';

export interface Pixar3DCharacterRig {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  blemishes: BlemishSpot[];
  setCharacter: (char: CharacterData) => void;
  setEquipped: (head: string | null) => void;
  setMoodVisual: (mood: MoodId, glowFactor: number) => void;
  paintStroke: (uv: THREE.Vector2 | undefined, tool: ToolId) => void;
  clearSkincareLayer: () => void;
  fadeOverlaysForFinish: () => void;
  update: (time: number) => void;
  resetBlemishes: () => void;
  dispose: () => void;
}

const PORTRAIT_SIZE = 3.65;
const PAINT_RES = 512;

/**
 * Curved 3D relief matching the Pixar CGI spa portraits:
 * face oval centered around UV (0.50, 0.56), silky rounded cheeks & nose tip.
 */
function getPixarReliefZ(u: number, v: number): number {
  const dxAll = (u - 0.5) / 0.52;
  const dyAll = (v - 0.5) / 0.52;
  const edgeFade = Math.max(0, 1 - Math.pow(Math.max(Math.abs(dxAll), Math.abs(dyAll)), 3.2));

  const pillowDome = Math.exp(-((u - 0.5) ** 2 / 0.25 + (v - 0.52) ** 2 / 0.25)) * 0.14;
  const faceDx = (u - 0.5) / 0.2;
  const faceDy = (v - 0.57) / 0.23;
  const faceDome = Math.exp(-(faceDx * faceDx + faceDy * faceDy)) * 0.26;
  const noseDx = (u - 0.5) / 0.048;
  const noseDy = (v - 0.535) / 0.068;
  const noseTip = Math.exp(-(noseDx * noseDx + noseDy * noseDy)) * 0.125;
  const cheekL = Math.exp(-(((u - 0.39) / 0.08) ** 2 + ((v - 0.53) / 0.075) ** 2)) * 0.068;
  const cheekR = Math.exp(-(((u - 0.61) / 0.08) ** 2 + ((v - 0.53) / 0.075) ** 2)) * 0.068;
  const chin = Math.exp(-(((u - 0.5) / 0.08) ** 2 + ((v - 0.405) / 0.048) ** 2)) * 0.045;

  return (pillowDome + faceDome + noseTip + cheekL + cheekR + chin) * edgeFade;
}

function buildCurvedGeometry(size: number, segs: number, zOffset = 0): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setZ(i, getPixarReliefZ(uv.getX(i), uv.getY(i)) + zOffset);
  }
  geo.computeVertexNormals();
  return geo;
}

function uvToLocal(u: number, v: number, zOffset = 0): THREE.Vector3 {
  return new THREE.Vector3(
    (u - 0.5) * PORTRAIT_SIZE,
    (v - 0.5) * PORTRAIT_SIZE,
    getPixarReliefZ(u, v) + zOffset
  );
}

/**
 * Soft organic feathered alpha mask so the character melts seamlessly into
 * the 3D spa pillow behind and soft blanket in front — no rectangular frame look.
 */
function createFeatheredPortraitAlpha(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 512, 512);

  const g = ctx.createRadialGradient(256, 240, 128, 256, 256, 242);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.76, 'rgba(255,255,255,1)');
  g.addColorStop(0.92, 'rgba(255,255,255,0.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  const bodyG = ctx.createRadialGradient(256, 390, 90, 256, 405, 220);
  bodyG.addColorStop(0, 'rgba(255,255,255,0.95)');
  bodyG.addColorStop(0.78, 'rgba(255,255,255,0.65)');
  bodyG.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = bodyG;
  ctx.fillRect(0, 240, 512, 272);

  ctx.globalCompositeOperation = 'destination-in';
  const fadeTop = ctx.createLinearGradient(0, 0, 0, 62);
  fadeTop.addColorStop(0, 'rgba(0,0,0,0)');
  fadeTop.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = fadeTop;
  ctx.fillRect(0, 0, 512, 62);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 62, 512, 450);

  const fadeL = ctx.createLinearGradient(0, 0, 48, 0);
  fadeL.addColorStop(0, 'rgba(0,0,0,0)');
  fadeL.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = fadeL;
  ctx.fillRect(0, 0, 48, 512);
  ctx.fillStyle = '#000000';
  ctx.fillRect(48, 0, 464, 512);

  const fadeR = ctx.createLinearGradient(464, 0, 512, 0);
  fadeR.addColorStop(0, 'rgba(0,0,0,1)');
  fadeR.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fadeR;
  ctx.fillRect(464, 0, 48, 512);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 464, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createSoftGlowTexture(r: number, g: number, b: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, `rgba(${r},${g},${b},0.65)`);
  grad.addColorStop(0.55, `rgba(${r},${g},${b},0.22)`);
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
  ctx.font = 'italic 800 58px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(139, 92, 246, 0.92)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.lineWidth = 6;
  ctx.strokeText('Z', 64, 64);
  ctx.fillText('Z', 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildPixar3DCharacter(
  _woodMat: THREE.MeshStandardMaterial,
  maxAnisotropy = 4
): Pixar3DCharacterRig {
  const group = new THREE.Group();
  const textureLoader = new THREE.TextureLoader();
  const portraitCache = new Map<string, THREE.Texture>();
  let activeToken = 0;

  // Soft feathered alpha mask — NO wooden picture frame or bezel
  const softAlpha = createFeatheredPortraitAlpha();

  // Main Curved 3D Pixar Portrait nestled directly on the 3D spa pillow
  const portraitGeo = buildCurvedGeometry(PORTRAIT_SIZE, 48, 0);
  const portraitMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    alphaMap: softAlpha,
    transparent: true,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.1,
  });
  const portraitMesh = new THREE.Mesh(portraitGeo, portraitMat);
  group.add(portraitMesh);

  // Interactive 512x512 Live Skincare Painting Layer
  const paintCanvas = document.createElement('canvas');
  paintCanvas.width = PAINT_RES;
  paintCanvas.height = PAINT_RES;
  const paintCtx = paintCanvas.getContext('2d')!;
  const paintTex = new THREE.CanvasTexture(paintCanvas);
  paintTex.colorSpace = THREE.SRGBColorSpace;
  const paintGeo = buildCurvedGeometry(PORTRAIT_SIZE, 48, 0.017);
  const paintMat = new THREE.MeshStandardMaterial({
    map: paintTex,
    alphaMap: softAlpha,
    transparent: true,
    opacity: 0.96,
    roughness: 0.44,
    metalness: 0.0,
    envMapIntensity: 0.18,
    depthWrite: false,
  });
  const paintMesh = new THREE.Mesh(paintGeo, paintMat);
  group.add(paintMesh);

  // Soft Ambient Rosy Cheek Glow Overlay (repositioned accurately per character in setCharacter)
  const cheekGlowTex = createSoftGlowTexture(251, 113, 133);
  const cheekGlowMat = new THREE.MeshBasicMaterial({
    map: cheekGlowTex,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
  });
  const initLandmarks = getFaceLandmarksForLook('mai', 'pixar3d');
  const cheekL = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.42), cheekGlowMat);
  cheekL.position.copy(uvToLocal(initLandmarks.cheekLeft[0], initLandmarks.cheekLeft[1], 0.025));
  const cheekR = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.42), cheekGlowMat);
  cheekR.position.copy(uvToLocal(initLandmarks.cheekRight[0], initLandmarks.cheekRight[1], 0.025));
  group.add(cheekL, cheekR);

  // Soft Mood Tint Veil (non-occluding ambient aura)
  const moodVeilMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    alphaMap: softAlpha,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const moodVeilMesh = new THREE.Mesh(buildCurvedGeometry(PORTRAIT_SIZE, 24, 0.028), moodVeilMat);
  group.add(moodVeilMesh);

  // 3D Mood Effects (Hearts, Zzz, Surprised Ring, Teardrop, Sparkles)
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
    emissiveIntensity: 0.5,
    roughness: 0.18,
    clearcoat: 0.9,
  });
  const heartPositions: [number, number, number][] = [
    [-1.06, 0.72, 0.25],
    [1.06, 0.72, 0.25],
    [-0.84, 1.06, 0.22],
    [0.84, 1.06, 0.22],
  ];
  heartPositions.forEach(([x, y, z], i) => {
    const hm = new THREE.Mesh(heartGeo, heartMat);
    hm.position.set(x, y, z);
    hm.rotation.z = i % 2 === 0 ? 0.18 : -0.18;
    hm.scale.setScalar(i >= 2 ? 0.74 : 0.95);
    loveHeartsGroup.add(hm);
  });
  loveHeartsGroup.visible = false;
  group.add(loveHeartsGroup);

  const zzzTex = createZzzTexture();
  const sleepyGroup = new THREE.Group();
  const zzzSprites: THREE.Sprite[] = [];
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: zzzTex,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      })
    );
    sp.position.set(0.92 + i * 0.18, 0.68 + i * 0.24, 0.32);
    const sc = 0.24 + i * 0.08;
    sp.scale.set(sc, sc, 1);
    sleepyGroup.add(sp);
    zzzSprites.push(sp);
  }
  sleepyGroup.visible = false;
  group.add(sleepyGroup);

  // Gentle aqua dew sparkles near temples for 'surprised' (no ring crossing the face)
  const dewSparkleGroup = new THREE.Group();
  const dewSparkleMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.9,
  });
  const dewSparkleGeo = new THREE.OctahedronGeometry(0.068, 0);
  const dewSparkleCoords: [number, number, number][] = [
    [-1.08, 0.72, 0.24],
    [1.08, 0.72, 0.24],
    [-0.92, 1.06, 0.22],
    [0.92, 1.06, 0.22],
  ];
  dewSparkleCoords.forEach(([x, y, z]) => {
    const sp = new THREE.Mesh(dewSparkleGeo, dewSparkleMat);
    sp.position.set(x, y, z);
    dewSparkleGroup.add(sp);
  });
  dewSparkleGroup.visible = false;
  group.add(dewSparkleGroup);

  const sparkleGroup = new THREE.Group();
  const sparkleMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.94,
  });
  const sparkleGeo = new THREE.OctahedronGeometry(0.068, 0);
  const sparkleCoords: [number, number, number][] = [
    [-1.08, 0.58, 0.28],
    [1.08, 0.54, 0.28],
    [-0.88, 1.02, 0.25],
    [0.9, 1.0, 0.25],
    [-1.16, 0.16, 0.26],
    [1.16, 0.2, 0.26],
  ];
  sparkleCoords.forEach(([x, y, z], idx) => {
    const sp = new THREE.Mesh(sparkleGeo, sparkleMat);
    sp.position.set(x, y, z);
    sp.scale.set(idx % 2 === 0 ? 1.0 : 0.72, idx % 2 === 0 ? 1.35 : 0.95, 0.45);
    sparkleGroup.add(sp);
  });
  sparkleGroup.visible = false;
  group.add(sparkleGroup);

  // Equipped 3D Head Accessories tuned to Pixar portrait crown/ears/temples
  const accGroups: Record<string, THREE.Group> = {};

  const accFlower = new THREE.Group();
  const petalMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.42 });
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), petalMat);
    petal.scale.set(1, 0.9, 0.52);
    petal.position.set(Math.cos(ang) * 0.12, Math.sin(ang) * 0.12, 0);
    accFlower.add(petal);
  }
  const fCenter = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 14, 12),
    new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.35 })
  );
  fCenter.position.z = 0.04;
  accFlower.add(fCenter);
  accFlower.position.copy(uvToLocal(0.665, 0.75, 0.09));
  accFlower.rotation.set(-0.18, 0.25, -0.22);
  accFlower.visible = false;
  group.add(accFlower);
  accGroups['acc_flower'] = accFlower;

  const accBunny = new THREE.Group();
  const bandMat = new THREE.MeshPhysicalMaterial({
    color: 0xf9a8d4,
    roughness: 0.85,
    sheen: 0.75,
    sheenColor: new THREE.Color(0xffffff),
  });
  const band = new THREE.Mesh(
    new THREE.TorusGeometry(0.84, 0.088, 14, 38, Math.PI * 0.96),
    bandMat
  );
  band.rotation.z = 0.06;
  band.position.set(0, 0.84, 0.28);
  accBunny.add(band);
  [-1, 1].forEach((side) => {
    const earOuter = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.38, 10, 16), bandMat);
    earOuter.scale.set(1, 1, 0.48);
    earOuter.position.set(side * 0.36, 1.72, 0.26);
    earOuter.rotation.z = -side * 0.28;
    const earIn = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.06, 0.28, 8, 12),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.8 })
    );
    earIn.scale.set(1, 1, 0.4);
    earIn.position.set(side * 0.365, 1.71, 0.31);
    earIn.rotation.z = -side * 0.28;
    accBunny.add(earOuter, earIn);
  });
  accBunny.visible = false;
  group.add(accBunny);
  accGroups['acc_bunny'] = accBunny;

  const accPhones = new THREE.Group();
  const hpBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.92, 0.068, 14, 40, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xc084fc, roughness: 0.28, metalness: 0.35 })
  );
  hpBand.position.set(0, 0.72, 0.28);
  accPhones.add(hpBand);
  [-1, 1].forEach((side) => {
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.25, 0.16, 24),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.24, metalness: 0.35 })
    );
    cup.rotation.z = Math.PI / 2;
    cup.position.copy(uvToLocal(side < 0 ? 0.28 : 0.72, 0.56, 0.12));
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.17, 0.025, 10, 24),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf472b6,
        emissiveIntensity: 1.35,
      })
    );
    ring.rotation.y = Math.PI / 2;
    ring.position.copy(cup.position).add(new THREE.Vector3(side * 0.088, 0, 0));
    accPhones.add(cup, ring);
  });
  accPhones.visible = false;
  group.add(accPhones);
  accGroups['acc_phones'] = accPhones;

  const accCrown = new THREE.Group();
  const crownGold = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    metalness: 0.92,
    roughness: 0.18,
  });
  const cBase = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.29, 0.15, 24, 1, true), crownGold);
  cBase.material.side = THREE.DoubleSide;
  accCrown.add(cBase);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.22, 12), crownGold);
    spike.position.set(Math.cos(a) * 0.3, 0.16, Math.sin(a) * 0.3);
    const gem = new THREE.Mesh(
      new THREE.SphereGeometry(0.042, 10, 10),
      new THREE.MeshPhysicalMaterial({
        color: i % 2 === 0 ? 0xf472b6 : 0x38bdf8,
        roughness: 0.08,
        clearcoat: 1.0,
      })
    );
    gem.position.set(Math.cos(a) * 0.3, 0.27, Math.sin(a) * 0.3);
    accCrown.add(spike, gem);
  }
  accCrown.position.copy(uvToLocal(0.5, 0.895, 0.18));
  accCrown.rotation.x = -0.14;
  accCrown.visible = false;
  group.add(accCrown);
  accGroups['acc_crown'] = accCrown;

  // 8 Clickable 3D Blemishes positioned dynamically from exact per-character landmarks
  const initBlemishes = getBlemishUVsForLook('mai', 'pixar3d');
  const blemishes: BlemishSpot[] = initBlemishes.map(([u, v], id) => {
    const mat = new THREE.MeshStandardMaterial({
      color: id % 2 === 0 ? 0xd9807c : 0xb57c6c,
      roughness: 0.55,
      metalness: 0.03,
      transparent: true,
      opacity: 0.9,
    });
    const baseScale = id === 6 ? 0.026 : 0.033 + (id % 3) * 0.004;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(baseScale, 12, 10), mat);
    mesh.scale.set(1.0, 1.0, 0.48);
    mesh.position.copy(uvToLocal(u, v, 0.024));
    mesh.userData.blemishId = id;
    group.add(mesh);
    return { id, mesh, baseScale, cleared: false, clearAnim: 0 };
  });

  const repositionForChar = (charId: string) => {
    const lm = getFaceLandmarksForLook(charId, 'pixar3d');
    cheekL.position.copy(uvToLocal(lm.cheekLeft[0], lm.cheekLeft[1], 0.025));
    cheekR.position.copy(uvToLocal(lm.cheekRight[0], lm.cheekRight[1], 0.025));
    lm.blemishes.forEach(([u, v], idx) => {
      if (blemishes[idx]) {
        blemishes[idx].mesh.position.copy(uvToLocal(u, v, 0.024));
      }
    });
  };

  // Live Interactive Skincare Painting matching pointer UV
  const paintStroke = (uv: THREE.Vector2 | undefined, tool: ToolId) => {
    if (!uv) return;
    const px = uv.x * PAINT_RES;
    const py = (1 - uv.y) * PAINT_RES;
    const distFace = Math.hypot((uv.x - 0.5) / 0.25, (uv.y - 0.57) / 0.27);
    if (distFace > 1.25) return;

    paintCtx.save();
    if (tool === 'foam') {
      for (let i = 0; i < 4; i++) {
        const ox = (Math.random() - 0.5) * 28;
        const oy = (Math.random() - 0.5) * 28;
        const r = 9 + Math.random() * 14;
        const g = paintCtx.createRadialGradient(px + ox, py + oy, 1, px + ox, py + oy, r);
        g.addColorStop(0, 'rgba(255, 255, 255, 0.74)');
        g.addColorStop(0.7, 'rgba(232, 246, 255, 0.48)');
        g.addColorStop(1, 'rgba(232, 246, 255, 0)');
        paintCtx.fillStyle = g;
        paintCtx.beginPath();
        paintCtx.arc(px + ox, py + oy, r, 0, Math.PI * 2);
        paintCtx.fill();
      }
    } else if (tool === 'mist') {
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
        paintCtx.fillStyle = 'rgba(210, 245, 255, 0.45)';
        paintCtx.beginPath();
        paintCtx.arc(px + ox, py + oy, 2.5 + Math.random() * 2.5, 0, Math.PI * 2);
        paintCtx.fill();
      }
    } else if (tool === 'mask') {
      const g = paintCtx.createRadialGradient(px, py, 4, px, py, 24);
      g.addColorStop(0, 'rgba(134, 239, 212, 0.46)');
      g.addColorStop(0.75, 'rgba(153, 246, 228, 0.28)');
      g.addColorStop(1, 'rgba(153, 246, 228, 0)');
      paintCtx.fillStyle = g;
      paintCtx.beginPath();
      paintCtx.arc(px, py, 24, 0, Math.PI * 2);
      paintCtx.fill();
    } else if (tool === 'roller') {
      paintCtx.globalCompositeOperation = 'destination-out';
      const erase = paintCtx.createRadialGradient(px, py, 4, px, py, 36);
      erase.addColorStop(0, 'rgba(0,0,0,0.42)');
      erase.addColorStop(1, 'rgba(0,0,0,0)');
      paintCtx.fillStyle = erase;
      paintCtx.beginPath();
      paintCtx.arc(px, py, 36, 0, Math.PI * 2);
      paintCtx.fill();
    } else if (tool === 'brush') {
      const g = paintCtx.createRadialGradient(px, py, 2, px, py, 22);
      g.addColorStop(0, 'rgba(251, 130, 152, 0.16)');
      g.addColorStop(1, 'rgba(251, 130, 152, 0)');
      paintCtx.fillStyle = g;
      paintCtx.beginPath();
      paintCtx.arc(px, py, 22, 0, Math.PI * 2);
      paintCtx.fill();
    } else if (tool === 'gloss') {
      const g = paintCtx.createRadialGradient(px, py, 1, px, py, 12);
      g.addColorStop(0, 'rgba(255, 210, 224, 0.36)');
      g.addColorStop(1, 'rgba(255, 210, 224, 0)');
      paintCtx.fillStyle = g;
      paintCtx.beginPath();
      paintCtx.arc(px, py, 12, 0, Math.PI * 2);
      paintCtx.fill();
    }
    paintCtx.restore();
    paintTex.needsUpdate = true;
  };

  let currentMood: MoodId = 'idle';
  let currentGlow = 0;

  const setMoodVisual = (mood: MoodId, glowFactor: number) => {
    currentMood = mood;
    currentGlow = glowFactor;

    loveHeartsGroup.visible = mood === 'love';
    sleepyGroup.visible = mood === 'sleepy';
    dewSparkleGroup.visible = mood === 'surprised';
    sparkleGroup.visible = mood === 'happy' || mood === 'tickle';

    if (mood === 'sleepy') {
      moodVeilMat.color.setHex(0xc4b5fd);
      moodVeilMat.opacity = 0.12;
    } else if (mood === 'sad') {
      moodVeilMat.color.setHex(0x93c5fd);
      moodVeilMat.opacity = 0.12;
    } else if (mood === 'love') {
      moodVeilMat.color.setHex(0xfbcfe8);
      moodVeilMat.opacity = 0.09;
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
            ? 0.05
            : 0.08;
    cheekGlowMat.opacity = Math.min(0.44, baseBlush + glowFactor * 0.2);
  };

  const setCharacter = (char: CharacterData) => {
    repositionForChar(char.id);
    const token = ++activeToken;
    portraitMat.color.set(char.pixarPortraitTint || '#ffffff');

    const cached = portraitCache.get(char.pixarPortraitUrl);
    if (cached) {
      portraitMat.map = cached;
      portraitMat.needsUpdate = true;
      return;
    }

    textureLoader.load(char.pixarPortraitUrl, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = Math.min(8, maxAnisotropy);
      tex.needsUpdate = true;
      portraitCache.set(char.pixarPortraitUrl, tex);
      if (token === activeToken) {
        portraitMat.map = tex;
        portraitMat.needsUpdate = true;
      }
    });
  };

  const setEquipped = (head: string | null) => {
    Object.keys(accGroups).forEach((key) => {
      accGroups[key].visible = key === head;
    });
  };

  const clearSkincareLayer = () => {
    paintCtx.clearRect(0, 0, PAINT_RES, PAINT_RES);
    paintTex.needsUpdate = true;
    paintMat.opacity = 0.96;
  };

  const fadeOverlaysForFinish = () => {
    paintMat.opacity = 0.26;
  };

  const update = (time: number) => {
    if (loveHeartsGroup.visible) {
      loveHeartsGroup.children.forEach((c, idx) => {
        const s = (idx >= 2 ? 0.74 : 0.95) * (1 + Math.sin(time * 5 + idx) * 0.08);
        c.scale.setScalar(s);
        c.position.y = heartPositions[idx][1] + Math.sin(time * 2.8 + idx * 1.1) * 0.05;
      });
    }
    if (sleepyGroup.visible) {
      zzzSprites.forEach((sp, idx) => {
        const phase = (time * 0.55 + idx * 0.34) % 1;
        sp.position.y = 0.58 + phase * 0.78;
        sp.position.x = 0.88 + idx * 0.16 + Math.sin(time * 2.4 + idx) * 0.04;
        (sp.material as THREE.SpriteMaterial).opacity = Math.sin(phase * Math.PI) * 0.9;
      });
    }
    if (dewSparkleGroup.visible) {
      dewSparkleGroup.children.forEach((sp, idx) => {
        const pulse = 0.65 + Math.abs(Math.sin(time * 5.2 + idx * 1.4)) * 0.65;
        sp.scale.set(pulse * 0.85, pulse * 1.25, 0.45);
        sp.position.y = dewSparkleCoords[idx][1] + Math.sin(time * 3.6 + idx) * 0.06;
        sp.rotation.z = time * (idx % 2 === 0 ? 1.5 : -1.5);
      });
    }
    if (sparkleGroup.visible) {
      sparkleGroup.children.forEach((sp, idx) => {
        const pulse =
          0.72 +
          Math.abs(Math.sin(time * (currentMood === 'tickle' ? 7.5 : 3.8) + idx * 1.3)) * 0.6;
        sp.scale.set(pulse * 0.85, pulse * 1.25, 0.45);
        sp.position.y = sparkleCoords[idx][1] + Math.sin(time * 3.2 + idx) * 0.05;
        sp.rotation.z = time * (idx % 2 === 0 ? 1.2 : -1.2);
      });
    }

    blemishes.forEach((spot) => {
      if (spot.cleared && spot.clearAnim < 1) {
        spot.clearAnim = Math.min(1, spot.clearAnim + 0.09);
        const s = Math.max(0.001, 1 - spot.clearAnim);
        spot.mesh.scale.set(s, s, s * 0.48);
        if (spot.clearAnim >= 1) spot.mesh.visible = false;
      }
    });

    if (currentGlow > 0.4) {
      cheekGlowMat.opacity = Math.min(
        0.48,
        0.18 + currentGlow * 0.22 + Math.sin(time * 2.2) * 0.03
      );
    }
  };

  const resetBlemishes = () => {
    blemishes.forEach((spot) => {
      spot.cleared = false;
      spot.clearAnim = 0;
      spot.mesh.visible = true;
      spot.mesh.scale.set(1.0, 1.0, 0.48);
    });
    clearSkincareLayer();
  };

  const dispose = () => {
    portraitCache.forEach((tex) => tex.dispose());
    portraitCache.clear();
    softAlpha.dispose();
    paintTex.dispose();
    cheekGlowTex.dispose();
    zzzTex.dispose();
    portraitGeo.dispose();
    paintGeo.dispose();
    heartGeo.dispose();
    sparkleGeo.dispose();
    dewSparkleGeo.dispose();
  };

  return {
    group,
    hitMesh: portraitMesh,
    blemishes,
    setCharacter,
    setEquipped,
    setMoodVisual,
    paintStroke,
    clearSkincareLayer,
    fadeOverlaysForFinish,
    update,
    resetBlemishes,
    dispose,
  };
}
