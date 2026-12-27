import { CoinTransaction, GameState } from '../types/game';

const SAVE_KEY = 'asmr_spa_save_v6';
const TX_KEY = 'asmr_spa_tx_local_v1';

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
  quests: {
    sessions: 0,
    touches: 0,
    claimed: [false, false, false],
  },
  displayName: 'Khách Spa',
};

export function expNeededFor(lv: number): number {
  return 100 + (lv - 1) * 50;
}

export function loadState(): GameState {
  const base: GameState = JSON.parse(JSON.stringify(DEFAULT_STATE));
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<GameState>;
    const currentWeek = getCurrentWeekKey();
    const merged: GameState = {
      ...base,
      ...parsed,
      coins: typeof parsed.coins === 'number' && parsed.coins >= 0 ? Math.round(parsed.coins) : base.coins,
      wins: typeof parsed.wins === 'number' ? parsed.wins : 0,
      matchesPlayed: typeof parsed.matchesPlayed === 'number' ? parsed.matchesPlayed : 0,
      weeklyScore:
        parsed.weeklyKey === currentWeek && typeof parsed.weeklyScore === 'number'
          ? parsed.weeklyScore
          : 0,
      weeklyKey: currentWeek,
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
      unlockedChars: Array.isArray(parsed.unlockedChars)
        ? parsed.unlockedChars
        : base.unlockedChars,
      characterStyle:
        parsed.characterStyle === 'anime2d'
          ? 'anime2d'
          : parsed.characterStyle === 'pixar3d' || (parsed.characterStyle as string) === 'voxel'
            ? 'pixar3d'
            : 'realistic',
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

    return merged;
  } catch {
    return base;
  }
}

export function saveState(state: GameState): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function loadLocalTransactions(): CoinTransaction[] {
  try {
    const raw = localStorage.getItem(TX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 40) : [];
  } catch {
    return [];
  }
}

export function appendLocalTransaction(tx: CoinTransaction): CoinTransaction[] {
  const existing = loadLocalTransactions();
  const next = [tx, ...existing].slice(0, 40);
  try {
    localStorage.setItem(TX_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage error
  }
  return next;
}
