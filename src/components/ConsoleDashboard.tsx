import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowsOutSimple,
  CaretLeft,
  CaretRight,
  GameController,
  Play,
  SlidersHorizontal,
  SpeakerHigh,
  SpeakerSimpleSlash,
  UserCircle,
  Users,
  Wrench,
  X,
} from '@phosphor-icons/react';
import { GAMES_CATALOG, type CatalogGameItem } from '../data/gamesCatalog';
import {
  GameEngineBridge,
  useConsoleConnectionStore,
  type MenuDirection,
} from '../lib/gameEngineBridge';
import { PLAYER_COLORS } from '../lib/binaryProtocol';
import { LiveGamepadInspector } from './LiveGamepadInspector';
import { PixelSprite } from './PixelSprite';
import { SoundFX } from '../lib/soundEffects';
import type { User } from '../lib/firebase';

interface ConsoleDashboardProps {
  user: User | null;
  onOpenAccount: () => void;
  onOpenPairing: () => void;
  onReplayBoot?: () => void;
  onLaunchGame: (gameId: string) => void;
}

type FilterKey = 'all' | 'playable' | 'early_dev' | 'controller_test';

const GAME_MASCOT_SPRITE: Record<string, string> = {
  'strike-breaker-98': '/assets/strikebreaker/portrait_renji.png',
  'wyrm-and-kebab': '/assets/wyrmkebab/portrait_demir.png',
  'pico-protocol': '/assets/ui/mascot_pico.png',
  'chrono-knights': '/assets/ui/mascot_chrono.png',
  'fired-up-overdrive': '/assets/ui/mascot_firedup.png',
  'vortex-drift-09': '/assets/ui/mascot_vortex.png',
  'ironclad-protocol': '/assets/ui/mascot_ironclad.png',
};

function parseGameTitle(rawTitle: string): { mainTitle: string; editionTag: string | null } {
  const parts = rawTitle.split('//');
  if (parts.length < 2) {
    return { mainTitle: rawTitle.trim(), editionTag: null };
  }
  return {
    mainTitle: parts[0].trim(),
    editionTag: parts.slice(1).join(' // ').trim(),
  };
}

function getStatusBadge(status: CatalogGameItem['status']): { label: string; dotColor: string; pillCls: string } {
  if (status === 'playable_game') {
    return {
      label: 'PLAYABLE',
      dotColor: '#10B981',
      pillCls: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
    };
  }
  if (status === 'early_development') {
    return {
      label: 'EARLY DEV',
      dotColor: '#F59E0B',
      pillCls: 'border-amber-400/30 bg-amber-500/15 text-amber-300',
    };
  }
  return {
    label: 'CONTROLLER LAB',
    dotColor: '#38BDF8',
    pillCls: 'border-sky-400/30 bg-sky-500/15 text-sky-300',
  };
}

export const ConsoleDashboard: React.FC<ConsoleDashboardProps> = ({
  user,
  onOpenAccount,
  onOpenPairing,
  onReplayBoot,
  onLaunchGame,
}) => {
  const [selectedGame, setSelectedGame] = useState<CatalogGameItem>(() => {
    try {
      const savedId = window.sessionStorage.getItem('overcade_selected_game');
      const found = savedId ? GAMES_CATALOG.find((g) => g.id === savedId) : undefined;
      return found || GAMES_CATALOG[0];
    } catch {
      return GAMES_CATALOG[0];
    }
  });
  const [activeFilter, setActiveFilter] = useState<FilterKey>('all');
  const [showControls, setShowControls] = useState<boolean>(false);
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(false);
  const [isAudioMuted, setIsAudioMuted] = useState<boolean>(false);

  const inlineQrRef = useRef<HTMLCanvasElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const { roomId, phase, connectedSlots, connectedCount } = useConsoleConnectionStore();

  const filteredGames = GAMES_CATALOG.filter((game) => {
    if (activeFilter === 'playable') return game.status === 'playable_game';
    if (activeFilter === 'early_dev') return game.status === 'early_development';
    if (activeFilter === 'controller_test') return game.status === 'controller_test';
    return true;
  });

  const handleSelectFilter = useCallback(
    (nextFilter: FilterKey) => {
      setActiveFilter(nextFilter);
      SoundFX.playTabSwitch();
      const nextList = GAMES_CATALOG.filter((game) => {
        if (nextFilter === 'playable') return game.status === 'playable_game';
        if (nextFilter === 'early_dev') return game.status === 'early_development';
        if (nextFilter === 'controller_test') return game.status === 'controller_test';
        return true;
      });
      if (nextList.length > 0 && !nextList.some((g) => g.id === selectedGame.id)) {
        setSelectedGame(nextList[0]);
      }
    },
    [selectedGame.id]
  );

  const handleActivateGame = useCallback(
    (game: CatalogGameItem) => {
      setSelectedGame(game);
      if (game.status !== 'ready_slot') {
        SoundFX.playFanfare();
        onLaunchGame(game.id);
      } else {
        SoundFX.playCountdownBeep(true);
      }
    },
    [onLaunchGame]
  );

  const handlePrevGame = useCallback(() => {
    if (filteredGames.length === 0) return;
    const currentIndex = filteredGames.findIndex((g) => g.id === selectedGame.id);
    const safeIdx = currentIndex < 0 ? 0 : currentIndex;
    const prevIndex = (safeIdx - 1 + filteredGames.length) % filteredGames.length;
    setSelectedGame(filteredGames[prevIndex]);
    SoundFX.playArcadeWheel();
  }, [filteredGames, selectedGame]);

  const handleNextGame = useCallback(() => {
    if (filteredGames.length === 0) return;
    const currentIndex = filteredGames.findIndex((g) => g.id === selectedGame.id);
    const safeIdx = currentIndex < 0 ? 0 : currentIndex;
    const nextIndex = (safeIdx + 1) % filteredGames.length;
    setSelectedGame(filteredGames[nextIndex]);
    SoundFX.playArcadeWheel();
  }, [filteredGames, selectedGame]);

  const toggleMute = useCallback(() => {
    const next = !isAudioMuted;
    setIsAudioMuted(next);
    SoundFX.setEnabled(!next);
  }, [isAudioMuted]);

  const moveSpatialFocus = useCallback(
    (dir: MenuDirection) => {
      if (dir === 'left') {
        handlePrevGame();
      } else if (dir === 'right') {
        handleNextGame();
      } else if (dir === 'up') {
        const order: FilterKey[] = ['all', 'playable', 'early_dev', 'controller_test'];
        const nextFilter = order[(order.indexOf(activeFilter) + 1) % order.length];
        handleSelectFilter(nextFilter);
      }
    },
    [handlePrevGame, handleNextGame, activeFilter, handleSelectFilter]
  );

  // Sync hardware gamepad / synthetic bridge inputs
  useEffect(() => {
    const unsubDir = GameEngineBridge.onDirection((dir) => {
      if (document.querySelector('[role="dialog"]')) return;
      moveSpatialFocus(dir);
    });

    const unsubBtn = GameEngineBridge.onButtonPress((btn) => {
      if (document.querySelector('[role="dialog"]')) return;
      if (btn === 'A' || btn === 'START') {
        handleActivateGame(selectedGame);
      } else if (btn === 'B') {
        setShowControls((prev) => !prev);
        SoundFX.playMenuClick();
      } else if (btn === 'SELECT') {
        onOpenPairing();
      } else if (btn === 'L1') {
        handlePrevGame();
      } else if (btn === 'R1') {
        handleNextGame();
      }
    });

    return () => {
      unsubDir();
      unsubBtn();
    };
  }, [moveSpatialFocus, handleActivateGame, selectedGame, onOpenPairing, handlePrevGame, handleNextGame]);

  // Direct desktop keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.composedPath()[0] as HTMLElement | undefined;
      if (target?.matches?.('input, textarea, select, [contenteditable="true"]')) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrevGame();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextGame();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleActivateGame(selectedGame);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handlePrevGame, handleNextGame, handleActivateGame, selectedGame]);

  // Render inline compact QR on the Couch Dock
  useEffect(() => {
    if (!inlineQrRef.current || !roomId) return;
    const joinUrl = `${window.location.origin.replace(/\/$/, '')}/controller.html?room=${roomId}`;
    QRCode.toCanvas(
      inlineQrRef.current,
      joinUrl,
      {
        width: 104,
        margin: 1,
        color: {
          dark: '#0B0C10',
          light: '#FFFFFF',
        },
        errorCorrectionLevel: 'M',
      },
      (err) => {
        if (err) console.warn('Inline QR render error:', err);
      }
    );
  }, [roomId]);

  // Persist selected game & smoothly keep the selected rail card visible
  useEffect(() => {
    try {
      window.sessionStorage.setItem('overcade_selected_game', selectedGame.id);
    } catch {
      // Ignore storage errors
    }
    const activeEl = cardRefs.current[selectedGame.id];
    if (activeEl) {
      activeEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [selectedGame.id]);

  const operatorName =
    user?.displayName ||
    (user?.email ? user.email.split('@')[0].toUpperCase() : 'Guest');

  const currentIndex = Math.max(
    0,
    filteredGames.findIndex((g) => g.id === selectedGame.id)
  );
  const activeMascotSrc =
    GAME_MASCOT_SPRITE[selectedGame.id] || '/assets/ui/ui_gamepad_pixel.png';
  const { mainTitle, editionTag } = parseGameTitle(selectedGame.title);
  const heroStatus = getStatusBadge(selectedGame.status);

  const playableCount = GAMES_CATALOG.filter((g) => g.status === 'playable_game').length;
  const earlyDevCount = GAMES_CATALOG.filter((g) => g.status === 'early_development').length;
  const labCount = GAMES_CATALOG.filter((g) => g.status === 'controller_test').length;

  const filterTabs: Array<{ key: FilterKey; label: string; count: number }> = [
    { key: 'all', label: 'All', count: GAMES_CATALOG.length },
    { key: 'playable', label: 'Playable', count: playableCount },
    { key: 'early_dev', label: 'Early Dev', count: earlyDevCount },
    { key: 'controller_test', label: 'Lab', count: labCount },
  ];

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-[#0B0C10] text-[#F4F4F5] flex flex-col justify-between">
      {/* FULL-BLEED DYNAMIC GAME ARTWORK BACKDROP */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <img
          key={selectedGame.id}
          src={selectedGame.coverImage}
          alt=""
          className="h-full w-full object-cover object-center opacity-55 scale-[1.02] transition-all duration-500"
        />
        {/* Graphite directional scrims keeping typography crisp while revealing hero art */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(11,12,16,0.97) 0%, rgba(11,12,16,0.82) 44%, rgba(11,12,16,0.42) 100%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,12,16,0.72) 0%, rgba(11,12,16,0.12) 38%, rgba(11,12,16,0.92) 82%, #0B0C10 100%)',
          }}
        />
        {/* Subtle per-game ambient accent light */}
        <div
          className="absolute inset-0 transition-all duration-500"
          style={{
            background: `radial-gradient(circle at 72% 26%, ${selectedGame.accentColor}26 0%, transparent 55%)`,
          }}
        />
      </div>

      {/* CONSOLE FOREGROUND SHELL */}
      <div className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-[1440px] flex-col justify-between gap-6 px-4 sm:px-8 py-4 sm:py-6">
        {/* 1. CLEAN SINGLE-ROW CONSOLE TOP BAR */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          {/* Brand + Live Room Indicator */}
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => {
                if (onReplayBoot) onReplayBoot();
              }}
              title="Replay Console OS Startup"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-white/[0.06] backdrop-blur-md hover:border-[#FF5500]/60 transition"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 36 36"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <path
                  d="M8 4H28L32 8V28L28 32H8L4 28V8L8 4Z"
                  stroke="rgba(255,255,255,0.9)"
                  strokeWidth="2.4"
                />
                <circle cx="18" cy="18" r="5" fill="#FF5500" />
              </svg>
            </button>
            <div className="flex items-center gap-3">
              <span className="text-base sm:text-lg font-bold tracking-[0.14em] text-white">
                OVERCADE
              </span>
              <span className="hidden sm:inline-block h-4 w-px bg-white/15" />
              <button
                type="button"
                onClick={() => {
                  SoundFX.playModalOpen();
                  onOpenPairing();
                }}
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 font-mono text-[11px] font-semibold text-zinc-200 hover:bg-white/[0.1] transition"
                title="Open Room Pairing"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    phase === 'connected_p2p' ? 'bg-emerald-400 shadow-[0_0_8px_#10B981]' : 'bg-amber-400 animate-pulse'
                  }`}
                />
                <span>ROOM {roomId || '------'}</span>
              </button>
            </div>
          </div>

          {/* Center Frosted Category Tabs */}
          <nav
            aria-label="Game Library Filter"
            className="order-3 lg:order-2 flex w-full lg:w-auto items-center justify-center overflow-x-auto no-scrollbar"
          >
            <div className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#11131A]/80 backdrop-blur-xl p-1">
              {filterTabs.map((tab) => {
                const active = activeFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => handleSelectFilter(tab.key)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                      active
                        ? 'bg-white text-[#0B0C10] shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {tab.label}{' '}
                    <span className={`font-mono text-[10px] ${active ? 'text-zinc-600' : 'text-zinc-500'}`}>
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Right Utility Controls */}
          <div className="order-2 lg:order-3 flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1] hover:text-white transition"
              title={isAudioMuted ? 'Unmute Console Audio' : 'Mute Console Audio'}
              aria-label="Toggle Audio"
            >
              {isAudioMuted ? <SpeakerSimpleSlash size={17} /> : <SpeakerHigh size={17} />}
            </button>

            <button
              type="button"
              onClick={() => setShowDiagnostics((prev) => !prev)}
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition ${
                showDiagnostics
                  ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
                  : 'border-white/10 bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1] hover:text-white'
              }`}
              title="Gamepad Telemetry Inspector"
              aria-label="Toggle Diagnostics"
            >
              <Wrench size={17} />
            </button>

            <button
              type="button"
              onClick={() => {
                SoundFX.playModalOpen();
                onOpenAccount();
              }}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3.5 text-xs font-semibold text-zinc-200 hover:bg-white/[0.1] hover:text-white transition"
            >
              <UserCircle size={18} weight={user ? 'fill' : 'regular'} className={user ? 'text-emerald-400' : 'text-zinc-400'} />
              <span>{user ? operatorName : 'Sign In'}</span>
            </button>
          </div>
        </header>

        {/* 2. HERO SHOWCASE & HARDWARE COUCH DOCK */}
        <main className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-end my-auto py-2">
          {/* Left 7-8 Cols: Active Game Showcase */}
          <section className="lg:col-span-7 xl:col-span-8 space-y-4">
            {/* Eyebrow Metadata */}
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider ${heroStatus.pillCls}`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: heroStatus.dotColor }}
                />
                {heroStatus.label}
              </span>
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-zinc-300">
                {selectedGame.genre}
              </span>
              <span className="text-zinc-600">/</span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-zinc-300">
                <Users size={13} className="text-zinc-400" />
                {selectedGame.players}
              </span>
            </div>

            {/* Hero Title & Mascot Badge */}
            <div className="flex items-start sm:items-end gap-4">
              <div
                className="hidden sm:flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/12 bg-[#11131A]/85 p-1.5 shadow-lg"
                style={{ boxShadow: `0 8px 28px ${selectedGame.accentColor}26` }}
              >
                <PixelSprite
                  src={activeMascotSrc}
                  frames={activeMascotSrc.includes('portrait_') ? 1 : 4}
                  width={48}
                  height={48}
                  fps={6}
                  playing={!activeMascotSrc.includes('portrait_')}
                  alt={mainTitle}
                />
              </div>

              <div>
                {editionTag && (
                  <div
                    className="mb-1 font-mono text-xs font-bold uppercase tracking-[0.2em]"
                    style={{ color: selectedGame.accentColor }}
                  >
                    {editionTag}
                  </div>
                )}
                <h1 className="text-3xl sm:text-5xl xl:text-[54px] font-bold tracking-tight text-white leading-[1.03]">
                  {mainTitle}
                </h1>
              </div>
            </div>

            <p className="max-w-[58ch] text-sm sm:text-[15px] leading-relaxed text-zinc-300">
              {selectedGame.description}
            </p>

            {/* Primary CTA Row */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => handleActivateGame(selectedGame)}
                className="group inline-flex items-center gap-3 rounded-xl bg-white px-6 py-3.5 text-sm font-bold text-[#0B0C10] shadow-[0_12px_32px_rgba(0,0,0,0.45)] hover:bg-zinc-100 active:scale-[0.98] transition"
              >
                <Play size={18} weight="fill" />
                <span>Play Now</span>
                <span className="rounded-md bg-[#0B0C10]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0B0C10]/70">
                  ENTER
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowControls((prev) => !prev);
                  SoundFX.playMenuClick();
                }}
                aria-expanded={showControls}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-3.5 text-sm font-semibold transition ${
                  showControls
                    ? 'border-white/30 bg-white/15 text-white'
                    : 'border-white/12 bg-white/[0.06] text-zinc-200 hover:bg-white/[0.1]'
                }`}
              >
                <SlidersHorizontal size={16} />
                <span>Controls</span>
              </button>

              <span className="hidden xl:inline-block font-mono text-[11px] text-zinc-400 pl-2">
                {selectedGame.engineSpec}
              </span>
            </div>

            {/* Optional Sleek Controls Drawer */}
            {showControls && (
              <div className="console-glass max-w-2xl rounded-2xl p-4 font-mono text-xs">
                <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2 text-[11px] font-bold text-zinc-300">
                  <span className="flex items-center gap-1.5">
                    <GameController size={14} style={{ color: selectedGame.accentColor }} />
                    <span>INPUT MAPPING // PHONE &amp; KEYBOARD</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowControls(false)}
                    className="text-zinc-400 hover:text-white"
                    aria-label="Hide controls"
                  >
                    <X size={14} weight="bold" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2 text-[11px]">
                  <div className="flex items-start gap-2">
                    <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-bold text-white">
                      STICK
                    </span>
                    <span className="text-zinc-300">{selectedGame.controlsMapping.leftStick}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="shrink-0 rounded bg-red-500/80 px-1.5 py-0.5 font-bold text-white">
                      A
                    </span>
                    <span className="text-zinc-300">{selectedGame.controlsMapping.buttonA}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="shrink-0 rounded bg-blue-500/80 px-1.5 py-0.5 font-bold text-white">
                      B
                    </span>
                    <span className="text-zinc-300">{selectedGame.controlsMapping.buttonB}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="shrink-0 rounded bg-amber-400/85 px-1.5 py-0.5 font-bold text-[#0B0C10]">
                      X/Y
                    </span>
                    <span className="text-zinc-300">{selectedGame.controlsMapping.rightStick}</span>
                  </div>
                  <div className="sm:col-span-2 flex items-start gap-2 border-t border-white/10 pt-2">
                    <span className="shrink-0 rounded bg-purple-500/80 px-1.5 py-0.5 font-bold text-white">
                      L1/R1
                    </span>
                    <span className="text-zinc-300">{selectedGame.controlsMapping.triggers}</span>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Right 4-5 Cols: Tactile Hardware Couch Dock */}
          <aside className="lg:col-span-5 xl:col-span-4 w-full">
            <div className="console-glass rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_20px_50px_rgba(0,0,0,0.55)]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#FF5500]" />
                  <span className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-200">
                    COUCH DOCK
                  </span>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                    connectedCount > 0
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                      : 'bg-white/[0.06] text-zinc-300 border border-white/10'
                  }`}
                >
                  {connectedCount > 0 ? `${connectedCount}/4 PADS LIVE` : 'READY TO PAIR'}
                </span>
              </div>

              {/* Compact Scannable QR + Room Code */}
              <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-[#090A0F]/85 p-3">
                <div className="flex h-[104px] w-[104px] shrink-0 items-center justify-center rounded-xl bg-white p-1.5">
                  {roomId ? (
                    <canvas ref={inlineQrRef} className="h-[92px] w-[92px] rounded" />
                  ) : (
                    <span className="font-mono text-[10px] font-bold text-[#0B0C10]">...</span>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-2">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-400">
                      ROOM CODE
                    </div>
                    <div className="font-mono text-2xl font-extrabold tracking-[0.2em] text-white">
                      {roomId || '------'}
                    </div>
                  </div>
                  <p className="text-xs text-zinc-400 leading-snug">
                    Scan with 1-4 phones to join instantly.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      SoundFX.playModalOpen();
                      onOpenPairing();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-2.5 py-1.5 font-mono text-[11px] font-semibold text-white hover:bg-white/[0.12] transition"
                  >
                    <ArrowsOutSimple size={13} weight="bold" />
                    <span>Expand QR</span>
                  </button>
                </div>
              </div>

              {/* 4-Slot Hardware LED Matrix */}
              <div className="grid grid-cols-4 gap-2">
                {[0, 1, 2, 3].map((slotIdx) => {
                  const isOnline = connectedSlots[slotIdx];
                  const color = PLAYER_COLORS[slotIdx];
                  return (
                    <div
                      key={slotIdx}
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2.5 px-1 font-mono transition ${
                        isOnline
                          ? 'border-white/20 bg-white/[0.08]'
                          : 'border-white/8 bg-[#090A0F]/70'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor: isOnline ? color : 'rgba(255,255,255,0.16)',
                            boxShadow: isOnline ? `0 0 8px ${color}` : 'none',
                          }}
                        />
                        <span className="text-xs font-bold text-white">P{slotIdx + 1}</span>
                      </div>
                      <span
                        className={`text-[9px] font-semibold uppercase tracking-wider ${
                          isOnline ? 'text-emerald-400' : 'text-zinc-500'
                        }`}
                      >
                        {isOnline ? 'LIVE' : 'OPEN'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        </main>

        {/* 3. BOTTOM HORIZONTAL GAME LIBRARY RAIL */}
        <footer className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 font-mono text-[11px]">
              <span className="font-bold uppercase tracking-[0.2em] text-zinc-300">LIBRARY</span>
              <span className="text-zinc-500">
                {String(currentIndex + 1).padStart(2, '0')} /{' '}
                {String(filteredGames.length).padStart(2, '0')}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className="hidden md:inline font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                ARROWS Select / ENTER Launch / TAB Pair
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePrevGame}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-200 hover:bg-white/[0.12] hover:text-white transition"
                  aria-label="Previous Game"
                  title="Previous Game"
                >
                  <CaretLeft size={15} weight="bold" />
                </button>
                <button
                  type="button"
                  onClick={handleNextGame}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-200 hover:bg-white/[0.12] hover:text-white transition"
                  aria-label="Next Game"
                  title="Next Game"
                >
                  <CaretRight size={15} weight="bold" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex gap-3.5 overflow-x-auto no-scrollbar py-2 px-0.5">
            {filteredGames.map((game) => {
              const isCurrent = game.id === selectedGame.id;
              const { mainTitle: cardTitle } = parseGameTitle(game.title);
              const badge = getStatusBadge(game.status);

              return (
                <button
                  key={game.id}
                  ref={(el) => {
                    cardRefs.current[game.id] = el;
                  }}
                  type="button"
                  data-game-id={game.id}
                  onClick={() => {
                    setSelectedGame(game);
                    SoundFX.playArcadeWheel();
                  }}
                  onDoubleClick={() => handleActivateGame(game)}
                  style={
                    isCurrent
                      ? {
                          borderColor: game.accentColor,
                          boxShadow: `0 12px 28px -6px ${game.accentColor}44`,
                        }
                      : undefined
                  }
                  className={`group relative aspect-[16/10] w-[196px] sm:w-[224px] shrink-0 overflow-hidden rounded-xl border-2 text-left transition-all duration-200 ${
                    isCurrent
                      ? '-translate-y-1.5 scale-[1.02] bg-[#161922]'
                      : 'border-white/10 bg-[#11131A] opacity-75 hover:opacity-100 hover:border-white/30'
                  }`}
                >
                  <img
                    src={game.coverImage}
                    alt={cardTitle}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B0C10] via-[#0B0C10]/35 to-transparent" />

                  <div className="absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 truncate text-sm font-bold tracking-tight text-white">
                      {cardTitle}
                    </div>
                    <span
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#0B0C10]/80 border border-white/10 px-1.5 py-0.5 font-mono text-[8px] font-bold tracking-wider text-zinc-300"
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: badge.dotColor }}
                      />
                      {badge.label === 'CONTROLLER LAB' ? 'LAB' : badge.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </footer>
      </div>

      {/* OPTIONAL DIAGNOSTICS OVERLAY */}
      {showDiagnostics && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/65 backdrop-blur-sm p-4 sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowDiagnostics(false);
          }}
        >
          <div className="w-full max-w-5xl rounded-2xl border border-white/12 bg-[#11131A]/95 p-4 sm:p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between font-mono text-xs text-sky-300">
              <span className="flex items-center gap-2 font-bold">
                <Wrench size={14} />
                <span>OPERATOR TEST MENU // LIVE WEBRTC GAMEPAD INSPECTOR</span>
              </span>
              <button
                type="button"
                onClick={() => setShowDiagnostics(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-zinc-300 hover:text-white"
                aria-label="Close diagnostics"
              >
                <X size={15} weight="bold" />
              </button>
            </div>
            <LiveGamepadInspector />
          </div>
        </div>
      )}
    </div>
  );
};
