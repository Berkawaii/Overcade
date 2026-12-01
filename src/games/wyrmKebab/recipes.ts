import type { HoldableItem, IngredientKind, RecipeId } from './types';

export interface RecipeDef {
  id: RecipeId;
  name: string;
  shortName: string;
  points: number;
  maxWaitSec: number;
  accentColor: string;
  dishIconCol: number; // Col 0..4 in dishes_sheet row 0 (and row 1 col 0 for Ayran)
  dishIconRow: number;
  requiresPlate: boolean;
  stepsSummary: string[];
  requiredIngredients: IngredientKind[];
}

export const RECIPES: Record<RecipeId, RecipeDef> = {
  dragon_doner: {
    id: 'dragon_doner',
    name: 'Dragon Doner',
    shortName: 'D. DONER',
    points: 55,
    maxWaitSec: 48,
    accentColor: '#F59E0B',
    dishIconCol: 0,
    dishIconRow: 0,
    requiresPlate: true,
    stepsSummary: ['Lavash', 'Shaved Doner (Hold B at Spit)'],
    requiredIngredients: ['lavash', 'dragon_shaved'],
  },
  spicy_dragon_doner: {
    id: 'spicy_dragon_doner',
    name: 'Spicy Dragon Doner',
    shortName: 'SPICY DONER',
    points: 75,
    maxWaitSec: 54,
    accentColor: '#EF4444',
    dishIconCol: 0,
    dishIconRow: 0,
    requiresPlate: true,
    stepsSummary: ['Lavash', 'Shaved Doner', 'Chopped Pepper'],
    requiredIngredients: ['lavash', 'dragon_shaved', 'pepper_chopped'],
  },
  manticore_kebab: {
    id: 'manticore_kebab',
    name: 'Manticore Kebab',
    shortName: 'M. KEBAB',
    points: 70,
    maxWaitSec: 54,
    accentColor: '#FB923C',
    dishIconCol: 1,
    dishIconRow: 0,
    requiresPlate: true,
    stepsSummary: ['Lavash', 'Chop Manticore -> Grill'],
    requiredIngredients: ['lavash', 'manticore_cooked'],
  },
  chimera_shish: {
    id: 'chimera_shish',
    name: 'Chimera Shish',
    shortName: 'CHIMERA',
    points: 80,
    maxWaitSec: 56,
    accentColor: '#A855F7',
    dishIconCol: 2,
    dishIconRow: 0,
    requiresPlate: true,
    stepsSummary: ['Chop Chimera -> Grill', 'Chopped Pepper'],
    requiredIngredients: ['chimera_cooked', 'pepper_chopped'],
  },
  phoenix_soup: {
    id: 'phoenix_soup',
    name: 'Phoenix Soup',
    shortName: 'P. SOUP',
    points: 85,
    maxWaitSec: 60,
    accentColor: '#FBBF24',
    dishIconCol: 3,
    dishIconRow: 0,
    requiresPlate: true,
    stepsSummary: ['Chop Phoenix + Shroom -> Cauldron -> Bowl'],
    requiredIngredients: ['phoenix_chopped', 'shroom_chopped'],
  },
  mana_ayran: {
    id: 'mana_ayran',
    name: 'Mana Ayran',
    shortName: 'AYRAN',
    points: 40,
    maxWaitSec: 36,
    accentColor: '#38BDF8',
    dishIconCol: 0,
    dishIconRow: 1,
    requiresPlate: false,
    stepsSummary: ['Hold B at Ayran Churn -> Serve Cup'],
    requiredIngredients: ['mana_ayran'],
  },
};

export const CHOP_TRANSFORMS: Partial<Record<IngredientKind, IngredientKind>> = {
  pepper_raw: 'pepper_chopped',
  manticore_raw: 'manticore_minced',
  chimera_raw: 'chimera_skewered',
  phoenix_raw: 'phoenix_chopped',
  shroom_raw: 'shroom_chopped',
};

export const GRILL_TRANSFORMS: Partial<Record<IngredientKind, IngredientKind>> = {
  manticore_minced: 'manticore_cooked',
  chimera_skewered: 'chimera_cooked',
};

export function isCauldronIngredient(kind: IngredientKind): boolean {
  return kind === 'phoenix_chopped' || kind === 'shroom_chopped';
}

export function getIngredientShortLabel(kind: IngredientKind): string {
  switch (kind) {
    case 'lavash':
      return 'LAV';
    case 'dragon_shaved':
      return 'DNR';
    case 'pepper_raw':
      return 'PEP';
    case 'pepper_chopped':
      return 'PEP+';
    case 'manticore_raw':
      return 'MAN';
    case 'manticore_minced':
      return 'MINC';
    case 'manticore_cooked':
      return 'KEB!';
    case 'chimera_raw':
      return 'CHM';
    case 'chimera_skewered':
      return 'SKW';
    case 'chimera_cooked':
      return 'SHS!';
    case 'phoenix_raw':
      return 'PHX';
    case 'phoenix_chopped':
      return 'PHX+';
    case 'shroom_raw':
      return 'SHR';
    case 'shroom_chopped':
      return 'SHR+';
    case 'mana_ayran':
      return 'AYRN';
    case 'burnt':
      return 'CHAR';
  }
}

export function getIngredientBadgeColor(kind: IngredientKind): string {
  switch (kind) {
    case 'lavash':
      return '#FDE68A';
    case 'dragon_shaved':
      return '#F87171';
    case 'pepper_raw':
    case 'pepper_chopped':
      return '#4ADE80';
    case 'manticore_raw':
    case 'manticore_minced':
    case 'manticore_cooked':
      return '#FB923C';
    case 'chimera_raw':
    case 'chimera_skewered':
    case 'chimera_cooked':
      return '#C084FC';
    case 'phoenix_raw':
    case 'phoenix_chopped':
      return '#FACC15';
    case 'shroom_raw':
    case 'shroom_chopped':
      return '#E879F9';
    case 'mana_ayran':
      return '#38BDF8';
    case 'burnt':
      return '#52525B';
  }
}

/**
 * Checks which dish is formed by a clean plate's ingredient set.
 */
export function resolvePlateRecipe(ingredients: IngredientKind[]): RecipeId | null {
  if (ingredients.length === 0) return null;
  const set = new Set(ingredients);
  if (set.size !== ingredients.length) return null;

  if (set.size === 3 && set.has('lavash') && set.has('dragon_shaved') && set.has('pepper_chopped')) {
    return 'spicy_dragon_doner';
  }
  if (set.size === 2 && set.has('lavash') && set.has('dragon_shaved')) {
    return 'dragon_doner';
  }
  if (set.size === 2 && set.has('lavash') && set.has('manticore_cooked')) {
    return 'manticore_kebab';
  }
  if (set.size === 2 && set.has('chimera_cooked') && set.has('pepper_chopped')) {
    return 'chimera_shish';
  }
  if (set.size === 2 && set.has('phoenix_chopped') && set.has('shroom_chopped')) {
    return 'phoenix_soup';
  }
  return null;
}

/**
 * Checks whether a single plated ingredient can legally be added onto an existing clean plate.
 */
export function canAddIngredientToPlate(
  plateIngredients: IngredientKind[],
  candidate: IngredientKind,
  finishedDish: RecipeId | null
): boolean {
  if (finishedDish === 'phoenix_soup') return false;
  if (plateIngredients.includes(candidate)) return false;

  // Check if the resulting combination is a subset of any valid plated recipe
  const next = new Set([...plateIngredients, candidate]);
  const platedRecipes: RecipeId[] = [
    'dragon_doner',
    'spicy_dragon_doner',
    'manticore_kebab',
    'chimera_shish',
  ];

  return platedRecipes.some((rid) => {
    const req = RECIPES[rid].requiredIngredients;
    for (const ing of next) {
      if (!req.includes(ing)) return false;
    }
    return true;
  });
}

export function canPlaceDirectlyOnPlate(kind: IngredientKind): boolean {
  return (
    kind === 'lavash' ||
    kind === 'dragon_shaved' ||
    kind === 'pepper_chopped' ||
    kind === 'manticore_cooked' ||
    kind === 'chimera_cooked'
  );
}

export function isItemRawMeat(item: HoldableItem | null): boolean {
  if (!item || item.kind !== 'ingredient') return false;
  return (
    item.ingredient === 'manticore_raw' ||
    item.ingredient === 'chimera_raw' ||
    item.ingredient === 'phoenix_raw' ||
    item.ingredient === 'dragon_shaved'
  );
}
