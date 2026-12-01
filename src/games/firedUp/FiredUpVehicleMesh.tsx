import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { MAX_PLAYERS, PLAYER_COLORS } from '../../lib/binaryProtocol';
import { CombatVehicleSpec, FIRED_UP_VEHICLES } from './firedUpTypes';
import {
  getConcreteArmorTexture,
  getFiredUpSpriteTexture,
  getHangarFloorTexture,
  getMilitaryArmorTexture,
  getTankTreadTexture,
} from './firedUpAssets';
import { useFiredUpEnvironment } from './firedUpEnvMap';

export interface VehicleVisualRefs {
  wheelSteerPivots: (THREE.Group | null)[];
  wheelSpinGroups: (THREE.Group | null)[];
  treadTex: THREE.Texture | null;
  barrelRecoilGroup: THREE.Group | null;
  muzzleFlashGroup: THREE.Group | null;
  muzzleFlashMat: THREE.ShaderMaterial | null;
  radarDishGroup: THREE.Group | null;
  bombBeaconMesh: THREE.Mesh | null;
  shieldGroup: THREE.Group | null;
}

export function createEmptyVehicleVisualRefs(): VehicleVisualRefs {
  return {
    wheelSteerPivots: [null, null],
    wheelSpinGroups: [],
    treadTex: null,
    barrelRecoilGroup: null,
    muzzleFlashGroup: null,
    muzzleFlashMat: null,
    radarDishGroup: null,
    bombBeaconMesh: null,
    shieldGroup: null,
  };
}

function createMuzzleSpriteMaterial(tex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: tex },
      uFrame: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uFrame;
      varying vec2 vUv;
      void main() {
        vec2 sheetUv = vec2((vUv.x + floor(uFrame)) * 0.25, vUv.y);
        vec4 texel = texture2D(uMap, sheetUv);
        if (texel.a < 0.25) discard;
        gl_FragColor = vec4(texel.rgb, 0.95);
      }
    `,
  });
}

function buildSlopedHullGeo(
  style: 'buggy' | 'interceptor' | 'rally' | 'apc' | 'tank'
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  if (style === 'buggy') {
    s.moveTo(-2.15, 0.16);
    s.lineTo(1.75, 0.16);
    s.lineTo(2.35, 0.34);
    s.lineTo(1.15, 0.56);
    s.lineTo(-0.35, 0.54);
    s.lineTo(-2.1, 0.44);
  } else if (style === 'interceptor') {
    s.moveTo(-2.48, 0.16);
    s.lineTo(2.42, 0.16);
    s.lineTo(2.62, 0.46);
    s.lineTo(1.24, 0.72);
    s.lineTo(0.24, 1.08);
    s.lineTo(-1.48, 1.05);
    s.lineTo(-2.48, 0.68);
  } else if (style === 'rally') {
    s.moveTo(-2.35, 0.22);
    s.lineTo(2.25, 0.22);
    s.lineTo(2.42, 0.68);
    s.lineTo(1.32, 0.86);
    s.lineTo(0.75, 1.38);
    s.lineTo(-2.18, 1.38);
    s.lineTo(-2.42, 0.72);
  } else if (style === 'apc') {
    s.moveTo(-2.72, 0.22);
    s.lineTo(2.38, 0.22);
    s.lineTo(2.96, 0.78);
    s.lineTo(1.68, 1.3);
    s.lineTo(-2.32, 1.3);
    s.lineTo(-2.82, 0.65);
  } else {
    s.moveTo(-2.68, 0.22);
    s.lineTo(2.52, 0.22);
    s.lineTo(2.85, 0.66);
    s.lineTo(1.58, 0.98);
    s.lineTo(-2.42, 0.98);
    s.lineTo(-2.76, 0.58);
  }
  s.closePath();

  const width =
    style === 'tank'
      ? 2.45
      : style === 'apc'
      ? 2.55
      : style === 'rally'
      ? 2.24
      : style === 'buggy'
      ? 1.56
      : 2.3;
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.065,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function buildTankTurretGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-1.35, 0.0);
  s.lineTo(1.05, 0.0);
  s.lineTo(1.38, 0.34);
  s.lineTo(0.88, 0.72);
  s.lineTo(-1.18, 0.72);
  s.lineTo(-1.42, 0.28);
  s.closePath();

  const width = 2.02;
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.075,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

const MilitaryWheel: React.FC<{
  pos: [number, number, number];
  radius: number;
  width: number;
  isFront: boolean;
  isLeft: boolean;
  rimColor: string;
  steerRef?: (g: THREE.Group | null) => void;
  spinRef?: (g: THREE.Group | null) => void;
}> = ({ pos, radius, width, isFront, isLeft, rimColor, steerRef, spinRef }) => {
  const outSide = isLeft ? -1 : 1;
  const hubX = outSide * (width * 0.48);
  const spokeAngles = [0, 1, 2, 3, 4].map((i) => (i * Math.PI * 2) / 5);

  return (
    <group position={pos} ref={isFront ? steerRef : undefined}>
      <group ref={spinRef}>
        {/* Main off-road rubber tire */}
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
          <cylinderGeometry args={[radius, radius, width, 24]} />
          <meshStandardMaterial color="#15171C" roughness={0.86} metalness={0.14} />
        </mesh>
        {/* Outer tread shoulder bevel ring */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[radius * 0.92, radius * 0.92, width + 0.02, 24]} />
          <meshStandardMaterial color="#1E2128" roughness={0.78} metalness={0.18} />
        </mesh>
        {/* Recessed alloy rim barrel */}
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[radius * 0.58, radius * 0.58, width + 0.04, 18]} />
          <meshStandardMaterial color="#525866" roughness={0.28} metalness={0.82} />
        </mesh>
        {/* 5 Radial machined alloy spokes */}
        {spokeAngles.map((ang, si) => (
          <mesh
            key={si}
            position={[hubX * 1.02, Math.cos(ang) * radius * 0.28, Math.sin(ang) * radius * 0.28]}
            rotation={[ang, 0, 0]}
          >
            <boxGeometry args={[0.05, radius * 0.46, 0.11]} />
            <meshStandardMaterial color="#9CA3AF" roughness={0.26} metalness={0.86} />
          </mesh>
        ))}
        {/* Team color center locking hubcap */}
        <mesh position={[hubX * 1.06, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[radius * 0.22, radius * 0.22, 0.07, 12]} />
          <meshStandardMaterial color={rimColor} roughness={0.35} metalness={0.55} />
        </mesh>
      </group>
    </group>
  );
};

export const FiredUpVehicleMesh: React.FC<{
  spec: CombatVehicleSpec;
  teamColor: string;
  carIdx?: number;
  visualsRegistry?: React.MutableRefObject<VehicleVisualRefs[]>;
}> = ({ spec, teamColor, carIdx, visualsRegistry }) => {
  const hullTex = useMemo(
    () => getMilitaryArmorTexture(spec.chassisType, spec.camoPrimary, spec.camoSecondary),
    [spec.chassisType, spec.camoPrimary, spec.camoSecondary]
  );

  const isBuggy = spec.chassisType === 'buggy';
  const isInterceptor = spec.chassisType === 'interceptor';
  const isRally = spec.chassisType === 'rally';
  const isApc = spec.chassisType === 'apc';
  const isTank = spec.chassisType === 'tank';

  const slopedGeo = useMemo(
    () => buildSlopedHullGeo(spec.chassisType),
    [spec.chassisType]
  );
  const tankTurretGeo = useMemo(
    () => (isTank ? buildTankTurretGeo() : null),
    [isTank]
  );

  useEffect(() => {
    return () => {
      slopedGeo.dispose();
      tankTurretGeo?.dispose();
    };
  }, [slopedGeo, tankTurretGeo]);

  const treadTex = useMemo(() => {
    if (!isTank) return null;
    return getTankTreadTexture(true);
  }, [isTank]);

  useEffect(() => {
    return () => {
      treadTex?.dispose();
    };
  }, [treadTex]);

  const muzzleTex = useMemo(
    () => getFiredUpSpriteTexture('/assets/firedup/vfx/vfx_muzzle_flash.png'),
    []
  );
  const muzzleMat = useMemo(() => createMuzzleSpriteMaterial(muzzleTex), [muzzleTex]);

  useEffect(() => {
    return () => {
      muzzleMat.dispose();
    };
  }, [muzzleMat]);

  const ensureSlot = (): VehicleVisualRefs | null => {
    if (carIdx === undefined || !visualsRegistry) return null;
    if (!visualsRegistry.current[carIdx]) {
      visualsRegistry.current[carIdx] = createEmptyVehicleVisualRefs();
    }
    return visualsRegistry.current[carIdx];
  };

  useEffect(() => {
    const slot = ensureSlot();
    if (!slot) return;
    slot.treadTex = treadTex;
    slot.muzzleFlashMat = muzzleMat;
  });

  // Grounded wheels: wheel center Y equals wheel radius so bottom of every tire rests strictly at y = 0.0
  const wheelDefs = useMemo(() => {
    if (isTank) return [];
    if (isApc) {
      return [
        { pos: [-1.48, 0.62, 1.92] as [number, number, number], r: 0.62, w: 0.52, isFront: true, isLeft: true },
        { pos: [1.48, 0.62, 1.92] as [number, number, number], r: 0.62, w: 0.52, isFront: true, isLeft: false },
        { pos: [-1.48, 0.62, 0.0] as [number, number, number], r: 0.62, w: 0.52, isFront: false, isLeft: true },
        { pos: [1.48, 0.62, 0.0] as [number, number, number], r: 0.62, w: 0.52, isFront: false, isLeft: false },
        { pos: [-1.48, 0.62, -1.92] as [number, number, number], r: 0.62, w: 0.52, isFront: false, isLeft: true },
        { pos: [1.48, 0.62, -1.92] as [number, number, number], r: 0.62, w: 0.52, isFront: false, isLeft: false },
      ];
    }
    if (isBuggy) {
      return [
        { pos: [-1.25, 0.48, 1.65] as [number, number, number], r: 0.48, w: 0.38, isFront: true, isLeft: true },
        { pos: [1.25, 0.48, 1.65] as [number, number, number], r: 0.48, w: 0.38, isFront: true, isLeft: false },
        { pos: [-1.38, 0.68, -1.48] as [number, number, number], r: 0.68, w: 0.64, isFront: false, isLeft: true },
        { pos: [1.38, 0.68, -1.48] as [number, number, number], r: 0.68, w: 0.64, isFront: false, isLeft: false },
      ];
    }
    if (isRally) {
      return [
        { pos: [-1.42, 0.62, 1.62] as [number, number, number], r: 0.62, w: 0.52, isFront: true, isLeft: true },
        { pos: [1.42, 0.62, 1.62] as [number, number, number], r: 0.62, w: 0.52, isFront: true, isLeft: false },
        { pos: [-1.42, 0.64, -1.55] as [number, number, number], r: 0.64, w: 0.56, isFront: false, isLeft: true },
        { pos: [1.42, 0.64, -1.55] as [number, number, number], r: 0.64, w: 0.56, isFront: false, isLeft: false },
      ];
    }
    return [
      { pos: [-1.36, 0.52, 1.56] as [number, number, number], r: 0.52, w: 0.48, isFront: true, isLeft: true },
      { pos: [1.36, 0.52, 1.56] as [number, number, number], r: 0.52, w: 0.48, isFront: true, isLeft: false },
      { pos: [-1.4, 0.56, -1.56] as [number, number, number], r: 0.56, w: 0.56, isFront: false, isLeft: true },
      { pos: [1.4, 0.56, -1.56] as [number, number, number], r: 0.56, w: 0.56, isFront: false, isLeft: false },
    ];
  }, [isApc, isBuggy, isRally, isTank]);

  const bodyLift = isTank ? 0.14 : isBuggy ? 0.28 : isApc ? 0.3 : isRally ? 0.3 : 0.28;
  const shadowSize: [number, number] = isTank
    ? [4.4, 6.4]
    : isApc
    ? [3.7, 6.5]
    : [3.3, 5.4];

  const turretY =
    (isTank ? 1.56 : isApc ? 1.52 : isRally ? 1.62 : isBuggy ? 1.38 : 1.24) + bodyLift;

  return (
    <group>
      {/* Soft Ground Contact Drop Shadow strictly above y = 0.0 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
        <planeGeometry args={shadowSize} />
        <meshBasicMaterial color="#000000" transparent opacity={0.5} depthWrite={false} />
      </mesh>

      {/* =====================================================================
          CHASSIS BODY GROUP LIFTED ABOVE GROUND SO WHEELS/TRACKS TOUCH y = 0
         ===================================================================== */}
      <group position={[0, bodyLift, 0]}>
        {/* 1. BUGGY ARMATURE (Desert Tube Buggy + V8 + Coilovers + Spoiler) */}
        {isBuggy && (
          <group>
            <mesh geometry={slopedGeo} castShadow receiveShadow>
              <meshStandardMaterial map={hullTex} roughness={0.54} metalness={0.35} />
            </mesh>
            {/* Front Aluminum Skidplate */}
            <mesh position={[0, 0.18, 2.25]} rotation={[-0.45, 0, 0]} castShadow>
              <boxGeometry args={[1.15, 0.08, 0.72]} />
              <meshStandardMaterial color="#94A3B8" roughness={0.32} metalness={0.8} />
            </mesh>
            {/* Front & Rear Suspension A-Arms + Gold Coilover Shocks */}
            {[-1, 1].map((side) => (
              <React.Fragment key={`susp-${side}`}>
                <mesh position={[side * 0.96, 0.28, 1.65]} rotation={[0, 0, side * 0.12]} castShadow>
                  <boxGeometry args={[0.68, 0.1, 0.22]} />
                  <meshStandardMaterial color="#333842" roughness={0.45} metalness={0.7} />
                </mesh>
                <mesh position={[side * 0.94, 0.56, 1.62]} rotation={[0.12, 0, side * -0.25]} castShadow>
                  <cylinderGeometry args={[0.06, 0.06, 0.52, 8]} />
                  <meshStandardMaterial color="#F59E0B" roughness={0.35} metalness={0.6} />
                </mesh>
                <mesh position={[side * 1.04, 0.36, -1.48]} rotation={[0, 0, side * -0.08]} castShadow>
                  <boxGeometry args={[0.78, 0.12, 0.26]} />
                  <meshStandardMaterial color="#333842" roughness={0.45} metalness={0.7} />
                </mesh>
                <mesh position={[side * 0.98, 0.72, -1.45]} rotation={[-0.18, 0, side * -0.28]} castShadow>
                  <cylinderGeometry args={[0.075, 0.075, 0.62, 8]} />
                  <meshStandardMaterial color="#F59E0B" roughness={0.35} metalness={0.6} />
                </mesh>
              </React.Fragment>
            ))}
            {/* Tubular Roll Cage */}
            {[-0.76, 0.76].map((rx, ri) => (
              <React.Fragment key={ri}>
                <mesh position={[rx, 0.88, 0.92]} rotation={[-0.62, 0, 0]} castShadow>
                  <cylinderGeometry args={[0.065, 0.065, 1.18, 10]} />
                  <meshStandardMaterial color="#272A34" roughness={0.4} metalness={0.75} />
                </mesh>
                <mesh position={[rx, 1.26, -0.08]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                  <cylinderGeometry args={[0.065, 0.065, 1.75, 10]} />
                  <meshStandardMaterial color={teamColor} roughness={0.42} metalness={0.45} />
                </mesh>
                <mesh position={[rx, 0.88, -1.04]} rotation={[0.54, 0, 0]} castShadow>
                  <cylinderGeometry args={[0.065, 0.065, 1.16, 10]} />
                  <meshStandardMaterial color="#272A34" roughness={0.4} metalness={0.75} />
                </mesh>
              </React.Fragment>
            ))}
            <mesh position={[0, 1.28, 0.72]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.065, 0.065, 1.62, 10]} />
              <meshStandardMaterial color={teamColor} roughness={0.42} metalness={0.45} />
            </mesh>
            {/* Pilot Helmet & Armor Visor */}
            <mesh position={[0, 0.68, -0.15]} castShadow>
              <boxGeometry args={[0.68, 0.45, 0.5]} />
              <meshStandardMaterial color="#1E2128" roughness={0.8} metalness={0.2} />
            </mesh>
            <mesh position={[0, 1.02, -0.05]} castShadow>
              <sphereGeometry args={[0.24, 14, 10]} />
              <meshStandardMaterial color={teamColor} roughness={0.32} metalness={0.5} />
            </mesh>
            <mesh position={[0, 1.03, 0.14]}>
              <boxGeometry args={[0.26, 0.1, 0.1]} />
              <meshStandardMaterial color="#0EA5E9" roughness={0.12} metalness={0.9} />
            </mesh>
            {/* Exposed Rear V8 Engine + Chrome Exhausts + Rear Aero Wing */}
            <mesh position={[0, 0.66, -1.72]} castShadow>
              <boxGeometry args={[1.1, 0.56, 1.05]} />
              <meshStandardMaterial color="#4B5563" roughness={0.35} metalness={0.82} />
            </mesh>
            {[-0.36, 0.36].map((ex, ei) => (
              <mesh key={ei} position={[ex, 0.98, -2.2]} rotation={[-0.48, 0, 0]} castShadow>
                <cylinderGeometry args={[0.085, 0.105, 0.88, 10]} />
                <meshStandardMaterial color="#CBD5E1" roughness={0.22} metalness={0.92} />
              </mesh>
            ))}
            <mesh position={[0, 1.38, -1.96]} rotation={[0.14, 0, 0]} castShadow>
              <boxGeometry args={[1.68, 0.08, 0.44]} />
              <meshStandardMaterial color={teamColor} roughness={0.45} metalness={0.45} />
            </mesh>
            {[-0.44, 0.44].map((lx, li) => (
              <mesh key={li} position={[lx, 1.4, 0.72]}>
                <cylinderGeometry args={[0.13, 0.14, 0.18, 10]} />
                <meshBasicMaterial color="#FEF08A" />
              </mesh>
            ))}
          </group>
        )}

        {/* 2. CHARGER OSONO (Beveled Armored Interceptor) */}
        {isInterceptor && (
          <group>
            <mesh geometry={slopedGeo} castShadow receiveShadow>
              <meshStandardMaterial map={hullTex} roughness={0.48} metalness={0.42} />
            </mesh>
            {/* Reflective Curved Canopy Windshield */}
            <mesh position={[0, 0.94, 0.52]} rotation={[0.38, 0, 0]}>
              <boxGeometry args={[1.96, 0.24, 0.92]} />
              <meshStandardMaterial color="#0F172A" roughness={0.12} metalness={0.92} />
            </mesh>
            {/* Rear Window Armor Louvers */}
            {[-0.65, -1.05, -1.45].map((lz, li) => (
              <mesh key={li} position={[0, 1.05 - li * 0.08, lz]} rotation={[-0.25, 0, 0]} castShadow>
                <boxGeometry args={[1.92, 0.08, 0.28]} />
                <meshStandardMaterial color="#27272A" roughness={0.5} metalness={0.65} />
              </mesh>
            ))}
            {/* Supercharger Intake Scoop */}
            <mesh position={[0, 0.76, 1.56]} castShadow>
              <boxGeometry args={[0.58, 0.22, 0.68]} />
              <meshStandardMaterial color="#94A3B8" roughness={0.28} metalness={0.85} />
            </mesh>
            {/* Heavy Steel Ram Bumper + Spikes */}
            <mesh position={[0, 0.34, 2.74]} castShadow>
              <boxGeometry args={[2.76, 0.44, 0.42]} />
              <meshStandardMaterial color="#374151" roughness={0.38} metalness={0.8} />
            </mesh>
            {[-0.95, 0, 0.95].map((sx, si) => (
              <mesh key={si} position={[sx, 0.34, 3.04]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <coneGeometry args={[0.14, 0.48, 8]} />
                <meshStandardMaterial color="#E2E8F0" roughness={0.22} metalness={0.92} />
              </mesh>
            ))}
            {[-1.24, 1.24].map((sx, si) => (
              <mesh key={si} position={[sx, 0.48, 0]} castShadow>
                <boxGeometry args={[0.16, 0.38, 2.6]} />
                <meshStandardMaterial color={teamColor} roughness={0.48} metalness={0.38} />
              </mesh>
            ))}
            {[-0.62, 0.62].map((fx, fi) => (
              <mesh key={fi} position={[fx, 0.72, -2.56]} rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.2, 0.2, 0.7, 10]} />
                <meshStandardMaterial color={teamColor} roughness={0.42} metalness={0.5} />
              </mesh>
            ))}
          </group>
        )}

        {/* 3. PARIS-DAKAR 4X4 (Beveled Raid Truck + Rally Light Bar + Spare Wheel) */}
        {isRally && (
          <group>
            <mesh geometry={slopedGeo} castShadow receiveShadow>
              <meshStandardMaterial map={hullTex} roughness={0.56} metalness={0.32} />
            </mesh>
            {/* Angled Reflective Cab Windshield */}
            <mesh position={[0, 1.18, 0.96]} rotation={[0.52, 0, 0]}>
              <boxGeometry args={[1.98, 0.16, 0.84]} />
              <meshStandardMaterial color="#0F172A" roughness={0.12} metalness={0.92} />
            </mesh>
            {/* Roof Expedition Rack + 4 Rally Fog Lights */}
            <mesh position={[0, 1.5, -0.55]} castShadow>
              <boxGeometry args={[2.04, 0.12, 2.3]} />
              <meshStandardMaterial color="#27272A" roughness={0.48} metalness={0.72} />
            </mesh>
            {[-0.66, -0.22, 0.22, 0.66].map((lx, li) => (
              <mesh key={li} position={[lx, 1.62, 0.56]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.12, 0.12, 0.14, 10]} />
                <meshBasicMaterial color="#FDE047" />
              </mesh>
            ))}
            {/* Team Fender Accents + Heavy Steel Winch Bumper */}
            {[-1.22, 1.22].map((sx, si) => (
              <mesh key={si} position={[sx, 0.64, 0]} castShadow>
                <boxGeometry args={[0.14, 0.28, 3.3]} />
                <meshStandardMaterial color={teamColor} roughness={0.45} metalness={0.4} />
              </mesh>
            ))}
            <mesh position={[0, 0.5, 2.5]} castShadow>
              <boxGeometry args={[2.42, 0.48, 0.36]} />
              <meshStandardMaterial color="#27272A" roughness={0.45} metalness={0.7} />
            </mesh>
            {[-0.55, 0.55].map((fx, fi) => (
              <mesh key={fi} position={[fx, 0.78, 2.5]}>
                <cylinderGeometry args={[0.16, 0.16, 0.18, 12]} />
                <meshBasicMaterial color="#FDE047" />
              </mesh>
            ))}
            <group position={[0, 0.96, -2.42]} rotation={[0.35, 0, 0]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.62, 0.62, 0.42, 18]} />
                <meshStandardMaterial color="#15171C" roughness={0.86} metalness={0.14} />
              </mesh>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.3, 0.3, 0.45, 10]} />
                <meshStandardMaterial color={teamColor} roughness={0.4} metalness={0.6} />
              </mesh>
            </group>
          </group>
        )}

        {/* 4. PEACEKEEPER APC (Beveled 6x6 Composite Hull + Optical Slit + Radar) */}
        {isApc && (
          <group>
            <mesh geometry={slopedGeo} castShadow receiveShadow>
              <meshStandardMaterial map={hullTex} roughness={0.5} metalness={0.42} />
            </mesh>
            <mesh position={[0, 1.08, 1.92]} rotation={[0.45, 0, 0]}>
              <boxGeometry args={[1.95, 0.24, 0.52]} />
              <meshStandardMaterial color="#0F172A" roughness={0.15} metalness={0.9} />
            </mesh>
            <mesh position={[0, 1.1, 1.96]} rotation={[0.45, 0, 0]}>
              <boxGeometry args={[1.72, 0.1, 0.48]} />
              <meshBasicMaterial color="#38BDF8" />
            </mesh>
            <mesh position={[0, 0.78, -2.8]} rotation={[-0.25, 0, 0]} castShadow>
              <boxGeometry args={[2.1, 0.9, 0.22]} />
              <meshStandardMaterial color={spec.camoSecondary} roughness={0.6} metalness={0.55} />
            </mesh>
            {[-1.38, 1.38].map((sx, si) => (
              <mesh key={si} position={[sx, 0.85, -0.3]} castShadow>
                <boxGeometry args={[0.16, 0.36, 3.8]} />
                <meshStandardMaterial color={teamColor} roughness={0.45} metalness={0.4} />
              </mesh>
            ))}
            <group
              ref={(g) => {
                const slot = ensureSlot();
                if (slot) slot.radarDishGroup = g;
              }}
              position={[-0.78, 1.62, -1.75]}
            >
              <mesh position={[0, -0.15, 0]} castShadow>
                <cylinderGeometry args={[0.1, 0.14, 0.5, 10]} />
                <meshStandardMaterial color="#4B5563" roughness={0.35} metalness={0.8} />
              </mesh>
              <mesh position={[0, 0.16, 0]} rotation={[0.45, 0, 0]} castShadow>
                <cylinderGeometry args={[0.6, 0.14, 0.22, 16]} />
                <meshStandardMaterial color={teamColor} roughness={0.38} metalness={0.6} />
              </mesh>
            </group>
          </group>
        )}

        {/* 5. BARBARIAN TANK (Beveled Glacis + Sculpted Polygonal MBT Turret + ERA Bricks) */}
        {isTank && (
          <group>
            <mesh geometry={slopedGeo} castShadow receiveShadow>
              <meshStandardMaterial map={hullTex} roughness={0.55} metalness={0.38} />
            </mesh>
            {/* Front ERA Reactive Armor Bricks */}
            {[-0.75, 0, 0.75].map((ex, ei) => (
              <mesh key={ei} position={[ex, 0.74, 2.38]} rotation={[0.45, 0, 0]} castShadow>
                <boxGeometry args={[0.68, 0.24, 0.52]} />
                <meshStandardMaterial color={teamColor} roughness={0.48} metalness={0.45} />
              </mesh>
            ))}
            {/* Sculpted Polygonal MBT Turret */}
            {tankTurretGeo && (
              <group position={[0, 0.98, -0.18]}>
                <mesh geometry={tankTurretGeo} castShadow receiveShadow>
                  <meshStandardMaterial map={hullTex} roughness={0.52} metalness={0.42} />
                </mesh>
                {/* Smoke Grenade Dischargers Left & Right */}
                {[-1.08, 1.08].map((gx, gi) => (
                  <mesh
                    key={gi}
                    position={[gx, 0.36, 0.42]}
                    rotation={[0.45, 0, gx > 0 ? -0.25 : 0.25]}
                    castShadow
                  >
                    <boxGeometry args={[0.16, 0.2, 0.42]} />
                    <meshStandardMaterial color="#374151" roughness={0.4} metalness={0.8} />
                  </mesh>
                ))}
                {/* Commander Cupola */}
                <mesh position={[-0.42, 0.78, -0.32]} castShadow>
                  <cylinderGeometry args={[0.38, 0.44, 0.2, 12]} />
                  <meshStandardMaterial color={teamColor} roughness={0.42} metalness={0.5} />
                </mesh>
              </group>
            )}
            {/* Rear Turbine Radiator Exhaust Grilles */}
            {[-0.65, 0.65].map((rx, ri) => (
              <mesh key={ri} position={[rx, 1.02, -1.95]} castShadow>
                <boxGeometry args={[0.85, 0.08, 0.7]} />
                <meshStandardMaterial color="#181A20" roughness={0.4} metalness={0.85} />
              </mesh>
            ))}
          </group>
        )}

        {/* Shared Vehicle Details: Framed LED Headlights, Crimson Taillights, Whip Radio Antenna */}
        {[-0.65, 0.65].map((hx, hi) => (
          <React.Fragment key={`hl-${hi}`}>
            <mesh position={[hx, 0.56, isApc ? 2.65 : isTank ? 2.62 : 2.32]}>
              <boxGeometry args={[0.28, 0.14, 0.12]} />
              <meshBasicMaterial color="#FEF08A" />
            </mesh>
            <mesh position={[hx, 0.64, isApc ? -2.78 : isTank ? -2.68 : -2.36]}>
              <boxGeometry args={[0.3, 0.14, 0.12]} />
              <meshBasicMaterial color="#EF4444" />
            </mesh>
          </React.Fragment>
        ))}

        {/* Tactical Whip Radio Antenna on Rear Left Quarter */}
        <group position={[-0.95, isTank ? 1.55 : isApc ? 1.32 : 1.12, -2.0]}>
          <mesh position={[0, 0.7, 0]}>
            <cylinderGeometry args={[0.018, 0.036, 1.45, 8]} />
            <meshStandardMaterial color="#18181b" roughness={0.4} metalness={0.85} />
          </mesh>
          <mesh position={[0, 1.44, 0]}>
            <sphereGeometry args={[0.065, 10, 8]} />
            <meshBasicMaterial color={teamColor} />
          </mesh>
        </group>
      </group>

      {/* Tank Grounded Track Sponsons with Armored Side Skirts & Road Wheels */}
      {isTank &&
        [-1.56, 1.56].map((tx, ti) => (
          <group key={ti} position={[tx, 0.42, 0]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[0.76, 0.84, 5.75]} />
              <meshStandardMaterial
                map={treadTex || undefined}
                color="#FFFFFF"
                roughness={0.82}
                metalness={0.28}
              />
            </mesh>
            {/* Upper Side Skirt Armor */}
            <mesh position={[ti === 0 ? -0.06 : 0.06, 0.28, 0]} castShadow>
              <boxGeometry args={[0.84, 0.32, 5.6]} />
              <meshStandardMaterial color={spec.camoSecondary} roughness={0.55} metalness={0.45} />
            </mesh>
            {/* 5 Metallic Road-Wheel Bogies */}
            {[-2.1, -1.05, 0, 1.05, 2.1].map((wz, wi) => (
              <mesh
                key={wi}
                position={[ti === 0 ? -0.34 : 0.34, -0.14, wz]}
                rotation={[0, 0, Math.PI / 2]}
                castShadow
              >
                <cylinderGeometry args={[0.27, 0.27, 0.18, 12]} />
                <meshStandardMaterial color={teamColor} roughness={0.4} metalness={0.6} />
              </mesh>
            ))}
          </group>
        ))}

      {/* 4 or 6 Grounded Animated Wheels */}
      {wheelDefs.map((wd, wIdx) => (
        <MilitaryWheel
          key={wIdx}
          pos={wd.pos}
          radius={wd.r}
          width={wd.w}
          isFront={wd.isFront}
          isLeft={wd.isLeft}
          rimColor={teamColor}
          steerRef={(g) => {
            if (!wd.isFront) return;
            const slot = ensureSlot();
            if (slot) slot.wheelSteerPivots[wIdx] = g;
          }}
          spinRef={(g) => {
            const slot = ensureSlot();
            if (slot) slot.wheelSpinGroups[wIdx] = g;
          }}
        />
      ))}

      {/* WEAPON TURRET + BARREL RECOIL + PIXEL MUZZLE FLASH */}
      <group position={[0, turretY, isTank ? 0.1 : 0.2]}>
        <mesh castShadow>
          <boxGeometry args={[isTank ? 0.96 : 1.12, 0.4, 1.38]} />
          <meshStandardMaterial color="#1F242E" roughness={0.4} metalness={0.78} />
        </mesh>
        <mesh position={[0, 0.3, -0.15]} castShadow>
          <boxGeometry args={[0.86, 0.24, 0.95]} />
          <meshStandardMaterial color={teamColor} roughness={0.42} metalness={0.52} />
        </mesh>
        {/* Glowing Optics Sight Pod */}
        <mesh position={[0.38, 0.26, 0.56]}>
          <boxGeometry args={[0.24, 0.18, 0.22]} />
          <meshBasicMaterial color="#38BDF8" />
        </mesh>

        <group
          ref={(g) => {
            const slot = ensureSlot();
            if (slot) slot.barrelRecoilGroup = g;
          }}
        >
          {isTank ? (
            <>
              <mesh position={[0, 0.04, 2.15]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.15, 0.19, 3.15, 14]} />
                <meshStandardMaterial color="#64748B" roughness={0.28} metalness={0.86} />
              </mesh>
              {/* Bore Evacuator Sleeve */}
              <mesh position={[0, 0.04, 1.85]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.24, 0.24, 0.55, 14]} />
                <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.82} />
              </mesh>
              {/* Chamfered Muzzle Brake */}
              <mesh position={[0, 0.04, 3.68]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.25, 0.25, 0.32, 12]} />
                <meshStandardMaterial color="#1E293B" roughness={0.4} metalness={0.84} />
              </mesh>
              <mesh position={[0.44, 0.02, 1.4]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.085, 0.085, 1.7, 10]} />
                <meshStandardMaterial color="#475569" roughness={0.32} metalness={0.8} />
              </mesh>
            </>
          ) : (
            <>
              <mesh position={[-0.36, 0.04, 1.38]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.1, 0.1, 1.9, 12]} />
                <meshStandardMaterial color="#64748B" roughness={0.28} metalness={0.86} />
              </mesh>
              <mesh position={[0.36, 0.04, 1.38]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.1, 0.1, 1.9, 12]} />
                <meshStandardMaterial color="#64748B" roughness={0.28} metalness={0.86} />
              </mesh>
            </>
          )}

          <group
            ref={(g) => {
              const slot = ensureSlot();
              if (slot) slot.muzzleFlashGroup = g;
            }}
            position={[0, 0.04, isTank ? 3.85 : 2.5]}
            visible={false}
          >
            <mesh material={muzzleMat}>
              <planeGeometry args={[1.45, 1.45]} />
            </mesh>
            <mesh material={muzzleMat} rotation={[0, Math.PI / 2, 0]}>
              <planeGeometry args={[1.45, 1.45]} />
            </mesh>
            <mesh material={muzzleMat} rotation={[Math.PI / 2, 0, 0]}>
              <planeGeometry args={[1.45, 1.45]} />
            </mesh>
          </group>
        </group>
      </group>

      {/* Bomb Carrier Beacon */}
      <mesh
        ref={(m) => {
          const slot = ensureSlot();
          if (slot) slot.bombBeaconMesh = m;
        }}
        position={[0, 3.4, 0]}
        visible={false}
      >
        <octahedronGeometry args={[0.78, 0]} />
        <meshBasicMaterial color="#F59E0B" />
      </mesh>

      {/* Spawn / Repair Armor Shield Bubble */}
      <group
        ref={(g) => {
          const slot = ensureSlot();
          if (slot) slot.shieldGroup = g;
        }}
        position={[0, 1.15, 0]}
        visible={false}
      >
        <mesh>
          <icosahedronGeometry args={[3.5, 1]} />
          <meshBasicMaterial color="#10B981" wireframe transparent opacity={0.48} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[3.2, 3.55, 16]} />
          <meshBasicMaterial color="#34D399" transparent opacity={0.55} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  );
};

export const FiredUpHangarScene: React.FC<{
  selectedVehicles: number[];
  activeSlot?: number;
  humanCount?: number;
}> = ({ selectedVehicles, activeSlot = 0, humanCount = 1 }) => {
  const { camera } = useThree();
  useFiredUpEnvironment('hangar');

  const heroPodRef = useRef<THREE.Group | null>(null);
  const subPodRefs = useRef<(THREE.Group | null)[]>([]);
  const visualsRef = useRef<VehicleVisualRefs[]>([]);
  const heroPopRef = useRef<number>(0);
  const prevHeroKeyRef = useRef<string>(`${activeSlot}-${selectedVehicles[activeSlot]}`);

  useEffect(() => {
    camera.lookAt(0, 0.7, 0);
  }, [camera]);

  const deckTex = useMemo(() => getHangarFloorTexture(14, 10), []);
  const wallTex = useMemo(() => getConcreteArmorTexture(8, 2), []);

  const heroKey = `${activeSlot}-${selectedVehicles[activeSlot]}`;
  useEffect(() => {
    if (prevHeroKeyRef.current !== heroKey) {
      heroPopRef.current = 0;
      prevHeroKeyRef.current = heroKey;
    }
  }, [heroKey]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (heroPodRef.current) {
      heroPodRef.current.rotation.y += 0.45 * dt;
      if (heroPopRef.current < 1) {
        heroPopRef.current = Math.min(1, heroPopRef.current + dt * 4.2);
        const p = heroPopRef.current;
        const sc = 0.78 * (0.82 + 0.18 * Math.sin(p * Math.PI * 0.5) + 0.06 * Math.sin(p * Math.PI));
        heroPodRef.current.scale.setScalar(sc);
      } else {
        heroPodRef.current.scale.setScalar(0.78);
      }
    }

    for (let i = 0; i < subPodRefs.current.length; i++) {
      const grp = subPodRefs.current[i];
      if (grp) {
        grp.rotation.y += 0.35 * dt;
      }
    }

    for (let i = 0; i < MAX_PLAYERS; i++) {
      const vis = visualsRef.current[i];
      if (vis) {
        for (let w = 0; w < vis.wheelSpinGroups.length; w++) {
          const wg = vis.wheelSpinGroups[w];
          if (wg) wg.rotation.x += 2.2 * dt;
        }
        if (vis.treadTex) {
          vis.treadTex.offset.y = (vis.treadTex.offset.y - 0.8 * dt) % 1;
        }
        if (vis.radarDishGroup) {
          vis.radarDishGroup.rotation.y += 2.2 * dt;
        }
      }
    }
  });

  const focusedVeh =
    FIRED_UP_VEHICLES[(selectedVehicles[activeSlot] ?? 0) % FIRED_UP_VEHICLES.length];
  const focusedColor = PLAYER_COLORS[activeSlot] || '#F59E0B';
  const secondarySlots = Array.from({ length: Math.min(MAX_PLAYERS, Math.max(1, humanCount)) })
    .map((_, idx) => idx)
    .filter((idx) => idx !== activeSlot);
  const secondaryCoords: [number, number, number][] = [
    [-5.4, 0, -4.8],
    [5.4, 0, -4.8],
    [0, 0, -5.8],
  ];

  return (
    <group>
      <color attach="background" args={['#090B10']} />
      <fog attach="fog" args={['#090B10', 14, 38]} />
      <ambientLight intensity={0.45} color="#E2E8F0" />
      <directionalLight
        position={[7, 14, 10]}
        intensity={2.1}
        color="#FFFBEB"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <directionalLight position={[-10, 7, -6]} intensity={0.95} color="#38BDF8" />
      <pointLight position={[0, 4.2, 3.5]} intensity={1.2} color={focusedColor} distance={14} />

      {/* Sleek Anodized Steel Hangar Deck */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.35, 0]} receiveShadow>
        <planeGeometry args={[68, 44]} />
        <meshStandardMaterial map={deckTex} roughness={0.45} metalness={0.55} />
      </mesh>

      {/* Architectural Reinforced Steel Hangar Wall & Blast Door */}
      <mesh position={[0, 4.8, -11.8]} receiveShadow>
        <boxGeometry args={[46, 11, 1]} />
        <meshStandardMaterial map={wallTex} roughness={0.75} metalness={0.35} />
      </mesh>
      <mesh position={[0, 2.8, -11.1]} receiveShadow>
        <boxGeometry args={[8.5, 6.2, 0.35]} />
        <meshStandardMaterial color="#181B24" roughness={0.4} metalness={0.75} />
      </mesh>
      {[-6.5, -3.2, 3.2, 6.5].map((rx, ri) => (
        <mesh key={ri} position={[rx, 4.6, -10.8]} castShadow>
          <boxGeometry args={[0.7, 9.8, 0.9]} />
          <meshStandardMaterial color="#252A36" roughness={0.42} metalness={0.72} />
        </mesh>
      ))}
      {/* Overhead Softbox Hangar Lightbars */}
      {[-3.6, 0, 3.6].map((lx, li) => (
        <mesh key={li} position={[lx, 6.8, -3.2]}>
          <boxGeometry args={[1.6, 0.12, 6.5]} />
          <meshBasicMaterial color={li === 1 ? '#F8FAFC' : '#F59E0B'} />
        </mesh>
      ))}

      {/* Centered Multi-Tier Titanium Hero Turntable */}
      <group position={[0, 0, 0]}>
        <mesh position={[0, -0.28, 0]} receiveShadow>
          <cylinderGeometry args={[3.05, 3.35, 0.16, 40]} />
          <meshStandardMaterial color="#141720" roughness={0.38} metalness={0.72} />
        </mesh>
        <mesh position={[0, -0.18, 0]} receiveShadow>
          <cylinderGeometry args={[2.76, 2.9, 0.12, 40]} />
          <meshStandardMaterial color="#1D222E" roughness={0.32} metalness={0.78} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.115, 0]}>
          <ringGeometry args={[2.56, 2.75, 48]} />
          <meshBasicMaterial color={focusedColor} side={THREE.DoubleSide} />
        </mesh>
        <group
          ref={heroPodRef}
          scale={[0.78, 0.78, 0.78]}
          position={[0, -0.12, 0]}
        >
          <FiredUpVehicleMesh
            key={`hero-${activeSlot}-${focusedVeh.chassisType}`}
            spec={focusedVeh}
            teamColor={focusedColor}
            carIdx={activeSlot}
            visualsRegistry={visualsRef}
          />
        </group>
      </group>

      {/* Optional Flanking Squad Bays when humanCount > 1 */}
      {secondarySlots.map((slotIdx, orderIdx) => {
        const veh =
          FIRED_UP_VEHICLES[(selectedVehicles[slotIdx] ?? 0) % FIRED_UP_VEHICLES.length];
        const pColor = PLAYER_COLORS[slotIdx];
        const [px, py, pz] = secondaryCoords[orderIdx % secondaryCoords.length];
        return (
          <group key={`sec-${slotIdx}`} position={[px, py, pz]}>
            <mesh position={[0, -0.28, 0]} receiveShadow>
              <cylinderGeometry args={[1.65, 1.82, 0.16, 24]} />
              <meshStandardMaterial color="#181A22" roughness={0.45} metalness={0.65} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.19, 0]}>
              <ringGeometry args={[1.48, 1.66, 24]} />
              <meshBasicMaterial color={pColor} side={THREE.DoubleSide} />
            </mesh>
            <group
              ref={(el) => {
                subPodRefs.current[orderIdx] = el;
              }}
              scale={[0.46, 0.46, 0.46]}
              position={[0, -0.19, 0]}
            >
              <FiredUpVehicleMesh
                key={`sub-${slotIdx}-${veh.chassisType}`}
                spec={veh}
                teamColor={pColor}
                carIdx={slotIdx}
                visualsRegistry={visualsRef}
              />
            </group>
          </group>
        );
      })}
    </group>
  );
};
