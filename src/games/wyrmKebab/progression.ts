import { COOP_STAGES, STAGES } from './stages';

export const STARS_STORAGE_KEY = 'overcade_wyrmkebab_stars_v1';
export const FINAL_STAGE_STAR_MULTIPLIER = 2.1;

export interface StageUnlockStatus {
  unlocked: boolean;
  reason: string | null;
  shortBadge: string | null;
}

export function loadSavedStars(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STARS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function saveStageStars(stageId: string, earned: number): Record<string, number> {
  const prev = loadSavedStars();
  const best = Math.max(prev[stageId] || 0, Math.max(0, Math.min(3, earned)));
  const next = { ...prev, [stageId]: best };
  try {
    localStorage.setItem(STARS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors in private browsing
  }
  return next;
}

export function getNonFinalCoopStages() {
  return COOP_STAGES.slice(0, Math.max(0, COOP_STAGES.length - 1));
}

export function getFinalStageRequiredStars(): number {
  const nonFinalCount = getNonFinalCoopStages().length;
  return Math.ceil(nonFinalCount * FINAL_STAGE_STAR_MULTIPLIER);
}

export function getNonFinalStarsEarned(savedStars: Record<string, number>): number {
  return getNonFinalCoopStages().reduce((sum, st) => sum + (savedStars[st.id] || 0), 0);
}

export function getTotalCoopStarsEarned(savedStars: Record<string, number>): number {
  return COOP_STAGES.reduce((sum, st) => sum + (savedStars[st.id] || 0), 0);
}

export function getStageUnlockStatus(
  stageId: string,
  savedStars: Record<string, number>
): StageUnlockStatus {
  const stage = STAGES.find((s) => s.id === stageId);
  if (!stage) {
    return { unlocked: false, reason: 'UNKNOWN STAGE', shortBadge: 'LOCKED' };
  }

  if (stage.mode === 'versus_2v2') {
    return { unlocked: true, reason: null, shortBadge: null };
  }

  const coopIdx = COOP_STAGES.findIndex((s) => s.id === stageId);
  if (coopIdx <= 0) {
    return { unlocked: true, reason: null, shortBadge: null };
  }

  const prevStage = COOP_STAGES[coopIdx - 1];
  const prevStars = savedStars[prevStage.id] || 0;
  const isFinal = coopIdx === COOP_STAGES.length - 1;

  if (!isFinal) {
    if (prevStars >= 1) {
      return { unlocked: true, reason: null, shortBadge: null };
    }
    return {
      unlocked: false,
      reason: `EARN AT LEAST 1 STAR ON STAGE ${coopIdx} (${prevStage.name}) TO UNLOCK`,
      shortBadge: 'NEED 1 STAR PREV',
    };
  }

  // Final Stage rule: previous stage >= 1 star AND nonFinalStars >= ceil(nonFinalCount * 2.1)
  const requiredTotal = getFinalStageRequiredStars();
  const nonFinalStars = getNonFinalStarsEarned(savedStars);
  const missingStars = Math.max(0, requiredTotal - nonFinalStars);

  if (prevStars >= 1 && nonFinalStars >= getNonFinalCoopStages().length * FINAL_STAGE_STAR_MULTIPLIER) {
    return { unlocked: true, reason: null, shortBadge: null };
  }

  if (prevStars < 1 && missingStars > 0) {
    return {
      unlocked: false,
      reason: `FINAL GATE LOCKED: NEED ${nonFinalStars}/${requiredTotal} STARS (${getNonFinalCoopStages().length}x2.1) & 1 STAR ON STAGE ${coopIdx}`,
      shortBadge: `${nonFinalStars}/${requiredTotal} STARS`,
    };
  }

  if (prevStars < 1) {
    return {
      unlocked: false,
      reason: `EARN AT LEAST 1 STAR ON STAGE ${coopIdx} (${prevStage.name}) TO OPEN FINAL GATE`,
      shortBadge: 'NEED 1 STAR PREV',
    };
  }

  return {
    unlocked: false,
    reason: `FINAL GATE LOCKED: ${nonFinalStars}/${requiredTotal} STARS EARNED (NEED ${missingStars} MORE FROM STAGES 1-${coopIdx})`,
    shortBadge: `${nonFinalStars}/${requiredTotal} STARS`,
  };
}
