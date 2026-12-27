import * as THREE from 'three';

export interface ProceduralTextureSet {
  skinBump: THREE.CanvasTexture;
  linenMap: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  shadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Subtle skin micro-grain bump texture (linear space)
  const skinCanvas = document.createElement('canvas');
  skinCanvas.width = 256;
  skinCanvas.height = 256;
  const sctx = skinCanvas.getContext('2d')!;
  sctx.fillStyle = '#808080';
  sctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 112 + Math.floor(Math.random() * 32);
    sctx.fillStyle = `rgb(${v},${v},${v})`;
    sctx.fillRect(x, y, 1.5, 1.5);
  }
  const skinBump = new THREE.CanvasTexture(skinCanvas);
  skinBump.wrapS = THREE.RepeatWrapping;
  skinBump.wrapT = THREE.RepeatWrapping;
  skinBump.repeat.set(3, 3);
  skinBump.anisotropy = Math.min(4, maxAnisotropy);

  // 2. Soft linen weave albedo texture (sRGB)
  const linenCanvas = document.createElement('canvas');
  linenCanvas.width = 256;
  linenCanvas.height = 256;
  const lctx = linenCanvas.getContext('2d')!;
  lctx.fillStyle = '#fbf7f9';
  lctx.fillRect(0, 0, 256, 256);
  lctx.strokeStyle = 'rgba(218, 200, 214, 0.28)';
  lctx.lineWidth = 1;
  for (let i = 0; i < 256; i += 6) {
    lctx.beginPath();
    lctx.moveTo(i, 0);
    lctx.lineTo(i, 256);
    lctx.stroke();
    lctx.beginPath();
    lctx.moveTo(0, i);
    lctx.lineTo(256, i);
    lctx.stroke();
  }
  for (let i = 0; i < 1600; i++) {
    lctx.fillStyle =
      Math.random() > 0.5 ? 'rgba(255,255,255,0.45)' : 'rgba(220,205,218,0.16)';
    lctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const linenMap = new THREE.CanvasTexture(linenCanvas);
  linenMap.colorSpace = THREE.SRGBColorSpace;
  linenMap.wrapS = THREE.RepeatWrapping;
  linenMap.wrapT = THREE.RepeatWrapping;
  linenMap.repeat.set(3, 3);
  linenMap.anisotropy = maxAnisotropy;

  // 3. Warm oak wood grain texture (sRGB)
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 512;
  woodCanvas.height = 256;
  const wctx = woodCanvas.getContext('2d')!;
  const wgrad = wctx.createLinearGradient(0, 0, 0, 256);
  wgrad.addColorStop(0, '#c8a88d');
  wgrad.addColorStop(0.5, '#b89476');
  wgrad.addColorStop(1, '#c3a184');
  wctx.fillStyle = wgrad;
  wctx.fillRect(0, 0, 512, 256);
  for (let y = 0; y < 256; y += 3) {
    const wave = Math.sin(y * 0.08) * 14;
    wctx.strokeStyle =
      y % 9 === 0 ? 'rgba(110, 74, 48, 0.22)' : 'rgba(255, 238, 220, 0.14)';
    wctx.lineWidth = y % 12 === 0 ? 2 : 1;
    wctx.beginPath();
    wctx.moveTo(0, y);
    wctx.bezierCurveTo(170, y + wave, 340, y - wave, 512, y);
    wctx.stroke();
  }
  const woodMap = new THREE.CanvasTexture(woodCanvas);
  woodMap.colorSpace = THREE.SRGBColorSpace;
  woodMap.wrapS = THREE.RepeatWrapping;
  woodMap.wrapT = THREE.RepeatWrapping;
  woodMap.anisotropy = maxAnisotropy;

  // 4. Soft radial contact shadow (sRGB alpha)
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const shCtx = shadowCanvas.getContext('2d')!;
  const rad = shCtx.createRadialGradient(128, 128, 12, 128, 128, 120);
  rad.addColorStop(0, 'rgba(65, 38, 82, 0.48)');
  rad.addColorStop(0.55, 'rgba(65, 38, 82, 0.2)');
  rad.addColorStop(1, 'rgba(65, 38, 82, 0)');
  shCtx.fillStyle = rad;
  shCtx.fillRect(0, 0, 256, 256);
  const shadowMap = new THREE.CanvasTexture(shadowCanvas);
  shadowMap.colorSpace = THREE.SRGBColorSpace;

  return {
    skinBump,
    linenMap,
    woodMap,
    shadowMap,
    dispose: () => {
      skinBump.dispose();
      linenMap.dispose();
      woodMap.dispose();
      shadowMap.dispose();
    },
  };
}
