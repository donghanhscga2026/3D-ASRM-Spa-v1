import * as THREE from 'three';
import { CharacterData, MoodId, ToolId } from '../types/game';
import { BlemishSpot } from './spaSceneBuilder';

export interface Anime2DCharacterRig {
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

const PORTRAIT_SIZE = 3.85;
const PAINT_RES = 512;
const EXPR_RES = 512;

/**
 * Curved 3D relief matching the centered Japanese 2D Anime Princess portraits.
 */
function getAnimeReliefZ(u: number, v: number): number {
  const dxAll = (u - 0.5) / 0.52;
  const dyAll = (v - 0.5) / 0.52;
  const edgeFade = Math.max(0, 1 - Math.pow(Math.max(Math.abs(dxAll), Math.abs(dyAll)), 3.2));

  const pillowDome = Math.exp(-((u - 0.5) ** 2 / 0.25 + (v - 0.5) ** 2 / 0.25)) * 0.12;
  const faceDx = (u - 0.5) / 0.2;
  const faceDy = (v - 0.54) / 0.24;
  const faceDome = Math.exp(-(faceDx * faceDx + faceDy * faceDy)) * 0.21;
  const cheekL = Math.exp(-(((u - 0.37) / 0.08) ** 2 + ((v - 0.5) / 0.075) ** 2)) * 0.048;
  const cheekR = Math.exp(-(((u - 0.63) / 0.08) ** 2 + ((v - 0.5) / 0.075) ** 2)) * 0.048;

  return (pillowDome + faceDome + cheekL + cheekR) * edgeFade;
}

function buildCurvedGeometry(size: number, segs: number, zOffset = 0): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setZ(i, getAnimeReliefZ(uv.getX(i), uv.getY(i)) + zOffset);
  }
  geo.computeVertexNormals();
  return geo;
}

function uvToLocal(u: number, v: number, zOffset = 0): THREE.Vector3 {
  return new THREE.Vector3(
    (u - 0.5) * PORTRAIT_SIZE,
    (v - 0.5) * PORTRAIT_SIZE,
    getAnimeReliefZ(u, v) + zOffset
  );
}

function createRoundedAlphaTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 512, 512);
  const p = 10;
  const r = 64;
  ctx.save();
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(p + r, p);
  ctx.lineTo(512 - p - r, p);
  ctx.quadraticCurveTo(512 - p, p, 512 - p, p + r);
  ctx.lineTo(512 - p, 512 - p - r);
  ctx.quadraticCurveTo(512 - p, 512 - p, 512 - p - r, 512 - p);
  ctx.lineTo(p + r, 512 - p);
  ctx.quadraticCurveTo(p, 512 - p, p, 512 - p - r);
  ctx.lineTo(p, p + r);
  ctx.quadraticCurveTo(p, p, p + r, p);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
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

function drawHeart(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  fill: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.42);
  ctx.bezierCurveTo(-size * 0.85, -size * 0.1, -size * 0.72, -size * 0.88, 0, -size * 0.35);
  ctx.bezierCurveTo(size * 0.72, -size * 0.88, size * 0.85, -size * 0.1, 0, size * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Draws crisp cel-shaded Japanese 2D Anime Princess facial expressions directly
 * aligned over the portrait eyes (~UV 0.365/0.635, 0.54 -> px 187/325, 236;
 * mouth ~UV 0.50, 0.405 -> px 256, 305 on 512x512).
 */
function renderAnimeExpression(
  ctx: CanvasRenderingContext2D,
  mood: MoodId,
  skinHex: string,
  blinking: boolean,
  time: number
) {
  ctx.clearRect(0, 0, EXPR_RES, EXPR_RES);
  const eyeY = 236;
  const eyeXs = [189, 323];

  const drawAnimeLidPatch = (cx: number, cy: number, rx: number, ry: number) => {
    ctx.save();
    const g = ctx.createRadialGradient(cx, cy, rx * 0.3, cx, cy, rx * 1.15);
    g.addColorStop(0, skinHex);
    g.addColorStop(0.78, skinHex);
    g.addColorStop(1, 'rgba(255, 235, 228, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  if (mood === 'idle' && blinking) {
    eyeXs.forEach((ex) => {
      drawAnimeLidPatch(ex, eyeY, 44, 30);
      ctx.strokeStyle = '#3a222d';
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 28, eyeY + 2);
      ctx.quadraticCurveTo(ex, eyeY + 14, ex + 28, eyeY + 2);
      ctx.stroke();
    });
    return;
  }

  if (mood === 'happy') {
    eyeXs.forEach((ex) => {
      drawAnimeLidPatch(ex, eyeY, 44, 30);
      ctx.strokeStyle = '#3a222d';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 26, eyeY + 8);
      ctx.quadraticCurveTo(ex, eyeY - 14, ex + 26, eyeY + 8);
      ctx.stroke();
    });
    // Cute diagonal manga blush hatches
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
    ctx.lineWidth = 2.8;
    [152, 332].forEach((bx) => {
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(bx + i * 8, 286);
        ctx.lineTo(bx + i * 8 + 4, 272);
        ctx.stroke();
      }
    });
  } else if (mood === 'love') {
    const pulse = 1 + Math.sin(time * 5.2) * 0.1;
    eyeXs.forEach((ex) => {
      drawHeart(ctx, ex, eyeY, 19 * pulse, '#f43f5e');
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.arc(ex - 5, eyeY - 5, 3.5, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (mood === 'sleepy') {
    eyeXs.forEach((ex) => {
      drawAnimeLidPatch(ex, eyeY, 44, 30);
      ctx.strokeStyle = '#402633';
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 28, eyeY + 2);
      ctx.quadraticCurveTo(ex, eyeY + 14, ex + 28, eyeY + 2);
      ctx.stroke();
    });
  } else if (mood === 'tickle') {
    ctx.strokeStyle = '#3a222d';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    drawAnimeLidPatch(189, eyeY, 44, 30);
    ctx.beginPath();
    ctx.moveTo(166, eyeY - 11);
    ctx.lineTo(202, eyeY + 1);
    ctx.lineTo(166, eyeY + 13);
    ctx.stroke();

    drawAnimeLidPatch(323, eyeY, 44, 30);
    ctx.beginPath();
    ctx.moveTo(346, eyeY - 11);
    ctx.lineTo(310, eyeY + 1);
    ctx.lineTo(346, eyeY + 13);
    ctx.stroke();

    ctx.fillStyle = '#f472b6';
    ctx.beginPath();
    ctx.ellipse(256, 304, 15, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === 'surprised') {
    eyeXs.forEach((ex) => {
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.beginPath();
      ctx.arc(ex - 8, eyeY - 9, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + 8, eyeY + 7, 3.6, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = '#e8688c';
    ctx.beginPath();
    ctx.ellipse(256, 306, 12, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fecdd3';
    ctx.beginPath();
    ctx.ellipse(256, 309, 6.5, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === 'sad') {
    eyeXs.forEach((ex) => {
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.94)';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ex, eyeY + 4, 21, Math.PI * 0.14, Math.PI * 0.86);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.arc(ex - 9, eyeY + 12, 3.8, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.strokeStyle = '#c45b79';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(238, 310);
    ctx.quadraticCurveTo(256, 297, 274, 310);
    ctx.stroke();
  }
}

export function buildAnime2DCharacter(
  woodMat: THREE.MeshStandardMaterial
): Anime2DCharacterRig {
  const group = new THREE.Group();
  const textureLoader = new THREE.TextureLoader();
  const portraitCache = new Map<string, THREE.Texture>();
  let activeToken = 0;

  // Frame
  const backingFrame = new THREE.Mesh(
    new THREE.BoxGeometry(PORTRAIT_SIZE + 0.18, PORTRAIT_SIZE + 0.18, 0.14),
    woodMat
  );
  backingFrame.position.set(0, 0, -0.09);
  group.add(backingFrame);

  const bezel = new THREE.Mesh(
    new THREE.BoxGeometry(PORTRAIT_SIZE + 0.05, PORTRAIT_SIZE + 0.05, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xfff8fc, roughness: 0.85, envMapIntensity: 0.1 })
  );
  bezel.position.set(0, 0, -0.045);
  group.add(bezel);

  const roundedAlpha = createRoundedAlphaTexture();

  // Main Curved 2D Anime Princess Portrait
  const portraitGeo = buildCurvedGeometry(PORTRAIT_SIZE, 48, 0);
  const portraitMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    alphaMap: roundedAlpha,
    transparent: true,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.08,
  });
  const portraitMesh = new THREE.Mesh(portraitGeo, portraitMat);
  group.add(portraitMesh);

  // Dynamic Animated Expression Layer
  const exprCanvas = document.createElement('canvas');
  exprCanvas.width = EXPR_RES;
  exprCanvas.height = EXPR_RES;
  const exprCtx = exprCanvas.getContext('2d')!;
  const exprTex = new THREE.CanvasTexture(exprCanvas);
  exprTex.colorSpace = THREE.SRGBColorSpace;
  const exprGeo = buildCurvedGeometry(PORTRAIT_SIZE, 40, 0.009);
  const exprMat = new THREE.MeshBasicMaterial({
    map: exprTex,
    alphaMap: roundedAlpha,
    transparent: true,
    opacity: 1,
    depthWrite: false,
  });
  group.add(new THREE.Mesh(exprGeo, exprMat));

  // Interactive Skincare Painting Layer (foam/mask/mist/blush/gloss)
  const paintCanvas = document.createElement('canvas');
  paintCanvas.width = PAINT_RES;
  paintCanvas.height = PAINT_RES;
  const paintCtx = paintCanvas.getContext('2d')!;
  const paintTex = new THREE.CanvasTexture(paintCanvas);
  paintTex.colorSpace = THREE.SRGBColorSpace;
  const paintGeo = buildCurvedGeometry(PORTRAIT_SIZE, 48, 0.017);
  const paintMat = new THREE.MeshStandardMaterial({
    map: paintTex,
    alphaMap: roundedAlpha,
    transparent: true,
    opacity: 0.96,
    roughness: 0.45,
    metalness: 0.0,
    envMapIntensity: 0.16,
    depthWrite: false,
  });
  group.add(new THREE.Mesh(paintGeo, paintMat));

  // Rosy Cheek Glow
  const cheekGlowTex = createSoftGlowTexture(251, 113, 133);
  const cheekGlowMat = new THREE.MeshBasicMaterial({
    map: cheekGlowTex,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
  });
  const cheekL = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.44), cheekGlowMat);
  cheekL.position.copy(uvToLocal(0.365, 0.485, 0.025));
  const cheekR = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.44), cheekGlowMat);
  cheekR.position.copy(uvToLocal(0.635, 0.485, 0.025));
  group.add(cheekL, cheekR);

  // Mood Tint Veil
  const moodVeilMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    alphaMap: roundedAlpha,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  group.add(new THREE.Mesh(buildCurvedGeometry(PORTRAIT_SIZE, 24, 0.028), moodVeilMat));

  // 3D Mood Effects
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
    emissiveIntensity: 0.55,
    roughness: 0.18,
    clearcoat: 0.9,
  });
  const heartPositions: [number, number, number][] = [
    [-1.12, 0.72, 0.25],
    [1.12, 0.72, 0.25],
    [-0.9, 1.08, 0.22],
    [0.9, 1.08, 0.22],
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
      new THREE.SpriteMaterial({ map: zzzTex, transparent: true, opacity: 0.88, depthWrite: false })
    );
    sp.position.set(0.95 + i * 0.18, 0.65 + i * 0.24, 0.32);
    const sc = 0.24 + i * 0.08;
    sp.scale.set(sc, sc, 1);
    sleepyGroup.add(sp);
    zzzSprites.push(sp);
  }
  sleepyGroup.visible = false;
  group.add(sleepyGroup);

  const surprisedRingMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const surprisedRing = new THREE.Mesh(new THREE.RingGeometry(0.98, 1.06, 48), surprisedRingMat);
  surprisedRing.position.set(0, 0.2, 0.35);
  surprisedRing.visible = false;
  group.add(surprisedRing);

  const tearMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.92,
  });
  const tearDrop = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 12), tearMat);
  tearDrop.scale.set(0.76, 1.4, 0.76);
  const tearStart = uvToLocal(0.37, 0.515, 0.05);
  tearDrop.position.copy(tearStart);
  tearDrop.visible = false;
  group.add(tearDrop);

  const sparkleGroup = new THREE.Group();
  const sparkleMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.94,
  });
  const sparkleGeo = new THREE.OctahedronGeometry(0.072, 0);
  const sparkleCoords: [number, number, number][] = [
    [-1.12, 0.55, 0.28],
    [1.12, 0.52, 0.28],
    [-0.92, 1.02, 0.25],
    [0.94, 0.98, 0.25],
    [-1.2, 0.14, 0.26],
    [1.2, 0.18, 0.26],
  ];
  sparkleCoords.forEach(([x, y, z], idx) => {
    const sp = new THREE.Mesh(sparkleGeo, sparkleMat);
    sp.position.set(x, y, z);
    sp.scale.set(idx % 2 === 0 ? 1.0 : 0.72, idx % 2 === 0 ? 1.35 : 0.95, 0.45);
    sparkleGroup.add(sp);
  });
  sparkleGroup.visible = false;
  group.add(sparkleGroup);

  // Equipped 3D Head Accessories
  const accGroups: Record<string, THREE.Group> = {};

  const accFlower = new THREE.Group();
  const petalMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.42 });
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), petalMat);
    petal.scale.set(1, 0.9, 0.52);
    petal.position.set(Math.cos(ang) * 0.125, Math.sin(ang) * 0.125, 0);
    accFlower.add(petal);
  }
  const fCenter = new THREE.Mesh(
    new THREE.SphereGeometry(0.072, 14, 12),
    new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.35 })
  );
  fCenter.position.z = 0.04;
  accFlower.add(fCenter);
  accFlower.position.copy(uvToLocal(0.68, 0.72, 0.09));
  accFlower.rotation.set(-0.18, 0.25, -0.2);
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
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.088, 14, 38, Math.PI * 0.96), bandMat);
  band.rotation.z = 0.06;
  band.position.set(0, 0.86, 0.28);
  accBunny.add(band);
  [-1, 1].forEach((side) => {
    const earOuter = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.38, 10, 16), bandMat);
    earOuter.scale.set(1, 1, 0.48);
    earOuter.position.set(side * 0.38, 1.72, 0.26);
    earOuter.rotation.z = -side * 0.28;
    const earIn = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.06, 0.28, 8, 12),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.8 })
    );
    earIn.scale.set(1, 1, 0.4);
    earIn.position.set(side * 0.385, 1.71, 0.31);
    earIn.rotation.z = -side * 0.28;
    accBunny.add(earOuter, earIn);
  });
  accBunny.visible = false;
  group.add(accBunny);
  accGroups['acc_bunny'] = accBunny;

  const accPhones = new THREE.Group();
  const hpBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.068, 14, 40, Math.PI),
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
    cup.position.copy(uvToLocal(side < 0 ? 0.255 : 0.745, 0.54, 0.12));
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.17, 0.025, 10, 24),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf472b6, emissiveIntensity: 1.35 })
    );
    ring.rotation.y = Math.PI / 2;
    ring.position.copy(cup.position).add(new THREE.Vector3(side * 0.088, 0, 0));
    accPhones.add(cup, ring);
  });
  accPhones.visible = false;
  group.add(accPhones);
  accGroups['acc_phones'] = accPhones;

  const accCrown = new THREE.Group();
  const crownGold = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.92, roughness: 0.18 });
  const cBase = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.29, 0.15, 24, 1, true), crownGold);
  cBase.material.side = THREE.DoubleSide;
  accCrown.add(cBase);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.22, 12), crownGold);
    spike.position.set(Math.cos(a) * 0.3, 0.16, Math.sin(a) * 0.3);
    const gem = new THREE.Mesh(
      new THREE.SphereGeometry(0.042, 10, 10),
      new THREE.MeshPhysicalMaterial({ color: i % 2 === 0 ? 0xf472b6 : 0x38bdf8, roughness: 0.08, clearcoat: 1.0 })
    );
    gem.position.set(Math.cos(a) * 0.3, 0.27, Math.sin(a) * 0.3);
    accCrown.add(spike, gem);
  }
  accCrown.position.copy(uvToLocal(0.5, 0.9, 0.18));
  accCrown.rotation.x = -0.14;
  accCrown.visible = false;
  group.add(accCrown);
  accGroups['acc_crown'] = accCrown;

  // 8 Clickable 3D Blemishes mapped to anime cheeks/forehead/chin
  const blemishUVs: [number, number][] = [
    [0.42, 0.69],
    [0.57, 0.7],
    [0.355, 0.49],
    [0.405, 0.435],
    [0.645, 0.49],
    [0.595, 0.435],
    [0.482, 0.47],
    [0.51, 0.36],
  ];
  const blemishes: BlemishSpot[] = blemishUVs.map(([u, v], id) => {
    const mat = new THREE.MeshStandardMaterial({
      color: id % 2 === 0 ? 0xd9807c : 0xb57c6c,
      roughness: 0.56,
      metalness: 0.03,
      transparent: true,
      opacity: 0.9,
    });
    const baseScale = id === 6 ? 0.028 : 0.034 + (id % 3) * 0.005;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(baseScale, 12, 10), mat);
    mesh.scale.set(1.0, 1.0, 0.46);
    mesh.position.copy(uvToLocal(u, v, 0.024));
    mesh.userData.blemishId = id;
    group.add(mesh);
    return { id, mesh, baseScale, cleared: false, clearAnim: 0 };
  });

  const paintStroke = (uv: THREE.Vector2 | undefined, tool: ToolId) => {
    if (!uv) return;
    const px = uv.x * PAINT_RES;
    const py = (1 - uv.y) * PAINT_RES;
    const distFace = Math.hypot((uv.x - 0.5) / 0.27, (uv.y - 0.54) / 0.28);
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
  let currentSkinHex = '#fde7df';
  let lastExprRedraw = -1;

  const setMoodVisual = (mood: MoodId, glowFactor: number) => {
    currentMood = mood;
    currentGlow = glowFactor;
    renderAnimeExpression(exprCtx, mood, currentSkinHex, false, performance.now() / 1000);
    exprTex.needsUpdate = true;

    loveHeartsGroup.visible = mood === 'love';
    sleepyGroup.visible = mood === 'sleepy';
    surprisedRing.visible = mood === 'surprised';
    tearDrop.visible = mood === 'sad';
    sparkleGroup.visible = mood === 'happy' || mood === 'tickle';

    if (mood === 'sleepy') {
      moodVeilMat.color.setHex(0xc4b5fd);
      moodVeilMat.opacity = 0.12;
    } else if (mood === 'sad') {
      moodVeilMat.color.setHex(0x93c5fd);
      moodVeilMat.opacity = 0.15;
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
    cheekGlowMat.opacity = Math.min(0.46, baseBlush + glowFactor * 0.22);
  };

  const setCharacter = (char: CharacterData) => {
    currentSkinHex = char.skin0 || '#fde8e2';
    const token = ++activeToken;
    portraitMat.color.set(char.animePortraitTint || '#ffffff');

    const cached = portraitCache.get(char.animePortraitUrl);
    if (cached) {
      portraitMat.map = cached;
      portraitMat.needsUpdate = true;
      renderAnimeExpression(exprCtx, currentMood, currentSkinHex, false, performance.now() / 1000);
      exprTex.needsUpdate = true;
      return;
    }

    textureLoader.load(char.animePortraitUrl, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      portraitCache.set(char.animePortraitUrl, tex);
      if (token === activeToken) {
        portraitMat.map = tex;
        portraitMat.needsUpdate = true;
        renderAnimeExpression(exprCtx, currentMood, currentSkinHex, false, performance.now() / 1000);
        exprTex.needsUpdate = true;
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
    if (currentMood === 'idle') {
      const cycle = time % 4.0;
      const blinking = cycle > 3.74 && cycle < 3.9;
      if (blinking !== (lastExprRedraw === 1)) {
        lastExprRedraw = blinking ? 1 : 0;
        renderAnimeExpression(exprCtx, currentMood, currentSkinHex, blinking, time);
        exprTex.needsUpdate = true;
      }
    } else if (currentMood === 'love' && Math.abs(time - lastExprRedraw) > 0.08) {
      lastExprRedraw = time;
      renderAnimeExpression(exprCtx, currentMood, currentSkinHex, false, time);
      exprTex.needsUpdate = true;
    }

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
        sp.position.x = 0.92 + idx * 0.16 + Math.sin(time * 2.4 + idx) * 0.04;
        (sp.material as THREE.SpriteMaterial).opacity = Math.sin(phase * Math.PI) * 0.9;
      });
    }
    if (surprisedRing.visible) {
      const p = (time * 1.2) % 1;
      const sc = 0.74 + p * 0.52;
      surprisedRing.scale.set(sc, sc, 1);
      surprisedRingMat.opacity = (1 - p) * 0.52;
    }
    if (tearDrop.visible) {
      const drop = (time * 0.36) % 1;
      tearDrop.position.y = tearStart.y - drop * 0.28;
      tearMat.opacity = 0.92 * (1 - drop * 0.48);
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
        spot.mesh.scale.set(s, s, s * 0.46);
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
      spot.mesh.scale.set(1.0, 1.0, 0.46);
    });
    clearSkincareLayer();
  };

  const dispose = () => {
    portraitCache.forEach((tex) => tex.dispose());
    portraitCache.clear();
    roundedAlpha.dispose();
    exprTex.dispose();
    paintTex.dispose();
    cheekGlowTex.dispose();
    zzzTex.dispose();
    portraitGeo.dispose();
    exprGeo.dispose();
    paintGeo.dispose();
    heartGeo.dispose();
    sparkleGeo.dispose();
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
