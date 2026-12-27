import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  Timestamp,
} from 'firebase/firestore';
import {
  CharacterStyle,
  GameState,
  LightingPresetId,
  SkillCardId,
} from '../types/game';
import { DEFAULT_STATE, getCurrentWeekKey } from './storage';
import { db, handleFirestoreError, OperationType } from './firebase';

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
  questSessions: number;
  questTouches: number;
  questClaimed: [boolean, boolean, boolean];
  createdAt?: Timestamp | ReturnType<typeof serverTimestamp>;
  updatedAt: Timestamp | ReturnType<typeof serverTimestamp>;
}

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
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
    displayName: (state.displayName || 'Người chơi Spa').trim().slice(0, 32) || 'Người chơi Spa',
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
    characterStyle:
      state.characterStyle === 'anime2d' || state.characterStyle === 'pixar3d'
        ? state.characterStyle
        : 'realistic',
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

function docToGameState(data: Record<string, unknown>): GameState {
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
    displayName:
      typeof data.displayName === 'string' && data.displayName.trim()
        ? data.displayName.trim().slice(0, 32)
        : 'Người chơi Spa',
    coins: typeof data.coins === 'number' ? Math.max(0, data.coins) : DEFAULT_STATE.coins,
    exp: typeof data.exp === 'number' ? Math.max(0, data.exp) : DEFAULT_STATE.exp,
    level: typeof data.level === 'number' ? Math.max(1, data.level) : DEFAULT_STATE.level,
    totalTingles:
      typeof data.totalTingles === 'number' ? data.totalTingles : DEFAULT_STATE.totalTingles,
    sessionsCompleted:
      typeof data.sessionsCompleted === 'number'
        ? data.sessionsCompleted
        : DEFAULT_STATE.sessionsCompleted,
    wins: typeof data.wins === 'number' ? data.wins : 0,
    matchesPlayed: typeof data.matchesPlayed === 'number' ? data.matchesPlayed : 0,
    weeklyScore:
      data.weeklyKey === currentWeek && typeof data.weeklyScore === 'number'
        ? data.weeklyScore
        : 0,
    weeklyKey: currentWeek,
    unlockedChars: Array.isArray(data.unlockedChars)
      ? (data.unlockedChars as string[])
      : DEFAULT_STATE.unlockedChars,
    selectedChar:
      typeof data.selectedChar === 'string' ? data.selectedChar : DEFAULT_STATE.selectedChar,
    characterStyle:
      rawStyle === 'anime2d'
        ? 'anime2d'
        : rawStyle === 'pixar3d' || rawStyle === 'voxel'
          ? 'pixar3d'
          : 'realistic',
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

export async function saveCloudProgress(
  uid: string,
  state: GameState,
  existsHint: boolean
): Promise<boolean> {
  const path = `${COLLECTION_NAME}/${uid}`;
  try {
    const ref = doc(db, COLLECTION_NAME, uid);
    if (!existsHint) {
      await setDoc(ref, stateToPayload(uid, state, true));
      return true;
    }

    const { ownerId: _ownerId, ...updateFields } = stateToPayload(uid, state, false);
    await updateDoc(ref, updateFields);
    return true;
  } catch (error) {
    // Fallback to setDoc if remote doc was cleared
    if (existsHint) {
      try {
        await setDoc(doc(db, COLLECTION_NAME, uid), stateToPayload(uid, state, true));
        return true;
      } catch (err2) {
        handleFirestoreError(err2, OperationType.CREATE, path);
      }
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
