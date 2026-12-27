import { GameState } from '../types/game';

const SAVE_KEY = 'asmr_spa_save_v6';

export function getTodayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const DEFAULT_STATE: GameState = {
  coins: 250,
  exp: 0,
  level: 1,
  totalTingles: 0,
  sessionsCompleted: 0,
  unlockedChars: ['mai', 'minhanh'],
  selectedChar: 'mai',
  characterStyle: 'realistic',
  ownedItems: [],
  equipped: {
    head: null,
    decor: ['dec_lights'],
    skin: null,
  },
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
    const merged: GameState = {
      ...base,
      ...parsed,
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
