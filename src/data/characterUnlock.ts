import { CharacterData, GameState } from '../types/game';

export interface CharacterUnlockProgress {
  current: number;
  target: number;
  pct: number;
  met: boolean;
  label: string;
}

export function getCharacterUnlockProgress(
  char: CharacterData,
  state: GameState
): CharacterUnlockProgress {
  const { metric, target, label } = char.unlockRule;
  if (metric === 'starter' || target <= 0) {
    return { current: 1, target: 1, pct: 100, met: true, label };
  }

  let current = 0;
  if (metric === 'sessions') {
    current = state.sessionsCompleted;
  } else if (metric === 'level') {
    current = state.level;
  } else if (metric === 'questsClaimed') {
    current = state.quests.claimed.filter(Boolean).length;
  } else if (metric === 'itemsOwned') {
    current = state.ownedItems.length;
  } else if (metric === 'matchesPlayed') {
    current = state.matchesPlayed;
  } else if (metric === 'achievements') {
    current = state.achievements.length;
  }

  const safeCur = Math.max(0, Math.round(current));
  const safeTarget = Math.max(1, Math.round(target));
  return {
    current: Math.min(safeCur, safeTarget),
    target: safeTarget,
    pct: Math.min(100, Math.round((safeCur / safeTarget) * 100)),
    met: safeCur >= safeTarget,
    label,
  };
}

export function getNextLockedCharacter(
  characters: CharacterData[],
  state: GameState
): { char: CharacterData; progress: CharacterUnlockProgress } | null {
  for (const ch of characters) {
    if (!state.unlockedChars.includes(ch.id)) {
      return {
        char: ch,
        progress: getCharacterUnlockProgress(ch, state),
      };
    }
  }
  return null;
}

/**
 * Computes any newly unlocked characters earned through healthy progress/learning missions.
 */
export function findNewlyEarnedCharacters(
  characters: CharacterData[],
  state: GameState
): CharacterData[] {
  const already = new Set(state.unlockedChars);
  return characters.filter(
    (ch) => !already.has(ch.id) && getCharacterUnlockProgress(ch, state).met
  );
}
