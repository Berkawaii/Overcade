import {
  GAME_MODE_WYRM_KEBAB,
  type GamepadState,
} from '../../lib/binaryProtocol';
import { GameEngineBridge, useConsoleConnectionStore } from '../../lib/gameEngineBridge';
import {
  CHOP_TRANSFORMS,
  GRILL_TRANSFORMS,
  RECIPES,
  canAddIngredientToPlate,
  canPlaceDirectlyOnPlate,
  isCauldronIngredient,
  resolvePlateRecipe,
} from './recipes';
import {
  GRID_COLS,
  GRID_OFFSET_X,
  GRID_OFFSET_Y,
  GRID_ROWS,
  STAGES,
  TILE_SIZE,
} from './stages';
import {
  CHEF_ROSTER,
  type BabyDragonState,
  type ChefEntity,
  type ChefId,
  type FloatingText,
  type GameMode,
  type GameSnapshot,
  type GoblinEntity,
  type HoldableItem,
  type IngredientKind,
  type OrderTicket,
  type Particle,
  type PortalBeam,
  type RecipeId,
  type StageDef,
  type TeamId,
  type ThrownItem,
  type TileState,
  type TileType,
} from './types';
import { WyrmKebabAudio } from './WyrmKebabAudio';

export interface PlayerInputState {
  moveX: number;
  moveY: number;
  btnA: boolean;
  btnB: boolean;
  btnX: boolean;
  btnY: boolean;
  btnSwap: boolean;
}

interface SinkExtraState {
  dirtyCount: number;
  cleanCount: number;
}

const CHEF_RADIUS = 18;
const CHEF_SPEED = 248;
const DASH_SPEED = 560;
const DASH_DURATION = 0.16;
const DASH_COOLDOWN = 0.62;

export class WyrmKebabEngine {
  public stage: StageDef;
  public mode: GameMode;
  public phase: 'lobby' | 'countdown' | 'playing' | 'paused' | 'ended' = 'countdown';
  public grid: TileState[][] = [];
  public chefs: ChefEntity[] = [];
  public orders: OrderTicket[] = [];
  public thrownItems: ThrownItem[] = [];
  public portalBeams: PortalBeam[] = [];
  public goblins: GoblinEntity[] = [];
  public babyDragon: BabyDragonState = {
    present: false,
    col: 7,
    row: 2,
    sleepy: false,
    heat: 0.2,
    sleepTimer: 18,
    breatheTimer: 0,
  };
  public particles: Particle[] = [];
  public floatingTexts: FloatingText[] = [];

  public coopScore = 0;
  public redScore = 0;
  public blueScore = 0;
  public streak = 0;
  public ordersServed = 0;
  public ordersFailed = 0;

  public timeRemaining = 150;
  public countdownRemaining = 2.6;
  public rushHourActive = false;

  public bridgeExtended = true;
  public bridgeWarning = false;
  private bridgeCycleTimer = 0;

  public selectedChefs: [ChefId, ChefId, ChefId, ChefId] = ['demir', 'elara', 'grom', 'pip'];
  public activeSoloChefIdx = 0;

  private sinkStates = new Map<string, SinkExtraState>();
  private dirtyReturnTimers: Array<{ delay: number; team: TeamId }> = [];
  private nextEntityId = 1;
  private elapsedTime = 0;
  private orderSpawnTimer = 1.0;
  private goblinSpawnTimer = 14.0;
  private fireTickTimer = 0;
  private hostFeedbackTimer = 0;
  private lastCountdownInt = 3;
  private soundPlayedVictory = false;
  private ghostSpawnTimer = 0;

  private prevBtnA: boolean[] = [false, false, false, false];
  private prevBtnX: boolean[] = [false, false, false, false];
  private prevBtnY: boolean[] = [false, false, false, false];
  private prevBtnSwap: boolean[] = [false, false, false, false];
  private prevGlobalStart = false;

  private pressedKeys = new Set<string>();

  constructor(stageId = 'tavern_hearth', selectedChefs?: [ChefId, ChefId, ChefId, ChefId]) {
    if (selectedChefs) {
      this.selectedChefs = [...selectedChefs] as [ChefId, ChefId, ChefId, ChefId];
    }
    const found = STAGES.find((s) => s.id === stageId) || STAGES[0];
    this.stage = found;
    this.mode = found.mode;
    this.initStage(found);
  }

  public setKeyState(code: string, down: boolean): void {
    if (down) this.pressedKeys.add(code);
    else this.pressedKeys.delete(code);
  }

  public clearKeys(): void {
    this.pressedKeys.clear();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      WyrmKebabAudio.stopBgm();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      WyrmKebabAudio.startBgm(this.mode === 'versus_2v2' ? 'duel' : 'tavern');
    }
  }

  public initStage(stage: StageDef): void {
    this.stage = stage;
    this.mode = stage.mode;
    this.phase = 'countdown';
    this.countdownRemaining = 2.6;
    this.lastCountdownInt = 3;
    this.timeRemaining = stage.durationSec;
    this.coopScore = 0;
    this.redScore = 0;
    this.blueScore = 0;
    this.streak = 0;
    this.ordersServed = 0;
    this.ordersFailed = 0;
    this.rushHourActive = false;
    this.bridgeExtended = true;
    this.bridgeWarning = false;
    this.bridgeCycleTimer = 0;
    this.elapsedTime = 0;
    this.orderSpawnTimer = 0.6;
    this.goblinSpawnTimer = 11.0;
    this.dirtyReturnTimers = [];
    this.orders = [];
    this.thrownItems = [];
    this.portalBeams = [];
    this.goblins = [];
    this.particles = [];
    this.floatingTexts = [];
    this.sinkStates.clear();
    this.soundPlayedVictory = false;
    this.activeSoloChefIdx = 0;

    this.babyDragon = {
      present: stage.hasDragonHearth,
      col: 7,
      row: 2,
      sleepy: false,
      heat: 0.25,
      sleepTimer: 16,
      breatheTimer: 0,
    };

    const returnCoords: Array<{ col: number; row: number }> = [];
    this.grid = stage.layout.map((rowStr, row) =>
      rowStr.split('').map((ch, col) => {
        const type = this.charToTileType(ch);
        if (type === 'sink') {
          this.sinkStates.set(`${col},${row}`, { dirtyCount: 0, cleanCount: 0 });
        }
        if (type === 'plate_return') {
          returnCoords.push({ col, row });
        }
        if (type === 'dragon_hearth') {
          this.babyDragon.col = col;
          this.babyDragon.row = row;
          this.babyDragon.present = true;
        }
        const surfaceItem: HoldableItem | null = ch === 'X' ? { kind: 'extinguisher' } : null;

        return {
          col,
          row,
          type,
          surfaceItem,
          plateStackCount: 0,
          workProgress: 0,
          cookProgress: 0,
          potIngredients: [],
          potReady: false,
          potBurnt: false,
          fireLevel: 0,
          portalGroup: ch === 'p' || ch === 'q' ? 1 : 0,
          hasExtinguisherSpawn: ch === 'X',
        };
      })
    );

    // Pre-stock clean plates on plate_return stations
    if (this.mode === 'versus_2v2') {
      returnCoords.forEach((coord, idx) => {
        const tile = this.grid[coord.row][coord.col];
        if (idx === 0 || idx === 3) {
          tile.plateStackCount = 4;
          tile.surfaceItem = {
            kind: 'plate',
            clean: true,
            ingredients: [],
            finishedDish: null,
            burnt: false,
          };
        }
      });
    } else if (returnCoords.length > 0) {
      const cleanSlot = returnCoords[returnCoords.length - 1];
      const tile = this.grid[cleanSlot.row][cleanSlot.col];
      tile.plateStackCount = 4;
      tile.surfaceItem = {
        kind: 'plate',
        clean: true,
        ingredients: [],
        finishedDish: null,
        burnt: false,
      };
    }

    // Spawn Chefs onto guaranteed walkable floor tiles
    const connState = useConsoleConnectionStore.getState();
    const connectedCount = connState.connectedCount;
    const spawns = stage.spawns;
    this.chefs = [];

    if (this.mode === 'coop') {
      const totalChefs = Math.max(2, Math.min(4, connectedCount > 0 ? connectedCount : 2));
      for (let i = 0; i < totalChefs; i++) {
        const rawSp = spawns[i % spawns.length];
        const safe = this.findNearestWalkableTile(rawSp.col, rawSp.row);
        this.chefs.push(
          this.createChef(
            i,
            connectedCount <= 1 ? 0 : i,
            false,
            'coop',
            this.selectedChefs[i],
            safe.col,
            safe.row
          )
        );
      }
    } else {
      const isSolo = connectedCount <= 1 && !this.hasP2KeyboardActivity();
      const totalChefs = connectedCount >= 3 ? Math.min(4, connectedCount) : 2;
      for (let i = 0; i < totalChefs; i++) {
        const rawSp = spawns[i % spawns.length];
        const safe = this.findNearestWalkableTile(rawSp.col, rawSp.row);
        const team: TeamId = i % 2 === 0 ? 'red' : 'blue';
        const isBot = i === 1 && isSolo;
        this.chefs.push(
          this.createChef(i, isBot ? -1 : i, isBot, team, this.selectedChefs[i], safe.col, safe.row)
        );
      }
    }

    this.orders = [];
    if (this.mode === 'versus_2v2') {
      this.spawnOrder('red');
      this.spawnOrder('red');
      this.spawnOrder('blue');
      this.spawnOrder('blue');
    } else {
      this.spawnOrder('coop');
      this.spawnOrder('coop');
    }

    this.pushHostFeedback(0);
  }

  private findNearestWalkableTile(startCol: number, startRow: number): { col: number; row: number } {
    if (this.isTileWalkable(startCol, startRow)) {
      return { col: startCol, row: startRow };
    }
    const visited = new Set<string>();
    const queue: Array<{ col: number; row: number }> = [{ col: startCol, row: startRow }];
    visited.add(`${startCol},${startRow}`);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const [dc, dr] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nc = cur.col + dc;
        const nr = cur.row + dr;
        const key = `${nc},${nr}`;
        if (visited.has(key) || nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
        visited.add(key);
        if (this.isTileWalkable(nc, nr)) return { col: nc, row: nr };
        queue.push({ col: nc, row: nr });
      }
    }
    return { col: 3, row: 4 };
  }

  private createChef(
    id: number,
    slotIndex: number,
    isBot: boolean,
    team: TeamId,
    chefId: ChefId,
    col: number,
    row: number
  ): ChefEntity {
    return {
      id,
      slotIndex,
      isBot,
      team,
      chefId,
      x: GRID_OFFSET_X + (col + 0.5) * TILE_SIZE,
      y: GRID_OFFSET_Y + (row + 0.5) * TILE_SIZE,
      vx: 0,
      vy: 0,
      facingX: 0,
      facingY: 1,
      facingDir: 'down',
      walkAnim: 0,
      workAction: 'none',
      workAnimTimer: 0,
      dashTimer: 0,
      dashCooldown: 0,
      stunTimer: 0,
      heldItem: null,
      highlightTile: null,
      dashGhosts: [],
      botThinkTimer: 0,
    };
  }

  private charToTileType(ch: string): TileType {
    switch (ch) {
      case '#':
        return 'wall';
      case '~':
        return 'lava';
      case '=':
        return 'bridge';
      case 'C':
      case 'X':
        return 'counter';
      case 'D':
        return 'doner_spit';
      case 'G':
        return 'grill';
      case 'U':
        return 'cauldron';
      case 'K':
        return 'chop';
      case 'S':
        return 'sink';
      case 'R':
        return 'plate_return';
      case 'V':
        return 'serve';
      case '1':
        return 'serve_red';
      case '2':
        return 'serve_blue';
      case 'T':
        return 'trash';
      case 'Y':
        return 'ayran_churn';
      case 'P':
      case 'p':
        return 'portal_a';
      case 'Q':
      case 'q':
        return 'portal_b';
      case 'L':
        return 'crate_lavash';
      case 'B':
        return 'crate_pepper';
      case 'M':
        return 'crate_manticore';
      case 'H':
        return 'crate_chimera';
      case 'F':
        return 'crate_phoenix';
      case 'O':
        return 'crate_shroom';
      case 'W':
        return 'dragon_hearth';
      default:
        return 'floor';
    }
  }

  private hasP2KeyboardActivity(): boolean {
    return (
      this.pressedKeys.has('ArrowLeft') ||
      this.pressedKeys.has('ArrowRight') ||
      this.pressedKeys.has('ArrowUp') ||
      this.pressedKeys.has('ArrowDown') ||
      this.pressedKeys.has('KeyJ') ||
      this.pressedKeys.has('KeyK')
    );
  }

  private readPlayerInputs(): PlayerInputState[] {
    const bridge = GameEngineBridge.playersInput;
    const p2 = this.readP2KeyboardFallback();

    const startDown = bridge[0].buttons.START;
    if (startDown && !this.prevGlobalStart && (this.phase === 'playing' || this.phase === 'paused')) {
      this.togglePause();
    }
    this.prevGlobalStart = startDown;

    const connSlots = useConsoleConnectionStore.getState().connectedSlots;

    const readSlot = (slot: number): PlayerInputState => {
      const gp: GamepadState = bridge[slot] || bridge[0];
      let mx = Math.abs(gp.axes.leftX) > 0.14 ? gp.axes.leftX : 0;
      let my = Math.abs(gp.axes.leftY) > 0.14 ? gp.axes.leftY : 0;
      let btnA = gp.buttons.A;
      let btnB = gp.buttons.B;
      let btnX = gp.buttons.X;
      let btnY = gp.buttons.Y || gp.buttons.L1;
      let btnSwap = gp.buttons.R1 || gp.buttons.SELECT;

      if (slot === 0 && !connSlots[0]) {
        const keyX = (this.pressedKeys.has('KeyD') ? 1 : 0) - (this.pressedKeys.has('KeyA') ? 1 : 0);
        const keyY = (this.pressedKeys.has('KeyS') ? 1 : 0) - (this.pressedKeys.has('KeyW') ? 1 : 0);
        if (keyX !== 0 || keyY !== 0) {
          mx = keyX;
          my = keyY;
        }
        btnA = this.pressedKeys.has('Space') || this.pressedKeys.has('KeyE') || gp.buttons.A;
        btnB = this.pressedKeys.has('KeyF') || this.pressedKeys.has('ShiftLeft') || gp.buttons.B;
        btnX = this.pressedKeys.has('KeyR');
        btnY = this.pressedKeys.has('KeyQ');
        btnSwap = this.pressedKeys.has('Tab') || gp.buttons.SELECT;
      }

      if (slot === 1 && !connSlots[1]) {
        mx = p2.moveX;
        my = p2.moveY;
        btnA = p2.btnA;
        btnB = p2.btnB;
        btnX = p2.btnX;
        btnY = p2.btnY;
      }

      const mag = Math.hypot(mx, my);
      if (mag > 1) {
        mx /= mag;
        my /= mag;
      }
      return { moveX: mx, moveY: my, btnA, btnB, btnX, btnY, btnSwap };
    };

    return [readSlot(0), readSlot(1), readSlot(2), readSlot(3)];
  }

  private readP2KeyboardFallback(): PlayerInputState {
    const mx =
      (this.pressedKeys.has('ArrowRight') ? 1 : 0) - (this.pressedKeys.has('ArrowLeft') ? 1 : 0);
    const my =
      (this.pressedKeys.has('ArrowDown') ? 1 : 0) - (this.pressedKeys.has('ArrowUp') ? 1 : 0);
    return {
      moveX: mx,
      moveY: my,
      btnA: this.pressedKeys.has('KeyJ') || this.pressedKeys.has('Enter'),
      btnB: this.pressedKeys.has('KeyK'),
      btnX: this.pressedKeys.has('KeyL'),
      btnY: this.pressedKeys.has('ShiftRight') || this.pressedKeys.has('KeyU'),
      btnSwap: false,
    };
  }

  public step(dtRaw: number): void {
    const dt = Math.min(0.05, Math.max(0.001, dtRaw));
    const inputs = this.readPlayerInputs();

    if (this.phase === 'paused' || this.phase === 'lobby') {
      return;
    }

    if (this.phase === 'countdown') {
      this.countdownRemaining -= dt;
      const ceilSec = Math.max(0, Math.ceil(this.countdownRemaining));
      if (ceilSec < this.lastCountdownInt && ceilSec > 0) {
        this.lastCountdownInt = ceilSec;
        WyrmKebabAudio.playSfx('countdown');
      }
      if (this.countdownRemaining <= 0) {
        this.phase = 'playing';
        WyrmKebabAudio.playSfx('countdown_go');
        WyrmKebabAudio.startBgm(this.mode === 'versus_2v2' ? 'duel' : 'tavern');
      }
      return;
    }

    if (this.phase === 'ended') {
      this.updateParticles(dt);
      return;
    }

    this.elapsedTime += dt;
    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    if (this.timeRemaining <= 0) {
      this.phase = 'ended';
      WyrmKebabAudio.stopBgm();
      if (!this.soundPlayedVictory) {
        this.soundPlayedVictory = true;
        WyrmKebabAudio.playSfx('victory');
      }
      this.pushHostFeedback(0);
      return;
    }

    if (this.stage.hasRushHour && !this.rushHourActive && this.timeRemaining <= 45) {
      this.rushHourActive = true;
      this.spawnFloatingText(640, 140, 'RUSH HOUR!! 1.5X ORDERS!', '#FBBF24');
      WyrmKebabAudio.playSfx('dragon_roar');
    }

    if (this.mode === 'versus_2v2' && this.chefs[1]?.isBot && this.hasP2KeyboardActivity()) {
      this.chefs[1].isBot = false;
      this.chefs[1].slotIndex = 1;
      this.spawnFloatingText(this.chefs[1].x, this.chefs[1].y - 35, 'P2 JOINED!', '#38BDF8');
    }

    const connectedCount = useConsoleConnectionStore.getState().connectedCount;
    const isSoloCoop = this.mode === 'coop' && connectedCount <= 1 && !this.hasP2KeyboardActivity();

    if (isSoloCoop && inputs[0].btnSwap && !this.prevBtnSwap[0]) {
      this.activeSoloChefIdx = (this.activeSoloChefIdx + 1) % this.chefs.length;
      const activeChef = this.chefs[this.activeSoloChefIdx];
      this.spawnFloatingText(activeChef.x, activeChef.y - 36, 'SWAP!', '#38BDF8');
      WyrmKebabAudio.playSfx('pickup');
    }

    this.ghostSpawnTimer += dt;

    for (let i = 0; i < this.chefs.length; i++) {
      const chef = this.chefs[i];
      if (chef.isBot) {
        this.updateRivalBotChef(chef, dt);
        continue;
      }

      let inp: PlayerInputState;
      let edgeIdx: number;
      if (isSoloCoop) {
        if (i === this.activeSoloChefIdx) {
          inp = inputs[0];
          edgeIdx = 0;
        } else {
          inp = { moveX: 0, moveY: 0, btnA: false, btnB: false, btnX: false, btnY: false, btnSwap: false };
          edgeIdx = i;
        }
      } else {
        const slot = Math.max(0, Math.min(3, chef.slotIndex));
        inp = inputs[slot];
        edgeIdx = slot;
      }

      this.updateChef(chef, inp, dt, edgeIdx);
    }

    for (let s = 0; s < 4; s++) {
      this.prevBtnA[s] = inputs[s].btnA;
      this.prevBtnX[s] = inputs[s].btnX;
      this.prevBtnY[s] = inputs[s].btnY;
      this.prevBtnSwap[s] = inputs[s].btnSwap;
    }

    this.updateStationsAndCooking(dt);
    this.updateBabyDragon(dt);
    this.updateGoblins(dt);
    this.updateBridgeCycle(dt);
    this.updateThrownItems(dt);
    this.updateOrders(dt);
    this.updateDirtyReturns(dt);
    this.updateParticles(dt);

    this.hostFeedbackTimer += dt;
    if (this.hostFeedbackTimer >= 0.4) {
      this.hostFeedbackTimer = 0;
      this.pushHostFeedback(0);
    }
  }

  private pushHostFeedback(vibrateMs = 0, specificSlot?: number): void {
    const scorePct = Math.min(100, Math.round((Math.min(4, this.streak) / 4) * 100));
    const chefIdxMap: Record<ChefId, number> = { demir: 0, elara: 1, grom: 2, pip: 3 };
    const connected = useConsoleConnectionStore.getState().connectedSlots;

    const slots = specificSlot !== undefined ? [specificSlot] : [0, 1, 2, 3];
    for (const s of slots) {
      if (!connected[s]) continue;
      const chefId = this.selectedChefs[s] || 'demir';
      GameEngineBridge.sendFeedbackToController(
        s,
        Math.max(10, Math.round((this.timeRemaining / this.stage.durationSec) * 100)),
        vibrateMs,
        scorePct,
        GAME_MODE_WYRM_KEBAB,
        chefIdxMap[chefId] ?? 0,
        this.ordersServed + 1
      );
    }
  }

  private updateChef(
    chef: ChefEntity,
    inp: PlayerInputState,
    dt: number,
    edgeIdx: number
  ): void {
    if (chef.dashCooldown > 0) chef.dashCooldown = Math.max(0, chef.dashCooldown - dt);
    if (chef.workAnimTimer > 0) {
      chef.workAnimTimer = Math.max(0, chef.workAnimTimer - dt);
      if (chef.workAnimTimer === 0) {
        chef.workAction = 'none';
      }
    }

    // Fade dash ghosts smoothly
    for (let g = chef.dashGhosts.length - 1; g >= 0; g--) {
      chef.dashGhosts[g].alpha -= dt * 3.8;
      if (chef.dashGhosts[g].alpha <= 0) chef.dashGhosts.splice(g, 1);
    }

    if (chef.stunTimer > 0) {
      chef.stunTimer = Math.max(0, chef.stunTimer - dt);
      chef.vx *= 0.85;
      chef.vy *= 0.85;
      return;
    }

    const inputMag = Math.hypot(inp.moveX, inp.moveY);
    if (inputMag > 0.14) {
      chef.facingX = inp.moveX / inputMag;
      chef.facingY = inp.moveY / inputMag;
      if (Math.abs(chef.facingX) > Math.abs(chef.facingY) * 1.1) {
        chef.facingDir = chef.facingX >= 0 ? 'right' : 'left';
      } else {
        chef.facingDir = chef.facingY >= 0 ? 'down' : 'up';
      }
      chef.walkAnim += dt * 11;
    }

    const yEdge = inp.btnY && !this.prevBtnY[edgeIdx];
    if (yEdge && chef.dashCooldown <= 0 && chef.dashTimer <= 0) {
      chef.dashTimer = DASH_DURATION;
      chef.dashCooldown = DASH_COOLDOWN;
      WyrmKebabAudio.playSfx('dash');
      this.spawnBurst(chef.x, chef.y + 14, '#FBBF24', 7);
    }

    let speed = CHEF_SPEED;
    let moveX = inp.moveX;
    let moveY = inp.moveY;
    if (chef.dashTimer > 0) {
      chef.dashTimer = Math.max(0, chef.dashTimer - dt);
      speed = DASH_SPEED;
      moveX = chef.facingX;
      moveY = chef.facingY;
      this.checkDashHits(chef);
      if (Math.random() < 0.75) {
        const frameRow = chef.facingDir === 'right' || chef.facingDir === 'left' || chef.facingDir === 'up' ? 1 : 0;
        const frameCol = chef.facingDir === 'up' ? 3 : 1;
        chef.dashGhosts.push({
          x: chef.x,
          y: chef.y,
          alpha: 0.45,
          col: frameCol,
          row: frameRow,
          flipX: chef.facingDir === 'left',
        });
      }
    }

    const prevX = chef.x;
    const prevY = chef.y;
    this.moveChefWithCollision(chef, moveX * speed * dt, moveY * speed * dt);
    chef.vx = (chef.x - prevX) / dt;
    chef.vy = (chef.y - prevY) / dt;

    if (Math.hypot(chef.vx, chef.vy) > 40 && Math.random() < 0.16) {
      this.particles.push({
        x: chef.x + (Math.random() - 0.5) * 10,
        y: chef.y + 16,
        vx: -chef.vx * 0.08,
        vy: -12,
        size: 3,
        color: 'rgba(212, 212, 216, 0.45)',
        life: 0.25,
        maxLife: 0.25,
      });
    }

    // Portals NEVER teleport chefs! Chefs highlight the portal in front and send items/plates through it.
    chef.highlightTile = this.findTargetTile(chef);

    const aEdge = inp.btnA && !this.prevBtnA[edgeIdx];
    if (aEdge) {
      this.handleGrabOrDrop(chef);
    }

    if (inp.btnB) {
      this.handleWorkAction(chef, dt);
    }

    const xEdge = inp.btnX && !this.prevBtnX[edgeIdx];
    if (xEdge && chef.heldItem) {
      this.handleThrow(chef);
    }
  }

  private isTileWalkable(col: number, row: number): boolean {
    const t = this.getTile(col, row);
    if (!t) return false;
    if (t.type === 'floor') return true;
    if (t.type === 'bridge') return this.bridgeExtended;
    // Portals ('portal_a' / 'portal_b') are transfer pedestals: items only, never chefs!
    return false;
  }

  private moveChefWithCollision(chef: ChefEntity, dx: number, dy: number): void {
    const minX = GRID_OFFSET_X + CHEF_RADIUS;
    const maxX = GRID_OFFSET_X + GRID_COLS * TILE_SIZE - CHEF_RADIUS;
    const minY = GRID_OFFSET_Y + CHEF_RADIUS;
    const maxY = GRID_OFFSET_Y + GRID_ROWS * TILE_SIZE - CHEF_RADIUS;

    const nextX = Math.max(minX, Math.min(maxX, chef.x + dx));
    if (!this.collidesSolid(nextX, chef.y)) {
      chef.x = nextX;
    }
    const nextY = Math.max(minY, Math.min(maxY, chef.y + dy));
    if (!this.collidesSolid(chef.x, nextY)) {
      chef.y = nextY;
    }

    // If standing on retracted drawbridge -> safe respawn!
    const col = Math.floor((chef.x - GRID_OFFSET_X) / TILE_SIZE);
    const row = Math.floor((chef.y - GRID_OFFSET_Y) / TILE_SIZE);
    const onTile = this.getTile(col, row);
    if (onTile && (onTile.type === 'lava' || (onTile.type === 'bridge' && !this.bridgeExtended))) {
      chef.stunTimer = 0.9;
      chef.heldItem = null;
      const safe = this.findNearestWalkableTile(col <= 7 ? 4 : 11, row);
      chef.x = GRID_OFFSET_X + (safe.col + 0.5) * TILE_SIZE;
      chef.y = GRID_OFFSET_Y + (safe.row + 0.5) * TILE_SIZE;
      this.spawnBurst(chef.x, chef.y, '#EF4444', 14, true);
      this.spawnFloatingText(chef.x, chef.y - 30, 'FELL IN LAVA!', '#EF4444');
      WyrmKebabAudio.playSfx('order_fail');
    }
  }

  private collidesSolid(px: number, py: number): boolean {
    const offsets = [
      [-CHEF_RADIUS, -CHEF_RADIUS],
      [CHEF_RADIUS, -CHEF_RADIUS],
      [-CHEF_RADIUS, CHEF_RADIUS],
      [CHEF_RADIUS, CHEF_RADIUS],
    ];
    for (const [ox, oy] of offsets) {
      const col = Math.floor((px + ox - GRID_OFFSET_X) / TILE_SIZE);
      const row = Math.floor((py + oy - GRID_OFFSET_Y) / TILE_SIZE);
      if (!this.isTileWalkable(col, row)) return true;
    }
    return false;
  }

  private findTargetTile(chef: ChefEntity): { col: number; row: number } | null {
    const probeX = chef.x + chef.facingX * (TILE_SIZE * 0.68);
    const probeY = chef.y + chef.facingY * (TILE_SIZE * 0.68);
    const col = Math.floor((probeX - GRID_OFFSET_X) / TILE_SIZE);
    const row = Math.floor((probeY - GRID_OFFSET_Y) / TILE_SIZE);
    const t = this.getTile(col, row);
    if (!t || t.type === 'wall' || t.type === 'lava') {
      const cardCol = Math.floor((chef.x - GRID_OFFSET_X) / TILE_SIZE) + Math.round(chef.facingX);
      const cardRow = Math.floor((chef.y - GRID_OFFSET_Y) / TILE_SIZE) + Math.round(chef.facingY);
      const fallback = this.getTile(cardCol, cardRow);
      if (fallback && fallback.type !== 'wall' && fallback.type !== 'lava') {
        return { col: cardCol, row: cardRow };
      }
      return null;
    }
    return { col, row };
  }

  public getTile(col: number, row: number): TileState | null {
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return null;
    return this.grid[row][col];
  }

  private findPairedPortal(src: TileState): TileState | null {
    const targetType: TileType = src.type === 'portal_a' ? 'portal_b' : 'portal_a';
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const t = this.grid[r][c];
        if (t.type === targetType && t.portalGroup === src.portalGroup) {
          return t;
        }
      }
    }
    return null;
  }

  private warpItemThroughPortal(src: TileState, item: HoldableItem, fromTeam: TeamId): boolean {
    const dst = this.findPairedPortal(src);
    if (!dst) return false;

    const sx = GRID_OFFSET_X + (src.col + 0.5) * TILE_SIZE;
    const sy = GRID_OFFSET_Y + (src.row + 0.5) * TILE_SIZE;
    const dx = GRID_OFFSET_X + (dst.col + 0.5) * TILE_SIZE;
    const dy = GRID_OFFSET_Y + (dst.row + 0.5) * TILE_SIZE;

    this.portalBeams.push({
      x1: sx,
      y1: sy,
      x2: dx,
      y2: dy,
      color: src.portalGroup === 0 ? '#38BDF8' : '#C084FC',
      life: 0.45,
      maxLife: 0.45,
    });
    this.spawnBurst(sx, sy, '#38BDF8', 10, true);
    this.spawnBurst(dx, dy, '#A855F7', 12, true);
    WyrmKebabAudio.playSfx('portal');

    // Place right onto empty receiving portal surface, or eject toward receiving wing's center!
    if (!dst.surfaceItem) {
      dst.surfaceItem = item;
      return true;
    }

    const dirX = dst.col >= GRID_COLS / 2 ? 1 : -1;
    this.thrownItems.push({
      id: this.nextEntityId++,
      item,
      fromTeam,
      throwerChefId: -1,
      age: 0.4,
      x: dx + dirX * 26,
      y: dy,
      lastSafeX: dx + dirX * 26,
      lastSafeY: dy,
      vx: dirX * 190,
      vy: 0,
      z: 24,
      vz: 110,
      portalCooldown: 0.9,
    });
    return true;
  }

  private handleGrabOrDrop(chef: ChefEntity): void {
    const tgt = chef.highlightTile ? this.getTile(chef.highlightTile.col, chef.highlightTile.row) : null;

    if (!tgt) {
      const curCol = Math.floor((chef.x - GRID_OFFSET_X) / TILE_SIZE);
      const curRow = Math.floor((chef.y - GRID_OFFSET_Y) / TILE_SIZE);
      const curTile = this.getTile(curCol, curRow);
      if (curTile && curTile.type === 'floor' && !curTile.surfaceItem && chef.heldItem) {
        curTile.surfaceItem = chef.heldItem;
        chef.heldItem = null;
        WyrmKebabAudio.playSfx('drop');
      }
      return;
    }

    // 0. Item Transfer Portal (items only!)
    if (tgt.type === 'portal_a' || tgt.type === 'portal_b') {
      if (chef.heldItem) {
        if (this.warpItemThroughPortal(tgt, chef.heldItem, chef.team)) {
          chef.heldItem = null;
          return;
        }
      } else if (tgt.surfaceItem) {
        chef.heldItem = tgt.surfaceItem;
        tgt.surfaceItem = null;
        WyrmKebabAudio.playSfx('pickup');
        return;
      }
      return;
    }

    // 1. Serving Windows
    if (tgt.type === 'serve' || tgt.type === 'serve_red' || tgt.type === 'serve_blue') {
      const teamOk =
        tgt.type === 'serve' ||
        (tgt.type === 'serve_red' && chef.team === 'red') ||
        (tgt.type === 'serve_blue' && chef.team === 'blue');
      if (!teamOk) {
        this.spawnFloatingText(chef.x, chef.y - 30, 'WRONG WINDOW!', '#EF4444');
        WyrmKebabAudio.playSfx('order_fail');
        return;
      }
      this.tryServeDish(chef, tgt);
      return;
    }

    // 2. Trash Bin
    if (tgt.type === 'trash' && chef.heldItem) {
      if (chef.heldItem.kind === 'extinguisher') {
        this.spawnFloatingText(chef.x, chef.y - 26, 'KEEP FLASK!', '#38BDF8');
        return;
      }
      if (chef.heldItem.kind === 'plate') {
        chef.heldItem = {
          kind: 'plate',
          clean: chef.heldItem.clean,
          ingredients: [],
          finishedDish: null,
          burnt: false,
        };
      } else {
        chef.heldItem = null;
      }
      this.spawnBurst(
        GRID_OFFSET_X + (tgt.col + 0.5) * TILE_SIZE,
        GRID_OFFSET_Y + (tgt.row + 0.5) * TILE_SIZE,
        '#71717A',
        8
      );
      WyrmKebabAudio.playSfx('drop');
      return;
    }

    // 3. Sink
    if (tgt.type === 'sink') {
      const sink = this.sinkStates.get(`${tgt.col},${tgt.row}`) || { dirtyCount: 0, cleanCount: 0 };
      if (chef.heldItem?.kind === 'plate' && !chef.heldItem.clean) {
        sink.dirtyCount += 1;
        this.sinkStates.set(`${tgt.col},${tgt.row}`, sink);
        chef.heldItem = null;
        WyrmKebabAudio.playSfx('wash');
        return;
      }
      if (!chef.heldItem && sink.cleanCount > 0) {
        sink.cleanCount -= 1;
        this.sinkStates.set(`${tgt.col},${tgt.row}`, sink);
        chef.heldItem = {
          kind: 'plate',
          clean: true,
          ingredients: [],
          finishedDish: null,
          burnt: false,
        };
        WyrmKebabAudio.playSfx('pickup');
        return;
      }
      return;
    }

    // 4. Phoenix Cauldron
    if (tgt.type === 'cauldron') {
      if (chef.heldItem?.kind === 'ingredient' && isCauldronIngredient(chef.heldItem.ingredient)) {
        if (!tgt.potBurnt && tgt.potIngredients.length < 3 && !tgt.potIngredients.includes(chef.heldItem.ingredient)) {
          tgt.potIngredients.push(chef.heldItem.ingredient);
          chef.heldItem = null;
          WyrmKebabAudio.playSfx('drop');
          this.spawnBurst(
            GRID_OFFSET_X + (tgt.col + 0.5) * TILE_SIZE,
            GRID_OFFSET_Y + (tgt.row + 0.5) * TILE_SIZE,
            '#FBBF24',
            8
          );
          return;
        }
      }
      if (
        chef.heldItem?.kind === 'plate' &&
        chef.heldItem.clean &&
        chef.heldItem.ingredients.length === 0 &&
        tgt.potReady &&
        !tgt.potBurnt
      ) {
        chef.heldItem.ingredients = ['phoenix_chopped', 'shroom_chopped'];
        chef.heldItem.finishedDish = 'phoenix_soup';
        tgt.potIngredients = [];
        tgt.potReady = false;
        tgt.cookProgress = 0;
        WyrmKebabAudio.playSfx('pickup');
        return;
      }
      return;
    }

    // 5. Mangal Grill
    if (tgt.type === 'grill') {
      if (
        chef.heldItem?.kind === 'ingredient' &&
        !tgt.surfaceItem &&
        GRILL_TRANSFORMS[chef.heldItem.ingredient]
      ) {
        tgt.surfaceItem = chef.heldItem;
        tgt.cookProgress = 0;
        chef.heldItem = null;
        WyrmKebabAudio.playSfx('drop');
        return;
      }
      if (
        chef.heldItem?.kind === 'plate' &&
        chef.heldItem.clean &&
        tgt.surfaceItem?.kind === 'ingredient' &&
        canPlaceDirectlyOnPlate(tgt.surfaceItem.ingredient) &&
        canAddIngredientToPlate(chef.heldItem.ingredients, tgt.surfaceItem.ingredient, chef.heldItem.finishedDish)
      ) {
        chef.heldItem.ingredients.push(tgt.surfaceItem.ingredient);
        chef.heldItem.finishedDish = resolvePlateRecipe(chef.heldItem.ingredients);
        tgt.surfaceItem = null;
        tgt.cookProgress = 0;
        WyrmKebabAudio.playSfx('pickup');
        return;
      }
      if (!chef.heldItem && tgt.surfaceItem) {
        chef.heldItem = tgt.surfaceItem;
        tgt.surfaceItem = null;
        tgt.cookProgress = 0;
        WyrmKebabAudio.playSfx('pickup');
        return;
      }
      return;
    }

    // 6. Ingredient Crates
    const crateIngredient = this.getCrateIngredient(tgt.type);
    if (crateIngredient) {
      if (!chef.heldItem) {
        chef.heldItem = { kind: 'ingredient', ingredient: crateIngredient };
        WyrmKebabAudio.playSfx('pickup');
      }
      return;
    }

    // 7. Plate Return Rack
    if (tgt.type === 'plate_return') {
      if (!chef.heldItem && tgt.surfaceItem) {
        chef.heldItem = tgt.surfaceItem;
        if (tgt.plateStackCount > 1) {
          tgt.plateStackCount -= 1;
          tgt.surfaceItem = {
            kind: 'plate',
            clean: tgt.surfaceItem.kind === 'plate' ? tgt.surfaceItem.clean : false,
            ingredients: [],
            finishedDish: null,
            burnt: false,
          };
        } else {
          tgt.plateStackCount = 0;
          tgt.surfaceItem = null;
        }
        WyrmKebabAudio.playSfx('pickup');
      }
      return;
    }

    // 8. Plate + Ingredient Combination on counters / stations
    if (chef.heldItem && tgt.surfaceItem) {
      if (
        chef.heldItem.kind === 'ingredient' &&
        tgt.surfaceItem.kind === 'plate' &&
        tgt.surfaceItem.clean &&
        !tgt.surfaceItem.burnt &&
        canPlaceDirectlyOnPlate(chef.heldItem.ingredient) &&
        canAddIngredientToPlate(tgt.surfaceItem.ingredients, chef.heldItem.ingredient, tgt.surfaceItem.finishedDish)
      ) {
        tgt.surfaceItem.ingredients.push(chef.heldItem.ingredient);
        tgt.surfaceItem.finishedDish = resolvePlateRecipe(tgt.surfaceItem.ingredients);
        chef.heldItem = null;
        WyrmKebabAudio.playPlateStackPop(
          tgt.surfaceItem.ingredients.length,
          Boolean(tgt.surfaceItem.finishedDish)
        );
        return;
      }
      if (
        chef.heldItem.kind === 'plate' &&
        chef.heldItem.clean &&
        !chef.heldItem.burnt &&
        tgt.surfaceItem.kind === 'ingredient' &&
        canPlaceDirectlyOnPlate(tgt.surfaceItem.ingredient) &&
        canAddIngredientToPlate(chef.heldItem.ingredients, tgt.surfaceItem.ingredient, chef.heldItem.finishedDish)
      ) {
        chef.heldItem.ingredients.push(tgt.surfaceItem.ingredient);
        chef.heldItem.finishedDish = resolvePlateRecipe(chef.heldItem.ingredients);
        tgt.surfaceItem = null;
        tgt.workProgress = 0;
        WyrmKebabAudio.playPlateStackPop(
          chef.heldItem.ingredients.length,
          Boolean(chef.heldItem.finishedDish)
        );
        return;
      }
    }

    // 9. Standard Surface Swap / Drop / Pickup
    if (
      tgt.type === 'counter' ||
      tgt.type === 'chop' ||
      tgt.type === 'doner_spit' ||
      tgt.type === 'ayran_churn' ||
      tgt.type === 'floor' ||
      tgt.type === 'bridge'
    ) {
      if (!chef.heldItem && tgt.surfaceItem) {
        chef.heldItem = tgt.surfaceItem;
        tgt.surfaceItem = null;
        tgt.workProgress = 0;
        WyrmKebabAudio.playSfx('pickup');
      } else if (chef.heldItem && !tgt.surfaceItem) {
        if (tgt.type === 'doner_spit' || tgt.type === 'ayran_churn') return;
        tgt.surfaceItem = chef.heldItem;
        tgt.workProgress = 0;
        chef.heldItem = null;
        WyrmKebabAudio.playSfx('drop');
      }
    }
  }

  private getCrateIngredient(type: TileType): IngredientKind | null {
    switch (type) {
      case 'crate_lavash':
        return 'lavash';
      case 'crate_pepper':
        return 'pepper_raw';
      case 'crate_manticore':
        return 'manticore_raw';
      case 'crate_chimera':
        return 'chimera_raw';
      case 'crate_phoenix':
        return 'phoenix_raw';
      case 'crate_shroom':
        return 'shroom_raw';
      default:
        return null;
    }
  }

  private handleWorkAction(chef: ChefEntity, dt: number): void {
    // 1. Frost Extinguisher Spray
    if (chef.heldItem?.kind === 'extinguisher') {
      chef.workAction = 'spray';
      chef.workAnimTimer = 0.2;
      const fx = chef.x + chef.facingX * 48;
      const fy = chef.y + chef.facingY * 48;
      if (Math.random() < 0.55) {
        this.spawnBurst(fx, fy, '#7DD3FC', 2, true);
      }
      WyrmKebabAudio.playSfx('frost');
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const baseCol = Math.floor((fx - GRID_OFFSET_X) / TILE_SIZE) + dc;
          const baseRow = Math.floor((fy - GRID_OFFSET_Y) / TILE_SIZE) + dr;
          const t = this.getTile(baseCol, baseRow);
          if (t && t.fireLevel > 0) {
            t.fireLevel = Math.max(0, t.fireLevel - dt * 1.4);
          }
        }
      }
      return;
    }

    // 2. Bonk nearby Goblin
    for (const gob of this.goblins) {
      if (gob.state === 'bonked') continue;
      if (Math.hypot(gob.x - chef.x, gob.y - chef.y) < 62) {
        this.bonkGoblin(gob);
        chef.workAction = 'bonk';
        chef.workAnimTimer = 0.25;
        return;
      }
    }

    const tgt = chef.highlightTile ? this.getTile(chef.highlightTile.col, chef.highlightTile.row) : null;
    if (!tgt) return;

    const dragonSpeedMult =
      this.babyDragon.present && this.babyDragon.sleepy ? 0.55 : this.babyDragon.present ? 1.25 : 1.0;

    // 3. Poke Baby Wyrm Hearth (NO knife!)
    if (tgt.type === 'dragon_hearth' && this.babyDragon.present) {
      chef.workAction = 'poke';
      chef.workAnimTimer = 0.22;
      if (this.babyDragon.sleepy) {
        this.babyDragon.sleepy = false;
        this.babyDragon.sleepTimer = 20;
        this.babyDragon.heat = Math.min(0.85, this.babyDragon.heat + 0.18);
        this.spawnFloatingText(
          GRID_OFFSET_X + (tgt.col + 0.5) * TILE_SIZE,
          GRID_OFFSET_Y + tgt.row * TILE_SIZE,
          'WYRM AWAKE! +FIRE',
          '#FBBF24'
        );
        WyrmKebabAudio.playSfx('dragon_wake');
      } else {
        this.babyDragon.heat = Math.min(1.0, this.babyDragon.heat + dt * 0.45);
      }
      return;
    }

    // 4. Shave Dragon Doner at Spit
    if (tgt.type === 'doner_spit' && !tgt.surfaceItem) {
      chef.workAction = 'shave';
      chef.workAnimTimer = 0.22;
      const prevStep = Math.floor(tgt.workProgress * 5);
      tgt.workProgress += dt * 0.9 * dragonSpeedMult;
      const nextStep = Math.floor(tgt.workProgress * 5);
      if (nextStep > prevStep || prevStep === 0) {
        WyrmKebabAudio.playHyperWorkTick('shave', tgt.workProgress);
      }
      if (Math.random() < 0.28) {
        this.spawnBurst(
          GRID_OFFSET_X + (tgt.col + 0.5) * TILE_SIZE,
          GRID_OFFSET_Y + (tgt.row + 0.55) * TILE_SIZE,
          '#FB923C',
          2
        );
      }
      if (tgt.workProgress >= 1) {
        tgt.workProgress = 0;
        tgt.surfaceItem = { kind: 'ingredient', ingredient: 'dragon_shaved' };
        this.spawnBurst(
          GRID_OFFSET_X + (tgt.col + 0.5) * TILE_SIZE,
          GRID_OFFSET_Y + (tgt.row + 0.5) * TILE_SIZE,
          '#FB923C',
          10
        );
        WyrmKebabAudio.playHyperPopComplete();
      }
      return;
    }

    // 5. Chop on Butcher Block (cleaver chop!)
    if (tgt.type === 'chop' && tgt.surfaceItem?.kind === 'ingredient') {
      const nextIng = CHOP_TRANSFORMS[tgt.surfaceItem.ingredient];
      if (!nextIng) return;
      chef.workAction = 'chop';
      chef.workAnimTimer = 0.22;
      const prevStep = Math.floor(tgt.workProgress * 5);
      tgt.workProgress += dt * 0.95;
      const nextStep = Math.floor(tgt.workProgress * 5);
      if (nextStep > prevStep || prevStep === 0) {
        WyrmKebabAudio.playHyperWorkTick('chop', tgt.workProgress);
      }
      if (Math.random() < 0.25) {
        this.spawnBurst(
          GRID_OFFSET_X + (tgt.col + 0.5) * TILE_SIZE,
          GRID_OFFSET_Y + (tgt.row + 0.5) * TILE_SIZE,
          '#FDE68A',
          2
        );
      }
      if (tgt.workProgress >= 1) {
        tgt.workProgress = 0;
        tgt.surfaceItem = { kind: 'ingredient', ingredient: nextIng };
        WyrmKebabAudio.playHyperPopComplete();
      }
      return;
    }

    // 6. Wash Dishes in Sink (bubbles, NO knife!)
    if (tgt.type === 'sink') {
      const sink = this.sinkStates.get(`${tgt.col},${tgt.row}`);
      if (sink && sink.dirtyCount > 0) {
        chef.workAction = 'wash';
        chef.workAnimTimer = 0.22;
        const prevStep = Math.floor(tgt.workProgress * 5);
        tgt.workProgress += dt * 0.85;
        const nextStep = Math.floor(tgt.workProgress * 5);
        if (nextStep > prevStep || prevStep === 0) {
          WyrmKebabAudio.playHyperWorkTick('wash', tgt.workProgress);
        }
        if (Math.random() < 0.25) {
          this.spawnBurst(
            GRID_OFFSET_X + (tgt.col + 0.5) * TILE_SIZE,
            GRID_OFFSET_Y + (tgt.row + 0.45) * TILE_SIZE,
            '#38BDF8',
            3
          );
        }
        if (tgt.workProgress >= 1) {
          tgt.workProgress = 0;
          sink.dirtyCount -= 1;
          sink.cleanCount += 1;
          WyrmKebabAudio.playHyperPopComplete();
        }
      }
      return;
    }

    // 7. Churn Mana Ayran (plunge churn, NO knife!)
    if (tgt.type === 'ayran_churn' && !tgt.surfaceItem) {
      chef.workAction = 'churn';
      chef.workAnimTimer = 0.22;
      const prevStep = Math.floor(tgt.workProgress * 5);
      tgt.workProgress += dt * 0.95;
      const nextStep = Math.floor(tgt.workProgress * 5);
      if (nextStep > prevStep || prevStep === 0) {
        WyrmKebabAudio.playHyperWorkTick('churn', tgt.workProgress);
      }
      if (Math.random() < 0.25) {
        this.spawnBurst(
          GRID_OFFSET_X + (tgt.col + 0.5) * TILE_SIZE,
          GRID_OFFSET_Y + (tgt.row + 0.4) * TILE_SIZE,
          '#E0F2FE',
          3
        );
      }
      if (tgt.workProgress >= 1) {
        tgt.workProgress = 0;
        tgt.surfaceItem = { kind: 'ingredient', ingredient: 'mana_ayran' };
        this.spawnBurst(
          GRID_OFFSET_X + (tgt.col + 0.5) * TILE_SIZE,
          GRID_OFFSET_Y + (tgt.row + 0.5) * TILE_SIZE,
          '#7DD3FC',
          10
        );
        WyrmKebabAudio.playHyperPopComplete();
      }
    }
  }

  private handleThrow(chef: ChefEntity): void {
    const item = chef.heldItem;
    if (!item) return;
    chef.heldItem = null;
    WyrmKebabAudio.playSfx('throw');

    const startX = chef.x + chef.facingX * 26;
    const startY = chef.y + chef.facingY * 26;
    this.thrownItems.push({
      id: this.nextEntityId++,
      item,
      fromTeam: chef.team,
      throwerChefId: chef.id,
      age: 0,
      x: startX,
      y: startY,
      lastSafeX: startX,
      lastSafeY: startY,
      vx: chef.facingX * 440,
      vy: chef.facingY * 440,
      z: 24,
      vz: 175,
      portalCooldown: 0,
    });
  }

  private checkDashHits(chef: ChefEntity): void {
    for (const gob of this.goblins) {
      if (gob.state === 'bonked') continue;
      if (Math.hypot(gob.x - chef.x, gob.y - chef.y) < 42) {
        this.bonkGoblin(gob);
      }
    }
    if (this.mode === 'versus_2v2') {
      for (const other of this.chefs) {
        if (other.id === chef.id || other.team === chef.team || other.stunTimer > 0) continue;
        if (Math.hypot(other.x - chef.x, other.y - chef.y) < 38) {
          other.stunTimer = 0.55;
          other.vx = chef.facingX * 180;
          other.vy = chef.facingY * 180;
          WyrmKebabAudio.playSfx('goblin_bonk');
          this.spawnFloatingText(other.x, other.y - 30, 'BUMPED!', '#EF4444');
        }
      }
    }
  }

  private tryServeDish(chef: ChefEntity, serveTile: TileState): void {
    const team: TeamId =
      serveTile.type === 'serve_red' ? 'red' : serveTile.type === 'serve_blue' ? 'blue' : 'coop';

    if (!chef.heldItem) return;

    let servedRecipe: RecipeId | null = null;
    let usedPlate = false;

    if (chef.heldItem.kind === 'ingredient' && chef.heldItem.ingredient === 'mana_ayran') {
      servedRecipe = 'mana_ayran';
    } else if (chef.heldItem.kind === 'plate' && chef.heldItem.finishedDish) {
      servedRecipe = chef.heldItem.finishedDish;
      usedPlate = true;
    }

    if (!servedRecipe) {
      this.spawnFloatingText(chef.x, chef.y - 32, 'INCOMPLETE!', '#EF4444');
      WyrmKebabAudio.playSfx('order_fail');
      return;
    }

    const ticketIdx = this.orders.findIndex(
      (o) => o.recipeId === servedRecipe && (this.mode === 'coop' || o.team === team)
    );

    if (ticketIdx === -1) {
      this.spawnFloatingText(chef.x, chef.y - 32, 'NOT ORDERED!', '#F59E0B');
      WyrmKebabAudio.playSfx('order_fail');
      return;
    }

    const [ticket] = this.orders.splice(ticketIdx, 1);
    const def = RECIPES[ticket.recipeId];
    this.streak = Math.min(6, this.streak + 1);
    const tipBonus = Math.min(40, (this.streak - 1) * 8);
    const timeRatioBonus = Math.round((ticket.timeLeft / ticket.maxTime) * 15);
    const gained = def.points + tipBonus + timeRatioBonus;

    if (this.mode === 'coop') {
      this.coopScore += gained;
    } else if (team === 'red') {
      this.redScore += gained;
    } else {
      this.blueScore += gained;
    }
    this.ordersServed += 1;

    chef.heldItem = null;
    if (usedPlate) {
      this.dirtyReturnTimers.push({ delay: 4.5, team });
    }

    const sx = GRID_OFFSET_X + (serveTile.col + 0.5) * TILE_SIZE;
    const sy = GRID_OFFSET_Y + serveTile.row * TILE_SIZE;
    this.spawnBurst(sx, sy, '#FBBF24', 18, true);
    this.spawnFloatingText(sx, sy - 10, `+${gained} (${this.streak}x)`, '#4ADE80');
    WyrmKebabAudio.playServeStreak(this.streak);
    this.pushHostFeedback(80, chef.slotIndex >= 0 ? chef.slotIndex : 0);

    if (this.orders.filter((o) => o.team === team).length < 2) {
      this.spawnOrder(team);
    }
  }

  private updateStationsAndCooking(dt: number): void {
    const dragonSpeed =
      this.babyDragon.present && this.babyDragon.sleepy ? 0.55 : this.babyDragon.present ? 1.25 : 1.0;

    let hasActiveFire = false;

    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const t = this.grid[r][c];

        if (t.type === 'grill' && t.surfaceItem?.kind === 'ingredient') {
          const cookedIng = GRILL_TRANSFORMS[t.surfaceItem.ingredient];
          if (cookedIng) {
            const prevStep = Math.floor(t.cookProgress * 4);
            t.cookProgress += dt * 0.21 * dragonSpeed;
            if (Math.floor(t.cookProgress * 4) > prevStep && t.cookProgress < 1) {
              WyrmKebabAudio.playGrillSizzleTick(t.cookProgress);
            }
            if (Math.random() < 0.08) {
              this.spawnBurst(
                GRID_OFFSET_X + (c + 0.5) * TILE_SIZE,
                GRID_OFFSET_Y + (r + 0.35) * TILE_SIZE,
                '#FB923C',
                1
              );
            }
            if (t.cookProgress >= 1) {
              t.surfaceItem = { kind: 'ingredient', ingredient: cookedIng };
              t.cookProgress = 1.01;
              WyrmKebabAudio.playHyperPopComplete();
            }
          } else if (
            t.surfaceItem.ingredient === 'manticore_cooked' ||
            t.surfaceItem.ingredient === 'chimera_cooked'
          ) {
            const prevWarn = Math.floor(t.cookProgress * 3);
            t.cookProgress += dt * 0.09;
            if (Math.floor(t.cookProgress * 3) > prevWarn && t.cookProgress > 1.25) {
              WyrmKebabAudio.playGrillSizzleTick(t.cookProgress);
            }
            if (t.cookProgress >= 1.95) {
              t.surfaceItem = { kind: 'ingredient', ingredient: 'burnt' };
              t.fireLevel = 1.0;
              t.cookProgress = 0;
              WyrmKebabAudio.playSfx('fire_alarm');
              this.spawnFloatingText(
                GRID_OFFSET_X + (c + 0.5) * TILE_SIZE,
                GRID_OFFSET_Y + r * TILE_SIZE,
                'FIRE!!',
                '#EF4444'
              );
            }
          }
        }

        if (t.type === 'cauldron') {
          const hasAll =
            t.potIngredients.includes('phoenix_chopped') &&
            t.potIngredients.includes('shroom_chopped');
          if (hasAll && !t.potReady && !t.potBurnt) {
            const prevStep = Math.floor(t.cookProgress * 4);
            t.cookProgress += dt * 0.16 * dragonSpeed;
            if (Math.floor(t.cookProgress * 4) > prevStep && t.cookProgress < 1) {
              WyrmKebabAudio.playGrillSizzleTick(t.cookProgress);
            }
            if (t.cookProgress >= 1) {
              t.potReady = true;
              t.cookProgress = 1.01;
              WyrmKebabAudio.playHyperPopComplete();
            }
          } else if (t.potReady && !t.potBurnt) {
            t.cookProgress += dt * 0.06;
            if (t.cookProgress >= 2.05) {
              t.potBurnt = true;
              t.potReady = false;
              t.potIngredients = [];
              t.fireLevel = 1.0;
              WyrmKebabAudio.playSfx('fire_alarm');
            }
          }
        }

        if (t.fireLevel > 0) {
          hasActiveFire = true;
          if (Math.random() < 0.25) {
            this.spawnBurst(
              GRID_OFFSET_X + (c + 0.5) * TILE_SIZE,
              GRID_OFFSET_Y + (r + 0.3) * TILE_SIZE,
              Math.random() < 0.5 ? '#EF4444' : '#FBBF24',
              2,
              true
            );
          }
        }
      }
    }

    if (hasActiveFire) {
      this.fireTickTimer += dt;
      if (this.fireTickTimer >= 7.0) {
        this.fireTickTimer = 0;
        WyrmKebabAudio.playSfx('fire_alarm');
      }
    } else {
      this.fireTickTimer = 0;
    }
  }

  private updateBabyDragon(dt: number): void {
    if (!this.babyDragon.present) return;
    if (!this.babyDragon.sleepy) {
      this.babyDragon.sleepTimer -= dt;
      this.babyDragon.heat = Math.max(0.2, this.babyDragon.heat - dt * 0.03);
      if (this.babyDragon.sleepTimer <= 0) {
        this.babyDragon.sleepy = true;
        this.spawnFloatingText(
          GRID_OFFSET_X + (this.babyDragon.col + 0.5) * TILE_SIZE,
          GRID_OFFSET_Y + this.babyDragon.row * TILE_SIZE,
          'WYRM SLEEPING! POKE [B]',
          '#F59E0B'
        );
      }
    }

    if (this.babyDragon.heat >= 0.99) {
      this.babyDragon.heat = 0.45;
      this.babyDragon.breatheTimer = 1.6;
      const fireCol = this.babyDragon.col - 1;
      const t = this.getTile(fireCol, this.babyDragon.row);
      if (t) t.fireLevel = 1.0;
      WyrmKebabAudio.playSfx('dragon_roar');
    }
    if (this.babyDragon.breatheTimer > 0) {
      this.babyDragon.breatheTimer = Math.max(0, this.babyDragon.breatheTimer - dt);
    }
  }

  private updateGoblins(dt: number): void {
    if (!this.stage.hasGoblins) return;
    this.goblinSpawnTimer -= dt;
    if (this.goblinSpawnTimer <= 0 && this.goblins.length < 2) {
      this.goblinSpawnTimer = this.rushHourActive ? 14 : 21;
      this.spawnGoblin();
    }

    for (let i = this.goblins.length - 1; i >= 0; i--) {
      const g = this.goblins[i];
      g.animTimer += dt * 9;

      if (g.state === 'bonked') {
        g.bonkTimer -= dt;
        if (g.bonkTimer <= 0) {
          this.spawnBurst(g.x, g.y, '#4ADE80', 8);
          this.goblins.splice(i, 1);
        }
        continue;
      }

      if (g.state === 'sneak' || g.state === 'stealing') {
        const tx = GRID_OFFSET_X + (g.targetCol + 0.5) * TILE_SIZE;
        const ty = GRID_OFFSET_Y + (g.targetRow + 0.5) * TILE_SIZE;
        const dx = tx - g.x;
        const dy = ty - g.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 10) {
          g.vx = (dx / dist) * 115;
          g.vy = (dy / dist) * 115;
          g.x += g.vx * dt;
          g.y += g.vy * dt;
        } else {
          const t = this.getTile(g.targetCol, g.targetRow);
          if (t?.surfaceItem && t.surfaceItem.kind !== 'plate') {
            g.stolenItem = t.surfaceItem;
            t.surfaceItem = null;
          } else {
            g.stolenItem = { kind: 'ingredient', ingredient: 'manticore_raw' };
          }
          g.state = 'flee';
          this.spawnFloatingText(g.x, g.y - 24, 'GOBLIN STOLE MEAT!', '#4ADE80');
        }
      } else if (g.state === 'flee') {
        const ex = GRID_OFFSET_X + 8 * TILE_SIZE;
        const ey = GRID_OFFSET_Y + 7.5 * TILE_SIZE;
        const dx = ex - g.x;
        const dy = ey - g.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 14) {
          g.vx = (dx / dist) * 135;
          g.vy = (dy / dist) * 135;
          g.x += g.vx * dt;
          g.y += g.vy * dt;
        } else {
          this.goblins.splice(i, 1);
        }
      }
    }
  }

  private spawnGoblin(): void {
    let bestCol = 3;
    let bestRow = 2;
    for (let r = 1; r < GRID_ROWS - 1; r++) {
      for (let c = 1; c < GRID_COLS - 1; c++) {
        const t = this.grid[r][c];
        if (t.surfaceItem?.kind === 'ingredient') {
          bestCol = c;
          bestRow = r;
          break;
        }
      }
    }
    this.goblins.push({
      id: this.nextEntityId++,
      x: GRID_OFFSET_X + 7.5 * TILE_SIZE,
      y: GRID_OFFSET_Y + 7.2 * TILE_SIZE,
      vx: 0,
      vy: 0,
      state: 'sneak',
      stolenItem: null,
      targetCol: bestCol,
      targetRow: bestRow,
      bonkTimer: 0,
      animTimer: 0,
    });
  }

  private bonkGoblin(g: GoblinEntity): void {
    g.state = 'bonked';
    g.bonkTimer = 2.4;
    if (g.stolenItem) {
      const col = Math.max(1, Math.min(GRID_COLS - 2, Math.floor((g.x - GRID_OFFSET_X) / TILE_SIZE)));
      const row = Math.max(1, Math.min(GRID_ROWS - 2, Math.floor((g.y - GRID_OFFSET_Y) / TILE_SIZE)));
      const t = this.getTile(col, row);
      if (t && !t.surfaceItem && (t.type === 'floor' || t.type === 'counter')) {
        t.surfaceItem = g.stolenItem;
      }
      g.stolenItem = null;
    }
    this.spawnBurst(g.x, g.y, '#FACC15', 10);
    this.spawnFloatingText(g.x, g.y - 26, 'BONK! +10', '#FACC15');
    if (this.mode === 'coop') this.coopScore += 10;
    WyrmKebabAudio.playSfx('goblin_bonk');
  }

  private updateBridgeCycle(dt: number): void {
    if (!this.stage.hasMovingBridge) return;
    this.bridgeCycleTimer = (this.bridgeCycleTimer + dt) % 24;
    const t = this.bridgeCycleTimer;
    this.bridgeExtended = t < 15;
    this.bridgeWarning = (t >= 12 && t < 15) || (t >= 21.5 && t < 24);
  }

  private updateThrownItems(dt: number): void {
    for (let i = this.thrownItems.length - 1; i >= 0; i--) {
      const th = this.thrownItems[i];
      th.age += dt;
      if (th.portalCooldown > 0) th.portalCooldown = Math.max(0, th.portalCooldown - dt);

      const nextX = th.x + th.vx * dt;
      const nextY = th.y + th.vy * dt;
      const nextCol = Math.floor((nextX - GRID_OFFSET_X) / TILE_SIZE);
      const nextRow = Math.floor((nextY - GRID_OFFSET_Y) / TILE_SIZE);
      const nextTile = this.getTile(nextCol, nextRow);

      // Stop smoothly against walls / boundaries rather than vanishing!
      if (!nextTile || nextTile.type === 'wall') {
        th.vx = 0;
        th.vy = 0;
        th.x = th.lastSafeX;
        th.y = th.lastSafeY;
        th.z = Math.min(th.z, 8);
      } else {
        th.x = nextX;
        th.y = nextY;
        if (nextTile.type !== 'lava') {
          th.lastSafeX = nextX;
          th.lastSafeY = nextY;
        }
      }

      th.vz -= 540 * dt;
      th.z += th.vz * dt;

      // Teammate auto-catch (ignore thrower for the first 0.30s so thrower never catches own toss!)
      let caught = false;
      for (const chef of this.chefs) {
        if (chef.heldItem || chef.stunTimer > 0) continue;
        if (chef.id === th.throwerChefId && th.age < 0.30) continue;
        if (Math.hypot(chef.x - th.x, chef.y - th.y) < 34 && th.z < 46) {
          chef.heldItem = th.item;
          this.spawnBurst(chef.x, chef.y - 10, '#4ADE80', 8);
          this.spawnFloatingText(chef.x, chef.y - 32, 'NICE CATCH!', '#4ADE80');
          WyrmKebabAudio.playSfx('pickup');
          caught = true;
          break;
        }
      }
      if (caught) {
        this.thrownItems.splice(i, 1);
        continue;
      }

      const col = Math.floor((th.x - GRID_OFFSET_X) / TILE_SIZE);
      const row = Math.floor((th.y - GRID_OFFSET_Y) / TILE_SIZE);
      const tile = this.getTile(col, row);

      // Warp flying items/plates through portals!
      if (tile && (tile.type === 'portal_a' || tile.type === 'portal_b') && th.portalCooldown <= 0) {
        const pair = this.findPairedPortal(tile);
        if (pair) {
          const px = GRID_OFFSET_X + (pair.col + 0.5) * TILE_SIZE;
          const py = GRID_OFFSET_Y + (pair.row + 0.5) * TILE_SIZE;
          this.portalBeams.push({
            x1: th.x,
            y1: th.y,
            x2: px,
            y2: py,
            color: tile.portalGroup === 0 ? '#38BDF8' : '#C084FC',
            life: 0.45,
            maxLife: 0.45,
          });
          th.portalCooldown = 0.8;
          this.spawnBurst(th.x, th.y, '#38BDF8', 10, true);
          const dirX = pair.col >= GRID_COLS / 2 ? 1 : -1;
          th.x = px + dirX * 22;
          th.y = py;
          th.lastSafeX = th.x;
          th.lastSafeY = th.y;
          th.vx = dirX * 195;
          th.vy = 0;
          th.vz = Math.max(th.vz, 90);
          this.spawnBurst(th.x, th.y, '#A855F7', 10, true);
          WyrmKebabAudio.playSfx('portal');
        }
      }

      if (th.z <= 0) {
        if (!tile || tile.type === 'lava' || (tile.type === 'bridge' && !this.bridgeExtended)) {
          this.spawnBurst(th.x, th.y, '#FB923C', 12, true);
          this.spawnFloatingText(th.x, th.y - 16, 'BURNED IN LAVA!', '#EF4444');
          WyrmKebabAudio.playSfx('order_fail');
        } else if (
          tile.type === 'cauldron' &&
          th.item.kind === 'ingredient' &&
          isCauldronIngredient(th.item.ingredient) &&
          !tile.potBurnt &&
          tile.potIngredients.length < 3 &&
          !tile.potIngredients.includes(th.item.ingredient)
        ) {
          tile.potIngredients.push(th.item.ingredient);
          this.spawnBurst(th.x, th.y, '#FBBF24', 10);
          WyrmKebabAudio.playSfx('drop');
        } else if (
          tile.type === 'grill' &&
          !tile.surfaceItem &&
          th.item.kind === 'ingredient' &&
          GRILL_TRANSFORMS[th.item.ingredient]
        ) {
          tile.surfaceItem = th.item;
          tile.cookProgress = 0;
          WyrmKebabAudio.playSfx('drop');
        } else if (
          tile.type === 'counter' ||
          tile.type === 'chop' ||
          tile.type === 'floor' ||
          tile.type === 'bridge' ||
          tile.type === 'portal_a' ||
          tile.type === 'portal_b'
        ) {
          if (!tile.surfaceItem) {
            tile.surfaceItem = th.item;
          } else if (
            tile.surfaceItem.kind === 'plate' &&
            tile.surfaceItem.clean &&
            th.item.kind === 'ingredient' &&
            canPlaceDirectlyOnPlate(th.item.ingredient) &&
            canAddIngredientToPlate(tile.surfaceItem.ingredients, th.item.ingredient, tile.surfaceItem.finishedDish)
          ) {
            tile.surfaceItem.ingredients.push(th.item.ingredient);
            tile.surfaceItem.finishedDish = resolvePlateRecipe(tile.surfaceItem.ingredients);
          } else {
            // Fall onto floor at safe spot if surface was occupied
            const safeC = Math.floor((th.lastSafeX - GRID_OFFSET_X) / TILE_SIZE);
            const safeR = Math.floor((th.lastSafeY - GRID_OFFSET_Y) / TILE_SIZE);
            const safeTile = this.getTile(safeC, safeR);
            if (safeTile && safeTile.type === 'floor' && !safeTile.surfaceItem) {
              safeTile.surfaceItem = th.item;
            }
          }
          WyrmKebabAudio.playSfx('drop');
        }
        this.thrownItems.splice(i, 1);
      }
    }
  }

  private updateOrders(dt: number): void {
    const interval = this.rushHourActive ? 9.5 : 13.5;
    this.orderSpawnTimer -= dt;
    if (this.orderSpawnTimer <= 0) {
      this.orderSpawnTimer = interval;
      if (this.mode === 'coop') {
        if (this.orders.length < 4) this.spawnOrder('coop');
      } else {
        if (this.orders.filter((o) => o.team === 'red').length < 3) this.spawnOrder('red');
        if (this.orders.filter((o) => o.team === 'blue').length < 3) this.spawnOrder('blue');
      }
    }

    for (let i = this.orders.length - 1; i >= 0; i--) {
      const o = this.orders[i];
      o.timeLeft -= dt;
      if (o.timeLeft <= 0) {
        this.orders.splice(i, 1);
        this.streak = 0;
        this.ordersFailed += 1;
        if (this.mode === 'coop') {
          this.coopScore = Math.max(0, this.coopScore - 20);
        } else if (o.team === 'red') {
          this.redScore = Math.max(0, this.redScore - 15);
        } else {
          this.blueScore = Math.max(0, this.blueScore - 15);
        }
        WyrmKebabAudio.playSfx('order_fail');
        this.spawnFloatingText(640, 120, 'ORDER EXPIRED! -20', '#EF4444');
        this.spawnOrder(o.team);
      }
    }
  }

  private spawnOrder(team: TeamId): void {
    const pool = this.stage.allowedRecipes;
    const recipeId = pool[Math.floor(Math.random() * pool.length)];
    const def = RECIPES[recipeId];
    this.orders.push({
      id: this.nextEntityId++,
      recipeId,
      team,
      timeLeft: def.maxWaitSec,
      maxTime: def.maxWaitSec,
      createdAt: this.elapsedTime,
    });
  }

  private updateDirtyReturns(dt: number): void {
    for (let i = this.dirtyReturnTimers.length - 1; i >= 0; i--) {
      this.dirtyReturnTimers[i].delay -= dt;
      if (this.dirtyReturnTimers[i].delay <= 0) {
        const ret = this.dirtyReturnTimers.splice(i, 1)[0];
        this.placeDirtyPlateOnReturn(ret.team);
      }
    }
  }

  private placeDirtyPlateOnReturn(team: TeamId): void {
    const rTiles: TileState[] = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const t = this.grid[r][c];
        if (t.type === 'plate_return') rTiles.push(t);
      }
    }
    const filtered =
      team === 'red'
        ? rTiles.filter((t) => t.col < 8)
        : team === 'blue'
        ? rTiles.filter((t) => t.col >= 8)
        : rTiles;
    const candidates = filtered.length > 0 ? filtered : rTiles;
    const target =
      candidates.find((t) => !t.surfaceItem) ||
      candidates.find((t) => t.surfaceItem?.kind === 'plate' && !t.surfaceItem.clean) ||
      candidates[0];
    if (!target) return;

    if (!target.surfaceItem) {
      target.surfaceItem = {
        kind: 'plate',
        clean: false,
        ingredients: [],
        finishedDish: null,
        burnt: false,
      };
      target.plateStackCount = 1;
    } else if (target.surfaceItem.kind === 'plate' && !target.surfaceItem.clean) {
      target.plateStackCount += 1;
    } else {
      target.plateStackCount += 1;
    }
  }

  private updateRivalBotChef(chef: ChefEntity, dt: number): void {
    chef.botThinkTimer -= dt;
    if (chef.botThinkTimer > 0) return;

    const blueOrder =
      this.orders.find((o) => o.team === 'blue' && (o.recipeId === 'dragon_doner' || o.recipeId === 'mana_ayran')) ||
      this.orders.find((o) => o.team === 'blue') ||
      null;
    if (!blueOrder) return;

    const targets: Array<{ col: number; row: number }> = [
      { col: 11, row: 1 },
      { col: 14, row: 1 },
      { col: 13, row: 3 },
      { col: 13, row: 7 },
    ];
    const stepIdx = Math.floor(this.elapsedTime / 4.2) % targets.length;
    const tgt = targets[stepIdx];
    const tx = GRID_OFFSET_X + (tgt.col + 0.5) * TILE_SIZE;
    const ty = GRID_OFFSET_Y + (tgt.row + 0.5) * TILE_SIZE;
    const dx = tx - chef.x;
    const dy = ty - chef.y;
    const dist = Math.hypot(dx, dy);

    const prevX = chef.x;
    const prevY = chef.y;
    if (dist > 14) {
      const nx = dx / dist;
      const ny = dy / dist;
      chef.facingX = nx;
      chef.facingY = ny;
      chef.facingDir = Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 'right' : 'left') : ny > 0 ? 'down' : 'up';
      chef.walkAnim += dt * 9;
      this.moveChefWithCollision(chef, nx * (CHEF_SPEED * 0.72) * dt, ny * (CHEF_SPEED * 0.72) * dt);
      chef.workAction = 'none';
      chef.workAnimTimer = 0;
    } else {
      chef.workAction = 'shave';
      chef.workAnimTimer = 0.2;
    }
    chef.vx = (chef.x - prevX) / dt;
    chef.vy = (chef.y - prevY) / dt;

    const serveRate = 20.0;
    if (Math.floor(this.elapsedTime / serveRate) > Math.floor((this.elapsedTime - dt) / serveRate)) {
      const idx = this.orders.findIndex((o) => o.team === 'blue');
      if (idx !== -1) {
        const [tkt] = this.orders.splice(idx, 1);
        const pts = RECIPES[tkt.recipeId].points;
        this.blueScore += pts;
        this.spawnBurst(
          GRID_OFFSET_X + 13.5 * TILE_SIZE,
          GRID_OFFSET_Y + 8 * TILE_SIZE,
          '#38BDF8',
          14,
          true
        );
        this.spawnFloatingText(
          GRID_OFFSET_X + 13.5 * TILE_SIZE,
          GRID_OFFSET_Y + 7.5 * TILE_SIZE,
          `BLUE +${pts}`,
          '#38BDF8'
        );
        WyrmKebabAudio.playSfx('pickup');
        this.spawnOrder('blue');
      }
    }
  }

  public getSinkState(col: number, row: number): SinkExtraState | undefined {
    return this.sinkStates.get(`${col},${row}`);
  }

  private spawnBurst(x: number, y: number, color: string, count: number, glow = false): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        size: 3 + Math.random() * 4,
        color,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        glow,
      });
    }
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string): void {
    this.floatingTexts.push({
      x,
      y,
      text,
      color,
      life: 1.25,
      maxLife: 1.25,
    });
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      f.y -= 28 * dt;
    }

    for (let i = this.portalBeams.length - 1; i >= 0; i--) {
      this.portalBeams[i].life -= dt;
      if (this.portalBeams[i].life <= 0) {
        this.portalBeams.splice(i, 1);
      }
    }
  }

  public getStarsEarned(): number {
    const score = this.mode === 'coop' ? this.coopScore : this.redScore;
    const [s1, s2, s3] = this.stage.starThresholds;
    if (score >= s3) return 3;
    if (score >= s2) return 2;
    if (score >= s1) return 1;
    return 0;
  }

  public getSnapshot(): GameSnapshot {
    let activeFires = 0;
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        if (this.grid[r][c]?.fireLevel > 0) activeFires++;
      }
    }
    const conn = useConsoleConnectionStore.getState();

    return {
      phase: this.phase,
      mode: this.mode,
      stageId: this.stage.id,
      stageName: this.stage.name,
      timeRemaining: Math.ceil(this.timeRemaining),
      countdownRemaining: this.countdownRemaining,
      coopScore: this.coopScore,
      redScore: this.redScore,
      blueScore: this.blueScore,
      streak: this.streak,
      ordersServed: this.ordersServed,
      ordersFailed: this.ordersFailed,
      starsEarned: this.getStarsEarned(),
      starThresholds: this.stage.starThresholds,
      rushHourActive: this.rushHourActive,
      bridgeExtended: this.bridgeExtended,
      bridgeWarning: this.bridgeWarning,
      dragonSleeping: this.babyDragon.present && this.babyDragon.sleepy,
      dragonAngry: this.babyDragon.present && this.babyDragon.heat > 0.78,
      activeFires,
      muted: WyrmKebabAudio.isMuted(),
      selectedChefs: [...this.selectedChefs] as [ChefId, ChefId, ChefId, ChefId],
      activeSoloChefIdx: this.activeSoloChefIdx,
      connectedSlots: [...conn.connectedSlots] as [boolean, boolean, boolean, boolean],
    };
  }

  public getChefRosterNames(): string[] {
    return CHEF_ROSTER.map((c) => c.name);
  }
}
