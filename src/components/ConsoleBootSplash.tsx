import React, { useEffect, useRef, useState } from 'react';
import { SoundFX } from '../lib/soundEffects';

interface ConsoleBootSplashProps {
  onComplete: () => void;
}

const TELEMETRY_STEPS = [
  'INITIALIZING P2P BUS',
  'MOUNTING CARTRIDGE LIBRARY',
  'SYNCING CONSOLE CORES',
  'READY FOR 1-4P',
];

interface MonolithColumn {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  speedY: number;
  hue: string;
  alpha: number;
}

interface EnergyMote {
  angle: number;
  radius: number;
  zOffset: number;
  speed: number;
  size: number;
  color: string;
}

export const ConsoleBootSplash: React.FC<ConsoleBootSplashProps> = ({ onComplete }) => {
  const [fadingOut, setFadingOut] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [wordmarkVisible, setWordmarkVisible] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const finishedRef = useRef(false);

  const finishBoot = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setFadingOut(true);
    window.setTimeout(() => {
      onComplete();
    }, 320);
  };

  useEffect(() => {
    SoundFX.playConsoleBoot();

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setWordmarkVisible(true);
      const quickTimer = window.setTimeout(finishBoot, 260);
      return () => window.clearTimeout(quickTimer);
    }

    const t1 = window.setTimeout(() => setStepIdx(1), 460);
    const tReveal = window.setTimeout(() => setWordmarkVisible(true), 620);
    const t2 = window.setTimeout(() => setStepIdx(2), 1150);
    const t3 = window.setTimeout(() => setStepIdx(3), 1750);
    const tEnd = window.setTimeout(finishBoot, 2500);

    const handleSkipKey = () => {
      finishBoot();
    };
    window.addEventListener('keydown', handleSkipKey, { once: true });

    // 60 FPS PS2/Xbox-inspired 3D Monolith + Plasma Convergence Canvas
    const canvas = canvasRef.current;
    let rafId = 0;

    if (canvas) {
      const ctx = canvas.getContext('2d');
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      const resize = () => {
        canvas.width = Math.floor(window.innerWidth * dpr);
        canvas.height = Math.floor(window.innerHeight * dpr);
      };
      resize();
      window.addEventListener('resize', resize);

      const monoliths: MonolithColumn[] = Array.from({ length: 18 }, (_, i) => {
        const ringSpread = (i / 18) * Math.PI * 2;
        const dist = 220 + (i % 3) * 140;
        return {
          x: Math.cos(ringSpread) * dist,
          y: 160 + ((i * 73) % 280),
          z: 240 + ((i * 97) % 420),
          w: 28 + (i % 4) * 12,
          h: 190 + (i % 5) * 65,
          speedY: 42 + (i % 3) * 18,
          hue: i % 3 === 0 ? '#FF5500' : i % 3 === 1 ? '#F59E0B' : '#38BDF8',
          alpha: 0.16 + (i % 4) * 0.06,
        };
      });

      const motes: EnergyMote[] = Array.from({ length: 42 }, (_, i) => ({
        angle: (i / 42) * Math.PI * 2,
        radius: 140 + (i % 6) * 45,
        zOffset: ((i * 37) % 200) - 100,
        speed: 1.4 + (i % 5) * 0.35,
        size: 1.5 + (i % 3) * 1.1,
        color: i % 3 === 0 ? '#FF5500' : i % 3 === 1 ? '#FDE68A' : '#38BDF8',
      }));

      const startMs = performance.now();

      const drawFrame = (now: number) => {
        if (!ctx) return;
        const tSec = (now - startMs) / 1000;
        const w = canvas.width;
        const h = canvas.height;
        const cx = w * 0.5;
        const cy = h * 0.46;
        const fov = 340 * dpr;

        ctx.clearRect(0, 0, w, h);

        // Deep obsidian gradient backdrop
        const bgGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * 0.72);
        bgGrad.addColorStop(0, '#121521');
        bgGrad.addColorStop(0.45, '#090B11');
        bgGrad.addColorStop(1, '#050609');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, w, h);

        // Ambient convergence flare (peaks smoothly at t = 1.15s)
        const convergeProgress = Math.min(1, tSec / 1.15);
        const flareRadius = (180 + Math.sin(tSec * 2.5) * 35) * dpr;
        const flareAlpha = 0.08 + 0.22 * Math.sin(Math.min(Math.PI, convergeProgress * Math.PI));
        const flare = ctx.createRadialGradient(cx, cy, 0, cx, cy, flareRadius);
        flare.addColorStop(0, `rgba(255, 110, 30, ${flareAlpha})`);
        flare.addColorStop(0.55, `rgba(56, 189, 248, ${flareAlpha * 0.35})`);
        flare.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = flare;
        ctx.fillRect(0, 0, w, h);

        // 1. PS2-inspired 3D drifting translucent monolith towers
        const camAdvance = tSec * 65;
        for (let i = 0; i < monoliths.length; i++) {
          const m = monoliths[i];
          const z = Math.max(80, m.z - camAdvance * 0.55);
          const scale = fov / z;
          const sx = cx + m.x * scale * 0.55;
          const sy = cy + (m.y - tSec * m.speedY * 2.1) * scale * 0.45;
          const sw = Math.max(4, m.w * scale * 0.55);
          const sh = m.h * scale * 0.7;

          const depthFade = Math.max(0, Math.min(1, (540 - z) / 380)) * m.alpha * Math.max(0.25, 1 - Math.max(0, tSec - 1.5) * 0.45);
          if (depthFade <= 0.01) continue;

          const colGrad = ctx.createLinearGradient(sx, sy, sx, sy + sh);
          colGrad.addColorStop(0, `rgba(255, 255, 255, ${depthFade * 1.15})`);
          colGrad.addColorStop(0.2, `rgba(28, 33, 48, ${depthFade})`);
          colGrad.addColorStop(1, 'rgba(9, 11, 17, 0)');

          ctx.fillStyle = colGrad;
          ctx.fillRect(sx - sw * 0.5, sy, sw, sh);

          ctx.strokeStyle =
            m.hue === '#38BDF8'
              ? `rgba(56, 189, 248, ${depthFade * 1.4})`
              : `rgba(255, 110, 30, ${depthFade * 1.4})`;
          ctx.lineWidth = Math.max(1, 1.2 * dpr);
          ctx.strokeRect(sx - sw * 0.5, sy, sw, sh * 0.55);
        }

        // 2. Xbox-inspired tilted orbiting energy rings converging to core
        const ringTightness = Math.max(0.32, 1.35 - Math.min(1, tSec / 1.15) * 0.88);
        const ringAlpha = Math.max(0, Math.min(0.65, tSec * 1.2) - Math.max(0, tSec - 1.55) * 0.48);

        if (ringAlpha > 0.01) {
          const ringSpecs = [
            { tilt: -0.42, rotSpeed: 1.9, rx: 165, ry: 52, color: `rgba(255, 85, 0, ${ringAlpha})` },
            { tilt: 0.48, rotSpeed: -1.5, rx: 145, ry: 46, color: `rgba(245, 158, 11, ${ringAlpha * 0.9})` },
            { tilt: 0.06, rotSpeed: 1.2, rx: 195, ry: 38, color: `rgba(56, 189, 248, ${ringAlpha * 0.72})` },
          ];

          for (const r of ringSpecs) {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(r.tilt + Math.sin(tSec * r.rotSpeed) * 0.16);
            ctx.beginPath();
            ctx.ellipse(
              0,
              0,
              r.rx * ringTightness * dpr,
              r.ry * ringTightness * dpr,
              0,
              0,
              Math.PI * 2
            );
            ctx.strokeStyle = r.color;
            ctx.lineWidth = 1.8 * dpr;
            ctx.stroke();
            ctx.restore();
          }
        }

        // 3. Luminous spiraling ribbons pulling inward toward logo core
        for (let i = 0; i < motes.length; i++) {
          const mt = motes[i];
          const pull = Math.max(0.08, 1 - Math.min(1, tSec / 1.12));
          const rad = (mt.radius * pull + (tSec > 1.15 ? (tSec - 1.15) * 90 : 0)) * dpr;
          const a = mt.angle + tSec * mt.speed * (1.2 + (1 - pull) * 2.2);
          const px = cx + Math.cos(a) * rad;
          const py = cy + Math.sin(a) * rad * 0.42;
          const moteAlpha =
            tSec < 1.15
              ? Math.min(0.85, tSec * 1.4)
              : Math.max(0, 0.85 - (tSec - 1.15) * 0.95);
          if (moteAlpha <= 0.02) continue;

          ctx.save();
          ctx.globalAlpha = moteAlpha;
          ctx.fillStyle = mt.color;
          ctx.beginPath();
          ctx.arc(px, py, mt.size * dpr, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // 4. Core convergence shockwave halo after t = 1.05s
        if (tSec > 1.0 && tSec < 2.2) {
          const waveP = (tSec - 1.0) / 1.2;
          const waveR = waveP * 320 * dpr;
          const waveAlpha = (1 - waveP) * 0.52;
          ctx.beginPath();
          ctx.arc(cx, cy, waveR, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(255, 255, 255, ${waveAlpha})`;
          ctx.lineWidth = (2.5 - waveP * 1.8) * dpr;
          ctx.stroke();
        }

        rafId = window.requestAnimationFrame(drawFrame);
      };

      rafId = window.requestAnimationFrame(drawFrame);

      return () => {
        window.cancelAnimationFrame(rafId);
        window.removeEventListener('resize', resize);
        window.clearTimeout(t1);
        window.clearTimeout(tReveal);
        window.clearTimeout(t2);
        window.clearTimeout(t3);
        window.clearTimeout(tEnd);
        window.removeEventListener('keydown', handleSkipKey);
      };
    }

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(tReveal);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(tEnd);
      window.removeEventListener('keydown', handleSkipKey);
    };
  }, []);

  return (
    <div
      onClick={finishBoot}
      className={`fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center bg-[#050609] text-[#F4F4F5] select-none transition-opacity duration-300 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      role="status"
      aria-label="Overcade Console OS Booting"
    >
      <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 h-full w-full" />

      <div
        className={`relative z-10 flex flex-col items-center transition-all duration-700 ${
          wordmarkVisible ? 'opacity-100 scale-100 translate-y-0' : 'opacity-70 scale-95 translate-y-2'
        }`}
      >
        {/* Minimal Geometric Console Emblem */}
        <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/15 bg-[#11131A]/90 backdrop-blur-md shadow-[0_0_50px_rgba(255,85,0,0.28)]">
          <svg
            width="36"
            height="36"
            viewBox="0 0 36 36"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <path
              d="M8 4H28L32 8V28L28 32H8L4 28V8L8 4Z"
              stroke="rgba(255,255,255,0.9)"
              strokeWidth="2"
            />
            <rect
              x="10"
              y="10"
              width="16"
              height="16"
              rx="4"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1.5"
            />
            <circle cx="18" cy="18" r="4" fill="#FF5500" />
          </svg>
        </div>

        <h1
          className={`text-3xl sm:text-5xl font-bold text-white transition-all duration-700 ${
            wordmarkVisible
              ? 'tracking-[0.26em] pl-[0.26em] opacity-100'
              : 'tracking-[0.42em] pl-[0.42em] opacity-0'
          }`}
        >
          OVERCADE
        </h1>
        <p
          className={`mt-2 font-mono text-[11px] uppercase tracking-[0.34em] text-zinc-400 pl-[0.34em] transition-opacity duration-500 ${
            wordmarkVisible ? 'opacity-100' : 'opacity-0'
          }`}
        >
          CONSOLE OS
        </p>

        {/* Hairline Boot Progress */}
        <div className="mt-8 w-[240px] sm:w-[280px]">
          <div className="h-[2px] w-full overflow-hidden rounded-full bg-white/12">
            <div className="h-full w-full rounded-full bg-gradient-to-r from-[#FF5500] via-[#F59E0B] to-white animate-console-boot-fill" />
          </div>
          <div className="mt-3 text-center font-mono text-[10px] uppercase tracking-[0.22em] text-zinc-400">
            {TELEMETRY_STEPS[stepIdx]}
          </div>
        </div>
      </div>

      <div className="relative z-10 mt-14 font-mono text-[10px] uppercase tracking-[0.22em] text-zinc-500">
        PRESS ANY KEY OR CLICK TO SKIP
      </div>
    </div>
  );
};
