import {
  CoinTransaction,
  DailyMissionId,
  GameState,
  ShopItem,
  SkillCardId,
} from '../types/game';
import {
  applyDailyMissionProgress,
  DAILY_MISSION_CONFIGS,
  normalizeDailyLearning,
  PIGGY_WAIT_HOURS,
} from './dailyLearning';
import { expNeededFor, getCurrentWeekKey, getTodayKey } from './storage';

export interface MutationResult {
  state: GameState;
  patch: Record<string, unknown>;
  tx?: Omit<CoinTransaction, 'id' | 'createdAt'>;
  meta?: {
    alreadyApplied?: boolean;
    leveledUp?: boolean;
    balanceBefore?: number;
    coinsDelta?: number;
    expDelta?: number;
    tinglesDelta?: number;
    stars?: number;
    spotsCleared?: number;
    streakMessage?: string | null;
  };
}

export function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function evaluateAchievements(next: GameState): string[] {
  const set = new Set(next.achievements || []);
  if (next.sessionsCompleted >= 1) set.add('first_spa');
  if (next.sessionsCompleted >= 5) set.add('spa_5');
  if (next.coins >= 500) set.add('rich_500');
  if (next.ownedItems.length >= 3) set.add('collector_3');
  if (next.wins >= 1) set.add('first_win');
  if (next.characterStyle === 'anime2d') set.add('anime_fan');
  return Array.from(set).slice(0, 30);
}

function advanceExpAndLevel(
  curExp: number,
  curLevel: number,
  gainExp: number
): { exp: number; level: number; leveledUp: boolean } {
  let nextExp = Math.max(0, Math.round(curExp)) + Math.max(0, Math.round(gainExp));
  let nextLevel = Math.max(1, Math.round(curLevel));
  let leveledUp = false;
  while (nextExp >= expNeededFor(nextLevel) && nextLevel < 999) {
    nextExp -= expNeededFor(nextLevel);
    nextLevel += 1;
    leveledUp = true;
  }
  return { exp: clampInt(nextExp, 0, 100000), level: clampInt(nextLevel, 1, 999), leveledUp };
}

/**
 * Compute daily reward atomically against server state.
 */
export function computeDailyRewardMutation(
  server: GameState,
  dailyRewards: number[],
  todayKey = getTodayKey()
): MutationResult {
  let day = clampInt(server.dailyDay, 1, 5);
  let claimed = Boolean(server.dailyClaimed);

  if (server.lastDailyDate && server.lastDailyDate !== todayKey && claimed) {
    day = (day % 5) + 1;
    claimed = false;
  }

  if (claimed && server.lastDailyDate === todayKey) {
    return {
      state: server,
      patch: {},
      meta: { alreadyApplied: true, coinsDelta: 0 },
    };
  }

  const reward = Math.max(0, Math.round(dailyRewards[(day - 1) % dailyRewards.length] || 0));
  const nextCoins = clampInt(server.coins + reward, 0, 10000000);
  const nextState: GameState = {
    ...server,
    coins: nextCoins,
    dailyDay: day,
    dailyClaimed: true,
    lastDailyDate: todayKey,
  };
  nextState.achievements = evaluateAchievements(nextState);

  return {
    state: nextState,
    patch: {
      coins: nextCoins,
      dailyDay: day,
      dailyClaimed: true,
      lastDailyDate: todayKey,
      achievements: nextState.achievements,
    },
    tx: {
      type: 'earn',
      amount: reward,
      balanceAfter: nextCoins,
      reason: `Điểm danh ngày ${day} (+Coin tiết kiệm)`,
    },
    meta: { coinsDelta: reward },
  };
}

/**
 * Compute quest claim atomically against server state.
 */
export function computeQuestClaimMutation(
  server: GameState,
  idx: number,
  target: number,
  currentProgress: number,
  reward: number
): MutationResult {
  if (idx < 0 || idx > 2) {
    throw new Error('Nhiệm vụ không hợp lệ.');
  }
  if (server.quests.claimed[idx]) {
    return {
      state: server,
      patch: {},
      meta: { alreadyApplied: true, coinsDelta: 0 },
    };
  }
  if (currentProgress < target) {
    throw new Error('Bạn chưa hoàn thành mục tiêu nhiệm vụ này.');
  }

  const cleanReward = Math.max(0, Math.round(reward));
  const nextCoins = clampInt(server.coins + cleanReward, 0, 10000000);
  const nextClaimed: [boolean, boolean, boolean] = [
    Boolean(server.quests.claimed[0]),
    Boolean(server.quests.claimed[1]),
    Boolean(server.quests.claimed[2]),
  ];
  nextClaimed[idx] = true;

  const nextState: GameState = {
    ...server,
    coins: nextCoins,
    quests: {
      ...server.quests,
      claimed: nextClaimed,
    },
  };
  nextState.achievements = evaluateAchievements(nextState);

  return {
    state: nextState,
    patch: {
      coins: nextCoins,
      questClaimed: nextClaimed,
      achievements: nextState.achievements,
    },
    tx: {
      type: 'earn',
      amount: cleanReward,
      balanceAfter: nextCoins,
      reason: `Hoàn thành nhiệm vụ #${idx + 1} (+Coin)`,
    },
    meta: { coinsDelta: cleanReward },
  };
}

/**
 * Unlock a character using internal in-game Coin (atomic, no debt allowed).
 * Already unlocked characters stay owned without charging again.
 */
export function computeUnlockCharMutation(
  server: GameState,
  charId: string,
  charName: string,
  price: number
): MutationResult {
  if (server.unlockedChars.includes(charId)) {
    return {
      state: { ...server, selectedChar: charId },
      patch: { selectedChar: charId },
      meta: { alreadyApplied: true, coinsDelta: 0 },
    };
  }

  const cleanPrice = Math.max(0, Math.round(price));
  if (server.coins < cleanPrice) {
    throw new Error(
      `Bạn chưa đủ Coin! Cần ${cleanPrice} Coin (đang có ${server.coins} Coin). Hãy tiết kiệm thêm nhé!`
    );
  }

  const nextCoins = clampInt(server.coins - cleanPrice, 0, 10000000);
  const nextUnlocked = Array.from(new Set([...server.unlockedChars, charId])).slice(0, 30);
  const nextState: GameState = {
    ...server,
    coins: nextCoins,
    unlockedChars: nextUnlocked,
    selectedChar: charId,
  };
  nextState.achievements = evaluateAchievements(nextState);

  return {
    state: nextState,
    patch: {
      coins: nextCoins,
      unlockedChars: nextUnlocked,
      selectedChar: charId,
      achievements: nextState.achievements,
    },
    ...(cleanPrice > 0
      ? {
          tx: {
            type: 'spend' as const,
            amount: -cleanPrice,
            balanceAfter: nextCoins,
            reason: `Mở nhân vật ${charName}`,
          },
        }
      : {}),
    meta: { coinsDelta: -cleanPrice },
  };
}

/**
 * Purchase a shop item using internal in-game Coin (atomic, no debt, auto-equip).
 * Items already owned (including items unlocked earlier) stay owned with zero charge.
 */
export function computeBuyShopItemMutation(
  server: GameState,
  item: ShopItem
): MutationResult {
  if (server.ownedItems.includes(item.id)) {
    return {
      state: server,
      patch: {},
      meta: { alreadyApplied: true, coinsDelta: 0 },
    };
  }

  if (server.level < Math.max(1, item.reqLevel || 1)) {
    throw new Error(
      `Món đồ này mở ở Cấp ${item.reqLevel} (bạn đang ở Cấp ${server.level}). Hãy chơi thêm để lên cấp nhé!`
    );
  }

  const cleanPrice = Math.max(0, Math.round(item.price));
  if (server.coins < cleanPrice) {
    throw new Error(
      `Bạn chưa đủ Coin! Cần ${cleanPrice} Coin (đang có ${server.coins} Coin). Hãy tiết kiệm thêm nhé!`
    );
  }

  const nextCoins = clampInt(server.coins - cleanPrice, 0, 10000000);
  const nextOwned = Array.from(new Set([...server.ownedItems, item.id])).slice(0, 40);
  const nextHead = item.cat === 'head' ? item.id : server.equipped.head;
  const nextSkin = item.cat === 'skin' ? item.id : server.equipped.skin;
  const nextCostume = item.cat === 'costume' ? item.id : server.equipped.costume;
  const nextSkill: SkillCardId | null =
    item.cat === 'skill' ? (item.skillId ?? null) : server.equipped.skill;
  const nextDecor =
    item.cat === 'decor'
      ? Array.from(new Set([...server.equipped.decor, item.id])).slice(0, 20)
      : server.equipped.decor;

  // P0-3: Buying items in the shop NEVER counts toward the daily savings mission!
  const nextState: GameState = {
    ...server,
    coins: nextCoins,
    ownedItems: nextOwned,
    equipped: {
      head: nextHead,
      skin: nextSkin,
      costume: nextCostume,
      skill: nextSkill,
      decor: nextDecor,
    },
  };
  nextState.achievements = evaluateAchievements(nextState);

  return {
    state: nextState,
    patch: {
      coins: nextCoins,
      ownedItems: nextOwned,
      equippedHead: nextHead || '',
      equippedSkin: nextSkin || '',
      equippedCostume: nextCostume || '',
      equippedSkill: nextSkill || '',
      equippedDecor: nextDecor,
      achievements: nextState.achievements,
    },
    tx: {
      type: 'spend',
      amount: -cleanPrice,
      balanceAfter: nextCoins,
      reason: `Mua Cửa hàng: ${item.name}`,
    },
    meta: { coinsDelta: -cleanPrice },
  };
}

/**
 * Alias kept for backward compatibility.
 */
export function computeUnlockCollectionItemMutation(
  server: GameState,
  item: ShopItem
): MutationResult {
  return computeBuyShopItemMutation(server, item);
}

/**
 * Toggle equip only if server confirms ownership.
 */
export function computeToggleEquipMutation(
  server: GameState,
  item: ShopItem
): MutationResult {
  if (!server.ownedItems.includes(item.id)) {
    throw new Error('Vật phẩm này chưa có trong kho đồ của bạn.');
  }

  let nextEquipped = { ...server.equipped };
  const patch: Record<string, unknown> = {};

  if (item.cat === 'head') {
    const val = server.equipped.head === item.id ? null : item.id;
    nextEquipped.head = val;
    patch.equippedHead = val || '';
  } else if (item.cat === 'skin') {
    const val = server.equipped.skin === item.id ? null : item.id;
    nextEquipped.skin = val;
    patch.equippedSkin = val || '';
  } else if (item.cat === 'costume') {
    const val = server.equipped.costume === item.id ? null : item.id;
    nextEquipped.costume = val;
    patch.equippedCostume = val || '';
  } else if (item.cat === 'skill') {
    const sid = item.skillId ?? null;
    const val = server.equipped.skill === sid ? null : sid;
    nextEquipped.skill = val;
    patch.equippedSkill = val || '';
  } else {
    const exists = server.equipped.decor.includes(item.id);
    const nextDecor = exists
      ? server.equipped.decor.filter((x) => x !== item.id)
      : Array.from(new Set([...server.equipped.decor, item.id])).slice(0, 20);
    nextEquipped.decor = nextDecor;
    patch.equippedDecor = nextDecor;
  }

  return {
    state: { ...server, equipped: nextEquipped },
    patch,
  };
}

/**
 * Compute solo spa session reward atomically against server state.
 */
export function computeSoloCompleteMutation(
  server: GameState,
  params: {
    charName: string;
    charCoinMul: number;
    charExpMul: number;
    score: number;
    finalCombo: number;
    spotsCleared: number;
    usedFavTool: boolean;
    touchesDelta: number;
    weekKey?: string;
  }
): MutationResult {
  // P0-3: Purely cosmetic costumes — zero score or Coin multipliers!
  const boostedScore = Math.max(0, Math.round(params.score));
  // P0-4: Stars reward process, patience/rhythm, and learning (fav tool / care steps)
  const starBonus =
    (params.spotsCleared >= 4 ? 1 : 0) +
    (params.usedFavTool || params.finalCombo >= 3 ? 1 : 0);
  const stars = Math.min(3, 1 + starBonus);
  const rwCoins = Math.round(
    (95 + server.level * 15 + params.spotsCleared * 12) * params.charCoinMul
  );
  const rwExp = Math.round((65 + Math.min(10, params.finalCombo) * 5 + stars * 12) * params.charExpMul);

  const { exp: nextExp, level: nextLevel, leveledUp } = advanceExpAndLevel(
    server.exp,
    server.level,
    rwExp
  );
  const currentWeek = params.weekKey || getCurrentWeekKey();
  const nextCoins = clampInt(server.coins + rwCoins, 0, 10000000);
  const nextTotalTingles = clampInt(server.totalTingles + boostedScore, 0, 100000000);
  const nextWeeklyScore = clampInt(
    (server.weeklyKey === currentWeek ? server.weeklyScore : 0) + boostedScore,
    0,
    100000000
  );
  const nextSessions = clampInt(server.sessionsCompleted + 1, 0, 100000);
  const nextQuestSessions = clampInt(server.quests.sessions + 1, 0, 100000);
  const nextQuestTouches = clampInt(
    server.quests.touches + Math.max(0, Math.round(params.touchesDelta)),
    0,
    10000000
  );
  const nextBestStars = Math.max(server.bestStars, stars);

  const { next: nextDailyLearning, streakMessage } = applyDailyMissionProgress(
    server.dailyLearning,
    'play',
    getTodayKey()
  );

  const nextState: GameState = {
    ...server,
    coins: nextCoins,
    exp: nextExp,
    level: nextLevel,
    totalTingles: nextTotalTingles,
    weeklyScore: nextWeeklyScore,
    weeklyKey: currentWeek,
    sessionsCompleted: nextSessions,
    bestStars: nextBestStars,
    dailyLearning: nextDailyLearning,
    quests: {
      ...server.quests,
      sessions: nextQuestSessions,
      touches: nextQuestTouches,
    },
  };
  nextState.achievements = evaluateAchievements(nextState);

  return {
    state: nextState,
    patch: {
      coins: nextCoins,
      exp: nextExp,
      level: nextLevel,
      totalTingles: nextTotalTingles,
      weeklyScore: nextWeeklyScore,
      weeklyKey: currentWeek,
      sessionsCompleted: nextSessions,
      bestStars: nextBestStars,
      dailyLearning: nextDailyLearning,
      questSessions: nextQuestSessions,
      questTouches: nextQuestTouches,
      achievements: nextState.achievements,
    },
    tx: {
      type: 'earn',
      amount: rwCoins,
      balanceAfter: nextCoins,
      reason: `Hoàn thành buổi Spa (${params.charName}, ${stars}★)`,
    },
    meta: {
      coinsDelta: rwCoins,
      expDelta: rwExp,
      tinglesDelta: boostedScore,
      stars,
      spotsCleared: params.spotsCleared,
      leveledUp,
      streakMessage,
    },
  };
}

/**
 * Compute multiplayer match reward atomically against server state.
 * Note: caller MUST check deterministic tx doc ID keyed by roomCode + rematchCount + startedAtMs + uid!
 */
export function computeMultiplayerRewardMutation(
  server: GameState,
  params: {
    matchKey: string;
    rank: number;
    score: number;
    challengeDone: boolean;
    rankCoins: number;
    challengeCoins: number;
    totalCoins: number;
    expGained: number;
    weekKey?: string;
  }
): MutationResult {
  // STRICT SINGLE SOURCE OF TRUTH: refuse to recompute rewards from any fallback table!
  if (
    typeof params.rankCoins !== 'number' ||
    !Number.isFinite(params.rankCoins) ||
    typeof params.challengeCoins !== 'number' ||
    !Number.isFinite(params.challengeCoins) ||
    typeof params.totalCoins !== 'number' ||
    !Number.isFinite(params.totalCoins) ||
    typeof params.expGained !== 'number' ||
    !Number.isFinite(params.expGained)
  ) {
    throw new Error('Thiếu dữ liệu thưởng đã chốt từ máy chủ.');
  }

  const safeRank = clampInt(params.rank, 1, 4);
  const safeDone = Boolean(params.challengeDone);
  const safeRankCoins = clampInt(params.rankCoins, 0, 100000);
  const safeChallengeCoins = safeDone ? clampInt(params.challengeCoins, 0, 100000) : 0;
  const safeTotal = safeRankCoins + safeChallengeCoins;
  if (Math.round(params.totalCoins) !== safeTotal) {
    throw new Error('Tổng Coin trận đấu không khớp dữ liệu đã chốt.');
  }
  const safeExp = clampInt(params.expGained, 0, 100000);
  const rw = {
    rank: safeRank,
    rankCoins: safeRankCoins,
    challengeCoins: safeChallengeCoins,
    challengeDone: safeDone,
    totalCoins: safeTotal,
    expGained: safeExp,
  };
  const cleanScore = clampInt(params.score, 0, 1000000);
  const balanceBefore = clampInt(server.coins, 0, 10000000);

  const { exp: nextExp, level: nextLevel, leveledUp } = advanceExpAndLevel(
    server.exp,
    server.level,
    rw.expGained
  );
  const currentWeek = params.weekKey || getCurrentWeekKey();
  const nextCoins = clampInt(balanceBefore + rw.totalCoins, 0, 10000000);
  const nextTotalTingles = clampInt(server.totalTingles + cleanScore, 0, 100000000);
  const nextWeeklyScore = clampInt(
    (server.weeklyKey === currentWeek ? server.weeklyScore : 0) + cleanScore,
    0,
    100000000
  );
  const nextMatchesPlayed = clampInt(server.matchesPlayed + 1, 0, 100000);
  const nextWins = clampInt(server.wins + (rw.rank === 1 ? 1 : 0), 0, 100000);

  const { next: nextDailyLearning, streakMessage } = applyDailyMissionProgress(
    server.dailyLearning,
    'play',
    getTodayKey()
  );

  const nextState: GameState = {
    ...server,
    coins: nextCoins,
    exp: nextExp,
    level: nextLevel,
    totalTingles: nextTotalTingles,
    weeklyScore: nextWeeklyScore,
    weeklyKey: currentWeek,
    matchesPlayed: nextMatchesPlayed,
    wins: nextWins,
    dailyLearning: nextDailyLearning,
  };
  nextState.achievements = evaluateAchievements(nextState);

  const reasonParts = [`Chơi cùng bạn — Hạng #${rw.rank} (+${rw.rankCoins})`];
  if (rw.challengeCoins > 0) {
    reasonParts.push(`+ Thử thách (+${rw.challengeCoins})`);
  }

  return {
    state: nextState,
    patch: {
      coins: nextCoins,
      exp: nextExp,
      level: nextLevel,
      totalTingles: nextTotalTingles,
      weeklyScore: nextWeeklyScore,
      weeklyKey: currentWeek,
      matchesPlayed: nextMatchesPlayed,
      wins: nextWins,
      dailyLearning: nextDailyLearning,
      achievements: nextState.achievements,
    },
    tx: {
      type: 'multiplayer',
      amount: rw.totalCoins,
      balanceBefore,
      balanceAfter: nextCoins,
      reason: reasonParts.join(' ').slice(0, 100),
      rank: rw.rank,
      rankCoins: rw.rankCoins,
      challengeCoins: rw.challengeCoins,
      challengeDone: rw.challengeDone,
      expGained: rw.expGained,
      score: cleanScore,
      matchKey: params.matchKey.slice(0, 48),
    },
    meta: {
      balanceBefore,
      coinsDelta: rw.totalCoins,
      expDelta: rw.expGained,
      tinglesDelta: cleanScore,
      leveledUp,
      streakMessage,
    },
  };
}

/**
 * Marks a daily learning mission completed and updates gentle streak / 7-day calendar.
 */
export function computeCompleteDailyMissionMutation(
  server: GameState,
  missionId: DailyMissionId,
  todayKey = getTodayKey()
): MutationResult {
  const cur = normalizeDailyLearning(server.dailyLearning, todayKey);
  const alreadyDone =
    (missionId === 'play' && cur.playDone) ||
    (missionId === 'learn' && cur.learnDone) ||
    (missionId === 'save' && cur.saveDone);
  if (alreadyDone) {
    return {
      state: { ...server, dailyLearning: cur },
      patch: {},
      meta: { alreadyApplied: true },
    };
  }
  const { next, streakMessage } = applyDailyMissionProgress(cur, missionId, todayKey);
  return {
    state: { ...server, dailyLearning: next },
    patch: { dailyLearning: next },
    meta: { streakMessage },
  };
}

/**
 * Claims reward for one of the 3 daily learning missions (once per calendar day).
 * Caller MUST pass deterministic txDocId `dm_${missionId}_${todayKey}` for idempotency!
 */
export function computeClaimDailyMissionMutation(
  server: GameState,
  missionId: DailyMissionId,
  todayKey = getTodayKey()
): MutationResult {
  const cfg = DAILY_MISSION_CONFIGS.find((c) => c.id === missionId);
  if (!cfg) {
    throw new Error('Nhiệm vụ hằng ngày không hợp lệ.');
  }
  const cur = normalizeDailyLearning(server.dailyLearning, todayKey);
  if (cur.claimed[missionId]) {
    return {
      state: { ...server, dailyLearning: cur },
      patch: {},
      meta: { alreadyApplied: true, coinsDelta: 0 },
    };
  }
  const isDone =
    (missionId === 'play' && cur.playDone) ||
    (missionId === 'learn' && cur.learnDone) ||
    (missionId === 'save' && cur.saveDone);
  if (!isDone) {
    throw new Error('Bạn hãy hoàn thành nhiệm vụ trước khi nhận Coin nhé!');
  }

  const nextCoins = clampInt(server.coins + cfg.reward, 0, 10000000);
  const nextDaily = {
    ...cur,
    claimed: {
      ...cur.claimed,
      [missionId]: true,
    },
  };
  const nextState: GameState = {
    ...server,
    coins: nextCoins,
    dailyLearning: nextDaily,
  };
  nextState.achievements = evaluateAchievements(nextState);

  return {
    state: nextState,
    patch: {
      coins: nextCoins,
      dailyLearning: nextDaily,
      achievements: nextState.achievements,
    },
    tx: {
      type: 'earn',
      amount: cfg.reward,
      balanceAfter: nextCoins,
      reason: `Nhiệm vụ ngày: ${cfg.title}`.slice(0, 100),
    },
    meta: { coinsDelta: cfg.reward },
  };
}

/**
 * Moves internal Coin from wallet into the educational Piggy Bank (0 fee) and completes the daily 'save' mission.
 */
export function computePiggyDepositMutation(
  server: GameState,
  amount: number,
  todayKey = getTodayKey()
): MutationResult {
  const cleanAmount = Math.max(1, Math.round(amount));
  if (server.coins < cleanAmount) {
    throw new Error(`Bạn cần ít nhất ${cleanAmount} Coin trong ví để bỏ vào Ống heo nhé!`);
  }
  const nextCoins = clampInt(server.coins - cleanAmount, 0, 10000000);
  const { next: progressed, streakMessage } = applyDailyMissionProgress(
    server.dailyLearning,
    'save',
    todayKey
  );
  const nextDaily = {
    ...progressed,
    piggyCoins: clampInt(progressed.piggyCoins + cleanAmount, 0, 10000000),
    piggyDepositedToday: clampInt(progressed.piggyDepositedToday + cleanAmount, 0, 10000000),
    // Start a gentle 24h waiting period on first deposit if none active yet
    piggyWaitUntilMs:
      progressed.piggyWaitUntilMs && progressed.piggyWaitUntilMs > Date.now()
        ? progressed.piggyWaitUntilMs
        : Date.now() + PIGGY_WAIT_HOURS * 3600 * 1000,
  };
  const nextState: GameState = {
    ...server,
    coins: nextCoins,
    dailyLearning: nextDaily,
  };

  return {
    state: nextState,
    patch: {
      coins: nextCoins,
      dailyLearning: nextDaily,
    },
    tx: {
      type: 'spend',
      amount: -cleanAmount,
      balanceAfter: nextCoins,
      reason: 'Bỏ vào Ống heo tiết kiệm Coin nội bộ',
    },
    meta: { coinsDelta: -cleanAmount, streakMessage },
  };
}

/**
 * Sets an educational Piggy Bank savings goal, plan note, and gentle waiting period.
 */
export function computePiggySetGoalMutation(
  server: GameState,
  goalCoins: number,
  goalLabel: string,
  planNote: string,
  todayKey = getTodayKey()
): MutationResult {
  const cur = normalizeDailyLearning(server.dailyLearning, todayKey);
  const safeGoal = clampInt(goalCoins, 20, 100000);
  const safeLabel = (goalLabel || 'Mục tiêu tiết kiệm đầu tiên').trim().slice(0, 60) || 'Mục tiêu tiết kiệm đầu tiên';
  const safeNote = (planNote || '').trim().slice(0, 120);
  const nextDaily = {
    ...cur,
    piggyGoalCoins: safeGoal,
    piggyGoalLabel: safeLabel,
    piggyPlanNote: safeNote,
    piggyWaitUntilMs:
      cur.piggyWaitUntilMs && cur.piggyWaitUntilMs > Date.now()
        ? cur.piggyWaitUntilMs
        : Date.now() + PIGGY_WAIT_HOURS * 3600 * 1000,
  };
  return {
    state: { ...server, dailyLearning: nextDaily },
    patch: { dailyLearning: nextDaily },
  };
}

/**
 * Moves internal Coin back from Piggy Bank to wallet with zero fee and zero penalty.
 * Respects waiting period unless the savings goal has been reached!
 */
export function computePiggyWithdrawMutation(
  server: GameState,
  amount: number,
  todayKey = getTodayKey(),
  nowMs = Date.now()
): MutationResult {
  const cur = normalizeDailyLearning(server.dailyLearning, todayKey);
  if (cur.piggyCoins <= 0) {
    throw new Error('Ống heo đang trống — hãy bỏ thêm Coin trước nhé!');
  }
  const goal = cur.piggyGoalCoins || 200;
  const reachedGoal = cur.piggyCoins >= goal;
  const waitUntil = cur.piggyWaitUntilMs || 0;
  if (!reachedGoal && waitUntil > nowMs) {
    const hrsLeft = Math.max(1, Math.ceil((waitUntil - nowMs) / 3600000));
    throw new Error(
      `Ống heo đang trong thời gian chờ rèn tính kiên nhẫn (còn khoảng ${hrsLeft} giờ nữa hoặc đạt mục tiêu ${goal} Coin).`
    );
  }
  const take = Math.max(1, Math.min(cur.piggyCoins, Math.round(amount)));
  const nextCoins = clampInt(server.coins + take, 0, 10000000);
  const nextDaily = {
    ...cur,
    piggyCoins: clampInt(cur.piggyCoins - take, 0, 10000000),
  };
  const nextState: GameState = {
    ...server,
    coins: nextCoins,
    dailyLearning: nextDaily,
  };

  return {
    state: nextState,
    patch: {
      coins: nextCoins,
      dailyLearning: nextDaily,
    },
    tx: {
      type: 'earn',
      amount: take,
      balanceAfter: nextCoins,
      reason: 'Rút Coin từ Ống heo tiết kiệm về ví',
    },
    meta: { coinsDelta: take },
  };
}

export function sanitizeTxDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
}
