import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  ArrowLeft,
  ArrowsClockwise,
  Bomb,
  Crosshair,
  Crown,
  Fire,
  Flag,
  MapPin,
  Pause,
  Play,
  QrCode,
  ShieldWarning,
  SpeakerHigh,
  SpeakerSlash,
  Trophy,
  Users,
  Warning,
} from '@phosphor-icons/react';
import { MAX_PLAYERS, PLAYER_COLORS } from '../lib/binaryProtocol';
import { GameEngineBridge, useConsoleConnectionStore } from '../lib/gameEngineBridge';
import { SoundFX } from '../lib/soundEffects';
import {
  ArenaMapSpec,
  BRIDGE_DECK_HEIGHT,
  BRIDGE_HALF_LEN,
  COMBATANT_CALLSIGNS,
  COMBATANT_COLORS,
  CombatantRuntime,
  CrateRadarStatus,
  FIRED_UP_ARENAS,
  FIRED_UP_VEHICLES,
  FiredUpHudSnapshot,
  FiredUpMode,
  GamePhase,
  INITIAL_RESPAWNS,
  MAX_PROJECTILES,
  MAX_SHOCKWAVES,
  NORTH_TUNNEL_Z,
  ProjectileRuntime,
  RadarBlip,
  SecondaryWeaponType,
  ShockwaveRuntime,
  SOUTH_TUNNEL_Z,
  SplitMode,
  STREAK_FOR_BONUS_RESPAWN,
  SupplyCrateRuntime,
  TOTAL_COMBATANTS,
  TUNNEL_FLOOR_Y,
  TUNNEL_ROOF_BOTTOM_Y,
  ViewportHudSnapshot,
  WEAPON_COLORS,
  WEAPON_ICON_PATHS,
  WEAPON_LABELS,
  WorldColliderBox,
  buildArenaWorldColliders,
  checkProjectileWorldCollision,
  hasClearLineOfSight,
  isGuidedLockOnWeapon,
  resolveVehicleFourWheelPose,
  sampleGroundTerrainY,
} from '../games/firedUp/firedUpTypes';
import {
  FiredUpHangarScene,
  FiredUpVehicleMesh,
  VehicleVisualRefs,
  createEmptyVehicleVisualRefs,
} from '../games/firedUp/FiredUpVehicleMesh';
import { FiredUpArenaEnvironment } from '../games/firedUp/FiredUpArenaEnvironment';
import {
  FiredUpCombatPools,
  FiredUpProjVisual,
  FiredUpShockVisual,
  FiredUpVfxHandle,
  FiredUpVfxSystem,
} from '../games/firedUp/FiredUpVfxSystem';
import { computeBotControl, createBotBrain } from '../games/firedUp/FiredUpBotAI';
import { FiredUpAudio } from '../games/firedUp/FiredUpAudio';

export {
  FIRED_UP_VEHICLES,
  FIRED_UP_ARENAS,
  type CombatVehicleSpec,
  type ArenaMapSpec,
} from '../games/firedUp/firedUpTypes';

interface FiredUpGameProps {
  onExitGame: () => void;
  onOpenPairing?: () => void;
}

const HILL_RADIUS = 28;
const BOMB_BASE_RADIUS = 18;

function createArenaSupplyCrates(arenaSpec: ArenaMapSpec): SupplyCrateRuntime[] {
  let defs: {
    x: number;
    z: number;
    yOverride?: number;
    kind: SecondaryWeaponType | 'REPAIR';
    label: string;
    landmarkName: string;
    respawnDuration: number;
  }[];

  if (arenaSpec.id === 'iron-quarry') {
    defs = [
      {
        x: 0,
        z: 0,
        yOverride: -7.8,
        kind: 'LASER_1HKO',
        label: 'ORBITAL LASER',
        landmarkName: 'SMELTER PIT CORE',
        respawnDuration: 24,
      },
      {
        x: -255,
        z: 0,
        kind: 'HYDRA_JAVELIN',
        label: 'HYDRA JAVELIN',
        landmarkName: 'WEST CRUSHER',
        respawnDuration: 20,
      },
      {
        x: 255,
        z: 0,
        kind: 'HYDRA_JAVELIN',
        label: 'HYDRA JAVELIN',
        landmarkName: 'EAST CRUSHER',
        respawnDuration: 20,
      },
      {
        x: -145,
        z: -145,
        kind: 'AT_CANNON',
        label: 'SABOT AP CANNON',
        landmarkName: 'NW RIM',
        respawnDuration: 15,
      },
      {
        x: 145,
        z: 145,
        kind: 'SEEKER_SWARM',
        label: 'STINGER SWARM',
        landmarkName: 'SE RIM',
        respawnDuration: 15,
      },
      {
        x: 145,
        z: -145,
        kind: 'CLUSTER_MORTAR',
        label: 'CLUSTER MORTAR',
        landmarkName: 'NE RIM',
        respawnDuration: 15,
      },
      {
        x: -145,
        z: 145,
        kind: 'EMP_BLAST',
        label: 'EMP SHOCKWAVE',
        landmarkName: 'SW RIM',
        respawnDuration: 15,
      },
      {
        x: 0,
        z: -245,
        kind: 'REPAIR',
        label: 'FIELD REPAIR KIT',
        landmarkName: 'NORTH HAUL RAMP',
        respawnDuration: 14,
      },
      {
        x: 0,
        z: 245,
        kind: 'REPAIR',
        label: 'FIELD REPAIR KIT',
        landmarkName: 'SOUTH HAUL RAMP',
        respawnDuration: 14,
      },
    ];
  } else if (arenaSpec.id === 'arctic-outpost') {
    defs = [
      {
        x: 0,
        z: 0,
        yOverride: -2.3,
        kind: 'LASER_1HKO',
        label: 'ORBITAL LASER',
        landmarkName: 'FROZEN LAKE CENTER',
        respawnDuration: 26,
      },
      {
        x: 0,
        z: -335,
        kind: 'HYDRA_JAVELIN',
        label: 'HYDRA JAVELIN',
        landmarkName: 'NORTH RADAR CITADEL',
        respawnDuration: 20,
      },
      {
        x: 0,
        z: 335,
        kind: 'HYDRA_JAVELIN',
        label: 'HYDRA JAVELIN',
        landmarkName: 'SOUTH RADAR CITADEL',
        respawnDuration: 20,
      },
      {
        x: -330,
        z: 0,
        kind: 'AT_CANNON',
        label: 'SABOT AP CANNON',
        landmarkName: 'WEST GLACIAL PASS',
        respawnDuration: 16,
      },
      {
        x: 330,
        z: 0,
        kind: 'SEEKER_SWARM',
        label: 'STINGER SWARM',
        landmarkName: 'EAST GLACIAL PASS',
        respawnDuration: 16,
      },
      {
        x: -220,
        z: -145,
        kind: 'CLUSTER_MORTAR',
        label: 'CLUSTER MORTAR',
        landmarkName: 'NW ICE SHELF',
        respawnDuration: 16,
      },
      {
        x: 220,
        z: 145,
        kind: 'EMP_BLAST',
        label: 'EMP SHOCKWAVE',
        landmarkName: 'SE ICE SHELF',
        respawnDuration: 16,
      },
      {
        x: -220,
        z: 145,
        kind: 'DUMB_ROCKET',
        label: 'HEAVY ROCKET POD',
        landmarkName: 'SW DEPOT',
        respawnDuration: 14,
      },
      {
        x: 220,
        z: -145,
        kind: 'REPAIR',
        label: 'FIELD REPAIR KIT',
        landmarkName: 'NE OUTPOST',
        respawnDuration: 14,
      },
      {
        x: 0,
        z: -185,
        kind: 'REPAIR',
        label: 'FIELD REPAIR KIT',
        landmarkName: 'NORTH SHORE',
        respawnDuration: 14,
      },
    ];
  } else {
    defs = [
      {
        x: 0,
        z: 0,
        yOverride: BRIDGE_DECK_HEIGHT + 2.2,
        kind: 'LASER_1HKO',
        label: 'ORBITAL LASER',
        landmarkName: 'CENTRAL VIADUCT',
        respawnDuration: 28,
      },
      {
        x: 0,
        z: NORTH_TUNNEL_Z,
        yOverride: TUNNEL_FLOOR_Y + 2.2,
        kind: 'HYDRA_JAVELIN',
        label: 'HYDRA JAVELIN',
        landmarkName: 'NORTH TUNNEL',
        respawnDuration: 22,
      },
      {
        x: 0,
        z: SOUTH_TUNNEL_Z,
        yOverride: TUNNEL_FLOOR_Y + 2.2,
        kind: 'HYDRA_JAVELIN',
        label: 'HYDRA JAVELIN',
        landmarkName: 'SOUTH TUNNEL',
        respawnDuration: 22,
      },
      {
        x: -420,
        z: -155,
        kind: 'AT_CANNON',
        label: 'SABOT AP CANNON',
        landmarkName: 'WEST PILLBOX',
        respawnDuration: 18,
      },
      {
        x: 420,
        z: 155,
        kind: 'SEEKER_SWARM',
        label: 'STINGER SWARM',
        landmarkName: 'EAST PILLBOX',
        respawnDuration: 18,
      },
      {
        x: -260,
        z: -315,
        kind: 'CLUSTER_MORTAR',
        label: 'CLUSTER MORTAR',
        landmarkName: 'NW RIDGE',
        respawnDuration: 18,
      },
      {
        x: 260,
        z: 315,
        kind: 'EMP_BLAST',
        label: 'EMP SHOCKWAVE',
        landmarkName: 'SE CRATER',
        respawnDuration: 18,
      },
      {
        x: -260,
        z: 315,
        kind: 'DUMB_ROCKET',
        label: 'HEAVY ROCKET POD',
        landmarkName: 'SW BUNKER',
        respawnDuration: 14,
      },
      {
        x: 260,
        z: -315,
        kind: 'DUMB_ROCKET',
        label: 'HEAVY ROCKET POD',
        landmarkName: 'NE DEPOT',
        respawnDuration: 14,
      },
      {
        x: -365,
        z: 0,
        kind: 'REPAIR',
        label: 'FIELD REPAIR KIT',
        landmarkName: 'WEST APPROACH',
        respawnDuration: 16,
      },
      {
        x: 365,
        z: 0,
        kind: 'REPAIR',
        label: 'FIELD REPAIR KIT',
        landmarkName: 'EAST APPROACH',
        respawnDuration: 16,
      },
      {
        x: 0,
        z: -340,
        kind: 'REPAIR',
        label: 'FIELD REPAIR KIT',
        landmarkName: 'NORTH GORGE',
        respawnDuration: 16,
      },
    ];
  }

  return defs.map((d, id) => {
    const y =
      d.yOverride !== undefined
        ? d.yOverride
        : sampleGroundTerrainY(d.x, d.z, arenaSpec.id) + 2.2;
    return {
      id,
      label: d.label,
      landmarkName: d.landmarkName,
      kind: d.kind,
      pos: new THREE.Vector3(d.x, y, d.z),
      respawnTimer: 0,
      respawnDuration: d.respawnDuration,
    };
  });
}

function resolveColliderPush(
  x: number,
  z: number,
  y: number,
  colliders: WorldColliderBox[],
  arenaHalf: number,
  radius: number
): { x: number; z: number; hitWall: boolean; normalX: number; normalZ: number } {
  let nx = x;
  let nz = z;
  let hitWall = false;
  let normalX = 0;
  let normalZ = 0;

  const limit = arenaHalf - 16;
  if (nx < -limit) {
    nx = -limit;
    hitWall = true;
    normalX = 1;
  } else if (nx > limit) {
    nx = limit;
    hitWall = true;
    normalX = -1;
  }
  if (nz < -limit) {
    nz = -limit;
    hitWall = true;
    normalZ = 1;
  } else if (nz > limit) {
    nz = limit;
    hitWall = true;
    normalZ = -1;
  }

  for (let i = 0; i < colliders.length; i++) {
    const box = colliders[i];
    if (box.tag === 'border' || box.tag === 'bridge_deck' || box.tag === 'tunnel_roof') continue;
    if (y + 2.8 < box.minY || y > box.maxY - 0.6) continue;

    const minX = box.minX - radius;
    const maxX = box.maxX + radius;
    const minZ = box.minZ - radius;
    const maxZ = box.maxZ + radius;

    if (nx > minX && nx < maxX && nz > minZ && nz < maxZ) {
      const penLeft = nx - minX;
      const penRight = maxX - nx;
      const penTop = nz - minZ;
      const penBottom = maxZ - nz;
      const m = Math.min(penLeft, penRight, penTop, penBottom);

      if (m === penLeft) {
        nx = minX;
        normalX = -1;
      } else if (m === penRight) {
        nx = maxX;
        normalX = 1;
      } else if (m === penTop) {
        nz = minZ;
        normalZ = -1;
      } else {
        nz = maxZ;
        normalZ = 1;
      }
      hitWall = true;
    }
  }

  return { x: nx, z: nz, hitWall, normalX, normalZ };
}

function findBestLockTarget(
  shooter: CombatantRuntime,
  allCombatants: CombatantRuntime[],
  colliders: WorldColliderBox[],
  arenaId: string,
  maxDist = 440
): CombatantRuntime | null {
  const fwdX = Math.sin(shooter.heading);
  const fwdZ = Math.cos(shooter.heading);
  const minDot = shooter.adsActive ? 0.65 : 0.84;

  let best: CombatantRuntime | null = null;
  let bestScore = -Infinity;

  for (let i = 0; i < allCombatants.length; i++) {
    const cand = allCombatants[i];
    if (cand.id === shooter.id || cand.eliminated) continue;
    const dx = cand.pos.x - shooter.pos.x;
    const dy = cand.pos.y - shooter.pos.y;
    const dz = cand.pos.z - shooter.pos.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > maxDist || dist < 1) continue;

    const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.001, Math.hypot(dx, dz));
    if (dot < minDot) continue;
    if (!hasClearLineOfSight(shooter.pos, cand.pos, colliders, arenaId)) continue;

    const lockScore = dot * 300 - dist * 0.35;
    if (lockScore > bestScore) {
      bestScore = lockScore;
      best = cand;
    }
  }

  return best;
}

function getWeaponInitialAmmo(kind: SecondaryWeaponType): number {
  switch (kind) {
    case 'LASER_1HKO':
      return 1;
    case 'HYDRA_JAVELIN':
      return 3;
    case 'SEEKER_SWARM':
      return 4;
    case 'AT_CANNON':
      return 3;
    case 'CLUSTER_MORTAR':
      return 2;
    case 'EMP_BLAST':
      return 2;
    case 'DUMB_ROCKET':
    default:
      return 4;
  }
}

interface KeyboardInputMap {
  [code: string]: boolean;
}

function samplePlayerControl(
  slot: number,
  humanCount: number,
  keys: KeyboardInputMap
): {
  steer: number;
  throttle: number;
  firePrimary: boolean;
  fireSecondary: boolean;
  adsHeld: boolean;
} {
  const gp = GameEngineBridge.playersInput[slot];
  let steer = Math.abs(gp.axes.leftX) > 0.1 ? gp.axes.leftX : 0;
  let throttle = 0;
  if (gp.buttons.A) throttle += 1;
  if (gp.buttons.X) throttle -= 1;
  if (Math.abs(gp.axes.leftY) > 0.16 && throttle === 0) {
    throttle = -gp.axes.leftY;
  }

  let firePrimary = Boolean(gp.buttons.R1 || gp.buttons.Y);
  let fireSecondary = Boolean(gp.buttons.B);
  let adsHeld = Boolean(gp.buttons.L1);

  if (slot === 0) {
    const kLeft = keys['KeyA'] || (humanCount === 1 && keys['ArrowLeft']);
    const kRight = keys['KeyD'] || (humanCount === 1 && keys['ArrowRight']);
    const kUp = keys['KeyW'] || (humanCount === 1 && keys['ArrowUp']);
    const kDown = keys['KeyS'] || (humanCount === 1 && keys['ArrowDown']);

    if (kLeft) steer -= 1;
    if (kRight) steer += 1;
    if (kUp) throttle += 1;
    if (kDown) throttle -= 1;
    if (keys['Space'] || keys['KeyJ']) firePrimary = true;
    if (keys['KeyE'] || keys['KeyK']) fireSecondary = true;
    if (keys['ShiftLeft'] || keys['KeyQ'] || keys['KeyF']) adsHeld = true;
  } else if (slot === 1) {
    if (keys['ArrowLeft']) steer -= 1;
    if (keys['ArrowRight']) steer += 1;
    if (keys['ArrowUp']) throttle += 1;
    if (keys['ArrowDown']) throttle -= 1;
    if (keys['Enter'] || keys['Numpad0'] || keys['Slash']) firePrimary = true;
    if (keys['ShiftRight'] || keys['Period']) fireSecondary = true;
    if (keys['Comma'] || keys['ControlRight']) adsHeld = true;
  }

  return {
    steer: Math.max(-1, Math.min(1, steer)),
    throttle: Math.max(-1, Math.min(1, throttle)),
    firePrimary,
    fireSecondary,
    adsHeld,
  };
}

interface FiredUpCombatSceneProps {
  arenaSpec: ArenaMapSpec;
  gameMode: FiredUpMode;
  humanCount: number;
  splitMode: SplitMode;
  playerVehicleIndices: number[];
  paused: boolean;
  resetToken: number;
  onHudUpdate: (snapshot: FiredUpHudSnapshot) => void;
}

const FiredUpCombatScene: React.FC<FiredUpCombatSceneProps> = ({
  arenaSpec,
  gameMode,
  humanCount,
  splitMode,
  playerVehicleIndices,
  paused,
  resetToken,
  onHudUpdate,
}) => {
  const { gl, scene, camera, size } = useThree();

  const colliders = useMemo(() => buildArenaWorldColliders(arenaSpec), [arenaSpec]);
  const initialCrates = useMemo(() => createArenaSupplyCrates(arenaSpec), [arenaSpec]);

  const combatantsRef = useRef<CombatantRuntime[]>([]);
  const projectilesRef = useRef<ProjectileRuntime[]>([]);
  const shockwavesRef = useRef<ShockwaveRuntime[]>([]);
  const supplyCratesRef = useRef<SupplyCrateRuntime[]>(initialCrates);

  const vehicleGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const vehVisualsRef = useRef<VehicleVisualRefs[]>([]);
  const projRefs = useRef<FiredUpProjVisual[]>([]);
  const shockRefs = useRef<FiredUpShockVisual[]>([]);
  const laserLineRefs = useRef<(THREE.Group | null)[]>([]);
  const crateGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const hillRingRef = useRef<THREE.Group | null>(null);
  const pickupBombMeshRef = useRef<THREE.Mesh | null>(null);
  const targetBaseGroupRef = useRef<THREE.Group | null>(null);
  const vfxRef = useRef<FiredUpVfxHandle | null>(null);

  const hillSpotIdxRef = useRef(0);
  const hillTimerRef = useRef(36);
  const hillPosRef = useRef(new THREE.Vector3(0, sampleGroundTerrainY(0, 0, arenaSpec.id), 0));
  const bombPosRef = useRef(new THREE.Vector3(0, sampleGroundTerrainY(0, 0, arenaSpec.id) + 2.4, 0));
  const targetBasePosRef = useRef(
    new THREE.Vector3(
      0,
      sampleGroundTerrainY(0, arenaSpec.bombTargetZ, arenaSpec.id) + 0.5,
      arenaSpec.bombTargetZ
    )
  );
  const matchWinnerRef = useRef<string | null>(null);
  const killFeedRef = useRef<{ text: string; timer: number }>({ text: '', timer: 0 });
  const hudAccumRef = useRef(0);
  const lastLockTargetIdRef = useRef<number>(-1);
  const keysPressedRef = useRef<KeyboardInputMap>({});
  const tmpVecA = useRef(new THREE.Vector3());
  const tmpVecB = useRef(new THREE.Vector3());
  const tmpLook = useRef(new THREE.Vector3());

  const combatantSpecs = useMemo(() => {
    return Array.from({ length: TOTAL_COMBATANTS }, (_, idx) => {
      if (idx < humanCount) {
        const chosenIdx = playerVehicleIndices[idx] ?? idx;
        return FIRED_UP_VEHICLES[chosenIdx % FIRED_UP_VEHICLES.length];
      }
      return FIRED_UP_VEHICLES[(idx + 1) % FIRED_UP_VEHICLES.length];
    });
  }, [humanCount, playerVehicleIndices]);

  // Ensure visual registries have slots ready
  useMemo(() => {
    while (vehVisualsRef.current.length < TOTAL_COMBATANTS) {
      vehVisualsRef.current.push(createEmptyVehicleVisualRefs());
    }
  }, []);

  // Track keyboard inputs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keysPressedRef.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current[e.code] = false;
    };
    const onBlur = () => {
      keysPressedRef.current = {};
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      FiredUpAudio.stopEngineLoop();
    };
  }, []);

  // Reset / Initialize Combat Simulation State
  useEffect(() => {
    const spawned: CombatantRuntime[] = Array.from({ length: TOTAL_COMBATANTS }, (_, i) => {
      const sp = arenaSpec.spawns[i % arenaSpec.spawns.length];
      const spec = combatantSpecs[i];
      const groundY = sampleGroundTerrainY(sp.x, sp.z, arenaSpec.id);
      return {
        id: i,
        isHuman: i < humanCount,
        spec,
        pos: new THREE.Vector3(sp.x, groundY, sp.z),
        vel: new THREE.Vector3(0, 0, 0),
        heading: sp.heading,
        pitch: 0,
        roll: 0,
        speed: 0,
        steerAngle: 0,
        wheelSpin: 0,
        recoilTimer: 0,
        muzzleFlashTimer: 0,
        dustAccum: 0,
        damageSmokeAccum: 0,
        shakeTimer: 0,
        verticalVel: 0,
        airborne: false,
        onBridge: false,
        inTunnel: false,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        shieldTimer: 2.5,
        empSlowTimer: 0,
        adsActive: false,
        primaryCooldown: 0,
        secondaryWeapon: null,
        secondaryAmmo: 0,
        score: 0,
        kills: 0,
        killStreak: 0,
        respawnsLeft: INITIAL_RESPAWNS,
        eliminated: false,
        carryingBomb: false,
        incomingMissileWarning: false,
        prevB: false,
        laserBeamTimer: 0,
        laserStart: new THREE.Vector3(),
        laserEnd: new THREE.Vector3(),
        botBrain: createBotBrain(i, spec.chassisType),
      };
    });

    combatantsRef.current = spawned;

    projectilesRef.current = Array.from({ length: MAX_PROJECTILES }, () => ({
      active: false,
      kind: 'CHAINGUN',
      hydraPhase: 'climb',
      hydraTimer: 0,
      ownerId: -1,
      targetId: -1,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
      damage: 0,
      damagePctOfMaxHp: 0,
      splashRadius: 0,
      color: '#F59E0B',
    }));

    shockwavesRef.current = Array.from({ length: MAX_SHOCKWAVES }, () => ({
      active: false,
      pos: new THREE.Vector3(),
      radius: 1,
      maxRadius: 10,
      life: 0,
      maxLife: 0.4,
      color: '#F59E0B',
    }));

    const freshCrates = createArenaSupplyCrates(arenaSpec);
    supplyCratesRef.current = freshCrates;

    hillSpotIdxRef.current = 0;
    hillTimerRef.current = 36;
    const h0 = arenaSpec.hillSpots[0];
    hillPosRef.current.set(h0.x, sampleGroundTerrainY(h0.x, h0.z, arenaSpec.id) + 0.5, h0.z);
    bombPosRef.current.set(0, sampleGroundTerrainY(0, 0, arenaSpec.id) + 2.4, 0);
    targetBasePosRef.current.set(
      0,
      sampleGroundTerrainY(0, arenaSpec.bombTargetZ, arenaSpec.id) + 0.5,
      arenaSpec.bombTargetZ
    );
    matchWinnerRef.current = null;
    killFeedRef.current = { text: `${arenaSpec.name} // WEAPONS FREE`, timer: 4.5 };

    vfxRef.current?.resetAll();
  }, [arenaSpec, combatantSpecs, humanCount, resetToken]);

  const spawnProjectile = useCallback(
    (
      kind: ProjectileRuntime['kind'],
      ownerId: number,
      targetId: number,
      origin: THREE.Vector3,
      vel: THREE.Vector3,
      life: number,
      damage: number,
      damagePctOfMaxHp: number,
      splashRadius: number,
      color: string,
      hydraTimer = 0.48
    ) => {
      const pool = projectilesRef.current;
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (!p.active) {
          p.active = true;
          p.kind = kind;
          p.hydraPhase = 'climb';
          p.hydraTimer = hydraTimer;
          p.ownerId = ownerId;
          p.targetId = targetId;
          p.pos.copy(origin);
          p.vel.copy(vel);
          p.life = life;
          p.damage = damage;
          p.damagePctOfMaxHp = damagePctOfMaxHp;
          p.splashRadius = splashRadius;
          p.color = color;
          return;
        }
      }
    },
    []
  );

  const spawnShockwave = useCallback(
    (pos: THREE.Vector3, maxRadius: number, color: string, duration = 0.45) => {
      const pool = shockwavesRef.current;
      for (let i = 0; i < pool.length; i++) {
        const sw = pool[i];
        if (!sw.active) {
          sw.active = true;
          sw.pos.copy(pos);
          sw.radius = 2.0;
          sw.maxRadius = maxRadius;
          sw.life = duration;
          sw.maxLife = duration;
          sw.color = color;
          return;
        }
      }
    },
    []
  );

  const applyVehicleDamage = useCallback(
    (
      target: CombatantRuntime,
      attackerId: number,
      flatDamage: number,
      pctOfMaxHp: number,
      reasonTag: string
    ) => {
      if (target.eliminated) return;
      const combatants = combatantsRef.current;
      const attacker = combatants[attackerId];

      let dmg = flatDamage + target.maxHp * pctOfMaxHp;
      if (target.shieldTimer > 0) {
        dmg *= 0.45;
      }

      target.hp = Math.max(0, target.hp - dmg);
      target.shakeTimer = Math.max(target.shakeTimer, Math.min(0.45, 0.12 + (dmg / target.maxHp) * 0.5));

      if (target.isHuman) {
        GameEngineBridge.sendFeedbackToController(
          target.id,
          Math.round((target.hp / target.maxHp) * 100),
          Math.min(200, Math.round(dmg * 2.2)),
          0,
          2,
          0,
          1
        );
      }

      if (target.hp <= 0) {
        vfxRef.current?.spawnExplosion(target.pos.x, target.pos.y + 2.4, target.pos.z, 2.1, '#FF5500');
        vfxRef.current?.emitImpactSparks(target.pos.x, target.pos.y + 2.4, target.pos.z, '#FACC15', 22);
        spawnShockwave(target.pos, 18, '#F97316', 0.42);

        const anyHumanInvolved = target.isHuman || Boolean(attacker?.isHuman);
        if (anyHumanInvolved) {
          FiredUpAudio.playExplosion(1.1);
        }

        if (target.carryingBomb) {
          target.carryingBomb = false;
          bombPosRef.current.set(target.pos.x, target.pos.y + 2.2, target.pos.z);
        }

        if (attacker && attacker.id !== target.id) {
          attacker.kills += 1;
          attacker.killStreak += 1;
          if (gameMode === 'deathmatch') {
            attacker.score += 1;
          } else {
            attacker.score += 5;
          }
          if (attacker.killStreak % STREAK_FOR_BONUS_RESPAWN === 0) {
            attacker.respawnsLeft += 1;
            killFeedRef.current = {
              text: `${COMBATANT_CALLSIGNS[attacker.id]} // ${attacker.killStreak} STREAK (+1 RESPAWN!)`,
              timer: 4.5,
            };
          } else {
            killFeedRef.current = {
              text: `${COMBATANT_CALLSIGNS[attacker.id]} [${reasonTag}] -> ${COMBATANT_CALLSIGNS[target.id]}`,
              timer: 4.0,
            };
          }
        } else {
          killFeedRef.current = {
            text: `${COMBATANT_CALLSIGNS[target.id]} DESTROYED (${reasonTag})`,
            timer: 3.5,
          };
        }

        target.killStreak = 0;
        if (target.respawnsLeft > 0) {
          target.respawnsLeft -= 1;
          const sp =
            arenaSpec.spawns[(target.id + Math.floor(Math.random() * 4)) % arenaSpec.spawns.length];
          const gy = sampleGroundTerrainY(sp.x, sp.z, arenaSpec.id);
          target.pos.set(sp.x, gy, sp.z);
          target.vel.set(0, 0, 0);
          target.heading = sp.heading;
          target.speed = 0;
          target.hp = target.maxHp;
          target.shieldTimer = 3.0;
          target.empSlowTimer = 0;
          target.secondaryWeapon = null;
          target.secondaryAmmo = 0;
        } else {
          target.eliminated = true;
          target.speed = 0;
        }
      }
    },
    [arenaSpec, gameMode, spawnShockwave]
  );

  // Main simulation + priority-1 multi-viewport render loop
  useFrame((_state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const combatants = combatantsRef.current;
    if (combatants.length === 0) return;

    const crates = supplyCratesRef.current;
    const projectiles = projectilesRef.current;
    const shockwaves = shockwavesRef.current;

    if (!paused && !matchWinnerRef.current) {
      // Kill feed timer
      if (killFeedRef.current.timer > 0) {
        killFeedRef.current.timer = Math.max(0, killFeedRef.current.timer - dt);
      }

      // Crate respawn timers
      for (let i = 0; i < crates.length; i++) {
        if (crates[i].respawnTimer > 0) {
          crates[i].respawnTimer = Math.max(0, crates[i].respawnTimer - dt);
        }
      }

      // Mode objectives: King of the Hill
      if (gameMode === 'koth') {
        hillTimerRef.current -= dt;
        if (hillTimerRef.current <= 0) {
          hillTimerRef.current = 36;
          hillSpotIdxRef.current = (hillSpotIdxRef.current + 1) % arenaSpec.hillSpots.length;
          const nextSpot = arenaSpec.hillSpots[hillSpotIdxRef.current];
          hillPosRef.current.set(
            nextSpot.x,
            sampleGroundTerrainY(nextSpot.x, nextSpot.z, arenaSpec.id) + 0.5,
            nextSpot.z
          );
          killFeedRef.current = {
            text: `KOTH ZONE RELOCATED -> SECTOR (${nextSpot.x}m, ${nextSpot.z}m)`,
            timer: 4.0,
          };
        }

        const occupants: CombatantRuntime[] = [];
        for (let i = 0; i < combatants.length; i++) {
          const c = combatants[i];
          if (c.eliminated) continue;
          const d = Math.hypot(c.pos.x - hillPosRef.current.x, c.pos.z - hillPosRef.current.z);
          if (d <= HILL_RADIUS) occupants.push(c);
        }
        if (occupants.length === 1) {
          occupants[0].score += 2.5 * dt;
          if (occupants[0].score >= 100 && !matchWinnerRef.current) {
            matchWinnerRef.current = COMBATANT_CALLSIGNS[occupants[0].id];
            SoundFX.playFanfare();
          }
        }
      }

      // Check incoming guided missile warning flags
      for (let i = 0; i < combatants.length; i++) {
        combatants[i].incomingMissileWarning = false;
      }
      for (let i = 0; i < projectiles.length; i++) {
        const p = projectiles[i];
        if (!p.active) continue;
        if ((p.kind === 'HYDRA_JAVELIN' || p.kind === 'SEEKER_SWARM') && p.targetId >= 0) {
          const tgt = combatants[p.targetId];
          if (tgt && !tgt.eliminated) {
            tgt.incomingMissileWarning = true;
          }
        }
      }

      // Bomb run carrier logic
      let activeCarrierId = -1;
      if (gameMode === 'bombrun') {
        for (let i = 0; i < combatants.length; i++) {
          if (!combatants[i].eliminated && combatants[i].carryingBomb) {
            activeCarrierId = i;
            bombPosRef.current.set(combatants[i].pos.x, combatants[i].pos.y + 3.8, combatants[i].pos.z);
            break;
          }
        }
      }

      // Simulate each vehicle
      for (let i = 0; i < combatants.length; i++) {
        const c = combatants[i];
        if (c.eliminated) continue;

        c.shieldTimer = Math.max(0, c.shieldTimer - dt);
        c.empSlowTimer = Math.max(0, c.empSlowTimer - dt);
        c.primaryCooldown = Math.max(0, c.primaryCooldown - dt);
        c.recoilTimer = Math.max(0, c.recoilTimer - dt);
        c.muzzleFlashTimer = Math.max(0, c.muzzleFlashTimer - dt);
        c.shakeTimer = Math.max(0, c.shakeTimer - dt);
        c.laserBeamTimer = Math.max(0, c.laserBeamTimer - dt);

        const ctrl = c.isHuman
          ? samplePlayerControl(c.id, humanCount, keysPressedRef.current)
          : computeBotControl({
              bot: c,
              dt,
              arenaSpec,
              allCombatants: combatants,
              crates,
              projectiles,
              colliders,
              gameMode,
              hillPos: hillPosRef.current,
              hillRadius: HILL_RADIUS,
              bombPos: bombPosRef.current,
              bombCarrierId: activeCarrierId,
              targetBasePos: targetBasePosRef.current,
            });

        c.adsActive = ctrl.adsHeld;
        const empFactor = c.empSlowTimer > 0 ? 0.45 : 1.0;
        const maxSpeed = c.spec.topSpeed * empFactor;
        const accel = c.spec.accel * empFactor;

        c.steerAngle = ctrl.steer;

        // Acceleration / braking / drag
        if (Math.abs(ctrl.throttle) > 0.08) {
          c.speed += ctrl.throttle * accel * dt;
        } else {
          const drag = Math.sign(c.speed) * Math.min(Math.abs(c.speed), accel * 0.65 * dt);
          c.speed -= drag;
        }
        c.speed = Math.max(-maxSpeed * 0.55, Math.min(maxSpeed, c.speed));

        // Steering rate scales cleanly with speed
        const speedTurnMult =
          Math.abs(c.speed) > 4 ? Math.min(1.15, 0.45 + Math.abs(c.speed) / maxSpeed) : 0.35;
        const dirSign = c.speed < -2 ? -1 : 1;
        c.heading -= ctrl.steer * c.spec.turnRate * speedTurnMult * empFactor * dirSign * dt;

        // Forward movement
        const fwdX = Math.sin(c.heading);
        const fwdZ = Math.cos(c.heading);
        c.vel.set(fwdX * c.speed, 0, fwdZ * c.speed);

        let nextX = c.pos.x + c.vel.x * dt;
        let nextZ = c.pos.z + c.vel.z * dt;

        const pushed = resolveColliderPush(
          nextX,
          nextZ,
          c.pos.y,
          colliders,
          arenaSpec.arenaHalfSize,
          3.2
        );
        nextX = pushed.x;
        nextZ = pushed.z;
        if (pushed.hitWall) {
          const hitDot = Math.sin(c.heading) * pushed.normalX + Math.cos(c.heading) * pushed.normalZ;
          if (hitDot < -0.15) {
            c.speed *= Math.max(0.2, 1 + hitDot * 0.72);
          } else {
            c.speed *= 0.88;
          }
        }

        const pose = resolveVehicleFourWheelPose(
          nextX,
          nextZ,
          c.pos.y,
          c.heading,
          c.onBridge,
          arenaSpec.id
        );

        // Zero-lag grounded elevation tracking (eliminates ground/bridge ramp sinking)
        if (c.pos.y > pose.y + 0.65 || c.airborne) {
          c.verticalVel -= 48 * dt;
          const airY = c.pos.y + c.verticalVel * dt;
          if (airY <= pose.y) {
            c.pos.set(nextX, pose.y, nextZ);
            c.verticalVel = 0;
            c.airborne = false;
          } else {
            c.pos.set(nextX, airY, nextZ);
            c.airborne = true;
          }
        } else {
          c.pos.set(nextX, pose.y, nextZ);
          c.verticalVel = 0;
          c.airborne = false;
        }

        c.pitch = THREE.MathUtils.lerp(c.pitch, pose.pitch, Math.min(1, dt * 12));
        c.roll = THREE.MathUtils.lerp(c.roll, pose.roll, Math.min(1, dt * 12));
        c.onBridge = pose.layer === 'bridge';
        c.inTunnel = pose.layer === 'tunnel_inside';
        c.wheelSpin += c.speed * dt * 1.8;

        // Ambient wheel dust & damage smoke
        if (!c.airborne) {
          vfxRef.current?.emitWheelDust(c, arenaSpec.groundMidColor, dt);
        }
        vfxRef.current?.emitDamageSmoke(c, dt);

        // Vehicle-to-vehicle bumper ramming collisions
        for (let j = i + 1; j < combatants.length; j++) {
          const other = combatants[j];
          if (other.eliminated) continue;
          const dx = other.pos.x - c.pos.x;
          const dz = other.pos.z - c.pos.z;
          const dy = Math.abs(other.pos.y - c.pos.y);
          const dist = Math.hypot(dx, dz);
          if (dist < 6.0 && dy < 4.5 && dist > 0.001) {
            const nx = dx / dist;
            const nz = dz / dist;
            const overlap = (6.0 - dist) * 0.5;
            c.pos.x -= nx * overlap;
            c.pos.z -= nz * overlap;
            other.pos.x += nx * overlap;
            other.pos.z += nz * overlap;

            const relSpeed = Math.abs(c.speed - other.speed);
            if (relSpeed > 32) {
              if (c.isHuman || other.isHuman) {
                FiredUpAudio.playRamImpact();
              }
              vfxRef.current?.emitImpactSparks(
                (c.pos.x + other.pos.x) * 0.5,
                c.pos.y + 1.8,
                (c.pos.z + other.pos.z) * 0.5,
                '#FACC15',
                8
              );
              if (c.spec.chassisType === 'interceptor' && Math.abs(c.speed) > 45) {
                applyVehicleDamage(other, c.id, 14, 0, 'RAM PLOW');
              } else if (other.spec.chassisType === 'interceptor' && Math.abs(other.speed) > 45) {
                applyVehicleDamage(c, other.id, 14, 0, 'RAM PLOW');
              }
            }
            c.speed *= 0.78;
            other.speed *= 0.78;
          }
        }

        // Crate pickups
        for (let k = 0; k < crates.length; k++) {
          const cr = crates[k];
          if (cr.respawnTimer > 0) continue;
          const d = c.pos.distanceTo(cr.pos);
          if (d < 8.5) {
            cr.respawnTimer = cr.respawnDuration;
            if (cr.kind === 'REPAIR') {
              c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.45);
              c.shieldTimer = Math.max(c.shieldTimer, 2.5);
              if (c.isHuman) FiredUpAudio.playPickupRepair();
            } else {
              c.secondaryWeapon = cr.kind;
              c.secondaryAmmo = getWeaponInitialAmmo(cr.kind);
              if (c.isHuman) FiredUpAudio.playPickupWeapon();
            }
          }
        }

        // Bomb Run pickup / detonation
        if (gameMode === 'bombrun') {
          if (activeCarrierId < 0 && c.pos.distanceTo(bombPosRef.current) < 12.0) {
            c.carryingBomb = true;
            activeCarrierId = c.id;
            if (c.isHuman) FiredUpAudio.playPickupWeapon();
            killFeedRef.current = {
              text: `${COMBATANT_CALLSIGNS[c.id]} PICKED UP REPUBLIC WARHEAD`,
              timer: 3.5,
            };
          }
          if (
            c.carryingBomb &&
            Math.hypot(c.pos.x - targetBasePosRef.current.x, c.pos.z - targetBasePosRef.current.z) <
              BOMB_BASE_RADIUS
          ) {
            c.carryingBomb = false;
            c.score += 1;
            vfxRef.current?.spawnExplosion(
              targetBasePosRef.current.x,
              targetBasePosRef.current.y + 4,
              targetBasePosRef.current.z,
              3.2,
              '#FF5500'
            );
            spawnShockwave(targetBasePosRef.current, 55, '#EF4444', 0.75);
            FiredUpAudio.playExplosion(1.35);
            bombPosRef.current.set(0, sampleGroundTerrainY(0, 0, arenaSpec.id) + 2.4, 0);
            const flipZ =
              targetBasePosRef.current.z > 0 ? -arenaSpec.bombTargetZ : arenaSpec.bombTargetZ;
            targetBasePosRef.current.set(
              0,
              sampleGroundTerrainY(0, flipZ, arenaSpec.id) + 0.5,
              flipZ
            );
            killFeedRef.current = {
              text: `${COMBATANT_CALLSIGNS[c.id]} DETONATED REPUBLIC BASE!`,
              timer: 4.5,
            };
            if (c.score >= 3 && !matchWinnerRef.current) {
              matchWinnerRef.current = COMBATANT_CALLSIGNS[c.id];
              SoundFX.playFanfare();
            }
          }
        }

        // Fire Primary Chaingun
        if (ctrl.firePrimary && c.primaryCooldown <= 0) {
          c.primaryCooldown = (c.empSlowTimer > 0 ? 0.19 : 0.115);
          c.recoilTimer = 0.08;
          c.muzzleFlashTimer = 0.065;

          const muzzleOrigin = tmpVecA.current.set(
            c.pos.x + fwdX * 3.8,
            c.pos.y + 2.35,
            c.pos.z + fwdZ * 3.8
          );

          // Soft vertical/horizontal aim assist toward locked target
          const aimLock = findBestLockTarget(c, combatants, colliders, arenaSpec.id, 260);
          let dirX = fwdX;
          let dirY = Math.sin(c.pitch) * 0.6;
          let dirZ = fwdZ;
          if (aimLock) {
            tmpVecB.current
              .set(aimLock.pos.x, aimLock.pos.y + 1.8, aimLock.pos.z)
              .sub(muzzleOrigin)
              .normalize();
            dirX = THREE.MathUtils.lerp(dirX, tmpVecB.current.x, 0.55);
            dirY = THREE.MathUtils.lerp(dirY, tmpVecB.current.y, 0.75);
            dirZ = THREE.MathUtils.lerp(dirZ, tmpVecB.current.z, 0.55);
          }
          const projVel = new THREE.Vector3(dirX, dirY, dirZ).normalize().multiplyScalar(255);
          spawnProjectile(
            'CHAINGUN',
            c.id,
            -1,
            muzzleOrigin,
            projVel,
            1.4,
            c.spec.chaingunDamage,
            0,
            0,
            c.id < 4 ? '#FACC15' : '#FB7185'
          );

          if (c.isHuman) {
            FiredUpAudio.playChaingun();
          }
        }

        // Fire Secondary Weapon on button edge
        if (ctrl.fireSecondary && !c.prevB && c.secondaryWeapon && c.secondaryAmmo > 0) {
          const wKind = c.secondaryWeapon;
          const muzzleOrigin = tmpVecA.current.set(
            c.pos.x + fwdX * 4.0,
            c.pos.y + 2.7,
            c.pos.z + fwdZ * 4.0
          );
          const lockTgt = findBestLockTarget(c, combatants, colliders, arenaSpec.id, 440);

          if (wKind === 'LASER_1HKO') {
            c.secondaryAmmo -= 1;
            const endPt = lockTgt
              ? new THREE.Vector3(lockTgt.pos.x, lockTgt.pos.y + 1.8, lockTgt.pos.z)
              : new THREE.Vector3(
                  muzzleOrigin.x + fwdX * 360,
                  muzzleOrigin.y + Math.sin(c.pitch) * 180,
                  muzzleOrigin.z + fwdZ * 360
                );
            c.laserBeamTimer = 0.6;
            c.laserStart.copy(muzzleOrigin);
            c.laserEnd.copy(endPt);
            c.recoilTimer = 0.18;
            if (c.isHuman) FiredUpAudio.playOrbitalLaser();
            vfxRef.current?.spawnExplosion(endPt.x, endPt.y, endPt.z, 2.2, '#EF4444');
            vfxRef.current?.emitImpactSparks(endPt.x, endPt.y, endPt.z, '#FCA5A5', 22);
            if (lockTgt) {
              applyVehicleDamage(lockTgt, c.id, 999, 0, 'ORBITAL LASER');
            }
          } else if (wKind === 'EMP_BLAST') {
            c.secondaryAmmo -= 1;
            spawnShockwave(c.pos, 48, '#06B6D4', 0.55);
            vfxRef.current?.emitImpactSparks(c.pos.x, c.pos.y + 2.2, c.pos.z, '#22D3EE', 24);
            if (c.isHuman) FiredUpAudio.playEmpBlast();
            for (let t = 0; t < combatants.length; t++) {
              const other = combatants[t];
              if (other.id === c.id || other.eliminated) continue;
              if (other.pos.distanceTo(c.pos) <= 48) {
                other.empSlowTimer = 4.5;
                applyVehicleDamage(other, c.id, 0, 0.28, 'EMP SHOCKWAVE');
              }
            }
          } else if (wKind === 'HYDRA_JAVELIN') {
            c.secondaryAmmo -= 1;
            c.recoilTimer = 0.12;
            const climbVel = new THREE.Vector3(fwdX * 55, 62, fwdZ * 55);
            spawnProjectile(
              'HYDRA_JAVELIN',
              c.id,
              lockTgt ? lockTgt.id : -1,
              muzzleOrigin,
              climbVel,
              5.5,
              0,
              0.45,
              14,
              '#F59E0B',
              0.45
            );
            if (c.isHuman) FiredUpAudio.playHydraLaunch();
          } else if (wKind === 'SEEKER_SWARM') {
            const shots = Math.min(2, c.secondaryAmmo);
            c.secondaryAmmo -= shots;
            c.recoilTimer = 0.1;
            for (let s = 0; s < shots; s++) {
              const spreadAngle = c.heading + (s === 0 ? -0.14 : 0.14);
              const sv = new THREE.Vector3(
                Math.sin(spreadAngle) * 165,
                14,
                Math.cos(spreadAngle) * 165
              );
              spawnProjectile(
                'SEEKER_SWARM',
                c.id,
                lockTgt ? lockTgt.id : -1,
                muzzleOrigin,
                sv,
                4.2,
                0,
                0.22,
                11,
                '#FB923C'
              );
            }
            if (c.isHuman) FiredUpAudio.playSeekerLaunch();
          } else if (wKind === 'AT_CANNON') {
            c.secondaryAmmo -= 1;
            c.recoilTimer = 0.16;
            const dir = lockTgt
              ? tmpVecB.current
                  .set(lockTgt.pos.x, lockTgt.pos.y + 1.8, lockTgt.pos.z)
                  .sub(muzzleOrigin)
                  .normalize()
              : new THREE.Vector3(fwdX, 0.04, fwdZ).normalize();
            spawnProjectile(
              'AT_SABOT',
              c.id,
              -1,
              muzzleOrigin,
              dir.clone().multiplyScalar(295),
              2.2,
              0,
              0.55,
              6,
              '#38BDF8'
            );
            if (c.isHuman) FiredUpAudio.playSabotCannon();
          } else if (wKind === 'CLUSTER_MORTAR') {
            c.secondaryAmmo -= 1;
            c.recoilTimer = 0.18;
            const mv = new THREE.Vector3(fwdX * 115, 42, fwdZ * 115);
            spawnProjectile(
              'CLUSTER_MORTAR',
              c.id,
              -1,
              muzzleOrigin,
              mv,
              4.0,
              0,
              0.42,
              26,
              '#A855F7'
            );
            if (c.isHuman) FiredUpAudio.playMortarLaunch();
          } else {
            // DUMB_ROCKET
            c.secondaryAmmo -= 1;
            c.recoilTimer = 0.12;
            const rv = new THREE.Vector3(fwdX * 205, 4, fwdZ * 205);
            spawnProjectile(
              'ROCKET',
              c.id,
              -1,
              muzzleOrigin,
              rv,
              3.0,
              0,
              0.32,
              15,
              '#10B981'
            );
            if (c.isHuman) FiredUpAudio.playDumbRocket();
          }

          if (c.secondaryAmmo <= 0) {
            c.secondaryWeapon = null;
          }
        }
        c.prevB = ctrl.fireSecondary;
      }

      // Check Deathmatch win / survival condition
      if (gameMode === 'deathmatch' && !matchWinnerRef.current) {
        let aliveCount = 0;
        let lastAliveIdx = -1;
        for (let i = 0; i < combatants.length; i++) {
          if (combatants[i].score >= 10) {
            matchWinnerRef.current = COMBATANT_CALLSIGNS[i];
            SoundFX.playFanfare();
            break;
          }
          if (!combatants[i].eliminated) {
            aliveCount += 1;
            lastAliveIdx = i;
          }
        }
        if (!matchWinnerRef.current && aliveCount === 1 && lastAliveIdx >= 0) {
          matchWinnerRef.current = COMBATANT_CALLSIGNS[lastAliveIdx];
          SoundFX.playFanfare();
        }
      }

      // Step projectiles
      for (let i = 0; i < projectiles.length; i++) {
        const p = projectiles[i];
        if (!p.active) continue;

        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          continue;
        }

        vfxRef.current?.emitMissileTrail(p, dt);

        if (p.kind === 'HYDRA_JAVELIN') {
          if (p.hydraPhase === 'climb') {
            p.hydraTimer -= dt;
            if (p.hydraTimer <= 0) {
              p.hydraPhase = 'dive';
            }
          } else if (p.targetId >= 0) {
            const tgt = combatants[p.targetId];
            if (tgt && !tgt.eliminated) {
              // Roof-shielded underground tunnel intercepts top-attack Hydra dive
              const desired = tmpVecA.current
                .set(tgt.pos.x, tgt.inTunnel ? TUNNEL_ROOF_BOTTOM_Y + 6 : tgt.pos.y + 1.8, tgt.pos.z)
                .sub(p.pos)
                .normalize()
                .multiplyScalar(175);
              p.vel.lerp(desired, Math.min(1, dt * 6.5));
            }
          }
        } else if (p.kind === 'SEEKER_SWARM' && p.targetId >= 0) {
          const tgt = combatants[p.targetId];
          if (tgt && !tgt.eliminated) {
            const desired = tmpVecA.current
              .set(tgt.pos.x, tgt.pos.y + 1.8, tgt.pos.z)
              .sub(p.pos)
              .normalize()
              .multiplyScalar(170);
            p.vel.lerp(desired, Math.min(1, dt * 5.2));
          }
        } else if (p.kind === 'CLUSTER_MORTAR') {
          p.vel.y -= 50 * dt;
        }

        const prevPos = tmpVecB.current.copy(p.pos);
        p.pos.addScaledVector(p.vel, dt);

        // Direct vehicle hit check
        let explodedAt: THREE.Vector3 | null = null;
        for (let k = 0; k < combatants.length; k++) {
          const c = combatants[k];
          if (c.eliminated || c.id === p.ownerId) continue;
          const hitDist = p.pos.distanceTo(tmpVecA.current.set(c.pos.x, c.pos.y + 1.8, c.pos.z));
          if (hitDist < 4.2) {
            explodedAt = p.pos.clone();
            if (p.kind === 'CHAINGUN') {
              const attackerIsHuman = Boolean(combatants[p.ownerId]?.isHuman);
              if (c.isHuman || attackerIsHuman) {
                FiredUpAudio.playHitMetal(c.isHuman ? 1.0 : 0.72);
              }
            }
            applyVehicleDamage(c, p.ownerId, p.damage, p.damagePctOfMaxHp, p.kind);
            break;
          }
        }

        // World obstacle / terrain / tunnel roof collision
        if (!explodedAt) {
          const worldHit = checkProjectileWorldCollision(prevPos, p.pos, colliders, arenaSpec.id);
          if (worldHit.hit) {
            explodedAt = worldHit.hitPoint;
          }
        }

        if (explodedAt) {
          p.active = false;
          if (p.kind !== 'CHAINGUN') {
            const expScale =
              p.kind === 'CLUSTER_MORTAR'
                ? 1.9
                : p.kind === 'HYDRA_JAVELIN'
                ? 1.45
                : p.kind === 'AT_SABOT'
                ? 1.15
                : 1.25;
            vfxRef.current?.spawnExplosion(explodedAt.x, explodedAt.y, explodedAt.z, expScale, p.color);
            vfxRef.current?.emitImpactSparks(explodedAt.x, explodedAt.y, explodedAt.z, p.color, 12);

            let minHumanDist = Infinity;
            for (let h = 0; h < combatants.length; h++) {
              if (!combatants[h].isHuman) continue;
              const dHum = combatants[h].pos.distanceTo(explodedAt);
              if (dHum < minHumanDist) minHumanDist = dHum;
            }
            const attackerIsHuman = Boolean(combatants[p.ownerId]?.isHuman);
            if (minHumanDist < 190 || attackerIsHuman) {
              const distScale = minHumanDist < Infinity ? Math.max(0.28, 1 - minHumanDist / 210) : 0.6;
              FiredUpAudio.playMissileExplosion(distScale);
            }

            if (p.splashRadius > 0) {
              spawnShockwave(explodedAt, p.splashRadius, p.color, 0.36);
              for (let s = 0; s < combatants.length; s++) {
                const other = combatants[s];
                if (other.eliminated || other.id === p.ownerId) continue;
                const d = other.pos.distanceTo(explodedAt);
                if (d <= p.splashRadius && d > 4.2) {
                  const falloff = 1 - d / p.splashRadius;
                  applyVehicleDamage(
                    other,
                    p.ownerId,
                    p.damage * 0.4 * falloff,
                    p.damagePctOfMaxHp * 0.55 * falloff,
                    `${p.kind} SPLASH`
                  );
                }
              }
            }
          } else {
            vfxRef.current?.emitImpactSparks(explodedAt.x, explodedAt.y, explodedAt.z, '#FACC15', 4);
          }
        }
      }

      // Step shockwave rings
      for (let i = 0; i < shockwaves.length; i++) {
        const sw = shockwaves[i];
        if (!sw.active) continue;
        sw.life -= dt;
        if (sw.life <= 0) {
          sw.active = false;
          continue;
        }
        const t = 1 - sw.life / sw.maxLife;
        sw.radius = THREE.MathUtils.lerp(2.0, sw.maxRadius, t);
      }
    }

    // --- SYNC ALL 3D RIGS & POOLED VISUALS ---
    for (let i = 0; i < combatants.length; i++) {
      const c = combatants[i];
      const root = vehicleGroupRefs.current[i];
      const vis = vehVisualsRef.current[i];
      if (root) {
        root.visible = !c.eliminated;
        root.position.copy(c.pos);
        root.rotation.order = 'YXZ';
        root.rotation.y = c.heading;
        root.rotation.x = -c.pitch;
        root.rotation.z = -c.roll;
      }
      if (vis) {
        for (let w = 0; w < vis.wheelSteerPivots.length; w++) {
          const piv = vis.wheelSteerPivots[w];
          if (piv) piv.rotation.y = -c.steerAngle * 0.38;
        }
        for (let w = 0; w < vis.wheelSpinGroups.length; w++) {
          const sp = vis.wheelSpinGroups[w];
          if (sp) sp.rotation.x = c.wheelSpin;
        }
        if (vis.treadTex) {
          vis.treadTex.offset.y -= c.speed * dt * 0.25;
        }
        if (vis.radarDishGroup) {
          vis.radarDishGroup.rotation.y += 2.4 * dt;
        }
        if (vis.barrelRecoilGroup) {
          const targetZ = c.recoilTimer > 0 ? -0.45 : 0;
          vis.barrelRecoilGroup.position.z = THREE.MathUtils.lerp(
            vis.barrelRecoilGroup.position.z,
            targetZ,
            Math.min(1, dt * 28)
          );
        }
        if (vis.muzzleFlashGroup) {
          vis.muzzleFlashGroup.visible = c.muzzleFlashTimer > 0 && !c.eliminated;
          if (vis.muzzleFlashGroup.visible && vis.muzzleFlashMat?.uniforms?.uFrame) {
            vis.muzzleFlashMat.uniforms.uFrame.value = Math.floor(Math.random() * 4);
          }
        }
        if (vis.bombBeaconMesh) {
          vis.bombBeaconMesh.visible = c.carryingBomb && !c.eliminated;
          if (vis.bombBeaconMesh.visible) {
            vis.bombBeaconMesh.rotation.y += dt * 4.0;
          }
        }
        if (vis.shieldGroup) {
          vis.shieldGroup.visible = c.shieldTimer > 0 && !c.eliminated;
          if (vis.shieldGroup.visible) {
            vis.shieldGroup.rotation.y += dt * 2.2;
          }
        }
      }

      // Sync Orbital Laser beam
      const lzr = laserLineRefs.current[i];
      if (lzr) {
        lzr.visible = c.laserBeamTimer > 0;
        if (lzr.visible) {
          tmpVecA.current.lerpVectors(c.laserStart, c.laserEnd, 0.5);
          lzr.position.copy(tmpVecA.current);
          lzr.lookAt(c.laserEnd);
          const len = Math.max(1, c.laserStart.distanceTo(c.laserEnd));
          lzr.scale.set(1, 1, len);
        }
      }
    }

    // Sync Floating Weapon Pickup Meshes
    for (let i = 0; i < crates.length; i++) {
      const grp = crateGroupRefs.current[i];
      if (!grp) continue;
      const cr = crates[i];
      grp.visible = cr.respawnTimer <= 0;
      if (grp.visible) {
        grp.rotation.y += dt * 1.85;
        grp.position.y = Math.sin(performance.now() * 0.0035 + i) * 0.42;
      }
    }

    // Sync KOTH / Bomb Run Arena Markers
    if (hillRingRef.current) {
      hillRingRef.current.visible = gameMode === 'koth';
      if (hillRingRef.current.visible) {
        hillRingRef.current.position.copy(hillPosRef.current);
        hillRingRef.current.rotation.y += dt * 0.5;
      }
    }
    if (pickupBombMeshRef.current && targetBaseGroupRef.current) {
      if (gameMode === 'bombrun') {
        const anyCarried = combatants.some((c) => !c.eliminated && c.carryingBomb);
        pickupBombMeshRef.current.visible = !anyCarried;
        pickupBombMeshRef.current.position.copy(bombPosRef.current);
        pickupBombMeshRef.current.rotation.y += dt * 2.5;
        targetBaseGroupRef.current.visible = true;
        targetBaseGroupRef.current.position.copy(targetBasePosRef.current);
      } else {
        pickupBombMeshRef.current.visible = false;
        targetBaseGroupRef.current.visible = false;
      }
    }

    // Sync Projectile Pool Visuals
    for (let i = 0; i < projectiles.length; i++) {
      const pEntry = projRefs.current[i];
      if (!pEntry || !pEntry.group) continue;
      const p = projectiles[i];
      pEntry.group.visible = p.active;
      if (!p.active) continue;

      pEntry.group.position.copy(p.pos);
      tmpLook.current.set(p.pos.x + p.vel.x, p.pos.y + p.vel.y, p.pos.z + p.vel.z);
      pEntry.group.lookAt(tmpLook.current);

      if (pEntry.coreMat) {
        pEntry.coreMat.color.set(p.color);
      }
      const isMissile = p.kind === 'HYDRA_JAVELIN' || p.kind === 'SEEKER_SWARM' || p.kind === 'ROCKET';
      if (pEntry.finGroup) {
        pEntry.finGroup.visible = isMissile;
      }
      const sc = p.kind === 'CHAINGUN' ? 0.48 : p.kind === 'CLUSTER_MORTAR' ? 1.35 : 1.0;
      pEntry.group.scale.setScalar(sc);
    }

    // Sync Shockwave Pool Visuals
    for (let i = 0; i < shockwaves.length; i++) {
      const swEntry = shockRefs.current[i];
      if (!swEntry || !swEntry.group) continue;
      const sw = shockwaves[i];
      swEntry.group.visible = sw.active;
      if (!sw.active) continue;

      swEntry.group.position.copy(sw.pos);
      swEntry.group.scale.set(sw.radius, Math.max(0.2, sw.radius * 0.65), sw.radius);
      const alpha = Math.max(0, Math.min(1, sw.life / sw.maxLife));
      if (swEntry.ringMat) {
        swEntry.ringMat.color.set(sw.color);
        swEntry.ringMat.opacity = alpha * 0.9;
      }
      if (swEntry.domeMat) {
        swEntry.domeMat.color.set(sw.color);
        swEntry.domeMat.opacity = alpha * 0.28;
      }
    }

    // --- MULTI-VIEWPORT SCISSOR CAMERA RENDERING ---
    const resolvedViewCount =
      splitMode === '1p'
        ? 1
        : splitMode === '2p'
        ? 2
        : splitMode === '4p'
        ? 4
        : humanCount <= 1
        ? 1
        : humanCount === 2
        ? 2
        : 4;

    const perspCam = camera as THREE.PerspectiveCamera;
    const prevAutoClear = gl.autoClear;
    gl.autoClear = false;
    gl.setScissorTest(false);
    gl.clear();

    for (let vpIdx = 0; vpIdx < resolvedViewCount; vpIdx++) {
      const c = combatants[vpIdx % combatants.length];
      let cssLeft = 0;
      let cssTop = 0;
      let vw = size.width;
      let vh = size.height;

      if (resolvedViewCount === 2) {
        vw = Math.floor(size.width * 0.5);
        cssLeft = vpIdx * vw;
      } else if (resolvedViewCount === 4) {
        vw = Math.floor(size.width * 0.5);
        vh = Math.floor(size.height * 0.5);
        cssLeft = (vpIdx % 2) * vw;
        cssTop = Math.floor(vpIdx / 2) * vh;
      }

      const vyBottom = size.height - cssTop - vh;
      gl.setViewport(cssLeft, vyBottom, vw, vh);
      gl.setScissor(cssLeft, vyBottom, vw, vh);
      gl.setScissorTest(true);

      perspCam.aspect = vw / Math.max(1, vh);
      perspCam.near = 0.6;
      perspCam.far = 6500;
      perspCam.fov = c.adsActive ? 40 : 62 + Math.min(12, Math.abs(c.speed) * 0.1);
      perspCam.updateProjectionMatrix();

      const fwdX = Math.sin(c.heading);
      const fwdZ = Math.cos(c.heading);
      const chaseDist = c.adsActive ? 10.5 : 14.5 + Math.min(4.5, Math.abs(c.speed) * 0.045);
      const chaseHeight = c.adsActive ? 5.2 : 6.8;

      let camX = c.pos.x - fwdX * chaseDist;
      let camY = c.pos.y + chaseHeight;
      let camZ = c.pos.z - fwdZ * chaseDist;

      if (c.inTunnel) {
        camY = Math.min(camY, TUNNEL_ROOF_BOTTOM_Y - 2.2);
      } else {
        camY = Math.max(camY, sampleGroundTerrainY(camX, camZ, arenaSpec.id) + 2.4);
      }

      if (c.shakeTimer > 0) {
        const amp = Math.min(0.85, c.shakeTimer * 1.9);
        camX += (Math.random() - 0.5) * amp;
        camY += (Math.random() - 0.5) * amp;
        camZ += (Math.random() - 0.5) * amp;
      }

      perspCam.position.set(camX, camY, camZ);
      tmpLook.current.set(
        c.pos.x + fwdX * (c.adsActive ? 48 : 26),
        c.pos.y + 2.5,
        c.pos.z + fwdZ * (c.adsActive ? 48 : 26)
      );
      perspCam.lookAt(tmpLook.current);
      perspCam.updateMatrixWorld();

      gl.clear(true, true, false);
      gl.render(scene, perspCam);
    }

    gl.setScissorTest(false);
    gl.autoClear = prevAutoClear;

    const p1 = combatants[0];
    const engineActive = !paused && !matchWinnerRef.current && Boolean(p1 && !p1.eliminated);
    const speedRatio = p1 ? Math.abs(p1.speed) / Math.max(1, p1.spec.topSpeed) : 0;
    FiredUpAudio.updateEngineLoop(p1 ? p1.spec.chassisType : 'buggy', speedRatio, engineActive);

    // --- THROTTLED HUD SNAPSHOT (~15 Hz) ---
    hudAccumRef.current += dt;
    if (hudAccumRef.current >= 0.066) {
      hudAccumRef.current = 0;

      const sortedIds = [...combatants]
        .sort((a, b) => b.score - a.score || b.kills - a.kills)
        .map((x) => x.id);

      const viewports: ViewportHudSnapshot[] = [];
      for (let vpIdx = 0; vpIdx < resolvedViewCount; vpIdx++) {
        const c = combatants[vpIdx % combatants.length];
        const lockTgt = findBestLockTarget(c, combatants, colliders, arenaSpec.id, 440);
        if (vpIdx === 0) {
          const lockId = !paused && !matchWinnerRef.current && !c.eliminated && lockTgt ? lockTgt.id : -1;
          if (lockId >= 0 && lockId !== lastLockTargetIdRef.current) {
            FiredUpAudio.playLockOn();
          }
          lastLockTargetIdRef.current = lockId;
        }
        const inHill =
          gameMode === 'koth' &&
          Math.hypot(c.pos.x - hillPosRef.current.x, c.pos.z - hillPosRef.current.z) <= HILL_RADIUS;

        viewports.push({
          slotIdx: vpIdx,
          callsign: COMBATANT_CALLSIGNS[c.id],
          vehicleName: c.spec.name,
          portraitPath: c.spec.portraitPath,
          color: COMBATANT_COLORS[c.id],
          isHuman: c.isHuman,
          hp: Math.ceil(c.hp),
          maxHp: c.maxHp,
          speedKmh: Math.round(Math.abs(c.speed) * 2.2),
          adsActive: c.adsActive,
          inTunnel: c.inTunnel,
          onBridge: c.onBridge,
          incomingMissileWarning: c.incomingMissileWarning,
          lockedTargetName: lockTgt ? COMBATANT_CALLSIGNS[lockTgt.id] : null,
          score: gameMode === 'koth' ? Math.floor(c.score) : c.score,
          targetScore: gameMode === 'koth' ? 100 : gameMode === 'bombrun' ? 3 : 10,
          kills: c.kills,
          killStreak: c.killStreak,
          respawnsLeft: c.respawnsLeft,
          eliminated: c.eliminated,
          carryingBomb: c.carryingBomb,
          inHill,
          secondaryWeapon: c.secondaryWeapon,
          secondaryAmmo: c.secondaryAmmo,
          rank: sortedIds.indexOf(c.id) + 1,
          x: c.pos.x,
          z: c.pos.z,
          heading: c.heading,
        });
      }

      const radarBlips: RadarBlip[] = combatants.map((c) => ({
        id: c.id,
        x: c.pos.x,
        z: c.pos.z,
        heading: c.heading,
        color: COMBATANT_COLORS[c.id],
        isHuman: c.isHuman,
        eliminated: c.eliminated,
      }));

      const crateStatuses: CrateRadarStatus[] = crates.map((cr) => ({
        id: cr.id,
        kind: cr.kind,
        x: cr.pos.x,
        z: cr.pos.z,
        ready: cr.respawnTimer <= 0,
      }));

      onHudUpdate({
        viewports,
        radarBlips,
        crateStatuses,
        hillPos:
          gameMode === 'koth' ? { x: hillPosRef.current.x, z: hillPosRef.current.z } : null,
        bombState:
          gameMode === 'bombrun'
            ? {
                x: bombPosRef.current.x,
                z: bombPosRef.current.z,
                baseX: targetBasePosRef.current.x,
                baseZ: targetBasePosRef.current.z,
                carried: combatants.some((c) => !c.eliminated && c.carryingBomb),
              }
            : null,
        winnerCallsign: matchWinnerRef.current,
        killFeedBanner: killFeedRef.current.timer > 0 ? killFeedRef.current.text : null,
      });
    }
  }, 1);

  return (
    <>
      <FiredUpArenaEnvironment
        arenaSpec={arenaSpec}
        supplyCrates={initialCrates}
        crateMeshRefs={crateGroupRefs}
        hillRingRef={hillRingRef}
        pickupBombMeshRef={pickupBombMeshRef}
        targetBaseGroupRef={targetBaseGroupRef}
      />

      {combatantSpecs.map((spec, cIdx) => (
        <group
          key={`veh-wrap-${cIdx}-${spec.chassisType}`}
          ref={(g) => {
            vehicleGroupRefs.current[cIdx] = g;
          }}
        >
          <FiredUpVehicleMesh
            spec={spec}
            teamColor={COMBATANT_COLORS[cIdx]}
            carIdx={cIdx}
            visualsRegistry={vehVisualsRef}
          />
        </group>
      ))}

      <FiredUpCombatPools
        projRefs={projRefs}
        shockRefs={shockRefs}
        laserRefs={laserLineRefs}
      />

      <FiredUpVfxSystem ref={vfxRef} />
    </>
  );
};

const FiredUpTacticalRadar: React.FC<{ hud: FiredUpHudSnapshot; arenaSpec: ArenaMapSpec }> = ({
  hud,
  arenaSpec,
}) => {
  const arenaHalfSize = arenaSpec.arenaHalfSize;
  const toMap = (coord: number) => 76 + (coord / arenaHalfSize) * 68;
  const p1 = hud.viewports[0];

  return (
    <div className="pointer-events-none select-none rounded-xl border border-white/12 bg-[#090B0E]/90 p-2.5 shadow-2xl backdrop-blur-md">
      <div className="mb-1 flex items-center justify-between font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-[#F59E0B]">
        <span>{arenaHalfSize * 2}M RADAR</span>
        <span className="text-zinc-400">{arenaSpec.sizeTier}</span>
      </div>
      <svg width={152} height={152} viewBox="0 0 152 152" className="block rounded bg-[#0D1116]">
        {/* Outer perimeter & sector crosshairs */}
        <rect x={8} y={8} width={136} height={136} fill="none" stroke="#27272A" strokeWidth={1} />
        <line x1={76} y1={8} x2={76} y2={144} stroke="#1F2937" strokeDasharray="2 3" />
        <line x1={8} y1={76} x2={144} y2={76} stroke="#1F2937" strokeDasharray="2 3" />

        {/* Map-Specific Architecture Schematic */}
        {arenaSpec.id === 'iron-quarry' && (
          <>
            <circle cx={76} cy={76} r={24} fill="#F97316" fillOpacity={0.12} stroke="#F97316" strokeWidth={1.2} />
            <circle cx={76} cy={76} r={42} fill="none" stroke="#52525B" strokeDasharray="3 3" strokeWidth={1} />
            {[-95, 95].map((px) =>
              [-95, 95].map((pz) => (
                <rect
                  key={`qp-${px}-${pz}`}
                  x={toMap(px) - 2}
                  y={toMap(pz) - 2}
                  width={4}
                  height={4}
                  fill="#94A3B8"
                />
              ))
            )}
          </>
        )}

        {arenaSpec.id === 'arctic-outpost' && (
          <>
            <ellipse
              cx={76}
              cy={76}
              rx={(250 / arenaHalfSize) * 68}
              ry={(190 / arenaHalfSize) * 68}
              fill="#38BDF8"
              fillOpacity={0.18}
              stroke="#38BDF8"
              strokeWidth={1.2}
            />
            {[-420, 420].map((rz) => (
              <polygon
                key={`ar-${rz}`}
                points={`76,${toMap(rz) - 4} 80,${toMap(rz)} 76,${toMap(rz) + 4} 72,${toMap(rz)}`}
                fill="#38BDF8"
              />
            ))}
          </>
        )}

        {arenaSpec.hasCentralBridge && (
          <>
            <rect
              x={toMap(-BRIDGE_HALF_LEN)}
              y={74.5}
              width={toMap(BRIDGE_HALF_LEN) - toMap(-BRIDGE_HALF_LEN)}
              height={3}
              fill="#64748B"
              opacity={0.75}
            />
            <rect
              x={toMap(-180)}
              y={toMap(NORTH_TUNNEL_Z) - 1.5}
              width={toMap(180) - toMap(-180)}
              height={3}
              fill="#F59E0B"
              opacity={0.45}
            />
            <rect
              x={toMap(-180)}
              y={toMap(SOUTH_TUNNEL_Z) - 1.5}
              width={toMap(180) - toMap(-180)}
              height={3}
              fill="#F59E0B"
              opacity={0.45}
            />
          </>
        )}

        {/* KOTH Zone */}
        {hud.hillPos && (
          <circle
            cx={toMap(hud.hillPos.x)}
            cy={toMap(hud.hillPos.z)}
            r={6}
            fill="#10B981"
            fillOpacity={0.25}
            stroke="#10B981"
            strokeWidth={1.2}
          />
        )}

        {/* Bomb Run Markers */}
        {hud.bombState && (
          <>
            <rect
              x={toMap(hud.bombState.baseX) - 4}
              y={toMap(hud.bombState.baseZ) - 4}
              width={8}
              height={8}
              fill="none"
              stroke="#EF4444"
              strokeWidth={1.5}
            />
            <circle
              cx={toMap(hud.bombState.x)}
              cy={toMap(hud.bombState.z)}
              r={3}
              fill="#F59E0B"
            />
          </>
        )}

        {/* Supply & Super Weapon Crates */}
        {hud.crateStatuses.map((cr) => {
          const cx = toMap(cr.x);
          const cy = toMap(cr.z);
          if (!cr.ready) {
            return <circle key={cr.id} cx={cx} cy={cy} r={1.2} fill="#3F3F46" />;
          }
          const isSuper = cr.kind === 'LASER_1HKO' || cr.kind === 'HYDRA_JAVELIN';
          const col = cr.kind === 'REPAIR' ? '#10B981' : WEAPON_COLORS[cr.kind];
          return isSuper ? (
            <polygon
              key={cr.id}
              points={`${cx},${cy - 3.5} ${cx + 3.5},${cy} ${cx},${cy + 3.5} ${cx - 3.5},${cy}`}
              fill={col}
            />
          ) : (
            <rect key={cr.id} x={cx - 1.6} y={cy - 1.6} width={3.2} height={3.2} fill={col} />
          );
        })}

        {/* Combatant Blips */}
        {hud.radarBlips.map((b) => {
          if (b.eliminated) return null;
          const bx = toMap(b.x);
          const bz = toMap(b.z);
          return (
            <g key={b.id} transform={`translate(${bx}, ${bz})`}>
              {b.id === 0 && p1 && (
                <line
                  x1={0}
                  y1={0}
                  x2={Math.sin(p1.heading) * 10}
                  y2={Math.cos(p1.heading) * 10}
                  stroke="#FFFFFF"
                  strokeWidth={1.2}
                />
              )}
              <circle r={b.isHuman ? 3.2 : 2.5} fill={b.color} stroke="#090B0E" strokeWidth={0.8} />
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const FiredUpGame: React.FC<FiredUpGameProps> = ({ onExitGame, onOpenPairing }) => {
  const connectedCount = useConsoleConnectionStore((s) => s.connectedCount);

  const [phase, setPhase] = useState<GamePhase>('lobby_garage');
  const [gameMode, setGameMode] = useState<FiredUpMode>('deathmatch');
  const [splitMode, setSplitMode] = useState<SplitMode>('auto');
  const [playerVehicles, setPlayerVehicles] = useState<number[]>([0, 1, 2, 3]);
  const [activeGarageSlot, setActiveGarageSlot] = useState<number>(0);
  const [selectedArenaIdx, setSelectedArenaIdx] = useState<number>(0);
  const [muted, setMuted] = useState<boolean>(false);
  const [paused, setPaused] = useState<boolean>(false);
  const [resetToken, setResetToken] = useState<number>(0);
  const [hud, setHud] = useState<FiredUpHudSnapshot | null>(null);

  const humanCount = Math.max(
    1,
    splitMode === '1p'
      ? 1
      : splitMode === '2p'
      ? 2
      : splitMode === '4p'
      ? 4
      : Math.max(1, connectedCount)
  );

  const selectedArena = FIRED_UP_ARENAS[selectedArenaIdx] ?? FIRED_UP_ARENAS[0];

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    SoundFX.setEnabled(!next);
    FiredUpAudio.setMuted(next);
  };

  useEffect(() => {
    FiredUpAudio.preload();
    return () => {
      FiredUpAudio.stopEngineLoop();
    };
  }, []);

  useEffect(() => {
    if (phase !== 'combat' || paused) {
      FiredUpAudio.stopEngineLoop();
    }
  }, [phase, paused]);

  // Menu gamepad & Enter navigation
  useEffect(() => {
    if (phase === 'combat') return;

    const unsubDir = GameEngineBridge.onDirection((dir, slot) => {
      SoundFX.playArcadeWheel();
      if (phase === 'lobby_garage') {
        const sIdx = slot < MAX_PLAYERS ? slot : 0;
        setActiveGarageSlot(sIdx);
        setPlayerVehicles((prev) => {
          const next = [...prev];
          const delta = dir === 'right' || dir === 'down' ? 1 : -1;
          next[sIdx] = (next[sIdx] + delta + FIRED_UP_VEHICLES.length) % FIRED_UP_VEHICLES.length;
          return next;
        });
      } else if (phase === 'lobby_vote') {
        const delta = dir === 'right' || dir === 'down' ? 1 : -1;
        setSelectedArenaIdx((prev) => (prev + delta + FIRED_UP_ARENAS.length) % FIRED_UP_ARENAS.length);
      }
    });

    const unsubBtn = GameEngineBridge.onButtonPress((btn) => {
      if (btn === 'A' || btn === 'START') {
        SoundFX.playFanfare();
        if (phase === 'lobby_garage') setPhase('lobby_vote');
        else if (phase === 'lobby_vote') {
          setPaused(false);
          setResetToken((t) => t + 1);
          setPhase('combat');
        }
      } else if (btn === 'B') {
        SoundFX.playTabSwitch();
        if (phase === 'lobby_vote') setPhase('lobby_garage');
      }
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        SoundFX.playFanfare();
        if (phase === 'lobby_garage') setPhase('lobby_vote');
        else if (phase === 'lobby_vote') {
          setPaused(false);
          setResetToken((t) => t + 1);
          setPhase('combat');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      unsubDir();
      unsubBtn();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [phase]);

  // --- PHASE 1: TACTICAL HANGAR ---
  if (phase === 'lobby_garage') {
    const focusedIdx = playerVehicles[activeGarageSlot] ?? 0;
    const focusedSpec = FIRED_UP_VEHICLES[focusedIdx] ?? FIRED_UP_VEHICLES[0];
    const slotAccent = PLAYER_COLORS[activeGarageSlot] || '#F59E0B';

    return (
      <div className="flex min-h-[100dvh] w-full flex-col bg-[#0B0C10] text-zinc-100 select-none">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#11131A]/90 backdrop-blur-xl px-5 py-3">
          <div className="flex items-center gap-3.5">
            <button
              onClick={onExitGame}
              className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.05] px-4 py-1.5 font-mono text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1] hover:text-white"
            >
              <ArrowLeft size={15} weight="bold" />
              <span>OVERCADE HUB</span>
            </button>
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-[#FF5500]">
                FIRED UP // MERCENARY MOTOR POOL
              </div>
              <h1 className="text-lg font-bold tracking-tight text-white">
                CHASSIS &amp; COMMANDER HANGAR
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Switcher */}
            <div className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#090A0F] p-1">
              {(['deathmatch', 'koth', 'bombrun'] as FiredUpMode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => {
                    SoundFX.playTabSwitch();
                    setGameMode(m);
                  }}
                  className={`rounded-full px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider transition ${
                    gameMode === m
                      ? 'bg-white text-[#0B0C10] shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {m === 'deathmatch' ? 'DEATHMATCH' : m === 'koth' ? 'KING OF THE HILL' : 'BOMB RUN'}
                </button>
              ))}
            </div>

            {/* Split-Screen Switcher */}
            <div className="flex items-center gap-0.5 rounded-full border border-white/10 bg-[#090A0F] p-1">
              {(['auto', '1p', '2p', '4p'] as SplitMode[]).map((sm) => (
                <button
                  key={sm}
                  onClick={() => {
                    SoundFX.playTabSwitch();
                    setSplitMode(sm);
                  }}
                  className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-bold uppercase transition ${
                    splitMode === sm
                      ? 'bg-[#F59E0B] text-[#0B0C10]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {sm.toUpperCase()}
                </button>
              ))}
            </div>

            {onOpenPairing && (
              <button
                onClick={onOpenPairing}
                className="flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/12 px-3.5 py-1.5 font-mono text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
              >
                <QrCode size={15} />
                <span>PAIR ({connectedCount})</span>
              </button>
            )}

            <button
              onClick={handleToggleMute}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-200 transition hover:bg-white/[0.1] hover:text-white"
              title="Toggle Audio"
            >
              {muted ? <SpeakerSlash size={16} /> : <SpeakerHigh size={16} />}
            </button>
          </div>
        </header>

        {/* Hangar Main Grid */}
        <div className="grid flex-1 grid-cols-1 lg:grid-cols-12">
          {/* Left 7 Cols: Centered 3D Hero Turntable Showcase */}
          <div className="relative flex min-h-[380px] flex-col border-b border-white/10 bg-[#080A0D] lg:col-span-7 lg:border-b-0 lg:border-r">
            <Canvas
              shadows
              dpr={[1, 1.5]}
              camera={{ position: [0, 3.6, 10.6], fov: 40 }}
              gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.08 }}
              className="h-full w-full"
            >
              <FiredUpHangarScene
                selectedVehicles={playerVehicles}
                activeSlot={activeGarageSlot}
                humanCount={humanCount}
              />
            </Canvas>

            {/* Clean Top-Left Turntable Badge */}
            <div className="pointer-events-none absolute top-4 left-4 flex items-center gap-2 rounded-full border border-white/12 bg-[#11131A]/85 px-3 py-1 backdrop-blur-md font-mono text-[11px]">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: slotAccent }}
              />
              <span className="font-bold text-white">
                P{activeGarageSlot + 1} TURNTABLE // {focusedSpec.name}
              </span>
            </div>

            {/* Clean Bottom Controls Strip */}
            <div className="pointer-events-none absolute inset-x-4 bottom-4 flex flex-wrap items-center justify-between gap-3">
              <div className="rounded-xl border border-white/10 bg-[#11131A]/85 px-3.5 py-2 backdrop-blur-md font-mono text-[11px] text-zinc-300">
                <span className="text-white font-semibold">DRIVE</span> WASD / ARROWS{' '}
                <span className="text-zinc-600 px-1">|</span>{' '}
                <span className="text-white font-semibold">GUN</span> SPACE{' '}
                <span className="text-zinc-600 px-1">|</span>{' '}
                <span className="text-white font-semibold">MISSILE</span> E{' '}
                <span className="text-zinc-600 px-1">|</span>{' '}
                <span className="text-white font-semibold">LOCK-ON</span> SHIFT
              </div>
              <div className="hidden sm:block rounded-xl border border-white/10 bg-[#11131A]/85 px-3 py-2 backdrop-blur-md font-mono text-[11px] text-amber-300 font-bold">
                {gameMode.toUpperCase()} // {humanCount}P + {TOTAL_COMBATANTS - humanCount} AI
              </div>
            </div>
          </div>

          {/* Right 5 Cols: Commander & Vehicle Dossier + 5-Unit Visual Grid */}
          <div className="flex flex-col justify-between gap-5 bg-[#0D0F14] p-5 sm:p-6 lg:col-span-5">
            <div className="space-y-4">
              {/* Active Player Slot Selector */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {Array.from({ length: humanCount }).map((_, idx) => {
                    const pCol = PLAYER_COLORS[idx] || '#F59E0B';
                    const isSlotActive = activeGarageSlot === idx;
                    return (
                      <button
                        key={idx}
                        onClick={() => {
                          SoundFX.playTabSwitch();
                          setActiveGarageSlot(idx);
                        }}
                        className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 font-mono text-xs font-bold uppercase transition ${
                          isSlotActive
                            ? 'border-white/30 bg-white/12 text-white shadow-sm'
                            : 'border-white/10 bg-[#12141B] text-zinc-400 hover:text-white'
                        }`}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: pCol }}
                        />
                        <span>P{idx + 1} UNIT</span>
                      </button>
                    );
                  })}
                </div>
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-zinc-400">
                  UNIT {focusedIdx + 1} / {FIRED_UP_VEHICLES.length}
                </span>
              </div>

              {/* Focused Commander & Chassis Dossier Card */}
              <div className="rounded-2xl border border-white/10 bg-[#12141B] p-4 sm:p-5 space-y-4 shadow-xl">
                <div className="flex items-start gap-4">
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-[#090A0F] p-1">
                    <img
                      src={focusedSpec.portraitPath}
                      alt={focusedSpec.driver}
                      className="pixel-art h-full w-full object-contain"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#F59E0B]">
                        {focusedSpec.driver}
                      </span>
                      <span className="rounded-full border border-emerald-400/30 bg-emerald-500/12 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                        HP {focusedSpec.maxHp}
                      </span>
                    </div>
                    <h2 className="mt-0.5 text-xl font-bold tracking-tight text-white">
                      {focusedSpec.name}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                      {focusedSpec.tagline}
                    </p>
                  </div>
                </div>

                {/* Visual Stat Bars */}
                <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-white/10 pt-3.5 font-mono text-[10px]">
                  {[
                    { label: 'SPEED', val: focusedSpec.speedStat, color: '#38BDF8' },
                    { label: 'ARMOR', val: focusedSpec.armorStat, color: '#10B981' },
                    { label: 'FIREPOWER', val: focusedSpec.firepowerStat, color: '#FF5500' },
                    { label: 'HANDLING', val: focusedSpec.handlingStat, color: '#F59E0B' },
                  ].map((st) => (
                    <div key={st.label} className="space-y-1">
                      <div className="flex items-center justify-between text-zinc-400">
                        <span>{st.label}</span>
                        <span className="font-bold text-white">{st.val}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${st.val}%`, backgroundColor: st.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 5-Unit Visual Portrait Selector Strip */}
              <div>
                <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-400">
                  SELECT COMMANDER &amp; CHASSIS
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {FIRED_UP_VEHICLES.map((veh, vIdx) => {
                    const selected = playerVehicles[activeGarageSlot] === vIdx;
                    const shortDriver = veh.driver.split('//')[0].trim();
                    return (
                      <button
                        key={veh.id}
                        onClick={() => {
                          SoundFX.playArcadeWheel();
                          setPlayerVehicles((prev) => {
                            const next = [...prev];
                            next[activeGarageSlot] = vIdx;
                            return next;
                          });
                        }}
                        className={`group flex flex-col items-center rounded-xl border p-2 text-center transition ${
                          selected
                            ? 'border-[#F59E0B] bg-[#F59E0B]/15 ring-1 ring-[#F59E0B]/50 -translate-y-0.5'
                            : 'border-white/10 bg-[#12141B] hover:border-white/35'
                        }`}
                      >
                        <div className="aspect-square w-full overflow-hidden rounded-lg bg-[#090A0F] p-1">
                          <img
                            src={veh.portraitPath}
                            alt={veh.driver}
                            className="pixel-art h-full w-full object-contain transition-transform duration-150 group-hover:scale-105"
                          />
                        </div>
                        <span className="mt-1.5 w-full truncate font-mono text-[10px] font-bold text-white">
                          {shortDriver}
                        </span>
                        <span className="w-full truncate font-mono text-[8.5px] text-zinc-400">
                          {veh.name.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <button
              onClick={() => {
                SoundFX.playFanfare();
                setPhase('lobby_vote');
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3.5 font-mono text-xs font-bold uppercase tracking-[0.18em] text-[#0B0C10] shadow-lg transition hover:bg-zinc-100 active:scale-[0.98]"
            >
              <MapPin size={17} weight="bold" />
              <span>DEPLOY TO SECTOR BRIEFING</span>
              <span className="rounded bg-[#0B0C10]/10 px-1.5 py-0.5 text-[10px]">ENTER</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- PHASE 2: SECTOR VOTE ---
  if (phase === 'lobby_vote') {
    return (
      <div className="flex min-h-[100dvh] w-full flex-col justify-between bg-[#0B0C10] p-6 text-zinc-100 select-none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <button
            onClick={() => {
              SoundFX.playTabSwitch();
              setPhase('lobby_garage');
            }}
            className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.05] px-4 py-2 font-mono text-xs font-semibold text-zinc-200 hover:bg-white/[0.1] hover:text-white transition"
          >
            <ArrowLeft size={15} weight="bold" />
            BACK TO HANGAR
          </button>
          <div className="text-right">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-[#FF5500]">
              WARZONE SELECTION // 2080M OPERATIONS
            </div>
            <div className="text-sm font-bold uppercase text-white">
              MODE: {gameMode.toUpperCase()} // {humanCount}P + {TOTAL_COMBATANTS - humanCount} AI BOTS
            </div>
          </div>
        </div>

        <div className="my-6 grid grid-cols-1 gap-5 lg:grid-cols-3">
          {FIRED_UP_ARENAS.map((arena, idx) => {
            const active = selectedArenaIdx === idx;
            const half = arena.arenaHalfSize;
            const mapPt = (v: number) => 48 + (v / half) * 40;
            return (
              <button
                key={arena.id}
                onClick={() => {
                  SoundFX.playArcadeWheel();
                  setSelectedArenaIdx(idx);
                }}
                className={`flex flex-col justify-between rounded-2xl border-2 p-5 text-left transition ${
                  active
                    ? 'border-[#F59E0B] bg-[#141720] shadow-2xl ring-2 ring-[#F59E0B]/30'
                    : 'border-white/10 bg-[#11131A] hover:border-white/35'
                }`}
              >
                <div>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span
                      className="rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider"
                      style={{
                        borderColor: `${arena.accentColor}55`,
                        backgroundColor: `${arena.accentColor}1A`,
                        color: arena.accentColor,
                      }}
                    >
                      {arena.sizeLabel}
                    </span>
                    <div className="flex gap-1">
                      <span
                        className="h-3.5 w-3.5 rounded-sm border border-white/15"
                        style={{ backgroundColor: arena.groundLowColor }}
                      />
                      <span
                        className="h-3.5 w-3.5 rounded-sm border border-white/15"
                        style={{ backgroundColor: arena.groundMidColor }}
                      />
                      <span
                        className="h-3.5 w-3.5 rounded-sm border border-white/15"
                        style={{ backgroundColor: arena.groundHighColor }}
                      />
                    </div>
                  </div>

                  {/* Tactical Top-Down Schematic Preview */}
                  <div className="mb-4 flex items-center gap-4 rounded-xl border border-white/10 bg-[#090A0F] p-3">
                    <svg width={96} height={96} viewBox="0 0 96 96" className="shrink-0 rounded bg-[#0D1017]">
                      <rect x={6} y={6} width={84} height={84} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth={1} />
                      {arena.id === 'iron-quarry' && (
                        <>
                          <circle cx={48} cy={48} r={14} fill="#F97316" fillOpacity={0.22} stroke="#F97316" strokeWidth={1.5} />
                          <circle cx={48} cy={48} r={26} fill="none" stroke="#71717A" strokeDasharray="3 2" />
                          <line x1={12} y1={48} x2={84} y2={48} stroke="#52525B" strokeWidth={2} />
                          <line x1={48} y1={12} x2={48} y2={84} stroke="#52525B" strokeWidth={2} />
                        </>
                      )}
                      {arena.id === 'arctic-outpost' && (
                        <>
                          <ellipse cx={48} cy={48} rx={16} ry={12} fill="#38BDF8" fillOpacity={0.28} stroke="#38BDF8" strokeWidth={1.4} />
                          <rect x={14} y={14} width={68} height={8} fill="#E2E8F0" fillOpacity={0.22} />
                          <rect x={14} y={74} width={68} height={8} fill="#E2E8F0" fillOpacity={0.22} />
                          <circle cx={48} cy={24} r={3.5} fill="#38BDF8" />
                          <circle cx={48} cy={72} r={3.5} fill="#38BDF8" />
                        </>
                      )}
                      {arena.id === 'desert-badlands' && (
                        <>
                          <rect x={32} y={45} width={32} height={6} fill="#F59E0B" />
                          <rect x={38} y={24} width={20} height={4} fill="#94A3B8" />
                          <rect x={38} y={68} width={20} height={4} fill="#94A3B8" />
                        </>
                      )}
                      {arena.bunkers.map(([bx, bz], bi) => (
                        <rect
                          key={bi}
                          x={mapPt(bx) - 2}
                          y={mapPt(bz) - 2}
                          width={4}
                          height={4}
                          fill={arena.accentColor}
                          fillOpacity={0.75}
                        />
                      ))}
                    </svg>
                    <div className="space-y-1 font-mono text-[10px]">
                      <div className="font-bold text-white uppercase">TOPOLOGY &amp; COVER</div>
                      <div className="text-zinc-400 leading-snug">{arena.landmarkSummary}</div>
                      <div className="text-zinc-500">{arena.bunkers.length} FORTIFIED BUNKERS</div>
                    </div>
                  </div>

                  <h2 className="text-xl font-bold tracking-tight text-white">{arena.name}</h2>
                  <p className="mt-2 font-mono text-xs leading-relaxed text-zinc-400">
                    {arena.subtitle}
                  </p>
                </div>

                <div className="mt-5 border-t border-white/10 pt-3 flex items-center justify-between font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                  <span>{active ? 'SELECTED DROP ZONE' : 'SELECT SECTOR'}</span>
                  <span style={{ color: arena.accentColor }}>{arena.sizeTier} MAP</span>
                </div>
              </button>
            );
          })}
        </div>

        <button
          onClick={() => {
            SoundFX.playCountdownBeep(true);
            setPaused(false);
            setResetToken((t) => t + 1);
            setPhase('combat');
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-white py-4 font-mono text-sm font-bold uppercase tracking-[0.2em] text-[#0B0C10] shadow-lg transition hover:bg-zinc-100 active:scale-[0.98]"
        >
          <Fire size={20} weight="fill" className="text-[#FF5500]" />
          <span>COMMENCE COMBAT DROP</span>
        </button>
      </div>
    );
  }

  // --- PHASE 3: ACTIVE COMBAT ARENA ---
  const viewCount = hud?.viewports.length ?? (humanCount <= 1 ? 1 : humanCount === 2 ? 2 : 4);
  const gridClass =
    viewCount === 1
      ? 'grid-cols-1 grid-rows-1'
      : viewCount === 2
      ? 'grid-cols-2 grid-rows-1'
      : 'grid-cols-2 grid-rows-2';

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#050608] text-zinc-100">
      {/* Shared Multi-Viewport R3F Canvas */}
      <Canvas
        shadows
        dpr={[1, 1.5]}
        camera={{ near: 0.6, far: 6500 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.08 }}
        className="h-full w-full"
      >
        <FiredUpCombatScene
          arenaSpec={selectedArena}
          gameMode={gameMode}
          humanCount={humanCount}
          splitMode={splitMode}
          playerVehicleIndices={playerVehicles}
          paused={paused}
          resetToken={resetToken}
          onHudUpdate={setHud}
        />
      </Canvas>

      {/* Top Center Command Bar */}
      <div className="pointer-events-none absolute inset-x-0 top-2.5 z-30 flex justify-center px-3">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 border border-zinc-800 bg-[#0B0D10]/90 px-3 py-1.5 font-mono text-[11px] shadow-xl backdrop-blur-sm">
          <button
            onClick={() => setPhase('lobby_garage')}
            className="flex items-center gap-1 border border-zinc-700 bg-zinc-900 px-2.5 py-1 uppercase text-zinc-300 hover:border-[#F59E0B] hover:text-white"
          >
            <ArrowLeft size={13} />
            HANGAR
          </button>
          <button
            onClick={() => setPaused((p) => !p)}
            className="flex items-center gap-1 border border-zinc-700 bg-zinc-900 px-2.5 py-1 uppercase text-zinc-200 hover:border-[#F59E0B]"
          >
            {paused ? <Play size={13} /> : <Pause size={13} />}
            {paused ? 'RESUME' : 'PAUSE'}
          </button>
          <button
            onClick={() => {
              setPaused(false);
              setResetToken((t) => t + 1);
            }}
            className="flex items-center gap-1 border border-zinc-700 bg-zinc-900 px-2.5 py-1 uppercase text-zinc-200 hover:border-[#F59E0B]"
          >
            <ArrowsClockwise size={13} />
            RESTART
          </button>
          <button
            onClick={handleToggleMute}
            className="border border-zinc-700 bg-zinc-900 p-1.5 text-zinc-300 hover:border-[#F59E0B]"
          >
            {muted ? <SpeakerSlash size={13} /> : <SpeakerHigh size={13} />}
          </button>
          {onOpenPairing && (
            <button
              onClick={onOpenPairing}
              className="flex items-center gap-1 border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-300 hover:border-[#F59E0B]"
            >
              <QrCode size={13} />
              {connectedCount}
            </button>
          )}
          {hud?.killFeedBanner && (
            <span className="border-l border-zinc-700 pl-2.5 text-[#F59E0B]">
              {hud.killFeedBanner}
            </span>
          )}
        </div>
      </div>

      {/* Per-Viewport PSP Tactical HUD Grid */}
      {hud && (
        <div className={`pointer-events-none absolute inset-0 z-20 grid ${gridClass}`}>
          {hud.viewports.map((vp, idx) => {
            const isTopRow = viewCount <= 2 || idx < 2;
            const hpPct = Math.max(0, Math.min(100, (vp.hp / Math.max(1, vp.maxHp)) * 100));
            const hpColor = hpPct > 55 ? '#10B981' : hpPct > 28 ? '#F59E0B' : '#EF4444';

            return (
              <div
                key={vp.slotIdx}
                className={`relative flex flex-col justify-between border border-zinc-800/70 p-4 ${
                  isTopRow ? 'pt-20 xl:pt-14' : 'pt-4'
                }`}
              >
                {/* Top HUD Row: Portrait, HP, Score/Lives */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 border border-zinc-800 bg-[#0B0E12]/85 p-2 backdrop-blur-sm">
                    <img
                      src={vp.portraitPath}
                      alt={vp.callsign}
                      width={64}
                      height={64}
                      style={{ imageRendering: 'pixelated' }}
                      className="h-14 w-14 shrink-0 border border-zinc-700 bg-zinc-950"
                    />
                    <div className="min-w-[140px]">
                      <div className="flex items-center justify-between font-mono text-[10px] font-bold">
                        <span style={{ color: vp.color }}>{vp.callsign}</span>
                        <span className="text-zinc-400">#{vp.rank}</span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden bg-zinc-800">
                        <div
                          className="h-full transition-all duration-100"
                          style={{ width: `${hpPct}%`, backgroundColor: hpColor }}
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-zinc-300">
                        <span>
                          ARM {vp.hp}/{vp.maxHp}
                        </span>
                        <span className="text-[#F59E0B]">
                          SCORE {vp.score}/{vp.targetScore}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 font-mono text-[10px]">
                    <div className="border border-zinc-800 bg-[#0B0E12]/85 px-2.5 py-1 text-zinc-200">
                      LIVES {vp.respawnsLeft} // KILLS {vp.kills}
                    </div>
                    {vp.inTunnel && (
                      <div className="flex items-center gap-1 border border-[#F59E0B]/60 bg-[#F59E0B]/15 px-2 py-0.5 text-[#F59E0B]">
                        <ShieldWarning size={12} />
                        TUNNEL ROOF COVER
                      </div>
                    )}
                    {vp.onBridge && (
                      <div className="border border-sky-500/60 bg-sky-500/15 px-2 py-0.5 text-sky-300">
                        VIADUCT OVERPASS
                      </div>
                    )}
                    {vp.carryingBomb && (
                      <div className="flex items-center gap-1 border border-red-500 bg-red-500/20 px-2 py-0.5 text-red-300 animate-pulse">
                        <Bomb size={12} />
                        CARRYING WARHEAD
                      </div>
                    )}
                    {vp.inHill && (
                      <div className="flex items-center gap-1 border border-emerald-500 bg-emerald-500/20 px-2 py-0.5 text-emerald-300">
                        <Flag size={12} />
                        HOLDING ZONE
                      </div>
                    )}
                  </div>
                </div>

                {/* Center Reticle + Lock Indicator + Missile Warning */}
                <div className="flex flex-col items-center justify-center gap-2">
                  {vp.incomingMissileWarning && (
                    <div className="flex items-center gap-1.5 border border-red-500 bg-red-600/30 px-3 py-1 font-mono text-xs font-black uppercase tracking-wider text-red-200 animate-pulse">
                      <Warning size={16} weight="fill" />
                      WARNING: INCOMING MISSILE // SEEK TUNNEL COVER
                    </div>
                  )}

                  {vp.eliminated ? (
                    <div className="border border-red-700 bg-black/80 px-4 py-2 font-mono text-sm font-black uppercase text-red-400">
                      UNIT ELIMINATED // SPECTATING
                    </div>
                  ) : (
                    <div
                      className={`flex flex-col items-center transition ${
                        vp.adsActive ? 'scale-110' : 'scale-100'
                      }`}
                    >
                      <Crosshair
                        size={vp.adsActive ? 36 : 26}
                        className={vp.lockedTargetName ? 'text-red-500' : 'text-[#F59E0B]/70'}
                      />
                      {vp.lockedTargetName && (
                        <div className="mt-1 bg-red-600/80 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                          LOCK: {vp.lockedTargetName}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Bottom HUD Row: Speed & Active Weapon Pod */}
                <div className="flex items-end justify-between gap-2">
                  <div className="border border-zinc-800 bg-[#0B0E12]/85 px-2.5 py-1.5 font-mono text-xs text-zinc-200">
                    <span className="text-lg font-black text-white">{vp.speedKmh}</span> KM/H
                  </div>

                  <div className="border border-zinc-800 bg-[#0B0E12]/85 px-3 py-1.5 text-right font-mono">
                    {vp.secondaryWeapon ? (
                      <div className="flex items-center gap-3">
                        <div>
                          <div
                            className="text-[11px] font-black uppercase"
                            style={{ color: WEAPON_COLORS[vp.secondaryWeapon] }}
                          >
                            {WEAPON_LABELS[vp.secondaryWeapon]}
                          </div>
                          <div className="text-[10px] text-zinc-300">
                            AMMO REMAINING: {vp.secondaryAmmo}
                            {isGuidedLockOnWeapon(vp.secondaryWeapon) ? ' // HOLD SHIFT ADS' : ''}
                          </div>
                        </div>
                        <img
                          src={WEAPON_ICON_PATHS[vp.secondaryWeapon]}
                          alt={vp.secondaryWeapon}
                          width={32}
                          height={32}
                          style={{ imageRendering: 'pixelated' }}
                          className="h-9 w-9 shrink-0 border border-zinc-700 bg-zinc-950 p-0.5"
                        />
                      </div>
                    ) : (
                      <>
                        <div className="text-[11px] font-bold text-zinc-300">
                          PRIMARY CHAINGUN ARMED
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          FLY INTO FLOATING ORDNANCE PICKUPS
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Tactical 2080M Radar (Top-Right below status in 1P so vehicle stays centered & clear) */}
      {hud && !hud.winnerCallsign && (
        <div
          className={`pointer-events-none absolute z-30 ${
            viewCount === 1
              ? 'top-14 right-4'
              : 'bottom-3 left-1/2 -translate-x-1/2'
          }`}
        >
          <FiredUpTacticalRadar hud={hud} arenaSpec={selectedArena} />
        </div>
      )}

      {/* Victory Overlay */}
      {hud?.winnerCallsign && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/80 p-6 backdrop-blur-sm">
          <div className="w-full max-w-md border border-[#F59E0B] bg-[#0F1318] p-6 text-center shadow-2xl">
            <Trophy size={44} className="mx-auto text-[#F59E0B]" weight="fill" />
            <div className="mt-3 font-mono text-xs uppercase tracking-[0.26em] text-[#F59E0B]">
              SECTOR SECURED // MATCH COMPLETE
            </div>
            <h2 className="mt-1 text-2xl font-black uppercase text-white">
              {hud.winnerCallsign}
            </h2>
            <p className="mt-2 font-mono text-xs text-zinc-400">
              {selectedArena.name} ({gameMode.toUpperCase()})
            </p>

            <div className="mt-6 flex gap-3">
              <button
                onClick={() => {
                  SoundFX.playCoinInsert();
                  setResetToken((t) => t + 1);
                }}
                className="flex flex-1 items-center justify-center gap-2 border border-[#F59E0B] bg-[#F59E0B] py-2.5 font-mono text-xs font-black uppercase text-black hover:bg-[#FBBF24]"
              >
                <Crown size={15} weight="fill" />
                REMATCH
              </button>
              <button
                onClick={() => setPhase('lobby_garage')}
                className="flex-1 border border-zinc-700 bg-zinc-900 py-2.5 font-mono text-xs uppercase text-zinc-200 hover:border-[#F59E0B]"
              >
                HANGAR
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
