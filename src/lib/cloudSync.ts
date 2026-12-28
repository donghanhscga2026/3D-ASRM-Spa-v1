import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  CharacterStyle,
  CharacterViewAngle,
  CoinTransaction,
  DailyLearningState,
  GameState,
  LightingPresetId,
  SkillCardId,
} from '../types/game';
import { DEFAULT_STATE, getCurrentWeekKey, getTodayKey } from './storage';
import { normalizeDailyLearning } from './dailyLearning';
import { filterSafeDisplayName } from '../data/education';
import { normalizeCharacterStyle, normalizeViewAngle } from './characterStyles';
import { db, handleFirestoreError, OperationType } from './firebase';
import { MutationResult, clampInt, sanitizeTxDocId } from './saveMutations';

const COLLECTION_NAME = 'playerSaves';

export interface PlayerSaveDoc {
  ownerId: string;
  displayName: string;
  coins: number;
  exp: number;
  level: number;
  totalTingles: number;
  sessionsCompleted: number;
  wins: number;
  matchesPlayed: number;
  weeklyScore: number;
  weeklyKey: string;
  unlockedChars: string[];
  selectedChar: string;
  characterStyle: CharacterStyle;
  viewAngle?: CharacterViewAngle;
  ownedItems: string[];
  equippedHead: string;
  equippedDecor: string[];
  equippedSkin: string;
  equippedCostume: string;
  equippedSkill: string;
  achievements: string[];
  lighting: LightingPresetId;
  bestStars: number;
  dailyDay: number;
  dailyClaimed: boolean;
  lastDailyDate: string;
  dailyLearning?: DailyLearningState;
  questSessions: number;
  questTouches: number;
  questClaimed: [boolean, boolean, boolean];
  createdAt?: Timestamp | ReturnType<typeof serverTimestamp>;
  updatedAt: Timestamp | ReturnType<typeof serverTimestamp>;
}

function sanitizeStringList(list: string[], maxItems: number): string[] {
  return Array.from(
    new Set(list.filter((s) => typeof s === 'string' && s.length > 0 && s.length <= 40))
  ).slice(0, maxItems);
}

function sanitizeId(id: string | null | undefined, fallback: string): string {
  if (!id || typeof id !== 'string') return fallback;
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  return cleaned || fallback;
}

function stateToPayload(uid: string, state: GameState, includeCreatedAt: boolean) {
  const base: Omit<PlayerSaveDoc, 'createdAt'> = {
    ownerId: uid,
    displayName: filterSafeDisplayName(state.displayName || '', 'Bạn Nhỏ Spa').name,
    coins: clampInt(state.coins, 0, 10000000),
    exp: clampInt(state.exp, 0, 100000),
    level: clampInt(state.level, 1, 999),
    totalTingles: clampInt(state.totalTingles, 0, 100000000),
    sessionsCompleted: clampInt(state.sessionsCompleted, 0, 100000),
    wins: clampInt(state.wins, 0, 100000),
    matchesPlayed: clampInt(state.matchesPlayed, 0, 100000),
    weeklyScore: clampInt(state.weeklyScore, 0, 100000000),
    weeklyKey: (state.weeklyKey || getCurrentWeekKey()).slice(0, 16),
    unlockedChars: sanitizeStringList(state.unlockedChars, 30),
    selectedChar: sanitizeId(state.selectedChar, 'mai'),
    characterStyle: normalizeCharacterStyle(state.characterStyle),
    viewAngle: normalizeViewAngle(state.viewAngle),
    ownedItems: sanitizeStringList(state.ownedItems, 40),
    equippedHead: state.equipped.head ? sanitizeId(state.equipped.head, '') : '',
    equippedDecor: sanitizeStringList(state.equipped.decor, 20),
    equippedSkin: state.equipped.skin ? sanitizeId(state.equipped.skin, '') : '',
    equippedCostume: state.equipped.costume ? sanitizeId(state.equipped.costume, '') : '',
    equippedSkill: state.equipped.skill ? sanitizeId(state.equipped.skill, '') : '',
    achievements: sanitizeStringList(state.achievements, 30),
    lighting:
      state.lighting === 'sunset' || state.lighting === 'lavender' ? state.lighting : 'dawn',
    bestStars: clampInt(state.bestStars, 0, 3),
    dailyDay: clampInt(state.dailyDay, 1, 5),
    dailyClaimed: Boolean(state.dailyClaimed),
    lastDailyDate:
      typeof state.lastDailyDate === 'string' ? state.lastDailyDate.slice(0, 20) : '',
    dailyLearning: normalizeDailyLearning(state.dailyLearning, getTodayKey()),
    questSessions: clampInt(state.quests.sessions, 0, 100000),
    questTouches: clampInt(state.quests.touches, 0, 10000000),
    questClaimed: [
      Boolean(state.quests.claimed[0]),
      Boolean(state.quests.claimed[1]),
      Boolean(state.quests.claimed[2]),
    ],
    updatedAt: serverTimestamp(),
  };

  if (includeCreatedAt) {
    return { ...base, createdAt: serverTimestamp() };
  }
  return base;
}

export function docToGameState(data: Record<string, unknown>): GameState {
  const claimedRaw = Array.isArray(data.questClaimed) ? data.questClaimed : [];
  const rawStyle = data.characterStyle;
  const currentWeek = getCurrentWeekKey();
  const rawSkill = data.equippedSkill;
  const validSkill: SkillCardId | null =
    rawSkill === 'speed' ||
    rawSkill === 'precision' ||
    rawSkill === 'combo' ||
    rawSkill === 'slow'
      ? rawSkill
      : null;

  return {
    displayName: filterSafeDisplayName(
      typeof data.displayName === 'string' ? data.displayName : '',
      'Bạn Nhỏ Spa'
    ).name,
    coins: typeof data.coins === 'number' ? Math.max(0, Math.round(data.coins)) : DEFAULT_STATE.coins,
    exp: typeof data.exp === 'number' ? Math.max(0, Math.round(data.exp)) : DEFAULT_STATE.exp,
    level: typeof data.level === 'number' ? Math.max(1, Math.round(data.level)) : DEFAULT_STATE.level,
    totalTingles:
      typeof data.totalTingles === 'number'
        ? Math.max(0, Math.round(data.totalTingles))
        : DEFAULT_STATE.totalTingles,
    sessionsCompleted:
      typeof data.sessionsCompleted === 'number'
        ? Math.max(0, Math.round(data.sessionsCompleted))
        : DEFAULT_STATE.sessionsCompleted,
    wins: typeof data.wins === 'number' ? Math.max(0, Math.round(data.wins)) : 0,
    matchesPlayed:
      typeof data.matchesPlayed === 'number' ? Math.max(0, Math.round(data.matchesPlayed)) : 0,
    weeklyScore:
      data.weeklyKey === currentWeek && typeof data.weeklyScore === 'number'
        ? Math.max(0, Math.round(data.weeklyScore))
        : 0,
    weeklyKey: currentWeek,
    unlockedChars: Array.isArray(data.unlockedChars)
      ? (data.unlockedChars as string[])
      : DEFAULT_STATE.unlockedChars,
    selectedChar:
      typeof data.selectedChar === 'string' ? data.selectedChar : DEFAULT_STATE.selectedChar,
    characterStyle: normalizeCharacterStyle(rawStyle),
    viewAngle: normalizeViewAngle(data.viewAngle),
    ownedItems: Array.isArray(data.ownedItems)
      ? (data.ownedItems as string[])
      : DEFAULT_STATE.ownedItems,
    equipped: {
      head:
        typeof data.equippedHead === 'string' && data.equippedHead.length > 0
          ? data.equippedHead
          : null,
      decor: Array.isArray(data.equippedDecor)
        ? (data.equippedDecor as string[])
        : DEFAULT_STATE.equipped.decor,
      skin:
        typeof data.equippedSkin === 'string' && data.equippedSkin.length > 0
          ? data.equippedSkin
          : null,
      costume:
        typeof data.equippedCostume === 'string' && data.equippedCostume.length > 0
          ? data.equippedCostume
          : null,
      skill: validSkill,
    },
    achievements: Array.isArray(data.achievements) ? (data.achievements as string[]) : [],
    lighting:
      data.lighting === 'sunset' || data.lighting === 'lavender' ? data.lighting : 'dawn',
    bestStars: typeof data.bestStars === 'number' ? data.bestStars : 0,
    dailyDay: typeof data.dailyDay === 'number' ? data.dailyDay : 1,
    dailyClaimed: Boolean(data.dailyClaimed),
    lastDailyDate:
      typeof data.lastDailyDate === 'string' && data.lastDailyDate.length > 0
        ? data.lastDailyDate
        : null,
    dailyLearning: normalizeDailyLearning(data.dailyLearning, getTodayKey()),
    quests: {
      sessions: typeof data.questSessions === 'number' ? data.questSessions : 0,
      touches: typeof data.questTouches === 'number' ? data.questTouches : 0,
      claimed: [
        Boolean(claimedRaw[0]),
        Boolean(claimedRaw[1]),
        Boolean(claimedRaw[2]),
      ],
    },
  };
}

/**
 * Real-time listener for the player's cloud save document.
 * Keeps multiple tabs/devices immediately synchronized without stale overwrites.
 */
export function subscribeCloudSave(
  uid: string,
  onSave: (state: GameState | null) => void,
  onError?: (err: unknown) => void
): () => void {
  const ref = doc(db, COLLECTION_NAME, uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onSave(null);
        return;
      }
      onSave(docToGameState(snap.data() as Record<string, unknown>));
    },
    (error) => {
      console.warn('Cloud save listener error:', error);
      onError?.(error);
    }
  );
}

/**
 * Real-time listener for the player's coin transaction ledger.
 */
export function subscribeCloudTransactions(
  uid: string,
  onList: (list: CoinTransaction[]) => void
): () => void {
  const q = query(
    collection(db, COLLECTION_NAME, uid, 'transactions'),
    orderBy('createdAtMs', 'desc'),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: CoinTransaction[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          type: data.type || 'earn',
          amount: typeof data.amount === 'number' ? data.amount : 0,
          balanceAfter: typeof data.balanceAfter === 'number' ? data.balanceAfter : 0,
          reason: typeof data.reason === 'string' ? data.reason : '',
          createdAt: typeof data.createdAtMs === 'number' ? data.createdAtMs : Date.now(),
        };
      });
      onList(list);
    },
    (err) => console.warn('Transaction listener error:', err)
  );
}

export async function loadCloudSave(uid: string): Promise<GameState | null> {
  const path = `${COLLECTION_NAME}/${uid}`;
  try {
    const ref = doc(db, COLLECTION_NAME, uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    return docToGameState(snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Atomically ensures a player save document exists without overwriting an existing one.
 */
export async function ensureCloudSaveExists(
  uid: string,
  seedState: GameState
): Promise<GameState> {
  const path = `${COLLECTION_NAME}/${uid}`;
  const ref = doc(db, COLLECTION_NAME, uid);
  try {
    return await runTransaction(db, async (txn) => {
      const snap = await txn.get(ref);
      if (snap.exists()) {
        return docToGameState(snap.data() as Record<string, unknown>);
      }
      txn.set(ref, stateToPayload(uid, seedState, true));
      return seedState;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Executes an atomic Firestore transaction against the latest server document.
 * Prevents lost coins/items across concurrent tabs/devices and enforces optional idempotency via txDocId.
 */
export async function runSaveMutation(
  uid: string,
  fallbackState: GameState,
  mutateFn: (serverState: GameState) => MutationResult,
  txDocId?: string
): Promise<{
  result: MutationResult;
  alreadyApplied: boolean;
  existingTxData?: Record<string, unknown>;
}> {
  const path = `${COLLECTION_NAME}/${uid}`;
  const saveRef = doc(db, COLLECTION_NAME, uid);
  const txRef = txDocId
    ? doc(db, COLLECTION_NAME, uid, 'transactions', sanitizeTxDocId(txDocId))
    : doc(collection(db, COLLECTION_NAME, uid, 'transactions'));

  try {
    return await runTransaction(db, async (txn) => {
      if (txDocId) {
        const existingTx = await txn.get(txRef);
        if (existingTx.exists()) {
          const curSnap = await txn.get(saveRef);
          const curState = curSnap.exists()
            ? docToGameState(curSnap.data() as Record<string, unknown>)
            : fallbackState;
          return {
            result: { state: curState, patch: {}, meta: { alreadyApplied: true } },
            alreadyApplied: true,
            existingTxData: existingTx.data() as Record<string, unknown>,
          };
        }
      }

      const snap = await txn.get(saveRef);
      const exists = snap.exists();
      const serverState = exists
        ? docToGameState(snap.data() as Record<string, unknown>)
        : fallbackState;

      const mutation = mutateFn(serverState);
      if (mutation.meta?.alreadyApplied) {
        return { result: mutation, alreadyApplied: true };
      }

      if (!exists) {
        txn.set(saveRef, stateToPayload(uid, mutation.state, true));
      } else if (Object.keys(mutation.patch).length > 0) {
        txn.update(saveRef, {
          ...mutation.patch,
          updatedAt: serverTimestamp(),
        });
      }

      if (mutation.tx) {
        const txPayload: Record<string, unknown> = {
          ownerId: uid,
          type: mutation.tx.type,
          amount: Math.round(mutation.tx.amount),
          balanceAfter: Math.max(0, Math.round(mutation.tx.balanceAfter)),
          reason: mutation.tx.reason.slice(0, 100),
          createdAtMs: Date.now(),
          createdAt: serverTimestamp(),
        };
        if (typeof mutation.tx.balanceBefore === 'number') {
          txPayload.balanceBefore = Math.max(0, Math.round(mutation.tx.balanceBefore));
        }
        if (typeof mutation.tx.rank === 'number') {
          txPayload.rank = Math.round(mutation.tx.rank);
        }
        if (typeof mutation.tx.rankCoins === 'number') {
          txPayload.rankCoins = Math.max(0, Math.round(mutation.tx.rankCoins));
        }
        if (typeof mutation.tx.challengeCoins === 'number') {
          txPayload.challengeCoins = Math.max(0, Math.round(mutation.tx.challengeCoins));
        }
        if (typeof mutation.tx.challengeDone === 'boolean') {
          txPayload.challengeDone = mutation.tx.challengeDone;
        }
        if (typeof mutation.tx.expGained === 'number') {
          txPayload.expGained = Math.max(0, Math.round(mutation.tx.expGained));
        }
        if (typeof mutation.tx.score === 'number') {
          txPayload.score = Math.max(0, Math.round(mutation.tx.score));
        }
        if (typeof mutation.tx.matchKey === 'string' && mutation.tx.matchKey) {
          txPayload.matchKey = mutation.tx.matchKey.slice(0, 48);
        }
        txn.set(txRef, txPayload);
      }

      return { result: mutation, alreadyApplied: false };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Partial update strictly for non-economy UI preferences.
 * NEVER writes coins, ownedItems, equipped*, unlockedChars, exp, level, or claim flags!
 */
export async function updateCloudPreferences(
  uid: string,
  prefs: {
    displayName?: string;
    selectedChar?: string;
    characterStyle?: CharacterStyle;
    viewAngle?: CharacterViewAngle;
    lighting?: LightingPresetId;
    achievements?: string[];
  }
): Promise<void> {
  const path = `${COLLECTION_NAME}/${uid}`;
  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (prefs.displayName !== undefined) {
    patch.displayName = filterSafeDisplayName(prefs.displayName, 'Bạn Nhỏ Spa').name;
  }
  if (prefs.selectedChar !== undefined) {
    patch.selectedChar = sanitizeId(prefs.selectedChar, 'mai');
  }
  if (prefs.characterStyle !== undefined) {
    patch.characterStyle = normalizeCharacterStyle(prefs.characterStyle);
  }
  if (prefs.viewAngle !== undefined) {
    patch.viewAngle = normalizeViewAngle(prefs.viewAngle);
  }
  if (prefs.lighting !== undefined) {
    patch.lighting =
      prefs.lighting === 'sunset' || prefs.lighting === 'lavender' ? prefs.lighting : 'dawn';
  }
  if (prefs.achievements !== undefined) {
    patch.achievements = sanitizeStringList(prefs.achievements, 30);
  }

  try {
    await updateDoc(doc(db, COLLECTION_NAME, uid), patch);
  } catch (err) {
    console.warn('Could not update preferences:', err);
  }
}

/**
 * Safely increments questTouches on the server without overwriting coins or inventory.
 */
export async function syncQuestTouchesDelta(
  uid: string,
  fallbackState: GameState,
  deltaTouches: number
): Promise<void> {
  const cleanDelta = Math.max(0, Math.round(deltaTouches));
  if (cleanDelta <= 0) return;
  await runSaveMutation(uid, fallbackState, (server) => {
    const nextTouches = clampInt(server.quests.touches + cleanDelta, 0, 10000000);
    return {
      state: {
        ...server,
        quests: {
          ...server.quests,
          touches: nextTouches,
        },
      },
      patch: {
        questTouches: nextTouches,
      },
    };
  });
}
