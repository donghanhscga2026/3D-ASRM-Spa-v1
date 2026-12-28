import { CoinTransaction, GameState } from '../types/game';
import { createDefaultDailyLearning, normalizeDailyLearning } from './dailyLearning';
import { normalizeViewAngle } from './characterStyles';

const SAVE_KEY = 'asmr_spa_save_v6';
const TX_KEY = 'asmr_spa_tx_local_v1';

export function scopedSaveKey(uid?: string | null): string {
  const clean = typeof uid === 'string' ? uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) : '';
  return clean ? `${SAVE_KEY}_u_${clean}` : SAVE_KEY;
}

export function scopedTxKey(uid?: string | null): string {
  const clean = typeof uid === 'string' ? uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) : '';
  return clean ? `${TX_KEY}_u_${clean}` : TX_KEY;
}

export function getTodayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getCurrentWeekKey(): string {
  const d = new Date();
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export const DEFAULT_STATE: GameState = {
  coins: 250,
  exp: 0,
  level: 1,
  totalTingles: 0,
  sessionsCompleted: 0,
  wins: 0,
  matchesPlayed: 0,
  weeklyScore: 0,
  weeklyKey: getCurrentWeekKey(),
  unlockedChars: ['mai', 'minhanh'],
  selectedChar: 'mai',
  characterStyle: 'realistic',
  viewAngle: 'front',
  ownedItems: [],
  equipped: {
    head: null,
    decor: ['dec_lights'],
    skin: null,
    costume: null,
    skill: null,
  },
  achievements: [],
  lighting: 'dawn',
  bestStars: 0,
  dailyDay: 1,
  dailyClaimed: false,
  lastDailyDate: null,
  dailyLearning: createDefaultDailyLearning(getTodayKey()),
  quests: {
    sessions: 0,
    touches: 0,
    claimed: [false, false, false],
  },
  displayName: 'Khách Spa',
};

export function expNeededFor(lv: number): number {
  const safeLv = typeof lv === 'number' && Number.isFinite(lv) && lv >= 1 ? Math.floor(lv) : 1;
  return 100 + (safeLv - 1) * 50;
}

function safeFiniteInt(val: unknown, fallback: number, min = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.round(val));
}

export function loadState(uid?: string | null): GameState {
  const base: GameState = JSON.parse(JSON.stringify(DEFAULT_STATE));
  try {
    const key = scopedSaveKey(uid);
    const raw = localStorage.getItem(key);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<GameState>;
    if (!parsed || typeof parsed !== 'object') return base;
    const currentWeek = getCurrentWeekKey();
    const merged: GameState = {
      ...base,
      ...parsed,
      coins: safeFiniteInt(parsed.coins, base.coins, 0),
      exp: safeFiniteInt(parsed.exp, base.exp, 0),
      level: safeFiniteInt(parsed.level, base.level, 1),
      totalTingles: safeFiniteInt(parsed.totalTingles, base.totalTingles, 0),
      sessionsCompleted: safeFiniteInt(parsed.sessionsCompleted, base.sessionsCompleted, 0),
      wins: safeFiniteInt(parsed.wins, 0, 0),
      matchesPlayed: safeFiniteInt(parsed.matchesPlayed, 0, 0),
      weeklyScore:
        parsed.weeklyKey === currentWeek ? safeFiniteInt(parsed.weeklyScore, 0, 0) : 0,
      weeklyKey: currentWeek,
      dailyDay: Math.min(5, safeFiniteInt(parsed.dailyDay, base.dailyDay, 1)),
      dailyClaimed: Boolean(parsed.dailyClaimed),
      achievements: Array.isArray(parsed.achievements)
        ? parsed.achievements.filter((x): x is string => typeof x === 'string')
        : [],
      unlockedChars: Array.isArray(parsed.unlockedChars)
        ? parsed.unlockedChars.filter((x): x is string => typeof x === 'string')
        : base.unlockedChars,
      characterStyle:
        parsed.characterStyle === 'anime2d'
          ? 'anime2d'
          : parsed.characterStyle === 'pixar3d' || (parsed.characterStyle as string) === 'voxel'
            ? 'pixar3d'
            : 'realistic',
      viewAngle: normalizeViewAngle(parsed.viewAngle),
      ownedItems: Array.isArray(parsed.ownedItems) ? parsed.ownedItems : base.ownedItems,
      equipped: {
        head: parsed.equipped?.head ?? null,
        decor: Array.isArray(parsed.equipped?.decor) ? parsed.equipped.decor : [],
        skin: parsed.equipped?.skin ?? null,
        costume: parsed.equipped?.costume ?? null,
        skill: parsed.equipped?.skill ?? null,
      },
      lighting:
        parsed.lighting === 'dawn' ||
        parsed.lighting === 'sunset' ||
        parsed.lighting === 'lavender'
          ? parsed.lighting
          : 'dawn',
      bestStars: typeof parsed.bestStars === 'number' ? parsed.bestStars : 0,
      quests: {
        sessions: parsed.quests?.sessions ?? 0,
        touches: parsed.quests?.touches ?? 0,
        claimed:
          parsed.quests && Array.isArray(parsed.quests.claimed)
            ? [...parsed.quests.claimed, false, false, false].slice(0, 3)
            : [false, false, false],
      },
      displayName: typeof parsed.displayName === 'string' && parsed.displayName.trim()
        ? parsed.displayName.trim().slice(0, 32)
        : 'Khách Spa',
    };

    const today = getTodayKey();
    if (merged.lastDailyDate && merged.lastDailyDate !== today && merged.dailyClaimed) {
      merged.dailyDay = (merged.dailyDay % 5) + 1;
      merged.dailyClaimed = false;
    }
    merged.dailyLearning = normalizeDailyLearning(parsed.dailyLearning, today);

    return merged;
  } catch {
    return base;
  }
}

export function saveState(state: GameState, uid?: string | null): void {
  try {
    localStorage.setItem(scopedSaveKey(uid), JSON.stringify(state));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function loadLocalTransactions(uid?: string | null): CoinTransaction[] {
  try {
    const raw = localStorage.getItem(scopedTxKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t): t is Partial<CoinTransaction> => Boolean(t && typeof t === 'object'))
      .map((t, i) => ({
        id: typeof t.id === 'string' && t.id ? t.id : `local_${i}`,
        type: (t.type === 'spend' ||
        t.type === 'market_buy' ||
        t.type === 'market_sell' ||
        t.type === 'multiplayer'
          ? t.type
          : 'earn') as CoinTransaction['type'],
        amount: safeFiniteInt(t.amount, 0, -10000000),
        balanceAfter: safeFiniteInt(t.balanceAfter, 0, 0),
        reason: typeof t.reason === 'string' ? t.reason : '',
        createdAt:
          typeof t.createdAt === 'number' && Number.isFinite(t.createdAt)
            ? t.createdAt
            : Date.now(),
      }))
      .slice(0, 40);
  } catch {
    return [];
  }
}

export function appendLocalTransaction(
  tx: CoinTransaction,
  uid?: string | null
): CoinTransaction[] {
  const existing = loadLocalTransactions(uid);
  const next = [tx, ...existing].slice(0, 40);
  try {
    localStorage.setItem(scopedTxKey(uid), JSON.stringify(next));
  } catch {
    // Ignore storage error
  }
  return next;
}
