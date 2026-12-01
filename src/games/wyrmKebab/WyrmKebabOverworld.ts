import { GameEngineBridge } from '../../lib/gameEngineBridge';
import { WyrmKebabAudio } from './WyrmKebabAudio';
import { WyrmKebabSpriteLoader, sharedWyrmSprites } from './WyrmKebabSpriteLoader';
import {
  getFinalStageRequiredStars,
  getNonFinalStarsEarned,
  getStageUnlockStatus,
} from './progression';
import { CANVAS_HEIGHT, CANVAS_WIDTH, STAGES } from './stages';

export interface OverworldNode {
  stageId: string;
  label: string;
  shortTag: string;
  x: number;
  y: number;
  landmarkCol: number;
  landmarkRow: number;
}

export const OVERWORLD_NODES: OverworldNode[] = [
  {
    stageId: 'tavern_hearth',
    label: 'TAVERN HEARTH',
    shortTag: 'STAGE 1',
    x: 205,
    y: 410,
    landmarkCol: 0,
    landmarkRow: 0,
  },
  {
    stageId: 'rune_portals',
    label: 'ARCANE PORTAL HALL',
    shortTag: 'STAGE 2',
    x: 415,
    y: 210,
    landmarkCol: 1,
    landmarkRow: 0,
  },
  {
    stageId: 'wyrm_and_goblins',
    label: 'WYRM & GOBLINS',
    shortTag: 'STAGE 3',
    x: 690,
    y: 195,
    landmarkCol: 2,
    landmarkRow: 0,
  },
  {
    stageId: 'lava_bridge',
    label: 'MOLTEN CHASM BRIDGE',
    shortTag: 'STAGE 4',
    x: 860,
    y: 465,
    landmarkCol: 0,
    landmarkRow: 1,
  },
  {
    stageId: 'dragon_king_banquet',
    label: "DRAGON KING'S BANQUET",
    shortTag: 'FINAL GATE',
    x: 1090,
    y: 255,
    landmarkCol: 1,
    landmarkRow: 1,
  },
  {
    stageId: 'duel_ocakbasi',
    label: '2V2 OCAKBASI DUEL',
    shortTag: '2V2 ARENA',
    x: 455,
    y: 555,
    landmarkCol: 2,
    landmarkRow: 1,
  },
];

const ROAD_LINKS: Array<[string, string]> = [
  ['tavern_hearth', 'rune_portals'],
  ['tavern_hearth', 'duel_ocakbasi'],
  ['rune_portals', 'wyrm_and_goblins'],
  ['wyrm_and_goblins', 'lava_bridge'],
  ['lava_bridge', 'dragon_king_banquet'],
];

interface MapParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

export class WyrmKebabOverworld {
  public wagonX = 205;
  public wagonY = 428;
  public wagonVx = 0;
  public wagonVy = 0;
  public facingAngle = 0;
  public gallopPhase = 0;
  public isBoosting = false;
  public nearbyStageId: string | null = 'tavern_hearth';

  private clickTarget: { x: number; y: number } | null = null;
  private pressedKeys = new Set<string>();
  private prevActionDown = false;
  private lockShakeTimer = 0;
  private noticeText: { text: string; color: string; x: number; y: number; life: number } | null = null;
  private particles: MapParticle[] = [];
  private sprites: WyrmKebabSpriteLoader = sharedWyrmSprites;

  constructor(initialStageId = 'tavern_hearth') {
    const startNode =
      OVERWORLD_NODES.find((n) => n.stageId === initialStageId) || OVERWORLD_NODES[0];
    this.wagonX = startNode.x;
    this.wagonY = Math.min(CANVAS_HEIGHT - 85, startNode.y + 18);
    this.nearbyStageId = startNode.stageId;
    this.sprites.loadAll().catch(() => {});
  }

  public setKeyState(code: string, down: boolean): void {
    if (down) this.pressedKeys.add(code);
    else this.pressedKeys.delete(code);
  }

  public clearKeys(): void {
    this.pressedKeys.clear();
  }

  public driveToPoint(canvasX: number, canvasY: number): void {
    this.clickTarget = {
      x: Math.max(60, Math.min(CANVAS_WIDTH - 60, canvasX)),
      y: Math.max(95, Math.min(CANVAS_HEIGHT - 65, canvasY)),
    };
  }

  public driveToStage(stageId: string): void {
    const node = OVERWORLD_NODES.find((n) => n.stageId === stageId);
    if (!node) return;
    this.clickTarget = { x: node.x, y: node.y + 18 };
  }

  public tryEnterStage(
    stageId: string,
    savedStars: Record<string, number>,
    onEnterStage: (id: string) => void
  ): void {
    const status = getStageUnlockStatus(stageId, savedStars);
    const node = OVERWORLD_NODES.find((n) => n.stageId === stageId);
    if (status.unlocked) {
      WyrmKebabAudio.playHyperPopComplete();
      onEnterStage(stageId);
    } else {
      WyrmKebabAudio.playLockedRattle();
      this.lockShakeTimer = 0.45;
      this.noticeText = {
        text: status.reason || 'LOCKED STAGE',
        color: '#FCA5A5',
        x: node ? node.x : this.wagonX,
        y: node ? node.y - 68 : this.wagonY - 40,
        life: 2.4,
      };
    }
  }

  public step(
    dtRaw: number,
    savedStars: Record<string, number>,
    onEnterStage: (stageId: string) => void
  ): void {
    const dt = Math.min(0.05, Math.max(0.001, dtRaw));
    if (this.lockShakeTimer > 0) this.lockShakeTimer = Math.max(0, this.lockShakeTimer - dt);
    if (this.noticeText) {
      this.noticeText.life -= dt;
      this.noticeText.y -= 10 * dt;
      if (this.noticeText.life <= 0) this.noticeText = null;
    }

    const gp = GameEngineBridge.playersInput[0];
    let ix =
      (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight') ? 1 : 0) -
      (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft') ? 1 : 0);
    let iy =
      (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown') ? 1 : 0) -
      (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp') ? 1 : 0);

    if (ix === 0 && iy === 0 && (Math.abs(gp.axes.leftX) > 0.16 || Math.abs(gp.axes.leftY) > 0.16)) {
      ix = gp.axes.leftX;
      iy = gp.axes.leftY;
    }

    if (ix !== 0 || iy !== 0) {
      this.clickTarget = null;
    } else if (this.clickTarget) {
      const dx = this.clickTarget.x - this.wagonX;
      const dy = this.clickTarget.y - this.wagonY;
      const d = Math.hypot(dx, dy);
      if (d > 14) {
        ix = dx / d;
        iy = dy / d;
      } else {
        this.clickTarget = null;
      }
    }

    const mag = Math.hypot(ix, iy);
    if (mag > 0.05) {
      const nx = ix / Math.max(1, mag);
      const ny = iy / Math.max(1, mag);
      this.isBoosting =
        this.pressedKeys.has('ShiftLeft') ||
        this.pressedKeys.has('ShiftRight') ||
        this.pressedKeys.has('KeyQ') ||
        gp.buttons.Y ||
        gp.buttons.L1;
      const speed = this.isBoosting ? 320 : 215;
      this.wagonVx = nx * speed;
      this.wagonVy = ny * speed;
      this.wagonX = Math.max(58, Math.min(CANVAS_WIDTH - 58, this.wagonX + this.wagonVx * dt));
      this.wagonY = Math.max(92, Math.min(CANVAS_HEIGHT - 62, this.wagonY + this.wagonVy * dt));
      this.facingAngle = Math.atan2(ny, nx);
      this.gallopPhase += dt * (this.isBoosting ? 16 : 10);
      WyrmKebabAudio.playHoofstep();

      if (Math.random() < 0.4) {
        this.particles.push({
          x: this.wagonX - Math.cos(this.facingAngle) * 26,
          y: this.wagonY + 14,
          vx: -this.wagonVx * 0.15 + (Math.random() - 0.5) * 18,
          vy: -14 - Math.random() * 14,
          size: 4,
          color: 'rgba(214, 198, 170, 0.58)',
          life: 0.45,
          maxLife: 0.45,
        });
      }
    } else {
      this.isBoosting = false;
      this.wagonVx *= 0.8;
      this.wagonVy *= 0.8;
    }

    if (Math.random() < 0.14) {
      this.particles.push({
        x: this.wagonX - Math.cos(this.facingAngle) * 8,
        y: this.wagonY - 28,
        vx: (Math.random() - 0.5) * 10,
        vy: -22,
        size: 4,
        color: 'rgba(253, 224, 71, 0.45)',
        life: 0.8,
        maxLife: 0.8,
      });
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    let bestId: string | null = null;
    let bestDist = 78;
    for (const node of OVERWORLD_NODES) {
      const d = Math.hypot(node.x - this.wagonX, node.y - this.wagonY);
      if (d < bestDist) {
        bestDist = d;
        bestId = node.stageId;
      }
    }
    this.nearbyStageId = bestId;

    const actionDown =
      this.pressedKeys.has('Space') ||
      this.pressedKeys.has('KeyE') ||
      this.pressedKeys.has('Enter') ||
      gp.buttons.A;

    if (actionDown && !this.prevActionDown && this.nearbyStageId) {
      this.tryEnterStage(this.nearbyStageId, savedStars, onEnterStage);
    }
    this.prevActionDown = actionDown;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    savedStars: Record<string, number>,
    nowSec: number
  ): void {
    ctx.save();
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    const assets = this.sprites.assets;

    // 1. Handcrafted 16-bit SNES World Map (scaled 2x crisp pixel art)
    if (assets.overworldMap && assets.overworldMap.complete && assets.overworldMap.naturalWidth > 0) {
      const prevSmooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(assets.overworldMap, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      ctx.imageSmoothingEnabled = prevSmooth;
    } else {
      ctx.fillStyle = '#1B3A26';
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    }

    // Subtle live ambient pixel sparkles on rivers & magma
    for (let s = 0; s < 6; s++) {
      const sy = ((s * 125 + nowSec * 36) % (CANVAS_HEIGHT - 40)) + 20;
      const sxWater = 312 + Math.sin(sy * 0.012) * 22;
      const sxLava = 984 + Math.sin(sy * 0.015) * 28;
      ctx.fillStyle = 'rgba(143, 211, 255, 0.72)';
      ctx.fillRect(sxWater - 4, sy, 8, 4);
      ctx.fillStyle = 'rgba(251, 255, 134, 0.78)';
      ctx.fillRect(sxLava - 4, sy, 8, 4);
    }

    // 2. Road Unlock Guides & Iron Padlocks on Locked Road Gates
    this.renderRoadMarkers(ctx, savedStars, nowSec);

    // 3. 6 Pixel-Art Architectural Landmarks
    for (const node of OVERWORLD_NODES) {
      this.renderLandmarkBuilding(ctx, node, savedStars, nowSec);
    }

    // 4. Destination marker when autopilot clicking
    if (this.clickTarget) {
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2;
      ctx.strokeRect(
        this.clickTarget.x - 10 - Math.sin(nowSec * 8) * 2,
        this.clickTarget.y - 10 - Math.sin(nowSec * 8) * 2,
        20 + Math.sin(nowSec * 8) * 4,
        20 + Math.sin(nowSec * 8) * 4
      );
    }

    // 5. Pixel Dust & Chimney Smoke Particles
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // 6. 16-Bit Pixel-Art Horse-Drawn Kitchen Wagon
    this.renderHorseWagon(ctx, nowSec);

    // 7. Landmark Floating Cards & Pixel Stars / Padlocks (above wagon layer)
    for (const node of OVERWORLD_NODES) {
      this.renderLandmarkLabel(ctx, node, savedStars, nowSec);
    }

    // 8. Locked Gate Notice
    if (this.noticeText) {
      ctx.save();
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      const w = Math.min(540, ctx.measureText(this.noticeText.text).width + 24);
      const bx = Math.max(w / 2 + 16, Math.min(CANVAS_WIDTH - w / 2 - 16, this.noticeText.x));
      ctx.fillStyle = 'rgba(24, 10, 14, 0.94)';
      ctx.fillRect(bx - w / 2, this.noticeText.y - 18, w, 24);
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx - w / 2, this.noticeText.y - 18, w, 24);
      ctx.fillStyle = this.noticeText.color;
      ctx.fillText(this.noticeText.text, bx, this.noticeText.y - 2);
      ctx.restore();
    }

    ctx.restore();
  }

  private renderRoadMarkers(
    ctx: CanvasRenderingContext2D,
    savedStars: Record<string, number>,
    nowSec: number
  ): void {
    const propsSheet = this.sprites.assets.overworldProps;
    for (const [fromId, toId] of ROAD_LINKS) {
      const a = OVERWORLD_NODES.find((n) => n.stageId === fromId);
      const b = OVERWORLD_NODES.find((n) => n.stageId === toId);
      if (!a || !b) continue;
      const toStatus = getStageUnlockStatus(toId, savedStars);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2 + 18;

      if (!toStatus.unlocked) {
        if (!this.sprites.drawCell(ctx, propsSheet, 2, 0, mx - 18, my - 18, 36, 36)) {
          ctx.fillStyle = '#EF4444';
          ctx.fillRect(mx - 10, my - 10, 20, 20);
        }
      } else {
        const pulse = 0.55 + Math.sin(nowSec * 3.5) * 0.25;
        ctx.fillStyle = `rgba(249, 194, 43, ${pulse})`;
        ctx.fillRect(mx - 3, my - 3, 6, 6);
      }
    }
  }

  private renderLandmarkBuilding(
    ctx: CanvasRenderingContext2D,
    node: OverworldNode,
    savedStars: Record<string, number>,
    nowSec: number
  ): void {
    const status = getStageUnlockStatus(node.stageId, savedStars);
    const stars = savedStars[node.stageId] || 0;
    const isNear = this.nearbyStageId === node.stageId;
    const shakeX = !status.unlocked && isNear && this.lockShakeTimer > 0 ? Math.sin(nowSec * 45) * 4 : 0;
    const x = node.x + shakeX;
    const y = node.y;

    // Subtle ground highlight ring under plaza
    ctx.strokeStyle = isNear ? '#FACC15' : status.unlocked ? '#F59E0B' : '#71717A';
    ctx.lineWidth = isNear ? 3 : 2;
    ctx.beginPath();
    ctx.ellipse(x, y + 20, 48 + (isNear ? Math.sin(nowSec * 6) * 2.5 : 0), 20, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 128x128 Pixel-Art Architectural Landmark
    const sheet = this.sprites.assets.overworldLandmarks;
    ctx.save();
    if (!status.unlocked) ctx.globalAlpha = 0.85;
    this.sprites.drawCell(
      ctx,
      sheet,
      node.landmarkCol,
      node.landmarkRow,
      x - 52,
      y - 78,
      104,
      104,
      false,
      128
    );
    ctx.restore();

    // Cleared pennant flag next to completed Co-op stages!
    if (stars >= 1) {
      this.sprites.drawCell(ctx, this.sprites.assets.overworldProps, 3, 0, x + 36, y - 38, 28, 28);
    }
  }

  private renderLandmarkLabel(
    ctx: CanvasRenderingContext2D,
    node: OverworldNode,
    savedStars: Record<string, number>,
    nowSec: number
  ): void {
    const status = getStageUnlockStatus(node.stageId, savedStars);
    const stars = savedStars[node.stageId] || 0;
    const isNear = this.nearbyStageId === node.stageId;
    const shakeX = !status.unlocked && isNear && this.lockShakeTimer > 0 ? Math.sin(nowSec * 45) * 4 : 0;
    const x = node.x + shakeX;
    const y = node.y;

    ctx.fillStyle = 'rgba(12, 10, 16, 0.92)';
    ctx.fillRect(x - 76, y + 40, 152, 34);
    ctx.strokeStyle = isNear ? '#FACC15' : status.unlocked ? '#F59E0B' : '#52525B';
    ctx.lineWidth = isNear ? 2 : 1.5;
    ctx.strokeRect(x - 76, y + 40, 152, 34);

    ctx.textAlign = 'center';
    ctx.font = 'bold 9px monospace';
    ctx.fillStyle = status.unlocked ? '#F4F4F5' : '#A1A1AA';
    ctx.fillText(node.label, x, y + 52);

    const st = STAGES.find((s) => s.id === node.stageId);
    const propsSheet = this.sprites.assets.overworldProps;

    if (!status.unlocked) {
      this.sprites.drawCell(ctx, propsSheet, 2, 0, x - 68, y + 54, 16, 16);
      ctx.fillStyle = '#FCA5A5';
      ctx.font = 'bold 9px monospace';
      if (node.stageId === 'dragon_king_banquet') {
        const nonFinal = getNonFinalStarsEarned(savedStars);
        const req = getFinalStageRequiredStars();
        ctx.fillText(`LOCKED (${nonFinal}/${req} STARS)`, x + 6, y + 66);
      } else {
        ctx.fillText('LOCKED (1 STAR PREV)', x + 6, y + 66);
      }
    } else if (st?.mode === 'versus_2v2') {
      ctx.fillStyle = '#F43F5E';
      ctx.font = 'bold 9px monospace';
      ctx.fillText('RED VS BLUE // OPEN', x, y + 66);
    } else {
      // Crisp 16x16 Pixel-Art Gold & Slate Stars!
      for (let s = 0; s < 3; s++) {
        const sx = x - 28 + s * 20;
        const sy = y + 54;
        if (!this.sprites.drawCell(ctx, propsSheet, s < stars ? 0 : 1, 0, sx, sy, 16, 16)) {
          ctx.fillStyle = s < stars ? '#FACC15' : '#3F3F46';
          ctx.fillText('*', sx + 8, sy + 12);
        }
      }
    }
  }

  private renderHorseWagon(ctx: CanvasRenderingContext2D, nowSec: number): void {
    const x = this.wagonX;
    const y = this.wagonY;
    const speed = Math.hypot(this.wagonVx, this.wagonVy);
    const moving = speed > 15;
    const sheet = this.sprites.assets.overworldWagon;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
    ctx.beginPath();
    ctx.ellipse(x, y + 18, 30, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Determine 4-way sprite frame in overworld_wagon.png (4x2 64x64)
    const cos = Math.cos(this.facingAngle);
    const sin = Math.sin(this.facingAngle);
    const horizDom = Math.abs(cos) >= Math.abs(sin) * 0.85;

    let col = 0;
    let row = 0;
    let flipX = false;

    if (horizDom) {
      row = 0;
      flipX = cos < 0;
      if (!moving) col = 0;
      else if (this.isBoosting) col = 3;
      else col = Math.floor(this.gallopPhase) % 2 === 0 ? 1 : 2;
    } else if (sin > 0) {
      row = 1;
      col = moving ? (Math.floor(this.gallopPhase) % 2 === 0 ? 0 : 1) : 0;
    } else {
      row = 1;
      col = moving ? (Math.floor(this.gallopPhase) % 2 === 0 ? 2 : 3) : 2;
    }

    const bob = moving ? 0 : Math.sin(nowSec * 3) * 1;
    if (!this.sprites.drawCell(ctx, sheet, col, row, x - 34, y - 42 + bob, 68, 68, flipX)) {
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(x - 16, y - 16, 32, 32);
    }
    ctx.restore();
  }
}
