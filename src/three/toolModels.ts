import * as THREE from 'three';
import { ToolId } from '../types/game';

export function buildAllToolModels(): Record<ToolId, THREE.Group> {
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf4cf7e,
    metalness: 0.9,
    roughness: 0.2,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe6eaf0,
    metalness: 0.92,
    roughness: 0.16,
  });
  const pinkHandleMat = new THREE.MeshStandardMaterial({
    color: 0xf7a8c4,
    roughness: 0.35,
    metalness: 0.08,
  });
  const whiteCeramicMat = new THREE.MeshStandardMaterial({
    color: 0xfcf9fb,
    roughness: 0.24,
    metalness: 0.05,
  });

  // 1. Makeup Blush Brush (brush)
  const brush = new THREE.Group();
  const bHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.044, 0.95, 18),
    pinkHandleMat
  );
  bHandle.position.y = 0.56;
  const bFerrule = new THREE.Mesh(
    new THREE.CylinderGeometry(0.058, 0.034, 0.22, 18),
    goldMat
  );
  bFerrule.position.y = 0.16;
  const bBristles = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 18, 16),
    new THREE.MeshStandardMaterial({ color: 0xf8d7e6, roughness: 0.92, metalness: 0 })
  );
  bBristles.scale.set(1, 1.35, 0.72);
  bBristles.position.y = -0.02;
  brush.add(bHandle, bFerrule, bBristles);

  // 2. Foaming Cleanser Cloud Puff (foam)
  const foam = new THREE.Group();
  const fHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 0.62, 16),
    whiteCeramicMat
  );
  fHandle.position.y = 0.42;
  const fBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.068, 0.12, 18),
    new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.28, metalness: 0.1 })
  );
  fBase.position.y = 0.1;
  const fMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 });
  const puffOffsets: [number, number, number, number][] = [
    [0, -0.02, 0, 0.11],
    [-0.07, 0.0, 0.03, 0.075],
    [0.07, 0.0, -0.02, 0.075],
    [0.02, -0.06, 0.04, 0.065],
    [-0.04, -0.05, -0.03, 0.06],
  ];
  puffOffsets.forEach(([x, y, z, r]) => {
    const p = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), fMat);
    p.position.set(x, y, z);
    foam.add(p);
  });
  foam.add(fHandle, fBase);

  // 3. Hydro Mist Spray Bottle (mist)
  const mist = new THREE.Group();
  const mBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.12, 0.46, 20),
    new THREE.MeshPhysicalMaterial({
      color: 0xa5f3fc,
      roughness: 0.12,
      metalness: 0.02,
      transparent: true,
      opacity: 0.82,
      clearcoat: 1,
    })
  );
  mBody.position.y = 0.28;
  const mCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.088, 0.08, 18),
    chromeMat
  );
  mCollar.position.y = 0.54;
  const mCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.048, 0.11, 18),
    whiteCeramicMat
  );
  mCap.position.y = 0.63;
  const mNozzle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.022, 0.08, 12),
    chromeMat
  );
  mNozzle.rotation.x = Math.PI / 2;
  mNozzle.position.set(0, 0.63, -0.055);
  mist.add(mBody, mCollar, mCap, mNozzle);
  mist.position.y = -0.1;

  // 4. Precision Tweezers (tweezer)
  const tweezer = new THREE.Group();
  const tArmL = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, 0.72, 0.036),
    chromeMat
  );
  tArmL.position.set(-0.042, 0.34, 0);
  tArmL.rotation.z = -0.08;
  const tArmR = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, 0.72, 0.036),
    chromeMat
  );
  tArmR.position.set(0.042, 0.34, 0);
  tArmR.rotation.z = 0.08;
  const tBridge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 0.04, 14),
    goldMat
  );
  tBridge.rotation.x = Math.PI / 2;
  tBridge.position.set(0, 0.69, 0);
  tweezer.add(tArmL, tArmR, tBridge);

  // 5. Cotton Swab (swab)
  const swab = new THREE.Group();
  const sStick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 0.88, 12),
    new THREE.MeshStandardMaterial({ color: 0xf4eee8, roughness: 0.7 })
  );
  sStick.position.y = 0.44;
  const sTipMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96 });
  const sTipBottom = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 12), sTipMat);
  sTipBottom.scale.set(0.95, 1.45, 0.95);
  sTipBottom.position.y = 0.0;
  const sTipTop = new THREE.Mesh(new THREE.SphereGeometry(0.046, 14, 12), sTipMat);
  sTipTop.scale.set(0.95, 1.4, 0.95);
  sTipTop.position.y = 0.88;
  swab.add(sStick, sTipBottom, sTipTop);

  // 6. Clay / Jelly Mask Spatula (mask)
  const mask = new THREE.Group();
  const mkHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.036, 0.72, 16),
    new THREE.MeshStandardMaterial({ color: 0x6ee7b7, roughness: 0.3, metalness: 0.08 })
  );
  mkHandle.position.y = 0.46;
  const mkNeck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.032, 0.14, 14),
    goldMat
  );
  mkNeck.position.y = 0.14;
  const mkBlade = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.19, 0.025),
    new THREE.MeshStandardMaterial({ color: 0xd1fae5, roughness: 0.25, metalness: 0.05 })
  );
  mkBlade.position.y = 0.0;
  const mkCream = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 14, 12),
    new THREE.MeshPhysicalMaterial({
      color: 0xa7f3d0,
      roughness: 0.22,
      clearcoat: 0.85,
    })
  );
  mkCream.scale.set(1.05, 0.65, 0.6);
  mkCream.position.set(0, -0.04, 0.025);
  mask.add(mkHandle, mkNeck, mkBlade, mkCream);

  // 7. Jade Stone Roller (roller)
  const roller = new THREE.Group();
  const rHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.042, 0.74, 18),
    new THREE.MeshPhysicalMaterial({
      color: 0x34d399,
      roughness: 0.18,
      clearcoat: 0.9,
      metalness: 0.05,
    })
  );
  rHandle.position.y = 0.46;
  const rYokeL = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.16, 0.024), goldMat);
  rYokeL.position.set(-0.15, 0.06, 0);
  const rYokeR = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.16, 0.024), goldMat);
  rYokeR.position.set(0.15, 0.06, 0);
  const rCross = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.026, 0.026), goldMat);
  rCross.position.set(0, 0.12, 0);
  const rStone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.072, 0.072, 0.28, 22),
    new THREE.MeshPhysicalMaterial({
      color: 0x10b981,
      roughness: 0.12,
      clearcoat: 1.0,
      metalness: 0.08,
    })
  );
  rStone.rotation.z = Math.PI / 2;
  rStone.position.y = -0.01;
  roller.add(rHandle, rYokeL, rYokeR, rCross, rStone);

  // 8. Lip Gloss Wand (gloss)
  const gloss = new THREE.Group();
  const gCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, 0.34, 18),
    goldMat
  );
  gCap.position.y = 0.6;
  const gStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, 0.46, 12),
    chromeMat
  );
  gStem.position.y = 0.24;
  const gTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.048, 16, 14),
    new THREE.MeshPhysicalMaterial({
      color: 0xfb7185,
      roughness: 0.12,
      clearcoat: 1.0,
      metalness: 0.05,
    })
  );
  gTip.scale.set(0.75, 1.45, 0.62);
  gTip.position.y = 0.0;
  gloss.add(gCap, gStem, gTip);

  const map: Record<ToolId, THREE.Group> = {
    foam,
    mist,
    tweezer,
    swab,
    mask,
    roller,
    brush,
    gloss,
  };

  Object.values(map).forEach((group) => {
    group.visible = false;
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = false;
      }
    });
  });

  return map;
}
