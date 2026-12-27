import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Users,
  Plus,
  LogIn,
  Bot,
  Play,
  Trophy,
  Copy,
  Check,
  WifiOff,
  RotateCcw,
  LogOut,
  Snowflake,
  Target,
} from 'lucide-react';
import { CHARACTERS, MOOD_PRESETS, SKILLS, TOOLS, TOOL_MAP } from '../data/gameData';
import {
  createRoom,
  fillRoomWithBots,
  finishRoomMatch,
  joinRoom,
  leaveRoom,
  removeBotsFromRoom,
  resetOwnMemberForMatch,
  sendSkillEffect,
  setMemberReady,
  startMatch,
  subscribeRoom,
  syncMemberProgress,
  triggerRematch,
  updateMemberDisplayName,
} from '../lib/multiplayerService';
import { audioEngine } from '../lib/audioEngine';
import {
  CharacterStyle,
  GameState,
  MoodId,
  RoomDoc,
  RoomEffect,
  RoomMember,
  ScreenId,
  SkillCardId,
  ToolId,
} from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';

interface MultiplayerScreenProps {
  state: GameState;
  userUid: string | null;
  userDisplayName: string | null;
  userPhotoUrl: string | null;
  isAnonymous?: boolean;
  onEnsureGuestSession: (displayName: string) => Promise<{
    uid: string;
    displayName: string;
    photoUrl: string;
  }>;
  onUpdateDisplayName: (displayName: string) => void;
  onRequestAuth: () => void;
  onFinishMultiplayer: (
    matchId: string,
    rank: number,
    score: number,
    challengeBonus: number
  ) => void;
  onNavigate: (screen: ScreenId) => void;
}

const RANK_REWARDS: Record<number, { coins: number; exp: number }> = {
  1: { coins: 180, exp: 110 },
  2: { coins: 120, exp: 80 },
  3: { coins: 80, exp: 55 },
  4: { coins: 50, exp: 40 },
};

const BLEMISH_POSITIONS: { x: number; y: number }[] = [
  { x: 34, y: 28 },
  { x: 64, y: 29 },
  { x: 28, y: 52 },
  { x: 72, y: 52 },
  { x: 36, y: 63 },
  { x: 64, y: 63 },
];

export const MultiplayerScreen: React.FC<MultiplayerScreenProps> = ({
  state,
  userUid,
  userDisplayName,
  userPhotoUrl,
  isAnonymous = false,
  onEnsureGuestSession,
  onUpdateDisplayName,
  onRequestAuth,
  onFinishMultiplayer,
  onNavigate,
}) => {
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [guestNameInput, setGuestNameInput] = useState(
    state.displayName && state.displayName !== 'Khách Spa'
      ? state.displayName
      : userDisplayName || ''
  );
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomDoc | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [effects, setEffects] = useState<RoomEffect[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // Local gameplay state for own spa bed
  const [activeTool, setActiveTool] = useState<ToolId>('foam');
  const [myProgress, setMyProgress] = useState(0);
  const [myScore, setMyScore] = useState(0);
  const [myCombo, setMyCombo] = useState(1);
  const [myMood, setMyMood] = useState<MoodId>('idle');
  const [clearedSpots, setClearedSpots] = useState<number[]>([]);
  const [challengeCount, setChallengeCount] = useState(0);
  const [challengeDone, setChallengeDone] = useState(false);
  const [timeLeft, setTimeLeft] = useState(75);
  const [skillCooldowns, setSkillCooldowns] = useState<Record<SkillCardId, number>>({
    speed: 0,
    precision: 0,
    combo: 0,
    slow: 0,
  });
  const [activeBuffs, setActiveBuffs] = useState<Record<string, number>>({});
  const [slowedUntilMs, setSlowedUntilMs] = useState(0);
  const [rewardedMatchKey, setRewardedMatchKey] = useState<string | null>(null);
  const [effectToast, setEffectToast] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokingRef = useRef(false);
  const lastSyncRef = useRef(0);
  const seenEffectsRef = useRef<Set<string>>(new Set());

  const myDisplayName = (
    state.displayName ||
    userDisplayName ||
    guestNameInput.trim() ||
    'Khách Spa'
  ).slice(0, 28);
  const isHost = Boolean(room && userUid && room.hostId === userUid);
  const myMember = useMemo(
    () => members.find((m) => m.memberId === userUid) || null,
    [members, userUid]
  );

  // Keep local guest name input aligned when profile displayName changes elsewhere
  useEffect(() => {
    if (!roomCode && state.displayName && state.displayName !== 'Khách Spa') {
      setGuestNameInput((prev) => (prev.trim() ? prev : state.displayName || ''));
    }
  }, [roomCode, state.displayName]);

  // If player renames while inside a room, sync the new name to the room member doc immediately
  useEffect(() => {
    if (!roomCode || !userUid || !myMember) return;
    const clean = myDisplayName.trim().slice(0, 28);
    if (!clean || myMember.displayName === clean) return;
    void updateMemberDisplayName(roomCode, userUid, clean).catch(() => {});
  }, [roomCode, userUid, myMember, myDisplayName]);

  // Real-time Firestore subscription
  useEffect(() => {
    if (!roomCode) return;
    const unsub = subscribeRoom(roomCode, {
      onRoom: setRoom,
      onMembers: setMembers,
      onEffects: setEffects,
    });
    return unsub;
  }, [roomCode]);

  // Listen for incoming skill sabotage effects
  useEffect(() => {
    if (!userUid || !effects.length) return;
    for (const fx of effects) {
      if (seenEffectsRef.current.has(fx.id)) continue;
      seenEffectsRef.current.add(fx.id);
      if (fx.targetId === userUid && fx.skillId === 'slow' && Date.now() - fx.createdAtMs < 8000) {
        setSlowedUntilMs(Date.now() + fx.durationMs);
        setEffectToast(`❄️ Bị ${fx.fromName} làm chậm ${Math.round(fx.durationMs / 1000)}s!`);
        window.setTimeout(() => setEffectToast(null), 2600);
      }
    }
  }, [effects, userUid]);

  // Reset own match state whenever a new match starts
  useEffect(() => {
    if (room?.status === 'playing' && roomCode && userUid) {
      setMyProgress(0);
      setMyScore(0);
      setMyCombo(1);
      setMyMood('idle');
      setClearedSpots([]);
      setChallengeCount(0);
      setChallengeDone(false);
      setSlowedUntilMs(0);
      setActiveBuffs({});
      setSkillCooldowns({ speed: 0, precision: 0, combo: 0, slow: 0 });
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx && canvasRef.current) {
        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
      void resetOwnMemberForMatch(roomCode, userUid);
    }
  }, [room?.status, room?.startedAtMs, roomCode, userUid]);

  // Countdown + Bot Simulation + Heartbeat
  useEffect(() => {
    if (!room || room.status !== 'playing' || !roomCode || !userUid) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      const rem = Math.max(0, Math.ceil((room.endsAtMs - now) / 1000));
      setTimeLeft(rem);

      // Tick cooldowns visually
      setSkillCooldowns((prev) => ({
        speed: Math.max(0, prev.speed - 1),
        precision: Math.max(0, prev.precision - 1),
        combo: Math.max(0, prev.combo - 1),
        slow: Math.max(0, prev.slow - 1),
      }));

      // Heartbeat so peers see we are online
      if (now - lastSyncRef.current > 4000) {
        lastSyncRef.current = now;
        void syncMemberProgress(roomCode, userUid, {
          progress: myProgress,
          score: myScore,
          combo: myCombo,
          spotsCleared: clearedSpots.length,
          mood: myMood,
          activeTool,
        });
      }

      // Host smoothly advances BOT beds every ~2s
      if (isHost && now % 2000 < 1050) {
        members
          .filter((m) => m.isBot && m.progress < 100)
          .forEach((bot) => {
            const slowed = bot.slowedUntilMs > now ? 0.4 : 1.0;
            const inc = (3.2 + Math.random() * 4.2) * slowed;
            const nextProg = Math.min(100, bot.progress + inc);
            const nextScore = bot.score + Math.round((28 + Math.random() * 24) * slowed);
            const moodPick: MoodId =
              nextProg >= 100 ? 'love' : Math.random() > 0.5 ? 'happy' : 'tickle';
            void syncMemberProgress(roomCode, bot.memberId, {
              progress: nextProg,
              score: nextScore,
              combo: Math.min(8, Math.max(1, Math.round(nextProg / 18))),
              spotsCleared: Math.min(6, Math.floor(nextProg / 16)),
              mood: moodPick,
              activeTool: TOOLS[Math.floor(Math.random() * TOOLS.length)].id,
              ...(nextProg >= 100 ? { finishedAtMs: now } : {}),
            });
          });
      }

      if (rem <= 0 && isHost) {
        void finishRoomMatch(roomCode);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [
    room,
    roomCode,
    userUid,
    isHost,
    members,
    myProgress,
    myScore,
    myCombo,
    clearedSpots.length,
    myMood,
    activeTool,
  ]);

  // Sorted Live Leaderboard
  const rankedMembers = useMemo(() => {
    return [...members].sort((a, b) => {
      if (b.progress !== a.progress) return b.progress - a.progress;
      return b.score - a.score;
    });
  }, [members]);

  // Grant rewards once when match finishes (idempotent via matchId on server)
  useEffect(() => {
    if (room?.status !== 'finished' || !userUid) return;
    const matchKey = `${room.roomCode}_${room.startedAtMs}`;
    if (rewardedMatchKey === matchKey) return;
    setRewardedMatchKey(matchKey);

    const rankIdx = rankedMembers.findIndex((m) => m.memberId === userUid);
    const rank = rankIdx >= 0 ? rankIdx + 1 : 4;
    const chBonus = challengeDone ? room.challenge.bonusCoins : 0;
    onFinishMultiplayer(matchKey, rank, myScore, chBonus);
    audioEngine.playChime(rank === 1 ? 'levelup' : 'complete');
  }, [room, userUid, rankedMembers, rewardedMatchKey, challengeDone, myScore, onFinishMultiplayer]);

  const resolveActiveName = () => {
    const raw =
      guestNameInput.trim() ||
      (state.displayName && state.displayName !== 'Khách Spa' ? state.displayName.trim() : '') ||
      userDisplayName?.trim() ||
      'Khách Spa';
    return raw.slice(0, 28);
  };

  const formatRealError = (err: unknown, fallback: string): string => {
    if (err && typeof err === 'object') {
      const code = (err as { code?: unknown }).code;
      const msg = (err as { message?: unknown }).message;
      if (typeof code === 'string' && typeof msg === 'string') {
        return `[${code}] ${msg}`;
      }
      if (typeof msg === 'string' && msg.trim()) {
        return msg;
      }
    }
    return fallback;
  };

  const handleCreateRoom = async () => {
    const cleanName = resolveActiveName();
    if (cleanName !== state.displayName) {
      onUpdateDisplayName(cleanName);
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const session = await onEnsureGuestSession(cleanName);
      const code = await createRoom(
        session.uid,
        cleanName,
        session.photoUrl || userPhotoUrl || '',
        state.selectedChar,
        state.characterStyle
      );
      setRoomCode(code);
    } catch (err) {
      setErrorMsg(formatRealError(err, 'Chưa thể tạo phòng online.'));
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCodeInput.trim()) {
      setErrorMsg('Vui lòng nhập mã phòng.');
      return;
    }
    const cleanName = resolveActiveName();
    if (cleanName !== state.displayName) {
      onUpdateDisplayName(cleanName);
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const session = await onEnsureGuestSession(cleanName);
      const joined = await joinRoom(
        joinCodeInput,
        session.uid,
        cleanName,
        session.photoUrl || userPhotoUrl || '',
        state.selectedChar,
        state.characterStyle
      );
      setRoomCode(joined.roomCode);
    } catch (err) {
      setErrorMsg(formatRealError(err, 'Không vào được phòng.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCode = () => {
    if (!roomCode) return;
    navigator.clipboard?.writeText(roomCode).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleLeave = async () => {
    if (roomCode && userUid) {
      await leaveRoom(roomCode, userUid);
    }
    setRoomCode(null);
    setRoom(null);
    setMembers([]);
    setEffects([]);
  };

  const pushProgressThrottled = useCallback(
    (nextProg: number, nextScore: number, nextCombo: number, spots: number, nextMood: MoodId) => {
      if (!roomCode || !userUid) return;
      const now = Date.now();
      if (nextProg < 100 && now - lastSyncRef.current < 1200) return;
      lastSyncRef.current = now;
      void syncMemberProgress(roomCode, userUid, {
        progress: nextProg,
        score: nextScore,
        combo: nextCombo,
        spotsCleared: spots,
        mood: nextMood,
        activeTool,
        ...(nextProg >= 100 ? { finishedAtMs: now } : {}),
      });
    },
    [roomCode, userUid, activeTool]
  );

  // Interactive stroke on own spa bed canvas
  const applyBedStroke = (clientX: number, clientY: number) => {
    if (!room || room.status !== 'playing' || myProgress >= 100) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * canvas.width;
    const py = ((clientY - rect.top) / rect.height) * canvas.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      if (activeTool === 'foam') {
        ctx.fillStyle = 'rgba(255,255,255,0.68)';
        ctx.beginPath();
        ctx.arc(px, py, 14, 0, Math.PI * 2);
        ctx.fill();
      } else if (activeTool === 'mist' || activeTool === 'roller') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.arc(px, py, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      } else if (activeTool === 'mask') {
        ctx.fillStyle = 'rgba(134,239,212,0.42)';
        ctx.beginPath();
        ctx.arc(px, py, 18, 0, Math.PI * 2);
        ctx.fill();
      } else if (activeTool === 'brush') {
        ctx.fillStyle = 'rgba(251,113,133,0.22)';
        ctx.beginPath();
        ctx.arc(px, py, 16, 0, Math.PI * 2);
        ctx.fill();
      } else if (activeTool === 'gloss') {
        ctx.fillStyle = 'rgba(255,190,210,0.45)';
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const now = Date.now();
    const speedMul = activeBuffs.speed > now ? 1.45 : 1.0;
    const slowMul = slowedUntilMs > now ? 0.55 : 1.0;
    const comboMul = activeBuffs.combo > now ? 2.0 : 1.0;

    const nextProg = Math.min(100, myProgress + 2.4 * speedMul * slowMul);
    const nextCombo = Math.min(10, myCombo + (Math.random() > 0.72 ? 1 : 0));
    const nextScore = myScore + Math.round(14 * nextCombo * comboMul * slowMul);
    const nextMood: MoodId =
      activeTool === 'tweezer'
        ? 'tickle'
        : activeTool === 'mist'
          ? 'surprised'
          : activeTool === 'roller'
            ? 'sleepy'
            : activeTool === 'gloss'
              ? 'love'
              : 'happy';

    setMyProgress(nextProg);
    setMyCombo(nextCombo);
    setMyScore(nextScore);
    setMyMood(nextMood);

    // Check challenge progress
    if (!challengeDone && room.challenge.targetTool === activeTool) {
      const nc = challengeCount + 1;
      setChallengeCount(nc);
      if (nc >= room.challenge.targetCount) {
        setChallengeDone(true);
        audioEngine.playChime('step');
        setEffectToast(`🎉 Hoàn thành thử thách! +${room.challenge.bonusCoins} Coin thưởng`);
        window.setTimeout(() => setEffectToast(null), 2600);
      }
    } else if (!challengeDone && room.challenge.targetTool === 'combo' && nextCombo >= room.challenge.targetCount) {
      setChallengeDone(true);
      audioEngine.playChime('step');
      setEffectToast(`🎉 Đạt chuỗi Combo! +${room.challenge.bonusCoins} Coin thưởng`);
      window.setTimeout(() => setEffectToast(null), 2600);
    }

    audioEngine.playTool(activeTool);
    pushProgressThrottled(nextProg, nextScore, nextCombo, clearedSpots.length, nextMood);

    if (nextProg >= 100 && roomCode && isHost) {
      const allDone = members.every((m) =>
        m.memberId === userUid ? true : m.progress >= 100
      );
      if (allDone) void finishRoomMatch(roomCode);
    }
  };

  const handlePopBlemish = (idx: number) => {
    if (!room || room.status !== 'playing' || clearedSpots.includes(idx)) return;
    const nextSpots = [...clearedSpots, idx];
    const now = Date.now();
    const precMul = activeBuffs.precision > now ? 1.5 : 1.0;
    const nextProg = Math.min(100, myProgress + 6.5 * precMul);
    const nextScore = myScore + Math.round(55 * myCombo * precMul);
    setClearedSpots(nextSpots);
    setMyProgress(nextProg);
    setMyScore(nextScore);
    setMyMood('tickle');
    audioEngine.playPop();

    if (!challengeDone && room.challenge.targetTool === 'extract') {
      if (nextSpots.length >= room.challenge.targetCount) {
        setChallengeDone(true);
        setEffectToast(`🎉 Hoàn thành thử thách gắp mụn! +${room.challenge.bonusCoins} Coin`);
        window.setTimeout(() => setEffectToast(null), 2600);
      }
    }

    pushProgressThrottled(nextProg, nextScore, myCombo, nextSpots.length, 'tickle');
  };

  const handleUseSkill = async (skillId: SkillCardId) => {
    if (!room || room.status !== 'playing' || !roomCode || !userUid) return;
    if (skillCooldowns[skillId] > 0) return;
    const def = SKILLS.find((s) => s.id === skillId)!;
    const hasSkillCard = state.ownedItems.some(
      (id) => (skillId === 'speed' && id === 'sk_speed') || (skillId === 'combo' && id === 'sk_combo')
    );
    const actualCd = hasSkillCard ? Math.max(8, def.cooldownSec - 4) : def.cooldownSec;

    setSkillCooldowns((prev) => ({ ...prev, [skillId]: actualCd }));
    const now = Date.now();
    audioEngine.playChime('reward');

    if (skillId === 'speed' || skillId === 'combo' || skillId === 'precision') {
      setActiveBuffs((prev) => ({ ...prev, [skillId]: now + def.durationSec * 1000 }));
      if (skillId === 'precision') {
        const nextUncleared = BLEMISH_POSITIONS.findIndex((_, idx) => !clearedSpots.includes(idx));
        if (nextUncleared >= 0) handlePopBlemish(nextUncleared);
      }
      setEffectToast(`${def.icon} Kích hoạt ${def.name} (${def.durationSec}s)!`);
      window.setTimeout(() => setEffectToast(null), 2000);
    } else if (skillId === 'slow') {
      // Target leading opponent
      const leader = rankedMembers.find((m) => m.memberId !== userUid);
      if (leader) {
        if (leader.isBot && isHost) {
          void syncMemberProgress(roomCode, leader.memberId, {
            progress: leader.progress,
            score: leader.score,
            combo: leader.combo,
            spotsCleared: leader.spotsCleared,
            mood: 'surprised',
            activeTool: leader.activeTool,
            slowedUntilMs: now + def.durationSec * 1000,
          });
        } else if (!leader.isBot) {
          await sendSkillEffect(
            roomCode,
            userUid,
            myDisplayName,
            leader.memberId,
            'slow',
            def.durationSec * 1000
          );
        }
        setEffectToast(`❄️ Đã làm chậm ${leader.displayName} ${def.durationSec}s!`);
        window.setTimeout(() => setEffectToast(null), 2200);
      }
    }
  };

  // ================= VIEW 1: ROOM ENTRY =================
  if (!roomCode || !room) {
    return (
      <section className="animate-screen-reveal relative z-10 flex-1 overflow-y-auto px-4 py-6 md:px-10 flex flex-col items-center justify-center">
        <div className="w-full max-w-[680px] rounded-3xl bg-white/92 border border-white p-6 md:p-8 shadow-[0_14px_38px_rgba(76,29,149,0.12)]">
          <div className="text-center mb-6">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500 to-violet-500 text-white shadow-md mb-3">
              <Users className="h-6 w-6" />
            </div>
            <h2
              className="text-3xl font-bold text-violet-950 mb-1"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Đấu Spa Online (4 người)
            </h2>
            <p className="text-sm text-slate-600">
              Đồng bộ thời gian thực qua Firebase Firestore · 4 giường spa · Thử thách ngẫu nhiên & Kỹ năng đối kháng
            </p>
          </div>

          <div className="mb-4 rounded-2xl border border-sky-200 bg-sky-50/90 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="guest-mp-name"
                className="text-xs font-extrabold text-sky-950"
              >
                Tên hiển thị của bạn {(!userUid || isAnonymous) && '(Chơi khách Online ngay)'}
              </label>
              {(!userUid || isAnonymous) && (
                <button
                  type="button"
                  onClick={onRequestAuth}
                  className="text-[11px] font-bold text-violet-700 hover:underline cursor-pointer"
                >
                  Đăng nhập Google / Email (tùy chọn)
                </button>
              )}
            </div>
            <input
              id="guest-mp-name"
              type="text"
              value={guestNameInput}
              onChange={(e) => setGuestNameInput(e.target.value)}
              onBlur={() => {
                const clean = guestNameInput.trim().slice(0, 28);
                if (clean && clean !== state.displayName) {
                  onUpdateDisplayName(clean);
                }
              }}
              maxLength={28}
              placeholder="Nhập tên của bạn (VD: Wi.Can)"
              className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-sm font-bold text-violet-950 focus:outline-none focus:ring-2 focus:ring-pink-400"
            />
            {(!userUid || isAnonymous) && (
              <p className="text-[11px] text-sky-800 leading-snug">
                Không cần tài khoản — bấm <strong>Tạo phòng mới</strong> hoặc <strong>Vào phòng</strong> để chơi Online thật ngay bằng phiên khách Firebase ẩn danh.
              </p>
            )}
          </div>

          {errorMsg && (
            <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-2 text-xs font-semibold text-rose-700 break-words">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
            <button
              type="button"
              disabled={busy}
              onClick={handleCreateRoom}
              className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-pink-500 to-violet-500 p-6 text-white shadow-md hover:-translate-y-0.5 transition-all cursor-pointer"
            >
              <Plus className="h-7 w-7" />
              <span className="text-base font-extrabold">Tạo phòng mới</span>
              <span className="text-[11px] opacity-90">Tối đa 4 người · Có thể thêm BOT</span>
            </button>

            <form
              onSubmit={handleJoinRoom}
              className="flex flex-col justify-between gap-3 rounded-2xl border-2 border-purple-100 bg-purple-50/60 p-5"
            >
              <div className="text-sm font-extrabold text-violet-950 flex items-center gap-1.5">
                <LogIn className="h-4 w-4 text-violet-600" />
                Vào phòng bằng mã
              </div>
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                maxLength={8}
                placeholder="VD: AB12CD"
                className="w-full rounded-xl border border-purple-200 bg-white px-3 py-2 text-center text-base font-black tracking-widest text-violet-950 uppercase focus:outline-none focus:ring-2 focus:ring-pink-400"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-full bg-violet-600 py-2 text-xs font-bold text-white hover:bg-violet-700 cursor-pointer"
              >
                Vào phòng
              </button>
            </form>
          </div>

          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-5 py-2 text-sm font-semibold text-violet-900 hover:bg-purple-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              Quay lại Trang chủ
            </button>
          </div>
        </div>
      </section>
    );
  }

  // ================= VIEW 2: LOBBY =================
  if (room.status === 'lobby') {
    const canStart = isHost && members.length >= 2;
    const hasBots = members.some((m) => m.isBot);

    return (
      <section className="animate-screen-reveal relative z-10 flex-1 overflow-y-auto px-4 py-5 md:px-10 flex flex-col items-center">
        <div className="w-full max-w-[920px] rounded-3xl bg-white/95 border border-white p-5 md:p-7 shadow-[0_14px_38px_rgba(76,29,149,0.12)]">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-4 border-b border-purple-100">
            <div>
              <div className="text-xs font-bold text-slate-500">Phòng chờ (Lobby)</div>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-2xl font-black tracking-widest text-violet-950">
                  {room.roomCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-violet-900 hover:bg-purple-200 cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Đã chép' : 'Sao chép mã'}
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {isHost && members.length < 4 && (
                <button
                  type="button"
                  onClick={() => fillRoomWithBots(room.roomCode, members)}
                  className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100 cursor-pointer"
                >
                  <Bot className="h-4 w-4" />
                  Lấp trống bằng BOT
                </button>
              )}
              {isHost && hasBots && (
                <button
                  type="button"
                  onClick={() => removeBotsFromRoom(room.roomCode, members)}
                  className="rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Gỡ BOT
                </button>
              )}
              <button
                type="button"
                onClick={handleLeave}
                className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                Rời phòng
              </button>
            </div>
          </div>

          {/* 4 Beds Slots */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
            {Array.from({ length: 4 }).map((_, idx) => {
              const m = members[idx];
              if (!m) {
                return (
                  <div
                    key={idx}
                    className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-purple-200 bg-purple-50/40 p-5 text-center min-h-[168px]"
                  >
                    <Users className="h-7 w-7 text-purple-300 mb-2" />
                    <div className="text-xs font-bold text-purple-400">
                      Giường {idx + 1} · Trống
                    </div>
                  </div>
                );
              }
              const ch = CHARACTERS.find((c) => c.id === m.charId) || CHARACTERS[0];
              return (
                <div
                  key={m.memberId}
                  className={`flex flex-col items-center rounded-2xl border-2 p-4 text-center ${
                    m.ready ? 'bg-emerald-50/70 border-emerald-300' : 'bg-white border-purple-100'
                  }`}
                >
                  <div className="h-16 w-16 rounded-2xl overflow-hidden border-2 border-white shadow-sm mb-2">
                    <CharacterAvatar character={ch} style={m.charStyle as CharacterStyle} />
                  </div>
                  <div className="text-xs font-extrabold text-violet-950 flex items-center gap-1">
                    <span className="truncate max-w-[120px]">{m.displayName}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap justify-center gap-1 text-[10px] font-bold">
                    {m.isBot && (
                      <span className="rounded-full bg-sky-200 px-2 py-0.5 text-sky-900">BOT</span>
                    )}
                    {m.memberId === room.hostId && (
                      <span className="rounded-full bg-amber-200 px-2 py-0.5 text-amber-950">
                        Chủ phòng
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 ${
                        m.ready ? 'bg-emerald-200 text-emerald-900' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {m.ready ? 'Sẵn sàng' : 'Chưa sẵn sàng'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            {!isHost && myMember && userUid && (
              <button
                type="button"
                onClick={() => setMemberReady(room.roomCode, userUid, !myMember.ready)}
                className={`rounded-full px-7 py-2.5 text-sm font-bold cursor-pointer ${
                  myMember.ready
                    ? 'bg-slate-200 text-slate-700'
                    : 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-md'
                }`}
              >
                {myMember.ready ? 'Hủy sẵn sàng' : 'Sẵn sàng'}
              </button>
            )}
            {isHost && (
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={() => startMatch(room.roomCode, members, 75)}
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-8 py-3 text-sm font-bold text-white shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Bắt đầu trận đấu ({members.length}/4)
                </button>
                {members.length < 2 && (
                  <span className="text-[11px] font-semibold text-amber-800">
                    Cần tối thiểu 2 người để bắt đầu (giường thiếu để trống, không tự thêm BOT)
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  // ================= VIEW 3: LIVE 4-BED ARENA =================
  const myChar = CHARACTERS.find((c) => c.id === state.selectedChar) || CHARACTERS[0];
  const isSlowed = slowedUntilMs > Date.now();

  return (
    <section className="relative z-10 flex-1 overflow-y-auto px-3 py-3 md:px-6 flex flex-col gap-3">
      {/* Effect toast */}
      {effectToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 rounded-full bg-violet-950 px-4 py-1.5 text-xs font-bold text-white shadow-lg">
          {effectToast}
        </div>
      )}

      {/* Top Match Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/95 border border-purple-100 px-4 py-2 shadow-sm">
        <div className="flex items-center gap-2 text-xs font-extrabold text-violet-950">
          <span className="rounded-full bg-pink-100 px-2.5 py-0.5 text-pink-800">
            Phòng {room.roomCode}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-900">
            <Target className="h-3.5 w-3.5" />
            {room.challenge.title} {challengeDone ? '✓ Xong' : ''}
          </span>
        </div>
        <div className="flex items-center gap-3 text-xs font-black tabular-nums">
          <span className={`${timeLeft <= 15 ? 'text-rose-600 animate-pulse' : 'text-violet-900'}`}>
            ⏱ {timeLeft}s
          </span>
          <button
            type="button"
            onClick={handleLeave}
            className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 cursor-pointer"
          >
            Rời
          </button>
        </div>
      </div>

      {/* Main 2-column Arena */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_0.65fr] gap-3 flex-1">
        {/* MY INTERACTIVE SPA BED */}
        <div className="rounded-3xl bg-white/95 border-2 border-pink-300 p-3 md:p-4 flex flex-col gap-2.5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-violet-950 flex items-center gap-1.5">
              Giường của bạn · {myChar.name}
              {isSlowed && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-200 px-2 py-0.5 text-[10px] text-sky-900">
                  <Snowflake className="h-3 w-3" /> Đang bị làm chậm
                </span>
              )}
            </span>
            <span className="text-pink-700 tabular-nums">
              {Math.round(myProgress)}% · {myScore.toLocaleString('vi-VN')} điểm (×{myCombo})
            </span>
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-purple-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-pink-400 to-amber-300 transition-[width] duration-150"
              style={{ width: `${Math.min(100, myProgress)}%` }}
            />
          </div>

          {/* Interactive Character Surface */}
          <div
            className={`relative mx-auto w-full max-w-[360px] aspect-square overflow-hidden rounded-3xl border-2 shadow-inner select-none touch-none ${
              isSlowed ? 'border-sky-400 ring-4 ring-sky-200' : 'border-pink-200'
            }`}
            onPointerDown={(e) => {
              strokingRef.current = true;
              applyBedStroke(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (strokingRef.current) applyBedStroke(e.clientX, e.clientY);
            }}
            onPointerUp={() => (strokingRef.current = false)}
            onPointerLeave={() => (strokingRef.current = false)}
          >
            <CharacterAvatar character={myChar} style={state.characterStyle} />
            <canvas
              ref={canvasRef}
              width={360}
              height={360}
              className="absolute inset-0 h-full w-full pointer-events-none"
            />
            {/* Clickable blemishes */}
            {BLEMISH_POSITIONS.map((pt, idx) =>
              clearedSpots.includes(idx) ? null : (
                <button
                  key={idx}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handlePopBlemish(idx);
                  }}
                  aria-label="Gắp mụn"
                  style={{ left: `${pt.x}%`, top: `${pt.y}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 h-4 w-4 rounded-full bg-rose-400/90 border border-white shadow-sm hover:scale-125 transition-transform cursor-pointer"
                />
              )
            )}
            {/* Mood badge */}
            <div className="pointer-events-none absolute top-2 left-2 rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-bold text-violet-950 shadow-sm">
              {MOOD_PRESETS.find((mp) => mp.id === myMood)?.emoji || '😌'}{' '}
              {MOOD_PRESETS.find((mp) => mp.id === myMood)?.shortLabel}
            </div>
          </div>

          {/* Tools Row */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {TOOLS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTool(t.id)}
                className={`inline-flex items-center gap-1 rounded-xl border-2 px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTool === t.id
                    ? 'bg-pink-50 border-pink-400 text-pink-900'
                    : 'bg-purple-50/70 border-transparent text-violet-900 hover:bg-purple-100'
                }`}
              >
                <span>{t.icon}</span>
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          {/* 4 Skills with Cooldowns */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {SKILLS.map((sk) => {
              const cd = skillCooldowns[sk.id];
              return (
                <button
                  key={sk.id}
                  type="button"
                  disabled={cd > 0 || room.status !== 'playing'}
                  onClick={() => handleUseSkill(sk.id)}
                  className={`rounded-xl px-2.5 py-2 text-left text-white shadow-sm transition-all cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed bg-gradient-to-r ${sk.color}`}
                >
                  <div className="flex items-center justify-between text-xs font-extrabold">
                    <span>
                      {sk.icon} {sk.name}
                    </span>
                    {cd > 0 && <span className="tabular-nums">{cd}s</span>}
                  </div>
                  <div className="text-[10px] opacity-90 leading-tight mt-0.5 line-clamp-1">
                    {cd > 0 ? 'Đang hồi chiêu' : sk.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* LIVE ALL 4 BEDS + RANKING */}
        <div className="flex flex-col gap-2.5">
          <div className="rounded-3xl bg-white/95 border border-purple-100 p-3.5 shadow-sm flex-1">
            <div className="text-xs font-extrabold text-violet-950 mb-2.5 flex items-center justify-between gap-1.5">
              <span className="flex items-center gap-1.5">
                <Trophy className="h-4 w-4 text-amber-500" />
                Cả 4 giường đấu trực tiếp
              </span>
              <span className="text-[10px] font-bold text-slate-500 tabular-nums">
                {members.length}/4 người
              </span>
            </div>
            <div className="space-y-2.5">
              {Array.from({ length: 4 }).map((_, slotIdx) => {
                const m = rankedMembers[slotIdx];
                if (!m) {
                  return (
                    <div
                      key={`empty_${slotIdx}`}
                      className="rounded-2xl border-2 border-dashed border-purple-200/90 bg-purple-50/40 p-3 flex items-center gap-2.5 text-purple-400"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-purple-100 text-[11px] font-black text-purple-400 tabular-nums">
                        {slotIdx + 1}
                      </span>
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-dashed border-purple-200 bg-white/70">
                        <Users className="h-4 w-4 text-purple-300" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-purple-500">
                          Giường {slotIdx + 1} · Giường trống
                        </div>
                        <div className="text-[10px] text-purple-400">
                          Không có người chơi / bot
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-purple-300">Trống</span>
                    </div>
                  );
                }

                const ch = CHARACTERS.find((c) => c.id === m.charId) || CHARACTERS[0];
                const isMe = m.memberId === userUid;
                const stale = !m.isBot && Date.now() - m.lastHeartbeatMs > 12000;
                const mpEmoji = MOOD_PRESETS.find((x) => x.id === m.mood)?.emoji || '😌';
                return (
                  <div
                    key={m.memberId}
                    className={`rounded-2xl border p-2.5 ${
                      isMe ? 'bg-pink-50 border-pink-300' : 'bg-purple-50/40 border-purple-100'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 mb-1.5">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-600 text-[11px] font-black text-white tabular-nums">
                        {slotIdx + 1}
                      </span>
                      <div className="h-10 w-10 rounded-xl overflow-hidden border border-white shrink-0">
                        <CharacterAvatar character={ch} style={m.charStyle as CharacterStyle} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-extrabold text-violet-950 truncate flex items-center gap-1">
                          <span>{m.displayName}</span>
                          {m.isBot && (
                            <span className="rounded bg-sky-200 px-1.5 text-[9px] text-sky-900">
                              BOT
                            </span>
                          )}
                          {stale && (
                            <span className="inline-flex items-center text-rose-500" title="Mất kết nối">
                              <WifiOff className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 tabular-nums">
                          {mpEmoji} · {TOOL_MAP[m.activeTool]?.icon || '🫧'} ·{' '}
                          {m.score.toLocaleString('vi-VN')}đ
                        </div>
                      </div>
                      <span className="text-xs font-black text-pink-700 tabular-nums">
                        {Math.round(m.progress)}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-400 to-pink-400 transition-[width] duration-200"
                        style={{ width: `${Math.min(100, m.progress)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Match Results Modal */}
      {room.status === 'finished' && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-violet-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-purple-100 text-center">
            <Trophy className="h-10 w-10 text-amber-500 mx-auto mb-2" />
            <h3 className="text-2xl font-black text-violet-950 mb-1">Kết quả trận đấu!</h3>
            <p className="text-xs text-slate-500 mb-4">
              {challengeDone
                ? `Bạn đã hoàn thành thử thách (+${room.challenge.bonusCoins} Coin thưởng thêm)`
                : 'Thưởng Coin & XP đã được cộng theo thứ hạng.'}
            </p>
            <div className="space-y-2 mb-5 text-left">
              {rankedMembers.map((m, idx) => {
                const rw = RANK_REWARDS[idx + 1] || RANK_REWARDS[4];
                return (
                  <div
                    key={m.memberId}
                    className={`flex items-center justify-between rounded-xl px-3.5 py-2 text-xs font-bold ${
                      m.memberId === userUid
                        ? 'bg-pink-50 border border-pink-300 text-violet-950'
                        : 'bg-purple-50/50 text-slate-700'
                    }`}
                  >
                    <span>
                      #{idx + 1} · {m.displayName} {m.isBot ? '(BOT)' : ''}
                    </span>
                    <span className="tabular-nums text-amber-700">
                      {m.score.toLocaleString('vi-VN')}đ · +{rw.coins} Coin
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-center gap-2.5">
              {isHost && (
                <button
                  type="button"
                  onClick={() => triggerRematch(room.roomCode, room.rematchCount, members)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-5 py-2.5 text-xs font-bold text-white cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" />
                  Chơi lại (Rematch)
                </button>
              )}
              <button
                type="button"
                onClick={handleLeave}
                className="rounded-full border border-purple-200 bg-white px-5 py-2.5 text-xs font-bold text-violet-900 cursor-pointer"
              >
                Rời phòng
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
