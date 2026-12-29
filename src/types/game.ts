export type ScreenId =
  | 'home'
  | 'rules'
  | 'chars'
  | 'shop'
  | 'market'
  | 'leaderboard'
  | 'multiplayer'
  | 'game';

export type MoodId =
  | 'idle'
  | 'happy'
  | 'love'
  | 'sleepy'
  | 'tickle'
  | 'surprised'
  | 'sad';

export type ToolId =
  | 'foam'
  | 'mist'
  | 'tweezer'
  | 'swab'
  | 'mask'
  | 'roller'
  | 'brush'
  | 'gloss';

export type ShopCategory = 'head' | 'decor' | 'skin' | 'costume' | 'skill';

export type SkillCardId = 'speed' | 'precision' | 'combo' | 'slow';

export type HairStyle = 'soft' | 'bob' | 'side' | 'wave' | 'twin';

export type CharacterStyle = 'realistic' | 'anime2d' | 'pixar3d';

export type CharacterViewAngle = 'front' | 'left' | 'right' | 'closeup';

export type LightingPresetId = 'dawn' | 'sunset' | 'lavender';

export type CameraPresetId = 'front' | 'angle';

export type SpaStepId = 'cleanse' | 'extract' | 'mask' | 'glow';

export interface SpaStepConfig {
  id: SpaStepId;
  index: number;
  title: string;
  shortTitle: string;
  hint: string;
  recommendedTools: ToolId[];
  targetColor: string;
}

export type CharacterAsmrProfile =
  | 'brush'
  | 'bubble'
  | 'chime'
  | 'whisper'
  | 'wood'
  | 'mist'
  | 'rain'
  | 'ceramic'
  | 'ice'
  | 'starlight';

export type CharacterUnlockMetric =
  | 'starter'
  | 'sessions'
  | 'level'
  | 'questsClaimed'
  | 'itemsOwned'
  | 'matchesPlayed'
  | 'achievements';

export interface CharacterUnlockRule {
  metric: CharacterUnlockMetric;
  target: number;
  label: string;
}

export interface CharacterData {
  id: string;
  name: string;
  trait: string;
  pref: string;
  hair: string;
  hairHighlight: string;
  hairStyle: HairStyle;
  skin0: string;
  skin1: string;
  skin2: string;
  lipColor: string;
  eyeColor: string;
  towel: string;
  towelBorder: string;
  favTool: ToolId;
  bonusText: string;
  challengeDifficulty: 'Dễ' | 'Vừa' | 'Nâng cao';
  coinMul: number;
  expMul: number;
  reqLevel: number;
  price: number;
  portraitUrl: string;
  portraitTint?: string;
  portraitCssFilter?: string;
  pixarPortraitUrl: string;
  pixarPortraitTint?: string;
  pixarPortraitCssFilter?: string;
  animePortraitUrl: string;
  animePortraitTint?: string;
  animePortraitCssFilter?: string;
  topdownPortraitUrl?: string;
  topdownAnimePortraitUrl?: string;
  topdownPixarPortraitUrl?: string;
  animeRoleLabel: string;
  // Distinct identity, story, interests & healthy mission-based unlock metadata
  faceFeatures: string;
  hairDesc: string;
  eyeDesc: string;
  outfitDesc: string;
  accessoriesDesc: string;
  personality: string;
  interests: string;
  story: string;
  expressionStyle: string;
  supportSkillName: string;
  supportSkillDesc: string;
  challengeTitle: string;
  challengeDesc: string;
  collectibleItemId: string;
  knowledgeCardTitle: string;
  knowledgeCardBody: string;
  asmrEffectName: string;
  asmrProfile: CharacterAsmrProfile;
  ageBand: string;
  safetyChecklist: string[];
  unlockRule: CharacterUnlockRule;
}

export interface ShopItem {
  id: string;
  cat: ShopCategory;
  icon: string;
  name: string;
  desc: string;
  price: number;
  reqLevel: number;
  skillId?: SkillCardId;
}

export interface SkillDef {
  id: SkillCardId;
  name: string;
  icon: string;
  desc: string;
  cooldownSec: number;
  durationSec: number;
  color: string;
}

export interface AchievementDef {
  id: string;
  icon: string;
  title: string;
  desc: string;
}

export interface ToolConfig {
  id: ToolId;
  label: string;
  icon: string;
  words: string[];
  accent: string;
  step: SpaStepId;
}

export interface MoodPreset {
  id: MoodId;
  shortLabel: string;
  emoji: string;
  pillText: string;
}

export interface LightingPreset {
  id: LightingPresetId;
  label: string;
  bgHex: number;
  fogHex: number;
  keyColor: number;
  keyIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  wallColor: number;
  exposure: number;
}

export type DailyMissionId = 'play' | 'learn' | 'save';

export interface DailyLearningState {
  dateKey: string;
  playDone: boolean;
  learnDone: boolean;
  saveDone: boolean;
  claimed: Record<DailyMissionId, boolean>;
  piggyCoins: number;
  piggyDepositedToday: number;
  piggyGoalCoins?: number;
  piggyGoalLabel?: string;
  piggyPlanNote?: string;
  piggyWaitUntilMs?: number;
  completedDates: string[];
  streakCount: number;
  graceUsedDate: string | null;
  graceCharges: number;
  lastActiveDate: string | null;
}

export interface GameState {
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
  equipped: {
    head: string | null;
    decor: string[];
    skin: string | null;
    costume: string | null;
    skill: SkillCardId | null;
  };
  achievements: string[];
  lighting: LightingPresetId;
  bestStars: number;
  dailyDay: number;
  dailyClaimed: boolean;
  lastDailyDate: string | null;
  dailyLearning?: DailyLearningState;
  quests: {
    sessions: number;
    touches: number;
    claimed: boolean[];
  };
  displayName?: string;
}

export interface CoinTransaction {
  id: string;
  type: 'earn' | 'spend' | 'market_buy' | 'market_sell' | 'multiplayer';
  amount: number;
  balanceAfter: number;
  reason: string;
  createdAt: number;
  balanceBefore?: number;
  rank?: number;
  rankCoins?: number;
  challengeCoins?: number;
  challengeDone?: boolean;
  expGained?: number;
  score?: number;
  matchKey?: string;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  avatarUrl: string;
  charId?: string;
  charStyle?: CharacterStyle;
  viewAngle?: CharacterViewAngle;
  level: number;
  totalTingles: number;
  wins: number;
  matchesPlayed: number;
  sessionsCompleted?: number;
  weeklyScore: number;
  weeklyKey: string;
  accountType?: 'official' | 'guest' | 'legacy';
  isAnonymous?: boolean;
  updatedAtMs?: number;
  isSample?: boolean;
}

export interface MarketListing {
  id: string;
  sellerId: string;
  sellerName: string;
  sellerCharId?: string;
  sellerCharStyle?: CharacterStyle;
  sellerViewAngle?: CharacterViewAngle;
  itemId: string;
  price: number;
  status: 'active' | 'sold' | 'cancelled';
  buyerId: string;
  sellerClaimed: boolean;
  createdAt: number;
}

export interface RoomChallenge {
  id: string;
  title: string;
  desc: string;
  targetTool: ToolId | 'extract' | 'combo';
  targetCount: number;
  bonusCoins: number;
}

export interface FinalResultMember {
  memberId: string;
  displayName: string;
  avatarUrl: string;
  charId: string;
  charStyle: CharacterStyle;
  viewAngle?: CharacterViewAngle;
  score: number;
  progress: number;
  combo: number;
  spotsCleared: number;
  challengeCount: number;
  challengeDone: boolean;
  finishedAtMs: number;
  rank: number;
  rankCoins: number;
  challengeCoins: number;
  totalCoins: number;
  expGained: number;
  syncedForMatch: boolean;
  flushed: boolean;
  dnf?: boolean;
}

export interface FinalMatchResults {
  matchKey: string;
  roomCode: string;
  startedAtMs: number;
  rematchCount: number;
  finalizedAtMs: number;
  finalizedBy: string;
  challenge: RoomChallenge;
  rankedMembers: FinalResultMember[];
}

export interface RoomDoc {
  roomCode: string;
  hostId: string;
  status: 'lobby' | 'playing' | 'finished';
  challenge: RoomChallenge;
  matchDurationSec: number;
  startedAtMs: number;
  endsAtMs: number;
  rematchCount: number;
  updatedAtMs: number;
  hostLeft?: boolean;
  hostLeftAtMs?: number;
  closeAfterMs?: number;
  allLeftAtMs?: number;
  participantIds?: string[];
  memberIds?: string[];
  buildVersion?: string;
  finalResults?: FinalMatchResults | null;
}

export interface RoomMember {
  memberId: string;
  displayName: string;
  avatarUrl: string;
  charId: string;
  charStyle: CharacterStyle;
  viewAngle?: CharacterViewAngle;
  isBot: boolean;
  ready: boolean;
  buildVersion?: string;
  matchKey?: string;
  progress: number;
  score: number;
  combo: number;
  spotsCleared: number;
  challengeCount?: number;
  challengeDone?: boolean;
  flushedForMatchKey?: string;
  flushedAtMs?: number;
  flushSeq?: number;
  mood: MoodId;
  activeTool: ToolId;
  slowedUntilMs: number;
  lastHeartbeatMs: number;
  finishedAtMs: number;
  rank: number;
  rematchVote?: 'none' | 'yes' | 'no';
  cheerText?: string;
  cheerAtMs?: number;
}

export interface MultiplayerRewardSummary {
  matchKey?: string;
  rank: number;
  rankCoins: number;
  challengeCoins: number;
  challengeDone?: boolean;
  totalCoins: number;
  expGained: number;
  balanceBefore?: number;
  newCoins: number;
  newLevel: number;
  newExp: number;
  alreadyApplied: boolean;
  pending?: boolean;
  error?: string;
}

export interface RoomEffect {
  id: string;
  fromId: string;
  fromName: string;
  targetId: string;
  skillId: SkillCardId;
  durationMs: number;
  createdAtMs: number;
}

export interface QuestDef {
  idx: number;
  title: string;
  prog: number;
  target: number;
  reward: number;
}

export interface SessionReward {
  coins: number;
  exp: number;
  tingles: number;
  stars: number;
  spotsCleared: number;
  leveledUp: boolean;
}
