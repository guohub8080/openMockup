/**
 * Parametric Heavyweight Cotton Canvas Tote Bag (`tote-bag` · 帆布手提袋):
 *  - Watertight multi-part cloth mesh sharing exact perimeter seam vertices across
 *    Front Panel (`toteFront`), Back Panel (`toteBack`, blank by default — zero bleed-through!),
 *    Left/Right Gussets, Flat Bottom, Folded Top Hem Cuff, Open Recessed Interior Lining,
 *    and twin flat Herringbone Cotton Webbing Straps with sewn anchor tabs.
 *  - Natural gravity-filled belly drape, strap-anchored cloth folds, upper gusset tuck,
 *    and two studio poses: upright Standing display & top-down Flat-Lay on the studio floor.
 */
import * as THREE from 'three';
import { StudioMaterialLibrary } from './materials';
import { ControlDef, finalizeModel, ModelBuildOutput, ModelSpec, ParamMap } from './types';

export const TOTE_FABRIC_COLORS: Record<string, { hex: number; css: string; dark: boolean }> = {
  natural: { hex: 0xe2d5be, css: '#e2d5be', dark: false },
  ivory: { hex: 0xf1eee6, css: '#f1eee6', dark: false },
  charcoal: { hex: 0x262a33, css: '#262a33', dark: true },
  navy: { hex: 0x23334c, css: '#23334c', dark: true },
  olive: { hex: 0x4c5845, css: '#4c5845', dark: true },
  terracotta: { hex: 0xb65d42, css: '#b65d42', dark: true },
};

const TOTE_STRAP_COLORS: Record<string, { hex: number; roughness: number }> = {
  natural: { hex: 0xe4dac8, roughness: 0.88 },
  black: { hex: 0x1e2128, roughness: 0.86 },
  navy: { hex: 0x1d2b42, roughness: 0.86 },
  leather: { hex: 0x8d5530, roughness: 0.56 },
};

/** Paint unified 14oz cotton canvas weave (warp/weft threads + slub + flecks) onto any 2D canvas */
function paintCanvasWeaveBase(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  fabricKey: string,
  shadeMul = 1.0,
  pitchPx = 4,
  seamless = false,
): void {
  const info = TOTE_FABRIC_COLORS[fabricKey] ?? TOTE_FABRIC_COLORS.natural;
  const baseCol = new THREE.Color(info.hex).multiplyScalar(shadeMul);
  if (seamless) {
    // Strictly uniform periodic base so 2x2 repeating tiles NEVER show a seam line!
    ctx.fillStyle = baseCol.getStyle();
    ctx.fillRect(0, 0, w, h);
  } else {
    const hi = baseCol.clone().offsetHSL(0, 0, info.dark ? 0.025 : 0.014).getStyle();
    const lo = baseCol.clone().offsetHSL(0, 0, -0.022).getStyle();
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, hi);
    bg.addColorStop(1, lo);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle organic tonal cloth blotches (toroidally wrapped when seamless so edges match perfectly!)
  for (let i = 0; i < 16; i++) {
    const cx = (i * 397) % w;
    const cy = (i * 613) % h;
    const r = Math.min(w, h) * (0.12 + (i % 4) * 0.05);
    const light = i % 2 === 0;
    const c0 = info.dark
      ? light
        ? 'rgba(255,255,255,0.028)'
        : 'rgba(0,0,0,0.055)'
      : light
        ? 'rgba(255,252,245,0.05)'
        : 'rgba(110,92,66,0.042)';
    const drawDisc = (ox: number, oy: number) => {
      const g = ctx.createRadialGradient(ox, oy, 4, ox, oy, r);
      g.addColorStop(0, c0);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    };
    drawDisc(cx, cy);
    if (seamless) {
      if (cx < r) drawDisc(cx + w, cy);
      if (cx > w - r) drawDisc(cx - w, cy);
      if (cy < r) drawDisc(cx, cy + h);
      if (cy > h - r) drawDisc(cx, cy - h);
    }
  }

  // Crisp alternating basket-weave warp & weft yarn bands (pitchPx=4 divides 512 & 1024 evenly!)
  const darkThread = info.dark ? 'rgba(0, 0, 0, 0.22)' : 'rgba(92, 74, 52, 0.085)';
  const lightThread = info.dark ? 'rgba(255, 255, 255, 0.065)' : 'rgba(255, 252, 245, 0.14)';
  for (let y = 0; y < h; y += pitchPx) {
    ctx.fillStyle = darkThread;
    ctx.fillRect(0, y, w, Math.max(1, Math.floor(pitchPx * 0.36)));
    ctx.fillStyle = lightThread;
    ctx.fillRect(0, y + Math.floor(pitchPx * 0.45), w, 1);
  }
  for (let x = 0; x < w; x += pitchPx) {
    ctx.fillStyle = darkThread;
    ctx.fillRect(x, 0, Math.max(1, Math.floor(pitchPx * 0.36)), h);
    ctx.fillStyle = lightThread;
    ctx.fillRect(x + Math.floor(pitchPx * 0.45), 0, 1, h);
  }

  // Natural raw cotton seed flecks & yarn slubs
  const fleckCount = Math.round((w * h) / 420);
  for (let i = 0; i < fleckCount; i++) {
    const x = (i * 7919) % w;
    const y = (i * 104729) % h;
    ctx.fillStyle = info.dark
      ? i % 5 === 0
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(0, 0, 0, 0.14)'
      : i % 5 === 0
        ? 'rgba(104, 82, 56, 0.13)'
        : 'rgba(155, 134, 104, 0.09)';
    ctx.fillRect(x, y, i % 7 === 0 ? 3 : 2, i % 9 === 0 ? 3 : 2);
  }
}

/** Seamless tiled plain woven canvas texture for Back, Sides, Bottom, Rounded Rim, and Interior */
const plainCanvasCache = new Map<string, THREE.CanvasTexture>();
function getPlainCanvasTex(fabricKey: string, shadeMul = 1.0): THREE.CanvasTexture {
  const cacheKey = `${fabricKey}_${shadeMul.toFixed(2)}`;
  const cached = plainCanvasCache.get(cacheKey);
  if (cached) return cached;

  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  paintCanvasWeaveBase(ctx, size, size, fabricKey, shadeMul, 4, true);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  plainCanvasCache.set(cacheKey, tex);
  return tex;
}

/** Seamless tiled Herringbone Cotton Webbing / Leather Strap albedo texture */
const webbingTexCache = new Map<string, THREE.CanvasTexture>();
function getWebbingAlbedoTex(strapKey: string, fabricKey: string): THREE.CanvasTexture {
  const key = `${strapKey}_${fabricKey}`;
  const cached = webbingTexCache.get(key);
  if (cached) return cached;

  const fabricInfo = TOTE_FABRIC_COLORS[fabricKey] ?? TOTE_FABRIC_COLORS.natural;
  const strapHex =
    strapKey === 'match'
      ? fabricInfo.hex
      : (TOTE_STRAP_COLORS[strapKey] ?? TOTE_STRAP_COLORS.natural).hex;
  const isDark = new THREE.Color(strapHex).getHSL({ h: 0, s: 0, l: 0 }).l < 0.42;

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = `#${strapHex.toString(16).padStart(6, '0')}`;
  ctx.fillRect(0, 0, size, size);

  if (strapKey === 'leather') {
    // Subtle pebble grain for tan vegetable-tanned leather strap
    for (let i = 0; i < 1600; i++) {
      const x = (i * 5381) % size;
      const y = (i * 92821) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,230,200,0.06)';
      ctx.fillRect(x, y, 2, 2);
    }
  } else {
    // Classic woven herringbone cotton twill webbing stripes
    const img = ctx.getImageData(0, 0, size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const half = size * 0.5;
        const chev = Math.abs((x % half) - half * 0.5);
        const twill = Math.sin(((y + chev * 1.4) / 7) * Math.PI * 2);
        const warp = Math.sin((x / 4) * Math.PI * 2);
        const delta = (twill * 11 + warp * 5) * (isDark ? 0.9 : 0.75);
        const idx = (y * size + x) * 4;
        d[idx] = Math.max(0, Math.min(255, d[idx] + delta));
        d[idx + 1] = Math.max(0, Math.min(255, d[idx + 1] + delta));
        d[idx + 2] = Math.max(0, Math.min(255, d[idx + 2] + delta));
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 14);
  tex.anisotropy = 8;
  webbingTexCache.set(key, tex);
  return tex;
}

/**
 * True tangent-space RGB Normal Map combining crisp 14oz cotton basket-weave threads
 * with gentle organic cloth rumple & soft pressed-fabric micro-creases.
 */
let cachedCanvasNormalMap: THREE.CanvasTexture | null = null;
function getCanvasNormalMap(): THREE.CanvasTexture {
  if (cachedCanvasNormalMap) return cachedCanvasNormalMap;

  const size = 512;
  const height = new Float32Array(size * size);

  // Smooth periodic cloth rumple + woven basket-weave thread heightfield
  const TWO_PI = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const ny = y / size;
    for (let x = 0; x < size; x++) {
      const nx = x / size;

      // 1. Crisp woven 14oz canvas warp & weft threads (4px pitch)
      const cellX = (x / 4) | 0;
      const cellY = (y / 4) | 0;
      const fx = (x % 4) / 4;
      const fy = (y % 4) / 4;
      const warpOver = ((cellX + cellY) & 1) === 0;
      const weave = warpOver
        ? 0.65 * Math.sin(fx * Math.PI) + 0.25 * Math.sin(fy * Math.PI)
        : 0.25 * Math.sin(fx * Math.PI) + 0.65 * Math.sin(fy * Math.PI);

      // 2. Soft periodic diagonal cloth rumple & subtle fabric creases
      const rumple =
        Math.sin((nx * 2 + ny * 1) * TWO_PI) * 0.45 +
        Math.sin((nx * 3 - ny * 2 + 0.35) * TWO_PI) * 0.35 +
        Math.cos((nx * 1 + ny * 4 - 0.2) * TWO_PI) * 0.25 +
        Math.sin((nx * 5 + ny * 3 + 0.7) * TWO_PI) * 0.18 +
        Math.cos((nx * 4 - ny * 5 + 0.15) * TWO_PI) * 0.14;

      height[y * size + x] = weave * 0.55 + rumple * 0.85;
    }
  }

  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const strength = 2.6;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 8;
  cachedCanvasNormalMap = tex;
  return tex;
}

/** Build a clean screen-printed default canvas texture tinted to any fabric palette */
const tintedDefaultCache = new Map<string, THREE.CanvasTexture>();
function getDefaultFrontTextureForFabric(fabricKey: string): THREE.CanvasTexture {
  const cached = tintedDefaultCache.get(fabricKey);
  if (cached) return cached;

  const info = TOTE_FABRIC_COLORS[fabricKey] ?? TOTE_FABRIC_COLORS.natural;
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1120;
  const ctx = c.getContext('2d')!;
  paintCanvasWeaveBase(ctx, 1024, 1120, fabricKey, 1.0, 4, true);

  const inkPrimary = info.dark ? '#f4efe6' : '#24344d';
  const inkMuted = info.dark ? 'rgba(244, 239, 230, 0.72)' : 'rgba(31, 45, 66, 0.72)';
  const accentWarm = fabricKey === 'terracotta' ? '#f3dfc1' : '#d26845';
  const accentSweep = info.dark ? 'rgba(244, 239, 230, 0.88)' : '#264473';

  const cx = 512;
  const cy = 515;

  ctx.strokeStyle = inkPrimary;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx - 210, cy + 165);
  ctx.lineTo(cx - 210, cy - 35);
  ctx.arc(cx, cy - 35, 210, Math.PI, 0, false);
  ctx.lineTo(cx + 210, cy + 165);
  ctx.closePath();
  ctx.stroke();

  ctx.fillStyle = accentWarm;
  ctx.beginPath();
  ctx.arc(cx, cy - 55, 86, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = accentSweep;
  ctx.beginPath();
  ctx.moveTo(cx - 178, cy + 132);
  ctx.quadraticCurveTo(cx - 45, cy - 18, cx + 178, cy + 88);
  ctx.lineTo(cx + 178, cy + 132);
  ctx.closePath();
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = inkPrimary;
  ctx.font = '700 54px Georgia, serif';
  ctx.fillText('OPENMOCKUP', cx, cy + 252);
  ctx.fillStyle = inkMuted;
  ctx.font = '600 22px "Inter", sans-serif';
  ctx.fillText('ATELIER · 14OZ ORGANIC COTTON TOTE', cx, cy + 298);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tintedDefaultCache.set(fabricKey, tex);
  return tex;
}

/** Build a closed 3D swept beveled ribbon mesh along a 3D curve with controllable ribbon normal */
function buildSweptRibbonGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  normalFn: (t: number, tangent: THREE.Vector3) => THREE.Vector3,
  ribbonWidth: number,
  ribbonThickness: number,
  lengthSegs = 48,
): THREE.BufferGeometry {
  // 8-point softly beveled cross-section (width along sideDir, thickness along normalDir)
  const hw = ribbonWidth * 0.5;
  const ht = ribbonThickness * 0.5;
  const bevel = Math.min(ht * 0.55, hw * 0.14);
  const profile: [number, number][] = [
    [-hw + bevel, ht],
    [hw - bevel, ht],
    [hw, ht - bevel],
    [hw, -ht + bevel],
    [hw - bevel, -ht],
    [-hw + bevel, -ht],
    [-hw, -ht + bevel],
    [-hw, ht - bevel],
  ];
  const pCount = profile.length;
  const ringVerts = pCount + 1;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Perimeter arc-length fractions for clean U wrap
  const pU: number[] = [0];
  let pLen = 0;
  for (let k = 0; k < pCount; k++) {
    const [x0, y0] = profile[k];
    const [x1, y1] = profile[(k + 1) % pCount];
    pLen += Math.hypot(x1 - x0, y1 - y0);
    pU.push(pLen);
  }
  for (let k = 0; k < pU.length; k++) pU[k] /= Math.max(1e-6, pLen);

  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const side = new THREE.Vector3();

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    curve.getPoint(t, pt);
    curve.getTangent(t, tan).normalize();
    nrm.copy(normalFn(t, tan));
    // Gram-Schmidt orthogonalize nrm against tangent
    nrm.addScaledVector(tan, -nrm.dot(tan));
    if (nrm.lengthSq() < 1e-6) {
      nrm.set(0, 0, 1).addScaledVector(tan, -tan.z);
    }
    nrm.normalize();
    side.crossVectors(tan, nrm).normalize();

    for (let k = 0; k <= pCount; k++) {
      const [px, py] = profile[k % pCount];
      const vx = pt.x + side.x * px + nrm.x * py;
      const vy = pt.y + side.y * px + nrm.y * py;
      const vz = pt.z + side.z * px + nrm.z * py;
      positions.push(vx, vy, vz);
      uvs.push(pU[k] * 2.0, t);
    }
  }

  for (let i = 0; i < lengthSegs; i++) {
    const r0 = i * ringVerts;
    const r1 = (i + 1) * ringVerts;
    for (let k = 0; k < pCount; k++) {
      const a = r0 + k;
      const b = r0 + k + 1;
      const c = r1 + k;
      const d = r1 + k + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // End caps so handles are watertight
  const addCap = (ringStart: number, flip: boolean) => {
    const cIdx = positions.length / 3;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let k = 0; k < pCount; k++) {
      const vi = (ringStart + k) * 3;
      cx += positions[vi];
      cy += positions[vi + 1];
      cz += positions[vi + 2];
    }
    positions.push(cx / pCount, cy / pCount, cz / pCount);
    uvs.push(0.5, 0.5);
    for (let k = 0; k < pCount; k++) {
      const a = ringStart + k;
      const b = ringStart + ((k + 1) % pCount);
      if (flip) indices.push(cIdx, b, a);
      else indices.push(cIdx, a, b);
    }
  };
  addCap(0, false);
  addCap(lengthSegs * ringVerts, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildToteBag(params: ParamMap, mats: StudioMaterialLibrary): ModelBuildOutput {
  const t0 = performance.now();

  const bagStyle = String(params.bagStyle ?? 'gusseted') === 'flat-no-gusset' ? 'flat-no-gusset' : 'gusseted';
  const W = Math.max(14, Math.min(48, Number(params.width ?? 24.0)));
  const H = Math.max(16, Math.min(52, Number(params.height ?? 27.0)));
  const rawGusset = bagStyle === 'flat-no-gusset' ? 0 : Math.max(0, Math.min(18, Number(params.gusset ?? 7.5)));
  const isNoGusset = bagStyle === 'flat-no-gusset' || rawGusset < 0.05;
  const rawFlatThick = Math.max(0.8, Math.min(6.5, Number(params.bagThickness ?? 2.8)));
  const bottomCornerRadius = isNoGusset
    ? Math.max(0, Math.min(Math.min(W * 0.48, H * 0.45), Number(params.bottomCornerRadius ?? 3.2)))
    : 0;
  const rawPuff = Math.max(0, Math.min(1, Number(params.puffiness ?? (isNoGusset ? 0.25 : 0.48))));
  const wrinkle = Math.max(0, Math.min(1, Number(params.wrinkle ?? 0.38)));
  const pose = String(params.pose ?? 'standing') === 'flat' ? 'flat' : 'standing';
  const handleDrop = Math.max(8, Math.min(32, Number(params.handleDrop ?? 14.5)));
  const handleWidth = Math.max(1.2, Math.min(4.2, Number(params.handleWidth ?? 2.2)));
  const handleSplay = Math.max(0, Math.min(1, Number(params.handleSplay ?? 0.42)));
  const fabricKey = String(params.fabricColor ?? 'natural');
  const strapKey = String(params.strapColor ?? 'match');
  const showStitching = params.stitching !== false;

  const isFlat = pose === 'flat';
  // Flat-lay compresses bag thickness gently onto the table surface; no-gusset keeps uniform slim thickness
  const D = isNoGusset ? (isFlat ? Math.min(rawFlatThick, 1.8) : rawFlatThick) : isFlat ? Math.min(rawGusset, 3.0) : rawGusset;
  const puff = isFlat ? rawPuff * 0.34 : rawPuff;

  const fabricInfo = TOTE_FABRIC_COLORS[fabricKey] ?? TOTE_FABRIC_COLORS.natural;
  const strapInfo =
    strapKey === 'match'
      ? { hex: fabricInfo.hex, roughness: 0.88 }
      : (TOTE_STRAP_COLORS[strapKey] ?? TOTE_STRAP_COLORS.natural);

  // Resolve materials — apply unified woven cotton canvas albedo + tangent-space cloth normal map
  // across ALL surfaces (Front, Back, Sides, Rounded Bottom, Interior, and Webbing Straps)!
  const frontCustom = Boolean(mats.toteFront.userData?.isCustomArtwork || mats.toteFront.userData?.isCustomPbr);
  const backCustom = Boolean(mats.toteBack.userData?.isCustomArtwork || mats.toteBack.userData?.isCustomPbr);
  const canvasNormal = getCanvasNormalMap();
  const nScale = 0.72 + wrinkle * 0.65;

  const frontMat = mats.toteFront.clone();
  if (!frontCustom) {
    frontMat.map = getDefaultFrontTextureForFabric(fabricKey);
    frontMat.color.setHex(0xffffff);
  }
  frontMat.normalMap = canvasNormal;
  frontMat.normalScale = new THREE.Vector2(nScale, nScale);
  frontMat.bumpMap = null;
  frontMat.needsUpdate = true;

  const backMat = mats.toteBack.clone();
  if (!backCustom) {
    const backTex = getPlainCanvasTex(fabricKey, 1.0).clone();
    backTex.repeat.set(2.0, 2.2);
    backTex.needsUpdate = true;
    backMat.map = backTex;
    backMat.color.setHex(0xffffff);
  }
  backMat.normalMap = canvasNormal;
  backMat.normalScale = new THREE.Vector2(nScale, nScale);
  backMat.bumpMap = null;
  backMat.needsUpdate = true;

  const bodyTex = getPlainCanvasTex(fabricKey, 1.0).clone();
  bodyTex.repeat.set(2.0, 2.2);
  bodyTex.needsUpdate = true;
  const bodyMat = mats.toteBody.clone();
  bodyMat.map = bodyTex;
  bodyMat.color.setHex(0xffffff);
  bodyMat.normalMap = canvasNormal;
  bodyMat.normalScale = new THREE.Vector2(nScale * 0.9, nScale * 0.9);
  bodyMat.bumpMap = null;
  bodyMat.needsUpdate = true;

  // Slightly darker woven cotton interior lining for authentic depth inside open bag mouth
  const liningTex = getPlainCanvasTex(fabricKey, fabricInfo.dark ? 0.62 : 0.78).clone();
  liningTex.repeat.set(2.0, 2.0);
  liningTex.needsUpdate = true;
  const liningMat = mats.toteBody.clone();
  liningMat.map = liningTex;
  liningMat.color.setHex(0xffffff);
  liningMat.normalMap = canvasNormal;
  liningMat.normalScale = new THREE.Vector2(0.55, 0.55);
  liningMat.bumpMap = null;
  liningMat.roughness = 0.96;
  liningMat.needsUpdate = true;

  const strapMat = mats.toteStrap.clone();
  strapMat.map = getWebbingAlbedoTex(strapKey, fabricKey);
  strapMat.color.setHex(0xffffff);
  strapMat.roughness = strapInfo.roughness;
  strapMat.needsUpdate = true;

  const stitchMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(fabricInfo.hex).multiplyScalar(fabricInfo.dark ? 1.55 : 0.72),
    roughness: 0.85,
    metalness: 0.0,
  });

  // 1. Higher-resolution cloth mesh (56×52) so organic fabric drape & creases shade like silky heavyweight cotton
  const nu = 56;
  const nv = 52;
  const halfD0 = Math.max(0.42, D * 0.5);
  const halfDTop = isFlat
    ? Math.max(0.32, D * 0.24 + 0.12)
    : Math.max(0.55, D * 0.30 + 0.42 * puff);
  const hemStartV = 1.0 - Math.min(0.14, 2.3 / H);

  const evalPanel = (u: number, v: number, side: 1 | -1, out: THREE.Vector3): THREE.Vector3 => {
    const flare = isNoGusset ? 1.0 : 1 + (isFlat ? 0.025 : 0.055) * Math.pow(v, 1.35);
    const botRound =
      bottomCornerRadius > 0.01 || isNoGusset
        ? 0
        : (D < 1.5 ? 0.045 : 0.024) * Math.pow(1 - Math.min(1, v / 0.22), 2.0);
    const halfWHere = W * 0.5 * flare * (1 - botRound);
    // Subtle organic silhouette cloth sway (breaks rigid CAD vertical edge!)
    const edgeSlouch =
      wrinkle *
      (isFlat ? 0.14 : 0.34) *
      Math.sin(Math.PI * Math.pow(v, 0.9)) *
      (Math.sin(v * Math.PI * 2.2 + (u < 0.5 ? 0.4 : -0.7)) * 0.65 + (u < 0.5 ? -0.35 : 0.35) * Math.sin(v * Math.PI));
    let x = (u - 0.5) * 2 * halfWHere + edgeSlouch * Math.abs(u - 0.5) * 2;

    // Realistic gravity top-mouth drape dip sagging softly between the two handle attachment points
    const uCenter = Math.sin(Math.PI * u);
    const dipWave = Math.sin(Math.PI * Math.max(0, Math.min(1, (u - 0.27) / 0.46)));
    const dipAmt = u > 0.27 && u < 0.73 ? dipWave : 0;
    const mouthDip = -0.68 * (0.25 + 0.75 * wrinkle) * Math.pow(v, 2.8) * (0.35 * uCenter + 0.65 * dipAmt);
    let y = Math.max(0, v * H + mouthDip);

    // True circular bottom-corner rounding for single-layer flat canvas tote bags (0 = square, up to U-bottom!)
    if (bottomCornerRadius > 0.01) {
      const rEff = Math.min(bottomCornerRadius, halfWHere * 0.96, H * 0.46);
      const innerX = Math.max(0, halfWHere - rEff);
      const ax = Math.abs(x);
      if (ax > innerX && y < rEff) {
        const dx = ax - innerX;
        const dy = rEff - y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1e-6) {
          const scale = Math.max(dx, dy) / dist;
          x = Math.sign(x) * (innerX + dx * scale);
          y = Math.max(0, rEff - dy * scale);
        }
      }
    }

    const edgeEnvelope = Math.sin(Math.PI * u);

    // Authentic multi-scale 3D cloth drape folds (visibly catches studio lighting & shadow!):
    //  1) Twin gravity tension ridges descending from strap anchors (u=0.27, 0.73) with concave center valley
    //  2) Diagonal lower-corner cloth compression folds (asymmetric so it feels like real soft fabric)
    //  3) Broad lower-body gravity slouch wave
    const strapPullRidges =
      (Math.exp(-26 * (u - 0.27) * (u - 0.27)) + Math.exp(-26 * (u - 0.73) * (u - 0.73))) *
        Math.pow(v, 1.25) *
        0.72 -
      Math.exp(-22 * (u - 0.5) * (u - 0.5)) * Math.pow(v, 1.15) * 0.52;

    const diagLeft =
      Math.sin((u * 4.2 + v * 3.1 - 0.45 + 0.18 * side) * Math.PI) *
      Math.exp(-5.5 * ((u - 0.22) * (u - 0.22) + (v - 0.28) * (v - 0.28))) *
      0.56;
    const diagRight =
      Math.sin(((1 - u) * 3.9 + v * 2.9 - 0.25 - 0.15 * side) * Math.PI) *
      Math.exp(-5.5 * ((u - 0.78) * (u - 0.78) + (v - 0.34) * (v - 0.34))) *
      0.52;
    const slouchWave =
      Math.sin(Math.PI * (2.6 * v - 0.2 + 0.12 * side)) *
      Math.exp(-4.2 * (v - 0.34) * (v - 0.34)) *
      Math.sin(Math.PI * (u + 0.06 * side)) *
      0.42;
    const upperRipple =
      Math.sin(Math.PI * (4.0 * u - 0.35 * side)) * Math.pow(Math.sin(Math.PI * v), 1.3) * 0.18;

    // Subtle double-layer folded top hem cuff step (outward ridge on v >= hemStartV)
    const hemStep =
      v >= hemStartV
        ? 0.12 * Math.sin(Math.min(1, (v - hemStartV) / 0.018) * Math.PI * 0.5)
        : 0;

    if (isNoGusset) {
      // Straight, uniformly slim flat canvas tote with exact SDF edge pillowing around rounded bottom corners
      const halfT = D * 0.5;
      let dBoundary: number;
      if (bottomCornerRadius > 0.01) {
        const rEff = Math.min(bottomCornerRadius, halfWHere * 0.96, H * 0.46);
        const innerX = Math.max(0, halfWHere - rEff);
        const ax = Math.abs(x);
        if (ax > innerX && y < rEff) {
          dBoundary = Math.max(0, rEff - Math.hypot(ax - innerX, rEff - y));
        } else {
          dBoundary = Math.max(0, Math.min(halfWHere - ax, y));
        }
      } else {
        dBoundary = Math.max(0, Math.min(halfWHere - Math.abs(x), y));
      }
      const bevelW = Math.max(1.4, halfT * 1.45);
      const edgeSoft = 0.54 + 0.46 * Math.sin(Math.min(1, dBoundary / bevelW) * Math.PI * 0.5);
      const uniformHalfZ = halfT * edgeSoft;
      // Smoothly ramp 3D cloth folds to 0 right at the U-perimeter so seams stay 100% watertight & clip-free
      const safeMask = Math.min(1, dBoundary / Math.max(1.6, bevelW)) * Math.sin(Math.PI * Math.min(0.96, v));
      const clothFold =
        wrinkle *
        safeMask *
        (strapPullRidges + diagLeft + diagRight + slouchWave + upperRipple) *
        (isFlat ? 0.55 : 0.95);
      const bellyMask = Math.min(1, dBoundary / Math.max(2.2, bevelW * 1.5)) * Math.sin(Math.PI * v);
      const belly = puff * (0.52 * halfT + 0.42) * bellyMask;
      const z = side * Math.max(halfT * 0.42, uniformHalfZ + belly + clothFold + hemStep);
      return out.set(x, y, z);
    }

    // Boxed-bottom gusseted tote
    const seamHalfZ = halfD0 * (1 - v) + halfDTop * v;
    const vertEnvelope = Math.sin(Math.PI * Math.pow(v, 0.82));
    const belly = puff * (0.30 * D + 1.35) * Math.pow(edgeEnvelope, 1.15) * vertEnvelope;
    const foldMask = Math.pow(edgeEnvelope, 0.65) * Math.sin(Math.PI * Math.min(0.97, v));
    const clothFold =
      wrinkle *
      foldMask *
      (strapPullRidges + diagLeft + diagRight + slouchWave + upperRipple) *
      (isFlat ? 0.6 : 1.15);
    const z = side * Math.max(0.35, seamHalfZ + belly + clothFold + hemStep);
    return out.set(x, y, z);
  };

  // Build Front & Back panels with crisp 0..1 planar UVs (Front faces +Z, Back faces -Z)
  const buildPanelMesh = (side: 1 | -1, mat: THREE.Material, name: string): THREE.Mesh => {
    const cols = nu + 1;
    const rows = nv + 1;
    const pos = new Float32Array(cols * rows * 3);
    const uv = new Float32Array(cols * rows * 2);
    const indices: number[] = [];
    const tmp = new THREE.Vector3();

    for (let j = 0; j < rows; j++) {
      const v = j / nv;
      for (let i = 0; i < cols; i++) {
        const u = i / nu;
        const idx = j * cols + i;
        evalPanel(u, v, side, tmp);
        pos[idx * 3] = tmp.x;
        pos[idx * 3 + 1] = tmp.y;
        pos[idx * 3 + 2] = tmp.z;
        // Distortion-free planar UVs even across rounded bottom corners; mirror U on back
        const uPlanar = bottomCornerRadius > 0.01 ? THREE.MathUtils.clamp(tmp.x / W + 0.5, 0, 1) : u;
        const vPlanar = bottomCornerRadius > 0.01 ? THREE.MathUtils.clamp(tmp.y / H, 0, 1) : v;
        uv[idx * 2] = side === 1 ? uPlanar : 1 - uPlanar;
        uv[idx * 2 + 1] = vPlanar;
      }
    }

    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * cols + i;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        if (side === 1) {
          indices.push(a, b, d, a, d, c);
        } else {
          indices.push(a, d, b, a, c, d);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  // Build Left (u=0) and Right (u=1) side gussets spanning smoothly between Front & Back seams
  const buildSideGusset = (uEdge: 0 | 1, name: string): THREE.Mesh => {
    const nt = 14;
    const cols = nt + 1;
    const rows = nv + 1;
    const pos = new Float32Array(cols * rows * 3);
    const uv = new Float32Array(cols * rows * 2);
    const indices: number[] = [];
    const pF = new THREE.Vector3();
    const pB = new THREE.Vector3();
    const xOutSign = uEdge === 1 ? 1 : -1;

    for (let j = 0; j < rows; j++) {
      const v = j / nv;
      evalPanel(uEdge, v, 1, pF);
      evalPanel(uEdge, v, -1, pB);

      for (let i = 0; i < cols; i++) {
        const t = i / nt;
        const idx = j * cols + i;
        const xBase = THREE.MathUtils.lerp(pF.x, pB.x, t);
        const yBase = THREE.MathUtils.lerp(pF.y, pB.y, t);
        const zBase = THREE.MathUtils.lerp(pF.z, pB.z, t);

        // Authentic tote side profile: soft rounded cloth curve when flat-no-gusset; lower bulge + upper tuck when gusseted
        const bell = Math.sin(Math.PI * t);
        if (isNoGusset) {
          // Smooth semicircular rounded fabric side seam proportional to uniform slim depth
          const roundOut = Math.min(0.42, D * 0.16) * bell;
          pos[idx * 3] = xBase + xOutSign * roundOut;
          pos[idx * 3 + 1] = yBase;
          pos[idx * 3 + 2] = zBase;
          uv[idx * 2] = t * (Math.max(1.2, D) / W);
          uv[idx * 2 + 1] = v;
        } else {
          const lowerBulge = (0.14 * D + 0.35 * puff) * bell * Math.sin(Math.PI * Math.min(1, v / 0.65)) * (1 - v * 0.55);
          const upperTuck =
            !isFlat && D > 2.0 && v > 0.35
              ? -0.20 * D * bell * Math.pow((v - 0.35) / 0.65, 1.35) * (1 - 0.35 * puff)
              : 0;
          const hemOut = v >= hemStartV ? 0.1 * Math.sin(Math.min(1, (v - hemStartV) / 0.018) * Math.PI * 0.5) : 0;

          pos[idx * 3] = xBase + xOutSign * (lowerBulge + upperTuck + hemOut);
          pos[idx * 3 + 1] = yBase;
          pos[idx * 3 + 2] = zBase;
          uv[idx * 2] = t * (Math.max(2, D) / W);
          uv[idx * 2 + 1] = v;
        }
      }
    }

    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nt; i++) {
        const a = j * cols + i;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        if (uEdge === 1) {
          indices.push(a, c, d, a, d, b);
        } else {
          indices.push(a, d, c, a, b, d);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, bodyMat);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  // Unified seamless U-perimeter rounded cloth edge for `isNoGusset` (Left -> Rounded Bottom -> Right):
  // Sweeps along exact smooth 2D outward curve normals so rounded bottom corners NEVER self-intersect or clip!
  const buildUnifiedFlatPerimeter = (): THREE.Mesh => {
    const chainFront: THREE.Vector3[] = [];
    const chainBack: THREE.Vector3[] = [];
    const pushPair = (u: number, v: number) => {
      const pf = evalPanel(u, v, 1, new THREE.Vector3());
      const pb = evalPanel(u, v, -1, new THREE.Vector3());
      // Skip duplicate coincident corner point if distance is tiny
      if (chainFront.length > 0) {
        const prev = chainFront[chainFront.length - 1];
        if (Math.hypot(pf.x - prev.x, pf.y - prev.y) < 1e-4) return;
      }
      chainFront.push(pf);
      chainBack.push(pb);
    };

    // Traverse continuously: top-left (0,1) -> bottom-left (0,0) -> bottom-right (1,0) -> top-right (1,1)
    for (let j = nv; j >= 0; j--) pushPair(0, j / nv);
    for (let i = 1; i <= nu; i++) pushPair(i / nu, 0);
    for (let j = 1; j <= nv; j++) pushPair(1, j / nv);

    const nPts = chainFront.length;
    // Compute exact smooth 2D outward normal (nx, ny) for every perimeter point (CCW chain -> outward is (-ty, tx))
    const outNX = new Float32Array(nPts);
    const outNY = new Float32Array(nPts);
    for (let k = 0; k < nPts; k++) {
      const pPrev = chainFront[Math.max(0, k - 1)];
      const pNext = chainFront[Math.min(nPts - 1, k + 1)];
      const tx = pNext.x - pPrev.x;
      const ty = pNext.y - pPrev.y;
      const len = Math.hypot(tx, ty) || 1;
      // Chain runs down left (0,-1) -> right (+1,0) -> up right (0,+1), so outward right-hand normal is (ty, -tx)
      outNX[k] = ty / len;
      outNY[k] = -tx / len;
    }

    // Cumulative arc length along the U-perimeter for uniform UV mapping
    const arc = new Float32Array(nPts);
    for (let k = 1; k < nPts; k++) {
      arc[k] =
        arc[k - 1] +
        Math.hypot(chainFront[k].x - chainFront[k - 1].x, chainFront[k].y - chainFront[k - 1].y);
    }
    const totalArc = Math.max(1e-4, arc[nPts - 1]);

    const nt = 14;
    const cols = nt + 1;
    const pos = new Float32Array(nPts * cols * 3);
    const uv = new Float32Array(nPts * cols * 2);
    const indices: number[] = [];
    const roundOut = Math.min(0.42, D * 0.16);

    for (let k = 0; k < nPts; k++) {
      const pf = chainFront[k];
      const pb = chainBack[k];
      const nx = outNX[k];
      const ny = outNY[k];
      const vFrac = (arc[k] / totalArc) * ((2 * H + W) / H);
      for (let i = 0; i <= nt; i++) {
        const t = i / nt;
        const bell = Math.sin(Math.PI * t);
        const idx = k * cols + i;
        pos[idx * 3] = THREE.MathUtils.lerp(pf.x, pb.x, t) + nx * roundOut * bell;
        pos[idx * 3 + 1] = THREE.MathUtils.lerp(pf.y, pb.y, t) + ny * roundOut * bell;
        pos[idx * 3 + 2] = THREE.MathUtils.lerp(pf.z, pb.z, t);
        uv[idx * 2] = t * (Math.max(1.2, D) / W);
        uv[idx * 2 + 1] = vFrac;
      }
    }

    for (let k = 0; k < nPts - 1; k++) {
      for (let i = 0; i < nt; i++) {
        const a = k * cols + i;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices.push(a, d, c, a, b, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, bodyMat);
    mesh.name = 'toteFlatPerimeter';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  // Build watertight Flat Bottom Panel (v = 0) for gusseted tote
  const buildBottomPanel = (): THREE.Mesh => {
    const nt = 12;
    const cols = nu + 1;
    const rows = nt + 1;
    const pos = new Float32Array(cols * rows * 3);
    const uv = new Float32Array(cols * rows * 2);
    const indices: number[] = [];
    const pF = new THREE.Vector3();
    const pB = new THREE.Vector3();

    for (let j = 0; j < rows; j++) {
      const t = j / nt;
      for (let i = 0; i < cols; i++) {
        const u = i / nu;
        evalPanel(u, 0, 1, pF);
        evalPanel(u, 0, -1, pB);
        const idx = j * cols + i;
        pos[idx * 3] = THREE.MathUtils.lerp(pF.x, pB.x, t);
        // Smooth U-curved folded cloth bottom (real rounded cotton fold, NOT a sharp knife line!)
        const yBase = THREE.MathUtils.lerp(pF.y, pB.y, t);
        const uFoldDrop = isNoGusset ? Math.min(0.45, D * 0.16) * Math.sin(Math.PI * t) : 0;
        pos[idx * 3 + 1] = yBase - uFoldDrop;
        pos[idx * 3 + 2] = THREE.MathUtils.lerp(pF.z, pB.z, t);
        uv[idx * 2] = u;
        uv[idx * 2 + 1] = t * (Math.max(1.2, D) / H);
      }
    }

    for (let j = 0; j < nt; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * cols + i;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices.push(a, c, d, a, d, b);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, bodyMat);
    mesh.name = 'toteBottom';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  // Build rolled Top Mouth Rim + Deep Recessed Interior Lining Cavity
  const buildTopMouthAndLining = (): THREE.Mesh => {
    // Closed perimeter loop around v = 1: front (u: 0->1), right (t: 0->1), back (u: 1->0), left (t: 1->0)
    const rimPts: THREE.Vector3[] = [];
    const tmp = new THREE.Vector3();
    const pF = new THREE.Vector3();
    const pB = new THREE.Vector3();
    const ntSide = 10;

    for (let i = 0; i < nu; i++) {
      rimPts.push(evalPanel(i / nu, 1, 1, tmp).clone());
    }
    evalPanel(1, 1, 1, pF);
    evalPanel(1, 1, -1, pB);
    for (let i = 0; i < ntSide; i++) {
      const t = i / ntSide;
      const bell = Math.sin(Math.PI * t);
      const xOff = isNoGusset
        ? Math.min(0.42, D * 0.16) * bell
        : (!isFlat && D > 2.0 ? -0.20 * D * bell * (1 - 0.35 * puff) : 0) + 0.1;
      rimPts.push(
        new THREE.Vector3(
          THREE.MathUtils.lerp(pF.x, pB.x, t) + xOff,
          THREE.MathUtils.lerp(pF.y, pB.y, t),
          THREE.MathUtils.lerp(pF.z, pB.z, t),
        ),
      );
    }
    for (let i = nu; i > 0; i--) {
      rimPts.push(evalPanel(i / nu, 1, -1, tmp).clone());
    }
    evalPanel(0, 1, 1, pF);
    evalPanel(0, 1, -1, pB);
    for (let i = ntSide; i > 0; i--) {
      const t = i / ntSide;
      const bell = Math.sin(Math.PI * t);
      const xOff = isNoGusset
        ? Math.min(0.42, D * 0.16) * bell
        : (!isFlat && D > 2.0 ? -0.20 * D * bell * (1 - 0.35 * puff) : 0) + 0.1;
      rimPts.push(
        new THREE.Vector3(
          THREE.MathUtils.lerp(pF.x, pB.x, t) - xOff,
          THREE.MathUtils.lerp(pF.y, pB.y, t),
          THREE.MathUtils.lerp(pF.z, pB.z, t),
        ),
      );
    }

    const nLoop = rimPts.length;
    // Cross-section from outer top lip -> rounded fabric fold -> inner wall descending into bag cavity
    const wallT = isNoGusset ? 0.18 : 0.24;
    const cavityDepth = Math.min(H * 0.72, isFlat ? 5.0 : H * 0.68);
    const rings: Array<{ inset: number; dy: number }> = [
      { inset: 0.0, dy: 0.0 },
      { inset: wallT * 0.45, dy: 0.14 },
      { inset: wallT, dy: 0.04 },
      { inset: wallT * 1.15, dy: -2.4 },
      { inset: wallT * 1.4, dy: -cavityDepth },
    ];

    const cols = nLoop + 1;
    const rows = rings.length;
    const pos = new Float32Array(cols * rows * 3);
    const uv = new Float32Array(cols * rows * 2);
    const indices: number[] = [];

    for (let r = 0; r < rows; r++) {
      const { inset, dy } = rings[r];
      for (let i = 0; i <= nLoop; i++) {
        const p = rimPts[i % nLoop];
        const idx = r * cols + i;
        // Shrink interior wall strictly inside outer cloth envelope so lining never pokes through thin flat bags!
        const innerScaleX = r >= 3 ? (isNoGusset ? 0.94 : 0.97) : 1.0;
        const innerScaleZ = r >= 3 ? (isNoGusset ? 0.22 : isFlat ? 0.45 : 0.72) : 1.0;
        const lenXZ = Math.hypot(p.x, p.z);
        const shrinkX =
          (lenXZ > 1e-4 ? Math.max(0.25, 1 - inset / Math.max(1.2, Math.abs(p.x) + 1.0)) : 1) * innerScaleX;
        const shrinkZ =
          (lenXZ > 1e-4 ? Math.max(0.12, 1 - inset / Math.max(0.45, Math.abs(p.z) + 0.12)) : 1) * innerScaleZ;
        pos[idx * 3] = p.x * shrinkX;
        pos[idx * 3 + 1] = Math.max(0.5, p.y + dy);
        pos[idx * 3 + 2] = p.z * shrinkZ;
        uv[idx * 2] = (i / nLoop) * 2.0;
        uv[idx * 2 + 1] = r / (rows - 1);
      }
    }

    for (let r = 0; r < rows - 1; r++) {
      for (let i = 0; i < nLoop; i++) {
        const a = r * cols + i;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices.push(a, c, d, a, d, b);
      }
    }

    // Close interior cavity floor so light never leaks through the open mouth
    const cIdx = pos.length / 3;
    const lastRow = (rows - 1) * cols;
    const extendedPos = new Float32Array(pos.length + 3);
    extendedPos.set(pos);
    extendedPos[pos.length] = 0;
    extendedPos[pos.length + 1] = Math.max(0.5, H - cavityDepth);
    extendedPos[pos.length + 2] = 0;
    const extendedUv = new Float32Array(uv.length + 2);
    extendedUv.set(uv);
    extendedUv[uv.length] = 0.5;
    extendedUv[uv.length + 1] = 0.5;
    for (let i = 0; i < nLoop; i++) {
      indices.push(cIdx, lastRow + i, lastRow + i + 1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(extendedPos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(extendedUv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, liningMat);
    mesh.name = 'toteInterior';
    mesh.receiveShadow = true;
    return mesh;
  };

  // Build woven flat cotton webbing handles (Front & Back) + sewn cuff anchor patches
  const buildHandleForSide = (side: 1 | -1, name: string): THREE.Group => {
    const g = new THREE.Group();
    g.name = name;
    const uL = 0.27;
    const uR = 0.73;
    const vAnchorBot = Math.max(0.84, hemStartV - 0.018);

    const pLBot = evalPanel(uL, vAnchorBot, side, new THREE.Vector3());
    const pLTop = evalPanel(uL, 1.0, side, new THREE.Vector3());
    const pRBot = evalPanel(uR, vAnchorBot, side, new THREE.Vector3());
    const pRTop = evalPanel(uR, 1.0, side, new THREE.Vector3());

    const strapThick = 0.20;
    const zOff = side * (strapThick * 0.52 + 0.03);

    const pts: THREE.Vector3[] = [];
    if (isFlat) {
      // Relaxed flat-lay webbing arch lying naturally onto the table surface beyond top mouth
      const spreadX = (pRTop.x - pLTop.x) * (0.08 + 0.14 * handleSplay);
      const midZ = side * (0.28 + 0.18 * handleSplay);
      pts.push(
        new THREE.Vector3(pLBot.x, pLBot.y, pLBot.z + zOff),
        new THREE.Vector3(pLTop.x, pLTop.y + 0.4, pLTop.z + zOff),
        new THREE.Vector3(pLTop.x - spreadX, pLTop.y + handleDrop * 0.56, midZ),
        new THREE.Vector3(0, pLTop.y + handleDrop, midZ * 0.55),
        new THREE.Vector3(pRTop.x + spreadX, pRTop.y + handleDrop * 0.56, midZ),
        new THREE.Vector3(pRTop.x, pRTop.y + 0.4, pRTop.z + zOff),
        new THREE.Vector3(pRBot.x, pRBot.y, pRBot.z + zOff),
      );
    } else {
      // Standing studio display: graceful arched cotton straps bowing slightly outward & clearing each other
      const outSplayZ = side * (0.8 + handleSplay * 2.4);
      const peakZ = side * (0.55 + handleSplay * 1.45);
      const shoulderX = (pRTop.x - pLTop.x) * (0.06 + 0.10 * handleSplay);
      pts.push(
        new THREE.Vector3(pLBot.x, pLBot.y, pLBot.z + zOff),
        new THREE.Vector3(pLTop.x, pLTop.y + 0.35, pLTop.z + zOff),
        new THREE.Vector3(pLTop.x - shoulderX, pLTop.y + handleDrop * 0.54, pLTop.z + outSplayZ),
        new THREE.Vector3(0, pLTop.y + handleDrop, peakZ),
        new THREE.Vector3(pRTop.x + shoulderX, pRTop.y + handleDrop * 0.54, pRTop.z + outSplayZ),
        new THREE.Vector3(pRTop.x, pRTop.y + 0.35, pRTop.z + zOff),
        new THREE.Vector3(pRBot.x, pRBot.y, pRBot.z + zOff),
      );
    }

    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.45);
    const ribbonGeo = buildSweptRibbonGeometry(
      curve,
      (t) => {
        // Keep ribbon flat against bag at ends (t near 0 or 1), gently tilting outward over peak
        const peakWeight = Math.sin(Math.PI * t);
        const tiltY = isFlat ? 0.08 * peakWeight : 0.65 * peakWeight;
        return new THREE.Vector3(0, tiltY, side).normalize();
      },
      handleWidth,
      strapThick,
      54,
    );

    const strapMesh = new THREE.Mesh(ribbonGeo, strapMat);
    strapMesh.castShadow = true;
    strapMesh.receiveShadow = true;
    g.add(strapMesh);

    // Subtle stitched reinforcement box bar at each anchor tab
    if (showStitching) {
      const boxH = Math.max(1.4, pLTop.y - pLBot.y - 0.5);
      for (const [pb, pt] of [
        [pLBot, pLTop],
        [pRBot, pRTop],
      ] as const) {
        const anchorMid = pb.clone().lerp(pt, 0.52);
        const stitchBar = new THREE.Mesh(
          new THREE.BoxGeometry(handleWidth * 0.84, boxH * 0.08, 0.04),
          stitchMat,
        );
        stitchBar.position.set(anchorMid.x, pb.y + 0.35, anchorMid.z + side * (strapThick + 0.04));
        g.add(stitchBar);
      }
    }

    return g;
  };

  // Subtle horizontal hem top-stitch line along Front & Back upper cuff
  const buildHemStitchLine = (side: 1 | -1): THREE.Mesh => {
    const pts: THREE.Vector3[] = [];
    const tmp = new THREE.Vector3();
    for (let i = 0; i <= 28; i++) {
      const u = 0.035 + (i / 28) * 0.93;
      evalPanel(u, hemStartV + 0.004, side, tmp);
      pts.push(new THREE.Vector3(tmp.x, tmp.y, tmp.z + side * 0.04));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 36, 0.035, 6, false);
    const m = new THREE.Mesh(tube, stitchMat);
    m.name = side === 1 ? 'toteFrontStitch' : 'toteBackStitch';
    return m;
  };

  const bagInner = new THREE.Group();
  bagInner.add(buildPanelMesh(1, frontMat, 'toteFront'));
  bagInner.add(buildPanelMesh(-1, backMat, 'toteBack'));
  if (isNoGusset) {
    bagInner.add(buildUnifiedFlatPerimeter());
  } else {
    bagInner.add(buildSideGusset(0, 'toteLeftGusset'));
    bagInner.add(buildSideGusset(1, 'toteRightGusset'));
    bagInner.add(buildBottomPanel());
  }
  bagInner.add(buildTopMouthAndLining());
  bagInner.add(buildHandleForSide(1, 'toteFrontHandle'));
  bagInner.add(buildHandleForSide(-1, 'toteBackHandle'));
  if (showStitching) {
    bagInner.add(buildHemStitchLine(1));
    bagInner.add(buildHemStitchLine(-1));
  }

  const root = new THREE.Group();
  root.name = 'tote-bag-root';
  root.add(bagInner);

  if (isFlat) {
    // Lay face-up flat on the studio table surface (front print faces +Y toward top-down camera)
    bagInner.rotation.x = -Math.PI * 0.5;
  }

  return finalizeModel(root, t0, [
    { label: 'Type', value: isNoGusset ? 'Straight Slim' : 'Gusseted' },
    { label: 'Size', value: `${W.toFixed(1)}×${H.toFixed(1)}×${(isNoGusset ? rawFlatThick : rawGusset).toFixed(1)} cm` },
    { label: 'Canvas', value: fabricKey },
    { label: 'Pose', value: pose },
  ]);
}

const TOTE_CONTROLS: ControlDef[] = [
  {
    kind: 'select',
    key: 'bagStyle',
    label: 'Bag Construction (袋型结构)',
    group: 'Bag Style',
    options: [
      { value: 'gusseted', label: 'Gusseted Box Bottom (有底有侧立底款)' },
      { value: 'flat-no-gusset', label: 'Flat Single-Seam (无底扁平一片款)' },
    ],
  },
  {
    kind: 'select',
    key: 'pose',
    label: 'Pose (摆放姿态)',
    group: 'Bag Style',
    options: [
      { value: 'standing', label: 'Standing Upright (自然站立)' },
      { value: 'flat', label: 'Flat-Lay Studio (平铺俯拍)' },
    ],
  },
  {
    kind: 'select',
    key: 'fabricColor',
    label: 'Canvas Color (帆布底色)',
    group: 'Bag Style',
    options: [
      { value: 'natural', label: 'Natural Ecru (本白棉麻)' },
      { value: 'ivory', label: 'Pure Ivory (象牙白)' },
      { value: 'charcoal', label: 'Charcoal Black (炭黑帆布)' },
      { value: 'navy', label: 'Studio Navy (藏青帆布)' },
      { value: 'olive', label: 'Olive Moss (军绿帆布)' },
      { value: 'terracotta', label: 'Terracotta (陶土橘)' },
    ],
  },
  {
    kind: 'select',
    key: 'strapColor',
    label: 'Strap Color (提手织带色)',
    group: 'Bag Style',
    options: [
      { value: 'match', label: 'Match Canvas (同布同色)' },
      { value: 'natural', label: 'Natural Cotton (本白织带)' },
      { value: 'black', label: 'Matte Black (纯黑织带)' },
      { value: 'navy', label: 'Deep Navy (藏青织带)' },
      { value: 'leather', label: 'Tan Leather (植鞣棕皮)' },
    ],
  },
  { kind: 'slider', key: 'width', label: 'Width (宽度)', min: 14, max: 46, step: 0.5, unit: 'cm', group: 'Dimensions' },
  { kind: 'slider', key: 'height', label: 'Height (高度)', min: 16, max: 50, step: 0.5, unit: 'cm', group: 'Dimensions' },
  {
    kind: 'slider',
    key: 'gusset',
    label: 'Bottom Gusset (底宽)',
    min: 0,
    max: 16,
    step: 0.5,
    unit: 'cm',
    group: 'Dimensions',
    showIf: (p) => p.bagStyle !== 'flat-no-gusset',
  },
  {
    kind: 'slider',
    key: 'bagThickness',
    label: 'Uniform Thickness (均匀袋身厚度)',
    min: 0.8,
    max: 6.5,
    step: 0.2,
    unit: 'cm',
    group: 'Dimensions',
    showIf: (p) => p.bagStyle === 'flat-no-gusset',
  },
  {
    kind: 'slider',
    key: 'bottomCornerRadius',
    label: 'Bottom Corner Radius (底部圆角)',
    min: 0,
    max: 10,
    step: 0.2,
    unit: 'cm',
    group: 'Dimensions',
    showIf: (p) => p.bagStyle === 'flat-no-gusset',
  },
  { kind: 'slider', key: 'puffiness', label: 'Fullness (鼓胀饱满度)', min: 0, max: 1, step: 0.02, group: 'Cloth Drape' },
  { kind: 'slider', key: 'wrinkle', label: 'Cloth Folds (布面褶皱)', min: 0, max: 1, step: 0.02, group: 'Cloth Drape' },
  { kind: 'slider', key: 'handleDrop', label: 'Handle Drop (提手垂高)', min: 8, max: 30, step: 0.5, unit: 'cm', group: 'Webbing Straps' },
  { kind: 'slider', key: 'handleWidth', label: 'Strap Width (织带宽度)', min: 1.2, max: 4.0, step: 0.1, unit: 'cm', group: 'Webbing Straps' },
  { kind: 'slider', key: 'handleSplay', label: 'Strap Splay (提手展开弧度)', min: 0, max: 1, step: 0.02, group: 'Webbing Straps' },
  { kind: 'checkbox', key: 'stitching', label: 'Hem Top-Stitching (袋口车缝明线)', group: 'Webbing Straps' },
];

export const TOTE_BAG_MODEL_SPEC: ModelSpec = {
  id: 'tote-bag',
  category: 'flexibles',
  name: 'Canvas Tote Bag (有底帆布手提袋)',
  pluginTag: 'Bags · CanvasTote',
  defaultParams: () => ({
    bagStyle: 'gusseted',
    pose: 'standing',
    fabricColor: 'natural',
    strapColor: 'match',
    width: 24.0,
    height: 27.0,
    gusset: 7.5,
    bagThickness: 2.8,
    bottomCornerRadius: 0,
    puffiness: 0.48,
    wrinkle: 0.58,
    handleDrop: 14.5,
    handleWidth: 2.2,
    handleSplay: 0.42,
    stitching: true,
  }),
  controls: TOTE_CONTROLS,
  build: buildToteBag,
};

export const TOTE_BAG_FLAT_MODEL_SPEC: ModelSpec = {
  id: 'tote-bag-flat',
  category: 'flexibles',
  name: 'Flat Canvas Tote (无底扁平帆布袋)',
  pluginTag: 'Bags · FlatTote',
  defaultParams: () => ({
    bagStyle: 'flat-no-gusset',
    pose: 'standing',
    fabricColor: 'natural',
    strapColor: 'match',
    width: 24.0,
    height: 28.5,
    gusset: 0,
    bagThickness: 2.8,
    bottomCornerRadius: 3.2,
    puffiness: 0.25,
    wrinkle: 0.62,
    handleDrop: 15.0,
    handleWidth: 2.1,
    handleSplay: 0.35,
    stitching: true,
  }),
  controls: TOTE_CONTROLS,
  build: buildToteBag,
};
