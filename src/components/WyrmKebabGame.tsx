import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Lock,
  Pause,
  Play,
  QrCode,
  SpeakerHigh,
  SpeakerSimpleSlash,
  Star,
  Users,
  X,
} from '@phosphor-icons/react';
import { GAME_MODE_WYRM_KEBAB, PLAYER_COLORS } from '../lib/binaryProtocol';
import { GameEngineBridge, useConsoleConnectionStore } from '../lib/gameEngineBridge';
import { WyrmKebabAudio } from '../games/wyrmKebab/WyrmKebabAudio';
import { WyrmKebabEngine } from '../games/wyrmKebab/WyrmKebabEngine';
import {
  OVERWORLD_NODES,
  WyrmKebabOverworld,
} from '../games/wyrmKebab/WyrmKebabOverworld';
import { WyrmKebabRenderer } from '../games/wyrmKebab/WyrmKebabRenderer';
import { sharedWyrmSprites } from '../games/wyrmKebab/WyrmKebabSpriteLoader';
import {
  FINAL_STAGE_STAR_MULTIPLIER,
  getFinalStageRequiredStars,
  getNonFinalCoopStages,
  getNonFinalStarsEarned,
  getStageUnlockStatus,
  getTotalCoopStarsEarned,
  loadSavedStars,
  saveStageStars,
} from '../games/wyrmKebab/progression';
import { RECIPES } from '../games/wyrmKebab/recipes';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  COOP_STAGES,
  STAGES,
} from '../games/wyrmKebab/stages';
import { CHEF_ROSTER, type ChefId, type GameSnapshot } from '../games/wyrmKebab/types';

interface WyrmKebabGameProps {
  onExitGame: () => void;
  onOpenPairing: () => void;
}

export const WyrmKebabGame: React.FC<WyrmKebabGameProps> = ({
  onExitGame,
  onOpenPairing,
}) => {
  const [screen, setScreen] = useState<'overworld' | 'game'>('overworld');
  const [lastStageId, setLastStageId] = useState<string>(COOP_STAGES[0].id);
  const [nearbyStageId, setNearbyStageId] = useState<string | null>(COOP_STAGES[0].id);
  const [isCrewOpen, setIsCrewOpen] = useState<boolean>(false);
  const [selectedChefs, setSelectedChefs] = useState<[ChefId, ChefId, ChefId, ChefId]>([
    'demir',
    'elara',
    'grom',
    'pip',
  ]);
  const [savedStars, setSavedStars] = useState<Record<string, number>>(() => loadSavedStars());
  const [muted, setMuted] = useState<boolean>(() => WyrmKebabAudio.isMuted());
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overworldCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overworldRef = useRef<WyrmKebabOverworld | null>(null);
  const engineRef = useRef<WyrmKebabEngine | null>(null);
  const rendererRef = useRef<WyrmKebabRenderer>(new WyrmKebabRenderer());
  const { connectedCount, connectedSlots } = useConsoleConnectionStore();

  useEffect(() => {
    sharedWyrmSprites.loadAll().catch(() => {});
    for (let s = 0; s < 4; s++) {
      if (connectedSlots[s]) {
        const chefIdx = Math.max(0, CHEF_ROSTER.findIndex((c) => c.id === selectedChefs[s]));
        GameEngineBridge.sendFeedbackToController(s, 100, 0, 0, GAME_MODE_WYRM_KEBAB, chefIdx, 1);
      }
    }
    return () => {
      WyrmKebabAudio.stopBgm();
    };
  }, [connectedSlots, selectedChefs]);

  const startStage = useCallback(
    (stageId: string) => {
      const unlock = getStageUnlockStatus(stageId, loadSavedStars());
      if (!unlock.unlocked) {
        WyrmKebabAudio.playLockedRattle();
        return;
      }
      const targetStage = STAGES.find((s) => s.id === stageId) || COOP_STAGES[0];
      setLastStageId(targetStage.id);
      const eng = new WyrmKebabEngine(targetStage.id, selectedChefs);
      engineRef.current = eng;
      setSnapshot(eng.getSnapshot());
      setScreen('game');
    },
    [selectedChefs]
  );

  // Persist stars on shift end
  useEffect(() => {
    if (!snapshot || snapshot.phase !== 'ended' || snapshot.mode !== 'coop') return;
    const updated = saveStageStars(snapshot.stageId, snapshot.starsEarned);
    setSavedStars(updated);
  }, [snapshot]);

  // Overworld loop & input
  useEffect(() => {
    if (screen !== 'overworld') return;
    const ov = new WyrmKebabOverworld(lastStageId);
    overworldRef.current = ov;
    setNearbyStageId(ov.nearbyStageId);

    const onKeyDown = (e: KeyboardEvent) => {
      if (isCrewOpen) {
        if (e.code === 'Escape') setIsCrewOpen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.matches?.('input, textarea, select')) return;
      ov.setKeyState(e.code, true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      ov.setKeyState(e.code, false);
    };
    const onBlur = () => ov.clearKeys();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    let rafId = 0;
    let lastTs = performance.now();
    let lastNearbySync: string | null = ov.nearbyStageId;

    const frame = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      if (!isCrewOpen) {
        ov.step(dt, savedStars, startStage);
      }
      if (ov.nearbyStageId !== lastNearbySync) {
        lastNearbySync = ov.nearbyStageId;
        setNearbyStageId(ov.nearbyStageId);
      }

      const canvas = overworldCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ov.render(ctx, savedStars, ts / 1000);
        }
      }
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [screen, lastStageId, savedStars, startStage, isCrewOpen]);

  // Active Kitchen Gameplay Loop
  useEffect(() => {
    if (screen !== 'game') return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.matches?.('input, textarea, select')) return;
      if (e.code === 'Escape') {
        engineRef.current?.togglePause();
        return;
      }
      engineRef.current?.setKeyState(e.code, true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      engineRef.current?.setKeyState(e.code, false);
    };
    const onBlur = () => {
      engineRef.current?.clearKeys();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    let rafId = 0;
    let lastTs = performance.now();
    let lastUiSync = 0;

    const frame = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const eng = engineRef.current;
      const canvas = canvasRef.current;
      if (eng && canvas) {
        eng.step(dt);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          rendererRef.current.render(ctx, eng, ts / 1000);
        }
        if (ts - lastUiSync > 120) {
          lastUiSync = ts;
          setSnapshot(eng.getSnapshot());
        }
      }
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      WyrmKebabAudio.stopBgm();
    };
  }, [screen]);

  const handleToggleMute = () => {
    const next = WyrmKebabAudio.toggleMute();
    setMuted(next);
  };

  const cycleChefForSlot = (slotIdx: number) => {
    setSelectedChefs((prev) => {
      const curIdx = CHEF_ROSTER.findIndex((c) => c.id === prev[slotIdx]);
      const nextChef = CHEF_ROSTER[(curIdx + 1) % CHEF_ROSTER.length];
      const next: [ChefId, ChefId, ChefId, ChefId] = [...prev] as [ChefId, ChefId, ChefId, ChefId];
      next[slotIdx] = nextChef.id;
      return next;
    });
  };

  const handleOverworldCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = overworldCanvasRef.current;
    const ov = overworldRef.current;
    if (!canvas || !ov) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_WIDTH / rect.width;
    const scaleY = CANVAS_HEIGHT / rect.height;
    const cx = (e.clientX - rect.left) * scaleX;
    const cy = (e.clientY - rect.top) * scaleY;

    // Snap click cleanly onto a landmark if clicked near it
    const clickedNode = OVERWORLD_NODES.find(
      (n) => Math.hypot(n.x - cx, n.y - cy) < 55
    );
    if (clickedNode) {
      ov.driveToStage(clickedNode.stageId);
    } else {
      ov.driveToPoint(cx, cy);
    }
  };

  const totalCoopStars = getTotalCoopStarsEarned(savedStars);
  const nonFinalStars = getNonFinalStarsEarned(savedStars);
  const finalRequiredStars = getFinalStageRequiredStars();
  const nonFinalCount = getNonFinalCoopStages().length;

  if (screen === 'overworld') {
    const nearbyStage = nearbyStageId ? STAGES.find((s) => s.id === nearbyStageId) || null : null;
    const nearbyUnlock = nearbyStage
      ? getStageUnlockStatus(nearbyStage.id, savedStars)
      : null;
    const nearbyStars = nearbyStage ? savedStars[nearbyStage.id] || 0 : 0;

    return (
      <div className="relative flex h-[100dvh] w-full flex-col items-center justify-between bg-[#08070B] text-white p-2 sm:p-3 overflow-hidden">
        {/* Top Overworld Bar */}
        <header className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-2 pb-2 font-mono text-xs shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onExitGame}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 font-bold text-zinc-200 hover:border-amber-400"
            >
              <ArrowLeft size={14} weight="bold" />
              <span>OVERCADE HUB</span>
            </button>
            <div>
              <h1 className="font-black tracking-wider text-amber-400">
                WYRM &amp; KEBAB // KINGDOM OVERWORLD
              </h1>
              <p className="hidden md:block text-[10px] text-zinc-400">
                Drive the Horse Wagon (WASD / Arrows / Click Map) to a Kitchen Landmark
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-300">
              <Star size={13} weight="fill" />
              <span>{totalCoopStars}/{COOP_STAGES.length * 3} STARS</span>
            </div>

            <div
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                nonFinalStars >= finalRequiredStars
                  ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                  : 'border-rose-400/40 bg-rose-500/10 text-rose-200'
              }`}
              title={`Final Citadel requires ${nonFinalCount}x${FINAL_STAGE_STAR_MULTIPLIER} = ${finalRequiredStars} stars from Stages 1-${nonFinalCount}`}
            >
              {nonFinalStars >= finalRequiredStars ? (
                <Star size={13} weight="fill" />
              ) : (
                <Lock size={13} weight="bold" />
              )}
              <span>FINAL GATE: {nonFinalStars}/{finalRequiredStars}</span>
            </div>

            <button
              type="button"
              onClick={() => setIsCrewOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 font-bold text-zinc-200 hover:border-amber-400"
            >
              <Users size={14} weight="bold" />
              <span>CHEF CREW</span>
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-zinc-200 hover:border-amber-400"
              title="Toggle Audio"
            >
              {muted ? <SpeakerSimpleSlash size={15} /> : <SpeakerHigh size={15} />}
            </button>

            <button
              type="button"
              onClick={onOpenPairing}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 font-bold text-sky-300"
            >
              <QrCode size={14} weight="bold" />
              <span>{connectedCount}/4</span>
            </button>
          </div>
        </header>

        {/* Quick Landmark Destination Chips + Overworld Canvas */}
        <div className="relative mx-auto flex flex-1 w-full max-w-[1280px] flex-col items-center justify-center min-h-0 gap-2">
          <div className="relative flex flex-1 w-full items-center justify-center min-h-0">
            <canvas
              ref={overworldCanvasRef}
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              onClick={handleOverworldCanvasClick}
              className="mx-auto block max-h-full max-w-full aspect-video cursor-pointer rounded-xl border border-amber-500/35 bg-[#120E16] shadow-2xl object-contain"
            />
          </div>

          {/* Bottom Landmark Entry Dock */}
          <div className="w-full rounded-xl border border-amber-500/30 bg-[#120E18]/95 px-4 py-2.5 font-mono shadow-lg shrink-0">
            {nearbyStage && nearbyUnlock ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-black text-amber-300">
                      {nearbyStage.mode === 'versus_2v2'
                        ? '2V2 DUEL ARENA'
                        : nearbyStage.index === COOP_STAGES.length - 1
                        ? 'FINAL STAGE'
                        : `STAGE ${nearbyStage.index + 1}`}
                    </span>
                    <h2 className="text-sm sm:text-base font-black text-white">
                      {nearbyStage.name}
                    </h2>
                    {nearbyStage.mode === 'coop' && (
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3].map((n) => (
                          <Star
                            key={n}
                            size={14}
                            weight="fill"
                            className={n <= nearbyStars ? 'text-amber-400' : 'text-zinc-700'}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                    <span>{nearbyStage.gimmickLabel}</span>
                    <span>|</span>
                    <span className="text-amber-200/90">
                      {nearbyStage.allowedRecipes.map((r) => RECIPES[r].shortName).join(', ')}
                    </span>
                  </div>
                </div>

                {nearbyUnlock.unlocked ? (
                  <button
                    type="button"
                    onClick={() => startStage(nearbyStage.id)}
                    className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2 text-xs sm:text-sm font-black text-[#09090B] shadow-lg shadow-amber-500/25 hover:brightness-110 active:scale-95"
                  >
                    <Play size={16} weight="fill" />
                    <span>[SPACE / E] ENTER KITCHEN</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-2 rounded-lg border border-rose-500/50 bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-200">
                    <Lock size={15} weight="bold" className="text-rose-400 shrink-0" />
                    <span>{nearbyUnlock.reason}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                <span>
                  WAGON ON THE ROAD: Drive near any landmark with WASD / Arrows or click a map destination.
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {OVERWORLD_NODES.map((node) => {
                    const stUnlock = getStageUnlockStatus(node.stageId, savedStars);
                    return (
                      <button
                        key={node.stageId}
                        type="button"
                        onClick={() => overworldRef.current?.driveToStage(node.stageId)}
                        className={`rounded border px-2 py-0.5 text-[10px] font-bold transition-all ${
                          stUnlock.unlocked
                            ? 'border-amber-400/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/25'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-zinc-500'
                        }`}
                      >
                        {node.shortTag}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Chef Crew & Controls Modal */}
        {isCrewOpen && (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <div className="w-full max-w-2xl rounded-2xl border border-amber-400/40 bg-[#14101A] p-5 font-mono shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="text-base font-black text-amber-300">
                  CHEF CREW LINEUP &amp; CONTROLS
                </h2>
                <button
                  type="button"
                  onClick={() => setIsCrewOpen(false)}
                  className="rounded-lg border border-white/15 bg-white/5 p-1 text-zinc-300 hover:border-amber-400"
                >
                  <X size={16} weight="bold" />
                </button>
              </div>

              <p className="mt-3 text-[11px] text-zinc-400">
                Click any player slot below to switch pixel chef before heading to the kitchen.
              </p>

              <div className="mt-3 grid grid-cols-2 gap-2.5">
                {[0, 1, 2, 3].map((slotIdx) => {
                  const chef =
                    CHEF_ROSTER.find((c) => c.id === selectedChefs[slotIdx]) || CHEF_ROSTER[0];
                  const linked = connectedSlots[slotIdx];
                  return (
                    <button
                      key={slotIdx}
                      type="button"
                      onClick={() => cycleChefForSlot(slotIdx)}
                      className="flex items-center gap-3 rounded-xl border border-white/15 bg-black/40 p-2.5 text-left hover:border-amber-400"
                    >
                      <img
                        src={chef.portraitUrl}
                        alt={chef.name}
                        className="h-12 w-12 rounded-lg border object-cover shrink-0"
                        style={{
                          borderColor: PLAYER_COLORS[slotIdx],
                          imageRendering: 'pixelated',
                        }}
                      />
                      <div className="min-w-0">
                        <div
                          className="text-[10px] font-black"
                          style={{ color: PLAYER_COLORS[slotIdx] }}
                        >
                          PLAYER {slotIdx + 1} {linked ? '// PHONE' : ''}
                        </div>
                        <div className="truncate text-xs font-bold text-white">{chef.name}</div>
                        <div className="truncate text-[10px] text-zinc-400">{chef.role}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 rounded-xl border border-white/10 bg-black/40 p-3 text-[11px] text-zinc-300 space-y-1">
                <div>
                  <span className="font-bold text-amber-300">OVERWORLD WAGON:</span> WASD / Arrows
                  Drive | Shift / Q Gallop Boost | Space / E Enter Stage | Click Map to Autopilot
                </div>
                <div>
                  <span className="font-bold text-white">P1 KITCHEN:</span> WASD Move | Space / E
                  Grab &amp; Serve | F / Shift Chop, Shave, Wash &amp; Extinguish | R Throw Pass | Q
                  Dash | Tab Swap Solo Chef
                </div>
                <div>
                  <span className="font-bold text-sky-300">P2 LOCAL:</span> Arrows Move | J / Enter
                  Grab | K Work | L Throw | Right Shift Dash
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const nextStageIdx = COOP_STAGES.findIndex((s) => s.id === snapshot?.stageId) + 1;
  const nextCoopStage =
    snapshot?.mode === 'coop' && nextStageIdx > 0 && nextStageIdx < COOP_STAGES.length
      ? COOP_STAGES[nextStageIdx]
      : null;
  const nextStageUnlock = nextCoopStage
    ? getStageUnlockStatus(nextCoopStage.id, savedStars)
    : null;

  return (
    <div className="relative flex h-[100dvh] w-full flex-col items-center justify-between bg-[#08070B] text-white p-2 sm:p-3 overflow-hidden">
      {/* Compact Arcade Top Control Bar */}
      <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-2 pb-2 font-mono text-xs shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              WyrmKebabAudio.stopBgm();
              setScreen('overworld');
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-zinc-200 hover:border-amber-400"
          >
            <ArrowLeft size={13} weight="bold" />
            <span>OVERWORLD</span>
          </button>
          <span className="hidden sm:inline font-bold text-amber-400">
            {snapshot?.stageName || 'WYRM & KEBAB'}
          </span>
          {snapshot?.dragonSleeping && (
            <span className="rounded bg-amber-500/20 border border-amber-400/50 px-2 py-0.5 text-[10px] font-bold text-amber-300 animate-pulse">
              WYRM SLEEPING - POKE [B]
            </span>
          )}
          {snapshot?.bridgeWarning && (
            <span className="rounded bg-rose-500/20 border border-rose-400/50 px-2 py-0.5 text-[10px] font-bold text-rose-300 animate-pulse">
              BRIDGE SHIFTING!
            </span>
          )}
          {(snapshot?.activeFires || 0) > 0 && (
            <span className="rounded bg-red-500/25 border border-red-400/60 px-2 py-0.5 text-[10px] font-bold text-red-200 animate-pulse">
              FIRE! USE FROST FLASK
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden md:inline text-[10px] text-zinc-400">
            WASD Move | E/Space Grab | F/Shift Work | R Throw | Q Dash | Tab Swap
          </span>
          <button
            type="button"
            onClick={handleToggleMute}
            className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-zinc-200 hover:border-amber-400"
            title="Toggle Audio"
          >
            {muted ? <SpeakerSimpleSlash size={15} /> : <SpeakerHigh size={15} />}
          </button>
          <button
            type="button"
            onClick={onOpenPairing}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-sky-300"
          >
            <QrCode size={14} weight="bold" />
            <span>{connectedCount}/4</span>
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.togglePause()}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-amber-300"
          >
            <Pause size={14} weight="bold" />
            <span>PAUSE</span>
          </button>
        </div>
      </div>

      {/* Main 16:9 Kitchen Canvas */}
      <div className="relative mx-auto flex flex-1 w-full max-w-[1280px] items-center justify-center min-h-0">
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          className="mx-auto block max-h-full max-w-full aspect-video rounded-xl border border-amber-500/30 bg-[#120E16] shadow-2xl object-contain"
        />

        {/* Pause Modal */}
        {snapshot?.phase === 'paused' && (
          <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/75 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-amber-400/40 bg-[#14101A] p-6 text-center font-mono">
              <h2 className="text-xl font-black text-amber-400">KITCHEN PAUSED</h2>
              <p className="mt-1 text-xs text-zinc-400">{snapshot.stageName}</p>
              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => engineRef.current?.togglePause()}
                  className="rounded-lg bg-amber-500 py-2.5 text-sm font-black text-black"
                >
                  RESUME SHIFT
                </button>
                <button
                  type="button"
                  onClick={() => startStage(snapshot.stageId)}
                  className="rounded-lg border border-white/15 bg-white/5 py-2 text-xs font-bold text-white"
                >
                  RESTART STAGE
                </button>
                <button
                  type="button"
                  onClick={() => {
                    WyrmKebabAudio.stopBgm();
                    setScreen('overworld');
                  }}
                  className="rounded-lg border border-white/15 bg-white/5 py-2 text-xs font-bold text-zinc-300"
                >
                  BACK TO OVERWORLD MAP
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Shift Ended / Duel Victory Modal */}
        {snapshot?.phase === 'ended' && (
          <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/80 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-2xl border border-amber-400/50 bg-[#14101A] p-6 text-center font-mono shadow-2xl">
              {snapshot.mode === 'coop' ? (
                <>
                  <div className="text-xs font-bold text-amber-400">SHIFT COMPLETE</div>
                  <h2 className="mt-1 text-2xl font-black text-white">{snapshot.stageName}</h2>
                  <div className="mt-4 flex items-center justify-center gap-3">
                    {[1, 2, 3].map((n) => (
                      <Star
                        key={n}
                        size={36}
                        weight="fill"
                        className={
                          n <= snapshot.starsEarned
                            ? 'text-amber-400 drop-shadow-[0_0_12px_rgba(251,191,36,0.7)]'
                            : 'text-zinc-700'
                        }
                      />
                    ))}
                  </div>
                  <div className="mt-4 text-3xl font-black text-amber-300">
                    {snapshot.coopScore} PTS
                  </div>
                  <div className="mt-2 text-xs text-zinc-400">
                    SERVED: {snapshot.ordersServed} | MISSED: {snapshot.ordersFailed} | TARGETS:{' '}
                    {snapshot.starThresholds.join(' / ')}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-xs font-bold text-rose-400">2V2 KITCHEN DUEL RESULT</div>
                  <h2 className="mt-1 text-2xl font-black text-white">
                    {snapshot.redScore > snapshot.blueScore
                      ? 'RED GUILD VICTORY!'
                      : snapshot.blueScore > snapshot.redScore
                      ? 'BLUE GUILD VICTORY!'
                      : 'TIE KITCHEN DRAW!'}
                  </h2>
                  <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-black/40 p-3">
                    <div>
                      <div className="text-[10px] font-bold text-rose-400">RED GUILD</div>
                      <div className="text-2xl font-black text-white">{snapshot.redScore}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-sky-400">BLUE GUILD</div>
                      <div className="text-2xl font-black text-white">{snapshot.blueScore}</div>
                    </div>
                  </div>
                </>
              )}

              <div className="mt-6 flex flex-col gap-2">
                {nextCoopStage && nextStageUnlock?.unlocked && (
                  <button
                    type="button"
                    onClick={() => startStage(nextCoopStage.id)}
                    className="rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 py-2.5 text-sm font-black text-black"
                  >
                    NEXT STAGE: {nextCoopStage.name}
                  </button>
                )}
                {nextCoopStage && !nextStageUnlock?.unlocked && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] font-bold text-rose-200">
                    {nextStageUnlock?.reason}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => startStage(snapshot.stageId)}
                  className="rounded-lg border border-amber-400/50 bg-amber-500/20 py-2 text-xs font-bold text-amber-200"
                >
                  PLAY AGAIN
                </button>
                <button
                  type="button"
                  onClick={() => {
                    WyrmKebabAudio.stopBgm();
                    setScreen('overworld');
                  }}
                  className="rounded-lg border border-white/15 bg-white/5 py-2 text-xs font-bold text-zinc-300"
                >
                  BACK TO OVERWORLD MAP
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
