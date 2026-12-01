export type ChefId = 'demir' | 'elara' | 'grom' | 'pip';

export interface ChefDef {
  id: ChefId;
  name: string;
  role: string;
  accentColor: string;
  portraitUrl: string;
  sheetUrl: string;
}

export const CHEF_ROSTER: ChefDef[] = [
  {
    id: 'demir',
    name: 'USTA DEMIR',
    role: 'Doner Master',
    accentColor: '#F59E0B',
    portraitUrl: '/assets/wyrmkebab/portrait_demir.png',
    sheetUrl: '/assets/wyrmkebab/chef_demir.png',
  },
  {
    id: 'elara',
    name: 'ELARA',
    role: 'Sauce Alchemist',
    accentColor: '#38BDF8',
    portraitUrl: '/assets/wyrmkebab/portrait_elara.png',
    sheetUrl: '/assets/wyrmkebab/chef_elara.png',
  },
  {
    id: 'grom',
    name: 'GROM',
    role: 'Mangal Chief',
    accentColor: '#10B981',
    portraitUrl: '/assets/wyrmkebab/portrait_grom.png',
    sheetUrl: '/assets/wyrmkebab/chef_grom.png',
  },
  {
    id: 'pip',
    name: 'PIP',
    role: 'Swift Apprentice',
    accentColor: '#FB923C',
    portraitUrl: '/assets/wyrmkebab/portrait_pip.png',
    sheetUrl: '/assets/wyrmkebab/chef_pip.png',
  },
];

export type GameMode = 'coop' | 'versus_2v2';
export type TeamId = 'coop' | 'red' | 'blue';
export type WorkActionKind = 'none' | 'chop' | 'shave' | 'wash' | 'churn' | 'poke' | 'spray' | 'bonk';

export type FloorTheme =
  | 'tavern_oak'
  | 'arcane_slate'
  | 'wyrm_basalt'
  | 'volcanic_forge'
  | 'royal_crimson'
  | 'duel_split';

export type RecipeId =
  | 'dragon_doner'
  | 'spicy_dragon_doner'
  | 'manticore_kebab'
  | 'chimera_shish'
  | 'phoenix_soup'
  | 'mana_ayran';

export type IngredientKind =
  | 'lavash'
  | 'dragon_shaved'
  | 'pepper_raw'
  | 'pepper_chopped'
  | 'manticore_raw'
  | 'manticore_minced'
  | 'manticore_cooked'
  | 'chimera_raw'
  | 'chimera_skewered'
  | 'chimera_cooked'
  | 'phoenix_raw'
  | 'phoenix_chopped'
  | 'shroom_raw'
  | 'shroom_chopped'
  | 'mana_ayran'
  | 'burnt';

export type HoldableItem =
  | {
      kind: 'ingredient';
      ingredient: IngredientKind;
    }
  | {
      kind: 'plate';
      clean: boolean;
      ingredients: IngredientKind[];
      finishedDish: RecipeId | null;
      burnt: boolean;
    }
  | {
      kind: 'extinguisher';
    };

export type TileType =
  | 'floor'
  | 'wall'
  | 'lava'
  | 'bridge'
  | 'counter'
  | 'doner_spit'
  | 'grill'
  | 'cauldron'
  | 'chop'
  | 'sink'
  | 'plate_return'
  | 'serve'
  | 'serve_red'
  | 'serve_blue'
  | 'trash'
  | 'ayran_churn'
  | 'portal_a'
  | 'portal_b'
  | 'crate_lavash'
  | 'crate_pepper'
  | 'crate_manticore'
  | 'crate_chimera'
  | 'crate_phoenix'
  | 'crate_shroom'
  | 'dragon_hearth';

export interface TileState {
  col: number;
  row: number;
  type: TileType;
  surfaceItem: HoldableItem | null;
  plateStackCount: number;
  workProgress: number;
  cookProgress: number;
  potIngredients: IngredientKind[];
  potReady: boolean;
  potBurnt: boolean;
  fireLevel: number;
  portalGroup: number;
  hasExtinguisherSpawn?: boolean;
}

export interface DashGhost {
  x: number;
  y: number;
  alpha: number;
  col: number;
  row: number;
  flipX: boolean;
}

export interface ChefEntity {
  id: number;
  slotIndex: number;
  isBot: boolean;
  team: TeamId;
  chefId: ChefId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facingX: number;
  facingY: number;
  facingDir: 'down' | 'right' | 'left' | 'up';
  walkAnim: number;
  workAction: WorkActionKind;
  workAnimTimer: number;
  dashTimer: number;
  dashCooldown: number;
  stunTimer: number;
  heldItem: HoldableItem | null;
  highlightTile: { col: number; row: number } | null;
  dashGhosts: DashGhost[];
  botThinkTimer: number;
}

export interface OrderTicket {
  id: number;
  recipeId: RecipeId;
  team: TeamId;
  timeLeft: number;
  maxTime: number;
  createdAt: number;
}

export interface ThrownItem {
  id: number;
  item: HoldableItem;
  fromTeam: TeamId;
  throwerChefId: number;
  age: number;
  x: number;
  y: number;
  lastSafeX: number;
  lastSafeY: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  portalCooldown: number;
}

export interface PortalBeam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface GoblinEntity {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  state: 'sneak' | 'stealing' | 'flee' | 'bonked';
  stolenItem: HoldableItem | null;
  targetCol: number;
  targetRow: number;
  bonkTimer: number;
  animTimer: number;
}

export interface BabyDragonState {
  present: boolean;
  col: number;
  row: number;
  sleepy: boolean;
  heat: number;
  sleepTimer: number;
  breatheTimer: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  glow?: boolean;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface StageDef {
  id: string;
  index: number;
  name: string;
  subtitle: string;
  gimmickLabel: string;
  mode: GameMode;
  durationSec: number;
  starThresholds: [number, number, number];
  bgTheme: 'tavern' | 'lava';
  floorTheme: FloorTheme;
  allowedRecipes: RecipeId[];
  hasDragonHearth: boolean;
  hasGoblins: boolean;
  hasMovingBridge: boolean;
  hasRushHour: boolean;
  spawns: Array<{ col: number; row: number }>;
  layout: string[];
}

export interface GameSnapshot {
  phase: 'lobby' | 'countdown' | 'playing' | 'paused' | 'ended';
  mode: GameMode;
  stageId: string;
  stageName: string;
  timeRemaining: number;
  countdownRemaining: number;
  coopScore: number;
  redScore: number;
  blueScore: number;
  streak: number;
  ordersServed: number;
  ordersFailed: number;
  starsEarned: number;
  starThresholds: [number, number, number];
  rushHourActive: boolean;
  bridgeExtended: boolean;
  bridgeWarning: boolean;
  dragonSleeping: boolean;
  dragonAngry: boolean;
  activeFires: number;
  muted: boolean;
  selectedChefs: [ChefId, ChefId, ChefId, ChefId];
  activeSoloChefIdx: number;
  connectedSlots: [boolean, boolean, boolean, boolean];
}
