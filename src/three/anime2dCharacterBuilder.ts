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

const FRAME_SIZE = 3.85;
const TEX_RES = 1024;
const PAINT_RES = 512;

function createSoftRoundedMask(): THREE.CanvasTexture {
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
  ctx.shadowBlur = 10;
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
  return new THREE.CanvasTexture(c);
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

function drawAnimePortrait(
  ctx: CanvasRenderingContext2D,
  char: CharacterData,
  mood: MoodId,
  glowFactor: number,
  time: number
) {
  const W = TEX_RES;
  const H = TEX_RES;
  ctx.clearRect(0, 0, W, H);

  // 1. Soft pastel Japanese spa background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#fdf4f9');
  bg.addColorStop(0.55, char.towel);
  bg.addColorStop(1, '#f4e7f2');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative sakura sparkles in background
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  [
    [140, 180, 16],
    [870, 210, 14],
    [175, 420, 10],
    [840, 440, 12],
    [210, 120, 9],
  ].forEach(([sx, sy, sr]) => {
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  });

  // Soft plush white pillow behind anime head
  ctx.save();
  ctx.shadowColor = 'rgba(130, 80, 120, 0.14)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = '#fffbfd';
  ctx.beginPath();
  ctx.roundRect(85, 290, 854, 520, 74);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(220, 195, 215, 0.6)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(85, 290, 854, 520, 74);
  ctx.stroke();

  const strokeColor = '#4a3136';

  // 2. Back hair mass (adapted to all 5 hairstyles)
  ctx.fillStyle = char.hair;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 6;
  if (char.hairStyle === 'twin') {
    // Twin side tails
    [-1, 1].forEach((side) => {
      const cx = 512 + side * 265;
      ctx.beginPath();
      ctx.ellipse(cx, 540, 95, 185, side * -0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Hair tie ribbon
      ctx.fillStyle = char.towelBorder;
      ctx.beginPath();
      ctx.ellipse(512 + side * 215, 400, 32, 24, side * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = char.hair;
    });
  }

  ctx.beginPath();
  if (char.hairStyle === 'bob') {
    ctx.moveTo(255, 515);
    ctx.bezierCurveTo(235, 210, 789, 210, 769, 515);
    ctx.bezierCurveTo(775, 650, 725, 725, 665, 735);
    ctx.lineTo(359, 735);
    ctx.bezierCurveTo(299, 725, 249, 650, 255, 515);
  } else {
    ctx.moveTo(240, 525);
    ctx.bezierCurveTo(220, 175, 804, 175, 784, 525);
    ctx.bezierCurveTo(800, 725, 735, 825, 512, 835);
    ctx.bezierCurveTo(289, 825, 224, 725, 240, 525);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 3. Neck, Shoulders & Spa Towel Wrap
  ctx.fillStyle = char.skin2;
  ctx.beginPath();
  ctx.roundRect(450, 680, 124, 145, 30);
  ctx.fill();

  // Soft chin shadow under jaw
  ctx.fillStyle = 'rgba(180, 110, 100, 0.22)';
  ctx.beginPath();
  ctx.ellipse(512, 712, 82, 34, 0, 0, Math.PI * 2);
  ctx.fill();

  // Shoulders
  ctx.fillStyle = char.skin1;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(155, 960);
  ctx.quadraticCurveTo(235, 785, 452, 770);
  ctx.lineTo(572, 770);
  ctx.quadraticCurveTo(789, 785, 869, 960);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Pastel towel wrap
  ctx.fillStyle = char.towel;
  ctx.beginPath();
  ctx.moveTo(135, 1024);
  ctx.quadraticCurveTo(205, 845, 512, 845);
  ctx.quadraticCurveTo(819, 845, 889, 1024);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Collar trim stripe
  ctx.strokeStyle = char.towelBorder;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(210, 885);
  ctx.quadraticCurveTo(512, 820, 814, 885);
  ctx.stroke();

  // 4. Ears
  ctx.fillStyle = char.skin1;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 5;
  [-1, 1].forEach((side) => {
    ctx.beginPath();
    ctx.ellipse(512 + side * 208, 520, 32, 52, side * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f3b7b0';
    ctx.beginPath();
    ctx.ellipse(512 + side * 208, 522, 14, 28, side * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = char.skin1;
  });

  // 5. Anime Face Contour (smooth tapered V-oval chin typical of modern Japanese anime)
  const faceGrad = ctx.createRadialGradient(512, 470, 40, 512, 520, 265);
  faceGrad.addColorStop(0, char.skin0);
  faceGrad.addColorStop(0.65, char.skin1);
  faceGrad.addColorStop(1, char.skin2);

  ctx.fillStyle = faceGrad;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(312, 465);
  ctx.bezierCurveTo(306, 285, 718, 285, 712, 465);
  ctx.bezierCurveTo(708, 595, 650, 680, 512, 718);
  ctx.bezierCurveTo(374, 680, 316, 595, 312, 465);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 6. Cheek Blush (scales cleanly with mood & glowFactor!)
  const blushIntensity =
    mood === 'love'
      ? 0.72
      : mood === 'happy' || mood === 'tickle'
        ? 0.56
        : mood === 'sad'
          ? 0.18
          : 0.34;
  const finalBlush = Math.min(0.82, blushIntensity + glowFactor * 0.2);

  [-1, 1].forEach((side) => {
    const cx = 512 + side * 124;
    const cy = 548;
    const bgCheek = ctx.createRadialGradient(cx, cy, 8, cx, cy, 68);
    bgCheek.addColorStop(0, `rgba(255, 118, 148, ${finalBlush})`);
    bgCheek.addColorStop(1, 'rgba(255, 118, 148, 0)');
    ctx.fillStyle = bgCheek;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 72, 42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cute Japanese anime diagonal blush hatches when happy/love/tickle
    if (mood === 'happy' || mood === 'love' || mood === 'tickle') {
      ctx.strokeStyle = `rgba(244, 63, 94, ${finalBlush * 0.75})`;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * 18 - 6, cy + 12);
        ctx.lineTo(cx + i * 18 + 6, cy - 12);
        ctx.stroke();
      }
    }
  });

  // Delicate anime nose dot + soft highlight
  ctx.fillStyle = 'rgba(180, 115, 105, 0.55)';
  ctx.beginPath();
  ctx.ellipse(512, 548, 5, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // 7. EXPRESSIVE ANIME EYES & EYEBROWS (Dynamic 7 moods!)
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawAnimeOpenEye = (cx: number, cy: number, side: number, teary = false, wide = false) => {
    const ry = wide ? 56 : 48;
    const rx = wide ? 52 : 48;

    // Sclera
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Gradient Iris
    const irisGrad = ctx.createLinearGradient(cx, cy - ry, cx, cy + ry);
    irisGrad.addColorStop(0, char.eyeColor);
    irisGrad.addColorStop(0.55, char.hairHighlight);
    irisGrad.addColorStop(1, '#ffd4e6');
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, rx * 0.74, ry * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();

    // Deep pupil
    ctx.fillStyle = '#231317';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, rx * 0.36, ry * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sparkling white anime catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx - 14, cy - 16, 13, 15, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + 15, cy + 16, 7, 0, Math.PI * 2);
    ctx.fill();

    // Teary bottom shimmer in sad mood
    if (teary) {
      ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + ry * 0.58, rx * 0.65, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Thick glossy upper lash arch
    ctx.strokeStyle = '#2c181d';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.arc(cx, cy + 12, rx + 2, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();

    // Cute side lash wing
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx + side * (rx - 2), cy - 8);
    ctx.lineTo(cx + side * (rx + 18), cy - 20);
    ctx.stroke();
  };

  [-1, 1].forEach((side) => {
    const cx = 512 + side * 98;
    const cy = 486;

    // Eyebrows adapting to mood
    ctx.strokeStyle = char.hair;
    ctx.lineWidth = 8;
    ctx.beginPath();
    if (mood === 'sad') {
      ctx.moveTo(cx - side * 42, cy - 68);
      ctx.quadraticCurveTo(cx, cy - 78, cx + side * 38, cy - 92);
    } else if (mood === 'surprised') {
      ctx.moveTo(cx - 42, cy - 98);
      ctx.quadraticCurveTo(cx, cy - 118, cx + 42, cy - 98);
    } else if (mood === 'happy' || mood === 'love') {
      ctx.moveTo(cx - 40, cy - 82);
      ctx.quadraticCurveTo(cx, cy - 102, cx + 40, cy - 82);
    } else if (mood === 'sleepy') {
      ctx.moveTo(cx - 40, cy - 68);
      ctx.quadraticCurveTo(cx, cy - 74, cx + 40, cy - 68);
    } else {
      ctx.moveTo(cx - 40, cy - 76);
      ctx.quadraticCurveTo(cx, cy - 88, cx + 40, cy - 76);
    }
    ctx.stroke();

    // Eye expressions
    if (mood === 'idle' || mood === 'sleepy') {
      ctx.strokeStyle = '#2c181d';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(cx, cy - 8, 44, Math.PI * 0.16, Math.PI * 0.84);
      ctx.stroke();
      // Gentle lower eyelash flicks
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(cx + side * 36, cy + 16);
      ctx.lineTo(cx + side * 50, cy + 22);
      ctx.stroke();
    } else if (mood === 'happy') {
      ctx.strokeStyle = '#2c181d';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.arc(cx, cy + 18, 46, Math.PI * 1.16, Math.PI * 1.84);
      ctx.stroke();
    } else if (mood === 'tickle') {
      ctx.strokeStyle = '#2c181d';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(cx + side * 34, cy - 26);
      ctx.lineTo(cx - side * 24, cy + 2);
      ctx.lineTo(cx + side * 34, cy + 28);
      ctx.stroke();
    } else if (mood === 'love') {
      const pulse = 1 + Math.sin(time * 5.2) * 0.08;
      drawHeart(ctx, cx, cy + 2, 54 * pulse, '#f43f5e');
      drawHeart(ctx, cx - 10, cy - 10, 18 * pulse, '#ffd6e7');
    } else if (mood === 'surprised') {
      drawAnimeOpenEye(cx, cy, side, false, true);
    } else if (mood === 'sad') {
      drawAnimeOpenEye(cx, cy, side, true, false);
    }
  });

  // Animated falling anime tear in sad mood
  if (mood === 'sad') {
    const p = (time * 0.48) % 1;
    const ty = 540 + p * 120;
    ctx.fillStyle = `rgba(125, 211, 252, ${0.95 * (1 - p * 0.45)})`;
    ctx.beginPath();
    ctx.moveTo(395, ty - 20);
    ctx.quadraticCurveTo(414, ty + 14, 395, ty + 20);
    ctx.quadraticCurveTo(376, ty + 14, 395, ty - 20);
    ctx.fill();
  }

  // 8. Expressive Anime Mouth & Gloss
  const my = 626;
  ctx.lineCap = 'round';
  if (mood === 'happy' || mood === 'love') {
    // Open cute happy D-smile
    ctx.fillStyle = char.lipColor;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(466, my - 4);
    ctx.quadraticCurveTo(512, my + 62, 558, my - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.ellipse(512, my + 12, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === 'surprised' || mood === 'sleepy') {
    ctx.fillStyle = char.lipColor;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(512, my + 10, mood === 'surprised' ? 20 : 13, mood === 'surprised' ? 26 : 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (mood === 'tickle') {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(468, my + 6);
    ctx.quadraticCurveTo(490, my - 12, 512, my + 8);
    ctx.quadraticCurveTo(534, my - 12, 556, my + 6);
    ctx.stroke();
  } else if (mood === 'sad') {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(512, my + 32, 30, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();
  } else {
    // Calm gentle rosy anime smile
    ctx.strokeStyle = char.lipColor;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(512, my - 8, 38, Math.PI * 0.22, Math.PI * 0.78);
    ctx.stroke();
    if (glowFactor > 0.2) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.35 + glowFactor * 0.4})`;
      ctx.beginPath();
      ctx.ellipse(504, my + 24, 14, 5, -0.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 9. Layered Glossy Anime Bangs & Hair Highlight Halo
  ctx.fillStyle = char.hair;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 5;

  // Side framing locks
  [-1, 1].forEach((side) => {
    ctx.beginPath();
    ctx.moveTo(512 + side * 208, 325);
    ctx.quadraticCurveTo(512 + side * 265, 515, 512 + side * 195, 695);
    ctx.quadraticCurveTo(512 + side * 172, 555, 512 + side * 176, 385);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  });

  // Top bangs
  ctx.beginPath();
  ctx.moveTo(285, 425);
  ctx.bezierCurveTo(290, 215, 734, 215, 739, 425);
  if (char.hairStyle === 'side') {
    ctx.quadraticCurveTo(645, 345, 560, 410);
    ctx.quadraticCurveTo(465, 330, 355, 425);
  } else {
    ctx.lineTo(665, 385);
    ctx.quadraticCurveTo(615, 445, 565, 368);
    ctx.quadraticCurveTo(512, 448, 458, 368);
    ctx.quadraticCurveTo(405, 445, 355, 385);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Signature glossy anime angel-ring hair highlight
  ctx.strokeStyle = char.hairHighlight;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(512, 440, 178, Math.PI * 1.18, Math.PI * 1.42);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(512, 440, 178, Math.PI * 1.56, Math.PI * 1.82);
  ctx.stroke();
  ctx.globalAlpha = 1.0;

  // Floating mood icons inside anime frame
  if (mood === 'love') {
    const dy = Math.sin(time * 3.5) * 14;
    drawHeart(ctx, 215, 330 + dy, 46, '#f43f5e');
    drawHeart(ctx, 810, 300 - dy, 40, '#fb7185');
  } else if (mood === 'sleepy') {
    const p = (time * 0.55) % 1;
    ctx.save();
    ctx.font = 'italic 800 72px Georgia, serif';
    ctx.fillStyle = '#8b5cf6';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    const zx = 735 + Math.sin(time * 2) * 12;
    const zy = 340 - p * 85;
    ctx.globalAlpha = Math.sin(p * Math.PI);
    ctx.strokeText('Zzz', zx, zy);
    ctx.fillText('Zzz', zx, zy);
    ctx.restore();
  }
}

export function buildAnime2DCharacter(
  woodMat: THREE.Material
): Anime2DCharacterRig {
  const group = new THREE.Group();

  // Matching soft wooden spa frame
  const backingFrame = new THREE.Mesh(
    new THREE.BoxGeometry(FRAME_SIZE + 0.18, FRAME_SIZE + 0.18, 0.14),
    woodMat
  );
  backingFrame.position.set(0, 0, -0.09);
  group.add(backingFrame);

  const bezel = new THREE.Mesh(
    new THREE.BoxGeometry(FRAME_SIZE + 0.05, FRAME_SIZE + 0.05, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xfff8f6, roughness: 0.85, envMapIntensity: 0.1 })
  );
  bezel.position.set(0, 0, -0.045);
  group.add(bezel);

  const roundedMask = createSoftRoundedMask();

  // Dynamic 1024x1024 Anime Canvas Texture
  const artCanvas = document.createElement('canvas');
  artCanvas.width = TEX_RES;
  artCanvas.height = TEX_RES;
  const artCtx = artCanvas.getContext('2d')!;
  const artTex = new THREE.CanvasTexture(artCanvas);
  artTex.colorSpace = THREE.SRGBColorSpace;

  const artGeo = new THREE.PlaneGeometry(FRAME_SIZE, FRAME_SIZE, 24, 24);
  const artMat = new THREE.MeshStandardMaterial({
    map: artTex,
    alphaMap: roundedMask,
    transparent: true,
    roughness: 0.92,
    metalness: 0,
    envMapIntensity: 0.08,
  });
  const artMesh = new THREE.Mesh(artGeo, artMat);
  group.add(artMesh);

  // Live Interactive Skincare Painting Overlay Canvas
  const paintCanvas = document.createElement('canvas');
  paintCanvas.width = PAINT_RES;
  paintCanvas.height = PAINT_RES;
  const paintCtx = paintCanvas.getContext('2d')!;
  const paintTex = new THREE.CanvasTexture(paintCanvas);
  paintTex.colorSpace = THREE.SRGBColorSpace;

  const paintMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(FRAME_SIZE, FRAME_SIZE),
    new THREE.MeshStandardMaterial({
      map: paintTex,
      alphaMap: roundedMask,
      transparent: true,
      roughness: 0.5,
      depthWrite: false,
      envMapIntensity: 0.12,
    })
  );
  paintMesh.position.z = 0.015;
  group.add(paintMesh);

  // 8 Clickable 3D Blemish Spots aligned with the anime face
  const spotUVs: [number, number][] = [
    [0.42, 0.62],
    [0.57, 0.64],
    [0.37, 0.45],
    [0.42, 0.40],
    [0.63, 0.45],
    [0.58, 0.40],
    [0.485, 0.455],
    [0.515, 0.34],
  ];
  const blemishes: BlemishSpot[] = spotUVs.map(([u, v], id) => {
    const mat = new THREE.MeshStandardMaterial({
      color: id % 2 === 0 ? 0xe07b82 : 0xbd7c74,
      roughness: 0.55,
      transparent: true,
      opacity: 0.92,
    });
    const baseScale = id === 6 ? 0.032 : 0.04;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(baseScale, 12, 10), mat);
    mesh.scale.set(1, 1, 0.4);
    mesh.position.set((u - 0.5) * FRAME_SIZE, (v - 0.5) * FRAME_SIZE, 0.035);
    mesh.userData.blemishId = id;
    group.add(mesh);
    return { id, mesh, baseScale, cleared: false, clearAnim: 0 };
  });

  // 4 Stylized 3D Head Accessories aligned to anime silhouette
  const accGroups: Record<string, THREE.Group> = {};
  const accFlower = new THREE.Group();
  const petalMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.4 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), petalMat);
    p.scale.set(1, 0.9, 0.5);
    p.position.set(Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0);
    accFlower.add(p);
  }
  accFlower.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.35 })
    )
  );
  accFlower.position.set(0.68, 0.72, 0.12);
  accFlower.visible = false;
  group.add(accFlower);
  accGroups['acc_flower'] = accFlower;

  const accBunny = new THREE.Group();
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.75 });
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.085, 14, 38, Math.PI * 0.94), bandMat);
  band.rotation.z = 0.09;
  band.position.set(0, 0.62, 0.12);
  accBunny.add(band);
  [-1, 1].forEach((s) => {
    const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.4, 10, 14), bandMat);
    ear.scale.set(1, 1, 0.45);
    ear.position.set(s * 0.38, 1.54, 0.12);
    ear.rotation.z = -s * 0.25;
    accBunny.add(ear);
  });
  accBunny.visible = false;
  group.add(accBunny);
  accGroups['acc_bunny'] = accBunny;

  const accPhones = new THREE.Group();
  const hpBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.96, 0.07, 14, 40, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xc084fc, roughness: 0.3 })
  );
  hpBand.position.set(0, 0.38, 0.12);
  accPhones.add(hpBand);
  [-1, 1].forEach((s) => {
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.26, 0.18, 22),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.25 })
    );
    cup.rotation.z = Math.PI / 2;
    cup.position.set(s * 0.95, 0.0, 0.12);
    accPhones.add(cup);
  });
  accPhones.visible = false;
  group.add(accPhones);
  accGroups['acc_phones'] = accPhones;

  const accCrown = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.9, roughness: 0.2 });
  const cBase = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.29, 0.16, 20, 1, true), gold);
  cBase.material.side = THREE.DoubleSide;
  accCrown.add(cBase);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 10), gold);
    spike.position.set(Math.cos(a) * 0.3, 0.16, Math.sin(a) * 0.3);
    accCrown.add(spike);
  }
  accCrown.position.set(0, 1.18, 0.14);
  accCrown.rotation.x = -0.14;
  accCrown.visible = false;
  group.add(accCrown);
  accGroups['acc_crown'] = accCrown;

  let currentChar: CharacterData | null = null;
  let currentMood: MoodId = 'idle';
  let currentGlow = 0;
  let lastDrawTime = -1;

  const redraw = (time: number) => {
    if (!currentChar) return;
    drawAnimePortrait(artCtx, currentChar, currentMood, currentGlow, time);
    artTex.needsUpdate = true;
    lastDrawTime = time;
  };

  const setCharacter = (char: CharacterData) => {
    currentChar = char;
    redraw(0);
  };

  const setMoodVisual = (mood: MoodId, glowFactor: number) => {
    currentMood = mood;
    currentGlow = glowFactor;
    redraw(lastDrawTime >= 0 ? lastDrawTime : 0);
  };

  const setEquipped = (head: string | null) => {
    Object.keys(accGroups).forEach((k) => {
      accGroups[k].visible = k === head;
    });
  };

  const paintStroke = (uv: THREE.Vector2 | undefined, tool: ToolId) => {
    if (!uv) return;
    const px = uv.x * PAINT_RES;
    const py = (1 - uv.y) * PAINT_RES;
    const dist = Math.hypot((uv.x - 0.5) / 0.25, (uv.y - 0.5) / 0.28);
    if (dist > 1.25) return;

    paintCtx.save();
    if (tool === 'foam') {
      for (let i = 0; i < 4; i++) {
        const ox = (Math.random() - 0.5) * 28;
        const oy = (Math.random() - 0.5) * 28;
        const r = 10 + Math.random() * 14;
        const g = paintCtx.createRadialGradient(px + ox, py + oy, 1, px + ox, py + oy, r);
        g.addColorStop(0, 'rgba(255,255,255,0.78)');
        g.addColorStop(1, 'rgba(232,246,255,0)');
        paintCtx.fillStyle = g;
        paintCtx.beginPath();
        paintCtx.arc(px + ox, py + oy, r, 0, Math.PI * 2);
        paintCtx.fill();
      }
    } else if (tool === 'mist') {
      paintCtx.globalCompositeOperation = 'destination-out';
      paintCtx.beginPath();
      paintCtx.arc(px, py, 42, 0, Math.PI * 2);
      paintCtx.fillStyle = 'rgba(0,0,0,0.45)';
      paintCtx.fill();
    } else if (tool === 'mask') {
      const g = paintCtx.createRadialGradient(px, py, 4, px, py, 24);
      g.addColorStop(0, 'rgba(110,231,183,0.48)');
      g.addColorStop(1, 'rgba(153,246,228,0)');
      paintCtx.fillStyle = g;
      paintCtx.beginPath();
      paintCtx.arc(px, py, 24, 0, Math.PI * 2);
      paintCtx.fill();
    } else if (tool === 'roller') {
      paintCtx.globalCompositeOperation = 'destination-out';
      paintCtx.beginPath();
      paintCtx.arc(px, py, 36, 0, Math.PI * 2);
      paintCtx.fillStyle = 'rgba(0,0,0,0.42)';
      paintCtx.fill();
    } else if (tool === 'brush') {
      const g = paintCtx.createRadialGradient(px, py, 2, px, py, 22);
      g.addColorStop(0, 'rgba(251,113,133,0.16)');
      g.addColorStop(1, 'rgba(251,113,133,0)');
      paintCtx.fillStyle = g;
      paintCtx.beginPath();
      paintCtx.arc(px, py, 22, 0, Math.PI * 2);
      paintCtx.fill();
    } else if (tool === 'gloss') {
      const g = paintCtx.createRadialGradient(px, py, 1, px, py, 13);
      g.addColorStop(0, 'rgba(255,215,230,0.45)');
      g.addColorStop(1, 'rgba(255,215,230,0)');
      paintCtx.fillStyle = g;
      paintCtx.beginPath();
      paintCtx.arc(px, py, 13, 0, Math.PI * 2);
      paintCtx.fill();
    }
    paintCtx.restore();
    paintTex.needsUpdate = true;
  };

  const clearSkincareLayer = () => {
    paintCtx.clearRect(0, 0, PAINT_RES, PAINT_RES);
    paintTex.needsUpdate = true;
    (paintMesh.material as THREE.MeshStandardMaterial).opacity = 0.96;
  };

  const fadeOverlaysForFinish = () => {
    (paintMesh.material as THREE.MeshStandardMaterial).opacity = 0.25;
  };

  const resetBlemishes = () => {
    blemishes.forEach((spot) => {
      spot.cleared = false;
      spot.clearAnim = 0;
      spot.mesh.visible = true;
      spot.mesh.scale.set(1, 1, 0.4);
    });
    clearSkincareLayer();
  };

  const update = (time: number) => {
    // Animate dynamic moods at ~18fps (crisp & zero GPU waste!)
    if (
      (currentMood === 'love' || currentMood === 'sleepy' || currentMood === 'sad') &&
      Math.abs(time - lastDrawTime) > 0.055
    ) {
      redraw(time);
    }

    blemishes.forEach((spot) => {
      if (spot.cleared && spot.clearAnim < 1) {
        spot.clearAnim = Math.min(1, spot.clearAnim + 0.09);
        const s = Math.max(0.001, 1 - spot.clearAnim);
        spot.mesh.scale.set(s, s, s * 0.4);
        if (spot.clearAnim >= 1) {
          spot.mesh.visible = false;
        }
      }
    });
  };

  const dispose = () => {
    roundedMask.dispose();
    artTex.dispose();
    paintTex.dispose();
    artGeo.dispose();
  };

  return {
    group,
    hitMesh: artMesh,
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
