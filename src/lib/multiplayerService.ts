import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  Unsubscribe,
} from 'firebase/firestore';
import {
  CharacterStyle,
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
  charStyle: CharacterStyle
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
      updatedAtMs: now,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, ROOMS_COL, roomCode, 'members', hostUid), {
      memberId: hostUid,
      displayName: (displayName || 'Chủ phòng').trim().slice(0, 28),
      avatarUrl: (avatarUrl || '').slice(0, 260),
      charId,
      charStyle,
      isBot: false,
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
  charStyle: CharacterStyle
): Promise<RoomDoc> {
  const roomCode = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const roomRef = doc(db, ROOMS_COL, roomCode);
  const snap = await getDoc(roomRef);
  if (!snap.exists()) {
    throw new Error(`Không tìm thấy phòng mã "${roomCode}".`);
  }
  const room = mapRoomDoc(snap.data());
  if (room.status !== 'lobby') {
    // Allow re-join if player was already a member (disconnect/reconnect!)
    const existingMember = await getDoc(doc(db, ROOMS_COL, roomCode, 'members', uid));
    if (!existingMember.exists()) {
      throw new Error('Phòng đã bắt đầu trận. Hãy đợi ván sau hoặc tạo phòng mới.');
    }
    return room;
  }

  const membersSnap = await getDocs(query(collection(db, ROOMS_COL, roomCode, 'members'), limit(6)));
  const alreadyIn = membersSnap.docs.some((d) => d.id === uid);
  if (!alreadyIn && membersSnap.size >= 4) {
    throw new Error('Phòng đã đủ tối đa 4 người chơi!');
  }

  const now = Date.now();
  await setDoc(doc(db, ROOMS_COL, roomCode, 'members', uid), {
    memberId: uid,
    displayName: (displayName || 'Người chơi').trim().slice(0, 28),
    avatarUrl: (avatarUrl || '').slice(0, 260),
    charId,
    charStyle,
    isBot: false,
    ready: false,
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
    rematchVote: 'none',
  });

  return room;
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
  charStyle: CharacterStyle
): Promise<void> {
  await updateDoc(doc(db, ROOMS_COL, roomCode, 'members', uid), {
    charId,
    charStyle,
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
      const data = d.data();
      if (Boolean(data.isBot)) continue;
      remaining.push({
        memberId: d.id,
        displayName: String(data.displayName || 'Người chơi'),
        avatarUrl: String(data.avatarUrl || ''),
        charId: String(data.charId || 'mai'),
        charStyle:
          data.charStyle === 'anime2d' || data.charStyle === 'pixar3d'
            ? data.charStyle
            : 'realistic',
        isBot: false,
        ready: Boolean(data.ready),
        progress: typeof data.progress === 'number' ? data.progress : 0,
        score: typeof data.score === 'number' ? data.score : 0,
        combo: typeof data.combo === 'number' ? data.combo : 1,
        spotsCleared: typeof data.spotsCleared === 'number' ? data.spotsCleared : 0,
        mood: (data.mood as MoodId) || 'idle',
        activeTool: (data.activeTool as ToolId) || 'foam',
        slowedUntilMs: typeof data.slowedUntilMs === 'number' ? data.slowedUntilMs : 0,
        lastHeartbeatMs:
          typeof data.lastHeartbeatMs === 'number' ? data.lastHeartbeatMs : Date.now(),
        finishedAtMs: typeof data.finishedAtMs === 'number' ? data.finishedAtMs : 0,
        rank: typeof data.rank === 'number' ? data.rank : 0,
        rematchVote:
          data.rematchVote === 'yes' || data.rematchVote === 'no'
            ? data.rematchVote
            : 'none',
      });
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
  members: RoomMember[],
  durationSec = 75
): Promise<void> {
  const now = Date.now();
  const challenge = randomChallenge();
  await updateDoc(doc(db, ROOMS_COL, roomCode), {
    status: 'playing',
    challenge,
    matchDurationSec: durationSec,
    startedAtMs: now,
    endsAtMs: now + durationSec * 1000,
    hostLeft: false,
    hostLeftAtMs: 0,
    closeAfterMs: 0,
    allLeftAtMs: 0,
    updatedAtMs: now,
    updatedAt: serverTimestamp(),
  });

  // Reset every member's live state when host starts
  for (const m of members) {
    if (m.isBot) {
      await updateDoc(doc(db, ROOMS_COL, roomCode, 'members', m.memberId), {
        progress: 0,
        score: 0,
        combo: 1,
        spotsCleared: 0,
        mood: 'idle',
        slowedUntilMs: 0,
        finishedAtMs: 0,
        rank: 0,
        lastHeartbeatMs: now,
      });
    }
  }
}

export async function resetOwnMemberForMatch(roomCode: string, uid: string): Promise<void> {
  await updateDoc(doc(db, ROOMS_COL, roomCode, 'members', uid), {
    progress: 0,
    score: 0,
    combo: 1,
    spotsCleared: 0,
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
    progress: number;
    score: number;
    combo: number;
    spotsCleared: number;
    mood: MoodId;
    activeTool: ToolId;
    finishedAtMs?: number;
    slowedUntilMs?: number;
  }
): Promise<void> {
  try {
    await updateDoc(doc(db, ROOMS_COL, roomCode, 'members', memberId), {
      progress: Math.min(100, Math.max(0, Math.round(payload.progress))),
      score: Math.max(0, Math.round(payload.score)),
      combo: Math.min(20, Math.max(1, Math.round(payload.combo))),
      spotsCleared: Math.min(8, Math.max(0, Math.round(payload.spotsCleared))),
      mood: payload.mood,
      activeTool: payload.activeTool,
      ...(payload.finishedAtMs ? { finishedAtMs: payload.finishedAtMs } : {}),
      ...(payload.slowedUntilMs !== undefined ? { slowedUntilMs: payload.slowedUntilMs } : {}),
      lastHeartbeatMs: Date.now(),
    });
  } catch {
    // Soft fail to avoid interrupting live stroke animation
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
  members: RoomMember[]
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
    updatedAtMs: now,
    updatedAt: serverTimestamp(),
  });
  for (const m of members) {
    if (m.isBot) {
      await updateDoc(doc(db, ROOMS_COL, roomCode, 'members', m.memberId), {
        progress: 0,
        score: 0,
        combo: 1,
        spotsCleared: 0,
        mood: 'idle',
        slowedUntilMs: 0,
        finishedAtMs: 0,
        rank: 0,
        ready: true,
        rematchVote: 'none',
        lastHeartbeatMs: now,
      });
    }
  }
}

export async function leaveRoom(roomCode: string, uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, ROOMS_COL, roomCode, 'members', uid));
  } catch {
    // Ignore if already removed
  }
}

function mapRoomDoc(data: Record<string, unknown>): RoomDoc {
  const ch = (data.challenge as Record<string, unknown>) || {};
  return {
    roomCode: String(data.roomCode || ''),
    hostId: String(data.hostId || ''),
    status:
      data.status === 'playing' || data.status === 'finished' ? data.status : 'lobby',
    challenge: {
      id: String(ch.id || 'ch_foam'),
      title: String(ch.title || ROOM_CHALLENGES[0].title),
      desc: String(ch.desc || ROOM_CHALLENGES[0].desc),
      targetTool: (ch.targetTool as RoomChallenge['targetTool']) || 'foam',
      targetCount: typeof ch.targetCount === 'number' ? ch.targetCount : 5,
      bonusCoins: typeof ch.bonusCoins === 'number' ? ch.bonusCoins : 40,
    },
    matchDurationSec: typeof data.matchDurationSec === 'number' ? data.matchDurationSec : 75,
    startedAtMs: typeof data.startedAtMs === 'number' ? data.startedAtMs : 0,
    endsAtMs: typeof data.endsAtMs === 'number' ? data.endsAtMs : 0,
    rematchCount: typeof data.rematchCount === 'number' ? data.rematchCount : 0,
    updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : Date.now(),
    hostLeft: Boolean(data.hostLeft),
    hostLeftAtMs: typeof data.hostLeftAtMs === 'number' ? data.hostLeftAtMs : 0,
    closeAfterMs: typeof data.closeAfterMs === 'number' ? data.closeAfterMs : 0,
    allLeftAtMs: typeof data.allLeftAtMs === 'number' ? data.allLeftAtMs : 0,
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
        const list: RoomMember[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            memberId: d.id,
            displayName: String(data.displayName || 'Người chơi'),
            avatarUrl: String(data.avatarUrl || ''),
            charId: String(data.charId || 'mai'),
            charStyle:
              data.charStyle === 'anime2d' || data.charStyle === 'pixar3d'
                ? data.charStyle
                : 'realistic',
            isBot: Boolean(data.isBot),
            ready: Boolean(data.ready),
            progress: typeof data.progress === 'number' ? data.progress : 0,
            score: typeof data.score === 'number' ? data.score : 0,
            combo: typeof data.combo === 'number' ? data.combo : 1,
            spotsCleared: typeof data.spotsCleared === 'number' ? data.spotsCleared : 0,
            mood: (data.mood as MoodId) || 'idle',
            activeTool: (data.activeTool as ToolId) || 'foam',
            slowedUntilMs: typeof data.slowedUntilMs === 'number' ? data.slowedUntilMs : 0,
            lastHeartbeatMs: typeof data.lastHeartbeatMs === 'number' ? data.lastHeartbeatMs : Date.now(),
            finishedAtMs: typeof data.finishedAtMs === 'number' ? data.finishedAtMs : 0,
            rank: typeof data.rank === 'number' ? data.rank : 0,
            rematchVote:
              data.rematchVote === 'yes' || data.rematchVote === 'no'
                ? data.rematchVote
                : 'none',
            cheerText: typeof data.cheerText === 'string' ? data.cheerText : undefined,
            cheerAtMs: typeof data.cheerAtMs === 'number' ? data.cheerAtMs : 0,
          };
        });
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
