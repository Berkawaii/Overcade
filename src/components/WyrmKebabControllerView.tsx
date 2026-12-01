import React from 'react';
import {
  ArrowsOut,
  ArrowsOutCardinal,
  Camera,
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  CookingPot,
  Fire,
  Knife,
  Lightning,
  PaperPlaneTilt,
  PlugsConnected,
  Sliders,
  Sun,
  Swap,
} from '@phosphor-icons/react';
import { CHEF_ROSTER } from '../games/wyrmKebab/types';
import type { GamepadButtons } from '../lib/binaryProtocol';
import type { ControllerLayoutConfig } from './ControllerCustomizerModal';

export interface WyrmKebabControllerViewProps {
  status: 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error';
  statusDetail: string;
  isPreviewMode: boolean;
  roomInput: string;
  setRoomInput: (v: string) => void;
  connectToRoom: (code: string) => void;
  assignedSlot: number;
  playerAccentColor: string;
  hpPercent: number;
  mpPercent: number;
  chefIndex: number;
  ordersServed: number;
  wakeLockActive: boolean;
  isFullscreen: boolean;
  toggleFullscreen: () => void;
  onOpenQrScanner: () => void;
  onOpenCustomizer: () => void;
  layoutConfig: ControllerLayoutConfig;
  floatingStickPos: { x: number; y: number } | null;
  leftKnobRef: React.RefObject<HTMLDivElement | null>;
  stickZoneRef: React.RefObject<HTMLDivElement | null>;
  handleStickStart: (e: React.TouchEvent<HTMLDivElement> | React.PointerEvent<HTMLDivElement>) => void;
  handleStickMove: (e: React.TouchEvent<HTMLDivElement> | React.PointerEvent<HTMLDivElement>) => void;
  handleStickEnd: (e: React.TouchEvent<HTMLDivElement> | React.PointerEvent<HTMLDivElement>) => void;
  setDpadKey: (dir: 'up' | 'down' | 'left' | 'right', pressed: boolean) => void;
  setButtonState: (btn: keyof GamepadButtons, active: boolean, el?: HTMLElement | null) => void;
}

const BASE_STICK_MAX_RADIUS = 56;

export const WyrmKebabControllerView: React.FC<WyrmKebabControllerViewProps> = ({
  status,
  statusDetail,
  isPreviewMode,
  roomInput,
  setRoomInput,
  connectToRoom,
  assignedSlot,
  playerAccentColor,
  hpPercent,
  mpPercent,
  chefIndex,
  ordersServed,
  wakeLockActive,
  isFullscreen,
  toggleFullscreen,
  onOpenQrScanner,
  onOpenCustomizer,
  layoutConfig,
  floatingStickPos,
  leftKnobRef,
  stickZoneRef,
  handleStickStart,
  handleStickMove,
  handleStickEnd,
  setDpadKey,
  setButtonState,
}) => {
  const activeChef = CHEF_ROSTER[chefIndex % CHEF_ROSTER.length] || CHEF_ROSTER[0];
  const streakLevel = Math.min(4, Math.round(mpPercent / 25));

  return (
    <div className="relative flex flex-1 min-h-0 flex-col justify-between bg-[#0B090E] p-2 sm:p-3 overflow-hidden select-none">
      {/* Subtle Ocakbasi Ember Grid Overlay */}
      <div
        className="pointer-events-none absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 0%, rgba(245,158,11,0.22), transparent 65%), repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 4px)',
        }}
      />

      {/* TOP KITCHENPAD HEADER */}
      <div className="relative z-20 flex flex-col gap-1 border-b border-amber-500/20 pb-1.5">
        <div className="grid grid-cols-12 items-center gap-1 sm:gap-2">
          {/* L1 Dash Shoulder Button */}
          <button
            type="button"
            onPointerDown={(e) => setButtonState('L1', true, e.currentTarget)}
            onPointerUp={(e) => setButtonState('L1', false, e.currentTarget)}
            onPointerLeave={(e) => setButtonState('L1', false, e.currentTarget)}
            onPointerCancel={(e) => setButtonState('L1', false, e.currentTarget)}
            className="col-span-3 flex flex-col items-center justify-center rounded-tl-2xl rounded-tr-lg rounded-b-lg border border-amber-500/40 bg-[#141019] px-1 py-1.5 font-mono text-amber-300 shadow-lg data-[pressed=true]:bg-amber-500 data-[pressed=true]:text-[#08080C] active:scale-[0.98] transition-all"
          >
            <div className="flex items-center gap-1 text-xs sm:text-sm font-black tracking-wider">
              <Lightning size={13} weight="fill" />
              <span>[L1] DASH</span>
            </div>
            <span className="text-[8px] sm:text-[9px] text-amber-200/70">Rush &amp; Bonk</span>
          </button>

          {/* Center Chef Portrait + Telemetry */}
          <div className="col-span-6 flex flex-col items-center justify-center px-1">
            <div className="flex w-full items-center justify-between gap-1 font-mono text-[9px] sm:text-[10px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <img
                  src={activeChef.portraitUrl}
                  alt={activeChef.name}
                  className="h-6 w-6 rounded border border-amber-400/60 object-cover shrink-0"
                  style={{ imageRendering: 'pixelated' }}
                />
                <div className="min-w-0 leading-tight">
                  <div className="truncate font-black text-amber-200">
                    P{assignedSlot + 1} // {activeChef.name}
                  </div>
                  <div className="truncate text-[8px] text-zinc-400">
                    {status === 'connected' ? `ROOM ${roomInput}` : isPreviewMode ? 'KITCHENPAD PREVIEW' : statusDetail}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onOpenCustomizer}
                  className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[8px] font-bold text-amber-300"
                >
                  <Sliders size={10} weight="bold" />
                </button>
                <span
                  className={`inline-flex items-center rounded px-1 py-0.5 text-[8px] font-bold ${
                    wakeLockActive ? 'bg-emerald-500/15 text-emerald-400' : 'bg-white/5 text-white/40'
                  }`}
                >
                  <Sun size={10} weight="bold" />
                </span>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="inline-flex items-center gap-0.5 rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[8px] font-bold text-white"
                >
                  <ArrowsOut size={10} />
                  <span>{isFullscreen ? 'EXIT' : 'FULL'}</span>
                </button>
              </div>
            </div>

            {status !== 'connected' && !isPreviewMode ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  connectToRoom(roomInput);
                }}
                className="mt-1 flex w-full items-center gap-1"
              >
                <input
                  type="text"
                  maxLength={8}
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                  placeholder="ROOM CODE"
                  className="w-full rounded border border-white/20 bg-[#08080C] px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-white focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={onOpenQrScanner}
                  className="shrink-0 inline-flex items-center gap-1 rounded border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 font-mono text-[9px] font-bold text-amber-300"
                >
                  <Camera size={11} weight="bold" />
                  <span>SCAN</span>
                </button>
                <button
                  type="submit"
                  className="shrink-0 inline-flex items-center gap-1 rounded bg-amber-500 px-2 py-0.5 font-mono text-[9px] font-black text-black"
                >
                  <PlugsConnected size={11} weight="bold" />
                  <span>LINK</span>
                </button>
              </form>
            ) : (
              <div className="mt-1 grid w-full grid-cols-2 gap-2 font-mono text-[9px]">
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between text-amber-300 font-bold">
                    <span className="inline-flex items-center gap-1">
                      <Fire size={10} weight="fill" className="text-orange-500" />
                      SHIFT TIME
                    </span>
                    <span>{hpPercent}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-150"
                      style={{
                        width: `${hpPercent}%`,
                        backgroundColor: hpPercent > 25 ? '#F59E0B' : '#EF4444',
                      }}
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between text-emerald-300 font-bold">
                    <span className="inline-flex items-center gap-1">
                      <CookingPot size={10} weight="fill" />
                      STREAK {streakLevel > 0 ? `x${streakLevel}` : ''}
                    </span>
                    <span>PLATES: {Math.max(0, ordersServed - 1)}</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-400 transition-all duration-150"
                      style={{ width: `${mpPercent}%` }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* R1 Solo Swap / Whistle Trigger */}
          <button
            type="button"
            onPointerDown={(e) => setButtonState('R1', true, e.currentTarget)}
            onPointerUp={(e) => setButtonState('R1', false, e.currentTarget)}
            onPointerLeave={(e) => setButtonState('R1', false, e.currentTarget)}
            onPointerCancel={(e) => setButtonState('R1', false, e.currentTarget)}
            className="col-span-3 flex flex-col items-center justify-center rounded-tr-2xl rounded-tl-lg rounded-b-lg border border-sky-500/40 bg-[#10131C] px-1 py-1.5 font-mono text-sky-300 shadow-lg data-[pressed=true]:bg-sky-500 data-[pressed=true]:text-[#08080C] active:scale-[0.98] transition-all"
          >
            <div className="flex items-center gap-1 text-xs sm:text-sm font-black tracking-wider">
              <Swap size={13} weight="bold" />
              <span>[R1] SWAP</span>
            </div>
            <span className="text-[8px] sm:text-[9px] text-sky-200/70">Solo Switch</span>
          </button>
        </div>
      </div>

      {/* MAIN ERGONOMIC KITCHENPAD DECK */}
      <div
        className={`relative z-10 flex flex-1 items-center justify-between gap-2 py-1 ${
          layoutConfig.leftHanded ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        {/* LEFT: MOVEMENT DECK */}
        <div className="flex-1 flex flex-col items-center justify-center max-w-[46%] h-full">
          {layoutConfig.stickMode === 'dpad' ? (
            <div
              className="relative flex items-center justify-center"
              style={{ transform: `scale(${layoutConfig.stickScale})` }}
            >
              <div className="grid grid-cols-3 grid-rows-3 gap-1.5 w-40 h-40 sm:w-44 sm:h-44">
                <div />
                <button
                  type="button"
                  onPointerDown={() => setDpadKey('up', true)}
                  onPointerUp={() => setDpadKey('up', false)}
                  onPointerLeave={() => setDpadKey('up', false)}
                  onPointerCancel={() => setDpadKey('up', false)}
                  className="flex items-center justify-center rounded-t-xl rounded-b-md border-2 border-white/20 bg-[#161822] text-amber-400 active:bg-amber-500 active:text-black"
                >
                  <CaretUp size={28} weight="bold" />
                </button>
                <div />
                <button
                  type="button"
                  onPointerDown={() => setDpadKey('left', true)}
                  onPointerUp={() => setDpadKey('left', false)}
                  onPointerLeave={() => setDpadKey('left', false)}
                  onPointerCancel={() => setDpadKey('left', false)}
                  className="flex items-center justify-center rounded-l-xl rounded-r-md border-2 border-white/20 bg-[#161822] text-amber-400 active:bg-amber-500 active:text-black"
                >
                  <CaretLeft size={28} weight="bold" />
                </button>
                <div className="flex items-center justify-center bg-[#0D0F16] rounded-md border border-white/10">
                  <div className="h-3 w-3 rounded-full bg-amber-400/40" />
                </div>
                <button
                  type="button"
                  onPointerDown={() => setDpadKey('right', true)}
                  onPointerUp={() => setDpadKey('right', false)}
                  onPointerLeave={() => setDpadKey('right', false)}
                  onPointerCancel={() => setDpadKey('right', false)}
                  className="flex items-center justify-center rounded-r-xl rounded-l-md border-2 border-white/20 bg-[#161822] text-amber-400 active:bg-amber-500 active:text-black"
                >
                  <CaretRight size={28} weight="bold" />
                </button>
                <div />
                <button
                  type="button"
                  onPointerDown={() => setDpadKey('down', true)}
                  onPointerUp={() => setDpadKey('down', false)}
                  onPointerLeave={() => setDpadKey('down', false)}
                  onPointerCancel={() => setDpadKey('down', false)}
                  className="flex items-center justify-center rounded-b-xl rounded-t-md border-2 border-white/20 bg-[#161822] text-amber-400 active:bg-amber-500 active:text-black"
                >
                  <CaretDown size={28} weight="bold" />
                </button>
                <div />
              </div>
            </div>
          ) : layoutConfig.stickMode === 'floating' ? (
            <div
              ref={stickZoneRef}
              onTouchStart={handleStickStart}
              onTouchMove={handleStickMove}
              onTouchEnd={handleStickEnd}
              onTouchCancel={handleStickEnd}
              onPointerDown={(e) => {
                if (e.pointerType !== 'touch') handleStickStart(e);
              }}
              onPointerMove={(e) => {
                if (e.pointerType !== 'touch') handleStickMove(e);
              }}
              onPointerUp={(e) => {
                if (e.pointerType !== 'touch') handleStickEnd(e);
              }}
              className="relative w-full h-full flex items-center justify-center rounded-2xl border border-dashed border-amber-400/25 bg-[#121018]/50 overflow-hidden touch-none"
            >
              {!floatingStickPos && (
                <div className="pointer-events-none flex flex-col items-center justify-center text-center p-3 opacity-70">
                  <div className="h-28 w-28 sm:h-36 sm:w-36 rounded-full border border-dashed border-amber-400/40 flex items-center justify-center">
                    <ArrowsOutCardinal size={26} className="text-amber-400" />
                  </div>
                  <span className="mt-2 font-mono text-[9px] uppercase tracking-wider text-amber-300">
                    MOVE CHEF
                  </span>
                </div>
              )}
              {floatingStickPos && (
                <div
                  className="pointer-events-none absolute flex items-center justify-center rounded-full border-2 border-amber-400/50 bg-[#101218]/90"
                  style={{
                    left: `${floatingStickPos.x}px`,
                    top: `${floatingStickPos.y}px`,
                    width: `${BASE_STICK_MAX_RADIUS * 2.2 * layoutConfig.stickScale}px`,
                    height: `${BASE_STICK_MAX_RADIUS * 2.2 * layoutConfig.stickScale}px`,
                    transform: 'translate(-50%, -50%)',
                  }}
                >
                  <div
                    ref={leftKnobRef}
                    style={{
                      borderColor: playerAccentColor,
                      width: `${56 * layoutConfig.stickScale}px`,
                      height: `${56 * layoutConfig.stickScale}px`,
                    }}
                    className="flex items-center justify-center rounded-full border-2 bg-[#1A1D28] shadow-xl will-change-transform"
                  />
                </div>
              )}
            </div>
          ) : (
            <div
              ref={stickZoneRef}
              onTouchStart={handleStickStart}
              onTouchMove={handleStickMove}
              onTouchEnd={handleStickEnd}
              onTouchCancel={handleStickEnd}
              onPointerDown={(e) => {
                if (e.pointerType !== 'touch') handleStickStart(e);
              }}
              onPointerMove={(e) => {
                if (e.pointerType !== 'touch') handleStickMove(e);
              }}
              onPointerUp={(e) => {
                if (e.pointerType !== 'touch') handleStickEnd(e);
              }}
              className="relative flex items-center justify-center rounded-full border-2 border-amber-500/30 bg-[#14101A] shadow-inner touch-none"
              style={{
                width: `${164 * layoutConfig.stickScale}px`,
                height: `${164 * layoutConfig.stickScale}px`,
              }}
            >
              <div
                ref={leftKnobRef}
                style={{
                  borderColor: playerAccentColor,
                  boxShadow: `0 0 18px ${playerAccentColor}55`,
                  width: `${60 * layoutConfig.stickScale}px`,
                  height: `${60 * layoutConfig.stickScale}px`,
                }}
                className="flex items-center justify-center rounded-full border-2 bg-[#1C1824] shadow-xl will-change-transform"
              />
            </div>
          )}
        </div>

        {/* RIGHT: 4-BUTTON TACTILE KITCHEN DECK */}
        <div
          className="flex-1 grid grid-cols-2 gap-2.5 sm:gap-3 max-w-[48%] p-2"
          style={{ transform: `scale(${layoutConfig.buttonsScale})` }}
        >
          {/* X: THROW PASS */}
          <button
            type="button"
            onPointerDown={(e) => setButtonState('X', true, e.currentTarget)}
            onPointerUp={(e) => setButtonState('X', false, e.currentTarget)}
            onPointerLeave={(e) => setButtonState('X', false, e.currentTarget)}
            onPointerCancel={(e) => setButtonState('X', false, e.currentTarget)}
            className="flex flex-col items-center justify-center rounded-2xl border-2 border-sky-400/60 bg-sky-500/15 py-3 sm:py-4 font-mono text-sky-200 shadow-lg data-[pressed=true]:bg-sky-400 data-[pressed=true]:text-[#08080C] active:scale-95 transition-all"
          >
            <PaperPlaneTilt size={22} weight="fill" />
            <span className="mt-1 text-xs font-black">[X] THROW</span>
            <span className="text-[9px] text-sky-300/80">Pass / Portal</span>
          </button>

          {/* Y: DASH */}
          <button
            type="button"
            onPointerDown={(e) => setButtonState('Y', true, e.currentTarget)}
            onPointerUp={(e) => setButtonState('Y', false, e.currentTarget)}
            onPointerLeave={(e) => setButtonState('Y', false, e.currentTarget)}
            onPointerCancel={(e) => setButtonState('Y', false, e.currentTarget)}
            className="flex flex-col items-center justify-center rounded-2xl border-2 border-amber-400/60 bg-amber-500/15 py-3 sm:py-4 font-mono text-amber-200 shadow-lg data-[pressed=true]:bg-amber-400 data-[pressed=true]:text-[#08080C] active:scale-95 transition-all"
          >
            <Lightning size={22} weight="fill" />
            <span className="mt-1 text-xs font-black">[Y] DASH</span>
            <span className="text-[9px] text-amber-300/80">Bonk Goblin</span>
          </button>

          {/* A: GRAB / SERVE */}
          <button
            type="button"
            onPointerDown={(e) => setButtonState('A', true, e.currentTarget)}
            onPointerUp={(e) => setButtonState('A', false, e.currentTarget)}
            onPointerLeave={(e) => setButtonState('A', false, e.currentTarget)}
            onPointerCancel={(e) => setButtonState('A', false, e.currentTarget)}
            className="flex flex-col items-center justify-center rounded-2xl border-2 border-emerald-400/70 bg-emerald-500/20 py-3.5 sm:py-5 font-mono text-emerald-100 shadow-lg data-[pressed=true]:bg-emerald-400 data-[pressed=true]:text-[#08080C] active:scale-95 transition-all"
          >
            <CookingPot size={24} weight="fill" />
            <span className="mt-1 text-xs font-black">[A] GRAB</span>
            <span className="text-[9px] text-emerald-300/85">Plate / Serve</span>
          </button>

          {/* B: CHOP / WORK */}
          <button
            type="button"
            onPointerDown={(e) => setButtonState('B', true, e.currentTarget)}
            onPointerUp={(e) => setButtonState('B', false, e.currentTarget)}
            onPointerLeave={(e) => setButtonState('B', false, e.currentTarget)}
            onPointerCancel={(e) => setButtonState('B', false, e.currentTarget)}
            className="flex flex-col items-center justify-center rounded-2xl border-2 border-rose-400/70 bg-rose-500/20 py-3.5 sm:py-5 font-mono text-rose-100 shadow-lg data-[pressed=true]:bg-rose-400 data-[pressed=true]:text-[#08080C] active:scale-95 transition-all"
          >
            <Knife size={24} weight="fill" />
            <span className="mt-1 text-xs font-black">[B] CHOP</span>
            <span className="text-[9px] text-rose-300/85">Shave / Wash</span>
          </button>
        </div>
      </div>

      {/* BOTTOM QUICK PAUSE STRIP */}
      <div className="relative z-20 flex items-center justify-between pt-1 border-t border-white/10 font-mono text-[9px] text-zinc-400">
        <span>OVERCADE // WYRM &amp; KEBAB KITCHENPAD</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onPointerDown={(e) => setButtonState('START', true, e.currentTarget)}
            onPointerUp={(e) => setButtonState('START', false, e.currentTarget)}
            className="rounded border border-white/15 bg-white/5 px-2.5 py-0.5 text-white active:bg-amber-500 active:text-black"
          >
            PAUSE
          </button>
        </div>
      </div>
    </div>
  );
};
