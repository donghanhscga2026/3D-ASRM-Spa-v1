import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Users,
  Plus,
  LogIn,
  Play,
  Trophy,
  Copy,
  Check,
  Link2,
  Sun,
  WifiOff,
  RotateCcw,
  LogOut,
  Snowflake,
  Target,
  AlertCircle,
  Coins,
  Sparkles,
} from 'lucide-react';
import { CHARACTERS, MOOD_PRESETS, SKILLS, TOOLS, TOOL_MAP } from '../data/gameData';
import {
  CHEER_PHRASES,
  filterSafeDisplayName,
  getPositiveRankPraise,
  getTodayLesson,
  getTodayTheme,
  SAFE_SUGGESTED_NAMES,
} from '../data/education';
import {
  createRoom,
  deleteRoom,
  finishRoomMatch,
  joinRoom,
  leaveRoom,
  leaveRoomSafely,
  markHostLeftRoom,
  resetOwnMemberForMatch,
  sendMemberCheer,
  sendMemberHeartbeat,
  sendSkillEffect,
  setMemberReady,
  setMemberRematchVote,
  startMatch,
  subscribeRoom,
  syncMemberProgress,
  triggerRematch,
  updateMemberDisplayName,
} from '../lib/multiplayerService';
import { audioEngine } from '../lib/audioEngine';
import { copyTextFallback } from '../lib/beforeAfterImage';
import {
  CharacterStyle,
  GameState,
  MoodId,
  MultiplayerRewardSummary,
  RoomDoc,
  RoomEffect,
  RoomMember,
  ScreenId,
  SkillCardId,
  ToolId,
} from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';
import { SignInInviteCard } from './SignInInviteCard';
import { BeforeAfterCard } from './BeforeAfterCard';

interface MultiplayerScreenProps {
  state: GameState;
  userUid: string | null;
  userDisplayName: string | null;
  userPhotoUrl: string | null;
  isPermanentAccount?: boolean;
  isAnonymous?: boolean;
  showSignInInvite?: boolean;
  isCloudBusy?: boolean;
  initialJoinCode?: string | null;
  initialRoomCodeError?: string | null;
  onConsumeInitialJoinCode?: () => void;
  onGoogleSignIn?: () => void;
  onDismissSignInInvite?: () => void;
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
  ) => Promise<MultiplayerRewardSummary>;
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

const RANKING_RULE_TEXT =
  'Xếp hạng theo Điểm — % hoàn thành chỉ dùng khi bằng điểm';
const HEARTBEAT_INTERVAL_MS = 2500;
const STALE_LOBBY_MS = 8500;
const HOST_GONE_MS = 10500;
const PROGRESS_SYNC_THROTTLE_MS = 350;

interface FrozenMatchResults {
  matchKey: string;
  roomCode: string;
  startedAtMs: number;
  rematchCount: number;
  challenge: RoomDoc['challenge'];
  hostId: string;
  hostLeft: boolean;
  roomClosed: boolean;
  rankedMembers: RoomMember[];
  myChallengeDone: boolean;
  myFinalScore: number;
  myFinalProgress: number;
}

function sortMembersByRank(list: RoomMember[]): RoomMember[] {
  return [...list].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.progress !== a.progress) return b.progress - a.progress;
    const finA = a.finishedAtMs || Number.MAX_SAFE_INTEGER;
    const finB = b.finishedAtMs || Number.MAX_SAFE_INTEGER;
    if (finA !== finB) return finA - finB;
    return a.memberId.localeCompare(b.memberId);
  });
}

export const MultiplayerScreen: React.FC<MultiplayerScreenProps> = ({
  state,
  userUid,
  userDisplayName,
  userPhotoUrl,
  isPermanentAccount = false,
  isAnonymous = false,
  showSignInInvite = false,
  isCloudBusy = false,
  initialJoinCode = null,
  initialRoomCodeError = null,
  onConsumeInitialJoinCode,
  onGoogleSignIn,
  onDismissSignInInvite,
  onEnsureGuestSession,
  onUpdateDisplayName,
  onRequestAuth,
  onFinishMultiplayer,
  onNavigate,
}) => {
  const isGuestView = !isPermanentAccount && (!userUid || isAnonymous);
  const [joinCodeInput, setJoinCodeInput] = useState(initialJoinCode || '');
  const [inviteNotice, setInviteNotice] = useState<string | null>(
    initialJoinCode
      ? `Đã điền sẵn mã phòng ${initialJoinCode} từ link mời — hãy kiểm tra tên của bạn rồi bấm "Vào phòng" nhé!`
      : null
  );
  const [guestNameInput, setGuestNameInput] = useState(
    state.displayName && state.displayName !== 'Khách Spa'
      ? state.displayName
      : userDisplayName || ''
  );
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomDoc | null>(null);
  const [roomDeletedNotice, setRoomDeletedNotice] = useState<string | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [effects, setEffects] = useState<RoomEffect[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialRoomCodeError || null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [rematchNotice, setRematchNotice] = useState<string | null>(null);
  const [rematchBusy, setRematchBusy] = useState(false);

  const todayTheme = useMemo(() => getTodayTheme(), []);
  const todayLesson = useMemo(() => getTodayLesson(), []);

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCodeInput(initialJoinCode);
      setInviteNotice(
        `Đã điền sẵn mã phòng ${initialJoinCode} từ link mời — hãy kiểm tra tên của bạn rồi bấm "Vào phòng" nhé!`
      );
      setErrorMsg(null);
      onConsumeInitialJoinCode?.();
    } else if (initialRoomCodeError) {
      setErrorMsg(initialRoomCodeError);
      onConsumeInitialJoinCode?.();
    }
  }, [initialJoinCode, initialRoomCodeError, onConsumeInitialJoinCode]);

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
  const [rewardSummary, setRewardSummary] = useState<MultiplayerRewardSummary | null>(null);
  const [rewardLoading, setRewardLoading] = useState(false);
  const [effectToast, setEffectToast] = useState<string | null>(null);
  const [frozenResults, setFrozenResults] = useState<FrozenMatchResults | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokingRef = useRef(false);
  const lastSyncRef = useRef(0);
  const trailingSyncTimerRef = useRef<number | null>(null);
  const rewardTimerRef = useRef<number | null>(null);
  const rewardedMatchKeyRef = useRef<string | null>(null);
  const seenEffectsRef = useRef<Set<string>>(new Set());
  const seenCheersRef = useRef<Map<string, number>>(new Map());
  const seenRoomOnceRef = useRef(false);
  const highWaterRef = useRef<Map<string, { score: number; progress: number }>>(new Map());
  const prevMatchKeyRef = useRef<string | null>(null);
  const prevPeerNamesRef = useRef<Map<string, string>>(new Map());
  const rematchTriggeredKeyRef = useRef<string | null>(null);
  const lastBotTickRef = useRef(0);
  const challengeCountRef = useRef(0);
  const challengeDoneRef = useRef(false);
  const lastRoomRef = useRef<RoomDoc | null>(null);
  const lastMembersRef = useRef<RoomMember[]>([]);
  const frozenResultsRef = useRef<FrozenMatchResults | null>(null);
  const isLeavingSelfRef = useRef(false);
  const departedMembersRef = useRef<Map<string, RoomMember>>(new Map());
  const lastLivePayloadRef = useRef<{
    progress: number;
    score: number;
    combo: number;
    spotsCleared: number;
    mood: MoodId;
    activeTool: ToolId;
  }>({
    progress: 0,
    score: 0,
    combo: 1,
    spotsCleared: 0,
    mood: 'idle',
    activeTool: 'foam',
  });

  const myDisplayName = (
    state.displayName ||
    userDisplayName ||
    guestNameInput.trim() ||
    'Khách Spa'
  ).slice(0, 28);
  const isHost = Boolean(
    userUid && ((room && room.hostId === userUid) || (frozenResults && frozenResults.hostId === userUid))
  );
  const myMember = useMemo(
    () => members.find((m) => m.memberId === userUid) || null,
    [members, userUid]
  );

  // Mirror latest room, members, and frozenResults into refs for callbacks/listeners
  useEffect(() => {
    lastRoomRef.current = room;
  }, [room]);

  useEffect(() => {
    lastMembersRef.current = members;
  }, [members]);

  useEffect(() => {
    frozenResultsRef.current = frozenResults;
  }, [frozenResults]);

  // Helper: build/merge a local frozen results snapshot that survives host departure or room close
  const captureOrMergeFrozenResults = useCallback(
    (
      baseRoom: RoomDoc,
      memberList: RoomMember[],
      opts?: { hostLeft?: boolean; roomClosed?: boolean }
    ) => {
      const matchKey = `${baseRoom.roomCode}_${baseRoom.startedAtMs}`;
      const hw = highWaterRef.current;
      const liveSelf = lastLivePayloadRef.current;
      const mergedMap = new Map<string, RoomMember>();

      // Seed with previously captured snapshot for the same match so departing players stay ranked
      const existing = frozenResultsRef.current;
      if (existing && existing.matchKey === matchKey) {
        for (const m of existing.rankedMembers) {
          mergedMap.set(m.memberId, m);
        }
      }

      // Seed with known departed members from this match
      for (const [id, dm] of departedMembersRef.current.entries()) {
        if (!mergedMap.has(id)) {
          mergedMap.set(id, dm);
        }
      }

      // Merge current live member docs (taking max score/progress so late flushes update cleanly)
      for (const m of memberList) {
        const prev = mergedMap.get(m.memberId);
        const hwEntry = hw.get(m.memberId);
        const isMe = m.memberId === userUid;
        const bestScore = Math.max(
          m.score,
          prev?.score ?? 0,
          hwEntry?.score ?? 0,
          isMe ? liveSelf.score : 0
        );
        const bestProg = Math.max(
          m.progress,
          prev?.progress ?? 0,
          hwEntry?.progress ?? 0,
          isMe ? liveSelf.progress : 0
        );
        const bestFin =
          m.finishedAtMs && prev?.finishedAtMs
            ? Math.min(m.finishedAtMs, prev.finishedAtMs)
            : m.finishedAtMs || prev?.finishedAtMs || 0;
        mergedMap.set(m.memberId, {
          ...prev,
          ...m,
          score: bestScore,
          progress: bestProg,
          combo: Math.max(m.combo, prev?.combo ?? 1, isMe ? liveSelf.combo : 1),
          spotsCleared: Math.max(
            m.spotsCleared,
            prev?.spotsCleared ?? 0,
            isMe ? liveSelf.spotsCleared : 0
          ),
          finishedAtMs: bestFin,
        });
      }

      // Guarantee current player is ALWAYS present even if their member doc wasn't returned yet
      if (userUid && !mergedMap.has(userUid)) {
        const hwSelf = hw.get(userUid);
        mergedMap.set(userUid, {
          memberId: userUid,
          displayName: myDisplayName,
          avatarUrl: userPhotoUrl || '',
          charId: state.selectedChar,
          charStyle: state.characterStyle,
          isBot: false,
          ready: true,
          progress: Math.max(hwSelf?.progress ?? 0, liveSelf.progress),
          score: Math.max(hwSelf?.score ?? 0, liveSelf.score),
          combo: liveSelf.combo,
          spotsCleared: liveSelf.spotsCleared,
          mood: liveSelf.mood,
          activeTool: liveSelf.activeTool,
          slowedUntilMs: 0,
          lastHeartbeatMs: Date.now(),
          finishedAtMs: liveSelf.progress >= 100 ? Date.now() : 0,
          rank: 0,
          rematchVote: 'none',
        });
      } else if (userUid) {
        // Ensure own local live score/progress is reflected even before Firestore flush finishes
        const curSelf = mergedMap.get(userUid)!;
        const hwSelf = hw.get(userUid);
        mergedMap.set(userUid, {
          ...curSelf,
          score: Math.max(curSelf.score, hwSelf?.score ?? 0, liveSelf.score),
          progress: Math.max(curSelf.progress, hwSelf?.progress ?? 0, liveSelf.progress),
          combo: Math.max(curSelf.combo, liveSelf.combo),
          spotsCleared: Math.max(curSelf.spotsCleared, liveSelf.spotsCleared),
        });
      }

      const nextRanked = sortMembersByRank(Array.from(mergedMap.values()));
      for (const m of nextRanked) {
        departedMembersRef.current.set(m.memberId, m);
      }

      const selfFinal = nextRanked.find((m) => m.memberId === userUid);
      const nextFrozen: FrozenMatchResults = {
        matchKey,
        roomCode: baseRoom.roomCode,
        startedAtMs: baseRoom.startedAtMs,
        rematchCount: baseRoom.rematchCount,
        challenge: baseRoom.challenge,
        hostId: baseRoom.hostId,
        hostLeft: Boolean(
          opts?.hostLeft ||
            baseRoom.hostLeft ||
            (existing?.matchKey === matchKey && existing.hostLeft)
        ),
        roomClosed: Boolean(
          opts?.roomClosed || (existing?.matchKey === matchKey && existing.roomClosed)
        ),
        rankedMembers: nextRanked,
        myChallengeDone:
          challengeDoneRef.current ||
          Boolean(existing?.matchKey === matchKey && existing.myChallengeDone),
        myFinalScore: Math.max(
          selfFinal?.score ?? 0,
          liveSelf.score,
          existing?.matchKey === matchKey ? existing.myFinalScore : 0
        ),
        myFinalProgress: Math.max(
          selfFinal?.progress ?? 0,
          liveSelf.progress,
          existing?.matchKey === matchKey ? existing.myFinalProgress : 0
        ),
      };

      frozenResultsRef.current = nextFrozen;
      setFrozenResults(nextFrozen);
      return nextFrozen;
    },
    [userUid, myDisplayName, userPhotoUrl, state.selectedChar, state.characterStyle]
  );

  // Keep local ref synced with latest own match stats for immediate/trailing flushes
  useEffect(() => {
    lastLivePayloadRef.current = {
      progress: myProgress,
      score: myScore,
      combo: myCombo,
      spotsCleared: clearedSpots.length,
      mood: myMood,
      activeTool,
    };
  }, [myProgress, myScore, myCombo, clearedSpots.length, myMood, activeTool]);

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

  // Real-time clock tick every 1s for accurate disconnect/staleness detection
  useEffect(() => {
    if (!roomCode) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [roomCode]);

  // Real-time Firestore subscription (NEVER wipes match results if host leaves or closes room!)
  useEffect(() => {
    if (!roomCode) return;
    seenRoomOnceRef.current = false;
    setRoomDeletedNotice(null);
    const unsub = subscribeRoom(roomCode, {
      onRoom: (nextRoom) => {
        if (nextRoom) {
          seenRoomOnceRef.current = true;
          lastRoomRef.current = nextRoom;
          setRoom(nextRoom);
          if (nextRoom.status === 'finished') {
            captureOrMergeFrozenResults(nextRoom, lastMembersRef.current, {
              hostLeft: Boolean(nextRoom.hostLeft),
              roomClosed: false,
            });
          } else if (nextRoom.hostLeft && frozenResultsRef.current) {
            setFrozenResults((prev) => (prev ? { ...prev, hostLeft: true } : prev));
          }
        } else if (seenRoomOnceRef.current) {
          if (isLeavingSelfRef.current) return;
          const prevRoom = lastRoomRef.current;
          const existingFrozen = frozenResultsRef.current;
          if (existingFrozen) {
            // Keep results screen visible locally until player dismisses it
            const nextFrozen: FrozenMatchResults = {
              ...existingFrozen,
              hostLeft: true,
              roomClosed: true,
            };
            frozenResultsRef.current = nextFrozen;
            setFrozenResults(nextFrozen);
            setRoom(null);
            return;
          }
          if (prevRoom && (prevRoom.status === 'finished' || prevRoom.status === 'playing')) {
            // Host deleted/closed room right around match end: freeze results instead of kicking back!
            captureOrMergeFrozenResults(prevRoom, lastMembersRef.current, {
              hostLeft: true,
              roomClosed: true,
            });
            setRoom(null);
            return;
          }
          setRoom(null);
          setRoomDeletedNotice('Chủ phòng đã rời phòng — phòng đã đóng.');
        }
      },
      onMembers: (nextMembers) => {
        lastMembersRef.current = nextMembers;
        setMembers(nextMembers);
        const curRoom = lastRoomRef.current;
        if (curRoom?.status === 'finished') {
          captureOrMergeFrozenResults(curRoom, nextMembers, {
            hostLeft: Boolean(curRoom.hostLeft),
            roomClosed: false,
          });
        }
      },
      onEffects: setEffects,
    });
    return unsub;
  }, [roomCode, captureOrMergeFrozenResults]);

  // Heartbeat in lobby, playing, and finished so disconnect/closed tab is caught within seconds
  useEffect(() => {
    if (!roomCode || !userUid || !room) return;
    void sendMemberHeartbeat(roomCode, userUid);
    const hb = window.setInterval(() => {
      void sendMemberHeartbeat(roomCode, userUid);
    }, HEARTBEAT_INTERVAL_MS);
    return () => window.clearInterval(hb);
  }, [roomCode, userUid, room?.status]);

  // Best-effort cleanup when user closes tab/window (NEVER delete room in playing/finished!)
  useEffect(() => {
    if (!roomCode || !userUid) return;
    const handleUnload = () => {
      const curStatus = lastRoomRef.current?.status;
      if (isHost && curStatus === 'lobby') {
        void deleteRoom(roomCode);
      } else if (isHost && (curStatus === 'finished' || curStatus === 'playing' || frozenResultsRef.current)) {
        void markHostLeftRoom(roomCode, curStatus === 'playing' ? 'playing' : 'finished');
      }
      void leaveRoom(roomCode, userUid);
    };
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [roomCode, userUid, isHost]);

  // Track peers leaving or declining rematch for clear Vietnamese notices
  useEffect(() => {
    if (!roomCode || !room) {
      prevPeerNamesRef.current.clear();
      return;
    }
    const nextMap = new Map<string, string>();
    for (const m of members) {
      if (m.memberId !== userUid) {
        nextMap.set(m.memberId, m.displayName);
      }
    }
    if (room.status === 'finished') {
      const declined = members.find(
        (m) => m.memberId !== userUid && !m.isBot && m.rematchVote === 'no'
      );
      if (declined) {
        setRematchNotice(`${declined.displayName} đã từ chối đấu lại.`);
      } else {
        for (const [prevId, prevName] of prevPeerNamesRef.current.entries()) {
          if (!nextMap.has(prevId)) {
            setRematchNotice(`${prevName} đã rời phòng.`);
            break;
          }
        }
      }
    }
    prevPeerNamesRef.current = nextMap;
  }, [roomCode, room, members, userUid]);

  // Show gentle preset encouragement cheers from friends (no free-text chat!)
  useEffect(() => {
    if (!members.length) return;
    for (const m of members) {
      if (!m.cheerText || !m.cheerAtMs) continue;
      const lastSeen = seenCheersRef.current.get(m.memberId) || 0;
      if (m.cheerAtMs <= lastSeen) continue;
      seenCheersRef.current.set(m.memberId, m.cheerAtMs);
      if (m.memberId !== userUid && Date.now() - m.cheerAtMs < 10000) {
        setEffectToast(`${m.displayName}: ${m.cheerText}`);
        window.setTimeout(() => setEffectToast(null), 2600);
      }
    }
  }, [members, userUid]);

  // Listen for incoming skill effects
  useEffect(() => {
    if (!userUid || !effects.length) return;
    for (const fx of effects) {
      if (seenEffectsRef.current.has(fx.id)) continue;
      seenEffectsRef.current.add(fx.id);
      if (fx.targetId === userUid && fx.skillId === 'slow' && Date.now() - fx.createdAtMs < 8000) {
        setSlowedUntilMs(Date.now() + fx.durationMs);
        setEffectToast(`❄️ ${fx.fromName} gửi làn gió dịu ${Math.round(fx.durationMs / 1000)}s!`);
        window.setTimeout(() => setEffectToast(null), 2600);
      }
    }
  }, [effects, userUid]);

  // Reset own match state & monotonic high-water mark whenever a new match starts
  useEffect(() => {
    if (!room) return;
    const matchKey = `${room.roomCode}_${room.startedAtMs}`;
    if (room.status === 'lobby') {
      const existingFrozen = frozenResultsRef.current;
      // Only clear frozen results if returning to lobby for a rematch (rematchCount incremented) or no match finished
      if (!existingFrozen || room.rematchCount > existingFrozen.rematchCount) {
        frozenResultsRef.current = null;
        setFrozenResults(null);
        departedMembersRef.current.clear();
        if (rewardTimerRef.current !== null) {
          window.clearTimeout(rewardTimerRef.current);
          rewardTimerRef.current = null;
        }
        rewardedMatchKeyRef.current = null;
        setRewardSummary(null);
        setRewardLoading(false);
        setRematchNotice(null);
        setRematchBusy(false);
        rematchTriggeredKeyRef.current = null;
      }
      return;
    }
    if (room.status === 'playing' && roomCode && userUid && prevMatchKeyRef.current !== matchKey) {
      if (rewardTimerRef.current !== null) {
        window.clearTimeout(rewardTimerRef.current);
        rewardTimerRef.current = null;
      }
      rewardedMatchKeyRef.current = null;
      prevMatchKeyRef.current = matchKey;
      frozenResultsRef.current = null;
      setFrozenResults(null);
      departedMembersRef.current.clear();
      highWaterRef.current.clear();
      setMyProgress(0);
      setMyScore(0);
      setMyCombo(1);
      setMyMood('idle');
      setClearedSpots([]);
      setChallengeCount(0);
      setChallengeDone(false);
      challengeCountRef.current = 0;
      challengeDoneRef.current = false;
      lastBotTickRef.current = 0;
      setSlowedUntilMs(0);
      setActiveBuffs({});
      setRewardSummary(null);
      setRewardLoading(false);
      setRematchNotice(null);
      setRematchBusy(false);
      setSkillCooldowns({ speed: 0, precision: 0, combo: 0, slow: 0 });
      lastLivePayloadRef.current = {
        progress: 0,
        score: 0,
        combo: 1,
        spotsCleared: 0,
        mood: 'idle',
        activeTool,
      };
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx && canvasRef.current) {
        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
      void resetOwnMemberForMatch(roomCode, userUid);
    }
  }, [room?.status, room?.startedAtMs, room?.roomCode, room?.rematchCount, roomCode, userUid, activeTool]);

  // Countdown + Bot Simulation
  useEffect(() => {
    if (!room || room.status !== 'playing' || !roomCode || !userUid) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      const rem = Math.max(0, Math.ceil((room.endsAtMs - now) / 1000));
      setTimeLeft(rem);

      setSkillCooldowns((prev) => ({
        speed: Math.max(0, prev.speed - 1),
        precision: Math.max(0, prev.precision - 1),
        combo: Math.max(0, prev.combo - 1),
        slow: Math.max(0, prev.slow - 1),
      }));

      // Host smoothly advances explicitly-added BOT beds every ~1.9s
      if (isHost && now - lastBotTickRef.current >= 1900) {
        lastBotTickRef.current = now;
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

      if (rem <= 0) {
        // Both host AND non-host can mark status='finished' (allowed by firestore.rules),
        // and non-hosts immediately transition locally so a departed/slow host never hides results.
        const payload = lastLivePayloadRef.current;
        void syncMemberProgress(roomCode, userUid, {
          progress: payload.progress,
          score: payload.score,
          combo: payload.combo,
          spotsCleared: payload.spotsCleared,
          mood: payload.mood,
          activeTool: payload.activeTool,
          ...(payload.progress >= 100 ? { finishedAtMs: now } : {}),
        });
        void finishRoomMatch(roomCode);
        captureOrMergeFrozenResults(room, lastMembersRef.current, {
          hostLeft: Boolean(room.hostLeft),
          roomClosed: false,
        });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [room, roomCode, userUid, isHost, members, captureOrMergeFrozenResults]);

  // Helper: check whether a member is currently connected (bots always connected)
  const isMemberConnected = useCallback(
    (m: RoomMember): boolean => {
      if (m.isBot) return true;
      if (m.memberId === userUid) return true;
      return nowMs - m.lastHeartbeatMs <= STALE_LOBBY_MS;
    },
    [nowMs, userUid]
  );

  // Single Source of Truth for bed panels, live leaderboard, final results & reward tier
  // - Uses local live stats immediately for own row (zero lag!)
  // - Enforces monotonic high-water mark per player within a match (never jumps backwards!)
  const syncedMembers = useMemo(() => {
    const hw = highWaterRef.current;
    const matchKey = room ? `${room.roomCode}_${room.startedAtMs}` : null;
    const useLocalLive =
      room?.status === 'playing' ||
      (room?.status === 'finished' && matchKey !== null && prevMatchKeyRef.current === matchKey);
    return members.map((m) => {
      const isMe = m.memberId === userUid && useLocalLive;
      const rawScore = isMe ? Math.max(m.score, myScore) : m.score;
      const rawProg = isMe ? Math.max(m.progress, myProgress) : m.progress;
      const prev = hw.get(m.memberId);
      const safeScore = prev ? Math.max(prev.score, rawScore) : rawScore;
      const safeProg = prev ? Math.max(prev.progress, rawProg) : rawProg;
      hw.set(m.memberId, { score: safeScore, progress: safeProg });
      if (isMe) {
        return {
          ...m,
          score: safeScore,
          progress: safeProg,
          combo: Math.max(m.combo, myCombo),
          spotsCleared: Math.max(m.spotsCleared, clearedSpots.length),
          mood: myMood,
          activeTool,
        };
      }
      return {
        ...m,
        score: safeScore,
        progress: safeProg,
      };
    });
  }, [members, userUid, room?.status, room?.roomCode, room?.startedAtMs, myScore, myProgress, myCombo, clearedSpots.length, myMood, activeTool]);

  // RANKING RULE (Item a): Primarily by POINTS (score); completion % ONLY as tie-breaker!
  const rankedMembers = useMemo(() => sortMembersByRank(syncedMembers), [syncedMembers]);

  // Effective ranked list for final results: prefer frozen match snapshot so departing players
  // NEVER vanish from the standings or shift other players' ranks!
  const resultsRankedMembers = useMemo(
    () => (frozenResults ? frozenResults.rankedMembers : rankedMembers),
    [frozenResults, rankedMembers]
  );

  // Keep latest rankedMembers ref for reward settlement
  const rankedMembersRef = useRef(resultsRankedMembers);
  useEffect(() => {
    rankedMembersRef.current = resultsRankedMembers;
  }, [resultsRankedMembers]);

  // Apply end-of-match rewards cleanly & idempotently, displaying exact breakdown immediately
  const applyMatchReward = useCallback(
    async (matchKey: string, bonusCoins: number) => {
      if (!userUid) return;
      setRewardLoading(true);
      const list = rankedMembersRef.current;
      const rankIdx = list.findIndex((m) => m.memberId === userUid);
      const rank = rankIdx >= 0 ? rankIdx + 1 : 4;
      const selfEntry = list.find((m) => m.memberId === userUid);
      const finalScore = Math.max(
        selfEntry?.score ?? 0,
        frozenResultsRef.current?.myFinalScore ?? 0,
        lastLivePayloadRef.current.score
      );
      const summary = await onFinishMultiplayer(matchKey, rank, finalScore, bonusCoins);
      setRewardSummary(summary);
      setRewardLoading(false);
      if (!summary.error) {
        audioEngine.playChime(rank === 1 ? 'levelup' : 'complete');
      }
    },
    [userUid, onFinishMultiplayer]
  );

  // Flush final score immediately when match finishes (or freezes locally), then settle reward once snapshot settles
  useEffect(() => {
    const activeMatchKey = frozenResults
      ? frozenResults.matchKey
      : room?.status === 'finished'
        ? `${room.roomCode}_${room.startedAtMs}`
        : null;
    if (!activeMatchKey || !userUid) return;
    if (rewardedMatchKeyRef.current === activeMatchKey) return;
    rewardedMatchKeyRef.current = activeMatchKey;

    const activeCode = frozenResults?.roomCode || roomCode;
    const isClosed = Boolean(frozenResults?.roomClosed);
    if (activeCode && !isClosed) {
      const payload = lastLivePayloadRef.current;
      void syncMemberProgress(activeCode, userUid, {
        progress: payload.progress,
        score: payload.score,
        combo: payload.combo,
        spotsCleared: payload.spotsCleared,
        mood: payload.mood,
        activeTool: payload.activeTool,
        finishedAtMs: payload.progress >= 100 ? Date.now() : undefined,
      });
    }

    const challengeObj = frozenResults?.challenge || room?.challenge;
    const bonusDone = frozenResults?.myChallengeDone ?? challengeDoneRef.current;
    const bonusCoins = bonusDone && challengeObj ? challengeObj.bonusCoins : 0;
    setRewardLoading(true);
    if (rewardTimerRef.current !== null) {
      window.clearTimeout(rewardTimerRef.current);
    }
    rewardTimerRef.current = window.setTimeout(() => {
      rewardTimerRef.current = null;
      void applyMatchReward(activeMatchKey, bonusCoins);
    }, isClosed ? 100 : 450);
  }, [frozenResults, room, userUid, roomCode, challengeDone, applyMatchReward]);

  // Automatic Rematch transition when ALL remaining connected human players vote 'yes'
  const activeMembersForRematch = useMemo(
    () => members.filter((m) => isMemberConnected(m)),
    [members, isMemberConnected]
  );
  const connectedHumans = useMemo(
    () => activeMembersForRematch.filter((m) => !m.isBot),
    [activeMembersForRematch]
  );

  useEffect(() => {
    if (!room || room.status !== 'finished' || !roomCode || !isHost) return;
    const rematchKey = `${room.roomCode}_${room.startedAtMs}_${room.rematchCount}`;
    if (rematchTriggeredKeyRef.current === rematchKey) return;
    if (activeMembersForRematch.length < 2) return;
    const allHumansAgreed =
      connectedHumans.length > 0 && connectedHumans.every((m) => m.rematchVote === 'yes');
    if (allHumansAgreed) {
      rematchTriggeredKeyRef.current = rematchKey;
      void triggerRematch(roomCode, room.rematchCount, members);
    }
  }, [room, roomCode, isHost, activeMembersForRematch, connectedHumans, members]);

  // Detect host missing, departed, or disconnected in lobby/finished
  const activeHostId = room?.hostId || frozenResults?.hostId || '';
  const hostMember = useMemo(
    () => (activeHostId ? members.find((m) => m.memberId === activeHostId) || null : null),
    [activeHostId, members]
  );
  const hostDisconnected = Boolean(
    !isHost &&
      (room?.hostLeft ||
        frozenResults?.hostLeft ||
        frozenResults?.roomClosed ||
        (room &&
          members.length > 0 &&
          (!hostMember || nowMs - hostMember.lastHeartbeatMs > HOST_GONE_MS)))
  );

  const resolveActiveName = () => {
    const raw =
      guestNameInput.trim() ||
      (state.displayName && state.displayName !== 'Khách Spa' ? state.displayName.trim() : '') ||
      userDisplayName?.trim() ||
      'Bạn Nhỏ Spa';
    const filtered = filterSafeDisplayName(raw, 'Bạn Nhỏ Spa');
    if (filtered.wasFiltered) {
      setGuestNameInput(filtered.name);
      setEffectToast(`Đã đổi sang tên thân thiện "${filtered.name}" nhé!`);
      window.setTimeout(() => setEffectToast(null), 2600);
    }
    return filtered.name;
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
    setRoomDeletedNotice(null);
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
    const cleanedCode = joinCodeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!cleanedCode) {
      setErrorMsg('Vui lòng nhập mã phòng mời của bạn bè.');
      return;
    }
    if (cleanedCode.length < 4 || cleanedCode.length > 8) {
      setErrorMsg('Mã phòng phải gồm 4 đến 8 ký tự chữ hoặc số. Vui lòng kiểm tra lại nhé!');
      return;
    }
    const cleanName = resolveActiveName();
    if (cleanName !== state.displayName) {
      onUpdateDisplayName(cleanName);
    }
    setBusy(true);
    setErrorMsg(null);
    setInviteNotice(null);
    setRoomDeletedNotice(null);
    try {
      const session = await onEnsureGuestSession(cleanName);
      const joined = await joinRoom(
        cleanedCode,
        session.uid,
        cleanName,
        session.photoUrl || userPhotoUrl || '',
        state.selectedChar,
        state.characterStyle
      );
      setRoomCode(joined.roomCode);
    } catch (err) {
      const raw = formatRealError(err, 'Không vào được phòng.');
      if (raw.includes('Không tìm thấy phòng')) {
        setErrorMsg(
          `Không tìm thấy phòng "${cleanedCode}" — mã có thể đã hết hạn hoặc phòng đã đóng. Hãy nhờ bạn gửi link mời mới nhé!`
        );
      } else {
        setErrorMsg(raw);
      }
    } finally {
      setBusy(false);
    }
  };

  const buildInviteUrl = (code: string): string => {
    const clean = code.trim().toUpperCase();
    try {
      const url = new URL(window.location.href);
      url.search = '';
      url.hash = '';
      url.searchParams.set('room', clean);
      return url.toString();
    } catch {
      return `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(clean)}`;
    }
  };

  const handleCopyCode = async () => {
    if (!roomCode) return;
    await copyTextFallback(roomCode);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleCopyInviteLink = async (codeOverride?: string) => {
    const targetCode = codeOverride || roomCode;
    if (!targetCode) return;
    const ok = await copyTextFallback(buildInviteUrl(targetCode));
    if (ok) {
      setCopiedLink(true);
      setEffectToast('Đã chép link mời phòng!');
      window.setTimeout(() => setCopiedLink(false), 2000);
      window.setTimeout(() => setEffectToast(null), 2000);
    } else {
      setEffectToast('Không tự sao chép được — hãy gửi mã phòng trực tiếp nhé!');
      window.setTimeout(() => setEffectToast(null), 2600);
    }
  };

  const resetRoomLocal = () => {
    if (trailingSyncTimerRef.current !== null) {
      window.clearTimeout(trailingSyncTimerRef.current);
      trailingSyncTimerRef.current = null;
    }
    if (rewardTimerRef.current !== null) {
      window.clearTimeout(rewardTimerRef.current);
      rewardTimerRef.current = null;
    }
    rewardedMatchKeyRef.current = null;
    frozenResultsRef.current = null;
    setFrozenResults(null);
    departedMembersRef.current.clear();
    lastRoomRef.current = null;
    lastMembersRef.current = [];
    setRoomCode(null);
    setRoom(null);
    setMembers([]);
    setEffects([]);
    setRewardSummary(null);
    setRewardLoading(false);
    setRematchNotice(null);
    setRematchBusy(false);
    highWaterRef.current.clear();
    prevMatchKeyRef.current = null;
    isLeavingSelfRef.current = false;
  };

  const handleLeave = async (markDeclinedRematch = false) => {
    const code = roomCode || frozenResultsRef.current?.roomCode || null;
    const uid = userUid;
    const wasHost = isHost;
    const curStatus: 'lobby' | 'playing' | 'finished' = frozenResultsRef.current
      ? 'finished'
      : lastRoomRef.current?.status || 'lobby';
    const alreadyClosed = Boolean(frozenResultsRef.current?.roomClosed);

    isLeavingSelfRef.current = true;
    try {
      if (code && uid && !alreadyClosed) {
        await leaveRoomSafely(code, uid, {
          wasHost,
          status: curStatus,
          markDeclinedRematch,
        });
      }
    } finally {
      resetRoomLocal();
      setRoomDeletedNotice(null);
    }
  };

  const handleVoteRematch = async () => {
    if (!roomCode || !userUid || !room) return;
    if (activeMembersForRematch.length < 2) {
      setRematchNotice('Chỉ còn 1 người trong phòng — không thể đấu lại.');
      return;
    }
    setRematchBusy(true);
    try {
      await setMemberRematchVote(roomCode, userUid, 'yes');
    } catch {
      setRematchNotice('Chưa gửi được yêu cầu đấu lại. Vui lòng thử lại.');
    } finally {
      setRematchBusy(false);
    }
  };

  // Fast progress sync (~350ms) with trailing flush so score/% NEVER lags behind after stopping
  const pushProgressThrottled = useCallback(
    (nextProg: number, nextScore: number, nextCombo: number, spots: number, nextMood: MoodId) => {
      if (!roomCode || !userUid) return;
      const now = Date.now();
      const sendNow = () => {
        lastSyncRef.current = Date.now();
        const latest = lastLivePayloadRef.current;
        void syncMemberProgress(roomCode, userUid, {
          progress: latest.progress,
          score: latest.score,
          combo: latest.combo,
          spotsCleared: latest.spotsCleared,
          mood: latest.mood,
          activeTool: latest.activeTool,
          ...(latest.progress >= 100 ? { finishedAtMs: Date.now() } : {}),
        });
      };

      if (nextProg >= 100 || now - lastSyncRef.current >= PROGRESS_SYNC_THROTTLE_MS) {
        if (trailingSyncTimerRef.current !== null) {
          window.clearTimeout(trailingSyncTimerRef.current);
          trailingSyncTimerRef.current = null;
        }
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
      } else if (trailingSyncTimerRef.current === null) {
        const delay = Math.max(80, PROGRESS_SYNC_THROTTLE_MS - (now - lastSyncRef.current));
        trailingSyncTimerRef.current = window.setTimeout(() => {
          trailingSyncTimerRef.current = null;
          sendNow();
        }, delay);
      }
    },
    [roomCode, userUid, activeTool]
  );

  // Clean up trailing sync and reward timers
  useEffect(() => {
    return () => {
      if (trailingSyncTimerRef.current !== null) {
        window.clearTimeout(trailingSyncTimerRef.current);
      }
      if (rewardTimerRef.current !== null) {
        window.clearTimeout(rewardTimerRef.current);
      }
    };
  }, []);

  // Interactive stroke on own spa bed canvas
  const applyBedStroke = (clientX: number, clientY: number) => {
    if (!room || room.status !== 'playing' || frozenResultsRef.current || myProgress >= 100) return;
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
    lastLivePayloadRef.current = {
      progress: nextProg,
      score: nextScore,
      combo: nextCombo,
      spotsCleared: clearedSpots.length,
      mood: nextMood,
      activeTool,
    };

    if (!challengeDoneRef.current && room.challenge.targetTool === activeTool) {
      const nc = challengeCountRef.current + 1;
      challengeCountRef.current = nc;
      setChallengeCount(nc);
      if (nc >= room.challenge.targetCount) {
        challengeDoneRef.current = true;
        setChallengeDone(true);
        audioEngine.playChime('step');
        setEffectToast(`🎉 Hoàn thành thử thách! +${room.challenge.bonusCoins} Coin`);
        window.setTimeout(() => setEffectToast(null), 2600);
      }
    } else if (
      !challengeDoneRef.current &&
      room.challenge.targetTool === 'combo' &&
      nextCombo >= room.challenge.targetCount
    ) {
      challengeDoneRef.current = true;
      setChallengeDone(true);
      audioEngine.playChime('step');
      setEffectToast(`🎉 Đạt chuỗi Combo! +${room.challenge.bonusCoins} Coin`);
      window.setTimeout(() => setEffectToast(null), 2600);
    }

    audioEngine.playTool(activeTool);
    pushProgressThrottled(nextProg, nextScore, nextCombo, clearedSpots.length, nextMood);

    if (nextProg >= 100 && roomCode && isHost) {
      const activeParticipants = members.filter((m) => m.memberId === userUid || isMemberConnected(m));
      const allDone = activeParticipants.every((m) =>
        m.memberId === userUid ? true : m.progress >= 100
      );
      if (allDone) void finishRoomMatch(roomCode);
    }
  };

  const handlePopBlemish = (idx: number) => {
    if (!room || room.status !== 'playing' || frozenResultsRef.current || clearedSpots.includes(idx)) return;
    const nextSpots = [...clearedSpots, idx];
    const now = Date.now();
    const precMul = activeBuffs.precision > now ? 1.5 : 1.0;
    const nextProg = Math.min(100, myProgress + 6.5 * precMul);
    const nextScore = myScore + Math.round(55 * myCombo * precMul);
    setClearedSpots(nextSpots);
    setMyProgress(nextProg);
    setMyScore(nextScore);
    setMyMood('tickle');
    lastLivePayloadRef.current = {
      progress: nextProg,
      score: nextScore,
      combo: myCombo,
      spotsCleared: nextSpots.length,
      mood: 'tickle',
      activeTool,
    };
    audioEngine.playPop();

    if (!challengeDoneRef.current && room.challenge.targetTool === 'extract') {
      if (nextSpots.length >= room.challenge.targetCount) {
        challengeDoneRef.current = true;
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
    // Online matches are 100% fair: bought/traded items never grant cooldown or power advantage.
    const actualCd = def.cooldownSec;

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
        setEffectToast(`❄️ Đã gửi làn gió mát cho ${leader.displayName} (${def.durationSec}s)!`);
        window.setTimeout(() => setEffectToast(null), 2200);
      }
    }
  };

  // ================= VIEW 1: ROOM ENTRY (or Room Closed Notice) =================
  // NEVER kick player back to Entry if frozenResults is active!
  if ((!roomCode || !room) && !frozenResults) {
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
              Chơi cùng bạn (Mã phòng riêng tư)
            </h2>
            <p className="text-sm text-slate-600">
              Chỉ vào bằng mã mời riêng tư · Không ghép ngẫu nhiên với người lạ · {RANKING_RULE_TEXT}
            </p>
          </div>

          {roomDeletedNotice && (
            <div className="mb-4 flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-950">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
              <span className="flex-1">{roomDeletedNotice}</span>
              <button
                type="button"
                onClick={() => {
                  resetRoomLocal();
                  setRoomDeletedNotice(null);
                }}
                className="rounded-full bg-amber-200 px-3 py-1 text-[11px] font-bold text-amber-950 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          )}

          <div className="mb-4 rounded-2xl border border-sky-200 bg-sky-50/90 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="guest-mp-name"
                className="text-xs font-extrabold text-sky-950"
              >
                Tên dễ thương của bạn {isGuestView && '(Chơi khách ngay, không bắt buộc đăng nhập)'}
              </label>
              {isGuestView && (
                <button
                  type="button"
                  onClick={onRequestAuth}
                  className="text-[11px] font-bold text-violet-700 hover:underline cursor-pointer"
                >
                  Đăng nhập Google / Email (tùy chọn)
                </button>
              )}
            </div>
            {isGuestView && (
              <p className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-[11px] font-semibold text-amber-900">
                Lưu ý: Chơi khách chỉ để thử vui — kết quả KHÔNG lưu lên Bảng vinh danh chính thức. Hãy đăng nhập Google hoặc Email để ghi danh nhé!
              </p>
            )}
            <input
              id="guest-mp-name"
              type="text"
              value={guestNameInput}
              onChange={(e) => setGuestNameInput(e.target.value)}
              onBlur={() => {
                const filtered = filterSafeDisplayName(guestNameInput, 'Bạn Nhỏ Spa');
                if (guestNameInput.trim()) {
                  setGuestNameInput(filtered.name);
                  if (filtered.name !== state.displayName) {
                    onUpdateDisplayName(filtered.name);
                  }
                }
              }}
              maxLength={28}
              placeholder="Chọn tên gợi ý hoặc nhập tên thân thiện..."
              className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-sm font-bold text-violet-950 focus:outline-none focus:ring-2 focus:ring-pink-400"
            />
            <div className="flex flex-wrap gap-1.5">
              {SAFE_SUGGESTED_NAMES.slice(0, 8).map((sn) => (
                <button
                  key={sn}
                  type="button"
                  onClick={() => {
                    setGuestNameInput(sn);
                    onUpdateDisplayName(sn);
                  }}
                  className="rounded-full border border-sky-200 bg-white px-2.5 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100 cursor-pointer"
                >
                  {sn}
                </button>
              ))}
            </div>
            {isGuestView && (
              <p className="text-[11px] text-sky-800 leading-snug">
                An toàn cho bạn nhỏ: không chat tự do với người lạ, chỉ có nút gửi lời cổ vũ dễ thương có sẵn.
              </p>
            )}
          </div>

          {inviteNotice && (
            <div className="mb-3 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2 text-xs font-bold text-emerald-900">
              {inviteNotice}
            </div>
          )}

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
              <span className="text-[11px] opacity-90">Tối đa 4 người · Tối thiểu 2 người bắt đầu</span>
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

  // Host disconnected / left guard in lobby
  if (room && hostDisconnected && room.status === 'lobby' && !frozenResults) {
    return (
      <section className="animate-screen-reveal relative z-10 flex-1 overflow-y-auto px-4 py-6 md:px-10 flex flex-col items-center justify-center">
        <div className="w-full max-w-md rounded-3xl bg-white p-7 text-center shadow-2xl border border-rose-200 space-y-4">
          <WifiOff className="h-10 w-10 text-rose-500 mx-auto" />
          <h3 className="text-xl font-black text-violet-950">
            Chủ phòng đã rời phòng hoặc mất kết nối
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Phòng <strong>{room.roomCode}</strong> đã đóng vì chủ phòng không còn trực tuyến. Bạn có thể quay lại để tạo hoặc vào phòng mới.
          </p>
          <button
            type="button"
            onClick={() => void handleLeave()}
            className="rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-6 py-2.5 text-sm font-bold text-white shadow-md cursor-pointer"
          >
            Quay lại chọn phòng
          </button>
        </div>
      </section>
    );
  }

  // ================= VIEW 2: LOBBY =================
  if (room && room.status === 'lobby' && !frozenResults) {
    const connectedMembers = members.filter((m) => !m.isBot && isMemberConnected(m));
    const canStart = isHost && connectedMembers.length >= 2;

    return (
      <section className="animate-screen-reveal relative z-10 flex-1 overflow-y-auto px-4 py-5 md:px-10 flex flex-col items-center">
        <div className="w-full max-w-[920px] rounded-3xl bg-white/95 border border-white p-5 md:p-7 shadow-[0_14px_38px_rgba(76,29,149,0.12)]">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-4 border-b border-purple-100">
            <div>
              <div className="text-xs font-bold text-slate-500">
                Phòng chờ (Lobby) · Trực tuyến {connectedMembers.length}/4 · Giường trống để trống (không BOT)
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="text-2xl font-black tracking-widest text-violet-950">
                  {room.roomCode}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-violet-900 hover:bg-purple-200 cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Đã chép mã' : 'Sao chép mã'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyInviteLink(room.roomCode)}
                  className="inline-flex items-center gap-1 rounded-full bg-sky-100 border border-sky-200 px-3 py-1 text-xs font-bold text-sky-900 hover:bg-sky-200 cursor-pointer"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Đã chép link!' : 'Sao chép link mời'}
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleLeave()}
                className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                Rời phòng
              </button>
            </div>
          </div>

          <div className="mb-3 rounded-xl bg-purple-50/70 border border-purple-100 px-3.5 py-2 text-[11px] font-semibold text-violet-800 text-center">
            {RANKING_RULE_TEXT}
          </div>

          {/* Optional Today's Challenge Theme in Waiting Room */}
          <div className="mb-3 rounded-2xl border border-violet-200/80 bg-gradient-to-r from-violet-50 via-pink-50 to-sky-50 px-3.5 py-2 text-left">
            <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-extrabold text-violet-900">
              <span className="inline-flex items-center gap-1">
                <Sun className="h-3.5 w-3.5 text-amber-500" />
                Chủ đề hôm nay: {todayTheme.emoji} {todayTheme.title}
              </span>
              <span className="text-[10px] font-bold text-violet-600">Tùy chọn · không bắt buộc</span>
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5">{todayTheme.suggestion}</p>
          </div>

          {isGuestView && (
            <div className="mb-4 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-[11px] font-semibold text-amber-900 text-center">
              Chơi khách chỉ để thử vui — kết quả trận này sẽ KHÔNG ghi lên Bảng vinh danh chính thức.
            </div>
          )}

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
              const online = isMemberConnected(m);
              const ch = CHARACTERS.find((c) => c.id === m.charId) || CHARACTERS[0];
              return (
                <div
                  key={m.memberId}
                  className={`flex flex-col items-center rounded-2xl border-2 p-4 text-center transition-opacity ${
                    !online
                      ? 'bg-rose-50/60 border-rose-200 opacity-75'
                      : m.ready
                        ? 'bg-emerald-50/70 border-emerald-300'
                        : 'bg-white border-purple-100'
                  }`}
                >
                  <div className={`h-16 w-16 rounded-2xl overflow-hidden border-2 border-white shadow-sm mb-2 ${!online ? 'grayscale' : ''}`}>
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
                    {!online ? (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-200 px-2 py-0.5 text-rose-900">
                        <WifiOff className="h-2.5 w-2.5" />
                        Mất kết nối / Đã rời
                      </span>
                    ) : (
                      <span
                        className={`rounded-full px-2 py-0.5 ${
                          m.ready ? 'bg-emerald-200 text-emerald-900' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {m.ready ? 'Sẵn sàng' : 'Chưa sẵn sàng'}
                      </span>
                    )}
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
                  onClick={() => startMatch(room.roomCode, connectedMembers, 75)}
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-8 py-3 text-sm font-bold text-white shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Bắt đầu trận đấu ({connectedMembers.length}/4)
                </button>
                {connectedMembers.length < 2 && (
                  <span className="text-[11px] font-semibold text-amber-800">
                    Cần tối thiểu 2 người đang trực tuyến để bắt đầu (giường thiếu để trống, không tự thêm BOT)
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  // ================= VIEW 3: LIVE 4-BED ARENA / RESULTS =================
  const activeRoomCode = frozenResults?.roomCode || room?.roomCode || roomCode || '';
  const activeChallenge = frozenResults?.challenge || room!.challenge;
  const activeStartedAtMs = frozenResults?.startedAtMs ?? room!.startedAtMs;
  const activeRematchCount = frozenResults?.rematchCount ?? room!.rematchCount;
  const activeMatchKey = `${activeRoomCode}_${activeStartedAtMs}`;
  const isResultsVisible = Boolean(frozenResults || room?.status === 'finished');
  const isPlayingLive = Boolean(room?.status === 'playing' && !frozenResults);

  const myChar = CHARACTERS.find((c) => c.id === state.selectedChar) || CHARACTERS[0];
  const isSlowed = slowedUntilMs > Date.now();
  const myRematchVote = myMember?.rematchVote || 'none';
  const canRematch =
    Boolean(room && !frozenResults?.roomClosed) &&
    activeMembersForRematch.length >= 2 &&
    !hostDisconnected;
  const waitingForNames = connectedHumans
    .filter((m) => m.rematchVote !== 'yes')
    .map((m) => m.displayName);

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
        <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-violet-950">
          <span className="rounded-full bg-pink-100 px-2.5 py-0.5 text-pink-800">
            Phòng {activeRoomCode}
          </span>
          <button
            type="button"
            onClick={() => void handleCopyInviteLink(activeRoomCode)}
            className="inline-flex items-center gap-1 rounded-full bg-sky-100 border border-sky-200 px-2.5 py-0.5 text-[11px] font-bold text-sky-900 hover:bg-sky-200 cursor-pointer"
          >
            {copiedLink ? <Check className="h-3 w-3" /> : <Link2 className="h-3 w-3" />}
            {copiedLink ? 'Đã chép link!' : 'Sao chép link mời'}
          </button>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-900 tabular-nums">
            <Target className="h-3.5 w-3.5" />
            {activeChallenge.title}{' '}
            {challengeDone || frozenResults?.myChallengeDone
              ? '✓ Xong'
              : `(${Math.min(
                  activeChallenge.targetTool === 'extract'
                    ? clearedSpots.length
                    : activeChallenge.targetTool === 'combo'
                      ? myCombo
                      : challengeCount,
                  activeChallenge.targetCount
                )}/${activeChallenge.targetCount})`}
          </span>
        </div>
        <div className="flex items-center gap-3 text-xs font-black tabular-nums">
          <span className={`${timeLeft <= 15 && isPlayingLive ? 'text-rose-600 animate-pulse' : 'text-violet-900'}`}>
            ⏱ {isResultsVisible ? '0s' : `${timeLeft}s`}
          </span>
          <button
            type="button"
            onClick={() => void handleLeave()}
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
              Giường của bạn · {myDisplayName} ({myChar.name})
              {isSlowed && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-200 px-2 py-0.5 text-[10px] text-sky-900">
                  <Snowflake className="h-3 w-3" /> Làn gió mát
                </span>
              )}
            </span>
            <span className="text-pink-700 tabular-nums">
              {myScore.toLocaleString('vi-VN')} điểm · {Math.round(myProgress)}% (×{myCombo})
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
            onPointerCancel={() => (strokingRef.current = false)}
          >
            <CharacterAvatar character={myChar} style={state.characterStyle} />
            <canvas
              ref={canvasRef}
              width={360}
              height={360}
              className="absolute inset-0 h-full w-full pointer-events-none"
            />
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
                  disabled={cd > 0 || !isPlayingLive}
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
                {/* Safe Preset Cheer Phrases (No free-text chat!) */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-purple-100">
            <span className="text-[11px] font-bold text-violet-700 mr-1">Cổ vũ bạn:</span>
            {CHEER_PHRASES.map((cp) => (
              <button
                key={cp.id}
                type="button"
                onClick={() => {
                  if (!roomCode || !userUid) return;
                  audioEngine.playChime('click');
                  const text = `${cp.emoji} ${cp.label}`;
                  void sendMemberCheer(roomCode, userUid, text);
                  setEffectToast(`Bạn đã gửi: ${text}`);
                  window.setTimeout(() => setEffectToast(null), 1800);
                }}
                className="rounded-full border border-pink-200 bg-pink-50 px-2.5 py-1 text-[11px] font-bold text-pink-800 hover:bg-pink-100 cursor-pointer whitespace-nowrap"
              >
                {cp.emoji} {cp.label}
              </button>
            ))}
          </div>
        </div>

        {/* LIVE ALL 4 BEDS + RANKING */}
        <div className="flex flex-col gap-2.5">
          <div className="rounded-3xl bg-white/95 border border-purple-100 p-3.5 shadow-sm flex-1">
            <div className="text-xs font-extrabold text-violet-950 mb-1 flex items-center justify-between gap-1.5">
              <span className="flex items-center gap-1.5">
                <Trophy className="h-4 w-4 text-amber-500" />
                Cả 4 giường đấu trực tiếp
              </span>
              <span className="text-[10px] font-bold text-slate-500 tabular-nums">
                {members.filter((m) => isMemberConnected(m)).length}/4 trực tuyến
              </span>
            </div>
            <p className="text-[10px] font-semibold text-violet-700 bg-purple-50/80 border border-purple-100 rounded-lg px-2 py-1 mb-2.5">
              {RANKING_RULE_TEXT}
            </p>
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
                const stale = !isMemberConnected(m);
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
                            <span className="inline-flex items-center gap-0.5 text-[9px] text-rose-600" title="Mất kết nối">
                              <WifiOff className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-600 tabular-nums font-semibold">
                          {mpEmoji} · {TOOL_MAP[m.activeTool]?.icon || '🫧'} ·{' '}
                          <strong className="text-violet-900">
                            {m.score.toLocaleString('vi-VN')}đ
                          </strong>
                        </div>
                      </div>
                      <span className="text-xs font-black text-pink-700 tabular-nums">
                        {Math.round(m.progress)}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-400 to-pink-400 transition-[width] duration-150"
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

      {/* Match Results Modal (ALWAYS driven by frozenResults once finished so host leaving cannot wipe it!) */}
      {isResultsVisible && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-violet-950/60 backdrop-blur-sm p-3 sm:p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-white p-5 sm:p-6 shadow-2xl border border-purple-100 text-center">
            <Trophy className="h-10 w-10 text-amber-500 mx-auto mb-2" />
            <h3 className="text-2xl font-black text-violet-950 mb-1">Chúc mừng buổi chơi thật vui!</h3>
            <p className="text-xs font-bold text-emerald-700 mb-2">
              {getPositiveRankPraise(rewardSummary?.rank || 1)}
            </p>
            <p className="text-[11px] font-semibold text-violet-700 bg-purple-50 border border-purple-100 rounded-xl px-3 py-1.5 mb-3">
              {RANKING_RULE_TEXT}
            </p>

            {/* Reward Breakdown Card */}
            <div className="mb-3 rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-pink-50 p-3.5 text-left">
              {rewardLoading ? (
                <div className="text-xs font-bold text-amber-900 text-center py-2">
                  Đang chốt điểm & gửi Coin vào Sổ tiết kiệm...
                </div>
              ) : rewardSummary?.error ? (
                <div className="text-center space-y-2">
                  <div className="text-xs font-bold text-rose-700">
                    Chưa cộng được Coin: {rewardSummary.error}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void applyMatchReward(
                        activeMatchKey,
                        (frozenResults?.myChallengeDone ?? challengeDone)
                          ? activeChallenge.bonusCoins
                          : 0
                      )
                    }
                    className="rounded-full bg-rose-600 px-4 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    Thử lại nhé
                  </button>
                </div>
              ) : rewardSummary ? (
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between font-bold text-violet-950">
                    <span className="inline-flex items-center gap-1">
                      <Coins className="h-3.5 w-3.5 text-amber-500" />
                      Coin thưởng hạng #{rewardSummary.rank}
                    </span>
                    <span className="tabular-nums text-amber-800">
                      +{rewardSummary.rankCoins} Coin
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-bold text-violet-950">
                    <span className="inline-flex items-center gap-1">
                      <Target className="h-3.5 w-3.5 text-pink-500" />
                      Coin thử thách
                    </span>
                    <span className="tabular-nums text-pink-700">
                      {rewardSummary.challengeCoins > 0
                        ? `+${rewardSummary.challengeCoins} Coin`
                        : 'Lần sau thử tiếp nhé!'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-bold text-violet-950">
                    <span className="inline-flex items-center gap-1">
                      <Sparkles className="h-3.5 w-3.5 text-violet-500" />
                      XP nhận được
                    </span>
                    <span className="tabular-nums text-violet-700">
                      +{rewardSummary.expGained} XP
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1.5 mt-1.5 border-t border-amber-200 font-black text-emerald-800">
                    <span>Số dư Coin hiện có</span>
                    <span className="tabular-nums text-sm">
                      {rewardSummary.newCoins.toLocaleString('vi-VN')} Coin
                    </span>
                  </div>
                  {rewardSummary.alreadyApplied && (
                    <div className="text-[10px] font-semibold text-slate-600 pt-0.5">
                      Coin buổi này đã được ghi nhận trước đó (chống nhân đôi).
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            {/* Dismissible Sign-in Invite on Results Modal for Guests ONLY */}
            {isGuestView && showSignInInvite && onGoogleSignIn && onDismissSignInInvite && (
              <div className="mb-3">
                <SignInInviteCard
                  compact
                  title="Chơi khách không lưu lên Bảng vinh danh"
                  description="Kết quả chơi khách chỉ để thử vui — không lưu lên Bảng vinh danh chính thức. Đăng nhập Google hoặc Email để lưu Coin, kho đồ và ghi danh trận thắng nhé!"
                  isBusy={isCloudBusy}
                  onGoogleSignIn={onGoogleSignIn}
                  onOpenEmailAuth={onRequestAuth}
                  onDismiss={onDismissSignInInvite}
                />
              </div>
            )}

            {/* Privacy-safe Before / After Card (NO player name, email, uid, or room code!) */}
            {(() => {
              const myEntry = resultsRankedMembers.find((m) => m.memberId === userUid);
              const myFinalScore = Math.max(
                myEntry?.score ?? 0,
                frozenResults?.myFinalScore ?? 0,
                myScore
              );
              const myFinalPct = Math.max(
                myEntry?.progress ?? 0,
                frozenResults?.myFinalProgress ?? 0,
                myProgress
              );
              return (
                <div className="mb-3">
                  <BeforeAfterCard
                    compact
                    character={myChar}
                    characterStyle={state.characterStyle}
                    modeLabel="Buổi chơi cùng bạn"
                    score={myFinalScore}
                    progressPct={myFinalPct}
                    lesson={todayLesson}
                  />
                </div>
              );
            })()}

            {/* Ranked Players List (frozen snapshot keeps departing players accurately ranked) */}
            <div className="space-y-2 mb-4 text-left">
              {resultsRankedMembers.map((m, idx) => {
                const rw = RANK_REWARDS[idx + 1] || RANK_REWARDS[4];
                const isMe = m.memberId === userUid;
                const liveMember = members.find((lm) => lm.memberId === m.memberId) || null;
                const isHostRow = Boolean(activeHostId && m.memberId === activeHostId);
                const online = m.isBot
                  ? true
                  : isMe
                    ? true
                    : Boolean(
                        liveMember &&
                          isMemberConnected(liveMember) &&
                          !(isHostRow && hostDisconnected)
                      );
                const vote = m.isBot ? 'yes' : liveMember?.rematchVote || m.rematchVote || 'none';
                return (
                  <div
                    key={m.memberId}
                    className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                      isMe
                        ? 'bg-pink-50 border border-pink-300 text-violet-950'
                        : 'bg-purple-50/50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">
                        #{idx + 1} · {m.displayName} {m.isBot ? '(BOT)' : ''}{' '}
                        {isHostRow && (
                          <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-900">
                            Chủ phòng
                          </span>
                        )}
                      </span>
                      <span className="tabular-nums text-amber-800 shrink-0">
                        {m.score.toLocaleString('vi-VN')}đ · {Math.round(m.progress)}% · +{rw.coins} Coin
                      </span>
                    </div>
                    {!m.isBot && (
                      <div className="mt-0.5 text-[10px] font-semibold">
                        {!online ? (
                          <span className="text-rose-600">
                            {isHostRow ? 'Chủ phòng đã rời phòng' : 'Đã rời / Mất kết nối'}
                          </span>
                        ) : vote === 'yes' ? (
                          <span className="text-emerald-700">✓ Đã đồng ý chơi lại</span>
                        ) : vote === 'no' ? (
                          <span className="text-rose-600">✗ Đã rời / không chơi lại</span>
                        ) : hostDisconnected ? (
                          <span className="text-slate-500">Đang xem kết quả</span>
                        ) : (
                          <span className="text-slate-500">Đang chờ chọn đấu lại...</span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Rematch / Leave Notices */}
            {hostDisconnected && (
              <div className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950">
                Chủ phòng đã rời phòng — kết quả của bạn vẫn được giữ nguyên. Không thể đấu lại trong phòng này.
              </div>
            )}
            {!hostDisconnected && !canRematch && (
              <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">
                Chỉ còn 1 người trong phòng — không thể đấu lại. Hãy rời phòng hoặc tạo phòng mới.
              </div>
            )}
            {rematchNotice && (
              <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">
                {rematchNotice}
              </div>
            )}
            {canRematch && myRematchVote === 'yes' && waitingForNames.length > 0 && (
              <div className="mb-3 text-[11px] font-semibold text-violet-700">
                Đã sẵn sàng đấu lại! Đang chờ: {waitingForNames.join(', ')}...
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={!canRematch || rematchBusy || myRematchVote === 'yes'}
                onClick={() => void handleVoteRematch()}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-5 py-2.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RotateCcw className="h-4 w-4" />
                {myRematchVote === 'yes' ? 'Đã chọn Đấu lại' : 'Đấu lại'}
              </button>
              <button
                type="button"
                onClick={() => void handleLeave(true)}
                className="rounded-full border border-purple-200 bg-white px-5 py-2.5 text-xs font-bold text-violet-900 cursor-pointer hover:bg-purple-50"
              >
                {canRematch ? 'Từ chối / Rời phòng' : 'Rời phòng'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
