export type ScreenId = 'home' | 'rules' | 'chars' | 'shop' | 'game';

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

export type ShopCategory = 'head' | 'decor' | 'skin';

export type HairStyle = 'soft' | 'bob' | 'side' | 'wave' | 'twin';

export type CharacterStyle = 'realistic' | 'anime2d' | 'pixar3d';

export type LightingPresetId = 'dawn' | 'sunset' | 'lavender';

export type CameraPresetId = 'front' | 'angle' | 'closeup' | 'room';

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
}

export interface ShopItem {
  id: string;
  cat: ShopCategory;
  icon: string;
  name: string;
  desc: string;
  price: number;
  reqLevel: number;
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

export interface GameState {
  coins: number;
  exp: number;
  level: number;
  totalTingles: number;
  sessionsCompleted: number;
  unlockedChars: string[];
  selectedChar: string;
  characterStyle: CharacterStyle;
  ownedItems: string[];
  equipped: {
    head: string | null;
    decor: string[];
    skin: string | null;
  };
  lighting: LightingPresetId;
  bestStars: number;
  dailyDay: number;
  dailyClaimed: boolean;
  lastDailyDate: string | null;
  quests: {
    sessions: number;
    touches: number;
    claimed: boolean[];
  };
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
