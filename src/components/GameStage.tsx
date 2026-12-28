import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  CloudRain,
  Music,
  Users,
  Camera,
  Sparkles,
  Check,
  Lock,
  Volume2,
  VolumeX,
  Feather,
} from 'lucide-react';
import {
  CAMERA_PRESETS,
  LIGHTING_PRESETS,
  MOOD_PRESETS,
  SPA_STEPS,
  TOOL_MAP,
  TOOLS,
} from '../data/gameData';
import { STEP_TIPS } from '../data/education';
import { audioEngine } from '../lib/audioEngine';
import {
  CameraPresetId,
  CharacterData,
  CharacterStyle,
  GameState,
  LightingPresetId,
  MoodId,
  ScreenId,
  SessionReward,
  SpaStepId,
  ToolId,
} from '../types/game';
import { createProceduralTextures } from '../three/proceduralTextures';
import { buildAllToolModels } from '../three/toolModels';
import { buildSpaScene, SpaSceneRig } from '../three/spaSceneBuilder';
import { GlowUpModal } from './GlowUpModal';

interface WhisperWord {
  id: number;
  x: number;
  y: number;
  text: string;
}

interface BurstParticle3D {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface GameStageProps {
  state: GameState;
  character: CharacterData;
  isRainOn: boolean;
  isPadOn: boolean;
  onToggleRain: () => void;
  onTogglePad: () => void;
  onChangeLighting: (preset: LightingPresetId) => void;
  onChangeCharacterStyle: (style: CharacterStyle) => void;
  onTouchIncrement: () => void;
  onCompleteSession: (
    score: number,
    finalCombo: number,
    spotsCleared: number,
    usedFavTool: boolean
  ) => SessionReward;
  onNavigate: (screen: ScreenId) => void;
}

const CAMERA_TARGETS: Record<
  CameraPresetId,
  { pos: THREE.Vector3; target: THREE.Vector3 }
> = {
  front: {
    pos: new THREE.Vector3(0, 0.14, 5.15),
    target: new THREE.Vector3(0, 0.05, 0),
  },
  angle: {
    pos: new THREE.Vector3(1.25, 0.28, 4.95),
    target: new THREE.Vector3(0, 0.05, 0),
  },
  closeup: {
    pos: new THREE.Vector3(0, 0.26, 3.05),
    target: new THREE.Vector3(0, 0.22, 0.22),
  },
  room: {
    pos: new THREE.Vector3(0, 0.55, 6.9),
    target: new THREE.Vector3(0, -0.1, -0.2),
  },
};

// Reusable math helpers outside render loop (zero GC)
const _ndc = new THREE.Vector2();
const _hitPoint = new THREE.Vector3();
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _normalOffset = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const GameStage: React.FC<GameStageProps> = ({
  state,
  character,
  isRainOn,
  isPadOn,
  onToggleRain,
  onTogglePad,
  onChangeLighting,
  onChangeCharacterStyle,
  onTouchIncrement,
  onCompleteSession,
  onNavigate,
}) => {
  const [activeTool, setActiveTool] = useState<ToolId>('foam');
  const [activeStep, setActiveStep] = useState<SpaStepId>('cleanse');
  const [stepProgress, setStepProgress] = useState<Record<SpaStepId, number>>({
    cleanse: 0,
    extract: 0,
    mask: 0,
    glow: 0,
  });
  const [spotsCleared, setSpotsCleared] = useState(0);
  const [mood, setMood] = useState<MoodId>('idle');
  const [moodText, setMoodText] = useState('😌 Đang thư giãn...');
  const [relax, setRelax] = useState(0);
  const [sessionScore, setSessionScore] = useState(0);
  const [combo, setCombo] = useState(1);
  const [showCombo, setShowCombo] = useState(false);
  const [waveHeights, setWaveHeights] = useState<number[]>([5, 6, 5, 7, 5]);
  const [whispers, setWhispers] = useState<WhisperWord[]>([]);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [dockTab, setDockTab] = useState<'tools' | 'scene'>('tools');
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('front');
  const [reward, setReward] = useState<SessionReward | null>(null);
  const [beforeSnap, setBeforeSnap] = useState<string | null>(null);
  const [afterSnap, setAfterSnap] = useState<string | null>(null);
  const [webglReady, setWebglReady] = useState(true);
  const [freeRelaxMode, setFreeRelaxMode] = useState(false);
  const [isAudioMuted, setIsAudioMuted] = useState(() => audioEngine.getMuted());
  const [stepHintNotice, setStepHintNotice] = useState<string | null>(null);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<SpaSceneRig | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const toolsRef = useRef<Record<ToolId, THREE.Group> | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const burstPoolRef = useRef<BurstParticle3D[]>([]);
  const rainPointsRef = useRef<THREE.Points | null>(null);
  const isTransitioningCamRef = useRef(false);

  // Live mutable refs so Three.js loop never triggers re-mounts
  const activeToolRef = useRef<ToolId>('foam');
  const characterRef = useRef<CharacterData>(character);
  const equippedSkinRef = useRef<string | null>(state.equipped.skin);
  const isRainOnRef = useRef(isRainOn);
  const hasRainDecorRef = useRef(state.equipped.decor.includes('dec_rain'));
  const relaxRef = useRef(0);
  const scoreRef = useRef(0);
  const comboRef = useRef(1);
  const moodRef = useRef<MoodId>('idle');
  const glowFactorRef = useRef(0);
  const spotsClearedRef = useRef(0);
  const usedFavToolRef = useRef(false);
  const stepProgressRef = useRef<Record<SpaStepId, number>>({
    cleanse: 0,
    extract: 0,
    mask: 0,
    glow: 0,
  });
  const completedRef = useRef(false);
  const isStrokingRef = useRef(false);
  const pointerOverFaceRef = useRef(false);
  const lastFxRef = useRef(0);
  const lastHudSyncRef = useRef(0);
  const lastStrokeAtRef = useRef(0);
  const lastStrokePtRef = useRef<THREE.Vector3 | null>(null);
  const lastTextRef = useRef(0);
  const freeRelaxModeRef = useRef(false);
  const nextWhisperId = useRef(1);
  const comboTimerRef = useRef<number | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const waveTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const beforeSnapRef = useRef<string | null>(null);
  const headWiggleRef = useRef(0);

  // Sync props to refs
  useEffect(() => {
    activeToolRef.current = activeTool;
  }, [activeTool]);

  useEffect(() => {
    freeRelaxModeRef.current = freeRelaxMode;
  }, [freeRelaxMode]);

  useEffect(() => {
    equippedSkinRef.current = state.equipped.skin;
    hasRainDecorRef.current = state.equipped.decor.includes('dec_rain');
    if (rigRef.current) {
      rigRef.current.setEquipped(state.equipped.head, state.equipped.decor);
    }
  }, [state.equipped.head, state.equipped.decor, state.equipped.skin]);

  useEffect(() => {
    if (rigRef.current) {
      rigRef.current.setCharacterStyle(state.characterStyle);
    }
  }, [state.characterStyle]);

  useEffect(() => {
    isRainOnRef.current = isRainOn;
    if (rainPointsRef.current) {
      rainPointsRef.current.visible = isRainOn;
    }
  }, [isRainOn]);

  useEffect(() => {
    const preset = LIGHTING_PRESETS[state.lighting];
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(preset.bgHex);
      if (sceneRef.current.fog instanceof THREE.FogExp2) {
        sceneRef.current.fog.color.setHex(preset.fogHex);
      }
    }
    if (keyLightRef.current) {
      keyLightRef.current.color.setHex(preset.keyColor);
      keyLightRef.current.intensity = preset.keyIntensity;
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.color.setHex(preset.hemiSky);
      hemiLightRef.current.groundColor.setHex(preset.hemiGround);
      hemiLightRef.current.intensity = preset.hemiIntensity;
    }
    if (rimLightRef.current) {
      rimLightRef.current.color.setHex(preset.rimColor);
      rimLightRef.current.intensity = preset.rimIntensity;
    }
    if (rendererRef.current) {
      rendererRef.current.toneMappingExposure = preset.exposure;
    }
    if (rigRef.current) {
      rigRef.current.setLightingColors(preset);
    }
  }, [state.lighting]);

  const clearTimers = useCallback(() => {
    if (comboTimerRef.current !== null) window.clearTimeout(comboTimerRef.current);
    if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    if (waveTimerRef.current !== null) window.clearTimeout(waveTimerRef.current);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
  }, []);

  const flashStepNotice = useCallback((msg: string) => {
    setStepHintNotice(msg);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setStepHintNotice(null), 2200);
  }, []);

  const triggerMood = useCallback((nextMood: MoodId, label: string) => {
    moodRef.current = nextMood;
    setMood(nextMood);
    setMoodText(label);
    if (nextMood === 'tickle' || nextMood === 'surprised') {
      headWiggleRef.current = 1;
    }
    if (rigRef.current) {
      rigRef.current.setMoodVisual(nextMood, glowFactorRef.current);
    }
  }, []);

  const scheduleSadMood = useCallback(() => {
    if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    idleTimerRef.current = window.setTimeout(() => {
      if (!completedRef.current && relaxRef.current < 100 && !isStrokingRef.current) {
        triggerMood('sad', '🌿 Nghỉ một chút rồi tiếp tục nhé!');
      }
    }, 6500);
  }, [triggerMood]);

  const spawnWhisper = useCallback((clientX: number, clientY: number, text: string) => {
    const mount = mountRef.current;
    if (!mount) return;
    const rect = mount.getBoundingClientRect();
    const id = nextWhisperId.current++;
    setWhispers((prev) => [
      ...prev.slice(-6),
      { id, x: clientX - rect.left, y: clientY - rect.top - 22, text },
    ]);
    window.setTimeout(() => {
      setWhispers((prev) => prev.filter((w) => w.id !== id));
    }, 1150);
  }, []);

  const spawnBurst3D = useCallback((worldPt: THREE.Vector3, tool: ToolId, isPop = false) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const pool = burstPoolRef.current;
    if (pool.length >= 60) return;
    const count = Math.min(isPop ? 10 : 3, 60 - pool.length);
    const skin = equippedSkinRef.current;
    const palette =
      skin === 'fx_gold'
        ? [0xfde047, 0xfbbf24, 0xfffbeb]
        : skin === 'fx_heart'
          ? [0xfb7185, 0xf472b6, 0xfecdd3]
          : skin === 'fx_rainbow'
            ? [0xf9a8d4, 0xc4b5fd, 0x7dd3fc, 0xfde047, 0x6ee7b7]
            : tool === 'foam'
              ? [0xffffff, 0xe0f2fe]
              : tool === 'mist'
                ? [0xbae6fd, 0x67e8f9]
                : tool === 'mask'
                  ? [0xa7f3d0, 0x6ee7b7]
                  : tool === 'gloss'
                    ? [0xfda4af, 0xfb7185]
                    : [0xfbcfe8, 0xffffff, 0xfde68a];

    for (let i = 0; i < count; i++) {
      const geo = new THREE.SphereGeometry(isPop ? 0.048 : 0.036 + Math.random() * 0.025, 10, 8);
      const color = palette[i % palette.length];
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(worldPt);
      scene.add(mesh);

      const speed = isPop ? 1.6 : 0.75;
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * speed * 1.4,
        Math.random() * speed + 0.35,
        Math.random() * speed * 0.8
      );
      burstPoolRef.current.push({
        mesh,
        vel,
        life: 0,
        maxLife: isPop ? 0.68 : 0.75 + Math.random() * 0.25,
      });
    }
  }, []);

  const captureSnapshot = useCallback((): string | null => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return null;
    try {
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/jpeg', 0.85);
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    characterRef.current = character;
    if (rigRef.current) {
      rigRef.current.setCharacter(character, () => {
        if (!completedRef.current && relaxRef.current < 5) {
          window.setTimeout(() => {
            beforeSnapRef.current = captureSnapshot();
          }, 60);
        }
      });
    }
  }, [captureSnapshot, character]);

  const pulseWaves = useCallback(() => {
    setWaveHeights(Array.from({ length: 5 }, () => Math.floor(Math.random() * 14) + 5));
    if (waveTimerRef.current !== null) window.clearTimeout(waveTimerRef.current);
    waveTimerRef.current = window.setTimeout(() => {
      setWaveHeights([5, 5, 5, 5, 5]);
    }, 220);
  }, []);

  const bumpCombo = useCallback((hitPoint: THREE.Vector3, nowMs: number) => {
    const elapsed = lastStrokeAtRef.current > 0 ? nowMs - lastStrokeAtRef.current : 0;
    const movedDist = lastStrokePtRef.current
      ? lastStrokePtRef.current.distanceTo(hitPoint)
      : 0.08;
    // Anti-spam & deterministic calm rhythm window (200ms - 1450ms, steady movement)
    if (elapsed >= 200 && elapsed <= 1450 && movedDist >= 0.035) {
      comboRef.current = Math.min(8, comboRef.current + 1);
    } else if (elapsed > 1450) {
      comboRef.current = 1;
    }
    lastStrokeAtRef.current = nowMs;
    if (!lastStrokePtRef.current) {
      lastStrokePtRef.current = hitPoint.clone();
    } else {
      lastStrokePtRef.current.copy(hitPoint);
    }
    setCombo(comboRef.current);
    setShowCombo(comboRef.current > 1);
    if (comboTimerRef.current !== null) window.clearTimeout(comboTimerRef.current);
    comboTimerRef.current = window.setTimeout(() => {
      comboRef.current = 1;
      setCombo(1);
      setShowCombo(false);
    }, 1700);
  }, []);

  const handleFinishSession = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    isStrokingRef.current = false;
    clearTimers();
    glowFactorRef.current = 1;
    if (rigRef.current) {
      rigRef.current.fadeOverlaysForFinish();
    }
    triggerMood('love', '😍 Rạng rỡ quá! Hạnh phúc nhất luôn!');
    window.requestAnimationFrame(() => {
      const after = captureSnapshot();
      setAfterSnap(after);
      setBeforeSnap(beforeSnapRef.current);
    });

    const rw = onCompleteSession(
      scoreRef.current,
      comboRef.current,
      spotsClearedRef.current,
      usedFavToolRef.current
    );
    setReward(rw);
    audioEngine.playChime(rw.leveledUp ? 'levelup' : 'complete');
  }, [captureSnapshot, clearTimers, onCompleteSession, triggerMood]);

  const handleResetSession = useCallback(() => {
    clearTimers();
    completedRef.current = false;
    isStrokingRef.current = false;
    relaxRef.current = 0;
    scoreRef.current = 0;
    comboRef.current = 1;
    glowFactorRef.current = 0;
    spotsClearedRef.current = 0;
    usedFavToolRef.current = false;
    stepProgressRef.current = { cleanse: 0, extract: 0, mask: 0, glow: 0 };

    setRelax(0);
    setSessionScore(0);
    setCombo(1);
    setShowCombo(false);
    setSpotsCleared(0);
    setStepProgress({ cleanse: 0, extract: 0, mask: 0, glow: 0 });
    setActiveStep('cleanse');
    setActiveTool('foam');
    setReward(null);
    setWhispers([]);
    if (rigRef.current) {
      rigRef.current.resetBlemishes();
      rigRef.current.setMoodVisual('idle', 0);
    }
    triggerMood('idle', '😌 Đang thư giãn...');

    // Capture fresh "Before" snapshot after resetting blemishes
    window.setTimeout(() => {
      beforeSnapRef.current = captureSnapshot();
    }, 120);
    scheduleSadMood();
  }, [captureSnapshot, clearTimers, scheduleSadMood, triggerMood]);

  // Move camera smoothly on preset click
  const handleSelectCamera = (preset: CameraPresetId) => {
    audioEngine.playChime('click');
    setCameraPreset(preset);
    const goal = CAMERA_TARGETS[preset];
    _camGoalPos.copy(goal.pos);
    _camGoalTarget.copy(goal.target);
    isTransitioningCamRef.current = true;
  };

  const isStepUnlocked = useCallback((stepId: SpaStepId, prog: Record<SpaStepId, number>) => {
    if (freeRelaxModeRef.current) return true;
    const order: SpaStepId[] = ['cleanse', 'extract', 'mask', 'glow'];
    const idx = order.indexOf(stepId);
    if (idx <= 0) return true;
    return order.slice(0, idx).every((prevId) => prog[prevId] >= 100);
  }, []);

  // Click step shortcut (enforces sequential order in guided mode)
  const handleSelectStep = (stepId: SpaStepId) => {
    if (!isStepUnlocked(stepId, stepProgressRef.current)) {
      const order: SpaStepId[] = ['cleanse', 'extract', 'mask', 'glow'];
      const needIdx = order.findIndex((id) => stepProgressRef.current[id] < 100);
      const needCfg = SPA_STEPS[Math.max(0, needIdx)];
      flashStepNotice(`Hãy hoàn thành Bước ${needCfg.index} (${needCfg.shortTitle}) trước nhé!`);
      return;
    }
    audioEngine.playChime('click');
    setActiveStep(stepId);
    const cfg = SPA_STEPS.find((s) => s.id === stepId);
    if (cfg && !cfg.recommendedTools.includes(activeTool)) {
      setActiveTool(cfg.recommendedTools[0]);
    }
  };

  // Mount Three.js Scene ONCE
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      setWebglReady(false);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const initLighting = LIGHTING_PRESETS[state.lighting];
    renderer.toneMappingExposure = initLighting.exposure;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(initLighting.bgHex);
    scene.fog = new THREE.FogExp2(initLighting.fogHex, 0.055);
    sceneRef.current = scene;

    // Studio RoomEnvironment reflection map
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.1,
      50
    );
    camera.position.copy(CAMERA_TARGETS.front.pos);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(CAMERA_TARGETS.front.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 2.6;
    controls.maxDistance = 7.6;
    controls.minPolarAngle = Math.PI * 0.36;
    controls.maxPolarAngle = Math.PI * 0.6;
    controls.minAzimuthAngle = -Math.PI * 0.14;
    controls.maxAzimuthAngle = Math.PI * 0.14;
    controls.addEventListener('start', () => {
      isTransitioningCamRef.current = false;
    });
    controls.update();
    controlsRef.current = controls;

    // 3-Point Warm/Cool Studio Lighting
    const hemi = new THREE.HemisphereLight(
      initLighting.hemiSky,
      initLighting.hemiGround,
      initLighting.hemiIntensity
    );
    scene.add(hemi);
    hemiLightRef.current = hemi;

    const keyLight = new THREE.DirectionalLight(
      initLighting.keyColor,
      initLighting.keyIntensity
    );
    keyLight.position.set(2.8, 4.2, 3.6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 4;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);
    keyLightRef.current = keyLight;

    const rimLight = new THREE.DirectionalLight(
      initLighting.rimColor,
      initLighting.rimIntensity
    );
    rimLight.position.set(-3.2, 2.4, -2.5);
    scene.add(rimLight);
    rimLightRef.current = rimLight;

    // Procedural Textures + Sculpted 3D Portrait Spa Scene
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createProceduralTextures(maxAniso);
    const rig = buildSpaScene(textures, maxAniso);
    rig.setCharacter(characterRef.current, () => {
      window.setTimeout(() => {
        beforeSnapRef.current = captureSnapshot();
      }, 100);
    });
    rig.setCharacterStyle(state.characterStyle);
    rig.setEquipped(state.equipped.head, state.equipped.decor);
    rig.setLightingColors(initLighting);
    scene.add(rig.root);
    rigRef.current = rig;

    // 3D Tools hovering over face
    const toolModels = buildAllToolModels();
    Object.values(toolModels).forEach((m) => scene.add(m));
    toolsRef.current = toolModels;

    // Floating ambient sparkles / dust motes
    const dustCount = 46;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 8;
      dustPos[i * 3 + 1] = (Math.random() - 0.5) * 5 + 0.5;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 4 - 0.5;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustPoints = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        color: 0xfff8e7,
        size: 0.045,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      })
    );
    scene.add(dustPoints);

    // Rain particle curtain (visible when Rain Sound is enabled)
    const rainCount = 120;
    const rainPos = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 8.5;
      rainPos[i * 3 + 1] = Math.random() * 6 - 1.5;
      rainPos[i * 3 + 2] = -1.2 - Math.random() * 2.5;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainPoints = new THREE.Points(
      rainGeo,
      new THREE.PointsMaterial({
        color: 0xbae6fd,
        size: 0.065,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      })
    );
    rainPoints.visible = isRainOnRef.current;
    scene.add(rainPoints);
    rainPointsRef.current = rainPoints;

    // Pre-warm shaders on GPU
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycaster for face & blemishes
    const raycaster = new THREE.Raycaster();

    const applyStrokeAction = (
      hit: THREE.Intersection,
      clientX: number,
      clientY: number
    ) => {
      if (completedRef.current || relaxRef.current >= 100) return;

      const tool = activeToolRef.current;
      const char = characterRef.current;
      if (tool === char.favTool) usedFavToolRef.current = true;

      // Check if we touched any uncleared 3D blemish spot directly!
      const activeBlemishes = rig.getBlemishes();
      const blemishMeshes = activeBlemishes.filter((b) => !b.cleared).map((b) => b.mesh);
      let clearedNow = false;
      for (const spot of activeBlemishes) {
        if (spot.cleared) continue;
        const worldSpot = new THREE.Vector3();
        spot.mesh.getWorldPosition(worldSpot);
        const dist = worldSpot.distanceTo(hit.point);
        if (dist < (tool === 'tweezer' || tool === 'swab' ? 0.24 : 0.16)) {
          spot.cleared = true;
          spotsClearedRef.current += 1;
          setSpotsCleared(spotsClearedRef.current);
          clearedNow = true;
          spawnBurst3D(worldSpot, tool, true);
          audioEngine.playPop();
          scoreRef.current += 45 * comboRef.current;
          break;
        }
      }

      if (blemishMeshes.length === 0 && stepProgressRef.current.extract < 100) {
        stepProgressRef.current.extract = 100;
      }

      const now = Date.now();
      if (!clearedNow && now - lastFxRef.current < 85) return;
      const toolStep = TOOL_MAP[tool].step;
      if (!freeRelaxModeRef.current && !isStepUnlocked(toolStep, stepProgressRef.current)) {
        if (now - lastTextRef.current > 900) {
          lastTextRef.current = now;
          const order: SpaStepId[] = ['cleanse', 'extract', 'mask', 'glow'];
          const needIdx = order.findIndex((id) => stepProgressRef.current[id] < 100);
          const needCfg = SPA_STEPS[Math.max(0, needIdx)];
          flashStepNotice(`Dụng cụ này dành cho bước sau — làm Bước ${needCfg.index} (${needCfg.shortTitle}) trước nhé!`);
        }
        return;
      }
      lastFxRef.current = now;

      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);

      const favBonus = tool === char.favTool ? 1.15 : 1.0;

      // Paint realistic foam / mint clay mask / mist / blush / gloss directly on face
      rig.paintStroke(hit.uv, tool);
      if (tool === 'roller') {
        glowFactorRef.current = Math.min(1, glowFactorRef.current + 0.045);
      } else if (tool === 'brush' || tool === 'gloss') {
        glowFactorRef.current = Math.min(1, glowFactorRef.current + 0.068);
      }

      // Advance step progress (zero costume/boost multiplier)
      const prevStepPct = stepProgressRef.current[toolStep];
      const nextStepPct = Math.min(
        100,
        prevStepPct + (clearedNow ? 18 : 6.8)
      );
      if (prevStepPct < 100 && nextStepPct >= 100) {
        audioEngine.playChime('step');
        const order: SpaStepId[] = ['cleanse', 'extract', 'mask', 'glow'];
        const updatedProg = { ...stepProgressRef.current, [toolStep]: nextStepPct };
        const nextIncomplete = order.find(
          (id) => id !== toolStep && updatedProg[id] < 100
        );
        if (nextIncomplete) {
          setActiveStep(nextIncomplete);
          const nextCfg = SPA_STEPS.find((s) => s.id === nextIncomplete);
          if (nextCfg) setActiveTool(nextCfg.recommendedTools[0]);
        }
      }
      stepProgressRef.current = {
        ...stepProgressRef.current,
        [toolStep]: nextStepPct,
      };

      if (!freeRelaxModeRef.current) {
        const deltaRelax = (clearedNow ? 3.5 : 1.4) * favBonus;
        relaxRef.current = Math.min(100, relaxRef.current + deltaRelax);
        scoreRef.current += Math.round((clearedNow ? 22 : 12) * comboRef.current * favBonus);
        onTouchIncrement();
        bumpCombo(hit.point, now);
      }

      // Throttle React HUD updates to ~12fps (85ms)
      if (now - lastHudSyncRef.current >= 85 || relaxRef.current >= 100 || clearedNow) {
        lastHudSyncRef.current = now;
        setStepProgress({ ...stepProgressRef.current });
        if (!freeRelaxModeRef.current) {
          setRelax(relaxRef.current);
          setSessionScore(scoreRef.current);
        }
      }
      pulseWaves();

      if (!clearedNow) {
        spawnBurst3D(hit.point, tool, false);
        audioEngine.playTool(tool);
      }

      // Wholesome calm mood reactions
      if (tool === 'tweezer') {
        triggerMood('tickle', clearedNow ? '😆 Sạch dịu nhẹ rồi!' : '😆 Nhẹ tay thật êm~');
      } else if (tool === 'mist') {
        triggerMood('surprised', '😮 Ôi mát dịu quá!');
      } else if (tool === 'roller') {
        triggerMood('sleepy', '🌿 Dễ chịu và thư thái quá~');
      } else if (tool === char.favTool && comboRef.current >= 2) {
        triggerMood('love', '💛 Đúng dụng cụ yêu thích rồi!');
      } else if (tool === 'gloss') {
        triggerMood('love', '✨ Nhẹ nhàng, thư giãn lắm!');
      } else {
        triggerMood('happy', '😊 Dễ chịu quá đi~');
      }

      if (now - lastTextRef.current > 460) {
        lastTextRef.current = now;
        const words = TOOL_MAP[tool].words;
        spawnWhisper(clientX, clientY, clearedNow ? 'sạch rồi!' : words[Math.floor(Math.random() * words.length)]);
      }

      if (!freeRelaxModeRef.current && relaxRef.current >= 100) {
        handleFinishSession();
      }
    };

    const updatePointerAndTool = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_ndc, camera);
      const hitMesh = rig.getHitMesh();
      const hits = raycaster.intersectObject(hitMesh, false);

      Object.values(toolModels).forEach((m) => (m.visible = false));

      if (hits.length > 0) {
        pointerOverFaceRef.current = true;
        const hit = hits[0];
        _hitPoint.copy(hit.point);
        if (hit.face) {
          _normalOffset.copy(hit.face.normal).transformDirection(hitMesh.matrixWorld);
          _hitPoint.addScaledVector(_normalOffset, isStrokingRef.current ? 0.04 : 0.24);
        } else {
          _hitPoint.z += 0.2;
        }
        const activeModel = toolModels[activeToolRef.current];
        activeModel.visible = true;
        activeModel.position.copy(_hitPoint);
        activeModel.rotation.set(
          isStrokingRef.current ? -0.45 : -0.25,
          0.1,
          isStrokingRef.current ? -0.42 : -0.24
        );
        return hit;
      }

      pointerOverFaceRef.current = false;
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      audioEngine.init();
      const hit = updatePointerAndTool(e.clientX, e.clientY);
      if (hit && !completedRef.current) {
        isStrokingRef.current = true;
        controls.enabled = false;
        applyStrokeAction(hit, e.clientX, e.clientY);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const hit = updatePointerAndTool(e.clientX, e.clientY);
      if (isStrokingRef.current && hit && !completedRef.current) {
        applyStrokeAction(hit, e.clientX, e.clientY);
      }
    };

    const onPointerUp = () => {
      if (isStrokingRef.current) {
        isStrokingRef.current = false;
        controls.enabled = true;
        if (!completedRef.current && relaxRef.current < 100) {
          scheduleSadMood();
        }
      }
    };

    const onPointerLeave = () => {
      isStrokingRef.current = false;
      controls.enabled = true;
      pointerOverFaceRef.current = false;
      Object.values(toolModels).forEach((m) => (m.visible = false));
    };

    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    const onResize = () => {
      if (!mount) return;
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Backup initial "before" snapshot if cached texture loaded synchronously
    window.setTimeout(() => {
      if (!beforeSnapRef.current) {
        beforeSnapRef.current = captureSnapshot();
      }
    }, 550);

    // Animation loop (with software WebGL pacing via afterDraw)
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.getElapsedTime();

      // Gentle breathing & wiggle on character head
      if (headWiggleRef.current > 0.01) {
        headWiggleRef.current = THREE.MathUtils.damp(headWiggleRef.current, 0, 6, dt);
      } else {
        headWiggleRef.current = 0;
      }
      rig.headGroup.position.y = 0.08 + Math.sin(elapsed * 1.6) * 0.02;
      rig.headGroup.rotation.z =
        Math.sin(elapsed * 22) * 0.028 * headWiggleRef.current +
        Math.sin(elapsed * 0.75) * 0.008;
      rig.headGroup.rotation.x = Math.sin(elapsed * 1.0) * 0.008;

      rig.updateMoodExpressions(elapsed, 0);

      // Float dust particles gently
      dustPoints.rotation.y = elapsed * 0.025;
      dustPoints.position.y = Math.sin(elapsed * 0.5) * 0.12;

      // Rain streaks fall
      if (rainPoints.visible) {
        const attr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const speed = hasRainDecorRef.current ? 7.2 : 5.4;
        for (let i = 0; i < rainCount; i++) {
          arr[i * 3 + 1] -= speed * dt;
          if (arr[i * 3 + 1] < -2.2) {
            arr[i * 3 + 1] = 4.2;
          }
        }
        attr.needsUpdate = true;
      }

      // Update 3D burst particles
      const pool = burstPoolRef.current;
      for (let i = pool.length - 1; i >= 0; i--) {
        const p = pool[i];
        p.life += dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.vel.y -= 1.8 * dt;
        const t = p.life / p.maxLife;
        const s = Math.max(0.01, 1 - t);
        p.mesh.scale.set(s, s, s);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t);
        if (p.life >= p.maxLife) {
          scene.remove(p.mesh);
          p.mesh.geometry.dispose();
          (p.mesh.material as THREE.Material).dispose();
          pool.splice(i, 1);
        }
      }

      // Smooth camera preset transitions
      if (isTransitioningCamRef.current) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, 5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, 5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, 5, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _camGoalTarget.x, 5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _camGoalTarget.y, 5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _camGoalTarget.z, 5, dt);
        if (camera.position.distanceTo(_camGoalPos) < 0.025) {
          isTransitioningCamRef.current = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    scheduleSadMood();
    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      clearTimers();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      controls.dispose();
      rig.dispose();
      textures.dispose();
      envRT.dispose();
      dustGeo.dispose();
      rainGeo.dispose();
      poolDispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };

    function poolDispose() {
      burstPoolRef.current.forEach((p) => {
        scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
      });
      burstPoolRef.current = [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pct = Math.min(100, Math.round(relax));
  const currentStepCfg = SPA_STEPS.find((s) => s.id === activeStep) || SPA_STEPS[0];
  const isDarkTheme = state.lighting === 'lavender';

  return (
    <section className="relative z-10 flex-1 w-full max-w-full min-w-0 overflow-hidden bg-[#f7e7ef]">
      {/* Isolated WebGL Mount Container */}
      <div
        ref={mountRef}
        className="absolute inset-0 h-full w-full"
        aria-label={`Phòng Spa 3D chăm sóc ${character.name}`}
      />

      {!webglReady && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-purple-50 p-6 text-center">
          <div className="max-w-sm rounded-3xl bg-white p-6 shadow-md">
            <h3 className="text-lg font-bold text-violet-950 mb-2">
              Trình duyệt chưa hỗ trợ WebGL 3D
            </h3>
            <p className="text-sm text-slate-600 mb-4">
              Hãy bật tăng tốc phần cứng trong trình duyệt để trải nghiệm phòng Spa 3D đầy đủ.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="rounded-full bg-violet-600 px-5 py-2 text-sm font-bold text-white cursor-pointer"
            >
              Quay lại Trang chủ
            </button>
          </div>
        </div>
      )}

      {/* Floating ASMR whisper words */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
        {whispers.map((w) => (
          <div
            key={w.id}
            className="fx-text absolute text-sm font-extrabold italic text-violet-950 whitespace-nowrap"
            style={{
              left: `${w.x}px`,
              top: `${w.y}px`,
              textShadow: '0 2px 10px rgba(255,255,255,0.95)',
            }}
          >
            {w.text}
          </div>
        ))}
      </div>

      {/* Minimal Top HUD Strip (No backdrop-filter over WebGL!) */}
      <div className="pointer-events-none absolute top-3 inset-x-3 md:inset-x-5 z-30 flex flex-wrap items-center justify-between gap-2">
        {/* Session + Mood badge */}
        <div
          className={`pointer-events-auto flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold shadow-sm whitespace-nowrap ${
            isDarkTheme
              ? 'bg-[#2a1f42]/92 border-violet-400/40 text-violet-50'
              : 'bg-white/94 border-purple-100 text-violet-950'
          }`}
        >
          <span>
            Màn {state.sessionsCompleted + 1} · {character.name}
          </span>
          <span className="opacity-40">|</span>
          <span className={isDarkTheme ? 'text-pink-200' : 'text-pink-700'}>
            {moodText}
          </span>
        </div>

        {/* Center Relaxation Meter / Free Relax Mode Badge */}
        <div
          className={`pointer-events-auto w-full sm:w-[320px] rounded-2xl border px-3.5 py-1.5 shadow-sm order-3 sm:order-2 ${
            isDarkTheme
              ? 'bg-[#2a1f42]/92 border-violet-400/40 text-white'
              : 'bg-white/94 border-purple-100 text-violet-950'
          }`}
        >
          {freeRelaxMode ? (
            <div className="flex items-center justify-between text-[11px] font-bold py-0.5">
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <Feather className="h-3.5 w-3.5" />
                Thư giãn tự do · Không điểm / Không giờ
              </span>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-[11px] font-bold mb-1 tabular-nums">
                <span>
                  Thư giãn {pct}% · Sạch da {spotsCleared}/8
                </span>
                <span className={isDarkTheme ? 'text-amber-300' : 'text-pink-700'}>
                  +{sessionScore.toLocaleString('vi-VN')}
                  {showCombo && combo > 1 ? ` (nhịp x${combo})` : ''}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-purple-200/60">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-pink-400 to-amber-300 transition-[width] duration-150 ease-out"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </>
          )}
        </div>

        {/* Right Controls */}
        <div
          className={`pointer-events-auto order-2 sm:order-3 flex flex-wrap items-center gap-1 rounded-full border px-2 py-1 shadow-sm ${
            isDarkTheme
              ? 'bg-[#2a1f42]/92 border-violet-400/40 text-violet-100'
              : 'bg-white/94 border-purple-100 text-violet-950'
          }`}
        >
          <div className="hidden md:flex items-center gap-[2px] h-4 px-1" aria-hidden="true">
            {waveHeights.map((h, i) => (
              <div
                key={i}
                className="w-[3px] rounded-full bg-gradient-to-b from-pink-400 to-violet-400 transition-[height] duration-100"
                style={{ height: `${h}px` }}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => setFreeRelaxMode((v) => !v)}
            title="Chuyển chế độ thư giãn không điểm"
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap min-h-[32px] ${
              freeRelaxMode
                ? 'bg-emerald-500 text-white'
                : isDarkTheme
                  ? 'bg-violet-900/70 text-violet-100 hover:bg-violet-800'
                  : 'bg-purple-50 text-violet-900 hover:bg-purple-100'
            }`}
          >
            <Feather className="h-3.5 w-3.5" />
            Tự do
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !isAudioMuted;
              audioEngine.setMuted(next);
              setIsAudioMuted(next);
            }}
            aria-label={isAudioMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            title={isAudioMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            className={`inline-flex items-center justify-center rounded-full px-2 py-1 text-[11px] font-bold transition-colors cursor-pointer min-h-[32px] ${
              isAudioMuted
                ? 'bg-rose-100 text-rose-700'
                : isDarkTheme
                  ? 'bg-violet-900/70 text-violet-100 hover:bg-violet-800'
                  : 'bg-purple-50 text-violet-900 hover:bg-purple-100'
            }`}
          >
            {isAudioMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onToggleRain}
            title="Bật/tắt tiếng mưa nền"
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap min-h-[32px] ${
              isRainOn
                ? 'bg-sky-500 text-white'
                : isDarkTheme
                  ? 'bg-violet-900/70 text-violet-100 hover:bg-violet-800'
                  : 'bg-purple-50 text-violet-900 hover:bg-purple-100'
            }`}
          >
            <CloudRain className="h-3.5 w-3.5" />
            Mưa
          </button>
          <button
            type="button"
            onClick={onTogglePad}
            title="Bật/tắt chuông thiền Spa"
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap min-h-[32px] ${
              isPadOn
                ? 'bg-emerald-500 text-white'
                : isDarkTheme
                  ? 'bg-violet-900/70 text-violet-100 hover:bg-violet-800'
                  : 'bg-purple-50 text-violet-900 hover:bg-purple-100'
            }`}
          >
            <Music className="h-3.5 w-3.5" />
            Thiền
          </button>
          <button
            type="button"
            onClick={() => onNavigate('chars')}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap min-h-[32px] ${
              isDarkTheme
                ? 'bg-violet-900/70 text-violet-100 hover:bg-violet-800'
                : 'bg-purple-50 text-violet-900 hover:bg-purple-100'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            NV
          </button>
        </div>
      </div>

      {stepHintNotice && (
        <div className="pointer-events-none absolute top-24 inset-x-0 z-30 flex justify-center px-3">
          <div className="rounded-full bg-amber-50 border border-amber-300 px-4 py-1.5 text-xs font-bold text-amber-950 shadow-md">
            {stepHintNotice}
          </div>
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <div className="pointer-events-none absolute bottom-3 inset-x-0 z-30 flex flex-col items-center px-3">
        {/* Collapse Toggle Button */}
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className={`pointer-events-auto mb-1 inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-bold shadow-sm transition-colors cursor-pointer whitespace-nowrap ${
            isDarkTheme
              ? 'bg-[#2a1f42]/92 border-violet-400/40 text-violet-100'
              : 'bg-white/95 border-purple-100 text-violet-950'
          }`}
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Mở bảng dụng cụ
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Thu gọn (ngắm 3D)
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div
            className={`pointer-events-auto w-full max-w-[940px] rounded-2xl border p-2.5 shadow-[0_12px_32px_rgba(32,16,58,0.22)] ${
              isDarkTheme
                ? 'bg-[#261b3d]/94 border-violet-400/35 text-white'
                : 'bg-white/95 border-purple-100 text-violet-950'
            }`}
          >
            {/* Top row of dock: 4 Skincare Steps + Tab switch */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 pb-2 border-b border-purple-200/40">
              <div className="flex flex-wrap items-center gap-1.5">
                {SPA_STEPS.map((step) => {
                  const pctStep = Math.round(stepProgress[step.id]);
                  const active = activeStep === step.id;
                  const done = pctStep >= 100;
                  const unlocked = freeRelaxMode || isStepUnlocked(step.id, stepProgress);
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => handleSelectStep(step.id)}
                      aria-disabled={!unlocked}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold whitespace-nowrap shrink-0 transition-all border ${
                        !unlocked
                          ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                          : active
                            ? 'bg-pink-500 border-pink-500 text-white shadow-sm cursor-pointer'
                            : done
                              ? isDarkTheme
                                ? 'bg-emerald-900/60 border-emerald-500/60 text-emerald-200 cursor-pointer'
                                : 'bg-emerald-50 border-emerald-300 text-emerald-800 cursor-pointer'
                              : isDarkTheme
                                ? 'bg-violet-900/50 border-violet-500/30 text-violet-200 hover:bg-violet-800/60 cursor-pointer'
                                : 'bg-purple-50 border-purple-100 text-violet-900 hover:bg-purple-100 cursor-pointer'
                      }`}
                    >
                      {done ? (
                        <Check className="h-3 w-3" />
                      ) : !unlocked ? (
                        <Lock className="h-3 w-3" />
                      ) : (
                        <span>{step.index}.</span>
                      )}
                      <span>{step.shortTitle}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setDockTab('tools')}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold cursor-pointer transition-colors ${
                    dockTab === 'tools'
                      ? 'bg-violet-600 text-white'
                      : isDarkTheme
                        ? 'text-violet-200 hover:bg-violet-800/50'
                        : 'text-slate-600 hover:bg-purple-50'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  Dụng cụ
                </button>
                <button
                  type="button"
                  onClick={() => setDockTab('scene')}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold cursor-pointer transition-colors ${
                    dockTab === 'scene'
                      ? 'bg-violet-600 text-white'
                      : isDarkTheme
                        ? 'text-violet-200 hover:bg-violet-800/50'
                        : 'text-slate-600 hover:bg-purple-50'
                  }`}
                >
                  <Camera className="h-3 w-3" />
                  Góc & Biểu cảm
                </button>
              </div>
            </div>

            {dockTab === 'tools' ? (
              <div>
                <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
                  {TOOLS.map((tool) => {
                    const active = activeTool === tool.id;
                    const recommended = currentStepCfg.recommendedTools.includes(tool.id);
                    const isFav = tool.id === character.favTool;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => {
                          audioEngine.playChime('click');
                          setActiveTool(tool.id);
                        }}
                        title={isFav ? `Sở thích của ${character.name}` : tool.label}
                        className={`flex items-center gap-1.5 rounded-xl border-2 px-2.5 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                          active
                            ? 'bg-pink-50 border-pink-400 text-pink-900 shadow-sm -translate-y-0.5'
                            : recommended
                              ? isDarkTheme
                                ? 'bg-violet-800/80 border-amber-300/60 text-white hover:bg-violet-700'
                                : 'bg-amber-50/70 border-amber-300 text-violet-950 hover:bg-amber-100/80'
                              : isDarkTheme
                                ? 'bg-violet-900/50 border-transparent text-violet-100 hover:bg-violet-800'
                                : 'bg-purple-50/70 border-transparent text-violet-900 hover:bg-purple-100'
                        }`}
                      >
                        <span className="text-base leading-none">{tool.icon}</span>
                        <span>{tool.label}</span>
                        {isFav && (
                          <span className="text-[10px] text-rose-500 font-black">♥</span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <p
                  className={`mt-1.5 text-xs font-medium leading-snug ${
                    isDarkTheme ? 'text-violet-200' : 'text-slate-600'
                  }`}
                >
                  Bước {currentStepCfg.index}: {currentStepCfg.hint} · Không sao nếu chạm nhầm, cứ thử lại nhé!
                </p>
                <div
                  className={`mt-1.5 flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-semibold ${
                    isDarkTheme
                      ? 'bg-sky-900/50 text-sky-100'
                      : 'bg-sky-50 text-sky-900 border border-sky-200/70'
                  }`}
                >
                  <span className="text-sm shrink-0">{STEP_TIPS[activeStep].icon}</span>
                  <span>{STEP_TIPS[activeStep].text}</span>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Camera Presets */}
                <div className="flex flex-wrap items-center gap-1">
                  {CAMERA_PRESETS.map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => handleSelectCamera(cam.id)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                        cameraPreset === cam.id
                          ? 'bg-pink-500 text-white'
                          : isDarkTheme
                            ? 'bg-violet-900/60 text-violet-100 hover:bg-violet-800'
                            : 'bg-purple-50 text-violet-900 hover:bg-purple-100'
                      }`}
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>

                {/* Lighting Presets */}
                <div className="flex flex-wrap items-center gap-1">
                  {(Object.keys(LIGHTING_PRESETS) as LightingPresetId[]).map((lid) => {
                    const p = LIGHTING_PRESETS[lid];
                    const active = state.lighting === lid;
                    return (
                      <button
                        key={lid}
                        type="button"
                        onClick={() => {
                          audioEngine.playChime('click');
                          onChangeLighting(lid);
                        }}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                          active
                            ? 'bg-amber-400 text-amber-950'
                            : isDarkTheme
                              ? 'bg-violet-900/60 text-violet-100 hover:bg-violet-800'
                              : 'bg-purple-50 text-violet-900 hover:bg-purple-100'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                {/* Character Style Switcher (3 Styles) */}
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'realistic', label: 'Tả thực' },
                      { id: 'anime2d', label: '2D Nhật' },
                      { id: 'pixar3d', label: '3D Pixar' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        audioEngine.playChime('click');
                        onChangeCharacterStyle(st.id);
                      }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                        state.characterStyle === st.id
                          ? 'bg-emerald-500 text-white'
                          : isDarkTheme
                            ? 'bg-violet-900/60 text-violet-100 hover:bg-violet-800'
                            : 'bg-purple-50 text-violet-900 hover:bg-purple-100'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                {/* Quick 7 Mood Buttons */}
                <div className="flex flex-wrap items-center gap-1 w-full pt-1 border-t border-purple-200/30">
                  {MOOD_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        if (idleTimerRef.current !== null) {
                          window.clearTimeout(idleTimerRef.current);
                        }
                        triggerMood(preset.id, preset.pillText);
                        scheduleSadMood();
                      }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                        mood === preset.id
                          ? 'bg-rose-500 text-white'
                          : isDarkTheme
                            ? 'bg-violet-900/60 text-violet-100 hover:bg-violet-800'
                            : 'bg-purple-50 text-violet-900 hover:bg-purple-100'
                      }`}
                    >
                      {preset.emoji} {preset.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Glow-Up Before/After Comparison Modal */}
      {reward && (
        <GlowUpModal
          character={character}
          characterStyle={state.characterStyle}
          viewAngle={state.viewAngle || 'front'}
          reward={reward}
          playerLevel={state.level}
          beforeSnapshot={beforeSnap}
          afterSnapshot={afterSnap}
          onReplay={handleResetSession}
          onOpenShop={() => onNavigate('shop')}
        />
      )}
    </section>
  );
};
