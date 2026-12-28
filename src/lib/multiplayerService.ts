import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  Unsubscribe,
} from 'firebase/firestore';
import {
  CharacterStyle,
  CharacterViewAngle,
  FinalMatchResults,
  FinalResultMember,
  MoodId,
  RoomChallenge,
  RoomDoc,
  RoomEffect,
  RoomMember,
  SkillCardId,
  ToolId,
} from '../types/game';
import { CHARACTERS, ROOM_CHALLENGES } from '../data/gameData';
import { db, handleFirestoreError, OperationType } from './firebase';
import { BUILD_VERSION } from './buildInfo';
import { normalizeCharacterStyle, normalizeViewAngle } from './characterStyles';
import {
  buildFinalResultsSnapshot,
  isCompleteFinalResults,
  makeMatchKey,
  sanitizeChallengeCount,
  sanitizeCombo,
  sanitizeProgress,
  sanitizeScore,
  sanitizeSpots,
  sanitizeTimestamp,
} from './multiplayerRewards';

const ROOMS_COL = 'rooms';

const BOT_NAMES = ['BOT Sakura', 'BOT Mây Nhỏ', 'BOT Nắng Mai'];

export const FINISHED_ROOM_TTL_MS = 10 * 60 * 1000;
const EMPTY_FINISHED_TTL_MS = 60 * 1000;

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function randomChallenge(): RoomChallenge {
  return ROOM_CHALLENGES[Math.floor(Math.random() * ROOM_CHALLENGES.length)];
}

export async function createRoom(
  hostUid: string,
  displayName: string,
  avatarUrl: string,
  charId: string,
  charStyle: CharacterStyle,
  viewAngle: CharacterViewAngle = 'front'
): Promise<string> {
  const roomCode = generateRoomCode();
  const roomPath = `${ROOMS_COL}/${roomCode}`;
  const now = Date.now();
  try {
    await setDoc(doc(db, ROOMS_COL, roomCode), {
      roomCode,
      hostId: hostUid,
      status: 'lobby',
      challenge: randomChallenge(),
      matchDurationSec: 75,
      startedAtMs: 0,
      endsAtMs: 0,
      rematchCount: 0,
      hostLeft: false,
      hostLeftAtMs: 0,
      closeAfterMs: 0,
      allLeftAtMs: 0,
      participantIds: [],
      buildVersion: BUILD_VERSION,
      finalResults: null,
      updatedAtMs: now,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, ROOMS_COL, roomCode, 'members', hostUid), {
      memberId: hostUid,
      displayName: (displayName || 'Chủ phòng').trim().slice(0, 28),
      avatarUrl: (avatarUrl || '').slice(0, 260),
      charId,
      charStyle: normalizeCharacterStyle(charStyle),
      viewAngle: normalizeViewAngle(viewAngle),
      isBot: false,
      ready: true,
      buildVersion: BUILD_VERSION,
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
      lastHeartbeatMs: now,
      finishedAtMs: 0,
      rank: 0,
      rematchVote: 'none',
    });
    return roomCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, roomPath);
  }
}

export async function joinRoom(
  rawCode: string,
  uid: string,
  displayName: string,
  avatarUrl: string,
  charId: string,
  charStyle: CharacterStyle,
  viewAngle: CharacterViewAngle = 'front'
): Promise<RoomDoc> {
  const roomCode = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const roomRef = doc(db, ROOMS_COL, roomCode);
  const memberRef = doc(db, ROOMS_COL, roomCode, 'members', uid);

  // Pre-read current member count before transaction (Firestore Web SDK transactions don't support collection queries).
  const preMembersSnap = await getDocs(query(collection(db, ROOMS_COL, roomCode, 'members'), limit(6)));
  const preAlreadyIn = preMembersSnap.docs.some((d) => d.id === uid);
  const preSize = preMembersSnap.size;

  return runTransaction(db, async (txn) => {
    const snap = await txn.get(roomRef);
    if (!snap.exists()) {
      throw new Error(`Không tìm thấy phòng mã "${roomCode}".`);
    }
    const room = mapRoomDoc(snap.data());
    const memberSnap = await txn.get(memberRef);

    // STRICT TRANSACTIONAL LATE-JOIN BLOCK:
    // Once status !== 'lobby', only original participants with the exact same uid may rejoin!
    if (room.status !== 'lobby') {
      const hasParticipantsList =
        Array.isArray(room.participantIds) && room.participantIds.length > 0;
      const isParticipant = hasParticipantsList && room.participantIds!.includes(uid);
      const inFinalResults = Boolean(
        room.status === 'finished' &&
          room.finalResults?.rankedMembers?.some((m) => m.memberId === uid)
      );
      const legacyRejoin =
        !hasParticipantsList && memberSnap.exists();

      if (!isParticipant && !inFinalResults && !legacyRejoin) {
        throw new Error(
          'Trận đấu đã bắt đầu — bạn không thể vào giữa chừng. Hãy đợi ván sau hoặc tạo phòng mới nhé!'
        );
      }
      return room;
    }

    if (!memberSnap.exists() && !preAlreadyIn && preSize >= 4) {
      throw new Error('Phòng đã đủ tối đa 4 người chơi!');
    }

    const now = Date.now();
    const keepReady = memberSnap.exists()
      ? Boolean((memberSnap.data() as Record<string, unknown>).ready)
      : room.hostId === uid;

    txn.set(memberRef, {
      memberId: uid,
      displayName: (displayName || 'Người chơi').trim().slice(0, 28),
      avatarUrl: (avatarUrl || '').slice(0, 260),
      charId,
      charStyle: normalizeCharacterStyle(charStyle),
      viewAngle: normalizeViewAngle(viewAngle),
      isBot: false,
      ready: keepReady,
      buildVersion: BUILD_VERSION,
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
      lastHeartbeatMs: now,
      finishedAtMs: 0,
      rank: 0,
      rematchVote: 'none',
    });

    return room;
  });
}

export async function setMemberReady(
  roomCode: string,
  uid: string,
  ready: boolean
): Promise<void> {
  await updateDoc(doc(db, ROOMS_COL, roomCode, 'members', uid), {
    ready,
    lastHeartbeatMs: Date.now(),
  });
}

export async function updateMemberCharacter(
  roomCode: string,
  uid: string,
  charId: string,
  charStyle: CharacterStyle,
  viewAngle: CharacterViewAngle = 'front'
): Promise<void> {
  await updateDoc(doc(db, ROOMS_COL, roomCode, 'members', uid), {
    charId,
    charStyle: normalizeCharacterStyle(charStyle),
    viewAngle: normalizeViewAngle(viewAngle),
    lastHeartbeatMs: Date.now(),
  });
}

export async function updateMemberDisplayName(
  roomCode: string,
  uid: string,
  displayName: string
): Promise<void> {
  const clean = (displayName || 'Khách Spa').trim().slice(0, 28) || 'Khách Spa';
  await updateDoc(doc(db, ROOMS_COL, roomCode, 'members', uid), {
    displayName: clean,
    lastHeartbeatMs: Date.now(),
  });
}

export async function sendMemberHeartbeat(roomCode: string, uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, ROOMS_COL, roomCode, 'members', uid), {
      lastHeartbeatMs: Date.now(),
    });
  } catch {
    // Ignore if room/member was removed
  }
}

export async function setMemberRematchVote(
  roomCode: string,
  uid: string,
  vote: 'none' | 'yes' | 'no'
): Promise<void> {
  await updateDoc(doc(db, ROOMS_COL, roomCode, 'members', uid), {
    rematchVote: vote,
    lastHeartbeatMs: Date.now(),
  });
}

export async function sendMemberCheer(
  roomCode: string,
  uid: string,
  cheerText: string
): Promise<void> {
  try {
    await updateDoc(doc(db, ROOMS_COL, roomCode, 'members', uid), {
      cheerText: cheerText.slice(0, 48),
      cheerAtMs: Date.now(),
      lastHeartbeatMs: Date.now(),
    });
  } catch {
    // Ignore soft errors
  }
}

export async function deleteRoom(roomCode: string): Promise<void> {
  try {
    await deleteDoc(doc(db, ROOMS_COL, roomCode));
  } catch {
    // Ignore if already deleted or caller is not host
  }
}

/**
 * Checks Firestore directly for any other non-bot human member still in the room.
 * Returns null if the check fails so callers fail safe (do NOT delete the room).
 */
export async function getRemainingHumanMembers(
  roomCode: string,
  excludeUid: string
): Promise<RoomMember[] | null> {
  try {
    const snap = await getDocs(query(collection(db, ROOMS_COL, roomCode, 'members'), limit(6)));
    const remaining: RoomMember[] = [];
    for (const d of snap.docs) {
      if (d.id === excludeUid) continue;
      const mapped = mapMemberDoc(d.id, d.data());
      if (mapped.isBot) continue;
      remaining.push(mapped);
    }
    return remaining;
  } catch {
    return null;
  }
}

export async function markHostLeftRoom(
  roomCode: string,
  status: 'playing' | 'finished' = 'finished',
  ttlMs = FINISHED_ROOM_TTL_MS
): Promise<void> {
  const now = Date.now();
  try {
    await updateDoc(doc(db, ROOMS_COL, roomCode), {
      status,
      hostLeft: true,
      hostLeftAtMs: now,
      closeAfterMs: now + ttlMs,
      updatedAtMs: now,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Soft fail if room was already removed or caller lacks permission
  }
}

export async function markFinishedRoomAllLeft(roomCode: string): Promise<void> {
  const now = Date.now();
  try {
    await updateDoc(doc(db, ROOMS_COL, roomCode), {
      status: 'finished',
      allLeftAtMs: now,
      closeAfterMs: now + EMPTY_FINISHED_TTL_MS,
      updatedAtMs: now,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Soft fail if room was already removed
  }
}

/**
 * Safely departs a room:
 * - In 'lobby': host deletes room as before; non-host deletes own member doc.
 * - In 'playing' / 'finished': NEVER deletes the room while other humans remain!
 *   Host departure marks hostLeft=true with a safe closeAfterMs timeout.
 *   Only deletes when the host leaves an empty room (0 other humans verified).
 *   If the last non-host leaves a finished room, marks allLeftAtMs for cleanup.
 */
export async function leaveRoomSafely(
  roomCode: string,
  uid: string,
  opts: {
    wasHost: boolean;
    status: 'lobby' | 'playing' | 'finished';
    markDeclinedRematch?: boolean;
  }
): Promise<void> {
  if (opts.markDeclinedRematch) {
    try {
      await setMemberRematchVote(roomCode, uid, 'no');
    } catch {
      // ignore soft errors
    }
  }

  if (opts.status === 'lobby') {
    await leaveRoom(roomCode, uid);
    if (opts.wasHost) {
      await deleteRoom(roomCode);
    }
    return;
  }

  // In 'playing' or 'finished', inspect Firestore before deciding whether to delete
  const remaining = await getRemainingHumanMembers(roomCode, uid);
  const noOtherHumans = remaining !== null && remaining.length === 0;

  if (opts.wasHost) {
    if (noOtherHumans) {
      await leaveRoom(roomCode, uid);
      await deleteRoom(roomCode);
    } else {
      // Keep room & results alive for remaining players; mark host departed with safe TTL
      await markHostLeftRoom(roomCode, opts.status, FINISHED_ROOM_TTL_MS);
      await leaveRoom(roomCode, uid);
    }
    return;
  }

  await leaveRoom(roomCode, uid);
  if (noOtherHumans && opts.status === 'finished') {
    await markFinishedRoomAllLeft(roomCode);
  }
}

export async function fillRoomWithBots(
  roomCode: string,
  currentMembers: RoomMember[]
): Promise<void> {
  const needed = Math.max(0, 4 - currentMembers.length);
  const existingIds = new Set(currentMembers.map((m) => m.memberId));
  const styles: CharacterStyle[] = ['anime2d', 'pixar3d', 'realistic'];
  const now = Date.now();

  let added = 0;
  for (let i = 1; i <= 3 && added < needed; i++) {
    const botId = `bot_${i}`;
    if (existingIds.has(botId)) continue;
    const ch = CHARACTERS[(i + 1) % CHARACTERS.length];
    await setDoc(doc(db, ROOMS_COL, roomCode, 'members', botId), {
      memberId: botId,
      displayName: BOT_NAMES[i - 1],
      avatarUrl: '',
      charId: ch.id,
      charStyle: styles[i % styles.length],
      isBot: true,
      ready: true,
      progress: 0,
      score: 0,
      combo: 1,
      spotsCleared: 0,
      mood: 'idle',
      activeTool: 'foam',
      slowedUntilMs: 0,
      lastHeartbeatMs: now,
      finishedAtMs: 0,
      rank: 0,
    });
    added++;
  }
}

export async function removeBotsFromRoom(
  roomCode: string,
  currentMembers: RoomMember[]
): Promise<void> {
  const bots = currentMembers.filter((m) => m.isBot);
  for (const bot of bots) {
    await deleteDoc(doc(db, ROOMS_COL, roomCode, 'members', bot.memberId));
  }
}

export async function startMatch(
  roomCode: string,
  callerUid: string,
  durationSec = 75
): Promise<void> {
  const roomRef = doc(db, ROOMS_COL, roomCode);
  // Pull authoritative server state for all members BEFORE starting!
  const freshMembers = await fetchFreshRoomMembers(roomCode);
  const humanMembers = freshMembers.filter((m) => !m.isBot);

  await runTransaction(db, async (txn) => {
    const snap = await txn.get(roomRef);
    if (!snap.exists()) {
      throw new Error('Phòng không còn tồn tại.');
    }
    const room = mapRoomDoc(snap.data());
    if (room.status !== 'lobby') {
      throw new Error('Trận đấu đã bắt đầu rồi.');
    }
    if (room.hostId !== callerUid) {
      throw new Error('Chỉ chủ phòng mới có thể bắt đầu trận đấu.');
    }
    if (humanMembers.length < 2) {
      throw new Error('Cần tối thiểu 2 người chơi trong phòng để bắt đầu.');
    }
    if (humanMembers.length > 4) {
      throw new Error('Phòng vượt quá tối đa 4 người chơi.');
    }

    // Re-read every current member inside the transaction to prevent race with unready/late-join!
    const verifiedParticipants: RoomMember[] = [];
    for (const m of humanMembers) {
      const mSnap = await txn.get(doc(db, ROOMS_COL, roomCode, 'members', m.memberId));
      if (mSnap.exists()) {
        const mapped = mapMemberDoc(mSnap.id, mSnap.data());
        if (!mapped.isBot) verifiedParticipants.push(mapped);
      }
    }

    if (verifiedParticipants.length < 2) {
      throw new Error('Cần tối thiểu 2 người chơi đang ở trong phòng để bắt đầu.');
    }

    const notReady = verifiedParticipants.filter(
      (m) => m.memberId !== room.hostId && !m.ready
    );
    if (notReady.length > 0) {
      throw new Error(
        `Chưa thể bắt đầu — đang chờ sẵn sàng: ${notReady.map((m) => m.displayName).join(', ')}`
      );
    }

    const now = Date.now();
    const challenge = randomChallenge();
    txn.update(roomRef, {
      status: 'playing',
      challenge,
      matchDurationSec: durationSec,
      startedAtMs: now,
      endsAtMs: now + durationSec * 1000,
      hostLeft: false,
      hostLeftAtMs: 0,
      closeAfterMs: 0,
      allLeftAtMs: 0,
      participantIds: verifiedParticipants.map((m) => m.memberId),
      buildVersion: BUILD_VERSION,
      finalResults: null,
      updatedAtMs: now,
      updatedAt: serverTimestamp(),
    });
  });
}

/**
 * Safely initializes or restores own member doc for a matchKey.
 * If the player reloads/reconnects mid-match (same matchKey), returns their existing synced stats
 * instead of wiping their score back to 0!
 */
export async function ensureOwnMemberForMatch(
  roomCode: string,
  uid: string,
  matchKey: string
): Promise<{ restored: boolean; member: RoomMember | null }> {
  const memberRef = doc(db, ROOMS_COL, roomCode, 'members', uid);
  try {
    const snap = await getDoc(memberRef);
    if (snap.exists()) {
      const mapped = mapMemberDoc(uid, snap.data());
      if (mapped.matchKey === matchKey) {
        return { restored: true, member: mapped };
      }
    }
  } catch {
    // Fall through to reset write
  }
  await resetOwnMemberForMatch(roomCode, uid, matchKey);
  return { restored: false, member: null };
}

export async function resetOwnMemberForMatch(
  roomCode: string,
  uid: string,
  matchKey = ''
): Promise<void> {
  await updateDoc(doc(db, ROOMS_COL, roomCode, 'members', uid), {
    matchKey,
    progress: 0,
    score: 0,
    combo: 1,
    spotsCleared: 0,
    challengeCount: 0,
    challengeDone: false,
    flushedForMatchKey: '',
    flushedAtMs: 0,
    mood: 'idle',
    slowedUntilMs: 0,
    finishedAtMs: 0,
    rank: 0,
    rematchVote: 'none',
    lastHeartbeatMs: Date.now(),
  });
}

export async function syncMemberProgress(
  roomCode: string,
  memberId: string,
  payload: {
    matchKey?: string;
    progress: number;
    score: number;
    combo: number;
    spotsCleared: number;
    challengeCount?: number;
    challengeDone?: boolean;
    flushedForMatchKey?: string;
    flushedAtMs?: number;
    mood: MoodId;
    activeTool: ToolId;
    finishedAtMs?: number;
    slowedUntilMs?: number;
  }
): Promise<boolean> {
  try {
    const now = Date.now();
    const updatePayload: Record<string, unknown> = {
      progress: sanitizeProgress(payload.progress),
      score: sanitizeScore(payload.score),
      combo: sanitizeCombo(payload.combo),
      spotsCleared: sanitizeSpots(payload.spotsCleared),
      mood: payload.mood,
      activeTool: payload.activeTool,
      lastHeartbeatMs: now,
    };
    if (payload.matchKey) {
      updatePayload.matchKey = payload.matchKey;
    }
    if (payload.challengeCount !== undefined) {
      updatePayload.challengeCount = sanitizeChallengeCount(payload.challengeCount);
    }
    if (payload.challengeDone !== undefined) {
      updatePayload.challengeDone = Boolean(payload.challengeDone);
    }
    if (payload.flushedForMatchKey) {
      updatePayload.flushedForMatchKey = payload.flushedForMatchKey;
      updatePayload.flushedAtMs = payload.flushedAtMs ? sanitizeTimestamp(payload.flushedAtMs) : now;
    }
    if (payload.finishedAtMs && Number.isFinite(payload.finishedAtMs)) {
      updatePayload.finishedAtMs = sanitizeTimestamp(payload.finishedAtMs);
    }
    if (payload.slowedUntilMs !== undefined && Number.isFinite(payload.slowedUntilMs)) {
      updatePayload.slowedUntilMs = sanitizeTimestamp(payload.slowedUntilMs);
    }
    await updateDoc(doc(db, ROOMS_COL, roomCode, 'members', memberId), updatePayload);
    return true;
  } catch {
    return false;
  }
}

export async function fetchFreshRoomMembers(roomCode: string): Promise<RoomMember[]> {
  const q = query(collection(db, ROOMS_COL, roomCode, 'members'), limit(6));
  try {
    const snap = await getDocsFromServer(q);
    return snap.docs.map((d) => mapMemberDoc(d.id, d.data()));
  } catch {
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapMemberDoc(d.id, d.data()));
  }
}

export type FinalizeRoomResult =
  | { status: 'finalized'; canonical: FinalMatchResults }
  | { status: 'waiting'; pendingNames: string[] }
  | { status: 'missing_room' }
  | { status: 'error' };

/**
 * Atomically freezes and persists canonical finalResults on rooms/{roomCode}
 * strictly from fresh Firestore member docs.
 * NEVER freezes stale member docs: every human member currently in the room MUST have
 * matchKey === expectedKey AND flushedForMatchKey === expectedKey BEFORE finalResults is written!
 * First complete writer for the matchKey wins — subsequent callers return the exact stored snapshot.
 */
export async function finalizeRoomResults(
  roomCode: string,
  expectedStartedAtMs: number,
  finalizedBy: string
): Promise<FinalizeRoomResult> {
  const roomRef = doc(db, ROOMS_COL, roomCode);
  const expectedKey = makeMatchKey(roomCode, expectedStartedAtMs);

  // Pull authoritative server state for all members BEFORE attempting to lock the snapshot
  let freshMembers: RoomMember[] = [];
  try {
    freshMembers = await fetchFreshRoomMembers(roomCode);
  } catch {
    return { status: 'error' };
  }
  const humanMembers = freshMembers.filter((m) => !m.isBot);

  try {
    return await runTransaction(db, async (txn) => {
      const snap = await txn.get(roomRef);
      if (!snap.exists()) return { status: 'missing_room' as const };
      const room = mapRoomDoc(snap.data());
      if (room.startedAtMs !== expectedStartedAtMs) {
        // Stale call from a previous rematch — never overwrite!
        return { status: 'missing_room' as const };
      }
      if (
        room.finalResults &&
        isCompleteFinalResults(room.finalResults, expectedKey)
      ) {
        // Already frozen canonically by another device — return exact stored snapshot!
        return { status: 'finalized' as const, canonical: room.finalResults };
      }

      // Restrict canonical results strictly to frozen participantIds when present (blocks late joiners!)
      const hasParticipantsList =
        Array.isArray(room.participantIds) && room.participantIds.length > 0;
      const eligibleMembers = hasParticipantsList
        ? humanMembers.filter((m) => room.participantIds!.includes(m.memberId))
        : humanMembers;

      if (eligibleMembers.length === 0) {
        return { status: 'waiting' as const, pendingNames: [] };
      }

      // STRICT GUARD: every eligible human member MUST have flushed final score/progress/challenge for this matchKey!
      const notFlushed = eligibleMembers.filter(
        (m) => m.matchKey !== expectedKey || m.flushedForMatchKey !== expectedKey
      );
      if (notFlushed.length > 0) {
        return {
          status: 'waiting' as const,
          pendingNames: notFlushed.map((m) => m.displayName || 'Người chơi'),
        };
      }

      const now = Date.now();
      const canonical = buildFinalResultsSnapshot(room, eligibleMembers, finalizedBy, now);
      if (
        !isCompleteFinalResults(
          canonical,
          expectedKey,
          eligibleMembers.map((m) => m.memberId)
        )
      ) {
        return {
          status: 'waiting' as const,
          pendingNames: eligibleMembers.map((m) => m.displayName || 'Người chơi'),
        };
      }

      txn.update(roomRef, {
        status: 'finished',
        finalResults: canonical,
        updatedAtMs: now,
        updatedAt: serverTimestamp(),
      });
      return { status: 'finalized' as const, canonical };
    });
  } catch {
    return { status: 'error' };
  }
}

export async function sendSkillEffect(
  roomCode: string,
  fromId: string,
  fromName: string,
  targetId: string,
  skillId: SkillCardId,
  durationMs: number
): Promise<void> {
  await addDoc(collection(db, ROOMS_COL, roomCode, 'effects'), {
    fromId,
    fromName: fromName.slice(0, 28),
    targetId,
    skillId,
    durationMs,
    createdAtMs: Date.now(),
    createdAt: serverTimestamp(),
  });
}

export async function finishRoomMatch(roomCode: string): Promise<void> {
  try {
    await updateDoc(doc(db, ROOMS_COL, roomCode), {
      status: 'finished',
      updatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if already finished
  }
}

export async function triggerRematch(
  roomCode: string,
  prevRematchCount: number,
  _members: RoomMember[]
): Promise<void> {
  const now = Date.now();
  await updateDoc(doc(db, ROOMS_COL, roomCode), {
    status: 'lobby',
    challenge: randomChallenge(),
    startedAtMs: 0,
    endsAtMs: 0,
    rematchCount: prevRematchCount + 1,
    hostLeft: false,
    hostLeftAtMs: 0,
    closeAfterMs: 0,
    allLeftAtMs: 0,
    participantIds: [],
    buildVersion: BUILD_VERSION,
    finalResults: null,
    updatedAtMs: now,
    updatedAt: serverTimestamp(),
  });
}

export async function leaveRoom(roomCode: string, uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, ROOMS_COL, roomCode, 'members', uid));
  } catch {
    // Ignore if already removed
  }
}

function isFiniteNum(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

function mapFinalResultMember(raw: unknown): FinalResultMember | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  const memberId = typeof d.memberId === 'string' ? d.memberId.trim() : '';
  const displayName = typeof d.displayName === 'string' ? d.displayName.trim().slice(0, 28) : '';
  if (!memberId || !displayName) return null;

  // Strictly reject missing or invalid numeric/boolean fields — never default missing results to 0!
  if (
    !isFiniteNum(d.score) ||
    !isFiniteNum(d.progress) ||
    !isFiniteNum(d.rank) ||
    !isFiniteNum(d.rankCoins) ||
    !isFiniteNum(d.challengeCoins) ||
    !isFiniteNum(d.totalCoins) ||
    !isFiniteNum(d.expGained) ||
    typeof d.challengeDone !== 'boolean' ||
    d.syncedForMatch !== true ||
    d.flushed !== true
  ) {
    return null;
  }

  const score = Math.round(d.score);
  const progress = Math.round(d.progress);
  const rank = Math.round(d.rank);
  const rankCoins = Math.round(d.rankCoins);
  const challengeCoins = Math.round(d.challengeCoins);
  const totalCoins = Math.round(d.totalCoins);
  const expGained = Math.round(d.expGained);

  if (
    score < 0 ||
    score > 1000000 ||
    progress < 0 ||
    progress > 100 ||
    rank < 1 ||
    rank > 4 ||
    rankCoins < 0 ||
    challengeCoins < 0 ||
    totalCoins < 0 ||
    expGained < 0 ||
    (!d.challengeDone && challengeCoins !== 0) ||
    totalCoins !== rankCoins + challengeCoins
  ) {
    return null;
  }

  return {
    memberId,
    displayName,
    avatarUrl: typeof d.avatarUrl === 'string' ? d.avatarUrl.slice(0, 260) : '',
    charId: typeof d.charId === 'string' && d.charId ? d.charId : 'mai',
    charStyle: normalizeCharacterStyle(d.charStyle),
    viewAngle: normalizeViewAngle(d.viewAngle),
    score,
    progress,
    combo: sanitizeCombo(d.combo),
    spotsCleared: sanitizeSpots(d.spotsCleared),
    challengeCount: sanitizeChallengeCount(d.challengeCount),
    challengeDone: d.challengeDone,
    finishedAtMs: sanitizeTimestamp(d.finishedAtMs),
    rank,
    rankCoins,
    challengeCoins,
    totalCoins,
    expGained,
    syncedForMatch: true,
    flushed: true,
  };
}

function mapChallenge(raw: unknown): RoomChallenge {
  const ch = (raw as Record<string, unknown>) || {};
  return {
    id: String(ch.id || 'ch_foam'),
    title: String(ch.title || ROOM_CHALLENGES[0].title),
    desc: String(ch.desc || ROOM_CHALLENGES[0].desc),
    targetTool: (ch.targetTool as RoomChallenge['targetTool']) || 'foam',
    targetCount: typeof ch.targetCount === 'number' && Number.isFinite(ch.targetCount) ? ch.targetCount : 5,
    bonusCoins: typeof ch.bonusCoins === 'number' && Number.isFinite(ch.bonusCoins) ? ch.bonusCoins : 40,
  };
}

function mapFinalResults(raw: unknown): FinalMatchResults | null {
  if (!raw || typeof raw !== 'object') return null;
  const fr = raw as Record<string, unknown>;
  const matchKey = typeof fr.matchKey === 'string' ? fr.matchKey.trim() : '';
  const roomCode = typeof fr.roomCode === 'string' ? fr.roomCode.trim() : '';
  if (!matchKey || !roomCode || !Array.isArray(fr.rankedMembers) || fr.rankedMembers.length === 0) {
    return null;
  }
  const rankedMembers: FinalResultMember[] = [];
  for (const item of fr.rankedMembers) {
    const mapped = mapFinalResultMember(item);
    // Reject the entire snapshot if ANY member entry is missing required fields!
    if (!mapped) return null;
    rankedMembers.push(mapped);
  }
  const candidate: FinalMatchResults = {
    matchKey,
    roomCode,
    startedAtMs: sanitizeTimestamp(fr.startedAtMs),
    rematchCount: sanitizeChallengeCount(fr.rematchCount),
    finalizedAtMs: sanitizeTimestamp(fr.finalizedAtMs),
    finalizedBy: String(fr.finalizedBy || ''),
    challenge: mapChallenge(fr.challenge),
    rankedMembers,
  };
  return isCompleteFinalResults(candidate, matchKey) ? candidate : null;
}

function mapMemberDoc(id: string, data: Record<string, unknown>): RoomMember {
  return {
    memberId: id,
    displayName: String(data.displayName || 'Người chơi').slice(0, 28),
    avatarUrl: String(data.avatarUrl || '').slice(0, 260),
    charId: String(data.charId || 'mai'),
    charStyle: normalizeCharacterStyle(data.charStyle),
    viewAngle: normalizeViewAngle(data.viewAngle),
    isBot: Boolean(data.isBot),
    ready: Boolean(data.ready),
    buildVersion: typeof data.buildVersion === 'string' ? data.buildVersion : undefined,
    matchKey: typeof data.matchKey === 'string' ? data.matchKey : '',
    progress: sanitizeProgress(data.progress),
    score: sanitizeScore(data.score),
    combo: sanitizeCombo(data.combo),
    spotsCleared: sanitizeSpots(data.spotsCleared),
    challengeCount: sanitizeChallengeCount(data.challengeCount),
    challengeDone: Boolean(data.challengeDone),
    flushedForMatchKey:
      typeof data.flushedForMatchKey === 'string' ? data.flushedForMatchKey : '',
    flushedAtMs: sanitizeTimestamp(data.flushedAtMs),
    mood: (data.mood as MoodId) || 'idle',
    activeTool: (data.activeTool as ToolId) || 'foam',
    slowedUntilMs: sanitizeTimestamp(data.slowedUntilMs),
    lastHeartbeatMs: sanitizeTimestamp(data.lastHeartbeatMs) || Date.now(),
    finishedAtMs: sanitizeTimestamp(data.finishedAtMs),
    rank: sanitizeChallengeCount(data.rank),
    rematchVote:
      data.rematchVote === 'yes' || data.rematchVote === 'no' ? data.rematchVote : 'none',
    cheerText: typeof data.cheerText === 'string' ? data.cheerText : undefined,
    cheerAtMs: sanitizeTimestamp(data.cheerAtMs),
  };
}

function mapRoomDoc(data: Record<string, unknown>): RoomDoc {
  return {
    roomCode: String(data.roomCode || ''),
    hostId: String(data.hostId || ''),
    status:
      data.status === 'playing' || data.status === 'finished' ? data.status : 'lobby',
    challenge: mapChallenge(data.challenge),
    matchDurationSec:
      typeof data.matchDurationSec === 'number' && Number.isFinite(data.matchDurationSec)
        ? data.matchDurationSec
        : 75,
    startedAtMs: sanitizeTimestamp(data.startedAtMs),
    endsAtMs: sanitizeTimestamp(data.endsAtMs),
    rematchCount: sanitizeChallengeCount(data.rematchCount),
    updatedAtMs: sanitizeTimestamp(data.updatedAtMs) || Date.now(),
    hostLeft: Boolean(data.hostLeft),
    hostLeftAtMs: sanitizeTimestamp(data.hostLeftAtMs),
    closeAfterMs: sanitizeTimestamp(data.closeAfterMs),
    allLeftAtMs: sanitizeTimestamp(data.allLeftAtMs),
    participantIds: Array.isArray(data.participantIds)
      ? data.participantIds.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : undefined,
    buildVersion: typeof data.buildVersion === 'string' ? data.buildVersion : undefined,
    finalResults: mapFinalResults(data.finalResults),
  };
}

export function subscribeRoom(
  roomCode: string,
  callbacks: {
    onRoom: (room: RoomDoc | null) => void;
    onMembers: (members: RoomMember[]) => void;
    onEffects: (effects: RoomEffect[]) => void;
  }
): () => void {
  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      doc(db, ROOMS_COL, roomCode),
      (snap) => {
        callbacks.onRoom(snap.exists() ? mapRoomDoc(snap.data()) : null);
      },
      (err) => console.warn('Room listener error:', err)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, ROOMS_COL, roomCode, 'members'), limit(6)),
      (snap) => {
        const list: RoomMember[] = snap.docs.map((d) => mapMemberDoc(d.id, d.data()));
        callbacks.onMembers(list);
      },
      (err) => console.warn('Members listener error:', err)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, ROOMS_COL, roomCode, 'effects'), limit(20)),
      (snap) => {
        const list: RoomEffect[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            fromId: String(data.fromId || ''),
            fromName: String(data.fromName || ''),
            targetId: String(data.targetId || ''),
            skillId: (data.skillId as SkillCardId) || 'slow',
            durationMs: typeof data.durationMs === 'number' ? data.durationMs : 5000,
            createdAtMs: typeof data.createdAtMs === 'number' ? data.createdAtMs : 0,
          };
        });
        callbacks.onEffects(list);
      },
      (err) => console.warn('Effects listener error:', err)
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}
