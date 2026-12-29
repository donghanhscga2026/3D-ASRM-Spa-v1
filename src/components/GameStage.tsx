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
  CHARACTERS,
  LIGHTING_PRESETS,
  MOOD_PRESETS,
  SPA_STEPS,
  TOOL_MAP,
  TOOLS,
} from '../data/gameData';
import { STEP_TIPS } from '../data/education';
import { audioEngine } from '../lib/audioEngine';
import { isMatchInputLocked } from '../lib/multiplayerRewards';
import { normalizeViewAngle } from '../lib/characterStyles';
import {
  SCENE_CAMERA_FOV_DEG,
  SCENE_CAMERA_TARGETS,
  cameraPresetForViewAngle,
} from '../lib/sceneFraming';
import {
  CameraPresetId,
  CharacterData,
  CharacterStyle,
  CharacterViewAngle,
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
  onChangeCharacter?: (charId: string) => void;
  onChangeViewAngle: (angle: CharacterViewAngle) => void;
  onTouchIncrement: () => void;
  onCompleteSession: (
    score: number,
    finalCombo: number,
    spotsCleared: number,
    usedFavTool: boolean
  ) => SessionReward;
  onNavigate: (screen: ScreenId) => void;
  endsAtMs?: number;
  isLocked?: boolean;
}

const CAMERA_TARGETS: Record<CameraPresetId, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
  front: {
    pos: new THREE.Vector3(...SCENE_CAMERA_TARGETS.front.pos),
    target: new THREE.Vector3(...SCENE_CAMERA_TARGETS.front.target),
  },
  angle: {
    pos: new THREE.Vector3(...SCENE_CAMERA_TARGETS.angle.pos),
    target: new THREE.Vector3(...SCENE_CAMERA_TARGETS.angle.target),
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
  onChangeCharacter,
  onChangeViewAngle,
  onTouchIncrement,
  onCompleteSession,
  onNavigate,
  endsAtMs,
  isLocked = false,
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
  const [guideExpanded, setGuideExpanded] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>(() => cameraPresetForViewAngle(state.viewAngle || 'front'));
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
  const strokeStepRef = useRef<SpaStepId | null>(null);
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
  const endsAtMsRef = useRef<number | undefined>(endsAtMs);
  const lockedPropRef = useRef<boolean>(isLocked);
  const [timeLocked, setTimeLocked] = useState(() =>
    Boolean(isLocked || isMatchInputLocked({ endsAtMs, nowMs: Date.now() }))
  );

  const isSoloInputLocked = useCallback(
    () =>
      isMatchInputLocked({
        endsAtMs: endsAtMsRef.current,
        nowMs: Date.now(),
        matchEnded: completedRef.current,
        hasFinalResults: lockedPropRef.current,
      }),
    []
  );

  // Sync props to refs
  useEffect(() => {
    activeToolRef.current = activeTool;
  }, [activeTool]);

  useEffect(() => {
    endsAtMsRef.current = endsAtMs;
    lockedPropRef.current = isLocked;
    const lockedNow = Boolean(
      isLocked || completedRef.current || isMatchInputLocked({ endsAtMs, nowMs: Date.now() })
    );
    setTimeLocked(lockedNow);
    if (lockedNow) {
      isStrokingRef.current = false;
        strokeStepRef.current = null;
      if (controlsRef.current) controlsRef.current.enabled = true;
      return;
    }
    if (typeof endsAtMs === 'number' && Number.isFinite(endsAtMs) && endsAtMs > 0) {
      const waitMs = Math.max(0, endsAtMs - Date.now());
      const timerId = window.setTimeout(() => {
        isStrokingRef.current = false;
        strokeStepRef.current = null;
        completedRef.current = true;
        setTimeLocked(true);
        if (controlsRef.current) controlsRef.current.enabled = true;
        if (comboTimerRef.current !== null) window.clearTimeout(comboTimerRef.current);
        if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
      }, waitMs);
      return () => window.clearTimeout(timerId);
    }
    return undefined;
  }, [endsAtMs, isLocked]);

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
    if (rigRef.current) {
      rigRef.current.setCharacterStyle(state.characterStyle);
      if (!completedRef.current && relaxRef.current < 5) {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            beforeSnapRef.current = captureSnapshot();
          });
        });
      }
    }
  }, [captureSnapshot, state.characterStyle]);

  useEffect(() => {
    characterRef.current = character;
    if (rigRef.current) {
      rigRef.current.setCharacter(character, () => {
        if (!completedRef.current && relaxRef.current < 5) {
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => {
              beforeSnapRef.current = captureSnapshot();
            });
          });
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

  const bumpCombo = useCallback(
    (hitPoint: THREE.Vector3, nowMs: number) => {
      if (isSoloInputLocked()) return;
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
    },
    [isSoloInputLocked]
  );

  const handleFinishSession = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    isStrokingRef.current = false;
        strokeStepRef.current = null;
    setTimeLocked(true);
    if (controlsRef.current) controlsRef.current.enabled = true;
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
    if (lockedPropRef.current || isMatchInputLocked({ endsAtMs: endsAtMsRef.current, nowMs: Date.now() })) {
      return;
    }
    clearTimers();
    completedRef.current = false;
    setTimeLocked(false);
    isStrokingRef.current = false;
        strokeStepRef.current = null;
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
    setCameraPreset(preset);
    // Persist through App state (local + cloud + result label), not just the
    // local rig, so Nghiêng survives reload and is named correctly.
    onChangeViewAngle(preset === 'front' ? 'front' : 'left');
    rigRef.current?.setCameraAngle(preset === 'front' ? 'front' : 'left');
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
    if (isSoloInputLocked()) return;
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

    const initialCameraPreset = cameraPresetForViewAngle(state.viewAngle || 'front');
    const camera = new THREE.PerspectiveCamera(
      SCENE_CAMERA_FOV_DEG,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.1,
      50
    );
    camera.position.copy(CAMERA_TARGETS[initialCameraPreset].pos);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(CAMERA_TARGETS[initialCameraPreset].target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 2.6;
    controls.maxDistance = 5.8;
    controls.minPolarAngle = Math.PI * 0.28;
    controls.maxPolarAngle = Math.PI * 0.52;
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
    rig.setViewportAspect(Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight));
    rig.setCameraAngle(normalizeViewAngle(state.viewAngle));
    rig.setCharacterStyle(state.characterStyle);
    rig.setCharacter(characterRef.current, () => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          beforeSnapRef.current = captureSnapshot();
        });
      });
    });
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
      if (isSoloInputLocked() || relaxRef.current >= 100) {
        isStrokingRef.current = false;
        strokeStepRef.current = null;
        controls.enabled = true;
        return;
      }

      const tool = activeToolRef.current;
      const toolStepEarly = TOOL_MAP[tool].step;
      // One continuous stroke advances only the step it started on. When
      // that step completes and the tool auto-switches mid-stroke, further
      // movement must not spill into the next step until pointer-up.
      if (!freeRelaxModeRef.current && strokeStepRef.current && strokeStepRef.current !== toolStepEarly) {
        return;
      }
      if (!strokeStepRef.current) strokeStepRef.current = toolStepEarly;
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
        // Overall progress is the mean of the 4 care steps so HUD never shows
        // all steps at 100% while overall lags behind.
        const sp = stepProgressRef.current;
        relaxRef.current = Math.min(
          100,
          (sp.cleanse + sp.extract + sp.mask + sp.glow) / 4
        );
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
      if (hit && !isSoloInputLocked()) {
        isStrokingRef.current = true;
        controls.enabled = false;
        applyStrokeAction(hit, e.clientX, e.clientY);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const hit = updatePointerAndTool(e.clientX, e.clientY);
      if (isStrokingRef.current && hit && !isSoloInputLocked()) {
        applyStrokeAction(hit, e.clientX, e.clientY);
      } else if (isSoloInputLocked() && isStrokingRef.current) {
        isStrokingRef.current = false;
        strokeStepRef.current = null;
        controls.enabled = true;
      }
    };

    const onPointerUp = () => {
      if (isStrokingRef.current) {
        isStrokingRef.current = false;
        strokeStepRef.current = null;
        controls.enabled = true;
        if (!completedRef.current && relaxRef.current < 100) {
          scheduleSadMood();
        }
      }
    };

    const onPointerLeave = () => {
      isStrokingRef.current = false;
        strokeStepRef.current = null;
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
      rig.setViewportAspect(w / h);
    };
    window.addEventListener('resize', onResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => onResize()) : null;
    if (resizeObserver && mount) resizeObserver.observe(mount);
    onResize();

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
      rig.headGroup.position.y = (rig.headGroup.userData.baseY ?? 0.08) + Math.sin(elapsed * 1.6) * 0.02;
      rig.headGroup.rotation.z =
        Math.sin(elapsed * 22) * 0.028 * headWiggleRef.current +
        Math.sin(elapsed * 0.75) * 0.008;
      rig.headGroup.rotation.x =
        (rig.headGroup.userData.baseRotationX ?? 0) + Math.sin(elapsed * 1.0) * 0.008;
      rig.headGroup.rotation.y = rig.headGroup.userData.baseRotationY ?? 0;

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
      resizeObserver?.disconnect();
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
  const panelSurface = isDarkTheme
    ? 'bg-[#261b3d] border-violet-400/35 text-violet-50'
    : 'bg-white/95 border-purple-100 text-violet-950';
  const subtleBtn = isDarkTheme
    ? 'bg-violet-900/70 text-violet-100 hover:bg-violet-800 border-violet-500/30'
    : 'bg-purple-50 text-violet-900 hover:bg-purple-100 border-purple-100';

  const renderEnvButtons = (compactIconsOnly = false) => (
    <>
      <button
        type="button"
        onClick={() => setFreeRelaxMode((v) => !v)}
        aria-label="Chế độ thư giãn tự do không điểm"
        title="Chế độ tự do (không điểm / không giờ)"
        className={`inline-flex items-center justify-center gap-1 rounded-xl border min-h-[40px] min-w-[40px] px-2 text-[11px] font-bold transition-colors cursor-pointer shrink-0 ${
          freeRelaxMode
            ? 'bg-emerald-500 border-emerald-500 text-white'
            : subtleBtn
        }`}
      >
        <Feather className="h-4 w-4 shrink-0" />
        {!compactIconsOnly && <span>Tự do</span>}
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
        className={`inline-flex items-center justify-center rounded-xl border min-h-[38px] min-w-[34px] px-1.5 text-[11px] font-bold transition-colors cursor-pointer shrink-0 ${
          isAudioMuted
            ? 'bg-rose-100 border-rose-200 text-rose-700'
            : subtleBtn
        }`}
      >
        {isAudioMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
      </button>
      <button
        type="button"
        onClick={onToggleRain}
        aria-label="Bật/tắt tiếng mưa nền"
        title="Tiếng mưa nền"
        className={`inline-flex items-center justify-center gap-1 rounded-xl border min-h-[38px] min-w-[34px] px-1.5 text-[11px] font-bold transition-colors cursor-pointer shrink-0 ${
          isRainOn ? 'bg-sky-500 border-sky-500 text-white' : subtleBtn
        }`}
      >
        <CloudRain className="h-3.5 w-3.5 shrink-0" />
        {!compactIconsOnly && <span>Mưa</span>}
      </button>
      <button
        type="button"
        onClick={onTogglePad}
        aria-label="Bật/tắt chuông thiền Spa"
        title="Chuông thiền Spa"
        className={`inline-flex items-center justify-center gap-1 rounded-xl border min-h-[40px] min-w-[34px] px-1.5 text-[10.5px] font-bold transition-colors cursor-pointer shrink-0 ${
          isPadOn ? 'bg-emerald-500 border-emerald-500 text-white' : subtleBtn
        }`}
      >
        <Music className="h-3.5 w-3.5 shrink-0" />
        {!compactIconsOnly && <span>Thiền</span>}
      </button>
      <button
        type="button"
        onClick={() => onNavigate('chars')}
        aria-label="Đổi nhân vật"
        title="Đổi nhân vật"
        className={`inline-flex items-center justify-center gap-1 rounded-xl border min-h-[40px] min-w-[34px] px-1.5 text-[10.5px] font-bold transition-colors cursor-pointer shrink-0 ${subtleBtn}`}
      >
        <Users className="h-3.5 w-3.5 shrink-0" />
        {!compactIconsOnly && <span>NV</span>}
      </button>
    </>
  );

  const renderStepButtons = (vertical: boolean) =>
    SPA_STEPS.map((step) => {
      const pctStep = Math.round(stepProgress[step.id]);
      const active = activeStep === step.id;
      const done = pctStep >= 100;
      const unlocked = freeRelaxMode || isStepUnlocked(step.id, stepProgress);
      return (
        <button
          key={step.id}
          type="button"
          onClick={() => handleSelectStep(step.id)}
          disabled={timeLocked}
          aria-disabled={!unlocked || timeLocked}
          className={`inline-flex items-center gap-1 rounded-xl border font-bold transition-all min-w-0 disabled:opacity-55 disabled:cursor-not-allowed ${
            vertical
              ? 'w-full min-h-[40px] justify-between px-2 py-1 text-[10.5px] leading-tight shrink-0'
              : 'w-full min-h-[30px] justify-center px-1 text-[9.5px] leading-tight'
          } ${
            !unlocked
              ? isDarkTheme
                ? 'bg-slate-800/70 border-slate-700 text-slate-400 cursor-not-allowed'
                : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
              : active
                ? 'bg-pink-500 border-pink-500 text-white shadow-sm cursor-pointer'
                : done
                  ? isDarkTheme
                    ? 'bg-emerald-900/60 border-emerald-500/60 text-emerald-200 cursor-pointer'
                    : 'bg-emerald-50 border-emerald-300 text-emerald-800 cursor-pointer'
                  : `${subtleBtn} cursor-pointer`
          }`}
        >
          <span className="inline-flex items-center gap-1 min-w-0 text-left">
            {done ? (
              <Check className="h-3 w-3 shrink-0" />
            ) : !unlocked ? (
              <Lock className="h-3 w-3 shrink-0" />
            ) : (
              <span className="shrink-0">{step.index}.</span>
            )}
            <span className="break-words">{step.shortTitle}</span>
          </span>
          {vertical && (
            <span className="text-[9.5px] opacity-85 tabular-nums shrink-0">{pctStep}%</span>
          )}
        </button>
      );
    });

  return (
    <section
      className={`relative z-10 flex-1 w-full max-w-full min-w-0 min-h-0 overflow-hidden ${
        isDarkTheme ? 'bg-[#1c132e]' : 'bg-[#f7e7ef]'
      }`}
    >
      <div className="play-stage-layout">
        {/* ================= PORTRAIT TOP SLIM BAR (Outside Canvas) ================= */}
        <div
          className={`play-area-top border-b px-2.5 py-1 flex items-center gap-2 min-w-0 shrink-0 ${panelSurface}`}
        >
          <span className="text-[11px] font-extrabold truncate shrink-0 max-w-[36%]">
            {character.name}
          </span>
          {freeRelaxMode ? (
            <span className="text-[10px] font-bold text-emerald-600 truncate flex-1 text-right">
              Tự do · Không điểm / giờ
            </span>
          ) : (
            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              <div className="h-1.5 flex-1 min-w-[40px] overflow-hidden rounded-full bg-purple-200/70">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-pink-400 to-amber-300 transition-[width] duration-150"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="text-[10px] font-black tabular-nums shrink-0 whitespace-nowrap">
                {pct}% · {spotsCleared}/8
              </span>
            </div>
          )}
        </div>

        {/* ================= LANDSCAPE LEFT VERTICAL COLUMN (Outside Canvas) ================= */}
        <aside
          className={`play-area-left border-r p-1.5 gap-1.5 ${panelSurface}`}
          aria-label="Thanh bước chăm sóc và tiến độ"
        >
          <div className="rounded-2xl border border-purple-200/40 p-2 space-y-1">
            <div className="text-[11px] font-extrabold leading-tight break-words">
              Màn {state.sessionsCompleted + 1} · {character.name}
            </div>
            <div
              className={`text-[9.5px] font-semibold leading-tight break-words ${
                isDarkTheme ? 'text-pink-200' : 'text-pink-700'
              }`}
            >
              {moodText}
            </div>
            {freeRelaxMode ? (
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-1 text-[10px] font-bold text-emerald-800">
                Tự do · Không điểm
              </div>
            ) : (
              <div className="space-y-1 pt-0.5">
                <div className="h-2 w-full overflow-hidden rounded-full bg-purple-200/60">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-pink-400 to-amber-300 transition-[width] duration-150"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-bold tabular-nums">
                  <span>
                    {pct}% · {spotsCleared}/8
                  </span>
                  <span className={isDarkTheme ? 'text-amber-300' : 'text-pink-700'}>
                    +{sessionScore.toLocaleString('vi-VN')}
                  </span>
                </div>
                {showCombo && combo > 1 && (
                  <div className="text-[10px] font-black text-amber-600">Nhịp dịu ×{combo}</div>
                )}
              </div>
            )}
            <div className="flex items-center justify-center gap-[2px] h-3.5 pt-0.5" aria-hidden="true">
              {waveHeights.map((h, i) => (
                <div
                  key={i}
                  className="w-[3px] rounded-full bg-gradient-to-b from-pink-400 to-violet-400 transition-[height] duration-100"
                  style={{ height: `${Math.min(12, h)}px` }}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5" aria-label="4 bước chăm sóc">
            <div className="text-[10px] font-extrabold uppercase tracking-wide opacity-60 px-1">
              4 bước
            </div>
            {renderStepButtons(true)}
          </div>

          <div className="mt-auto grid grid-cols-2 gap-1.5 pt-2 border-t border-purple-200/40">
            {renderEnvButtons(false)}
          </div>
        </aside>

        {/* ================= CENTER DEDICATED 3D CHARACTER STAGE (UNOBSTRUCTED) ================= */}
        <div className="play-area-center">
          <div
            ref={mountRef}
            className="h-full w-full"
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
                  className="min-h-[42px] rounded-full bg-violet-600 px-5 py-2 text-sm font-bold text-white cursor-pointer"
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

          {/* Ephemeral locked-step notice at very top edge only when triggered */}
          {stepHintNotice && (
            <div className="pointer-events-none absolute top-2 inset-x-2 z-30 flex justify-center">
              <div className="max-w-full rounded-full bg-amber-50/95 border border-amber-300 px-3 py-1 text-[11px] font-bold text-amber-950 shadow-md text-center">
                {stepHintNotice}
              </div>
            </div>
          )}
        </div>

        {/* ================= RIGHT VERTICAL COLUMN (Landscape) / BOTTOM 1/3 DOCK (Portrait) ================= */}
        <aside
          className={`play-area-right border-t flex flex-col gap-1 p-1.5 md:p-2 ${
            dockCollapsed ? 'play-dock-collapsed' : ''
          } ${panelSurface}`}
          aria-label="Bảng dụng cụ và góc nhìn"
        >
          {/* Dock Header: Tab Switch + Portrait Secondary Env Icons + Collapse Handle */}
          <div className="flex items-center justify-between gap-1 shrink-0 min-w-0">
            <div className="flex items-center gap-1 min-w-0 flex-1 overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setDockCollapsed(false);
                  setDockTab('tools');
                }}
                className={`inline-flex items-center justify-center gap-1 rounded-xl px-2 min-h-[34px] text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  dockTab === 'tools' && !dockCollapsed ? 'bg-violet-600 text-white' : subtleBtn
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>Dụng cụ</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDockCollapsed(false);
                  setDockTab('scene');
                }}
                className={`inline-flex items-center justify-center gap-1 rounded-xl px-2 min-h-[34px] text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  dockTab === 'scene' && !dockCollapsed ? 'bg-violet-600 text-white' : subtleBtn
                }`}
              >
                <Camera className="h-3.5 w-3.5 shrink-0" />
                <span>Góc</span>
              </button>
              <div className="portrait-play-only items-center gap-0.5 shrink-0 min-w-0">
                {renderEnvButtons(true)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDockCollapsed((c) => !c)}
              aria-label={dockCollapsed ? 'Mở bảng dụng cụ' : 'Thu gọn bảng dụng cụ'}
              title={dockCollapsed ? 'Mở bảng' : 'Thu gọn'}
              className={`inline-flex items-center justify-center rounded-xl border min-h-[34px] min-w-[34px] px-1 text-[11px] font-bold cursor-pointer shrink-0 ${subtleBtn}`}
            >
              {dockCollapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          </div>

          {!dockCollapsed && (
            <>
              {/* Portrait-only compact 4-column step grid (zero horizontal swipe) */}
              <div className="portrait-play-grid grid-cols-4 gap-1 shrink-0 min-w-0">
                {renderStepButtons(false)}
              </div>

              {dockTab === 'tools' ? (
                <div className="flex flex-col gap-1 min-w-0">
                  {/* Compact 3-col x 2-row grid on portrait (no horizontal swipe); 2-col grid on landscape */}
                  <div className="portrait-play-grid grid-cols-3 gap-1 min-w-0">
                    {TOOLS.map((tool) => {
                      const active = activeTool === tool.id;
                      const recommended = currentStepCfg.recommendedTools.includes(tool.id);
                      const isFav = tool.id === character.favTool;
                      return (
                        <button
                          key={tool.id}
                          type="button"
                          disabled={timeLocked}
                          onClick={() => {
                            if (isSoloInputLocked()) return;
                            audioEngine.playChime('click');
                            setActiveTool(tool.id);
                          }}
                          title={isFav ? `Sở thích của ${character.name}` : tool.label}
                          className={`flex flex-col items-center justify-center rounded-xl border-2 min-w-0 min-h-[42px] px-1 py-0.5 text-[10px] font-bold leading-tight text-center transition-all cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                            active
                              ? 'bg-pink-50 border-pink-400 text-pink-900 shadow-sm'
                              : recommended
                                ? isDarkTheme
                                  ? 'bg-violet-800/80 border-amber-300/60 text-white'
                                  : 'bg-amber-50 border-amber-300 text-violet-950'
                                : isDarkTheme
                                  ? 'bg-violet-900/50 border-transparent text-violet-100'
                                  : 'bg-purple-50 border-transparent text-violet-900'
                          }`}
                        >
                          <span className="text-sm leading-none">
                            {tool.icon}
                            {isFav ? <span className="text-[9px] text-rose-500 ml-0.5">♥</span> : null}
                          </span>
                          <span className="mt-0.5 break-words">{tool.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Landscape vertical 2-col tool grid */}
                  <div className="hidden landscape-play-grid grid-cols-2 gap-1.5">
                    {TOOLS.map((tool) => {
                      const active = activeTool === tool.id;
                      const recommended = currentStepCfg.recommendedTools.includes(tool.id);
                      const isFav = tool.id === character.favTool;
                      return (
                        <button
                          key={tool.id}
                          type="button"
                          disabled={timeLocked}
                          onClick={() => {
                            if (isSoloInputLocked()) return;
                            audioEngine.playChime('click');
                            setActiveTool(tool.id);
                          }}
                          title={isFav ? `Sở thích của ${character.name}` : tool.label}
                          className={`flex flex-col items-center justify-center rounded-xl border-2 min-h-[48px] px-1 py-1 text-[9.5px] font-bold leading-tight text-center transition-all cursor-pointer ${
                            active
                              ? 'bg-pink-50 border-pink-400 text-pink-900 shadow-sm'
                              : recommended
                                ? isDarkTheme
                                  ? 'bg-violet-800/80 border-amber-300/60 text-white hover:bg-violet-700'
                                  : 'bg-amber-50 border-amber-300 text-violet-950 hover:bg-amber-100'
                                : isDarkTheme
                                  ? 'bg-violet-900/50 border-transparent text-violet-100 hover:bg-violet-800'
                                  : 'bg-purple-50 border-transparent text-violet-900 hover:bg-purple-100'
                          }`}
                        >
                          <span className="text-lg leading-none">
                            {tool.icon}
                            {isFav ? <span className="text-[9px] text-rose-500 ml-0.5">♥</span> : null}
                          </span>
                          <span className="mt-0.5 break-words">{tool.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Short guide — full readable wrap on desktop, compact 1-line toggle on portrait */}
                  <button
                    type="button"
                    onClick={() => setGuideExpanded((v) => !v)}
                    className={`w-full rounded-xl border px-2 py-1 min-h-[28px] text-left text-[9.5px] font-semibold cursor-pointer transition-colors ${
                      isDarkTheme
                        ? 'bg-sky-900/45 border-sky-700/50 text-sky-100'
                        : 'bg-sky-50 border-sky-200/80 text-sky-900'
                    }`}
                  >
                    <div className="flex items-start gap-1 min-w-0 leading-tight">
                      <span className="shrink-0">{STEP_TIPS[activeStep].icon}</span>
                      <span className="break-words">
                        {guideExpanded
                          ? `B${currentStepCfg.index}: ${currentStepCfg.hint} — ${STEP_TIPS[activeStep].text}`
                          : `B${currentStepCfg.index}: ${currentStepCfg.hint}`}
                      </span>
                      <span className="ml-auto shrink-0 text-[9px] opacity-70">
                        {guideExpanded ? '▲' : '▼'}
                      </span>
                    </div>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-1 text-[9px] min-w-0">
                  <div className="min-w-0">
                    <div className="font-bold opacity-65 mb-0.5 leading-tight">Góc máy</div>
                    <div className="grid grid-cols-1 gap-0.5">
                      {CAMERA_PRESETS.map((cam) => (
                        <button
                          key={cam.id}
                          type="button"
                          onClick={() => handleSelectCamera(cam.id)}
                          className={`min-h-[23px] whitespace-nowrap rounded-lg px-0.5 py-0.5 text-[8px] font-bold leading-tight cursor-pointer ${
                            cameraPreset === cam.id ? 'bg-pink-500 text-white' : subtleBtn
                          }`}
                        >
                          {cam.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="min-w-0">
                    <div className="font-bold opacity-65 mb-0.5 leading-tight">Ánh sáng</div>
                    <div className="grid grid-cols-2 gap-0.5">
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
                            className={`min-h-[23px] whitespace-nowrap rounded-lg px-0.5 py-0.5 text-[8px] font-bold leading-tight cursor-pointer ${
                              active ? 'bg-amber-400 text-amber-950' : subtleBtn
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="col-span-2 min-w-0">
                    <div className="font-bold opacity-65 mb-0.5 leading-tight">Nhân vật{isLocked ? ' (khóa trong trận)' : ''}</div>
                    <div className="grid grid-cols-5 gap-1">
                      {CHARACTERS.filter((c) => state.unlockedChars.includes(c.id)).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          disabled={isLocked || !onChangeCharacter}
                          onClick={() => { audioEngine.playChime('click'); onChangeCharacter?.(c.id); }}
                          className={`min-h-[24px] rounded-lg px-0.5 font-bold leading-tight cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${character.id === c.id ? 'bg-pink-500 text-white' : subtleBtn}`}
                        >
                          {c.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="col-span-2 min-w-0">
                    <div className="font-bold opacity-65 mb-0.5 leading-tight">Phong cách</div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'realistic', label: 'Người thật' },
                          { id: 'anime2d', label: 'Anime Nhật' },
                          { id: 'pixar3d', label: 'Pixar 3D' },
                        ] as const
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            audioEngine.playChime('click');
                            onChangeCharacterStyle(st.id);
                          }}
                          className={`min-h-[24px] rounded-lg px-1 font-bold leading-tight cursor-pointer ${
                            state.characterStyle === st.id ? 'bg-emerald-500 text-white' : subtleBtn
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="col-span-2 min-w-0">
                    <div className="font-bold opacity-65 mb-0.5 leading-tight">Biểu cảm</div>
                    <div className="portrait-play-grid grid-cols-6 gap-0.5">
                      {MOOD_PRESETS.slice(0, 6).map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={timeLocked}
                          aria-label={preset.shortLabel}
                          title={preset.shortLabel}
                          onClick={() => {
                            if (isSoloInputLocked()) return;
                            if (idleTimerRef.current !== null) {
                              window.clearTimeout(idleTimerRef.current);
                            }
                            triggerMood(preset.id, preset.pillText);
                            scheduleSadMood();
                          }}
                          className={`min-h-[26px] rounded-lg px-0.5 text-sm leading-none cursor-pointer disabled:opacity-55 ${
                            mood === preset.id ? 'bg-rose-500 text-white' : subtleBtn
                          }`}
                        >
                          {preset.emoji}
                        </button>
                      ))}
                    </div>
                    <div className="hidden landscape-play-grid grid-cols-2 gap-1">
                      {MOOD_PRESETS.slice(0, 6).map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={timeLocked}
                          onClick={() => {
                            if (isSoloInputLocked()) return;
                            if (idleTimerRef.current !== null) {
                              window.clearTimeout(idleTimerRef.current);
                            }
                            triggerMood(preset.id, preset.pillText);
                            scheduleSadMood();
                          }}
                          className={`min-h-[30px] rounded-lg px-1 py-0.5 text-[9.5px] font-bold leading-tight cursor-pointer disabled:opacity-55 ${
                            mood === preset.id ? 'bg-rose-500 text-white' : subtleBtn
                          }`}
                        >
                          {preset.emoji} {preset.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </aside>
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
