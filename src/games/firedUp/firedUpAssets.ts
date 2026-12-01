import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const textureCache = new Map<string, THREE.Texture>();
const canvasTextureCache = new Map<string, THREE.CanvasTexture>();

function configurePixelTexture(
  tex: THREE.Texture,
  repeatX: number,
  repeatY: number,
  clampEdge: boolean
): THREE.Texture {
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function createProceduralTexture(
  key: string,
  size: number,
  repeatX: number,
  repeatY: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  uniqueClone = false
): THREE.CanvasTexture {
  const cacheKey = `${key}|${size}|${repeatX}|${repeatY}`;
  let base = canvasTextureCache.get(cacheKey);
  if (!base) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) draw(ctx, size);

    base = new THREE.CanvasTexture(canvas);
    base.wrapS = THREE.RepeatWrapping;
    base.wrapT = THREE.RepeatWrapping;
    base.repeat.set(repeatX, repeatY);
    base.minFilter = THREE.LinearMipmapLinearFilter;
    base.magFilter = THREE.LinearFilter;
    base.generateMipmaps = true;
    base.anisotropy = 8;
    base.colorSpace = THREE.SRGBColorSpace;
    base.needsUpdate = true;
    canvasTextureCache.set(cacheKey, base);
  }

  if (uniqueClone) {
    const cloned = base.clone();
    cloned.wrapS = THREE.RepeatWrapping;
    cloned.wrapT = THREE.RepeatWrapping;
    cloned.repeat.set(repeatX, repeatY);
    cloned.minFilter = THREE.LinearMipmapLinearFilter;
    cloned.magFilter = THREE.LinearFilter;
    cloned.generateMipmaps = true;
    cloned.anisotropy = 8;
    cloned.colorSpace = THREE.SRGBColorSpace;
    cloned.needsUpdate = true;
    return cloned;
  }

  return base;
}

/**
 * Loads and caches a crisp NearestFilter PSP pixel-art texture for 3D geometry.
 * Pass `uniqueClone = true` when the caller intends to animate `.offset` (e.g. scrolling tank treads).
 */
export function getFiredUpPixelTexture(
  path: string,
  repeatX = 1,
  repeatY = 1,
  uniqueClone = false
): THREE.Texture {
  const key = `${path}|${repeatX}|${repeatY}|clamp:0`;
  let base = textureCache.get(key);
  if (!base) {
    base = loader.load(path, (loaded) => {
      configurePixelTexture(loaded, repeatX, repeatY, false);
    });
    configurePixelTexture(base, repeatX, repeatY, false);
    textureCache.set(key, base);
  }
  if (uniqueClone) {
    const cloned = base.clone();
    configurePixelTexture(cloned, repeatX, repeatY, false);
    return cloned;
  }
  return base;
}

/**
 * Loads a sprite-sheet texture with ClampToEdgeWrapping for UV sub-frame sampling.
 */
export function getFiredUpSpriteTexture(path: string): THREE.Texture {
  const key = `${path}|sprite`;
  const existing = textureCache.get(key);
  if (existing) return existing;

  const tex = loader.load(path, (loaded) => {
    configurePixelTexture(loaded, 1, 1, true);
  });
  configurePixelTexture(tex, 1, 1, true);
  textureCache.set(key, tex);
  return tex;
}

/**
 * High-res mipmapped satin military armor plating with subtle camo bands, panel seams, and rivets.
 */
export function getMilitaryArmorTexture(
  chassisType: string,
  primaryHex: string,
  secondaryHex: string
): THREE.CanvasTexture {
  return createProceduralTexture(
    `armor:${chassisType}:${primaryHex}:${secondaryHex}`,
    512,
    1,
    1,
    (ctx, s) => {
      ctx.fillStyle = primaryHex;
      ctx.fillRect(0, 0, s, s);

      // Subtle diagonal tactical camo / tonal armor panels
      ctx.save();
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = secondaryHex;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.14);
      ctx.lineTo(s * 0.45, 0);
      ctx.lineTo(s * 0.68, s * 0.28);
      ctx.lineTo(s * 0.18, s * 0.56);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(s * 0.42, s * 0.85);
      ctx.lineTo(s, s * 0.38);
      ctx.lineTo(s, s * 0.78);
      ctx.lineTo(s * 0.62, s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Fine brushed directional metal grain
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      for (let y = 0; y < s; y += 4) {
        if ((y * 7) % 12 === 0) ctx.fillRect(0, y, s, 1);
      }

      // Machined armor plate seam grid + subtle highlight bevels
      const grid = 128;
      for (let gx = 0; gx < s; gx += grid) {
        for (let gy = 0; gy < s; gy += grid) {
          ctx.strokeStyle = 'rgba(0,0,0,0.42)';
          ctx.lineWidth = 3;
          ctx.strokeRect(gx + 1.5, gy + 1.5, grid - 3, grid - 3);

          ctx.strokeStyle = 'rgba(255,255,255,0.09)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(gx + 4, gy + 4, grid - 8, grid - 8);

          // Recessed corner rivets
          const offsets = [12, grid - 12];
          for (const rx of offsets) {
            for (const ry of offsets) {
              ctx.fillStyle = 'rgba(0,0,0,0.45)';
              ctx.beginPath();
              ctx.arc(gx + rx + 1, gy + ry + 1, 2.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = 'rgba(255,255,255,0.22)';
              ctx.beginPath();
              ctx.arc(gx + rx, gy + ry, 2.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }

      // Louvered vent panel accent in one quadrant
      ctx.fillStyle = 'rgba(10, 12, 16, 0.5)';
      ctx.fillRect(s * 0.56, s * 0.08, s * 0.34, s * 0.1);
      for (let lx = s * 0.58; lx < s * 0.88; lx += 12) {
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(lx, s * 0.095, 6, s * 0.07);
      }
    }
  );
}

/**
 * Clean heavy rubber-steel interlocking tank treads (animatable UV offset when uniqueClone=true).
 */
export function getTankTreadTexture(uniqueClone = false): THREE.CanvasTexture {
  return createProceduralTexture(
    'tank-tread',
    256,
    1,
    4,
    (ctx, s) => {
      ctx.fillStyle = '#181A20';
      ctx.fillRect(0, 0, s, s);

      const linkH = 32;
      for (let y = 0; y < s; y += linkH) {
        // Steel track shoe plate
        ctx.fillStyle = '#2A2E38';
        ctx.fillRect(10, y + 3, s - 20, linkH - 8);
        // Raised rubber chevron pads left & right
        ctx.fillStyle = '#111317';
        ctx.fillRect(18, y + 7, s * 0.34, linkH - 16);
        ctx.fillRect(s * 0.58, y + 7, s * 0.34, linkH - 16);
        // Polished center guide horn highlight
        ctx.fillStyle = '#4B5563';
        ctx.fillRect(s * 0.45, y + 5, s * 0.1, linkH - 12);
        // Highlight edge
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.fillRect(10, y + 3, s - 20, 2);
      }
    },
    uniqueClone
  );
}

/**
 * Mipmapped terrain textures matching each warzone biome cleanly without NearestFilter noise.
 */
export function getTerrainPbrTexture(
  arenaId: string,
  repeatX = 52,
  repeatY = 52
): THREE.CanvasTexture {
  return createProceduralTexture(
    `terrain:${arenaId}`,
    512,
    repeatX,
    repeatY,
    (ctx, s) => {
      if (arenaId === 'arctic-outpost') {
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 160; i++) {
          const x = (i * 97) % s;
          const y = (i * 53) % s;
          const w = 60 + (i % 5) * 28;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(148,163,184,0.18)';
          ctx.fillRect(x, y, w, 10 + (i % 4) * 4);
        }
        ctx.strokeStyle = 'rgba(100,116,139,0.2)';
        ctx.lineWidth = 2;
        for (let y = 32; y < s; y += 96) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.bezierCurveTo(s * 0.3, y + 14, s * 0.7, y - 14, s, y);
          ctx.stroke();
        }
      } else if (arenaId === 'iron-quarry') {
        ctx.fillStyle = '#44403C';
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 220; i++) {
          const x = (i * 83) % s;
          const y = (i * 61) % s;
          const r = 6 + (i % 9) * 3;
          ctx.fillStyle = i % 3 === 0 ? 'rgba(28,25,23,0.38)' : 'rgba(87,83,78,0.28)';
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(180,83,9,0.18)';
        ctx.lineWidth = 2;
        for (let y = 40; y < s; y += 110) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(s, y + 22);
          ctx.stroke();
        }
      } else {
        // Desert Badlands sandstone ripples
        ctx.fillStyle = '#B8915E';
        ctx.fillRect(0, 0, s, s);
        for (let y = 0; y < s; y += 24) {
          ctx.fillStyle = y % 48 === 0 ? 'rgba(255,235,195,0.14)' : 'rgba(120,76,38,0.12)';
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.bezierCurveTo(s * 0.28, y + 9, s * 0.68, y - 9, s, y);
          ctx.lineTo(s, y + 12);
          ctx.bezierCurveTo(s * 0.68, y + 3, s * 0.28, y + 21, 0, y + 12);
          ctx.closePath();
          ctx.fill();
        }
        for (let i = 0; i < 180; i++) {
          const x = (i * 107) % s;
          const y = (i * 71) % s;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(92,58,28,0.18)' : 'rgba(254,243,199,0.16)';
          ctx.fillRect(x, y, 4 + (i % 4), 2 + (i % 3));
        }
      }
    }
  );
}

/**
 * Architectural poured concrete with crisp expansion seams for bunkers and tunnel walls.
 */
export function getConcreteArmorTexture(
  repeatX = 3,
  repeatY = 2
): THREE.CanvasTexture {
  return createProceduralTexture(
    'concrete-armor',
    512,
    repeatX,
    repeatY,
    (ctx, s) => {
      ctx.fillStyle = '#3F434D';
      ctx.fillRect(0, 0, s, s);

      for (let i = 0; i < 240; i++) {
        const x = (i * 113) % s;
        const y = (i * 79) % s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.05)';
        ctx.fillRect(x, y, 18 + (i % 5) * 6, 8 + (i % 3) * 4);
      }

      const cell = 128;
      for (let gx = 0; gx < s; gx += cell) {
        for (let gy = 0; gy < s; gy += cell) {
          ctx.strokeStyle = 'rgba(12,14,18,0.58)';
          ctx.lineWidth = 4;
          ctx.strokeRect(gx + 2, gy + 2, cell - 4, cell - 4);
          ctx.strokeStyle = 'rgba(255,255,255,0.06)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(gx + 5, gy + 5, cell - 10, cell - 10);

          // Concrete form tie-holes
          ctx.fillStyle = 'rgba(0,0,0,0.52)';
          ctx.beginPath();
          ctx.arc(gx + 18, gy + 18, 3, 0, Math.PI * 2);
          ctx.arc(gx + cell - 18, gy + 18, 3, 0, Math.PI * 2);
          ctx.arc(gx + 18, gy + cell - 18, 3, 0, Math.PI * 2);
          ctx.arc(gx + cell - 18, gy + cell - 18, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  );
}

/**
 * Clean anodized steel/concrete floor tiles for the Hangar showroom.
 */
export function getHangarFloorTexture(
  repeatX = 12,
  repeatY = 8
): THREE.CanvasTexture {
  return createProceduralTexture(
    'hangar-floor',
    512,
    repeatX,
    repeatY,
    (ctx, s) => {
      ctx.fillStyle = '#151820';
      ctx.fillRect(0, 0, s, s);

      const tile = 128;
      for (let gx = 0; gx < s; gx += tile) {
        for (let gy = 0; gy < s; gy += tile) {
          ctx.fillStyle = ((gx + gy) / tile) % 2 === 0 ? '#171B24' : '#13161E';
          ctx.fillRect(gx + 2, gy + 2, tile - 4, tile - 4);
          ctx.strokeStyle = 'rgba(255,255,255,0.05)';
          ctx.lineWidth = 1;
          ctx.strokeRect(gx + 3, gy + 3, tile - 6, tile - 6);
        }
      }

      // Subtle safety accent line along one edge
      ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
      ctx.fillRect(0, s - 8, s, 4);
    }
  );
}

/**
 * Crisp steel/asphalt viaduct bridge & bunker roadway texture with center dashed divider.
 */
export function getRoadDeckTexture(
  repeatX = 14,
  repeatY = 1
): THREE.CanvasTexture {
  return createProceduralTexture(
    'road-deck',
    512,
    repeatX,
    repeatY,
    (ctx, s) => {
      ctx.fillStyle = '#252932';
      ctx.fillRect(0, 0, s, s);

      // Shoulder warning strips
      ctx.fillStyle = '#333845';
      ctx.fillRect(0, 0, s, 36);
      ctx.fillRect(0, s - 36, s, 36);

      ctx.fillStyle = 'rgba(245, 158, 11, 0.65)';
      ctx.fillRect(0, 36, s, 8);
      ctx.fillRect(0, s - 44, s, 8);

      // Dashed highway center line
      ctx.fillStyle = 'rgba(244, 244, 245, 0.72)';
      for (let x = 24; x < s; x += 128) {
        ctx.fillRect(x, s * 0.5 - 6, 72, 12);
      }

      // Steel expansion joint lines
      ctx.strokeStyle = 'rgba(10, 12, 16, 0.5)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(s * 0.5, 0);
      ctx.lineTo(s * 0.5, s);
      ctx.stroke();
    }
  );
}
