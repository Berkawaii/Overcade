import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';

export type FiredUpEnvTheme =
  | 'hangar'
  | 'desert-badlands'
  | 'arctic-outpost'
  | 'iron-quarry';

interface EnvPalette {
  bg: string;
  keyLight: [number, number, number];
  accentA: [number, number, number];
  accentB: [number, number, number];
  floorGlow: [number, number, number];
}

const ENV_PALETTES: Record<FiredUpEnvTheme, EnvPalette> = {
  hangar: {
    bg: '#090B10',
    keyLight: [2.7, 2.75, 2.9],
    accentA: [2.8, 1.35, 0.4],
    accentB: [0.45, 1.8, 2.9],
    floorGlow: [0.16, 0.17, 0.22],
  },
  'desert-badlands': {
    bg: '#3A2D22',
    keyLight: [3.1, 2.85, 2.3],
    accentA: [2.8, 1.75, 0.95],
    accentB: [1.35, 1.85, 2.5],
    floorGlow: [0.55, 0.4, 0.24],
  },
  'arctic-outpost': {
    bg: '#16283B',
    keyLight: [2.6, 2.9, 3.2],
    accentA: [0.95, 2.2, 3.0],
    accentB: [2.3, 2.6, 3.1],
    floorGlow: [0.48, 0.58, 0.72],
  },
  'iron-quarry': {
    bg: '#181414',
    keyLight: [2.7, 2.3, 2.0],
    accentA: [2.9, 0.95, 0.3],
    accentB: [1.1, 1.5, 2.0],
    floorGlow: [0.28, 0.16, 0.12],
  },
};

function normalizeEnvTheme(raw: string): FiredUpEnvTheme {
  if (
    raw === 'hangar' ||
    raw === 'desert-badlands' ||
    raw === 'arctic-outpost' ||
    raw === 'iron-quarry'
  ) {
    return raw;
  }
  return 'desert-badlands';
}

export function useFiredUpEnvironment(themeInput: FiredUpEnvTheme | string): void {
  const { gl, scene } = useThree();
  const theme = normalizeEnvTheme(themeInput);

  useEffect(() => {
    const palette = ENV_PALETTES[theme];
    const pmrem = new THREE.PMREMGenerator(gl);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(palette.bg);

    const disposables: { dispose: () => void }[] = [];

    const addStrip = (
      pos: [number, number, number],
      rot: [number, number, number],
      size: [number, number],
      rgb: [number, number, number]
    ) => {
      const geo = new THREE.PlaneGeometry(size[0], size[1]);
      const color = new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2]);
      const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.rotation.set(rot[0], rot[1], rot[2]);
      envScene.add(mesh);
      disposables.push(geo, mat);
    };

    // Overhead softbox strips for crisp metallic bevel highlights
    addStrip([0, 10, 0], [Math.PI / 2, 0, 0], [3.2, 24], palette.keyLight);
    addStrip([-6, 8.2, 0], [Math.PI / 2, 0.38, 0], [1.8, 22], palette.keyLight);
    addStrip([6, 8.2, 0], [Math.PI / 2, -0.38, 0], [1.8, 22], palette.keyLight);

    // Horizon bounce walls
    addStrip([-12, 2.4, 0], [0, Math.PI / 2, 0], [26, 3.6], palette.accentA);
    addStrip([12, 2.4, 0], [0, -Math.PI / 2, 0], [26, 3.6], palette.accentB);
    addStrip([0, 2.8, 12], [0, Math.PI, 0], [20, 3.2], palette.accentB);
    addStrip([0, 2.8, -12], [0, 0, 0], [20, 3.2], palette.accentA);

    // Ground bounce fill
    addStrip([0, -7, 0], [-Math.PI / 2, 0, 0], [34, 34], palette.floorGlow);

    const prevEnv = scene.environment;
    const rt = pmrem.fromScene(envScene, 0.04);
    scene.environment = rt.texture;

    for (const item of disposables) {
      item.dispose();
    }
    pmrem.dispose();

    return () => {
      if (scene.environment === rt.texture) {
        scene.environment = prevEnv;
      }
      rt.dispose();
    };
  }, [gl, scene, theme]);
}
