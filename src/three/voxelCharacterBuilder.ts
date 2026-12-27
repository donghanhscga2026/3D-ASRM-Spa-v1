import * as THREE from 'three';
import { CharacterData, MoodId, ToolId } from '../types/game';
import { BlemishSpot } from './spaSceneBuilder';

export interface VoxelCharacterRig {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  blemishes: BlemishSpot[];
  setCharacter: (char: CharacterData) => void;
  setEquipped: (head: string | null) => void;
  setMoodVisual: (mood: MoodId, glowFactor: number) => void;
  paintStroke: (tool: ToolId) => void;
  clearSkincareLayer: () => void;
  fadeOverlaysForFinish: () => void;
  update: (time: number) => void;
  resetBlemishes: () => void;
  dispose: () => void;
}

const VOX = 0.145; // Crisp chibi voxel unit size

function box(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w * VOX, h * VOX, d * VOX), mat);
  m.position.set(x * VOX, y * VOX, z * VOX);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function buildVoxelCharacter(): VoxelCharacterRig {
  const group = new THREE.Group();
  group.position.set(0, -0.05, 0.25);

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xf8d9c8,
    roughness: 0.62,
    metalness: 0.02,
    envMapIntensity: 0.25,
  });
  const skinShadeMat = new THREE.MeshStandardMaterial({
    color: 0xebc0aa,
    roughness: 0.66,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x3a281c,
    roughness: 0.56,
    metalness: 0.04,
  });
  const hairHiMat = new THREE.MeshStandardMaterial({
    color: 0x6b4a33,
    roughness: 0.45,
    metalness: 0.08,
  });
  const towelMat = new THREE.MeshStandardMaterial({
    color: 0xfce7f3,
    roughness: 0.82,
    metalness: 0.0,
  });
  const towelTrimMat = new THREE.MeshStandardMaterial({
    color: 0xf472b6,
    roughness: 0.72,
    metalness: 0.02,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x261712, roughness: 0.22 });
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lipMat = new THREE.MeshStandardMaterial({ color: 0xe56f8a, roughness: 0.35 });
  const blushMat = new THREE.MeshBasicMaterial({
    color: 0xfb7185,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const heartMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xf472b6,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  });
  const tearMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.25,
    roughness: 0.12,
    transparent: true,
    opacity: 0.9,
  });

  // Soft pillow behind voxel bust so it sits snugly in the spa room
  const voxPillow = box(20, 13, 3.2, new THREE.MeshStandardMaterial({ color: 0xfffafd, roughness: 0.9 }), 0, 0.2, -7.2);
  group.add(voxPillow);

  // Shoulders & Cozy Towel Robe
  const torso = new THREE.Group();
  torso.add(box(4, 3, 4, skinShadeMat, 0, -6.2, -0.4)); // neck
  torso.add(box(13.5, 4.5, 6.2, towelMat, 0, -9.2, -0.4)); // shoulders
  torso.add(box(12.6, 1.3, 6.5, towelTrimMat, 0, -7.3, -0.2)); // towel collar trim
  torso.add(box(2.8, 3.6, 6.7, whiteMat, 0, -9.2, -0.1)); // front V robe detail
  group.add(torso);

  // Main Chibi Voxel Head (stepped corners for cozy rounded MagicaVoxel charm!)
  const head = new THREE.Group();
  head.position.y = 0.2 * VOX;
  group.add(head);

  head.add(box(11.6, 10.6, 9.2, skinMat, 0, 0, 0));
  head.add(box(10.2, 11.4, 8.6, skinMat, 0, 0, 0));
  head.add(box(12.2, 9.4, 8.4, skinMat, 0, 0.1, -0.2));

  // Cute stepped pixel ears
  [-1, 1].forEach((s) => {
    head.add(box(1.5, 2.8, 1.8, skinMat, s * 6.4, -0.3, -0.2));
    head.add(box(0.8, 1.5, 0.5, skinShadeMat, s * 6.6, -0.3, 0.6));
  });

  // Tiny voxel nose cube
  head.add(box(1.1, 1.0, 1.0, skinShadeMat, 0, -0.8, 4.85));

  // Cheek Blush Pixels
  const cheekL = box(2.2, 1.2, 0.25, blushMat, -3.4, -1.35, 4.65);
  const cheekR = box(2.2, 1.2, 0.25, blushMat, 3.4, -1.35, 4.65);
  head.add(cheekL, cheekR);

  // Invisible wider front hit box for effortless tool raycasting
  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(13.5 * VOX, 12.5 * VOX, 10.2 * VOX),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.set(0, 0.2 * VOX, 0.35 * VOX);
  group.add(hitMesh);

  // Dynamic Skincare Overlay Layers (pixel foam bubbles & mint clay mask)
  const foamMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const foamLayer = new THREE.Group();
  const foamCoords: [number, number, number][] = [
    [-3.2, 2.2, 1.8],
    [2.8, 2.4, 2.0],
    [-2.4, -1.2, 2.2],
    [2.6, -1.4, 1.9],
    [0.1, 1.6, 1.6],
    [-0.5, -2.5, 1.8],
  ];
  foamCoords.forEach(([x, y, sz]) => {
    foamLayer.add(box(sz, sz, 0.55, foamMat, x, y, 4.78));
  });
  head.add(foamLayer);

  const maskMat = new THREE.MeshStandardMaterial({
    color: 0x6ee7b7,
    roughness: 0.42,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const maskLayer = box(10.8, 8.8, 0.32, maskMat, 0, -0.35, 4.66);
  head.add(maskLayer);

  // ================= HAIR CONTAINER (5 VOXEL STYLES) =================
  const hairContainer = new THREE.Group();
  head.add(hairContainer);

  const rebuildHair = (style: CharacterData['hairStyle']) => {
    while (hairContainer.children.length > 0) {
      hairContainer.remove(hairContainer.children[0]);
    }
    // Crown & top cap
    hairContainer.add(box(13.2, 3.2, 10.6, hairMat, 0, 5.2, -0.3));
    hairContainer.add(box(11.4, 1.4, 9.2, hairMat, 0, 6.7, -0.4));
    // Highlight pixel strips
    hairContainer.add(box(3.8, 0.9, 1.4, hairHiMat, -2.2, 6.6, 2.4));
    hairContainer.add(box(3.0, 0.9, 1.4, hairHiMat, 2.5, 6.5, 2.0));
    // Back mass
    const backH = style === 'bob' ? 11.2 : style === 'wave' ? 15.2 : 14.0;
    hairContainer.add(box(13.4, backH, 3.6, hairMat, 0, 5.2 - backH * 0.5 + 1.5, -4.4));

    // Side framing voxel locks
    const sideLen = style === 'bob' ? 8.6 : 11.2;
    [-1, 1].forEach((s) => {
      hairContainer.add(box(2.1, sideLen, 4.8, hairMat, s * 6.0, 4.4 - sideLen * 0.5 + 1.2, 1.3));
      hairContainer.add(box(1.5, sideLen - 2.0, 2.6, hairHiMat, s * 6.4, 3.8 - sideLen * 0.4, 2.4));
    });

    // Bangs variants
    if (style === 'side') {
      hairContainer.add(box(7.8, 2.3, 1.5, hairMat, -2.1, 3.6, 4.65));
      hairContainer.add(box(4.4, 1.5, 1.5, hairMat, 3.4, 3.9, 4.65));
    } else if (style === 'wave') {
      for (let i = -2; i <= 2; i++) {
        hairContainer.add(box(2.4, i % 2 === 0 ? 2.4 : 1.7, 1.5, hairMat, i * 2.25, 3.7, 4.68));
      }
      // Extra fluffy side wave blocks
      [-1, 1].forEach((s) => {
        hairContainer.add(box(2.2, 3.4, 3.4, hairMat, s * 7.2, -1.8, 0.2));
      });
    } else {
      // soft / bob / twin neat wispy bangs
      hairContainer.add(box(3.4, 2.2, 1.4, hairMat, -3.7, 3.6, 4.66));
      hairContainer.add(box(3.2, 1.6, 1.4, hairMat, 0.0, 3.8, 4.66));
      hairContainer.add(box(3.4, 2.2, 1.4, hairMat, 3.7, 3.6, 4.66));
    }

    if (style === 'twin') {
      [-1, 1].forEach((s) => {
        hairContainer.add(box(1.4, 1.6, 1.6, towelTrimMat, s * 7.0, 3.2, -1.4));
        hairContainer.add(box(3.2, 4.8, 3.2, hairMat, s * 8.4, 0.8, -1.6));
        hairContainer.add(box(2.6, 2.4, 2.6, hairMat, s * 8.8, -2.2, -1.6));
      });
    }
  };

  // ================= 7 EXPRESSIVE PIXEL MOOD FACES =================
  // Brows
  const browL = box(2.4, 0.6, 0.4, hairMat, -2.7, 2.0, 4.72);
  const browR = box(2.4, 0.6, 0.4, hairMat, 2.7, 2.0, 4.72);
  head.add(browL, browR);

  // Calm / Sleepy closed lash lines (- -)
  const closedEyes = new THREE.Group();
  [-1, 1].forEach((s) => {
    closedEyes.add(box(2.5, 0.55, 0.4, eyeMat, s * 2.6, 0.45, 4.72));
  });
  head.add(closedEyes);

  // Happy ^ ^ pixel eyes
  const happyEyes = new THREE.Group();
  [-1, 1].forEach((s) => {
    happyEyes.add(box(1.0, 0.55, 0.4, eyeMat, s * 2.6 - 0.8, 0.35, 4.72));
    happyEyes.add(box(1.2, 0.55, 0.4, eyeMat, s * 2.6, 0.8, 4.72));
    happyEyes.add(box(1.0, 0.55, 0.4, eyeMat, s * 2.6 + 0.8, 0.35, 4.72));
  });
  happyEyes.visible = false;
  head.add(happyEyes);

  // Open shiny pixel eyes (surprised / sad)
  const openEyes = new THREE.Group();
  [-1, 1].forEach((s) => {
    openEyes.add(box(2.1, 2.3, 0.4, eyeMat, s * 2.6, 0.45, 4.72));
    openEyes.add(box(0.75, 0.75, 0.45, whiteMat, s * 2.6 - 0.48, 0.98, 4.76));
    openEyes.add(box(0.42, 0.42, 0.45, whiteMat, s * 2.6 + 0.42, -0.1, 4.76));
  });
  openEyes.visible = false;
  head.add(openEyes);

  // Tickle > < pixel eyes
  const tickleEyes = new THREE.Group();
  [-1, 1].forEach((s) => {
    const g = new THREE.Group();
    const top = box(1.8, 0.5, 0.4, eyeMat, 0, 0.38, 0);
    top.rotation.z = s * 0.42;
    const bot = box(1.8, 0.5, 0.4, eyeMat, 0, -0.32, 0);
    bot.rotation.z = -s * 0.42;
    g.add(top, bot);
    g.position.set(s * 2.6 * VOX, 0.45 * VOX, 4.72 * VOX);
    tickleEyes.add(g);
  });
  tickleEyes.visible = false;
  head.add(tickleEyes);

  // Love pixel heart eyes + floating voxel hearts
  const loveEyes = new THREE.Group();
  const buildPixelHeart = (scale: number) => {
    const hg = new THREE.Group();
    const pts: [number, number][] = [
      [-1, 1], [1, 1],
      [-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0],
      [-1, -1], [0, -1], [1, -1],
      [0, -2],
    ];
    pts.forEach(([px, py]) => {
      hg.add(box(0.95, 0.95, 0.55, heartMat, px * 0.95, py * 0.95, 0));
    });
    hg.scale.setScalar(scale);
    return hg;
  };
  [-1, 1].forEach((s) => {
    const he = buildPixelHeart(0.46);
    he.position.set(s * 2.6 * VOX, 0.55 * VOX, 4.8 * VOX);
    loveEyes.add(he);
  });
  const floatHeartL = buildPixelHeart(0.32);
  floatHeartL.position.set(-7.2 * VOX, 4.2 * VOX, 3.6 * VOX);
  const floatHeartR = buildPixelHeart(0.32);
  floatHeartR.position.set(7.2 * VOX, 4.6 * VOX, 3.6 * VOX);
  loveEyes.add(floatHeartL, floatHeartR);
  loveEyes.visible = false;
  head.add(loveEyes);

  // Mouths
  const mouthSmile = new THREE.Group();
  mouthSmile.add(box(2.0, 0.58, 0.42, lipMat, 0, -2.55, 4.72));
  mouthSmile.add(box(0.58, 0.58, 0.42, lipMat, -1.25, -2.18, 4.72));
  mouthSmile.add(box(0.58, 0.58, 0.42, lipMat, 1.25, -2.18, 4.72));
  head.add(mouthSmile);

  const mouthO = box(1.3, 1.35, 0.42, lipMat, 0, -2.4, 4.72);
  mouthO.visible = false;
  head.add(mouthO);

  // Sad voxel teardrop
  const tearDrop = box(0.75, 1.05, 0.55, tearMat, -2.9, -0.45, 4.82);
  tearDrop.visible = false;
  head.add(tearDrop);

  // Sleepy floating pixel Zzz
  const zzzGroup = new THREE.Group();
  const zMat = new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.9 });
  const zBlocks: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const zg = new THREE.Group();
    zg.add(box(1.5, 0.4, 0.35, zMat, 0, 0.65, 0));
    zg.add(box(0.45, 0.45, 0.35, zMat, 0.3, 0.15, 0));
    zg.add(box(0.45, 0.45, 0.35, zMat, -0.3, -0.25, 0));
    zg.add(box(1.5, 0.4, 0.35, zMat, 0, -0.65, 0));
    zg.scale.setScalar(0.55 + i * 0.15);
    zg.position.set((6.2 + i * 1.4) * VOX, (4.2 + i * 1.6) * VOX, 3.8 * VOX);
    zzzGroup.add(zg);
    zBlocks.push(zg);
  }
  zzzGroup.visible = false;
  head.add(zzzGroup);

  // ================= 4 VOXEL 3D HEAD ACCESSORIES =================
  const accGroups: Record<string, THREE.Group> = {};

  // Voxel Sakura Hairclip
  const accFlower = new THREE.Group();
  const petalMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.45 });
  const pCenter = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.35 });
  accFlower.add(box(1.1, 1.1, 0.8, pCenter, 0, 0, 0));
  accFlower.add(box(1.1, 1.1, 0.7, petalMat, 0, 1.0, 0));
  accFlower.add(box(1.1, 1.1, 0.7, petalMat, 0, -1.0, 0));
  accFlower.add(box(1.1, 1.1, 0.7, petalMat, -1.0, 0, 0));
  accFlower.add(box(1.1, 1.1, 0.7, petalMat, 1.0, 0, 0));
  accFlower.position.set(4.8 * VOX, 4.7 * VOX, 4.65 * VOX);
  accFlower.visible = false;
  head.add(accFlower);
  accGroups['acc_flower'] = accFlower;

  // Voxel Bunny Ear Headband
  const accBunny = new THREE.Group();
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.72 });
  const earInMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.7 });
  accBunny.add(box(13.8, 1.4, 2.2, bandMat, 0, 6.4, 0.8));
  [-1, 1].forEach((s) => {
    accBunny.add(box(2.2, 4.8, 1.3, bandMat, s * 3.4, 9.2, 0.8));
    accBunny.add(box(1.1, 3.3, 0.4, earInMat, s * 3.4, 9.0, 1.45));
  });
  accBunny.visible = false;
  head.add(accBunny);
  accGroups['acc_bunny'] = accBunny;

  // Voxel Studio Headphones
  const accPhones = new THREE.Group();
  const hpBand = new THREE.MeshStandardMaterial({ color: 0xc084fc, roughness: 0.32, metalness: 0.3 });
  const hpGlow = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf472b6,
    emissiveIntensity: 1.3,
  });
  accPhones.add(box(14.6, 1.2, 2.0, hpBand, 0, 7.2, 0));
  [-1, 1].forEach((s) => {
    accPhones.add(box(1.2, 7.2, 1.8, hpBand, s * 7.2, 3.6, 0));
    accPhones.add(box(2.0, 4.0, 3.6, towelTrimMat, s * 7.4, -0.2, 0));
    accPhones.add(box(0.5, 2.2, 2.0, hpGlow, s * 8.45, -0.2, 0));
  });
  accPhones.visible = false;
  head.add(accPhones);
  accGroups['acc_phones'] = accPhones;

  // Voxel Gold Crown
  const accCrown = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.88, roughness: 0.2 });
  const gemMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, emissive: 0x0ea5e9, emissiveIntensity: 0.35 });
  accCrown.add(box(6.6, 1.5, 5.2, goldMat, 0, 7.8, 0.5));
  [-2.6, 0, 2.6].forEach((px, idx) => {
    accCrown.add(box(1.3, idx === 1 ? 2.1 : 1.5, 1.3, goldMat, px, idx === 1 ? 9.4 : 9.1, 2.6));
    accCrown.add(box(0.75, 0.75, 0.4, idx === 1 ? heartMat : gemMat, px, 7.9, 3.15));
  });
  accCrown.visible = false;
  head.add(accCrown);
  accGroups['acc_crown'] = accCrown;

  // ================= 8 INTERACTIVE PIXEL BLEMISHES =================
  const spotCoords: [number, number][] = [
    [-2.8, 2.7],
    [2.2, 2.8],
    [-4.1, -0.5],
    [-2.9, -2.1],
    [4.1, -0.6],
    [2.8, -2.2],
    [0.0, -0.25],
    [0.4, -3.6],
  ];
  const blemishes: BlemishSpot[] = spotCoords.map(([x, y], id) => {
    const mat = new THREE.MeshStandardMaterial({
      color: id % 2 === 0 ? 0xd9807c : 0xb57c6c,
      roughness: 0.58,
    });
    const baseScale = id === 6 ? 0.52 : 0.62;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(baseScale * VOX, baseScale * VOX, 0.45 * VOX),
      mat
    );
    mesh.position.set(x * VOX, y * VOX, 4.78 * VOX);
    mesh.userData.blemishId = id;
    head.add(mesh);
    return { id, mesh, baseScale, cleared: false, clearAnim: 0 };
  });

  // State trackers
  let currentMood: MoodId = 'idle';
  let currentGlow = 0;
  let foamOpacity = 0;
  let maskOpacity = 0;

  const setMoodVisual = (mood: MoodId, glowFactor: number) => {
    currentMood = mood;
    currentGlow = glowFactor;

    closedEyes.visible = mood === 'idle' || mood === 'sleepy';
    happyEyes.visible = mood === 'happy';
    openEyes.visible = mood === 'surprised' || mood === 'sad';
    tickleEyes.visible = mood === 'tickle';
    loveEyes.visible = mood === 'love';
    tearDrop.visible = mood === 'sad';
    zzzGroup.visible = mood === 'sleepy';

    mouthO.visible = mood === 'surprised' || mood === 'sleepy';
    mouthSmile.visible = !mouthO.visible;
    if (mood === 'sad') {
      mouthSmile.rotation.z = Math.PI;
      mouthSmile.position.y = -4.9 * VOX;
      browL.rotation.z = -0.25;
      browR.rotation.z = 0.25;
    } else {
      mouthSmile.rotation.z = 0;
      mouthSmile.position.y = 0;
      browL.rotation.z = mood === 'happy' ? 0.12 : 0;
      browR.rotation.z = mood === 'happy' ? -0.12 : 0;
    }

    const baseBlush = mood === 'love' || mood === 'happy' ? 0.65 : mood === 'sad' ? 0.15 : 0.36;
    blushMat.opacity = Math.min(0.82, baseBlush + glowFactor * 0.24);
  };

  const setCharacter = (char: CharacterData) => {
    skinMat.color.set(char.skin1);
    skinShadeMat.color.set(char.skin2);
    hairMat.color.set(char.hair);
    hairHiMat.color.set(char.hairHighlight);
    towelMat.color.set(char.towel);
    towelTrimMat.color.set(char.towelBorder);
    lipMat.color.set(char.lipColor);
    eyeMat.color.set(char.eyeColor);
    rebuildHair(char.hairStyle);
  };

  const setEquipped = (headId: string | null) => {
    Object.keys(accGroups).forEach((k) => {
      accGroups[k].visible = k === headId;
    });
  };

  const paintStroke = (tool: ToolId) => {
    if (tool === 'foam') {
      foamOpacity = Math.min(0.82, foamOpacity + 0.08);
      foamMat.opacity = foamOpacity;
    } else if (tool === 'mist') {
      foamOpacity = Math.max(0, foamOpacity - 0.16);
      foamMat.opacity = foamOpacity;
    } else if (tool === 'mask') {
      maskOpacity = Math.min(0.54, maskOpacity + 0.065);
      maskMat.opacity = maskOpacity;
    } else if (tool === 'roller') {
      maskOpacity = Math.max(0, maskOpacity - 0.1);
      maskMat.opacity = maskOpacity;
    }
  };

  const clearSkincareLayer = () => {
    foamOpacity = 0;
    maskOpacity = 0;
    foamMat.opacity = 0;
    maskMat.opacity = 0;
  };

  const fadeOverlaysForFinish = () => {
    foamOpacity = 0;
    maskOpacity = 0;
    foamMat.opacity = 0;
    maskMat.opacity = 0;
  };

  const resetBlemishes = () => {
    blemishes.forEach((spot) => {
      spot.cleared = false;
      spot.clearAnim = 0;
      spot.mesh.visible = true;
      spot.mesh.scale.set(1, 1, 1);
    });
    clearSkincareLayer();
  };

  const update = (time: number) => {
    // Gentle voxel breathing
    head.position.y = (0.2 + Math.sin(time * 2.1) * 0.14) * VOX;

    if (currentMood === 'love') {
      const pulse = 0.32 + Math.sin(time * 5.2) * 0.04;
      floatHeartL.scale.setScalar(pulse);
      floatHeartR.scale.setScalar(pulse);
      floatHeartL.position.y = (4.2 + Math.sin(time * 3) * 0.3) * VOX;
      floatHeartR.position.y = (4.6 + Math.cos(time * 3) * 0.3) * VOX;
    }
    if (currentMood === 'sleepy') {
      zBlocks.forEach((zb, idx) => {
        const phase = (time * 0.6 + idx * 0.33) % 1;
        zb.position.y = (3.6 + phase * 4.5) * VOX;
        zb.position.x = (6.0 + idx * 1.1 + Math.sin(time * 2.5 + idx) * 0.25) * VOX;
      });
    }
    if (currentMood === 'sad') {
      const drop = (time * 0.42) % 1;
      tearDrop.position.y = (-0.3 - drop * 2.4) * VOX;
      tearMat.opacity = 0.92 * (1 - drop * 0.45);
    }

    blemishes.forEach((spot) => {
      if (spot.cleared && spot.clearAnim < 1) {
        spot.clearAnim = Math.min(1, spot.clearAnim + 0.1);
        const s = Math.max(0.001, 1 - spot.clearAnim);
        spot.mesh.scale.set(s, s, s);
        if (spot.clearAnim >= 1) {
          spot.mesh.visible = false;
        }
      }
    });

    if (currentGlow > 0.35) {
      blushMat.opacity = Math.min(0.85, 0.52 + currentGlow * 0.26 + Math.sin(time * 2.4) * 0.04);
    }
  };

  const dispose = () => {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
  };

  setMoodVisual('idle', 0);

  return {
    group,
    hitMesh,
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
