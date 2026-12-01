import { PLAYER_COLORS } from '../../lib/binaryProtocol';
import {
  RECIPES,
  getIngredientBadgeColor,
  getIngredientShortLabel,
} from './recipes';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  GRID_COLS,
  GRID_OFFSET_X,
  GRID_OFFSET_Y,
  GRID_ROWS,
  TILE_SIZE,
} from './stages';
import type {
  ChefEntity,
  HoldableItem,
  IngredientKind,
  OrderTicket,
  RecipeId,
  TileState,
} from './types';
import type { WyrmKebabEngine } from './WyrmKebabEngine';
import { sharedWyrmSprites } from './WyrmKebabSpriteLoader';

export class WyrmKebabRenderer {
  public render(ctx: CanvasRenderingContext2D, engine: WyrmKebabEngine, nowSec: number): void {
    ctx.save();
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // 1. Background image
    const assets = sharedWyrmSprites.assets;
    const bgImg = engine.stage.bgTheme === 'lava' ? assets.bgLava : assets.bgTavern;
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      ctx.drawImage(bgImg, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      ctx.fillStyle = 'rgba(10, 8, 12, 0.24)';
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    } else {
      ctx.fillStyle = '#151018';
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    }

    // 2. Grid tiles & stations
    this.renderGrid(ctx, engine, nowSec);

    // 3. Target tile highlights & contextual action hints
    for (const chef of engine.chefs) {
      if (!chef.highlightTile) continue;
      const { col, row } = chef.highlightTile;
      const rx = GRID_OFFSET_X + col * TILE_SIZE;
      const ry = GRID_OFFSET_Y + row * TILE_SIZE;
      const ringCol =
        engine.mode === 'versus_2v2'
          ? chef.team === 'red'
            ? '#EF4444'
            : '#38BDF8'
          : PLAYER_COLORS[Math.max(0, chef.slotIndex)] || '#F59E0B';
      ctx.strokeStyle = ringCol;
      ctx.lineWidth = 3;
      ctx.strokeRect(rx + 2, ry + 2, TILE_SIZE - 4, TILE_SIZE - 4);

      const t = engine.getTile(col, row);
      if (t) {
        this.renderTileActionHint(ctx, engine, chef, t, rx, ry);
      }
    }

    // 4. Baby Fire Dragon
    if (engine.babyDragon.present) {
      this.renderBabyDragon(ctx, engine, nowSec);
    }

    // 5. Sort dynamic chefs & goblins by Y for crisp 3/4 depth
    const drawActors: Array<{ y: number; fn: () => void }> = [];

    for (const chef of engine.chefs) {
      drawActors.push({
        y: chef.y,
        fn: () => this.renderChef(ctx, engine, chef, nowSec),
      });
    }
    for (const gob of engine.goblins) {
      drawActors.push({
        y: gob.y,
        fn: () => this.renderGoblin(ctx, gob, nowSec),
      });
    }
    drawActors.sort((a, b) => a.y - b.y);
    drawActors.forEach((a) => a.fn());

    // 6. Glowing Item Portal Warp Beams
    for (const beam of engine.portalBeams) {
      const alpha = Math.max(0, Math.min(1, beam.life / beam.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = beam.color;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(beam.x1, beam.y1);
      ctx.quadraticCurveTo(
        (beam.x1 + beam.x2) / 2,
        Math.min(beam.y1, beam.y2) - 48,
        beam.x2,
        beam.y2
      );
      ctx.stroke();
      ctx.restore();
    }

    // 7. Thrown items (parabolic arc + shadow)
    for (const th of engine.thrownItems) {
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath();
      ctx.ellipse(th.x, th.y + 8, 12, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      this.renderHoldableItem(ctx, th.item, th.x, th.y - th.z, 36);
    }

    // 8. Particles & floating texts
    for (const p of engine.particles) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    for (const f of engine.floatingTexts) {
      const alpha = Math.max(0, Math.min(1, f.life / f.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#09090B';
      ctx.fillText(f.text, f.x + 1.5, f.y + 1.5);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    // 9. Top HUD
    this.renderHud(ctx, engine, nowSec);

    // 10. Countdown overlay
    if (engine.phase === 'countdown') {
      ctx.fillStyle = 'rgba(6, 5, 10, 0.52)';
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      const countText =
        engine.countdownRemaining > 0.6
          ? String(Math.ceil(engine.countdownRemaining - 0.5))
          : 'FIRE UP!';
      ctx.font = '900 72px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#000000';
      ctx.fillText(countText, CANVAS_WIDTH / 2 + 4, CANVAS_HEIGHT / 2 + 4);
      ctx.fillStyle = countText === 'FIRE UP!' ? '#4ADE80' : '#FBBF24';
      ctx.fillText(countText, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2);
    }

    ctx.restore();
  }

  private renderGrid(ctx: CanvasRenderingContext2D, engine: WyrmKebabEngine, nowSec: number): void {
    const assets = sharedWyrmSprites.assets;
    const stationsSheet = assets.stations;
    const propsSheet = assets.props;

    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const t = engine.grid[r][c];
        const x = GRID_OFFSET_X + c * TILE_SIZE;
        const y = GRID_OFFSET_Y + r * TILE_SIZE;

        // Lava / Retracted Drawbridge
        if (t.type === 'lava' || (t.type === 'bridge' && !engine.bridgeExtended)) {
          const isArcaneChasm = engine.stage.id === 'rune_portals';
          const pulse = 0.5 + 0.5 * Math.sin(nowSec * 3.5 + c * 0.7 + r);
          if (isArcaneChasm) {
            ctx.fillStyle = `rgba(30, 27, 75, ${0.72 + pulse * 0.18})`;
            ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            ctx.fillStyle = `rgba(56, 189, 248, ${0.16 + pulse * 0.14})`;
            ctx.fillRect(x + 16, y + 10 + pulse * 8, 40, 4);
            ctx.fillStyle = `rgba(168, 85, 247, ${0.14 + pulse * 0.12})`;
            ctx.fillRect(x + 22, y + 42 - pulse * 6, 28, 3);
          } else {
            ctx.fillStyle = `rgba(234, 88, 12, ${0.46 + pulse * 0.25})`;
            ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            ctx.fillStyle = `rgba(251, 191, 36, ${0.28 + pulse * 0.2})`;
            ctx.fillRect(x + 10 + pulse * 10, y + 18, 18, 8);
            if (t.type === 'bridge' && engine.bridgeWarning) {
              ctx.strokeStyle = Math.floor(nowSec * 8) % 2 === 0 ? '#FBBF24' : '#EF4444';
              ctx.lineWidth = 3;
              ctx.strokeRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);
            }
          }
          continue;
        }

        // Extended Basalt Drawbridge
        if (t.type === 'bridge' && engine.bridgeExtended) {
          if (!sharedWyrmSprites.drawCell(ctx, propsSheet, 3, 1, x, y, TILE_SIZE, TILE_SIZE)) {
            ctx.fillStyle = '#57534E';
            ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          }
          if (engine.bridgeWarning && Math.floor(nowSec * 8) % 2 === 0) {
            ctx.strokeStyle = '#EF4444';
            ctx.lineWidth = 3;
            ctx.strokeRect(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6);
          }
          if (t.surfaceItem) {
            this.renderHoldableItem(ctx, t.surfaceItem, x + TILE_SIZE / 2, y + TILE_SIZE / 2, 36);
          }
          continue;
        }

        // Stone Pillar Wall Tile
        if (t.type === 'wall') {
          if (!sharedWyrmSprites.drawCell(ctx, propsSheet, 3, 0, x, y, TILE_SIZE, TILE_SIZE)) {
            ctx.fillStyle = 'rgba(20, 16, 24, 0.85)';
            ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          }
          continue;
        }

        // Per-Stage Floor Theming
        this.drawFloorTile(ctx, engine, c, r, x, y);

        if (t.type === 'floor') {
          if (t.surfaceItem) {
            this.renderHoldableItem(ctx, t.surfaceItem, x + TILE_SIZE / 2, y + TILE_SIZE / 2, 36);
          }
          this.renderTileFire(ctx, t, x, y, nowSec);
          continue;
        }

        // Arcane Item Transfer Portals (Items Only!)
        if (t.type === 'portal_a' || t.type === 'portal_b') {
          sharedWyrmSprites.drawCell(ctx, propsSheet, 2, 0, x, y, TILE_SIZE, TILE_SIZE);
          sharedWyrmSprites.drawCell(ctx, stationsSheet, 2, 1, x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);
          const ringColor = t.portalGroup === 0 ? '#38BDF8' : '#C084FC';
          ctx.strokeStyle = ringColor;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2, 22 + Math.sin(nowSec * 5.5) * 2.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = 'rgba(9, 9, 11, 0.85)';
          ctx.fillRect(x + 11, y + TILE_SIZE - 16, TILE_SIZE - 22, 12);
          ctx.fillStyle = ringColor;
          ctx.font = 'bold 8px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(t.portalGroup === 0 ? 'PORTAL 1' : 'PORTAL 2', x + TILE_SIZE / 2, y + TILE_SIZE - 7);
          if (t.surfaceItem) {
            this.renderHoldableItem(ctx, t.surfaceItem, x + TILE_SIZE / 2, y + TILE_SIZE / 2 - 4, 34);
          }
          continue;
        }

        // Grounded Counter / Station Shadow & Pixel Art Base
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.fillRect(x + 4, y + 6, TILE_SIZE - 4, TILE_SIZE - 4);
        if (!sharedWyrmSprites.drawCell(ctx, propsSheet, 2, 0, x, y, TILE_SIZE, TILE_SIZE)) {
          ctx.fillStyle = '#452A1B';
          ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        }

        if (t.type === 'doner_spit') {
          sharedWyrmSprites.drawCell(ctx, stationsSheet, 0, 0, x + 3, y + 2, TILE_SIZE - 6, TILE_SIZE - 4);
          // Warm ember pulse at back burner
          const glow = 0.2 + 0.15 * Math.sin(nowSec * 8 + c);
          ctx.fillStyle = `rgba(249, 115, 22, ${glow})`;
          ctx.fillRect(x + 22, y + 18, 28, 28);
        } else if (t.type === 'grill') {
          sharedWyrmSprites.drawCell(ctx, stationsSheet, 1, 0, x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        } else if (t.type === 'cauldron') {
          sharedWyrmSprites.drawCell(ctx, stationsSheet, 2, 0, x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          this.renderCauldronOverlay(ctx, t, x, y, nowSec);
        } else if (t.type === 'chop') {
          sharedWyrmSprites.drawCell(ctx, stationsSheet, 3, 0, x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        } else if (t.type === 'sink') {
          sharedWyrmSprites.drawCell(ctx, stationsSheet, 0, 1, x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          const sink = engine.getSinkState(c, r);
          if (sink && (sink.dirtyCount > 0 || sink.cleanCount > 0)) {
            ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
            ctx.fillRect(x + 8, y + TILE_SIZE - 17, TILE_SIZE - 16, 13);
            ctx.font = 'bold 9px monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = sink.dirtyCount > 0 ? '#FCA5A5' : '#86EFAC';
            ctx.fillText(
              sink.dirtyCount > 0 ? `DIRTY x${sink.dirtyCount}` : `CLEAN x${sink.cleanCount}`,
              x + TILE_SIZE / 2,
              y + TILE_SIZE - 7
            );
          }
        } else if (t.type === 'ayran_churn') {
          sharedWyrmSprites.drawCell(ctx, stationsSheet, 1, 1, x + 3, y + 2, TILE_SIZE - 6, TILE_SIZE - 4);
        } else if (t.type === 'serve' || t.type === 'serve_red' || t.type === 'serve_blue') {
          sharedWyrmSprites.drawCell(ctx, stationsSheet, 3, 1, x + 1, y + 2, TILE_SIZE - 2, TILE_SIZE - 4);
          ctx.fillStyle = 'rgba(9, 9, 11, 0.85)';
          ctx.fillRect(x + 8, y + 3, TILE_SIZE - 16, 13);
          ctx.fillStyle =
            t.type === 'serve_red' ? '#EF4444' : t.type === 'serve_blue' ? '#38BDF8' : '#FBBF24';
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(
            t.type === 'serve_red' ? 'RED SERVE' : t.type === 'serve_blue' ? 'BLUE SERVE' : 'SERVE',
            x + TILE_SIZE / 2,
            y + 13
          );
        } else if (t.type === 'trash') {
          sharedWyrmSprites.drawCell(ctx, propsSheet, 0, 1, x, y, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
          ctx.fillRect(x + 14, y + TILE_SIZE - 16, TILE_SIZE - 28, 12);
          ctx.fillStyle = '#D4D4D8';
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('TRASH', x + TILE_SIZE / 2, y + TILE_SIZE - 7);
        } else if (t.type === 'plate_return') {
          sharedWyrmSprites.drawCell(ctx, propsSheet, 1, 1, x, y, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
          ctx.fillRect(x + 10, y + TILE_SIZE - 16, TILE_SIZE - 20, 12);
          ctx.fillStyle = '#FDE68A';
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('PLATES', x + TILE_SIZE / 2, y + TILE_SIZE - 7);
        } else if (t.type.startsWith('crate_')) {
          this.renderCrateBadge(ctx, t, x, y);
        }

        // Items resting on stations
        if (t.surfaceItem) {
          this.renderHoldableItem(ctx, t.surfaceItem, x + TILE_SIZE / 2, y + TILE_SIZE / 2 - 4, 36);
          if (t.plateStackCount > 1) {
            ctx.fillStyle = '#09090B';
            ctx.fillRect(x + TILE_SIZE - 23, y + 6, 17, 13);
            ctx.fillStyle = '#FBBF24';
            ctx.font = 'bold 10px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(`x${t.plateStackCount}`, x + TILE_SIZE - 14, y + 16);
          }
        }

        // Progress bars
        if (t.workProgress > 0.01) {
          this.drawMiniBar(ctx, x + 10, y + 6, TILE_SIZE - 20, 6, t.workProgress, '#38BDF8');
        }
        if (t.cookProgress > 0.01) {
          if (t.cookProgress <= 1.0) {
            this.drawMiniBar(ctx, x + 10, y + 6, TILE_SIZE - 20, 6, t.cookProgress, '#4ADE80');
          } else {
            const burnPct = Math.min(1, t.cookProgress - 1.0);
            const warnColor = burnPct > 0.55 && Math.floor(nowSec * 10) % 2 === 0 ? '#EF4444' : '#F97316';
            this.drawMiniBar(ctx, x + 10, y + 6, TILE_SIZE - 20, 6, burnPct, warnColor);
          }
        }

        this.renderTileFire(ctx, t, x, y, nowSec);
      }
    }
  }

  private drawFloorTile(
    ctx: CanvasRenderingContext2D,
    engine: WyrmKebabEngine,
    c: number,
    r: number,
    x: number,
    y: number
  ): void {
    const checker = (c + r) % 2 === 0;
    const theme = engine.stage.floorTheme;
    let fill = checker ? 'rgba(34, 26, 30, 0.58)' : 'rgba(26, 20, 24, 0.58)';

    if (theme === 'tavern_oak') {
      fill = checker ? 'rgba(56, 36, 24, 0.62)' : 'rgba(44, 28, 19, 0.62)';
    } else if (theme === 'arcane_slate') {
      fill = checker ? 'rgba(30, 34, 58, 0.68)' : 'rgba(22, 25, 44, 0.68)';
    } else if (theme === 'wyrm_basalt') {
      fill = checker ? 'rgba(36, 24, 30, 0.65)' : 'rgba(28, 18, 22, 0.65)';
    } else if (theme === 'volcanic_forge') {
      fill = checker ? 'rgba(38, 24, 20, 0.72)' : 'rgba(28, 18, 15, 0.72)';
    } else if (theme === 'royal_crimson') {
      if (r === 4 || c === 7 || c === 8) {
        fill = 'rgba(110, 24, 34, 0.66)';
      } else {
        fill = checker ? 'rgba(36, 26, 38, 0.65)' : 'rgba(28, 20, 30, 0.65)';
      }
    } else if (theme === 'duel_split') {
      if (c < 7) {
        fill = checker ? 'rgba(58, 24, 28, 0.65)' : 'rgba(46, 18, 22, 0.65)';
      } else if (c > 8) {
        fill = checker ? 'rgba(22, 36, 58, 0.65)' : 'rgba(17, 28, 46, 0.65)';
      } else {
        fill = checker ? 'rgba(54, 42, 22, 0.68)' : 'rgba(42, 32, 18, 0.68)';
      }
    }

    ctx.fillStyle = fill;
    ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, TILE_SIZE, TILE_SIZE);
  }

  private renderCrateBadge(ctx: CanvasRenderingContext2D, t: TileState, x: number, y: number): void {
    const assets = sharedWyrmSprites.assets;
    sharedWyrmSprites.drawCell(ctx, assets.props, 2, 1, x, y, TILE_SIZE, TILE_SIZE);

    let ing: IngredientKind = 'lavash';
    let label = '';
    let tint = '#F59E0B';
    switch (t.type) {
      case 'crate_lavash':
        ing = 'lavash';
        label = 'LAVASH';
        tint = '#FDE68A';
        break;
      case 'crate_pepper':
        ing = 'pepper_raw';
        label = 'PEPPER';
        tint = '#4ADE80';
        break;
      case 'crate_manticore':
        ing = 'manticore_raw';
        label = 'MANTICORE';
        tint = '#FB923C';
        break;
      case 'crate_chimera':
        ing = 'chimera_raw';
        label = 'CHIMERA';
        tint = '#C084FC';
        break;
      case 'crate_phoenix':
        ing = 'phoenix_raw';
        label = 'PHOENIX';
        tint = '#FACC15';
        break;
      case 'crate_shroom':
        ing = 'shroom_raw';
        label = 'SHROOM';
        tint = '#E879F9';
        break;
    }

    this.drawIngredientSprite(ctx, ing, x + TILE_SIZE / 2, y + 29, 38);

    ctx.fillStyle = 'rgba(9, 9, 11, 0.9)';
    ctx.fillRect(x + 4, y + TILE_SIZE - 17, TILE_SIZE - 8, 13);
    ctx.fillStyle = tint;
    ctx.font = label.length > 7 ? 'bold 8px monospace' : 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + TILE_SIZE / 2, y + TILE_SIZE - 7);
  }

  private renderCauldronOverlay(
    ctx: CanvasRenderingContext2D,
    t: TileState,
    x: number,
    y: number,
    nowSec: number
  ): void {
    if (t.potBurnt) {
      ctx.fillStyle = '#EF4444';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('BURNT!', x + TILE_SIZE / 2, y + 14);
      return;
    }
    if (t.potReady) {
      const pulse = 0.5 + 0.5 * Math.sin(nowSec * 6);
      ctx.fillStyle = pulse > 0.5 ? '#FACC15' : '#4ADE80';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('SOUP READY', x + TILE_SIZE / 2, y + 14);
      return;
    }
    if (t.potIngredients.length > 0) {
      ctx.fillStyle = 'rgba(9,9,11,0.85)';
      ctx.fillRect(x + 8, y + TILE_SIZE - 17, TILE_SIZE - 16, 13);
      ctx.fillStyle = '#FACC15';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      const hasP = t.potIngredients.includes('phoenix_chopped') ? 'P' : '_';
      const hasS = t.potIngredients.includes('shroom_chopped') ? 'S' : '_';
      ctx.fillText(`${hasP}+${hasS}`, x + TILE_SIZE / 2, y + TILE_SIZE - 7);
    }
  }

  private renderTileFire(
    ctx: CanvasRenderingContext2D,
    t: TileState,
    x: number,
    y: number,
    nowSec: number
  ): void {
    if (t.fireLevel <= 0) return;
    const flick = Math.sin(nowSec * 16 + t.col) * 4;
    ctx.fillStyle = 'rgba(239, 68, 68, 0.42)';
    ctx.beginPath();
    ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2, 24 + flick * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FACC15';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('FIRE!', x + TILE_SIZE / 2, y + TILE_SIZE / 2 + 4);
  }

  private renderBabyDragon(
    ctx: CanvasRenderingContext2D,
    engine: WyrmKebabEngine,
    nowSec: number
  ): void {
    const bd = engine.babyDragon;
    const x = GRID_OFFSET_X + bd.col * TILE_SIZE;
    const y = GRID_OFFSET_Y + bd.row * TILE_SIZE;
    const creatures = sharedWyrmSprites.assets.creatures;
    let col = 1;
    if (bd.sleepy) col = 0;
    else if (bd.breatheTimer > 0) col = 2;
    else if (bd.heat > 0.72) col = 3;

    sharedWyrmSprites.drawCell(ctx, creatures, col, 0, x + 2, y - 4, TILE_SIZE - 4, TILE_SIZE - 4);
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    if (bd.sleepy) {
      ctx.fillStyle = '#38BDF8';
      ctx.fillText('Zzz [B]', x + TILE_SIZE / 2, y + Math.sin(nowSec * 4) * 3);
    } else if (bd.heat > 0.72) {
      ctx.fillStyle = '#EF4444';
      ctx.fillText('HOT!', x + TILE_SIZE / 2, y);
    }
  }

  private renderGoblin(
    ctx: CanvasRenderingContext2D,
    gob: WyrmKebabEngine['goblins'][number],
    nowSec: number
  ): void {
    const creatures = sharedWyrmSprites.assets.creatures;
    let col = 0;
    if (gob.state === 'bonked') col = 3;
    else if (gob.stolenItem) col = 2;
    else col = Math.floor(gob.animTimer + nowSec) % 2 === 0 ? 0 : 1;

    const flipX = gob.vx < -5;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(gob.x, gob.y + 18, 15, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    sharedWyrmSprites.drawCell(ctx, creatures, col, 1, gob.x - 28, gob.y - 36, 56, 56, flipX);
  }

  private renderChef(
    ctx: CanvasRenderingContext2D,
    engine: WyrmKebabEngine,
    chef: ChefEntity,
    nowSec: number
  ): void {
    const sheet = sharedWyrmSprites.assets.chefs[chef.chefId];
    const isSoloActive =
      engine.mode === 'coop' &&
      !chef.isBot &&
      engine.chefs[engine.activeSoloChefIdx]?.id === chef.id;

    const ringColor =
      engine.mode === 'versus_2v2'
        ? chef.team === 'red'
          ? '#EF4444'
          : '#38BDF8'
        : PLAYER_COLORS[Math.max(0, chef.slotIndex)] || '#F59E0B';

    // Dash Ghost Afterimages
    for (const ghost of chef.dashGhosts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, ghost.alpha);
      sharedWyrmSprites.drawCell(
        ctx,
        sheet,
        ghost.col,
        ghost.row,
        ghost.x - 32,
        ghost.y - 44,
        64,
        64,
        ghost.flipX
      );
      ctx.restore();
    }

    // Ground Shadow & Halo Ring
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.beginPath();
    ctx.ellipse(chef.x, chef.y + 18, 18, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = ringColor;
    ctx.lineWidth = isSoloActive ? 3 : 2;
    ctx.beginPath();
    ctx.ellipse(
      chef.x,
      chef.y + 18,
      21 + (isSoloActive ? Math.sin(nowSec * 7) * 2 : 0),
      10,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();

    // Determine action-specific animation pose!
    let col = 0;
    let row = 0;
    let flipX = false;
    let bobOffsetY = 0;
    let swayOffsetX = 0;

    const moving = Math.hypot(chef.vx, chef.vy) > 12 || chef.dashTimer > 0;
    const stepCycle = Math.floor(chef.walkAnim) % 2;

    if (chef.workAnimTimer > 0) {
      if (chef.workAction === 'chop' || chef.workAction === 'bonk') {
        row = 0;
        col = 3;
        bobOffsetY = Math.sin(nowSec * 28) * 2;
      } else {
        // Non-chop actions stay on clean facing stance (NEVER hold a cleaver for Ayran/Wash/Poke!)
        if (chef.facingDir === 'up') {
          row = 1;
          col = 3;
        } else if (chef.facingDir === 'right' || chef.facingDir === 'left') {
          row = 1;
          col = 0;
          flipX = chef.facingDir === 'left';
        } else {
          row = 0;
          col = 0;
        }

        if (chef.workAction === 'churn') {
          bobOffsetY = -Math.abs(Math.sin(nowSec * 22)) * 5;
        } else if (chef.workAction === 'wash') {
          swayOffsetX = Math.sin(nowSec * 24) * 3.5;
        } else if (chef.workAction === 'shave') {
          swayOffsetX = Math.sin(nowSec * 18) * 2;
          bobOffsetY = Math.sin(nowSec * 18) * 2;
        } else if (chef.workAction === 'poke') {
          bobOffsetY = -Math.abs(Math.sin(nowSec * 14)) * 3;
        }
      }
    } else if (chef.facingDir === 'up') {
      row = 1;
      col = 3;
      if (moving) bobOffsetY = -Math.abs(Math.sin(chef.walkAnim)) * 3.5;
    } else if (chef.facingDir === 'right' || chef.facingDir === 'left') {
      row = 1;
      col = moving ? (stepCycle === 0 ? 1 : 2) : 0;
      flipX = chef.facingDir === 'left';
      if (moving) bobOffsetY = -Math.abs(Math.sin(chef.walkAnim)) * 3;
    } else {
      row = 0;
      col = moving ? (stepCycle === 0 ? 1 : 2) : 0;
      if (moving) bobOffsetY = -Math.abs(Math.sin(chef.walkAnim)) * 3;
    }

    if (chef.stunTimer > 0 && Math.floor(nowSec * 14) % 2 === 0) {
      ctx.globalAlpha = 0.6;
    }

    const drawX = chef.x - 32 + swayOffsetX;
    const drawY = chef.y - 44 + bobOffsetY;
    const drew = sharedWyrmSprites.drawCell(ctx, sheet, col, row, drawX, drawY, 64, 64, flipX);
    ctx.globalAlpha = 1;

    if (!drew) {
      ctx.fillStyle = ringColor;
      ctx.beginPath();
      ctx.arc(chef.x, chef.y, 16, 0, Math.PI * 2);
      ctx.fill();
    }

    // Action-specific visual overlays (slice ribbon for doner, bubbles for wash, plunge foam for churn, mist for spray)
    if (chef.workAnimTimer > 0) {
      const fx = chef.x + chef.facingX * 26;
      const fy = chef.y - 8 + chef.facingY * 18;
      if (chef.workAction === 'shave') {
        const slide = Math.sin(nowSec * 22) * 8;
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(fx - 4, fy - 12 + slide);
        ctx.lineTo(fx + 6, fy + 6 + slide);
        ctx.stroke();
      } else if (chef.workAction === 'wash') {
        ctx.strokeStyle = '#7DD3FC';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(fx + Math.sin(nowSec * 12) * 8, fy - 6 - ((nowSec * 20) % 12), 5, 0, Math.PI * 2);
        ctx.arc(fx - Math.cos(nowSec * 10) * 6, fy - 2 - ((nowSec * 16) % 10), 4, 0, Math.PI * 2);
        ctx.stroke();
      } else if (chef.workAction === 'churn') {
        const plunge = Math.sin(nowSec * 22) * 6;
        ctx.strokeStyle = '#92400E';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(fx, fy - 16 + plunge);
        ctx.lineTo(fx, fy + 4 + plunge);
        ctx.stroke();
        ctx.fillStyle = '#E0F2FE';
        ctx.beginPath();
        ctx.arc(fx - 7, fy - 6, 3.5, 0, Math.PI * 2);
        ctx.arc(fx + 8, fy - 8, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (chef.workAction === 'spray') {
        ctx.fillStyle = 'rgba(125, 211, 252, 0.38)';
        ctx.beginPath();
        ctx.moveTo(chef.x + chef.facingX * 14, chef.y - 10 + chef.facingY * 14);
        ctx.arc(
          chef.x + chef.facingX * 14,
          chef.y - 10 + chef.facingY * 14,
          44,
          Math.atan2(chef.facingY, chef.facingX) - 0.35,
          Math.atan2(chef.facingY, chef.facingX) + 0.35
        );
        ctx.closePath();
        ctx.fill();
      }
    }

    const tag = chef.isBot ? 'AI' : `P${chef.id + 1}`;
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = ringColor;
    ctx.fillText(tag, chef.x, chef.y - 46);

    if (chef.heldItem) {
      this.renderHoldableItem(
        ctx,
        chef.heldItem,
        chef.x + chef.facingX * 15,
        chef.y - 25 + chef.facingY * 8 + bobOffsetY,
        36
      );
    }
  }

  private drawDishSprite(ctx: CanvasRenderingContext2D, recipeId: RecipeId, dx: number, dy: number, size: number): void {
    const assets = sharedWyrmSprites.assets;
    if (recipeId === 'spicy_dragon_doner') {
      sharedWyrmSprites.drawCell(ctx, assets.ingredientsB, 2, 1, dx, dy, size, size);
      return;
    }
    const def = RECIPES[recipeId];
    sharedWyrmSprites.drawCell(ctx, assets.dishes, def.dishIconCol, def.dishIconRow, dx, dy, size, size);
  }

  private drawIngredientSprite(
    ctx: CanvasRenderingContext2D,
    ing: IngredientKind,
    cx: number,
    cy: number,
    size: number
  ): void {
    const assets = sharedWyrmSprites.assets;
    const dx = cx - size / 2;
    const dy = cy - size / 2;

    switch (ing) {
      case 'lavash':
        sharedWyrmSprites.drawCell(ctx, assets.ingredientsA, 0, 0, dx, dy, size, size);
        return;
      case 'dragon_shaved':
        sharedWyrmSprites.drawCell(ctx, assets.ingredientsA, 1, 0, dx, dy, size, size);
        return;
      case 'pepper_raw':
        sharedWyrmSprites.drawCell(ctx, assets.ingredientsA, 2, 0, dx, dy, size, size);
        return;
      case 'pepper_chopped':
        sharedWyrmSprites.drawCell(ctx, assets.ingredientsA, 3, 0, dx, dy, size, size);
        return;
      case 'manticore_raw':
        sharedWyrmSprites.drawCell(ctx, assets.ingredientsA, 0, 1, dx, dy, size, size);
        return;
      case 'manticore_minced':
        sharedWyrmSprites.drawCell(ctx, assets.ingredientsA, 1, 1, dx, dy, size, size);
        return;
      case 'manticore_cooked':
        sharedWyrmSprites.drawCell(ctx, assets.ingredientsA, 2, 1, dx, dy, size, size);
        return;
      case 'chimera_raw':
        sharedWyrmSprites.drawCell(ctx, assets.ingredientsA, 3, 1, dx, dy, size, size);
        return;
      case 'chimera_skewered':
        sharedWyrmSprites.drawCell(ctx, assets.ingredientsB, 0, 0, dx, dy, size, size);
        return;
      case 'chimera_cooked':
        sharedWyrmSprites.drawCell(ctx, assets.ingredientsB, 1, 0, dx, dy, size, size);
        return;
      case 'phoenix_raw':
        sharedWyrmSprites.drawCell(ctx, assets.ingredientsB, 2, 0, dx, dy, size, size);
        return;
      case 'phoenix_chopped':
        sharedWyrmSprites.drawCell(ctx, assets.ingredientsB, 3, 0, dx, dy, size, size);
        return;
      case 'shroom_raw':
        sharedWyrmSprites.drawCell(ctx, assets.ingredientsB, 0, 1, dx, dy, size, size);
        return;
      case 'shroom_chopped':
        sharedWyrmSprites.drawCell(ctx, assets.ingredientsB, 1, 1, dx, dy, size, size);
        return;
      case 'mana_ayran':
        sharedWyrmSprites.drawCell(ctx, assets.dishes, 0, 1, dx, dy, size, size);
        return;
      case 'burnt':
        sharedWyrmSprites.drawCell(ctx, assets.ingredientsB, 3, 1, dx, dy, size, size);
        return;
    }
  }

  private renderHoldableItem(
    ctx: CanvasRenderingContext2D,
    item: HoldableItem,
    cx: number,
    cy: number,
    size: number
  ): void {
    const assets = sharedWyrmSprites.assets;

    if (item.kind === 'extinguisher') {
      sharedWyrmSprites.drawCell(ctx, assets.dishes, 3, 1, cx - size / 2, cy - size / 2, size, size);
      return;
    }

    if (item.kind === 'plate') {
      // Unique Clean / Dirty Plate pixel sprite!
      sharedWyrmSprites.drawCell(
        ctx,
        assets.props,
        item.clean ? 0 : 1,
        0,
        cx - size * 0.52,
        cy - size * 0.52,
        size * 1.04,
        size * 1.04
      );
      if (!item.clean) return;

      if (item.finishedDish) {
        this.drawDishSprite(ctx, item.finishedDish, cx - size * 0.45, cy - size * 0.48, size * 0.9);
        return;
      }

      // Draw constituent ingredient sprites stacked on the plate
      item.ingredients.forEach((ing, idx) => {
        const bx = cx - (item.ingredients.length - 1) * 7 + idx * 14;
        this.drawIngredientSprite(ctx, ing, bx, cy - 2, size * 0.58);
      });
      return;
    }

    // Ingredient item -> 100% unique sprite!
    this.drawIngredientSprite(ctx, item.ingredient, cx, cy, size);

    const short = getIngredientShortLabel(item.ingredient);
    const col = getIngredientBadgeColor(item.ingredient);
    ctx.fillStyle = 'rgba(9, 9, 11, 0.86)';
    ctx.fillRect(cx - 17, cy + 10, 34, 11);
    ctx.fillStyle = col;
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(short, cx, cy + 18);
  }

  private renderTileActionHint(
    ctx: CanvasRenderingContext2D,
    engine: WyrmKebabEngine,
    chef: ChefEntity,
    t: TileState,
    rx: number,
    ry: number
  ): void {
    let hint = '';
    if (t.fireLevel > 0) hint = chef.heldItem?.kind === 'extinguisher' ? '[B] SPRAY' : 'NEEDS FLASK';
    else if ((t.type === 'portal_a' || t.type === 'portal_b') && chef.heldItem) hint = '[A] SEND ITEM';
    else if ((t.type === 'portal_a' || t.type === 'portal_b') && t.surfaceItem) hint = '[A] TAKE ITEM';
    else if (t.type === 'doner_spit' && !t.surfaceItem) hint = '[B] SHAVE';
    else if (t.type === 'chop' && t.surfaceItem?.kind === 'ingredient') hint = '[B] CHOP';
    else if (t.type === 'ayran_churn' && !t.surfaceItem) hint = '[B] CHURN';
    else if (t.type === 'dragon_hearth' && engine.babyDragon.sleepy) hint = '[B] WAKE';
    else if (t.type === 'sink') {
      const s = engine.getSinkState(t.col, t.row);
      if (s && s.dirtyCount > 0) hint = '[B] WASH';
      else if (chef.heldItem?.kind === 'plate' && !chef.heldItem.clean) hint = '[A] DROP';
      else if (s && s.cleanCount > 0) hint = '[A] PLATE';
    } else if ((t.type === 'serve' || t.type === 'serve_red' || t.type === 'serve_blue') && chef.heldItem) {
      hint = '[A] SERVE!';
    }
    if (!hint) return;
    ctx.fillStyle = 'rgba(9, 9, 11, 0.9)';
    ctx.fillRect(rx + 2, ry - 18, TILE_SIZE - 4, 15);
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 1;
    ctx.strokeRect(rx + 2, ry - 18, TILE_SIZE - 4, 15);
    ctx.fillStyle = '#FBBF24';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(hint, rx + TILE_SIZE / 2, ry - 7);
  }

  private renderHud(ctx: CanvasRenderingContext2D, engine: WyrmKebabEngine, nowSec: number): void {
    ctx.fillStyle = 'rgba(10, 9, 14, 0.92)';
    ctx.fillRect(0, 0, CANVAS_WIDTH, 60);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.4)';
    ctx.fillRect(0, 59, CANVAS_WIDTH, 2);

    if (engine.mode === 'coop') {
      engine.orders.slice(0, 5).forEach((ticket, i) => {
        this.drawOrderTicket(ctx, ticket, 12 + i * 168, 5, 160, 50);
      });

      ctx.textAlign = 'right';
      ctx.font = 'bold 11px monospace';
      ctx.fillStyle = '#A1A1AA';
      ctx.fillText(
        `${engine.stage.name} ${engine.rushHourActive ? '// RUSH!' : ''}`,
        CANVAS_WIDTH - 155,
        20
      );

      ctx.font = '900 24px monospace';
      ctx.fillStyle = '#FBBF24';
      ctx.fillText(`${engine.coopScore} PTS`, CANVAS_WIDTH - 155, 47);

      if (engine.streak >= 2) {
        ctx.fillStyle = '#4ADE80';
        ctx.font = 'bold 12px monospace';
        ctx.fillText(`${engine.streak}x STREAK`, CANVAS_WIDTH - 280, 47);
      }
    } else {
      const redOrders = engine.orders.filter((o) => o.team === 'red').slice(0, 3);
      const blueOrders = engine.orders.filter((o) => o.team === 'blue').slice(0, 3);
      redOrders.forEach((tkt, i) => this.drawOrderTicket(ctx, tkt, 10 + i * 148, 5, 142, 50, '#EF4444'));
      blueOrders.forEach((tkt, i) => this.drawOrderTicket(ctx, tkt, CANVAS_WIDTH - 152 - i * 148, 5, 142, 50, '#38BDF8'));

      ctx.textAlign = 'center';
      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = '#FCA5A5';
      ctx.fillText('RED GUILD', 505, 16);
      ctx.font = '900 24px monospace';
      ctx.fillStyle = '#EF4444';
      ctx.fillText(String(engine.redScore), 505, 46);

      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = '#7DD3FC';
      ctx.fillText('BLUE GUILD', 775, 16);
      ctx.font = '900 24px monospace';
      ctx.fillStyle = '#38BDF8';
      ctx.fillText(String(engine.blueScore), 775, 46);
    }

    const secs = Math.max(0, Math.ceil(engine.timeRemaining));
    const mm = Math.floor(secs / 60);
    const ss = String(secs % 60).padStart(2, '0');
    const boxX = engine.mode === 'coop' ? CANVAS_WIDTH - 128 : CANVAS_WIDTH / 2 - 57;
    const isLow = secs <= 20;
    ctx.fillStyle = isLow && Math.floor(nowSec * 4) % 2 === 0 ? '#7F1D1D' : '#18181B';
    ctx.fillRect(boxX, 8, 114, 44);
    ctx.strokeStyle = isLow ? '#EF4444' : '#F59E0B';
    ctx.lineWidth = 2;
    ctx.strokeRect(boxX, 8, 114, 44);

    ctx.textAlign = 'center';
    ctx.fillStyle = isLow ? '#FCA5A5' : '#FFFFFF';
    ctx.font = '900 24px monospace';
    ctx.fillText(`${mm}:${ss}`, boxX + 57, 39);
  }

  private drawOrderTicket(
    ctx: CanvasRenderingContext2D,
    ticket: OrderTicket,
    x: number,
    y: number,
    w: number,
    h: number,
    teamBorder?: string
  ): void {
    const def = RECIPES[ticket.recipeId];
    const ratio = Math.max(0, Math.min(1, ticket.timeLeft / ticket.maxTime));

    ctx.fillStyle = '#18141E';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = teamBorder || def.accentColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);

    this.drawDishSprite(ctx, ticket.recipeId, x + 4, y + 4, 36);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#F4F4F5';
    ctx.font = 'bold 10px monospace';
    ctx.fillText(def.shortName, x + 44, y + 16);

    ctx.fillStyle = '#A1A1AA';
    ctx.font = '9px monospace';
    const ingLine = def.requiredIngredients.map((i) => getIngredientShortLabel(i)).join('+');
    ctx.fillText(ingLine.slice(0, 16), x + 44, y + 30);

    const barColor = ratio > 0.5 ? '#4ADE80' : ratio > 0.25 ? '#FBBF24' : '#EF4444';
    ctx.fillStyle = '#27272A';
    ctx.fillRect(x + 4, y + h - 8, w - 8, 5);
    ctx.fillStyle = barColor;
    ctx.fillRect(x + 4, y + h - 8, (w - 8) * ratio, 5);
  }

  private drawMiniBar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    pct: number,
    color: string
  ): void {
    ctx.fillStyle = '#09090B';
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.max(2, Math.min(w, w * pct)), h);
  }

  public getRecipeTitle(rid: RecipeId): string {
    return RECIPES[rid].name;
  }
}
