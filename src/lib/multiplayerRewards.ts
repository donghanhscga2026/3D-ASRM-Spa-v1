import { FinalMatchResults, FinalResultMember, RoomDoc, RoomMember } from '../types/game';
import { normalizeCharacterStyle, normalizeViewAngle } from './characterStyles';
import { filterSafeDisplayName, sanitizePublicAvatarUrl } from '../data/education';

export const RANKING_RULE_TEXT =
  'Xếp hạng theo Điểm — % hoàn thành chỉ dùng khi bằng điểm';

/**
 * Single authoritative reward table for multiplayer matches.
 * Imported by both UI (MultiplayerScreen) and settlement (App / saveMutations).
 */
export const MULTI_RANK_REWARDS: Record<number, { coins: number; exp: number }> = {
  1: { coins: 180, exp: 110 },
  2: { coins: 120, exp: 80 },
  3: { coins: 80, exp: 55 },
  4: { coins: 50, exp: 40 },
};

export function sanitizeScore(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.min(1000000, Math.max(0, Math.round(n)));
}

export function sanitizeProgress(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n)));
}

export function sanitizeProgressFloat(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

export function sanitizeCombo(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return 1;
  return Math.min(20, Math.max(1, Math.round(n)));
}

export function sanitizeSpots(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.min(8, Math.max(0, Math.round(n)));
}

export function sanitizeChallengeCount(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.min(999, Math.max(0, Math.round(n)));
}

export function sanitizeTimestamp(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n);
}

/**
 * Pure time-up guard: returns true the exact instant nowMs reaches or passes endsAtMs.
 */
export function isMatchClockExpired(endsAtMs: number | undefined | null, nowMs: number): boolean {
  if (typeof endsAtMs !== 'number' || !Number.isFinite(endsAtMs) || endsAtMs <= 0) return false;
  return nowMs >= endsAtMs;
}

/**
 * Pure input lock guard shared by solo GameStage and MultiplayerScreen.
 * Locks stroke, pop, skill, and progress changes immediately at/after endsAtMs,
 * after match end, after final results exist, or outside 'playing' status.
 */
export const MATCH_COUNTDOWN_MS = 3000;
export const COMPLETION_BONUS_POINTS = 350;

export function isMatchInputLocked(params: {
  startedAtMs?: number | null;
  status?: RoomDoc['status'] | null;
  endsAtMs?: number | null;
  nowMs: number;
  matchEnded?: boolean;
  hasFinalResults?: boolean;
  isLateJoinSpectator?: boolean;
}): boolean {
  if (params.startedAtMs && params.nowMs < params.startedAtMs) return true;
  if (params.isLateJoinSpectator) return true;
  if (params.matchEnded) return true;
  if (params.hasFinalResults) return true;
  if (params.status !== undefined && params.status !== null && params.status !== 'playing') {
    return true;
  }
  return isMatchClockExpired(params.endsAtMs, params.nowMs);
}

export function sanitizeFlushSeq(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

/**
 * Monotonic snapshot guard so delayed/out-of-order writes can never downgrade
 * a newer score, progress, or challenge count written for the same matchKey.
 */
export function isNewerOrEqualMemberProgress(
  existing: {
    matchKey?: string;
    flushSeq?: number;
    flushedAtMs?: number;
    score?: number;
    progress?: number;
    challengeCount?: number;
    challengeDone?: boolean;
  } | null | undefined,
  incoming: {
    matchKey?: string;
    flushSeq?: number;
    flushedAtMs?: number;
    score?: number;
    progress?: number;
    challengeCount?: number;
    challengeDone?: boolean;
  }
): boolean {
  if (!existing) return true;
  const exKey = existing.matchKey || '';
  const inKey = incoming.matchKey || '';
  // Different matchKey (e.g. rematch or first sync for a new match) -> allow incoming
  if (inKey && exKey && exKey !== inKey) return true;
  if (inKey && !exKey) return true;
  if (!inKey && exKey) return false;

  const exSeq = sanitizeFlushSeq(existing.flushSeq);
  const inSeq = sanitizeFlushSeq(incoming.flushSeq);
  if (inSeq > 0 || exSeq > 0) {
    if (inSeq !== exSeq) return inSeq > exSeq;
  }

  const exScore = sanitizeScore(existing.score);
  const inScore = sanitizeScore(incoming.score);
  const exProg = sanitizeProgress(existing.progress);
  const inProg = sanitizeProgress(incoming.progress);
  const exCh = sanitizeChallengeCount(existing.challengeCount);
  const inCh = sanitizeChallengeCount(incoming.challengeCount);
  const exDone = Boolean(existing.challengeDone);
  const inDone = Boolean(incoming.challengeDone);

  // Never downgrade score, progress, or challenge completion within the same matchKey
  if (inScore < exScore) return false;
  if (inProg < exProg) return false;
  if (inCh < exCh) return false;
  if (!inDone && exDone) return false;

  const exAt = sanitizeTimestamp(existing.flushedAtMs);
  const inAt = sanitizeTimestamp(incoming.flushedAtMs);
  if (inAt > 0 && exAt > 0 && inAt < exAt && inScore === exScore && inProg === exProg && inCh === exCh && inDone === exDone) {
    return false;
  }
  return true;
}

/**
 * Guarantees own final score/progress/challenge flush is awaited before finalize reads state.
 * Never short-circuits on matchKey alone when localStateSeq > flushedStateSeq (e.g. pop/skill after 100%).
 * Normal mode respects retry throttle and returns ok=false when not yet flushed (so finalize waits).
 * Timeout mode (force=true) bypasses throttle to make a final best-effort flush before DNF freeze.
 */
export async function ensureOwnFlushedBeforeFinalize(params: {
  matchKey: string;
  getFlushedMatchKey: () => string | null;
  getLocalSeq?: () => number;
  getFlushedSeq?: () => number;
  flushNow: () => Promise<boolean>;
  force?: boolean;
  lastAttemptMs: number;
  retryMs: number;
  nowMs: number;
}): Promise<{ ok: boolean; lastAttemptMs: number; skippedForThrottle: boolean }> {
  const localSeq = params.getLocalSeq ? sanitizeFlushSeq(params.getLocalSeq()) : 0;
  const flushedSeq = params.getFlushedSeq ? sanitizeFlushSeq(params.getFlushedSeq()) : 0;
  const hasNewerLocal = params.getLocalSeq && params.getFlushedSeq ? localSeq > flushedSeq : false;
  const keyMatches = Boolean(params.matchKey && params.getFlushedMatchKey() === params.matchKey);

  if (keyMatches && !hasNewerLocal) {
    return { ok: true, lastAttemptMs: params.lastAttemptMs, skippedForThrottle: false };
  }
  if (!params.force && params.lastAttemptMs > 0 && params.nowMs - params.lastAttemptMs < params.retryMs) {
    return { ok: false, lastAttemptMs: params.lastAttemptMs, skippedForThrottle: true };
  }
  try {
    const ok = await params.flushNow();
    if (!ok) {
      return { ok: false, lastAttemptMs: params.nowMs, skippedForThrottle: false };
    }
    const postLocalSeq = params.getLocalSeq ? sanitizeFlushSeq(params.getLocalSeq()) : 0;
    const postFlushedSeq = params.getFlushedSeq ? sanitizeFlushSeq(params.getFlushedSeq()) : 0;
    const stillDirty = params.getLocalSeq && params.getFlushedSeq ? postLocalSeq > postFlushedSeq : false;
    return { ok: !stillDirty, lastAttemptMs: params.nowMs, skippedForThrottle: false };
  } catch {
    return { ok: false, lastAttemptMs: params.nowMs, skippedForThrottle: false };
  }
}

export function makeMatchKey(roomCode: string, startedAtMs: number): string {
  const cleanCode = (roomCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const safeStarted = sanitizeTimestamp(startedAtMs);
  return `${cleanCode}_${safeStarted}`;
}

/**
 * Deterministic idempotency key for Firestore transaction ledger:
 * keyed by roomCode + rematchCount + startedAtMs + uid.
 * Guarantees reloads, double-clicks, retries, and rematches never double-credit.
 */
export function makeIdempotentMatchTxId(
  roomCode: string,
  rematchCount: number,
  startedAtMs: number,
  uid: string
): string {
  const cleanCode = (roomCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const safeRematch = Math.max(0, Math.round(Number.isFinite(rematchCount) ? rematchCount : 0));
  const safeStarted = sanitizeTimestamp(startedAtMs);
  const cleanUid = (uid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36);
  return `mp_${cleanCode}_r${safeRematch}_${safeStarted}_${cleanUid}`.slice(0, 80);
}

export interface RewardBreakdown {
  rank: number;
  rankCoins: number;
  challengeCoins: number;
  challengeDone: boolean;
  totalCoins: number;
  expGained: number;
}

/**
 * Single authoritative reward formula:
 * totalCoins = rankCoins + (challengeDone ? challengeBonusCoins : 0)
 */
export function computeMatchRewardBreakdown(
  rank: number,
  challengeDone: boolean,
  challengeBonusCoins: number
): RewardBreakdown {
  const safeRank = Math.max(1, Math.min(4, Math.round(Number.isFinite(rank) ? rank : 4)));
  const rw = MULTI_RANK_REWARDS[safeRank] || MULTI_RANK_REWARDS[4];
  const rankCoins = rw.coins;
  const isDone = Boolean(challengeDone);
  const bonus =
    isDone && Number.isFinite(challengeBonusCoins)
      ? Math.max(0, Math.round(challengeBonusCoins))
      : 0;
  return {
    rank: safeRank,
    rankCoins,
    challengeCoins: bonus,
    challengeDone: isDone,
    totalCoins: rankCoins + bonus,
    expGained: rw.exp,
  };
}

/**
 * Authoritative ranking comparator:
 * 1) Higher synced score wins
 * 2) Higher completion % breaks ties ONLY when score is equal
 * 3) Earlier finish timestamp breaks double ties
 * 4) Deterministic memberId order ensures every device matches identically
 */
export function sortMembersByScoreThenProgress<
  T extends { memberId: string; score: number; progress: number; finishedAtMs: number }
>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const scoreA = sanitizeScore(a.score);
    const scoreB = sanitizeScore(b.score);
    if (scoreB !== scoreA) return scoreB - scoreA;
    const progA = sanitizeProgress(a.progress);
    const progB = sanitizeProgress(b.progress);
    if (progB !== progA) return progB - progA;
    const finA = a.finishedAtMs > 0 ? a.finishedAtMs : Number.MAX_SAFE_INTEGER;
    const finB = b.finishedAtMs > 0 ? b.finishedAtMs : Number.MAX_SAFE_INTEGER;
    if (finA !== finB) return finA - finB;
    return a.memberId.localeCompare(b.memberId);
  });
}

/**
 * Builds the canonical FinalMatchResults snapshot stored in rooms/{roomCode}.finalResults
 * strictly from synced Firestore member documents.
 * Any member whose doc does not carry the current matchKey is treated as unsynced (0 / false),
 * preventing stale previous-match scores from ever leaking into a rematch.
 */
export function buildFinalResultsSnapshot(
  room: RoomDoc,
  rawMembers: RoomMember[],
  finalizedBy: string,
  nowMs = Date.now(),
  options?: { allowDnfForUnsynced?: boolean }
): FinalMatchResults {
  const allowDnf = Boolean(options?.allowDnfForUnsynced);
  const matchKey = makeMatchKey(room.roomCode, room.startedAtMs);
  const humanMembers = rawMembers.filter((m) => !m.isBot);

  const normalized = humanMembers.map((m) => {
    const syncedForMatch = m.matchKey === matchKey;
    const flushed = m.flushedForMatchKey === matchKey;
    const isDnf = allowDnf && (!syncedForMatch || !flushed);
    const score = isDnf ? 0 : syncedForMatch ? sanitizeScore(m.score) : 0;
    const progress = isDnf ? 0 : syncedForMatch ? sanitizeProgress(m.progress) : 0;
    const combo = isDnf ? 1 : syncedForMatch ? sanitizeCombo(m.combo) : 1;
    const spotsCleared = isDnf ? 0 : syncedForMatch ? sanitizeSpots(m.spotsCleared) : 0;
    const challengeCount = isDnf
      ? 0
      : syncedForMatch
        ? sanitizeChallengeCount(m.challengeCount ?? 0)
        : 0;
    const challengeDone = isDnf ? false : syncedForMatch ? Boolean(m.challengeDone) : false;
    const finishedAtMs = isDnf ? 0 : syncedForMatch ? sanitizeTimestamp(m.finishedAtMs) : 0;
    return {
      memberId: m.memberId,
      displayName: filterSafeDisplayName(m.displayName, 'Bạn Nhỏ Spa').name.slice(0, 28),
      avatarUrl: sanitizePublicAvatarUrl(m.avatarUrl),
      charId: m.charId || 'mai',
      charStyle: normalizeCharacterStyle(m.charStyle),
      viewAngle: normalizeViewAngle(m.viewAngle),
      score,
      progress,
      combo,
      spotsCleared,
      challengeCount,
      challengeDone,
      finishedAtMs,
      syncedForMatch: isDnf ? false : syncedForMatch,
      flushed: isDnf ? false : flushed,
      ...(isDnf ? { dnf: true } : {}),
    };
  });

  const sorted = [...normalized].sort((a, b) => {
    const dnfA = Boolean(a.dnf);
    const dnfB = Boolean(b.dnf);
    if (dnfA !== dnfB) return dnfA ? 1 : -1;
    const scoreA = sanitizeScore(a.score);
    const scoreB = sanitizeScore(b.score);
    if (scoreB !== scoreA) return scoreB - scoreA;
    const progA = sanitizeProgress(a.progress);
    const progB = sanitizeProgress(b.progress);
    if (progB !== progA) return progB - progA;
    const finA = a.finishedAtMs > 0 ? a.finishedAtMs : Number.MAX_SAFE_INTEGER;
    const finB = b.finishedAtMs > 0 ? b.finishedAtMs : Number.MAX_SAFE_INTEGER;
    if (finA !== finB) return finA - finB;
    return a.memberId.localeCompare(b.memberId);
  });

  let activeRank = 0;
  const rankedMembers: FinalResultMember[] = sorted.map((m, idx) => {
    if (m.dnf) {
      return {
        ...m,
        rank: Math.min(4, Math.max(1, idx + 1)),
        rankCoins: 0,
        challengeCoins: 0,
        totalCoins: 0,
        expGained: 0,
      };
    }
    activeRank += 1;
    const rw = computeMatchRewardBreakdown(
      activeRank,
      m.challengeDone,
      room.challenge.bonusCoins
    );
    return {
      ...m,
      rank: rw.rank,
      rankCoins: rw.rankCoins,
      challengeCoins: rw.challengeCoins,
      totalCoins: rw.totalCoins,
      expGained: rw.expGained,
    };
  });

  return {
    matchKey,
    roomCode: room.roomCode,
    startedAtMs: room.startedAtMs,
    rematchCount: room.rematchCount,
    finalizedAtMs: nowMs,
    finalizedBy,
    challenge: { ...room.challenge },
    rankedMembers,
  };
}

/**
 * Strictly validates that a FinalMatchResults object is complete, internally consistent,
 * and contains every required field for every member (never allowing missing/partial data).
 */
export function isCompleteFinalResults(
  fr: FinalMatchResults | null | undefined,
  expectedMatchKey?: string,
  requiredMemberIds?: string[]
): fr is FinalMatchResults {
  if (!fr || typeof fr !== 'object') return false;
  if (!fr.matchKey || !fr.roomCode) return false;
  if (expectedMatchKey && fr.matchKey !== expectedMatchKey) return false;
  if (!Array.isArray(fr.rankedMembers) || fr.rankedMembers.length === 0) return false;

  const seenIds = new Set<string>();
  for (const m of fr.rankedMembers) {
    if (!m || typeof m !== 'object') return false;
    if (typeof m.memberId !== 'string' || !m.memberId.trim()) return false;
    if (seenIds.has(m.memberId)) return false;
    seenIds.add(m.memberId);

    if (typeof m.displayName !== 'string' || !m.displayName.trim()) return false;
    if (m.dnf === true) {
      // Honest DNF entry: must NEVER fabricate scores, progress, Coin, or XP
      if (
        m.score !== 0 ||
        m.progress !== 0 ||
        m.rankCoins !== 0 ||
        m.challengeCoins !== 0 ||
        m.totalCoins !== 0 ||
        m.expGained !== 0 ||
        m.challengeDone !== false
      ) {
        return false;
      }
      continue;
    }
    if (m.syncedForMatch !== true || m.flushed !== true) return false;
    if (typeof m.challengeDone !== 'boolean') return false;

    if (
      typeof m.score !== 'number' ||
      !Number.isFinite(m.score) ||
      m.score < 0 ||
      m.score > 1000000
    ) {
      return false;
    }
    if (
      typeof m.progress !== 'number' ||
      !Number.isFinite(m.progress) ||
      m.progress < 0 ||
      m.progress > 100
    ) {
      return false;
    }
    if (
      typeof m.rank !== 'number' ||
      !Number.isFinite(m.rank) ||
      m.rank < 1 ||
      m.rank > 4
    ) {
      return false;
    }
    if (
      typeof m.rankCoins !== 'number' ||
      !Number.isFinite(m.rankCoins) ||
      m.rankCoins < 0
    ) {
      return false;
    }
    if (
      typeof m.challengeCoins !== 'number' ||
      !Number.isFinite(m.challengeCoins) ||
      m.challengeCoins < 0
    ) {
      return false;
    }
    if (
      typeof m.totalCoins !== 'number' ||
      !Number.isFinite(m.totalCoins) ||
      m.totalCoins < 0
    ) {
      return false;
    }
    if (
      typeof m.expGained !== 'number' ||
      !Number.isFinite(m.expGained) ||
      m.expGained < 0
    ) {
      return false;
    }
    if (!m.challengeDone && m.challengeCoins !== 0) return false;
    if (m.totalCoins !== m.rankCoins + m.challengeCoins) return false;
  }

  if (requiredMemberIds && requiredMemberIds.length > 0) {
    for (const id of requiredMemberIds) {
      if (id && !seenIds.has(id)) return false;
    }
  }

  return true;
}

/**
 * Single-source ranking panel selector after finalize.
 * Takes ONLY frozenResults (never live members) so live score/progress values
 * (e.g. live 1655/78%) can NEVER leak into the panel after finalize (e.g. frozen 1602/74%).
 */
export function resolveFrozenPanelMembers(
  frozenResults: FinalMatchResults | null | undefined,
  expectedMatchKey?: string
): Array<RoomMember & { syncedForMatch: boolean; isMissingDoc: boolean }> | null {
  if (!frozenResults) return null;
  const checkKey = expectedMatchKey || frozenResults.matchKey;
  if (!isCompleteFinalResults(frozenResults, checkKey)) return null;
  return frozenResults.rankedMembers.map((fm) => ({
    memberId: fm.memberId,
    displayName: fm.displayName,
    avatarUrl: fm.avatarUrl,
    charId: fm.charId,
    charStyle: normalizeCharacterStyle(fm.charStyle),
    viewAngle: normalizeViewAngle(fm.viewAngle),
    isBot: false,
    ready: true,
    matchKey: frozenResults.matchKey,
    progress: fm.progress,
    score: fm.score,
    combo: fm.combo,
    spotsCleared: fm.spotsCleared,
    challengeCount: fm.challengeCount,
    challengeDone: fm.challengeDone,
    flushedForMatchKey: frozenResults.matchKey,
    flushedAtMs: frozenResults.finalizedAtMs,
    mood: 'happy',
    activeTool: 'foam',
    slowedUntilMs: 0,
    lastHeartbeatMs: frozenResults.finalizedAtMs,
    finishedAtMs: fm.finishedAtMs,
    rank: fm.rank,
    rematchVote: 'none',
    syncedForMatch: !fm.dnf,
    isMissingDoc: Boolean(fm.dnf),
  }));
}

/**
 * Merges live Firestore member docs with room.participantIds during active/finished matches
 * so a participant whose doc is temporarily missing/disconnected NEVER vanishes from the panel
 * or turns their bed into an "empty bed".
 */
export function mergeParticipantsForLivePanel(
  humanMembers: RoomMember[],
  participantIds: string[] | undefined,
  isMatchActiveOrFinished: boolean,
  fallbackNames?: Record<string, { displayName?: string; charId?: string; charStyle?: RoomMember['charStyle']; viewAngle?: RoomMember['viewAngle'] }>
): Array<RoomMember & { isMissingDoc?: boolean }> {
  const byId = new Map<string, RoomMember & { isMissingDoc?: boolean }>();
  for (const m of humanMembers) {
    if (!m.isBot) {
      byId.set(m.memberId, { ...m, isMissingDoc: false });
    }
  }
  if (!isMatchActiveOrFinished || !Array.isArray(participantIds) || participantIds.length === 0) {
    return Array.from(byId.values());
  }
  const ordered: Array<RoomMember & { isMissingDoc?: boolean }> = [];
  const seen = new Set<string>();
  for (const uid of participantIds) {
    if (!uid || seen.has(uid)) continue;
    seen.add(uid);
    const existing = byId.get(uid);
    if (existing) {
      ordered.push(existing);
    } else {
      const hint = fallbackNames?.[uid];
      ordered.push({
        memberId: uid,
        displayName: filterSafeDisplayName(hint?.displayName || 'Đang kết nối lại', 'Đang kết nối lại').name.slice(0, 28),
        avatarUrl: '',
        charId: hint?.charId || 'mai',
        charStyle: normalizeCharacterStyle(hint?.charStyle),
        viewAngle: normalizeViewAngle(hint?.viewAngle),
        isBot: false,
        ready: false,
        matchKey: '',
        progress: 0,
        score: 0,
        combo: 1,
        spotsCleared: 0,
        challengeCount: 0,
        challengeDone: false,
        flushedForMatchKey: '',
        flushedAtMs: 0,
        mood: 'idle',
        activeTool: 'foam',
        slowedUntilMs: 0,
        lastHeartbeatMs: 0,
        finishedAtMs: 0,
        rank: 0,
        rematchVote: 'none',
        isMissingDoc: true,
      });
    }
  }
  for (const [uid, m] of byId.entries()) {
    if (!seen.has(uid)) {
      ordered.push(m);
    }
  }
  return ordered;
}

/**
 * Pure helper to determine restored state on mid-match rejoin (preserves score, progress,
 * challengeCount, challengeDone, charId, charStyle, viewAngle, and safe displayName).
 */
export function extractRejoinMemberState(
  member: RoomMember | null | undefined,
  expectedMatchKey: string,
  maxSpots = 6
): {
  restored: boolean;
  progress: number;
  score: number;
  combo: number;
  spotsCleared: number;
  challengeCount: number;
  challengeDone: boolean;
  mood: RoomMember['mood'];
  activeTool: RoomMember['activeTool'];
  finishedAtMs: number;
  displayName: string;
  charId: string;
  charStyle: RoomMember['charStyle'];
  viewAngle: NonNullable<RoomMember['viewAngle']>;
} | null {
  if (!member || !expectedMatchKey || member.matchKey !== expectedMatchKey) return null;
  return {
    restored: true,
    progress: sanitizeProgressFloat(member.progress),
    score: sanitizeScore(member.score),
    combo: sanitizeCombo(member.combo),
    spotsCleared: Math.min(maxSpots, sanitizeSpots(member.spotsCleared)),
    challengeCount: sanitizeChallengeCount(member.challengeCount ?? 0),
    challengeDone: Boolean(member.challengeDone),
    mood: member.mood || 'idle',
    activeTool: member.activeTool || 'foam',
    finishedAtMs: sanitizeTimestamp(member.finishedAtMs),
    displayName: filterSafeDisplayName(member.displayName, 'Bạn Nhỏ Spa').name.slice(0, 28),
    charId: member.charId || 'mai',
    charStyle: normalizeCharacterStyle(member.charStyle),
    viewAngle: normalizeViewAngle(member.viewAngle),
  };
}


