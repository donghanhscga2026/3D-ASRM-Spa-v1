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
  Shuffle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { CHARACTERS, MOOD_PRESETS, SKILLS, TOOLS, TOOL_MAP } from '../data/gameData';
import {
  CHEER_PHRASES,
  filterSafeDisplayName,
  getPositiveRankPraise,
  getTodayLesson,
  getTodayTheme,
  PARENT_SHARE_WARNING_TEXT,
  SAFE_SUGGESTED_NAMES,
} from '../data/education';
import { sanitizeUserError } from '../lib/authHelpers';
import {
  createRoom,
  deleteRoom,
  ensureOwnMemberForMatch,
  finalizeRoomResults,
  finishRoomMatch,
  joinRoom,
  leaveRoom,
  leaveRoomSafely,
  markHostLeftRoom,
  sendMemberCheer,
  sendMemberHeartbeat,
  sendSkillEffect,
  setMemberReady,
  setMemberRematchVote,
  startMatch,
  subscribeRoom,
  syncMemberProgress,
  triggerRematch,
  updateMemberCharacter,
  updateMemberDisplayName,
} from '../lib/multiplayerService';
import {
  ensureOwnFlushedBeforeFinalize,
  extractRejoinMemberState,
  isCompleteFinalResults,
  isMatchClockExpired,
  isMatchInputLocked,
  makeMatchKey,
  mergeParticipantsForLivePanel,
  RANKING_RULE_TEXT,
  resolveFrozenPanelMembers,
  sanitizeChallengeCount,
  sanitizeCombo,
  sanitizeFlushSeq,
  sanitizeProgress,
  sanitizeProgressFloat,
  sanitizeScore,
  sortMembersByScoreThenProgress,
  COMPLETION_BONUS_POINTS,
} from '../lib/multiplayerRewards';
import { audioEngine } from '../lib/audioEngine';
import { copyTextFallback } from '../lib/beforeAfterImage';
import { BUILD_LABEL, BUILD_VERSION, hasBuildMismatch, recordBuildVersionSeen } from '../lib/buildInfo';
import {
  CHARACTER_STYLE_LIST,
  CHARACTER_STYLE_META,
  CHARACTER_VIEW_ANGLES,
  getAngleShortLabel,
  getStyleShortLabel,
  normalizeCharacterStyle,
  normalizeViewAngle,
  pickRandomCharacterLook,
} from '../lib/characterStyles';
import {
  CharacterStyle,
  CharacterViewAngle,
  FinalMatchResults,
  FinalResultMember,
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
import { getMultiplayerBlemishUVs, projectLandmarkToBedPercent } from '../lib/faceLandmarks';
import { CharacterAvatar } from './CharacterAvatar';
import { SpaBedScene } from './SpaBedScene';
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
  onSelectChar?: (charId: string) => void;
  onChangeStyle?: (style: CharacterStyle) => void;
  onChangeViewAngle?: (angle: CharacterViewAngle) => void;
  onApplyLook?: (charId: string, style: CharacterStyle, angle: CharacterViewAngle) => void;
  onRequestAuth: () => void;
  onFinishMultiplayer: (params: {
    roomCode: string;
    rematchCount: number;
    startedAtMs: number;
    matchKey: string;
    rank: number;
    score: number;
    challengeDone: boolean;
    rankCoins: number;
    challengeCoins: number;
    totalCoins: number;
    expGained: number;
  }) => Promise<MultiplayerRewardSummary>;
  onNavigate: (screen: ScreenId) => void;
}

const MULTIPLAYER_BLEMISH_COUNT = 6;

const HEARTBEAT_INTERVAL_MS = 12000;
const STALE_LOBBY_MS = 30000;
const HOST_GONE_MS = 35000;
const PROGRESS_SYNC_THROTTLE_MS = 900;
const FINALIZE_POLL_MS = 1500;
const FLUSH_RETRY_MS = 1500;
const FINALIZE_TIMEOUT_MS = 25000;
const FINALIZE_CALL_TIMEOUT_MS = 8000;
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => window.setTimeout(() => reject(new Error('finalize-call-timeout')), ms)),
  ]);
}

type DisplayRoomMember = RoomMember & {
  syncedForMatch: boolean;
  isMissingDoc?: boolean;
};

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
  onSelectChar,
  onChangeStyle,
  onChangeViewAngle,
  onApplyLook,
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
  const [pendingInviteShareCode, setPendingInviteShareCode] = useState<string | null>(null);
  const lastBedStrokeRef = useRef<{ t: number; x: number; y: number }>({ t: 0, x: 0, y: 0 });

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
  const [frozenResults, setFrozenResults] = useState<FinalMatchResults | null>(null);
  const [frozenHostId, setFrozenHostId] = useState('');
  const [hostLeftSticky, setHostLeftSticky] = useState(false);
  const [roomClosedSticky, setRoomClosedSticky] = useState(false);
  const [roomClosedBeforeFinalize, setRoomClosedBeforeFinalize] = useState(false);
  const [finalizingStatus, setFinalizingStatus] = useState<string | null>(null);
  const [pendingFinalizeNames, setPendingFinalizeNames] = useState<string[]>([]);
  const [finalizeTimedOut, setFinalizeTimedOut] = useState(false);
  const [finalizeRetryNonce, setFinalizeRetryNonce] = useState(0);
  const [readyBusy, setReadyBusy] = useState(false);
  const [startingMatch, setStartingMatch] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [lookBusy, setLookBusy] = useState(false);
  const [arenaTab, setArenaTab] = useState<'tools' | 'skills' | 'beds'>('tools');
  const [arenaDockCollapsed, setArenaDockCollapsed] = useState(false);
  const [resultsTab, setResultsTab] = useState<'summary' | 'card'>('summary');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokingRef = useRef(false);
  const lastSyncRef = useRef(0);
  const trailingSyncTimerRef = useRef<number | null>(null);
  const rewardedMatchKeyRef = useRef<string | null>(null);
  const seenEffectsRef = useRef<Set<string>>(new Set());
  const seenCheersRef = useRef<Map<string, number>>(new Map());
  const seenRoomOnceRef = useRef(false);
  const highWaterRef = useRef<Map<string, { score: number; progress: number }>>(new Map());
  const prevMatchKeyRef = useRef<string | null>(null);
  const prevPeerNamesRef = useRef<Map<string, string>>(new Map());
  const peerInfoCacheRef = useRef<
    Record<
      string,
      {
        displayName?: string;
        charId?: string;
        charStyle?: CharacterStyle;
        viewAngle?: CharacterViewAngle;
      }
    >
  >({});
  const rematchTriggeredKeyRef = useRef<string | null>(null);
  const challengeCountRef = useRef(0);
  const challengeDoneRef = useRef(false);
  const lastRoomRef = useRef<RoomDoc | null>(null);
  const lastMembersRef = useRef<RoomMember[]>([]);
  const frozenResultsRef = useRef<FinalMatchResults | null>(null);
  const frozenHostIdRef = useRef('');
  const hostLeftStickyRef = useRef(false);
  const roomClosedStickyRef = useRef(false);
  const isLeavingSelfRef = useRef(false);
  const matchEndedRef = useRef(false);
  const flushedMatchKeyRef = useRef<string | null>(null);
  const localStateSeqRef = useRef(0);
  const flushedStateSeqRef = useRef(0);
  const finalizingStartedAtRef = useRef<number | null>(null);
  const finalizeInFlightRef = useRef(false);
  const flushInFlightRef = useRef<{ matchKey: string; seq: number; promise: Promise<boolean> } | null>(null);
  const activeToolRef = useRef<ToolId>('foam');
  const lastLivePayloadRef = useRef<{
    matchKey: string;
    progress: number;
    score: number;
    combo: number;
    spotsCleared: number;
    challengeCount: number;
    challengeDone: boolean;
    mood: MoodId;
    activeTool: ToolId;
    finishedAtMs: number;
  }>({
    matchKey: '',
    progress: 0,
    score: 0,
    combo: 1,
    spotsCleared: 0,
    challengeCount: 0,
    challengeDone: false,
    mood: 'idle',
    activeTool: 'foam',
    finishedAtMs: 0,
  });

  const isHost = Boolean(
    userUid &&
      ((room && room.hostId === userUid) ||
        (frozenHostId && frozenHostId === userUid))
  );
  const humanMembers = useMemo(
    () => members.filter((m) => !m.isBot),
    [members]
  );
  const myMember = useMemo(
    () => humanMembers.find((m) => m.memberId === userUid) || null,
    [humanMembers, userUid]
  );
  // Prefer the active room's already-chosen safe nickname over a stale profile default
  // so rejoining/reloading NEVER silently reverts e.g. "Mây Nhỏ" back to "Wi.Can"!
  const myDisplayName = (
    (roomCode && myMember?.displayName && room?.status !== 'lobby'
      ? myMember.displayName
      : '') ||
    guestNameInput.trim() ||
    (state.displayName && state.displayName !== 'Khách Spa' ? state.displayName.trim() : '') ||
    myMember?.displayName ||
    userDisplayName ||
    'Bạn Nhỏ Spa'
  ).slice(0, 28);

  // Mirror latest state into refs for callbacks/listeners
  useEffect(() => {
    lastRoomRef.current = room;
  }, [room]);

  useEffect(() => {
    lastMembersRef.current = humanMembers;
  }, [humanMembers]);

  useEffect(() => {
    frozenResultsRef.current = frozenResults;
  }, [frozenResults]);

  useEffect(() => {
    frozenHostIdRef.current = frozenHostId;
  }, [frozenHostId]);

  useEffect(() => {
    hostLeftStickyRef.current = hostLeftSticky;
  }, [hostLeftSticky]);

  useEffect(() => {
    roomClosedStickyRef.current = roomClosedSticky;
  }, [roomClosedSticky]);

  useEffect(() => {
    activeToolRef.current = activeTool;
  }, [activeTool]);

  const applyCanonicalFrozen = useCallback(
    (canonical: FinalMatchResults, hostIdHint?: string, opts?: { hostLeft?: boolean; roomClosed?: boolean }) => {
      if (!isCompleteFinalResults(canonical)) return false;
      frozenResultsRef.current = canonical;
      setFrozenResults(canonical);
      setFinalizingStatus(null);
      setPendingFinalizeNames([]);
      setFinalizeTimedOut(false);
      setRoomClosedBeforeFinalize(false);
      if (hostIdHint) {
        frozenHostIdRef.current = hostIdHint;
        setFrozenHostId(hostIdHint);
      }
      if (opts?.hostLeft) {
        hostLeftStickyRef.current = true;
        setHostLeftSticky(true);
      }
      if (opts?.roomClosed) {
        roomClosedStickyRef.current = true;
        setRoomClosedSticky(true);
      }
      return true;
    },
    []
  );

  // Immediately flush own latest state & mark flushedForMatchKey so other players wait cleanly and get exact final stats.
  // NEVER short-circuits when newer local state (score/progress/challenge) was produced after an earlier 100% flush!
  // Re-flushes in a loop if localStateSeqRef advances while a write is in flight.
  const flushOwnFinalProgress = useCallback(
    async (code: string, matchKey: string, markFinishedNow = false): Promise<boolean> => {
      if (!userUid || !code || !matchKey) return false;

      if (trailingSyncTimerRef.current !== null) {
        window.clearTimeout(trailingSyncTimerRef.current);
        trailingSyncTimerRef.current = null;
      }

      const inFlight = flushInFlightRef.current;
      if (inFlight && inFlight.matchKey === matchKey) {
        // Wait for the current write first; if newer local state arrived while it was in flight, fall through to flush it!
        const firstOk = await inFlight.promise;
        if (
          flushedMatchKeyRef.current === matchKey &&
          flushedStateSeqRef.current >= localStateSeqRef.current
        ) {
          return firstOk;
        }
      }

      const myCharIdHint = myMember?.charId || state.selectedChar;
      const myStyleHint = normalizeCharacterStyle(myMember?.charStyle ?? state.characterStyle);
      const myAngleHint = normalizeViewAngle(myMember?.viewAngle ?? state.viewAngle);

      const runLoop = async (): Promise<boolean> => {
        let lastOk = false;
        // Max 4 iterations guards against pathological thrashing while catching pops/skills right after 100%
        for (let attempt = 0; attempt < 4; attempt++) {
          const p = lastLivePayloadRef.current;
          const now = Date.now();
          const sentSeq = Math.max(1, localStateSeqRef.current);
          if (localStateSeqRef.current < sentSeq) {
            localStateSeqRef.current = sentSeq;
          }
          const finishedAtMs =
            p.finishedAtMs > 0
              ? p.finishedAtMs
              : p.progress >= 100 || markFinishedNow
                ? now
                : 0;
          if (finishedAtMs > 0 && p.finishedAtMs === 0) {
            lastLivePayloadRef.current = { ...p, finishedAtMs };
          }
          const ok = await syncMemberProgress(code, userUid, {
            matchKey,
            progress: p.progress,
            score: p.score,
            combo: p.combo,
            spotsCleared: p.spotsCleared,
            challengeCount: p.challengeCount,
            challengeDone: p.challengeDone,
            flushedForMatchKey: matchKey,
            flushedAtMs: now,
            flushSeq: sentSeq,
            mood: p.mood,
            activeTool: p.activeTool,
            displayName: myDisplayName,
            charId: myCharIdHint,
            charStyle: myStyleHint,
            viewAngle: myAngleHint,
            ...(finishedAtMs > 0 ? { finishedAtMs } : {}),
          });
          lastOk = ok;
          if (!ok) {
            break;
          }
          flushedMatchKeyRef.current = matchKey;
          flushedStateSeqRef.current = Math.max(flushedStateSeqRef.current, sentSeq);
          // If no newer local changes occurred while sending, we are fully up to date!
          if (localStateSeqRef.current <= flushedStateSeqRef.current) {
            break;
          }
        }
        return lastOk;
      };

      const startSeq = Math.max(1, localStateSeqRef.current);
      const promise = runLoop().finally(() => {
        if (flushInFlightRef.current?.promise === promise) {
          flushInFlightRef.current = null;
        }
      });
      flushInFlightRef.current = { matchKey, seq: startSeq, promise };
      return promise;
    },
    [userUid, myMember?.charId, myMember?.charStyle, myMember?.viewAngle, state.selectedChar, state.characterStyle, state.viewAngle, myDisplayName]
  );

  // Keep local ref synced with latest own match stats for immediate/trailing flushes.
  // Bumps localStateSeqRef whenever any gameplay field changes (even if progress >= 100!).
  // Once time-up lock engages (matchEndedRef / frozenResultsRef / finalResults / clock expired), NEVER mutate lastLivePayloadRef!
  useEffect(() => {
    const curKey = room ? makeMatchKey(room.roomCode, room.startedAtMs) : '';
    if (
      !curKey ||
      isMatchInputLocked({
        status: room?.status ?? null,
        endsAtMs: room?.endsAtMs ?? null,
        nowMs: Date.now(),
        matchEnded: matchEndedRef.current,
        hasFinalResults: Boolean(frozenResultsRef.current || room?.finalResults),
      })
    ) {
      return;
    }
    const prev = lastLivePayloadRef.current;
    const nextProg = sanitizeProgressFloat(myProgress);
    const nextScore = sanitizeScore(myScore);
    const nextCombo = sanitizeCombo(myCombo);
    const nextSpots = clearedSpots.length;
    const nextChallengeCount = sanitizeChallengeCount(challengeCount);
    const nextChallengeDone = Boolean(challengeDone);
    const changed =
      prev.matchKey !== curKey ||
      prev.progress !== nextProg ||
      prev.score !== nextScore ||
      prev.combo !== nextCombo ||
      prev.spotsCleared !== nextSpots ||
      prev.challengeCount !== nextChallengeCount ||
      prev.challengeDone !== nextChallengeDone ||
      prev.mood !== myMood ||
      prev.activeTool !== activeTool;

    if (changed) {
      localStateSeqRef.current += 1;
      lastLivePayloadRef.current = {
        ...prev,
        matchKey: curKey,
        progress: nextProg,
        score: nextScore,
        combo: nextCombo,
        spotsCleared: nextSpots,
        challengeCount: nextChallengeCount,
        challengeDone: nextChallengeDone,
        mood: myMood,
        activeTool,
      };
    }
  }, [
    room?.roomCode,
    room?.startedAtMs,
    room?.endsAtMs,
    room?.status,
    myProgress,
    myScore,
    myCombo,
    clearedSpots.length,
    challengeCount,
    challengeDone,
    myMood,
    activeTool,
  ]);

  // Keep local guest name input aligned when profile displayName changes elsewhere
  useEffect(() => {
    if (!roomCode && state.displayName && state.displayName !== 'Khách Spa') {
      setGuestNameInput((prev) => (prev.trim() ? prev : state.displayName || ''));
    }
  }, [roomCode, state.displayName]);

  // Cache latest known safe name/look for every peer so a brief disconnect never wipes their avatar/name
  useEffect(() => {
    for (const m of humanMembers) {
      peerInfoCacheRef.current[m.memberId] = {
        displayName: m.displayName,
        charId: m.charId,
        charStyle: normalizeCharacterStyle(m.charStyle),
        viewAngle: normalizeViewAngle(m.viewAngle),
      };
    }
  }, [humanMembers]);

  // If player renames while in LOBBY, sync the new safe name to the room member doc immediately.
  // NEVER overwrite an existing room member's safe nickname during playing/finished (prevents rejoin revert!).
  useEffect(() => {
    if (!roomCode || !userUid || !myMember || room?.status !== 'lobby') return;
    const clean = myDisplayName.trim().slice(0, 28);
    if (!clean || myMember.displayName === clean) return;
    void updateMemberDisplayName(roomCode, userUid, clean).catch(() => {});
  }, [roomCode, userUid, myMember, myDisplayName, room?.status]);

  // Real-time clock tick every 1s for accurate disconnect/staleness detection
  useEffect(() => {
    if (!roomCode) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [roomCode]);

  // Real-time Firestore subscription (canonical finalResults NEVER wiped if host leaves or closes room!)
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
          if (nextRoom.hostId) {
            frozenHostIdRef.current = nextRoom.hostId;
            setFrozenHostId(nextRoom.hostId);
          }
          if (nextRoom.hostLeft) {
            hostLeftStickyRef.current = true;
            setHostLeftSticky(true);
          }
          const nextMatchKey = makeMatchKey(nextRoom.roomCode, nextRoom.startedAtMs);
          if (
            nextRoom.status === 'finished' &&
            nextRoom.finalResults &&
            isCompleteFinalResults(
              nextRoom.finalResults,
              nextMatchKey,
              lastMembersRef.current.map((m) => m.memberId)
            )
          ) {
            applyCanonicalFrozen(nextRoom.finalResults, nextRoom.hostId, {
              hostLeft: Boolean(nextRoom.hostLeft),
              roomClosed: false,
            });
          }
        } else if (seenRoomOnceRef.current) {
          if (isLeavingSelfRef.current) return;
          const prevRoom = lastRoomRef.current;
          const existingFrozen = frozenResultsRef.current;
          if (existingFrozen) {
            hostLeftStickyRef.current = true;
            roomClosedStickyRef.current = true;
            setHostLeftSticky(true);
            setRoomClosedSticky(true);
            setRoom(null);
            return;
          }
          if (prevRoom && (prevRoom.status === 'finished' || prevRoom.status === 'playing')) {
            const prevMatchKey = makeMatchKey(prevRoom.roomCode, prevRoom.startedAtMs);
            if (
              prevRoom.finalResults &&
              isCompleteFinalResults(prevRoom.finalResults, prevMatchKey)
            ) {
              applyCanonicalFrozen(prevRoom.finalResults, prevRoom.hostId, {
                hostLeft: true,
                roomClosed: true,
              });
            } else {
              // NEVER invent a local snapshot or grant Coin if Firestore closed before finalResults existed!
              hostLeftStickyRef.current = true;
              roomClosedStickyRef.current = true;
              setHostLeftSticky(true);
              setRoomClosedSticky(true);
              setRoomClosedBeforeFinalize(true);
              setFinalizingStatus(null);
              setPendingFinalizeNames([]);
            }
            setRoom(null);
            return;
          }
          setRoom(null);
          setRoomDeletedNotice('Chủ phòng đã rời phòng — phòng đã đóng.');
        }
      },
      onMembers: (nextMembers) => {
        const humans = nextMembers.filter((m) => !m.isBot);
        lastMembersRef.current = humans;
        setMembers(humans);
      },
      onEffects: setEffects,
    });
    return unsub;
  }, [roomCode, applyCanonicalFrozen]);

  // Heartbeat in lobby, playing, and finished so disconnect/closed tab is caught within seconds.
  // During playing, also piggyback a progress flush whenever local state is ahead of last flushed seq.
  useEffect(() => {
    if (!roomCode || !userUid || !room) return;
    const tick = () => {
      void sendMemberHeartbeat(roomCode, userUid);
      const curRoom = lastRoomRef.current;
      if (
        curRoom &&
        curRoom.status === 'playing' &&
        !frozenResultsRef.current &&
        curRoom.startedAtMs > 0
      ) {
        const curKey = makeMatchKey(curRoom.roomCode, curRoom.startedAtMs);
        if (
          lastLivePayloadRef.current.matchKey === curKey &&
          localStateSeqRef.current > flushedStateSeqRef.current
        ) {
          void flushOwnFinalProgress(roomCode, curKey, false);
        }
      }
    };
    tick();
    const hb = window.setInterval(tick, HEARTBEAT_INTERVAL_MS);
    return () => window.clearInterval(hb);
  }, [roomCode, userUid, room?.status, flushOwnFinalProgress]);

  // Best-effort flush on visibilitychange (hidden) / pagehide / beforeunload, plus lobby cleanup.
  // CRITICAL: NEVER delete members/{uid} during 'playing' or 'finished'!
  // Only delete in 'lobby' — mid-match tab close/reload must keep the player's doc alive
  // so their score, progress, challenge counter, name, and style survive rejoin!
  useEffect(() => {
    if (!roomCode || !userUid) return;
    const flushPendingIfActive = () => {
      const curRoom = lastRoomRef.current;
      if (!curRoom || frozenResultsRef.current || curRoom.startedAtMs <= 0) return;
      if (curRoom.status === 'playing' || curRoom.status === 'finished') {
        const curKey = makeMatchKey(curRoom.roomCode, curRoom.startedAtMs);
        if (
          lastLivePayloadRef.current.matchKey === curKey &&
          (flushedMatchKeyRef.current !== curKey ||
            localStateSeqRef.current > flushedStateSeqRef.current)
        ) {
          void flushOwnFinalProgress(roomCode, curKey, false);
        }
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingIfActive();
      }
    };
    const handleUnload = () => {
      flushPendingIfActive();
      const curStatus = lastRoomRef.current?.status;
      if (isHost && curStatus === 'lobby') {
        void deleteRoom(roomCode);
      } else if (isHost && (curStatus === 'finished' || curStatus === 'playing' || frozenResultsRef.current)) {
        void markHostLeftRoom(roomCode, curStatus === 'playing' ? 'playing' : 'finished');
      }
      if (curStatus === 'lobby') {
        void leaveRoom(roomCode, userUid);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [roomCode, userUid, isHost, flushOwnFinalProgress]);

  // Track peers leaving or declining rematch for clear Vietnamese notices
  useEffect(() => {
    if (!roomCode || !room) {
      prevPeerNamesRef.current.clear();
      return;
    }
    const nextMap = new Map<string, string>();
    for (const m of humanMembers) {
      if (m.memberId !== userUid) {
        nextMap.set(m.memberId, m.displayName);
      }
    }
    if (room.status === 'finished') {
      const declined = humanMembers.find(
        (m) => m.memberId !== userUid && m.rematchVote === 'no'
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
  }, [roomCode, room, humanMembers, userUid]);

  // Show gentle preset encouragement cheers from friends (no free-text chat!)
  useEffect(() => {
    if (!humanMembers.length) return;
    for (const m of humanMembers) {
      if (!m.cheerText || !m.cheerAtMs) continue;
      const lastSeen = seenCheersRef.current.get(m.memberId) || 0;
      if (m.cheerAtMs <= lastSeen) continue;
      seenCheersRef.current.set(m.memberId, m.cheerAtMs);
      if (m.memberId !== userUid && Date.now() - m.cheerAtMs < 10000) {
        setEffectToast(`${m.displayName}: ${m.cheerText}`);
        window.setTimeout(() => setEffectToast(null), 2600);
      }
    }
  }, [humanMembers, userUid]);

  // Listen for incoming skill effects
  useEffect(() => {
    if (!userUid || !effects.length) return;
    for (const fx of effects) {
      if (seenEffectsRef.current.has(fx.id)) continue;
      seenEffectsRef.current.add(fx.id);
      if (fx.targetId === userUid && fx.skillId === 'slow' && Date.now() - fx.createdAtMs < 8000) {
        // P0-4: Positive cheer effect only — never slows or penalizes opponents!
        setEffectToast(`💖 ${fx.fromName} gửi lời cổ vũ ấm áp tới bạn!`);
        window.setTimeout(() => setEffectToast(null), 2600);
      }
    }
  }, [effects, userUid]);

  // Reset or restore own match state strictly scoped by matchKey (prevents rematch carryover AND supports mid-match reload!)
  useEffect(() => {
    if (!room) return;
    const matchKey = makeMatchKey(room.roomCode, room.startedAtMs);
    if (room.status === 'lobby') {
      const existingFrozen = frozenResultsRef.current;
      // Clear frozen results when returning to lobby for a rematch (rematchCount incremented) or no match finished
      if (!existingFrozen || room.rematchCount > existingFrozen.rematchCount) {
        frozenResultsRef.current = null;
        setFrozenResults(null);
        hostLeftStickyRef.current = false;
        roomClosedStickyRef.current = false;
        setHostLeftSticky(false);
        setRoomClosedSticky(false);
        setRoomClosedBeforeFinalize(false);
        setFinalizingStatus(null);
        setPendingFinalizeNames([]);
        setFinalizeTimedOut(false);
        rewardedMatchKeyRef.current = null;
        flushedMatchKeyRef.current = null;
        localStateSeqRef.current = 0;
        flushedStateSeqRef.current = 0;
        finalizingStartedAtRef.current = null;
        finalizeInFlightRef.current = false;
        matchEndedRef.current = false;
        prevMatchKeyRef.current = null;
        highWaterRef.current.clear();
        setRewardSummary(null);
        setRewardLoading(false);
        setRematchNotice(null);
        setRematchBusy(false);
        setLobbyError(null);
        rematchTriggeredKeyRef.current = null;
        if (existingFrozen && room.rematchCount > existingFrozen.rematchCount && roomCode && userUid) {
          void setMemberReady(roomCode, userUid, room.hostId === userUid).catch(() => {});
        }
      }
      return;
    }

    if (room.status === 'playing' && roomCode && userUid && prevMatchKeyRef.current !== matchKey) {
      // LATE-JOIN GUARD: never write or initialize member doc for a late joiner not in participantIds!
      const isLateJoiner =
        Array.isArray(room.participantIds) &&
        room.participantIds.length > 0 &&
        !room.participantIds.includes(userUid);
      if (isLateJoiner) {
        prevMatchKeyRef.current = matchKey;
        return;
      }
      prevMatchKeyRef.current = matchKey;
      frozenResultsRef.current = null;
      setFrozenResults(null);
      hostLeftStickyRef.current = false;
      roomClosedStickyRef.current = false;
      setHostLeftSticky(false);
      setRoomClosedSticky(false);
      setRoomClosedBeforeFinalize(false);
      setFinalizingStatus(null);
      setPendingFinalizeNames([]);
      setFinalizeTimedOut(false);
      rewardedMatchKeyRef.current = null;
      flushedMatchKeyRef.current = null;
      localStateSeqRef.current = 0;
      flushedStateSeqRef.current = 0;
      finalizingStartedAtRef.current = null;
      finalizeInFlightRef.current = false;
      matchEndedRef.current = false;
      highWaterRef.current.clear();
      setSlowedUntilMs(0);
      setActiveBuffs({});
      setRewardSummary(null);
      setRewardLoading(false);
      setRematchNotice(null);
      setRematchBusy(false);
      setSkillCooldowns({ speed: 0, precision: 0, combo: 0, slow: 0 });
      setTimeLeft(Math.max(0, Math.ceil((room.endsAtMs - Date.now()) / 1000)));

      void ensureOwnMemberForMatch(roomCode, userUid, matchKey, {
        displayName: myDisplayName,
        charId: myMember?.charId || state.selectedChar,
        charStyle: normalizeCharacterStyle(myMember?.charStyle ?? state.characterStyle),
        viewAngle: normalizeViewAngle(myMember?.viewAngle ?? state.viewAngle),
      }).then(({ restored, member }) => {
        if (prevMatchKeyRef.current !== matchKey) return;
        const rejoin = restored
          ? extractRejoinMemberState(member, matchKey, MULTIPLAYER_BLEMISH_COUNT)
          : null;
        if (rejoin) {
          const restoredSpots = Array.from({ length: rejoin.spotsCleared }, (_, i) => i);
          setMyProgress(rejoin.progress);
          setMyScore(rejoin.score);
          setMyCombo(rejoin.combo);
          setMyMood(rejoin.mood);
          setClearedSpots(restoredSpots);
          setChallengeCount(rejoin.challengeCount);
          setChallengeDone(rejoin.challengeDone);
          challengeCountRef.current = rejoin.challengeCount;
          challengeDoneRef.current = rejoin.challengeDone;
          if (rejoin.displayName && rejoin.displayName !== 'Bạn Nhỏ Spa') {
            setGuestNameInput(rejoin.displayName);
          }
          const restoredSeq = sanitizeFlushSeq(member?.flushSeq);
          localStateSeqRef.current = Math.max(1, restoredSeq);
          flushedStateSeqRef.current = restoredSeq;
          lastLivePayloadRef.current = {
            matchKey,
            progress: rejoin.progress,
            score: rejoin.score,
            combo: rejoin.combo,
            spotsCleared: restoredSpots.length,
            challengeCount: rejoin.challengeCount,
            challengeDone: rejoin.challengeDone,
            mood: rejoin.mood,
            activeTool: rejoin.activeTool,
            finishedAtMs: rejoin.finishedAtMs,
          };
          return;
        }
        setMyProgress(0);
        setMyScore(0);
        setMyCombo(1);
        setMyMood('idle');
        setClearedSpots([]);
        setChallengeCount(0);
        setChallengeDone(false);
        challengeCountRef.current = 0;
        challengeDoneRef.current = false;
        lastLivePayloadRef.current = {
          matchKey,
          progress: 0,
          score: 0,
          combo: 1,
          spotsCleared: 0,
          challengeCount: 0,
          challengeDone: false,
          mood: 'idle',
          activeTool: activeToolRef.current,
          finishedAtMs: 0,
        };
        const ctx = canvasRef.current?.getContext('2d');
        if (ctx && canvasRef.current) {
          ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        }
      });
    }
  }, [room?.status, room?.startedAtMs, room?.roomCode, room?.rematchCount, room?.endsAtMs, roomCode, userUid]);

  // Countdown timer + exact millisecond endsAtMs lock (NO bot simulation, NO post-time-up taps!)
  useEffect(() => {
    if (!room || room.status !== 'playing' || !roomCode || !userUid) return;
    const matchKey = makeMatchKey(room.roomCode, room.startedAtMs);

    const engageTimeUpLock = () => {
      if (matchEndedRef.current) return;
      matchEndedRef.current = true;
      strokingRef.current = false;
      // Cancel any pending trailing sync timer immediately so post-end values never leak!
      if (trailingSyncTimerRef.current !== null) {
        window.clearTimeout(trailingSyncTimerRef.current);
        trailingSyncTimerRef.current = null;
      }
      setTimeLeft(0);
      setFinalizingStatus('Đang chốt kết quả…');
      void flushOwnFinalProgress(roomCode, matchKey, false).finally(() => {
        void finishRoomMatch(roomCode);
      });
    };

    const remainingMs = Math.max(0, room.endsAtMs - Date.now());
    let exactLockTimer: number | null = null;
    if (room.endsAtMs > 0 && remainingMs <= 0) {
      engageTimeUpLock();
    } else if (room.endsAtMs > 0) {
      exactLockTimer = window.setTimeout(engageTimeUpLock, remainingMs);
    }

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

      if (rem <= 0 || isMatchClockExpired(room.endsAtMs, now)) {
        engageTimeUpLock();
      }
    }, 1000);

    return () => {
      if (exactLockTimer !== null) {
        window.clearTimeout(exactLockTimer);
      }
      window.clearInterval(timer);
    };
  }, [room?.roomCode, room?.startedAtMs, room?.endsAtMs, room?.status, roomCode, userUid, flushOwnFinalProgress]);

  // End early once every participant reaches 100% so nobody farms post-finish strokes.
  useEffect(() => {
    if (!room || room.status !== 'playing' || !roomCode || !userUid || !isHost) return;
    if (Date.now() < room.startedAtMs || matchEndedRef.current) return;
    const ids = room.participantIds?.length ? room.participantIds : members.map((m) => m.memberId);
    if (ids.length < 2) return;
    const matchKey = makeMatchKey(room.roomCode, room.startedAtMs);
    const allDone = ids.every((id) =>
      id === userUid
        ? myProgress >= 100
        : members.some((m) => m.memberId === id && m.matchKey === matchKey && m.progress >= 100)
    );
    if (!allDone) return;
    matchEndedRef.current = true;
    setFinalizingStatus('Mọi người đã hoàn thành 100% — đang chốt kết quả…');
    void flushOwnFinalProgress(roomCode, matchKey, true).finally(() => {
      void finishRoomMatch(roomCode);
    });
  }, [room, roomCode, userUid, isHost, members, myProgress, flushOwnFinalProgress]);

  // Helper: check whether a human member is currently connected
  const isMemberConnected = useCallback(
    (m: RoomMember): boolean => {
      if (m.memberId === userUid) return true;
      return nowMs - m.lastHeartbeatMs <= STALE_LOBBY_MS;
    },
    [nowMs, userUid]
  );

  // Coordinated final flush & STRICT canonical freeze in Firestore rooms/{roomCode}.finalResults
  // NEVER falls back to a local invented snapshot! Keeps waiting/retrying until every member flushes
  // and Firestore stores a complete finalResults doc.
  useEffect(() => {
    if (!room || room.status !== 'finished' || !roomCode || !userUid) return;
    const matchKey = makeMatchKey(room.roomCode, room.startedAtMs);
    if (frozenResultsRef.current?.matchKey === matchKey) return;

    const isLateJoiner =
      Array.isArray(room.participantIds) &&
      room.participantIds.length > 0 &&
      !room.participantIds.includes(userUid);
    if (isLateJoiner) return;

    if (
      room.finalResults &&
      isCompleteFinalResults(
        room.finalResults,
        matchKey,
        lastMembersRef.current.map((m) => m.memberId)
      )
    ) {
      applyCanonicalFrozen(room.finalResults, room.hostId, {
        hostLeft: Boolean(room.hostLeft),
        roomClosed: false,
      });
      return;
    }

    matchEndedRef.current = true;
    recordBuildVersionSeen(BUILD_VERSION);
    if (finalizingStartedAtRef.current === null) {
      finalizingStartedAtRef.current = Date.now();
    }
    setFinalizeTimedOut(false);
    setFinalizingStatus('Đang chốt kết quả…');

    let stopped = false;
    let pollId: number | null = null;
    const stopPolling = () => {
      stopped = true;
      if (pollId !== null) {
        window.clearInterval(pollId);
        pollId = null;
      }
    };

    let lastFlushAttemptMs = 0;
    const ensureOwnFlushed = async (force = false): Promise<boolean> => {
      const res = await ensureOwnFlushedBeforeFinalize({
        matchKey,
        getFlushedMatchKey: () => flushedMatchKeyRef.current,
        getLocalSeq: () => localStateSeqRef.current,
        getFlushedSeq: () => flushedStateSeqRef.current,
        flushNow: () => flushOwnFinalProgress(roomCode, matchKey, false),
        force,
        lastAttemptMs: lastFlushAttemptMs,
        retryMs: FLUSH_RETRY_MS,
        nowMs: Date.now(),
      });
      lastFlushAttemptMs = res.lastAttemptMs;
      return res.ok;
    };

    const attemptFinalize = async () => {
      if (stopped || finalizeInFlightRef.current) return;
      if (frozenResultsRef.current?.matchKey === matchKey) {
        stopPolling();
        return;
      }
      const startedAt = finalizingStartedAtRef.current ?? Date.now();
      const timedOut = Date.now() - startedAt >= FINALIZE_TIMEOUT_MS;
      if (timedOut) {
        stopPolling();
        finalizeInFlightRef.current = true;
        try {
          await withTimeout(ensureOwnFlushed(true), FINALIZE_CALL_TIMEOUT_MS).catch(() => false);
          // Finalize honestly with DNF (0 score / 0 Coin / 0 XP) for disconnected players!
          const dnfRes = await withTimeout(finalizeRoomResults(roomCode, room.startedAtMs, userUid, {
            allowTimeoutDnf: true,
          }), FINALIZE_CALL_TIMEOUT_MS).catch(() => ({ status: 'error' as const }));
          if (!stopped && dnfRes.status === 'finalized' && isCompleteFinalResults(dnfRes.canonical, matchKey)) {
            applyCanonicalFrozen(dnfRes.canonical, room.hostId, {
              hostLeft: Boolean(lastRoomRef.current?.hostLeft),
              roomClosed: false,
            });
            return;
          }
        } finally {
          finalizeInFlightRef.current = false;
        }
        if (!stopped) {
          setFinalizeTimedOut(true);
          setFinalizingStatus(
            'Hết thời gian chờ chốt kết quả — có bạn bị mất kết nối trước khi gửi điểm cuối.'
          );
        }
        return;
      }

      finalizeInFlightRef.current = true;
      try {
        // Always await and confirm own final score/progress/challenge flush FIRST before reading finalize state!
        const ownFlushed = await withTimeout(ensureOwnFlushed(false), FINALIZE_CALL_TIMEOUT_MS).catch(() => false);
        if (stopped) return;
        if (!ownFlushed) {
          setFinalizingStatus('Đang chốt kết quả… (đang gửi dữ liệu cuối của bạn)');
          return;
        }

        const res = await withTimeout(finalizeRoomResults(roomCode, room.startedAtMs, userUid), FINALIZE_CALL_TIMEOUT_MS).catch(() => ({ status: 'error' as const }));
        if (stopped) return;

        if (res.status === 'finalized') {
          if (
            isCompleteFinalResults(
              res.canonical,
              matchKey,
              lastMembersRef.current.map((m) => m.memberId)
            )
          ) {
            stopPolling();
            applyCanonicalFrozen(res.canonical, room.hostId, {
              hostLeft: Boolean(lastRoomRef.current?.hostLeft),
              roomClosed: false,
            });
          } else {
            setPendingFinalizeNames([]);
            setFinalizingStatus('Đang chốt kết quả… (đang chờ đủ dữ liệu thành viên)');
          }
        } else if (res.status === 'missing_room') {
          stopPolling();
          roomClosedStickyRef.current = true;
          setRoomClosedSticky(true);
          setRoomClosedBeforeFinalize(true);
          setFinalizingStatus(null);
          setPendingFinalizeNames([]);
          setFinalizeTimedOut(false);
        } else if (res.status === 'waiting') {
          setPendingFinalizeNames(res.pendingNames);
          if (Date.now() - startedAt >= FINALIZE_TIMEOUT_MS) {
            stopPolling();
            setFinalizeTimedOut(true);
            setFinalizingStatus(
              'Hết thời gian chờ chốt kết quả — có bạn bị mất kết nối trước khi gửi điểm cuối.'
            );
          } else {
            setFinalizingStatus('Đang chốt kết quả…');
          }
        } else if (res.status === 'error') {
          setFinalizingStatus('Đang chốt kết quả… (đang thử đồng bộ lại với máy chủ)');
        }
      } finally {
        finalizeInFlightRef.current = false;
      }
    };

    void attemptFinalize();
    pollId = window.setInterval(() => {
      void attemptFinalize();
    }, FINALIZE_POLL_MS);
    return () => stopPolling();
  }, [
    room?.status,
    room?.roomCode,
    room?.startedAtMs,
    room?.hostId,
    room?.hostLeft,
    room?.finalResults,
    roomCode,
    userUid,
    finalizeRetryNonce,
    flushOwnFinalProgress,
    applyCanonicalFrozen,
  ]);

  // Single Source of Truth for bed panels & live leaderboard:
  // - Own row: local live state immediately (monotonic clamped, zero lag)
  // - Remote rows: ONLY synced Firestore data matching the CURRENT matchKey!
  //   If remote doc has NOT synced for this matchKey yet, displays neutral syncing state (0đ / "Đang đồng bộ...").
  const liveSyncedMembers: DisplayRoomMember[] = useMemo(() => {
    const matchKey = room ? makeMatchKey(room.roomCode, room.startedAtMs) : '';
    const hw = highWaterRef.current;
    const isPlayingOrFinishing =
      (room?.status === 'playing' || room?.status === 'finished') && Boolean(matchKey);

    // Once finalResults is frozen, EVERY ranking panel reads STRICTLY from frozenResults.rankedMembers
    // via resolveFrozenPanelMembers (never live member values: live 1655/78% -> frozen 1602/74%).
    const frozenPanel = resolveFrozenPanelMembers(
      frozenResults,
      matchKey || frozenResults?.matchKey
    );
    if (frozenPanel) {
      return frozenPanel;
    }

    const combined = mergeParticipantsForLivePanel(
      humanMembers,
      room?.participantIds,
      isPlayingOrFinishing,
      peerInfoCacheRef.current
    );

    return combined.map((m) => {
      const isMe = m.memberId === userUid && isPlayingOrFinishing && prevMatchKeyRef.current === matchKey;
      const docMatchesMatch = Boolean(matchKey && m.matchKey === matchKey && !m.isMissingDoc);

      if (isMe) {
        const hwKey = `${matchKey}:${m.memberId}`;
        const prev = hw.get(hwKey);
        const rawScore = Math.max(docMatchesMatch ? sanitizeScore(m.score) : 0, sanitizeScore(myScore));
        const rawProg = Math.max(docMatchesMatch ? sanitizeProgress(m.progress) : 0, sanitizeProgress(myProgress));
        const safeScore = prev ? Math.max(prev.score, rawScore) : rawScore;
        const safeProg = prev ? Math.max(prev.progress, rawProg) : rawProg;
        hw.set(hwKey, { score: safeScore, progress: safeProg });
        return {
          ...m,
          score: safeScore,
          progress: safeProg,
          combo: Math.max(docMatchesMatch ? sanitizeCombo(m.combo) : 1, sanitizeCombo(myCombo)),
          spotsCleared: Math.max(docMatchesMatch ? m.spotsCleared : 0, clearedSpots.length),
          challengeCount: Math.max(docMatchesMatch ? (m.challengeCount ?? 0) : 0, challengeCount),
          challengeDone: Boolean((docMatchesMatch && m.challengeDone) || challengeDone),
          mood: myMood,
          activeTool,
          syncedForMatch: true,
          isMissingDoc: false,
        };
      }

      if (!isPlayingOrFinishing || !docMatchesMatch) {
        return {
          ...m,
          score: 0,
          progress: 0,
          combo: 1,
          spotsCleared: 0,
          challengeCount: 0,
          challengeDone: false,
          syncedForMatch: false,
          isMissingDoc: Boolean(m.isMissingDoc),
        };
      }

      const hwKey = `${matchKey}:${m.memberId}`;
      const prev = hw.get(hwKey);
      const safeScore = prev ? Math.max(prev.score, sanitizeScore(m.score)) : sanitizeScore(m.score);
      const safeProg = prev ? Math.max(prev.progress, sanitizeProgress(m.progress)) : sanitizeProgress(m.progress);
      hw.set(hwKey, { score: safeScore, progress: safeProg });
      return {
        ...m,
        score: safeScore,
        progress: safeProg,
        combo: sanitizeCombo(m.combo),
        spotsCleared: m.spotsCleared,
        syncedForMatch: true,
        isMissingDoc: false,
      };
    });
  }, [
    frozenResults,
    humanMembers,
    userUid,
    room?.status,
    room?.roomCode,
    room?.startedAtMs,
    room?.participantIds,
    myScore,
    myProgress,
    myCombo,
    clearedSpots.length,
    challengeCount,
    challengeDone,
    myMood,
    activeTool,
  ]);

  // RANKING RULE: Strictly by synced score descending; completion % ONLY breaks ties!
  const rankedMembers = useMemo(
    () => (frozenResults ? liveSyncedMembers : sortMembersByScoreThenProgress(liveSyncedMembers)),
    [frozenResults, liveSyncedMembers]
  );

  // Kept unconditionally above all early returns to preserve React hook order across views.
  const myFinalEntry: FinalResultMember | null = useMemo(
    () => (frozenResults ? frozenResults.rankedMembers.find((m) => m.memberId === userUid) || null : null),
    [frozenResults, userUid]
  );

  // Detect late-join spectator (never allowed to enter running arena, score, earn Coin, or affect leaderboard)
  const isLateJoinSpectator = Boolean(
    userUid &&
      ((room &&
        room.status !== 'lobby' &&
        (Array.isArray(room.participantIds) && room.participantIds.length > 0
          ? !room.participantIds.includes(userUid)
          : !humanMembers.some(
              (m) =>
                m.memberId === userUid &&
                (room.startedAtMs === 0 || m.matchKey === makeMatchKey(room.roomCode, room.startedAtMs))
            ))) ||
        (frozenResults && !frozenResults.rankedMembers.some((m) => m.memberId === userUid)))
  );

  // Detect different build versions among players in the same room
  const buildMismatchVersion = useMemo(() => {
    if (room?.buildVersion && hasBuildMismatch(room.buildVersion)) {
      return room.buildVersion;
    }
    const peerMismatch = humanMembers.find((m) => hasBuildMismatch(m.buildVersion));
    return peerMismatch?.buildVersion || null;
  }, [room?.buildVersion, humanMembers]);

  // Settle rewards STRICTLY from canonical frozenResults (ONE formula, ONE idempotent credit per player/match!)
  const applyMatchReward = useCallback(
    async (canonical: FinalMatchResults) => {
      if (!userUid || isLateJoinSpectator) return;
      const myEntry = canonical.rankedMembers.find((m) => m.memberId === userUid);
      if (!myEntry) {
        setRewardLoading(false);
        setRewardSummary({
          matchKey: canonical.matchKey,
          rank: 4,
          rankCoins: 0,
          challengeCoins: 0,
          challengeDone: false,
          totalCoins: 0,
          expGained: 0,
          newCoins: state.coins,
          newLevel: state.level,
          newExp: state.exp,
          alreadyApplied: false,
          error: 'Bạn không nằm trong danh sách người chơi gốc của ván này nên không nhận thưởng.',
        });
        return;
      }

      if (myEntry.dnf) {
        setRewardLoading(false);
        setRewardSummary({
          matchKey: canonical.matchKey,
          rank: myEntry.rank,
          rankCoins: 0,
          challengeCoins: 0,
          challengeDone: false,
          totalCoins: 0,
          expGained: 0,
          newCoins: state.coins,
          newLevel: state.level,
          newExp: state.exp,
          alreadyApplied: false,
          error: 'Thiết bị chưa kịp đồng bộ cuối trận (DNF) nên không cộng Coin/XP ảo.',
        });
        return;
      }

      setRewardLoading(true);
      const summary = await onFinishMultiplayer({
        roomCode: canonical.roomCode,
        rematchCount: canonical.rematchCount,
        startedAtMs: canonical.startedAtMs,
        matchKey: canonical.matchKey,
        rank: myEntry.rank,
        score: myEntry.score,
        challengeDone: myEntry.challengeDone,
        rankCoins: myEntry.rankCoins,
        challengeCoins: myEntry.challengeCoins,
        totalCoins: myEntry.totalCoins,
        expGained: myEntry.expGained,
      });
      setRewardSummary(summary);
      setRewardLoading(false);
      if (!summary.error) {
        audioEngine.playChime(myEntry.rank === 1 ? 'levelup' : 'complete');
      }
    },
    [userUid, isLateJoinSpectator, onFinishMultiplayer, state.coins, state.level, state.exp]
  );

  useEffect(() => {
    if (!frozenResults || !userUid || isLateJoinSpectator) return;
    if (rewardedMatchKeyRef.current === frozenResults.matchKey) return;
    rewardedMatchKeyRef.current = frozenResults.matchKey;
    void applyMatchReward(frozenResults);
  }, [frozenResults, userUid, isLateJoinSpectator, applyMatchReward]);

  // Automatic Rematch transition when ALL remaining connected human players vote 'yes'
  const activeMembersForRematch = useMemo(
    () => humanMembers.filter((m) => isMemberConnected(m)),
    [humanMembers, isMemberConnected]
  );
  const connectedHumans = activeMembersForRematch;

  useEffect(() => {
    if (!room || room.status !== 'finished' || !roomCode || !isHost) return;
    const rematchKey = `${room.roomCode}_${room.startedAtMs}_${room.rematchCount}`;
    if (rematchTriggeredKeyRef.current === rematchKey) return;
    if (connectedHumans.length < 2) return;
    const allHumansAgreed = connectedHumans.every((m) => m.rematchVote === 'yes');
    if (allHumansAgreed) {
      rematchTriggeredKeyRef.current = rematchKey;
      void triggerRematch(roomCode, room.rematchCount, humanMembers);
    }
  }, [room, roomCode, isHost, connectedHumans, humanMembers]);

  // Detect host missing, departed, or disconnected in lobby/finished
  const activeHostId = room?.hostId || frozenHostId || '';
  const hostMember = useMemo(
    () => (activeHostId ? humanMembers.find((m) => m.memberId === activeHostId) || null : null),
    [activeHostId, humanMembers]
  );
  const hostDisconnected = Boolean(
    !isHost &&
      (room?.hostLeft ||
        hostLeftSticky ||
        roomClosedSticky ||
        (room &&
          humanMembers.length > 0 &&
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
    return sanitizeUserError(err, fallback);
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
        '',
        state.selectedChar,
        normalizeCharacterStyle(state.characterStyle),
        normalizeViewAngle(state.viewAngle)
      );
      setRoomCode(code);
    } catch (err) {
      setErrorMsg(formatRealError(err, 'Chưa thể tạo phòng online.'));
    } finally {
      setBusy(false);
    }
  };

  const handleApplyLook = async (
    nextCharId: string,
    nextStyle: CharacterStyle,
    nextAngle: CharacterViewAngle
  ) => {
    const safeStyle = normalizeCharacterStyle(nextStyle);
    const safeAngle = normalizeViewAngle(nextAngle);
    const safeCharId = CHARACTERS.some((c) => c.id === nextCharId) ? nextCharId : state.selectedChar;
    audioEngine.playChime('click');
    if (onApplyLook) {
      onApplyLook(safeCharId, safeStyle, safeAngle);
    } else {
      onSelectChar?.(safeCharId);
      onChangeStyle?.(safeStyle);
      onChangeViewAngle?.(safeAngle);
    }
    if (roomCode && userUid && room?.status === 'lobby') {
      setLookBusy(true);
      setLobbyError(null);
      try {
        await updateMemberCharacter(roomCode, userUid, safeCharId, safeStyle, safeAngle);
      } catch (err) {
        setLobbyError(formatRealError(err, 'Chưa đồng bộ được nhân vật & phong cách.'));
      } finally {
        setLookBusy(false);
      }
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
        '',
        state.selectedChar,
        normalizeCharacterStyle(state.characterStyle),
        normalizeViewAngle(state.viewAngle)
      );
      // Defense-in-depth: never let a fresh non-participant enter a running match arena!
      if (
        joined.status !== 'lobby' &&
        Array.isArray(joined.participantIds) &&
        joined.participantIds.length > 0 &&
        !joined.participantIds.includes(session.uid)
      ) {
        setErrorMsg(
          'Trận đấu đã bắt đầu — bạn không thể vào giữa chừng. Hãy đợi ván sau hoặc tạo phòng mới nhé!'
        );
        return;
      }
      setRoomCode(joined.roomCode);
    } catch (err) {
      const raw = formatRealError(err, 'Không vào được phòng.');
      if (raw.includes('Không tìm thấy phòng')) {
        setErrorMsg(
          `Không tìm thấy phòng "${cleanedCode}" — mã có thể đã hết hạn hoặc phòng đã đóng. Hãy nhờ bạn gửi link mời mới nhé!`
        );
      } else if (/permission-denied/i.test(raw)) {
        setErrorMsg(
          `Chưa vào được phòng "${cleanedCode}" vì quyền truy cập phòng đang tạm chặn. Bạn nhờ chủ phòng kiểm tra quyền Firestore hoặc tạo phòng mới sau khi cập nhật nhé! (Mã hỗ trợ: permission-denied)`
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
    setPendingInviteShareCode(targetCode);
  };

  const confirmCopyInviteLink = async () => {
    const targetCode = pendingInviteShareCode;
    setPendingInviteShareCode(null);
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
    rewardedMatchKeyRef.current = null;
    frozenResultsRef.current = null;
    frozenHostIdRef.current = '';
    hostLeftStickyRef.current = false;
    roomClosedStickyRef.current = false;
    flushedMatchKeyRef.current = null;
    localStateSeqRef.current = 0;
    flushedStateSeqRef.current = 0;
    finalizingStartedAtRef.current = null;
    finalizeInFlightRef.current = false;
    matchEndedRef.current = false;
    setFrozenResults(null);
    setFrozenHostId('');
    setHostLeftSticky(false);
    setRoomClosedSticky(false);
    setRoomClosedBeforeFinalize(false);
    setFinalizingStatus(null);
    setPendingFinalizeNames([]);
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
    const alreadyClosed = roomClosedStickyRef.current;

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
      setRematchNotice(
        'Cần ít nhất 2 người chơi để đấu lại — đang chờ bạn bè quay lại hoặc hãy tạo phòng mới nhé!'
      );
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

  // Fast progress sync (~900ms) with trailing flush AND immediate send on challenge completion / 100%.
  // ALWAYS reads the truly latest lastLivePayloadRef + localStateSeqRef at send time so older closures never downgrade newer data.
  const pushProgressThrottled = useCallback(
    (matchKey: string, forceImmediate = false) => {
      if (
        !roomCode ||
        !userUid ||
        !matchKey ||
        isMatchInputLocked({
          status: lastRoomRef.current?.status ?? null,
          startedAtMs: lastRoomRef.current?.startedAtMs ?? null,
          endsAtMs: lastRoomRef.current?.endsAtMs ?? null,
          nowMs: Date.now(),
          matchEnded: matchEndedRef.current,
          hasFinalResults: Boolean(frozenResultsRef.current || lastRoomRef.current?.finalResults),
        })
      ) {
        return;
      }
      const now = Date.now();
      const sendLatestNow = () => {
        if (
          isMatchInputLocked({
            status: lastRoomRef.current?.status ?? null,
            startedAtMs: lastRoomRef.current?.startedAtMs ?? null,
          endsAtMs: lastRoomRef.current?.endsAtMs ?? null,
            nowMs: Date.now(),
            matchEnded: matchEndedRef.current,
            hasFinalResults: Boolean(frozenResultsRef.current || lastRoomRef.current?.finalResults),
          })
        ) {
          return;
        }
        const latest = lastLivePayloadRef.current;
        if (latest.matchKey !== matchKey) return;
        const sendTime = Date.now();
        lastSyncRef.current = sendTime;
        const sentSeq = Math.max(1, localStateSeqRef.current);
        if (localStateSeqRef.current < sentSeq) {
          localStateSeqRef.current = sentSeq;
        }
        const finAt =
          latest.finishedAtMs > 0
            ? latest.finishedAtMs
            : latest.progress >= 100
              ? sendTime
              : 0;
        if (finAt > 0 && latest.finishedAtMs === 0) {
          lastLivePayloadRef.current = { ...latest, finishedAtMs: finAt };
        }
        void syncMemberProgress(roomCode, userUid, {
          matchKey,
          progress: latest.progress,
          score: latest.score,
          combo: latest.combo,
          spotsCleared: latest.spotsCleared,
          challengeCount: latest.challengeCount,
          challengeDone: latest.challengeDone,
          flushSeq: sentSeq,
          mood: latest.mood,
          activeTool: latest.activeTool,
          displayName: myDisplayName,
          charId: myMember?.charId || state.selectedChar,
          charStyle: normalizeCharacterStyle(myMember?.charStyle ?? state.characterStyle),
          viewAngle: normalizeViewAngle(myMember?.viewAngle ?? state.viewAngle),
          ...(finAt > 0 ? { finishedAtMs: finAt } : {}),
        }).then((ok) => {
          if (ok && sentSeq > flushedStateSeqRef.current) {
            // Note: do NOT set flushedMatchKeyRef here (only flushOwnFinalProgress stamps flushedForMatchKey).
            flushedStateSeqRef.current = Math.max(flushedStateSeqRef.current, 0);
          }
        });
      };

      const latestProg = lastLivePayloadRef.current.progress;
      if (
        forceImmediate ||
        latestProg >= 100 ||
        now - lastSyncRef.current >= PROGRESS_SYNC_THROTTLE_MS
      ) {
        if (trailingSyncTimerRef.current !== null) {
          window.clearTimeout(trailingSyncTimerRef.current);
          trailingSyncTimerRef.current = null;
        }
        sendLatestNow();
      } else if (trailingSyncTimerRef.current === null) {
        const delay = Math.max(80, PROGRESS_SYNC_THROTTLE_MS - (now - lastSyncRef.current));
        trailingSyncTimerRef.current = window.setTimeout(() => {
          trailingSyncTimerRef.current = null;
          sendLatestNow();
        }, delay);
      }
    },
    [roomCode, userUid, myDisplayName, myMember?.charId, myMember?.charStyle, myMember?.viewAngle, state.selectedChar, state.characterStyle, state.viewAngle]
  );

  // Clean up trailing sync timer
  useEffect(() => {
    return () => {
      if (trailingSyncTimerRef.current !== null) {
        window.clearTimeout(trailingSyncTimerRef.current);
      }
    };
  }, []);

  // Interactive stroke on own spa bed canvas
  const applyBedStroke = (clientX: number, clientY: number) => {
    const nowLock = Date.now();
    if (
      !room ||
      isMatchInputLocked({
        status: room.status,
        startedAtMs: room.startedAtMs,
        endsAtMs: room.endsAtMs,
        nowMs: nowLock,
        matchEnded: matchEndedRef.current,
        hasFinalResults: Boolean(frozenResultsRef.current || room.finalResults),
        isLateJoinSpectator,
      })
    ) {
      if (room && isMatchClockExpired(room.endsAtMs, nowLock)) {
        matchEndedRef.current = true;
      }
      strokingRef.current = false;
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * canvas.width;
    const py = ((clientY - rect.top) / rect.height) * canvas.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      if (activeTool === 'foam') {
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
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

    const matchKey = makeMatchKey(room.roomCode, room.startedAtMs);
    const now = Date.now();
    // P0-4 Normalized anti-spam scoring: enforce minimum interval & movement distance!
    const prevStroke = lastBedStrokeRef.current;
    const dtMs = prevStroke.t > 0 ? now - prevStroke.t : 300;
    if (dtMs < 110) return;
    const moveDist = prevStroke.t > 0 ? Math.hypot(px - prevStroke.x, py - prevStroke.y) : 12;
    const clampedDist = Math.min(30, moveDist);
    lastBedStrokeRef.current = { t: now, x: px, y: py };

    // P0-4: Positive skills only (no slowing opponents!).
    const speedMul = activeBuffs.speed > now ? 1.35 : 1.0;
    const comboMul = activeBuffs.combo > now ? 1.5 : 1.0;
    const distFactor = Math.max(0.55, Math.min(1.15, clampedDist / 16));

    const nextProg = sanitizeProgressFloat(Math.max(myProgress, myProgress + 2.3 * speedMul * distFactor));
    // Deterministic calm rhythm combo (no Math.random())
    const nextCombo =
      dtMs >= 160 && dtMs <= 1400 && clampedDist >= 4
        ? sanitizeCombo(Math.min(8, myCombo + 1))
        : dtMs > 1400
          ? 1
          : myCombo;
    const crossedFinish = myProgress < 100 && nextProg >= 100;
    const strokePoints = myProgress >= 100
      ? Math.round(6 * comboMul)
      : Math.round(42 * (1 + (Math.min(8, nextCombo) - 1) * 0.06) * comboMul * distFactor);
    const nextScore = sanitizeScore(
      Math.max(myScore, myScore + strokePoints + (crossedFinish ? COMPLETION_BONUS_POINTS : 0))
    );
    if (crossedFinish) {
      setEffectToast(`🏁 Hoàn thành 100%! +${COMPLETION_BONUS_POINTS} điểm thưởng`);
      window.setTimeout(() => setEffectToast(null), 2600);
    }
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

    let nextChallengeCount = challengeCountRef.current;
    let nextChallengeDone = challengeDoneRef.current;
    let justCompletedChallenge = false;

    if (!challengeDoneRef.current && room.challenge.targetTool === activeTool) {
      nextChallengeCount = sanitizeChallengeCount(challengeCountRef.current + 1);
      challengeCountRef.current = nextChallengeCount;
      setChallengeCount(nextChallengeCount);
      if (nextChallengeCount >= room.challenge.targetCount) {
        challengeDoneRef.current = true;
        nextChallengeDone = true;
        justCompletedChallenge = true;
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
      nextChallengeDone = true;
      justCompletedChallenge = true;
      setChallengeDone(true);
      audioEngine.playChime('step');
      setEffectToast(`🎉 Đạt chuỗi Combo! +${room.challenge.bonusCoins} Coin`);
      window.setTimeout(() => setEffectToast(null), 2600);
    }

    const finAt =
      lastLivePayloadRef.current.finishedAtMs > 0
        ? lastLivePayloadRef.current.finishedAtMs
        : nextProg >= 100
          ? now
          : 0;

    setMyProgress(nextProg);
    setMyCombo(nextCombo);
    setMyScore(nextScore);
    setMyMood(nextMood);
    localStateSeqRef.current += 1;
    lastLivePayloadRef.current = {
      matchKey,
      progress: nextProg,
      score: nextScore,
      combo: nextCombo,
      spotsCleared: clearedSpots.length,
      challengeCount: nextChallengeCount,
      challengeDone: nextChallengeDone,
      mood: nextMood,
      activeTool,
      finishedAtMs: finAt,
    };

    audioEngine.playTool(activeTool);
    pushProgressThrottled(matchKey, justCompletedChallenge || nextProg >= 100);

    if (nextProg >= 100 && roomCode) {
      void flushOwnFinalProgress(roomCode, matchKey, true).then(() => {
        if (isHost) {
          const activeParticipants = lastMembersRef.current.filter(
            (m) => m.memberId === userUid || Date.now() - m.lastHeartbeatMs <= STALE_LOBBY_MS
          );
          const allDone = activeParticipants.every((m) =>
            m.memberId === userUid
              ? true
              : m.matchKey === matchKey && m.progress >= 100
          );
          if (allDone) {
            matchEndedRef.current = true;
            void finishRoomMatch(roomCode);
          }
        }
      });
    }
  };

  const handlePopBlemish = (idx: number) => {
    const nowLock = Date.now();
    if (
      !room ||
      isMatchInputLocked({
        status: room.status,
        startedAtMs: room.startedAtMs,
        endsAtMs: room.endsAtMs,
        nowMs: nowLock,
        matchEnded: matchEndedRef.current,
        hasFinalResults: Boolean(frozenResultsRef.current || room.finalResults),
        isLateJoinSpectator,
      }) ||
      clearedSpots.includes(idx)
    ) {
      if (room && isMatchClockExpired(room.endsAtMs, nowLock)) {
        matchEndedRef.current = true;
      }
      strokingRef.current = false;
      return;
    }
    const matchKey = makeMatchKey(room.roomCode, room.startedAtMs);
    const nextSpots = [...clearedSpots, idx];
    const now = Date.now();
    const precMul = activeBuffs.precision > now ? 1.5 : 1.0;
    const nextProg = sanitizeProgressFloat(Math.max(myProgress, myProgress + 6.5 * precMul));
    const nextScore = sanitizeScore(
      Math.max(myScore, myScore + Math.round(55 * myCombo * precMul))
    );

    let nextChallengeCount = challengeCountRef.current;
    let nextChallengeDone = challengeDoneRef.current;
    let justCompletedChallenge = false;

    if (!challengeDoneRef.current && room.challenge.targetTool === 'extract') {
      nextChallengeCount = nextSpots.length;
      challengeCountRef.current = nextChallengeCount;
      setChallengeCount(nextChallengeCount);
      if (nextSpots.length >= room.challenge.targetCount) {
        challengeDoneRef.current = true;
        nextChallengeDone = true;
        justCompletedChallenge = true;
        setChallengeDone(true);
        setEffectToast(`🎉 Hoàn thành thử thách gắp mụn! +${room.challenge.bonusCoins} Coin`);
        window.setTimeout(() => setEffectToast(null), 2600);
      }
    }

    const finAt =
      lastLivePayloadRef.current.finishedAtMs > 0
        ? lastLivePayloadRef.current.finishedAtMs
        : nextProg >= 100
          ? now
          : 0;

    setClearedSpots(nextSpots);
    setMyProgress(nextProg);
    setMyScore(nextScore);
    setMyMood('tickle');
    localStateSeqRef.current += 1;
    lastLivePayloadRef.current = {
      matchKey,
      progress: nextProg,
      score: nextScore,
      combo: myCombo,
      spotsCleared: nextSpots.length,
      challengeCount: nextChallengeCount,
      challengeDone: nextChallengeDone,
      mood: 'tickle',
      activeTool,
      finishedAtMs: finAt,
    };
    audioEngine.playPop();

    pushProgressThrottled(matchKey, justCompletedChallenge || nextProg >= 100);

    if (nextProg >= 100 && roomCode) {
      void flushOwnFinalProgress(roomCode, matchKey, true).then(() => {
        if (isHost) {
          const activeParticipants = lastMembersRef.current.filter(
            (m) => m.memberId === userUid || Date.now() - m.lastHeartbeatMs <= STALE_LOBBY_MS
          );
          const allDone = activeParticipants.every((m) =>
            m.memberId === userUid
              ? true
              : m.matchKey === matchKey && m.progress >= 100
          );
          if (allDone) {
            matchEndedRef.current = true;
            void finishRoomMatch(roomCode);
          }
        }
      });
    }
  };

  const handleUseSkill = async (skillId: SkillCardId) => {
    const nowLock = Date.now();
    if (
      !room ||
      !roomCode ||
      !userUid ||
      isMatchInputLocked({
        status: room.status,
        startedAtMs: room.startedAtMs,
        endsAtMs: room.endsAtMs,
        nowMs: nowLock,
        matchEnded: matchEndedRef.current,
        hasFinalResults: Boolean(frozenResultsRef.current || room.finalResults),
        isLateJoinSpectator,
      })
    ) {
      if (room && isMatchClockExpired(room.endsAtMs, nowLock)) {
        matchEndedRef.current = true;
      }
      strokingRef.current = false;
      return;
    }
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
        const nextUncleared = Array.from({ length: MULTIPLAYER_BLEMISH_COUNT }).findIndex(
          (_, idx) => !clearedSpots.includes(idx)
        );
        if (nextUncleared >= 0) handlePopBlemish(nextUncleared);
      }
      setEffectToast(`${def.icon} Kích hoạt ${def.name} (${def.durationSec}s)!`);
      window.setTimeout(() => setEffectToast(null), 2000);
    } else if (skillId === 'slow') {
      const friend = rankedMembers.find((m) => m.memberId !== userUid);
      if (friend) {
        await sendSkillEffect(
          roomCode,
          userUid,
          myDisplayName,
          friend.memberId,
          'slow',
          def.durationSec * 1000
        );
        setEffectToast(`💖 Đã gửi lời cổ vũ ấm áp tới ${friend.displayName}!`);
        window.setTimeout(() => setEffectToast(null), 2200);
      }
    }
  };

  // ================= VIEW 1: ROOM ENTRY (or Room Closed Notice) =================
  // NEVER kick player back to Entry if frozenResults is active!
  if (roomClosedBeforeFinalize && !frozenResults) {
    return (
      <section className="animate-screen-reveal relative z-10 flex-1 w-full max-w-full min-w-0 overflow-y-auto overflow-x-clip px-4 py-6 md:px-10 flex flex-col items-center justify-start sm:justify-center">
        <div className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-7 text-center shadow-2xl border border-amber-200 space-y-4">
          <WifiOff className="h-10 w-10 text-amber-500 mx-auto" />
          <h3 className="text-xl font-black text-violet-950">
            Phòng đã đóng trước khi kịp chốt kết quả
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Để tránh lệch điểm giữa các thiết bị, trò chơi chưa hiển thị kết quả ước tính và chưa cộng Coin cho ván này. Bạn có thể quay lại để tạo hoặc vào phòng mới.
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

  if ((!roomCode || !room) && !frozenResults) {
    return (
      <section className="animate-screen-reveal relative z-10 flex-1 w-full max-w-full min-w-0 overflow-y-auto overflow-x-clip px-2.5 py-2 md:px-5 md:py-3 flex flex-col items-center justify-start">
        <div className="w-full max-w-[980px] min-w-0 rounded-3xl bg-white/95 border border-white p-3 sm:p-4 md:p-5 shadow-[0_14px_38px_rgba(76,29,149,0.12)]">
          {/* Compact header with Back button so Entry actions stay above the fold on phone portrait & desktop */}
          <div className="flex items-center justify-between gap-2 mb-2.5 pb-2 border-b border-purple-100">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => onNavigate('home')}
                aria-label="Quay lại Trang chủ"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-purple-200 bg-purple-50 text-violet-900 hover:bg-purple-100 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h2
                  className="text-base sm:text-xl font-bold text-violet-950 leading-tight"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Chơi cùng bạn (Mã phòng riêng tư)
                </h2>
                <p className="text-[10.5px] sm:text-xs text-slate-600 leading-snug">
                  Chỉ vào bằng mã mời · Không ghép người lạ · {RANKING_RULE_TEXT}
                </p>
              </div>
            </div>
            <span className="hidden sm:inline-block rounded-md bg-purple-50 border border-purple-200 px-2 py-0.5 font-mono text-[10px] font-bold text-violet-800 shrink-0">
              {BUILD_LABEL}
            </span>
          </div>

          {roomDeletedNotice && (
            <div className="mb-2 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-950">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
              <span className="flex-1 min-w-0">{roomDeletedNotice}</span>
              <button
                type="button"
                onClick={() => {
                  resetRoomLocal();
                  setRoomDeletedNotice(null);
                }}
                className="rounded-full bg-amber-200 px-3 py-0.5 text-[11px] font-bold text-amber-950 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          )}

          {inviteNotice && (
            <div className="mb-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-[11px] font-bold text-emerald-900">
              {inviteNotice}
            </div>
          )}

          {errorMsg && (
            <div className="mb-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-1.5 text-[11px] font-semibold text-rose-700 break-words">
              {errorMsg}
            </div>
          )}

          {/* Create + Join come FIRST on phone portrait (order-1) so BOTH buttons are above the fold without scrolling,
              and stay on the RIGHT column on desktop (lg:order-2) for balanced 2-column fit on 1024x600 & 1366x768. */}
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] gap-2.5 sm:gap-3 items-stretch min-w-0">
            {/* ACTIONS: Create Room + Join Room ("Vào phòng") — ALWAYS visible above the fold */}
            <div className="order-1 lg:order-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2 min-w-0">
              <button
                type="button"
                disabled={busy}
                onClick={handleCreateRoom}
                className="flex flex-col items-center justify-center gap-1 rounded-2xl bg-gradient-to-br from-pink-500 to-violet-500 px-3 py-2.5 sm:py-3.5 text-white shadow-md hover:-translate-y-0.5 transition-all cursor-pointer min-h-[78px] lg:flex-1"
              >
                <div className="flex items-center gap-1.5">
                  <Plus className="h-5 w-5 shrink-0" />
                  <span className="text-base sm:text-lg font-extrabold leading-tight">Tạo phòng mới</span>
                </div>
                <span className="text-[10.5px] opacity-95 text-center leading-snug">
                  2–4 người chơi · Giường trống để trống (không BOT)
                </span>
              </button>

              <form
                onSubmit={handleJoinRoom}
                className="flex flex-col justify-center gap-1.5 rounded-2xl border-2 border-purple-100 bg-purple-50/70 p-2.5 sm:p-3"
              >
                <div className="text-xs sm:text-sm font-extrabold text-violet-950 flex items-center gap-1.5 leading-tight">
                  <LogIn className="h-4 w-4 text-violet-600 shrink-0" />
                  Vào phòng bằng mã mời
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    maxLength={8}
                    placeholder="VD: AB12CD"
                    aria-label="Mã phòng mời"
                    className="min-w-0 flex-1 min-h-[42px] rounded-xl border border-purple-200 bg-white px-2.5 py-1.5 text-center text-sm sm:text-base font-black tracking-widest text-violet-950 uppercase focus:outline-none focus:ring-2 focus:ring-pink-400"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[42px] shrink-0 rounded-xl bg-violet-600 px-3.5 sm:px-4 text-xs sm:text-sm font-bold text-white hover:bg-violet-700 cursor-pointer whitespace-nowrap"
                  >
                    {busy ? 'Đang vào...' : 'Vào phòng'}
                  </button>
                </div>
              </form>
            </div>

            {/* CUSTOMIZATION: Safe Name + Style/Character/Angle Picker */}
            <div className="order-2 lg:order-1 flex flex-col gap-2 min-w-0">
              <div className="rounded-2xl border border-sky-200 bg-sky-50/90 p-2.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <label
                    htmlFor="guest-mp-name"
                    className="text-[11px] font-extrabold text-sky-950"
                  >
                    Tên dễ thương {isGuestView && '(Khách, không cần đăng nhập)'}
                  </label>
                  {isGuestView && (
                    <button
                      type="button"
                      onClick={onRequestAuth}
                      className="text-[10.5px] font-bold text-violet-700 hover:underline cursor-pointer"
                    >
                      Đăng nhập (tùy chọn)
                    </button>
                  )}
                </div>
                {isGuestView && (
                  <p className="rounded-xl bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-900 leading-snug">
                    Chơi khách KHÔNG lưu lên Bảng vinh danh chính thức.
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
                  className="w-full min-h-[38px] rounded-xl border border-sky-200 bg-white px-2.5 py-1 text-sm font-bold text-violet-950 focus:outline-none focus:ring-2 focus:ring-pink-400"
                />
                <div className="flex flex-wrap gap-1">
                  {SAFE_SUGGESTED_NAMES.slice(0, 8).map((sn) => (
                    <button
                      key={sn}
                      type="button"
                      onClick={() => {
                        setGuestNameInput(sn);
                        onUpdateDisplayName(sn);
                      }}
                      className="rounded-full border border-sky-200 bg-white px-2 py-0.5 text-[10.5px] font-bold text-sky-900 hover:bg-sky-100 cursor-pointer"
                    >
                      {sn}
                    </button>
                  ))}
                </div>
              </div>

              {/* Entry Style / Character / Angle Picker */}
              {(() => {
                const entryAngle = normalizeViewAngle(state.viewAngle);
                const entryStyle = normalizeCharacterStyle(state.characterStyle);
                const entryChar =
                  CHARACTERS.find((c) => c.id === state.selectedChar) || CHARACTERS[0];
                const unlockedPool = CHARACTERS.filter((c) => state.unlockedChars.includes(c.id));
                return (
                  <div className="rounded-2xl border border-pink-200 bg-pink-50/60 p-2.5 space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <div className="h-10 w-10 rounded-xl overflow-hidden border-2 border-white shadow-sm shrink-0">
                        <CharacterAvatar character={entryChar} style={entryStyle} angle={entryAngle} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-extrabold text-violet-950 leading-tight">
                          {entryChar.name} · {getStyleShortLabel(entryStyle)} · {getAngleShortLabel(entryAngle)}
                        </div>
                        <div className="text-[9.5px] text-slate-600 leading-snug">
                          Minh họa hư cấu an toàn · không phải ảnh người thật
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const pick = pickRandomCharacterLook(state.unlockedChars, {
                            currentCharId: state.selectedChar,
                            currentStyle: entryStyle,
                            currentAngle: entryAngle,
                          });
                          void handleApplyLook(pick.charId, pick.charStyle, pick.viewAngle);
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-1 text-[10.5px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer shrink-0"
                      >
                        <Shuffle className="h-3 w-3" />
                        Ngẫu nhiên
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {CHARACTER_STYLE_LIST.map((stId) => (
                        <button
                          key={stId}
                          type="button"
                          onClick={() => void handleApplyLook(state.selectedChar, stId, entryAngle)}
                          className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold cursor-pointer border whitespace-nowrap ${
                            entryStyle === stId
                              ? 'bg-violet-600 text-white border-violet-600'
                              : 'bg-white text-violet-900 border-purple-200 hover:bg-purple-50'
                          }`}
                        >
                          {CHARACTER_STYLE_META[stId].label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10px] font-bold text-slate-600">Góc:</span>
                      {CHARACTER_VIEW_ANGLES.map((ang) => (
                        <button
                          key={ang.id}
                          type="button"
                          onClick={() => void handleApplyLook(state.selectedChar, entryStyle, ang.id)}
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold cursor-pointer border whitespace-nowrap ${
                            entryAngle === ang.id
                              ? 'bg-pink-500 text-white border-pink-500'
                              : 'bg-white text-slate-700 border-purple-200 hover:bg-purple-50'
                          }`}
                        >
                          {ang.label}
                        </button>
                      ))}
                      {unlockedPool.length > 1 && (
                        <select
                          aria-label="Chọn nhân vật"
                          value={entryChar.id}
                          onChange={(e) =>
                            void handleApplyLook(e.target.value, entryStyle, entryAngle)
                          }
                          className="rounded-full border border-purple-200 bg-white px-2 py-0.5 text-[10px] font-bold text-violet-950 focus:outline-none"
                        >
                          {unlockedPool.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="sm:hidden text-center pt-0.5">
                <span className="inline-block rounded-md bg-purple-50 border border-purple-200 px-2 py-0.5 font-mono text-[9.5px] font-bold text-violet-800">
                  {BUILD_LABEL}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // Host disconnected / left guard in lobby
  if (room && hostDisconnected && room.status === 'lobby' && !frozenResults) {
    return (
      <section className="animate-screen-reveal relative z-10 flex-1 w-full max-w-full min-w-0 overflow-y-auto overflow-x-clip px-4 py-6 md:px-10 flex flex-col items-center justify-start sm:justify-center">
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
    const unreadyMembers = connectedMembers.filter(
      (m) => m.memberId !== room.hostId && !m.ready
    );
    const allConnectedReady = connectedMembers.length >= 2 && unreadyMembers.length === 0;
    const canStart = isHost && allConnectedReady && !buildMismatchVersion && !startingMatch;

    return (
      <section className="animate-screen-reveal relative z-10 flex-1 w-full max-w-full min-w-0 overflow-y-auto overflow-x-clip px-3.5 py-4 md:px-8 flex flex-col items-center">
        <div className="w-full max-w-[920px] min-w-0 rounded-3xl bg-white/95 border border-white p-4 md:p-6 shadow-[0_14px_38px_rgba(76,29,149,0.12)]">
          {buildMismatchVersion && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-900">
              <span>
                Phát hiện lệch phiên bản ({BUILD_VERSION} ≠ {buildMismatchVersion})! Vui lòng tải lại trang để mọi người chạy cùng bản mới nhất.
              </span>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-full bg-rose-600 px-3 py-1 text-[11px] font-bold text-white cursor-pointer"
              >
                Tải lại trang
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3 pb-3 border-b border-purple-100">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-500">
                <span>Phòng chờ (Lobby) · Trực tuyến {connectedMembers.length}/4 · Giường trống để trống (không BOT)</span>
                <span className="rounded-md bg-purple-50 border border-purple-200 px-2 py-0.5 font-mono text-[10px] font-bold text-violet-800">
                  {BUILD_LABEL}
                </span>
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
                  className="inline-flex items-center gap-1 rounded-full bg-sky-100 border border-sky-200 px-3 py-1.5 text-xs font-bold text-sky-900 hover:bg-sky-200 cursor-pointer min-h-[36px]"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Đã chép link!' : 'Sao chép link mời'}
                </button>
              </div>
              {pendingInviteShareCode === room.roomCode && (
                <div className="mt-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2 max-w-md">
                  <p className="font-semibold leading-snug">{PARENT_SHARE_WARNING_TEXT}</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void confirmCopyInviteLink()}
                      className="rounded-full bg-sky-600 px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                    >
                      Đồng ý chép link
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingInviteShareCode(null)}
                      className="rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              )}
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
              const m = humanMembers[idx];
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
                  <div className={`w-full mb-2 ${!online ? 'grayscale opacity-80' : ''}`}>
                    <SpaBedScene variant="lobby">
                      <CharacterAvatar
                        character={ch}
                        style={normalizeCharacterStyle(m.charStyle)}
                        angle={normalizeViewAngle(m.viewAngle)}
                        softEdge
                      />
                    </SpaBedScene>
                  </div>
                  <div className="text-xs font-extrabold text-violet-950 flex items-center gap-1">
                    <span className="truncate max-w-[120px]">{m.displayName}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] font-semibold text-slate-600 truncate max-w-full">
                    {ch.name} · {getStyleShortLabel(m.charStyle)} · {getAngleShortLabel(m.viewAngle)}
                  </div>
                  <div className="mt-1 flex flex-wrap justify-center gap-1 text-[10px] font-bold">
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

          {/* Per-Player Synced Style / Character / Angle Picker in Lobby */}
          {(() => {
            const myLobbyStyle = normalizeCharacterStyle(myMember?.charStyle ?? state.characterStyle);
            const myLobbyAngle = normalizeViewAngle(myMember?.viewAngle ?? state.viewAngle);
            const myLobbyCharId = myMember?.charId || state.selectedChar;
            const unlockedPool = CHARACTERS.filter((c) => state.unlockedChars.includes(c.id));
            const otherCombos = humanMembers
              .filter((m) => m.memberId !== userUid)
              .map((m) => ({
                charId: m.charId,
                charStyle: m.charStyle,
                viewAngle: m.viewAngle,
              }));
            return (
              <div className="mb-4 rounded-2xl border border-purple-200 bg-purple-50/50 p-3 space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-extrabold text-violet-950">
                    Chọn phong cách &amp; góc nhìn của bạn (đồng bộ cho cả phòng)
                  </div>
                  <button
                    type="button"
                    disabled={lookBusy}
                    onClick={() => {
                      const pick = pickRandomCharacterLook(state.unlockedChars, {
                        currentCharId: myLobbyCharId,
                        currentStyle: myLobbyStyle,
                        currentAngle: myLobbyAngle,
                        takenCombos: otherCombos,
                      });
                      void handleApplyLook(pick.charId, pick.charStyle, pick.viewAngle);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer disabled:opacity-60"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    Ngẫu nhiên (khác bạn bè)
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CHARACTER_STYLE_LIST.map((stId) => (
                    <button
                      key={stId}
                      type="button"
                      disabled={lookBusy}
                      onClick={() => void handleApplyLook(myLobbyCharId, stId, myLobbyAngle)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                        myLobbyStyle === stId
                          ? 'bg-violet-600 text-white border-violet-600'
                          : 'bg-white text-violet-900 border-purple-200 hover:bg-purple-50'
                      }`}
                    >
                      {CHARACTER_STYLE_META[stId].label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold text-slate-600">Góc:</span>
                  {CHARACTER_VIEW_ANGLES.map((ang) => (
                    <button
                      key={ang.id}
                      type="button"
                      disabled={lookBusy}
                      onClick={() => void handleApplyLook(myLobbyCharId, myLobbyStyle, ang.id)}
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                        myLobbyAngle === ang.id
                          ? 'bg-pink-500 text-white border-pink-500'
                          : 'bg-white text-slate-700 border-purple-200 hover:bg-purple-50'
                      }`}
                    >
                      {ang.label}
                    </button>
                  ))}
                  <select
                    aria-label="Chọn nhân vật trong phòng chờ"
                    disabled={lookBusy}
                    value={myLobbyCharId}
                    onChange={(e) =>
                      void handleApplyLook(e.target.value, myLobbyStyle, myLobbyAngle)
                    }
                    className="rounded-full border border-purple-200 bg-white px-2.5 py-0.5 text-[10px] font-bold text-violet-950 focus:outline-none"
                  >
                    {unlockedPool.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-[10px] text-slate-500">
                  Minh họa hư cấu an toàn · không phải ảnh người thật · không xếp hạng ngoại hình hay độ tuổi.
                </p>
              </div>
            );
          })()}

          {lobbyError && (
            <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800 text-center">
              {lobbyError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            {!isHost && myMember && userUid && (
              <button
                type="button"
                disabled={readyBusy}
                onClick={() => {
                  setReadyBusy(true);
                  setLobbyError(null);
                  void setMemberReady(room.roomCode, userUid, !myMember.ready)
                    .catch((err) => {
                      setLobbyError(formatRealError(err, 'Chưa cập nhật được trạng thái sẵn sàng.'));
                    })
                    .finally(() => setReadyBusy(false));
                }}
                className={`rounded-full px-7 py-2.5 text-sm font-bold cursor-pointer disabled:opacity-60 ${
                  myMember.ready
                    ? 'bg-slate-200 text-slate-700'
                    : 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-md'
                }`}
              >
                {readyBusy ? 'Đang cập nhật...' : myMember.ready ? 'Hủy sẵn sàng' : 'Sẵn sàng'}
              </button>
            )}
            {isHost && (
              <div className="flex flex-col items-center gap-1.5 text-center">
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={() => {
                    if (!userUid) return;
                    setStartingMatch(true);
                    setLobbyError(null);
                    void startMatch(room.roomCode, userUid, 75)
                      .catch((err) => {
                        setLobbyError(formatRealError(err, 'Chưa thể bắt đầu trận đấu.'));
                      })
                      .finally(() => setStartingMatch(false));
                  }}
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-8 py-3 text-sm font-bold text-white shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {startingMatch ? 'Đang kiểm tra & bắt đầu...' : `Bắt đầu trận đấu (${connectedMembers.length}/4)`}
                </button>
                {buildMismatchVersion ? (
                  <span className="text-[11px] font-bold text-rose-700">
                    Chưa thể bắt đầu vì có thiết bị lệch phiên bản ({BUILD_VERSION} ≠ {buildMismatchVersion}) — hãy tải lại trang!
                  </span>
                ) : connectedMembers.length < 2 ? (
                  <span className="text-[11px] font-semibold text-amber-800">
                    Cần tối thiểu 2 người đang trực tuyến để bắt đầu (giường thiếu để trống, không tự thêm BOT)
                  </span>
                ) : unreadyMembers.length > 0 ? (
                  <span className="text-[11px] font-semibold text-amber-800">
                    Đang chờ sẵn sàng: {unreadyMembers.map((m) => m.displayName).join(', ')}
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold text-emerald-700">
                    ✓ Tất cả người chơi đã sẵn sàng trên máy chủ!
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
  const isResultsVisible = Boolean(frozenResults || room?.status === 'finished');
  const isPlayingLive = Boolean(room?.status === 'playing' && !frozenResults);

  const myBedCharId = myFinalEntry?.charId || myMember?.charId || state.selectedChar;
  const myChar = CHARACTERS.find((c) => c.id === myBedCharId) || CHARACTERS[0];
  const myBedStyle = normalizeCharacterStyle(
    myFinalEntry?.charStyle ?? myMember?.charStyle ?? state.characterStyle
  );
  const myBedAngle = normalizeViewAngle(
    myFinalEntry?.viewAngle ?? myMember?.viewAngle ?? state.viewAngle
  );
  const isSlowed = slowedUntilMs > Date.now();
  const myRematchVote = myMember?.rematchVote || 'none';
  const canRematch =
    Boolean(room && !roomClosedSticky) &&
    connectedHumans.length >= 2 &&
    !hostDisconnected;
  const waitingForNames = connectedHumans
    .filter((m) => m.rematchVote !== 'yes')
    .map((m) => m.displayName);

  const isClockUpUnfrozen = Boolean(
    !frozenResults && (room?.status === 'finished' || isMatchClockExpired(room?.endsAtMs, nowMs))
  );
  const isArenaInputLocked = isMatchInputLocked({
    status: room?.status ?? null,
    endsAtMs: room?.endsAtMs ?? null,
    nowMs,
    matchEnded: matchEndedRef.current,
    hasFinalResults: Boolean(frozenResults || room?.finalResults),
    isLateJoinSpectator,
  });
  const shownMyScore = myFinalEntry ? myFinalEntry.score : myScore;
  const shownMyProgress = myFinalEntry ? myFinalEntry.progress : myProgress;

  // LATE-JOIN GUARD VIEW (if a player somehow entered after match started without matching participantIds)
  if (isLateJoinSpectator) {
    return (
      <section className="animate-screen-reveal relative z-10 flex-1 w-full max-w-full min-w-0 overflow-y-auto overflow-x-clip px-4 py-6 flex flex-col items-center justify-center">
        <div className="w-full max-w-md rounded-3xl bg-white p-6 text-center shadow-2xl border border-amber-200 space-y-4">
          <AlertCircle className="h-10 w-10 text-amber-500 mx-auto" />
          <h3 className="text-xl font-black text-violet-950">
            Trận đấu đang diễn ra — Vui lòng đợi ván sau
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Trận đấu trong phòng <strong>{activeRoomCode}</strong> đã bắt đầu. Người vào sau sẽ <strong>không</strong> được đưa thẳng vào sàn chơi, không nhận điểm, Coin hay ghi lên Bảng vinh danh. Hãy rời phòng để chờ ván mới hoặc tạo phòng riêng nhé!
          </p>
          <span className="inline-block rounded-md bg-purple-50 border border-purple-200 px-2.5 py-0.5 font-mono text-[10px] font-bold text-violet-800">
            {BUILD_LABEL}
          </span>
          <div>
            <button
              type="button"
              onClick={() => void handleLeave()}
              className="min-h-[42px] rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-6 py-2.5 text-sm font-bold text-white shadow-md cursor-pointer"
            >
              Quay lại chọn phòng
            </button>
          </div>
        </div>
      </section>
    );
  }

  const challengeProgressText = (myFinalEntry ? myFinalEntry.challengeDone : challengeDone)
    ? '✓ Xong'
    : `${Math.min(
        activeChallenge.targetTool === 'extract'
          ? clearedSpots.length
          : activeChallenge.targetTool === 'combo'
            ? myCombo
            : challengeCount,
        activeChallenge.targetCount
      )}/${activeChallenge.targetCount}`;

  const renderLiveBedsList = () => (
    <div className="space-y-1 min-w-0">
      {Array.from({ length: 4 }).map((_, slotIdx) => {
        const m = rankedMembers[slotIdx];
        if (!m) {
          return (
            <div
              key={`empty_${slotIdx}`}
              className="rounded-xl border border-dashed border-purple-200/90 bg-purple-50/40 px-1.5 py-1 flex items-center gap-1.5 text-purple-500 min-w-0"
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-purple-100 text-[9px] font-black text-purple-500 tabular-nums">
                {slotIdx + 1}
              </span>
              <span className="text-[10px] font-bold leading-tight break-words">Giường {slotIdx + 1} · Trống</span>
            </div>
          );
        }
        const ch = CHARACTERS.find((c) => c.id === m.charId) || CHARACTERS[0];
        const isMe = m.memberId === userUid;
        const stale = frozenResults ? Boolean(m.isMissingDoc) : Boolean(m.isMissingDoc) || !isMemberConnected(m);
        const mpEmoji = MOOD_PRESETS.find((x) => x.id === m.mood)?.emoji || '😌';
        const displayRank = frozenResults ? m.rank || slotIdx + 1 : slotIdx + 1;
        return (
          <div
            key={m.memberId}
            className={`rounded-xl border px-1.5 py-0.5 min-w-0 ${
              isMe ? 'bg-pink-50 border-pink-300' : stale ? 'bg-rose-50/40 border-rose-200' : 'bg-purple-50/40 border-purple-100'
            }`}
          >
            <div className="flex items-center gap-1 mb-0.5 min-w-0">
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-violet-600 text-[9px] font-black text-white tabular-nums">
                {displayRank}
              </span>
              <div className={`h-5 w-5 rounded-md overflow-hidden border border-white shrink-0 ${stale ? 'grayscale opacity-75' : ''}`}>
                <CharacterAvatar
                  character={ch}
                  style={normalizeCharacterStyle(m.charStyle)}
                  angle={normalizeViewAngle(m.viewAngle)}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[9.5px] font-extrabold text-violet-950 flex items-center gap-0.5 min-w-0 leading-tight break-words">
                  <span className="break-words leading-tight">{m.displayName}</span>
                  {stale && (
                    <span className="inline-flex shrink-0 text-rose-600" title="Mất kết nối">
                      <WifiOff className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>
                <div className="text-[9px] text-slate-600 tabular-nums font-semibold leading-tight break-words">
                  {m.isMissingDoc && !frozenResults ? (
                    <span className="text-rose-600 font-bold">Mất kết nối</span>
                  ) : isClockUpUnfrozen ? (
                    <span className="text-amber-700 font-bold">Đang chốt…</span>
                  ) : m.isMissingDoc && frozenResults ? (
                    <span className="text-rose-600 font-bold">DNF · 0đ</span>
                  ) : m.syncedForMatch ? (
                    <>
                      {frozenResults ? '🔒 ' : `${mpEmoji} ${TOOL_MAP[m.activeTool]?.icon || '🫧'} `}
                      <strong className="text-violet-900">{m.score.toLocaleString('vi-VN')}đ</strong>
                      {m.challengeDone && <span className="ml-0.5 text-emerald-700 font-bold">✓</span>}
                    </>
                  ) : (
                    <span className="text-slate-400">Đồng bộ...</span>
                  )}
                </div>
              </div>
              <span className="text-[9.5px] font-black text-pink-700 tabular-nums shrink-0 whitespace-nowrap">
                {isClockUpUnfrozen
                  ? '…'
                  : m.isMissingDoc && frozenResults
                    ? '0%'
                    : m.syncedForMatch
                      ? `${Math.round(m.progress)}%`
                      : '—'}
              </span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-white">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-400 to-pink-400 transition-[width] duration-150"
                style={{ width: `${m.syncedForMatch && !isClockUpUnfrozen ? Math.min(100, m.progress) : 0}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <section className="relative z-10 flex-1 w-full max-w-full min-w-0 min-h-0 overflow-hidden bg-gradient-to-br from-[#fdf2f8] via-[#f5f3ff] to-[#e0f2fe] flex flex-col">
      {/* Effect toast */}
      {effectToast && (
        <div className="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] text-center rounded-full bg-violet-950 px-4 py-1.5 text-xs font-bold text-white shadow-lg">
          {effectToast}
        </div>
      )}

      {room?.status === 'playing' && timeLeft > 75 && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center">
          <div className="rounded-3xl bg-violet-950/85 px-8 py-5 text-center text-white shadow-2xl">
            <div className="text-sm font-bold">Chuẩn bị…</div>
            <div className="text-6xl font-black tabular-nums">{timeLeft - 75}</div>
          </div>
        </div>
      )}

      {buildMismatchVersion && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-rose-50 border-b border-rose-300 px-3 py-1 text-[11px] font-bold text-rose-900 shrink-0">
          <span className="truncate">
            Lệch phiên bản ({BUILD_VERSION} ≠ {buildMismatchVersion}) — hãy tải lại!
          </span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[32px] rounded-full bg-rose-600 px-3 text-[10px] font-bold text-white cursor-pointer shrink-0"
          >
            Tải lại
          </button>
        </div>
      )}

      {room?.status === 'playing' && timeLeft > 75 && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center">
          <div className="rounded-3xl bg-violet-950/85 px-8 py-5 text-center text-white shadow-2xl">
            <div className="text-sm font-bold">Chuẩn bị…</div>
            <div className="text-6xl font-black tabular-nums">{timeLeft - 75}</div>
          </div>
        </div>
      )}

      <div className="multi-arena-layout p-1.5 md:p-2">
        {/* ================= PORTRAIT TOP SLIM BAR (Outside Character Bed) ================= */}
        <div className="multi-area-top rounded-2xl bg-white/95 border border-purple-100 px-2 py-1.5 shadow-sm flex flex-col gap-1">
          <div className="flex items-center justify-between gap-1.5 min-w-0">
            <div className="flex items-center gap-1 min-w-0 text-[11px] font-extrabold text-violet-950">
              <span className="rounded-lg bg-pink-100 px-2 py-0.5 text-pink-800 whitespace-nowrap shrink-0">
                {activeRoomCode}
              </span>
              <span className="text-amber-800 inline-flex items-center gap-0.5 truncate">
                <Target className="h-3 w-3 shrink-0" />
                <span className="truncate">{challengeProgressText}</span>
              </span>
              <span
                className={`tabular-nums shrink-0 font-black ${
                  timeLeft <= 15 && isPlayingLive ? 'text-rose-600 animate-pulse' : 'text-violet-900'
                }`}
              >
                ⏱{isResultsVisible ? '0s' : timeLeft > 75 ? `Bắt đầu sau ${timeLeft - 75}s` : `${timeLeft}s`}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyInviteLink(activeRoomCode)}
                aria-label="Sao chép link mời phòng"
                title="Link mời phòng"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 border border-sky-200 text-sky-900 cursor-pointer"
              >
                {copiedLink ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => void handleLeave()}
                aria-label="Rời phòng"
                className="min-h-[40px] rounded-xl border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 cursor-pointer"
              >
                Rời
              </button>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-purple-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-pink-400 to-amber-300 transition-[width] duration-150"
                style={{ width: `${Math.min(100, shownMyProgress)}%` }}
              />
            </div>
            <span className="text-[10px] font-black text-pink-700 tabular-nums shrink-0">
              {isClockUpUnfrozen
                ? 'Đang chốt…'
                : `${shownMyScore.toLocaleString('vi-VN')}đ · ${Math.round(shownMyProgress)}% ×${myFinalEntry ? myFinalEntry.combo : myCombo}`}
            </span>
          </div>
        </div>

        {/* ================= LANDSCAPE LEFT VERTICAL COLUMN (Match Info + Tools — fits 1024x600 & 1366x768, no scroll, no ellipsis) ================= */}
        <aside
          className="multi-area-left rounded-2xl bg-white/95 border border-purple-100 p-1.5 gap-1.5 shadow-sm"
          aria-label="Thông tin trận và dụng cụ"
        >
          <div className="space-y-1 border-b border-purple-100 pb-1.5">
            <div className="flex items-center justify-between gap-1 text-[10.5px] font-extrabold">
              <span className="rounded-lg bg-pink-100 px-1.5 py-0.5 text-pink-800 whitespace-nowrap">
                {activeRoomCode}
              </span>
              <span
                className={`tabular-nums font-black ${
                  timeLeft <= 15 && isPlayingLive ? 'text-rose-600 animate-pulse' : 'text-violet-900'
                }`}
              >
                ⏱ {isResultsVisible ? '0s' : timeLeft > 75 ? `Bắt đầu sau ${timeLeft - 75}s` : `${timeLeft}s`}
              </span>
            </div>
            <div className="text-[9.5px] font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-1.5 py-1 leading-tight break-words">
              <Target className="h-3 w-3 inline mr-0.5 -mt-0.5 shrink-0" />
              {activeChallenge.title} ({challengeProgressText})
            </div>
            <div className="space-y-0.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-purple-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-pink-400 to-amber-300 transition-[width] duration-150"
                  style={{ width: `${Math.min(100, shownMyProgress)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[9.5px] font-black text-pink-700 tabular-nums">
                <span>{isClockUpUnfrozen ? 'Đang chốt…' : `${shownMyScore.toLocaleString('vi-VN')}đ`}</span>
                <span>
                  {isClockUpUnfrozen
                    ? '…'
                    : `${Math.round(shownMyProgress)}% · ×${myFinalEntry ? myFinalEntry.combo : myCombo}`}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleCopyInviteLink(activeRoomCode)}
                className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl bg-sky-100 border border-sky-200 px-1 text-[9.5px] font-bold text-sky-900 leading-tight cursor-pointer"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5 shrink-0" /> : <Link2 className="h-3.5 w-3.5 shrink-0" />}
                <span>{copiedLink ? 'Đã chép' : 'Link mời'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleLeave()}
                className="min-h-[40px] rounded-xl border border-rose-200 bg-rose-50 px-2.5 text-[9.5px] font-bold text-rose-700 cursor-pointer shrink-0"
              >
                Rời
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1">
            {TOOLS.map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={isArenaInputLocked}
                onClick={() => {
                  if (isArenaInputLocked) return;
                  setActiveTool(t.id);
                }}
                className={`flex flex-col items-center justify-center min-h-[44px] rounded-xl border-2 px-1 py-1 text-[9.5px] font-bold leading-tight text-center cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                  activeTool === t.id
                    ? 'bg-pink-50 border-pink-400 text-pink-900 shadow-sm'
                    : 'bg-purple-50/80 border-transparent text-violet-900 hover:bg-purple-100'
                }`}
              >
                <span className="text-sm leading-none">{t.icon}</span>
                <span className="mt-0.5 break-words">{t.label}</span>
              </button>
            ))}
          </div>

          <div className="mt-auto w-full rounded-xl bg-sky-50 border border-sky-200 px-1.5 py-1 text-left text-[9.5px] font-semibold text-sky-900 leading-tight break-words">
            {RANKING_RULE_TEXT}
          </div>
        </aside>

        {/* ================= CENTER UNOBSTRUCTED CHARACTER SPA BED ================= */}
        <div className="multi-area-center p-1">
          <SpaBedScene variant="arena" highlight={isSlowed}>
            <div
              className="relative h-full w-full select-none touch-none"
              onPointerDown={(e) => {
                if (isArenaInputLocked) return;
                strokingRef.current = true;
                applyBedStroke(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (isArenaInputLocked) {
                  strokingRef.current = false;
                  return;
                }
                if (strokingRef.current) applyBedStroke(e.clientX, e.clientY);
              }}
              onPointerUp={() => (strokingRef.current = false)}
              onPointerLeave={() => (strokingRef.current = false)}
              onPointerCancel={() => (strokingRef.current = false)}
            >
              <CharacterAvatar
                character={myChar}
                style={myBedStyle}
                angle={myBedAngle}
                size="full"
                softEdge
              />
              <canvas
                ref={canvasRef}
                width={360}
                height={360}
                className="absolute inset-0 h-full w-full pointer-events-none"
              />
              {getMultiplayerBlemishUVs(myChar.id, myBedStyle).map((uv, idx) => {
                if (clearedSpots.includes(idx)) return null;
                const pt = projectLandmarkToBedPercent(uv, myBedStyle, myBedAngle);
                return (
                  <button
                    key={`${myChar.id}_${myBedStyle}_${myBedAngle}_${idx}`}
                    type="button"
                    disabled={isArenaInputLocked}
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePopBlemish(idx);
                    }}
                    aria-label="Gắp mụn"
                    style={{ left: `${pt.x}%`, top: `${pt.y}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 h-10 w-10 flex items-center justify-center rounded-full cursor-pointer group disabled:pointer-events-none disabled:opacity-45"
                  >
                    <span className="h-4.5 w-4.5 rounded-full bg-rose-400/90 border-2 border-white shadow-sm group-hover:scale-125 transition-transform" />
                  </button>
                );
              })}
              <div className="pointer-events-none absolute top-1.5 left-1.5 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold text-violet-950 shadow-sm">
                {MOOD_PRESETS.find((mp) => mp.id === myMood)?.emoji || '😌'}
                {isSlowed ? ' ✨' : ''}
              </div>
            </div>
          </SpaBedScene>
        </div>

        {/* ================= RIGHT VERTICAL COLUMN (Landscape) / BOTTOM 1/3 DOCK (Portrait) ================= */}
        <aside
          className={`multi-area-right rounded-2xl bg-white/95 border border-purple-100 p-1.5 shadow-sm flex flex-col gap-1 ${
            arenaDockCollapsed ? 'multi-dock-collapsed' : ''
          }`}
          aria-label="Bảng xếp hạng, kỹ năng và dụng cụ"
        >
          {/* Portrait Dock Header — 3 compact tabs so everything fits 34dvh with overflow hidden */}
          <div className="portrait-play-only items-center justify-between gap-1 shrink-0 min-w-0">
            <div className="grid grid-cols-3 gap-1 flex-1 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setArenaDockCollapsed(false);
                  setArenaTab('tools');
                }}
                className={`min-h-[34px] rounded-xl px-1 text-[10px] font-bold cursor-pointer truncate ${
                  arenaTab === 'tools' && !arenaDockCollapsed
                    ? 'bg-violet-600 text-white'
                    : 'bg-purple-50 text-violet-900'
                }`}
              >
                Dụng cụ
              </button>
              <button
                type="button"
                onClick={() => {
                  setArenaDockCollapsed(false);
                  setArenaTab('skills');
                }}
                className={`min-h-[34px] rounded-xl px-1 text-[10px] font-bold cursor-pointer truncate ${
                  arenaTab === 'skills' && !arenaDockCollapsed
                    ? 'bg-violet-600 text-white'
                    : 'bg-purple-50 text-violet-900'
                }`}
              >
                Hỗ trợ
              </button>
              <button
                type="button"
                onClick={() => {
                  setArenaDockCollapsed(false);
                  setArenaTab('beds');
                }}
                className={`min-h-[34px] rounded-xl px-1 text-[10px] font-bold cursor-pointer truncate ${
                  arenaTab === 'beds' && !arenaDockCollapsed
                    ? 'bg-violet-600 text-white'
                    : 'bg-purple-50 text-violet-900'
                }`}
              >
                Giường ({frozenResults ? rankedMembers.filter((m) => !m.isMissingDoc).length : rankedMembers.filter((m) => !m.isMissingDoc && isMemberConnected(m)).length}/{rankedMembers.length || 0})
              </button>
            </div>
            <button
              type="button"
              onClick={() => setArenaDockCollapsed((c) => !c)}
              aria-label={arenaDockCollapsed ? 'Mở bảng dưới' : 'Thu gọn bảng dưới'}
              className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-xl bg-purple-50 border border-purple-100 text-violet-900 cursor-pointer shrink-0"
            >
              {arenaDockCollapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          </div>

          {/* Portrait Body (fits inside 34dvh with overflow: hidden — zero scroll/clipping) */}
          {!arenaDockCollapsed && (
            <div className="portrait-play-only flex-col gap-1 min-w-0 flex-1 overflow-hidden">
              {arenaTab === 'tools' ? (
                <>
                  <div className="grid grid-cols-3 gap-1 min-w-0">
                    {TOOLS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        disabled={isArenaInputLocked}
                        onClick={() => {
                          if (isArenaInputLocked) return;
                          setActiveTool(t.id);
                        }}
                        className={`flex flex-col items-center justify-center min-w-0 min-h-[44px] rounded-xl border-2 px-1 py-0.5 text-[9.5px] font-bold leading-tight text-center cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                          activeTool === t.id
                            ? 'bg-pink-50 border-pink-400 text-pink-900'
                            : 'bg-purple-50/70 border-transparent text-violet-900'
                        }`}
                      >
                        <span className="text-sm leading-none">{t.icon}</span>
                        <span className="mt-0.5 break-words">{t.label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="rounded-xl bg-sky-50 border border-sky-200 px-2 py-1 text-[9.5px] font-semibold text-sky-900 leading-tight break-words">
                    {isClockUpUnfrozen
                      ? 'Đang khóa giờ & chờ đồng bộ kết quả…'
                      : frozenResults
                        ? 'Đã chốt kết quả chung — xem tab Giường.'
                        : `${RANKING_RULE_TEXT}`}
                  </div>
                </>
              ) : arenaTab === 'skills' ? (
                <>
                  <div className="grid grid-cols-2 gap-1 min-w-0">
                    {SKILLS.map((sk) => {
                      const cd = skillCooldowns[sk.id];
                      return (
                        <button
                          key={sk.id}
                          type="button"
                          disabled={cd > 0 || isArenaInputLocked}
                          onClick={() => handleUseSkill(sk.id)}
                          className={`min-h-[34px] min-w-0 rounded-xl px-1.5 py-0.5 text-[9.5px] font-extrabold leading-tight text-white shadow-sm cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed bg-gradient-to-r ${sk.color}`}
                        >
                          {sk.icon} {sk.name}
                          {cd > 0 ? ` ${cd}s` : ''}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-3 gap-1 min-w-0">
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
                        className="min-h-[30px] min-w-0 rounded-xl border border-pink-200 bg-pink-50 px-1 py-0.5 text-[9px] font-bold leading-tight text-pink-800 cursor-pointer"
                      >
                        {cp.emoji} {cp.label}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                renderLiveBedsList()
              )}
            </div>
          )}

          {/* Landscape Right Column: Live 4 Beds + Support Skills + Cheers (fits 1024x600 & 1366x768, no scroll, no ellipsis) */}
          <div className="landscape-play-only flex-col gap-1.5 min-w-0">
            <div>
              <div className="text-[10.5px] font-extrabold text-violet-950 mb-1 flex items-center justify-between gap-1">
                <span className="flex items-center gap-1 leading-tight">
                  <Trophy className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                  <span>4 giường</span>
                </span>
                <span className="text-[9.5px] font-bold text-slate-600 tabular-nums shrink-0 whitespace-nowrap">
                  {frozenResults ? 'Đã chốt' : 'Online'}{' '}
                  {frozenResults
                    ? rankedMembers.filter((m) => !m.isMissingDoc).length
                    : rankedMembers.filter((m) => !m.isMissingDoc && isMemberConnected(m)).length}
                  /{rankedMembers.length || 0}
                </span>
              </div>
              {renderLiveBedsList()}
            </div>

            <div className="pt-1 border-t border-purple-100">
              <div className="text-[9.5px] font-extrabold text-violet-800 mb-1">Thẻ hỗ trợ &amp; cổ vũ</div>
              <div className="grid grid-cols-2 gap-1">
                {SKILLS.map((sk) => {
                  const cd = skillCooldowns[sk.id];
                  return (
                    <button
                      key={sk.id}
                      type="button"
                      disabled={cd > 0 || isArenaInputLocked}
                      onClick={() => handleUseSkill(sk.id)}
                      className={`min-h-[38px] rounded-xl px-1.5 py-1 text-left text-white shadow-sm cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed bg-gradient-to-r ${sk.color}`}
                    >
                      <div className="flex items-center justify-between text-[9.5px] font-extrabold leading-tight gap-0.5">
                        <span className="break-words">
                          {sk.icon} {sk.name}
                        </span>
                        {cd > 0 && <span className="tabular-nums shrink-0">{cd}s</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-1 border-t border-purple-100">
              <div className="text-[9.5px] font-extrabold text-pink-700 mb-1">Cổ vũ nhanh</div>
              <div className="grid grid-cols-2 gap-1">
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
                    className="min-h-[34px] rounded-xl border border-pink-200 bg-pink-50 px-1.5 py-0.5 text-[9.5px] font-bold leading-tight text-pink-800 hover:bg-pink-100 cursor-pointer text-center"
                  >
                    {cp.emoji} {cp.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Match Results Modal — fits ONE screen on both desktop (2-col) and phone portrait (tabbed, zero scroll/clipping) */}
      {isResultsVisible && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-violet-950/60 backdrop-blur-sm p-2 sm:p-3">
          <div className="results-modal-shell rounded-3xl bg-white p-3 sm:p-4 shadow-2xl border border-purple-100 text-center">
            <div className="flex flex-wrap items-center justify-center gap-1.5 mb-0.5 shrink-0">
              <Trophy className="h-5 w-5 text-amber-500 shrink-0" />
              <h3 className="text-base sm:text-xl font-black text-violet-950 leading-tight">
                {frozenResults && myFinalEntry
                  ? 'Chúc mừng buổi chơi thật vui!'
                  : 'Đang chốt kết quả…'}
              </h3>
            </div>
            {frozenResults && myFinalEntry && (
              <p className="text-[11px] font-bold text-emerald-700 mb-0.5 shrink-0 truncate">
                {getPositiveRankPraise(myFinalEntry.rank)}
              </p>
            )}
            <p className="text-[10px] font-semibold text-violet-700 bg-purple-50 border border-purple-100 rounded-xl px-2.5 py-0.5 mb-2 shrink-0 truncate">
              {RANKING_RULE_TEXT} · <span className="font-mono">{BUILD_LABEL}</span>
            </p>

            {/* Phone portrait tabs so both Ranking+Reward and Before/After fit ONE screen without scrolling */}
            <div className="grid grid-cols-2 gap-1.5 mb-2 md:hidden shrink-0">
              <button
                type="button"
                onClick={() => setResultsTab('summary')}
                className={`min-h-[32px] rounded-xl text-[11px] font-bold cursor-pointer ${
                  resultsTab === 'summary' ? 'bg-violet-600 text-white' : 'bg-purple-50 text-violet-900'
                }`}
              >
                Bảng điểm &amp; Thưởng
              </button>
              <button
                type="button"
                onClick={() => setResultsTab('card')}
                className={`min-h-[32px] rounded-xl text-[11px] font-bold cursor-pointer ${
                  resultsTab === 'card' ? 'bg-violet-600 text-white' : 'bg-purple-50 text-violet-900'
                }`}
              >
                Thẻ Trước / Sau
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] gap-2.5 items-start text-left min-h-0 flex-1 overflow-hidden">
              <div className={`${resultsTab === 'card' ? 'hidden md:flex' : 'flex'} min-w-0 flex-col gap-1.5`}>

            {/* Reward Breakdown Card — EXACTLY ONE breakdown read strictly from frozen finalResults entry! */}
            <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-pink-50 p-2.5 text-left shrink-0">
              {!frozenResults || !myFinalEntry ? (
                finalizeTimedOut ? (
                  <div className="text-xs font-bold text-rose-900 text-center py-3 space-y-2">
                    <WifiOff className="h-7 w-7 text-rose-500 mx-auto" />
                    <div>
                      Chưa thể chốt kết quả sau 25 giây vì có bạn bị mất kết nối trước khi gửi điểm cuối.
                    </div>
                    {pendingFinalizeNames.length > 0 && (
                      <div className="text-[11px] font-semibold text-rose-800">
                        Chưa nhận được dữ liệu từ: {pendingFinalizeNames.join(', ')}
                      </div>
                    )}
                    <div className="text-[10px] font-semibold text-slate-600">
                      Để đảm bảo công bằng tuyệt đối, trò chơi không tự tạo điểm ước tính và chưa cộng Coin cho ván này.
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          finalizingStartedAtRef.current = Date.now();
                          setFinalizeTimedOut(false);
                          setFinalizeRetryNonce((n) => n + 1);
                        }}
                        className="rounded-full bg-violet-600 px-4 py-1.5 text-[11px] font-bold text-white hover:bg-violet-700 cursor-pointer"
                      >
                        Thử đồng bộ lại
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleLeave(true)}
                        className="rounded-full border border-rose-300 bg-white px-4 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
                      >
                        Quay lại chọn phòng
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs font-bold text-amber-900 text-center py-3 space-y-1.5">
                    <div className="animate-pulse">
                      {finalizingStatus || 'Đang chốt kết quả…'}
                    </div>
                    {pendingFinalizeNames.length > 0 && (
                      <div className="text-[11px] font-semibold text-amber-800">
                        Đang chờ đồng bộ dữ liệu cuối: {pendingFinalizeNames.join(', ')}
                      </div>
                    )}
                    <div className="text-[10px] font-semibold text-amber-700">
                      Chưa hiển thị điểm tạm và chưa cộng Coin cho đến khi bảng kết quả chung trên máy chủ hoàn tất (tự dừng sau 25 giây nếu có bạn mất mạng hẳn).
                    </div>
                  </div>
                )
              ) : (
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between font-bold text-violet-950">
                    <span className="inline-flex items-center gap-1">
                      <Coins className="h-3.5 w-3.5 text-amber-500" />
                      Coin thưởng hạng #{myFinalEntry.rank}
                    </span>
                    <span className="tabular-nums text-amber-800">
                      +{myFinalEntry.rankCoins} Coin
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-bold text-violet-950">
                    <span className="inline-flex items-center gap-1">
                      <Target className="h-3.5 w-3.5 text-pink-500" />
                      Coin thử thách
                    </span>
                    <span className="tabular-nums text-pink-700">
                      {myFinalEntry.challengeDone && myFinalEntry.challengeCoins > 0
                        ? `+${myFinalEntry.challengeCoins} Coin (Đã hoàn thành)`
                        : '+0 Coin (Chưa hoàn thành)'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-black text-violet-950 pt-1 border-t border-amber-200/70">
                    <span>Tổng Coin trận này</span>
                    <span className="tabular-nums text-emerald-700">
                      +{myFinalEntry.totalCoins} Coin
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-bold text-violet-950">
                    <span className="inline-flex items-center gap-1">
                      <Sparkles className="h-3.5 w-3.5 text-violet-500" />
                      XP nhận được
                    </span>
                    <span className="tabular-nums text-violet-700">
                      +{myFinalEntry.expGained} XP
                    </span>
                  </div>

                  {/* Wallet Settlement Status */}
                  <div className="pt-1.5 mt-1 border-t border-amber-200">
                    {rewardLoading ? (
                      <div className="text-[11px] font-bold text-amber-900 text-center">
                        Đang cộng Coin & XP vào ví đám mây...
                      </div>
                    ) : rewardSummary?.error ? (
                      <div className="text-center space-y-1.5">
                        <div className="text-[11px] font-bold text-rose-700">
                          Chưa cộng được Coin: {rewardSummary.error}
                        </div>
                        <div className="text-[10px] font-semibold text-slate-600">
                          Kết quả đã chốt an toàn. Bấm thử lại sẽ không bị nhân đôi Coin.
                        </div>
                        <button
                          type="button"
                          onClick={() => void applyMatchReward(frozenResults)}
                          className="rounded-full bg-rose-600 px-4 py-1 text-[11px] font-bold text-white cursor-pointer"
                        >
                          Thử lại cộng Coin
                        </button>
                      </div>
                    ) : rewardSummary ? (
                      <>
                        <div className="flex items-center justify-between font-black text-emerald-800">
                          <span>Số dư Coin</span>
                          <span className="tabular-nums text-sm">
                            {typeof rewardSummary.balanceBefore === 'number'
                              ? `${rewardSummary.balanceBefore.toLocaleString('vi-VN')} → ${rewardSummary.newCoins.toLocaleString('vi-VN')} Coin`
                              : `${rewardSummary.newCoins.toLocaleString('vi-VN')} Coin`}
                          </span>
                        </div>
                        {rewardSummary.alreadyApplied && (
                          <div className="text-[10px] font-semibold text-slate-600 pt-0.5">
                            Coin buổi này đã được ghi nhận trước đó (chống nhân đôi) — hiển thị đúng số dư đã cộng.
                          </div>
                        )}
                      </>
                    ) : null}
                  </div>
                </div>
              )}
            </div>

            {/* Dismissible Sign-in Invite on Results Modal for Guests ONLY */}
            {isGuestView && showSignInInvite && onGoogleSignIn && onDismissSignInInvite && (
              <div>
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

            {/* Ranked Players List — ONLY from complete canonical Firestore finalResults (NO live fallback!) */}
            <div className="space-y-1 text-left min-w-0">
              {frozenResults && myFinalEntry ? (
                frozenResults.rankedMembers.map((m) => {
                  const isMe = m.memberId === userUid;
                  const liveMember = humanMembers.find((lm) => lm.memberId === m.memberId) || null;
                  const isHostRow = Boolean(activeHostId && m.memberId === activeHostId);
                  const online = isMe
                    ? true
                    : Boolean(
                        liveMember &&
                          isMemberConnected(liveMember) &&
                          !(isHostRow && hostDisconnected)
                      );
                  const vote = liveMember?.rematchVote || 'none';
                  const rChar = CHARACTERS.find((c) => c.id === m.charId) || CHARACTERS[0];
                  const rStyle = normalizeCharacterStyle(m.charStyle);
                  const rAngle = normalizeViewAngle(m.viewAngle);
                  return (
                    <div
                      key={m.memberId}
                      className={`rounded-xl px-2 py-1 text-[11px] font-bold min-w-0 flex items-center gap-1.5 ${
                        isMe
                          ? 'bg-pink-50 border border-pink-300 text-violet-950'
                          : 'bg-purple-50/50 text-slate-700'
                      }`}
                    >
                      <div className="h-7 w-7 rounded-lg overflow-hidden border border-white shrink-0">
                        <CharacterAvatar character={rChar} style={rStyle} angle={rAngle} />
                      </div>
                      <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                        <span className="truncate min-w-0 leading-tight">
                          #{m.rank} · {m.displayName}{' '}
                          <span className="text-[9.5px] font-semibold text-slate-500">
                            ({getStyleShortLabel(rStyle)})
                          </span>{' '}
                          {isHostRow && (
                            <span className="ml-0.5 rounded bg-amber-100 px-1 py-0.2 text-[8.5px] font-bold text-amber-900">
                              Chủ
                            </span>
                          )}
                        </span>
                        <span className="tabular-nums text-[10.5px] text-amber-800 shrink-0 whitespace-nowrap">
                          {m.dnf
                            ? 'DNF · 0đ · +0'
                            : `${m.score.toLocaleString('vi-VN')}đ · ${m.progress}% · +${m.totalCoins}C`}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1 text-[9.5px] font-semibold leading-tight">
                        <span className="truncate">
                          {m.dnf ? (
                            <span className="text-rose-600">
                              Chưa đồng bộ kịp (DNF) · +0 Coin · +0 XP
                            </span>
                          ) : m.challengeDone ? (
                            <span className="text-emerald-700">
                              Hạng +{m.rankCoins} · ✓ TT +{m.challengeCoins} · +{m.expGained} XP
                            </span>
                          ) : (
                            <span className="text-slate-500">
                              Hạng +{m.rankCoins} · TT +0 · +{m.expGained} XP
                            </span>
                          )}
                        </span>
                        <span className="shrink-0">
                          {!online ? (
                            <span className="text-rose-600">
                              {isHostRow ? 'Chủ rời' : 'Đã rời'}
                            </span>
                          ) : vote === 'yes' ? (
                            <span className="text-emerald-700">✓ Đấu lại</span>
                          ) : vote === 'no' ? (
                            <span className="text-rose-600">✗ Đã rời</span>
                          ) : hostDisconnected ? (
                            <span className="text-slate-500">Đang xem</span>
                          ) : (
                            <span className="text-slate-500">Chờ...</span>
                          )}
                        </span>
                      </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="rounded-xl px-3 py-2 text-[11px] font-semibold bg-purple-50 border border-purple-100 text-violet-900 text-center">
                  Đang đồng bộ và khóa bảng kết quả chung từ máy chủ. Tất cả thiết bị sẽ hiển thị cùng một kết quả ngay khi hoàn tất.
                </div>
              )}
            </div>

            {/* Rematch / Leave Notices */}
            {hostDisconnected && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-950 truncate">
                Chủ phòng đã rời — giữ nguyên kết quả, không thể đấu lại.
              </div>
            )}
            {!hostDisconnected && !canRematch && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-900 truncate">
                Cần tối thiểu 2 người chơi để đấu lại.
              </div>
            )}
            {rematchNotice && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-900 truncate">
                {rematchNotice}
              </div>
            )}
            {canRematch && myRematchVote === 'yes' && waitingForNames.length > 0 && (
              <div className="text-[10px] font-semibold text-violet-700 truncate">
                Đã sẵn sàng đấu lại! Đang chờ: {waitingForNames.join(', ')}...
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 pt-0.5 shrink-0">
              <button
                type="button"
                disabled={!canRematch || rematchBusy || myRematchVote === 'yes'}
                onClick={() => void handleVoteRematch()}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-4 py-1.5 min-h-[36px] text-xs font-bold text-white cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {myRematchVote === 'yes' ? 'Đã chọn Đấu lại' : 'Đấu lại'}
              </button>
              <button
                type="button"
                onClick={() => void handleLeave(true)}
                className="rounded-full border border-purple-200 bg-white px-4 py-1.5 min-h-[36px] text-xs font-bold text-violet-900 cursor-pointer hover:bg-purple-50"
              >
                {canRematch ? 'Từ chối / Rời phòng' : 'Rời phòng'}
              </button>
            </div>
              </div>

              {/* Right column: compact privacy-safe Before / After Card (side-by-side on desktop, tabbed on phone portrait) */}
              <div className={`${resultsTab === 'summary' ? 'hidden md:block' : 'block'} min-w-0`}>
                {frozenResults && myFinalEntry ? (
                  <BeforeAfterCard
                    compact
                    character={CHARACTERS.find((c) => c.id === myFinalEntry.charId) || myChar}
                    characterStyle={normalizeCharacterStyle(myFinalEntry.charStyle)}
                    viewAngle={normalizeViewAngle(myFinalEntry.viewAngle)}
                    modeLabel="Buổi chơi cùng bạn"
                    score={myFinalEntry.score}
                    progressPct={myFinalEntry.progress}
                    lesson={todayLesson}
                  />
                ) : (
                  <div className="rounded-2xl border border-dashed border-purple-200 bg-purple-50/40 p-4 text-center text-xs font-semibold text-violet-700">
                    Thẻ Trước / Sau sẽ hiện ngay sau khi kết quả chung được chốt xong.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
