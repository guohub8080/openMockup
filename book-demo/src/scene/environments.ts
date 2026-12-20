/**
 * Shared Procedural Float32 HDRI 360° Studio & Real-Scene Environment Generator.
 * Powers BOTH the 60fps Preview (BookStudio) and Progressive Photo Render (StudioPhotoRenderer),
 * delivering:
 *  - Physically calibrated PMREM CubeUV IBL maps for metallic/glass/paper reflections
 *  - Perspective-accurate 360° Real-Scene architectural & outdoor environments for visible backdrops
 *  - Smooth hardware backgroundBlurriness + 360° horizontal rotation
 *  - Accurate blackbody Kelvin -> RGB color temperature helper (2800K..8000K)
 */
import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EnvPresetId, StudioBackdropId } from '../book/types';

let customEquirectTex: THREE.DataTexture | null = null;

export function clearCustomEquirectEnvironment(): void {
  if (customEquirectTex) {
    customEquirectTex.dispose();
    customEquirectTex = null;
  }
}

function storeCustomFloat32Equirect(data: Float32Array, width: number, height: number): void {
  clearCustomEquirectEnvironment();
  const tex = new THREE.DataTexture(new Float32Array(data), width, height, THREE.RGBAFormat, THREE.FloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.flipY = false;
  tex.needsUpdate = true;
  customEquirectTex = tex;
}

/** Load a custom local `.hdr` (Radiance RGBE), `.exr` (OpenEXR), or regular 360° PNG/JPG into a PMREM CubeUV + Float32 equirect environment */
export async function loadCustomHdriFile(
  renderer: THREE.WebGLRenderer,
  file: File,
): Promise<{ envTexture: THREE.Texture; label: string }> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  try {
    if (ext === 'hdr') {
      const buf = await file.arrayBuffer();
      const loader = new RGBELoader();
      loader.setDataType(THREE.FloatType);
      const parsed = loader.parse(buf);
      const eqTex = new THREE.DataTexture(parsed.data, parsed.width, parsed.height, THREE.RGBAFormat, THREE.FloatType);
      eqTex.mapping = THREE.EquirectangularReflectionMapping;
      eqTex.colorSpace = THREE.LinearSRGBColorSpace;
      eqTex.needsUpdate = true;
      if (parsed.data instanceof Float32Array) {
        storeCustomFloat32Equirect(parsed.data, parsed.width, parsed.height);
      }
      const rt = pmrem.fromEquirectangular(eqTex);
      eqTex.dispose();
      return { envTexture: rt.texture, label: file.name };
    }
    if (ext === 'exr') {
      const buf = await file.arrayBuffer();
      const loader = new EXRLoader();
      loader.setDataType(THREE.FloatType);
      const parsed = loader.parse(buf);
      const eqTex = new THREE.DataTexture(parsed.data, parsed.width, parsed.height, THREE.RGBAFormat, THREE.FloatType);
      eqTex.mapping = THREE.EquirectangularReflectionMapping;
      eqTex.colorSpace = THREE.LinearSRGBColorSpace;
      eqTex.needsUpdate = true;
      if (parsed.data instanceof Float32Array) {
        storeCustomFloat32Equirect(parsed.data, parsed.width, parsed.height);
      }
      const rt = pmrem.fromEquirectangular(eqTex);
      eqTex.dispose();
      return { envTexture: rt.texture, label: file.name };
    }
    // Standard equirectangular LDR image (.jpg/.png/.webp)
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(`Failed to read environment file ${file.name}`));
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(file);
    });
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error(`Invalid image environment ${file.name}`));
      i.src = dataUrl;
    });
    // Also rasterize an equirectangular Float32 linear buffer for GPU Path Tracer compatibility
    const w = Math.min(1024, Math.max(256, img.naturalWidth || 512));
    const h = Math.min(512, Math.max(128, img.naturalHeight || 256));
    const cvs = document.createElement('canvas');
    cvs.width = w;
    cvs.height = h;
    const ctx = cvs.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, w, h);
      const rgba = ctx.getImageData(0, 0, w, h).data;
      const f32 = new Float32Array(w * h * 4);
      for (let p = 0; p < w * h; p++) {
        const i4 = p * 4;
        f32[i4] = Math.pow(rgba[i4] / 255, 2.2);
        f32[i4 + 1] = Math.pow(rgba[i4 + 1] / 255, 2.2);
        f32[i4 + 2] = Math.pow(rgba[i4 + 2] / 255, 2.2);
        f32[i4 + 3] = 1.0;
      }
      storeCustomFloat32Equirect(f32, w, h);
    }
    const eqTex = new THREE.Texture(img);
    eqTex.colorSpace = THREE.SRGBColorSpace;
    eqTex.mapping = THREE.EquirectangularReflectionMapping;
    eqTex.needsUpdate = true;
    const rt = pmrem.fromEquirectangular(eqTex);
    eqTex.dispose();
    return { envTexture: rt.texture, label: file.name };
  } finally {
    pmrem.dispose();
  }
}

export const ENV_PRESET_OPTIONS: { value: EnvPresetId; label: string }[] = [
  { value: 'studio-softbox', label: 'Studio Softbox (影棚柔光箱)' },
  { value: 'daylight-loft', label: 'Sunlit Loft Interior (实景·阳光阁楼)' },
  { value: 'sunset-terrace', label: 'Golden Hour Terrace (实景·日落露台)' },
  { value: 'gallery-white', label: 'Minimalist Art Gallery (实景·美术馆天窗)' },
  { value: 'neon-cyber', label: 'Cyber Editorial Night (实景·赛博夜景)' },
];

export const BACKDROP_OPTIONS: { value: StudioBackdropId; label: string }[] = [
  { value: 'obsidian', label: 'Obsidian Dark Studio (深空影棚)' },
  { value: 'white', label: 'Pure White High-Key (商业白底)' },
  { value: 'cream', label: 'Warm Editorial Cream (暖调杂志)' },
  { value: 'real-scene', label: 'Real-Scene 360° Environment (实景环境)' },
  { value: 'transparent', label: 'Transparent Alpha PNG (透明背景+软投影)' },
];

/** Tanner Helland blackbody color temperature approximation (Kelvin -> [0..1] sRGB-like tint) */
export function kelvinToRgb01(kelvin: number): [number, number, number] {
  const t = Math.max(1500, Math.min(12000, kelvin)) / 100;
  let r: number;
  let g: number;
  let b: number;

  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }

  return [
    Math.max(0, Math.min(255, r)) / 255,
    Math.max(0, Math.min(255, g)) / 255,
    Math.max(0, Math.min(255, b)) / 255,
  ];
}

export function kelvinToHex(kelvin: number): number {
  const [r, g, b] = kelvinToRgb01(kelvin);
  return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Deterministic trigonometric fBm noise for clouds, wood grain, and plaster texture */
function fbm2(x: number, y: number): number {
  const n1 = Math.sin(x * 1.7 + y * 0.9) * Math.cos(y * 1.3 - x * 0.6);
  const n2 = Math.sin(x * 3.9 - y * 2.4 + 1.3) * Math.cos(y * 3.1 + x * 2.1);
  const n3 = Math.sin(x * 8.3 + y * 6.7 + 2.9) * 0.5;
  return 0.5 + 0.28 * n1 + 0.15 * n2 + 0.07 * n3;
}

interface RoomHit {
  face: 'floor' | 'ceil' | 'px' | 'nx' | 'pz' | 'nz';
  x: number;
  y: number;
  z: number;
  t: number;
}

/** Exact ray-AABB interior intersection from origin (0,0,0) for perspective-true 360° rooms */
function intersectRoom(
  dx: number,
  dy: number,
  dz: number,
  rx: number,
  floorY: number,
  ceilY: number,
  rz: number,
): RoomHit {
  let tMin = 1e9;
  let face: RoomHit['face'] = 'pz';

  if (dx > 1e-6) {
    const t = rx / dx;
    if (t < tMin) {
      tMin = t;
      face = 'px';
    }
  } else if (dx < -1e-6) {
    const t = -rx / dx;
    if (t < tMin) {
      tMin = t;
      face = 'nx';
    }
  }

  if (dy > 1e-6) {
    const t = ceilY / dy;
    if (t < tMin) {
      tMin = t;
      face = 'ceil';
    }
  } else if (dy < -1e-6) {
    const t = floorY / dy;
    if (t < tMin) {
      tMin = t;
      face = 'floor';
    }
  }

  if (dz > 1e-6) {
    const t = rz / dz;
    if (t < tMin) {
      tMin = t;
      face = 'pz';
    }
  } else if (dz < -1e-6) {
    const t = -rz / dz;
    if (t < tMin) {
      tMin = t;
      face = 'nz';
    }
  }

  return { face, x: dx * tMin, y: dy * tMin, z: dz * tMin, t: tMin };
}

/** Sample linear HDR radiance [r, g, b] for a given unit direction & preset */
function evalEnvRadiance(
  preset: EnvPresetId,
  u: number,
  v: number,
  dx: number,
  dy: number,
  dz: number,
): [number, number, number] {
  if (preset === 'studio-softbox') {
    // Calibrated commercial studio with 5 rectangular superellipse softboxes + subtle grid floor
    let r: number;
    let g: number;
    let b: number;
    if (v < 0.5) {
      const f = v / 0.5;
      r = mix(0.055, 0.12, f);
      g = mix(0.072, 0.145, f);
      b = mix(0.11, 0.195, f);
    } else {
      const f = Math.pow((v - 0.5) / 0.5, 0.65);
      r = mix(0.12, 0.032, f);
      g = mix(0.145, 0.038, f);
      b = mix(0.195, 0.052, f);
      // Subtle studio cyclorama floor perspective sheen
      if (dy < -0.02) {
        const fx = (dx / -dy) * 1.6;
        const fz = (dz / -dy) * 1.6;
        const radial = Math.exp(-(fx * fx + fz * fz) * 0.06);
        r += 0.065 * radial;
        g += 0.075 * radial;
        b += 0.095 * radial;
      }
    }

    const boxes: [number, number, number, number, number, number, number, number][] = [
      // [u0, v0, ru, rv, R, G, B, sharp]
      [0.5, 0.14, 0.25, 0.09, 3.2, 3.15, 3.08, 3.8], // overhead scrim
      [0.24, 0.31, 0.09, 0.13, 4.3, 3.9, 3.3, 4.8], // warm right key octabox
      [0.77, 0.33, 0.055, 0.2, 3.3, 3.9, 4.7, 5.2], // cool left vertical stripbox
      [0.04, 0.28, 0.07, 0.12, 2.5, 2.65, 2.95, 3.5], // rear kicker
      [0.5, 0.44, 0.18, 0.06, 0.72, 0.75, 0.8, 2.2], // front bounce fill
    ];

    for (let i = 0; i < boxes.length; i++) {
      const [u0, v0, ru, rv, br, bg, bb, sharp] = boxes[i];
      let du = Math.abs(u - u0);
      if (du > 0.5) du = 1.0 - du;
      const dv = Math.abs(v - v0);
      const d = Math.pow(Math.pow(du / ru, 4) + Math.pow(dv / rv, 4), 0.25);
      if (d < 1.35) {
        const w = Math.max(0, 1.0 - Math.pow(Math.max(0, d - 0.68) / 0.67, sharp));
        const fall = w * w;
        r += br * fall;
        g += bg * fall;
        b += bb * fall;
      }
    }
    return [r, g, b];
  }

  if (preset === 'daylight-loft') {
    // Perspective-accurate sunlit architectural design loft with floor-to-ceiling mullioned windows + walnut-oak sunlit floor + ceiling beams
    const hit = intersectRoom(dx, dy, dz, 4.4, -1.55, 2.55, 4.5);
    const plasterGrain = (fbm2(hit.x * 1.4 + hit.z * 0.9, hit.y * 2.1) - 0.5) * 0.05;

    if (hit.face === 'nz' || hit.face === 'px') {
      // Sunlit window wall (-Z has 3 tall floor-to-ceiling loft windows, +X has 2 side bay windows)
      const wallCoord = hit.face === 'nz' ? hit.x : hit.z;
      const winCenters = hit.face === 'nz' ? [-2.7, 0.0, 2.7] : [-1.85, 1.85];
      const winHalfW = hit.face === 'nz' ? 1.02 : 1.08;
      let inWindow = false;
      let localU = 0;
      for (const wc of winCenters) {
        if (Math.abs(wallCoord - wc) < winHalfW && hit.y > -1.32 && hit.y < 2.08) {
          inWindow = true;
          localU = (wallCoord - wc) / winHalfW;
          break;
        }
      }

      if (inWindow) {
        // Dark steel industrial window mullions
        const vNorm = (hit.y + 1.32) / 3.4;
        const isFrame =
          Math.abs(localU) > 0.91 ||
          vNorm < 0.035 ||
          vNorm > 0.965 ||
          Math.abs(localU) < 0.045 ||
          Math.abs(vNorm - 0.33) < 0.025 ||
          Math.abs(vNorm - 0.67) < 0.025;
        if (isFrame) {
          return [0.05, 0.055, 0.068];
        }
        // Bright exterior daylight sky + warm sunlit clouds + subtle green courtyard trees at bottom pane!
        if (vNorm < 0.22) {
          const foliage = 0.72 + 0.35 * fbm2(wallCoord * 3.2, hit.y * 4.5);
          return [0.22 * foliage, 0.42 * foliage, 0.20 * foliage];
        }
        const cloud = smoothstep(0.42, 0.78, fbm2(wallCoord * 0.65 + 1.1, hit.y * 0.95));
        const skyT = clamp01((hit.y + 0.8) / 2.9);
        const skyR = mix(2.3, 1.05, skyT) + cloud * 1.4;
        const skyG = mix(2.38, 1.58, skyT) + cloud * 1.38;
        const skyB = mix(2.55, 2.8, skyT) + cloud * 1.32;
        const sunGlow =
          hit.face === 'nz'
            ? Math.exp(-((wallCoord - 1.8) * (wallCoord - 1.8) * 0.55 + (hit.y - 1.0) * (hit.y - 1.0) * 0.8)) * 2.5
            : 0;
        return [skyR + sunGlow * 1.18, skyG + sunGlow * 1.02, skyB + sunGlow * 0.78];
      }

      // Warm architectural plaster pillar & dark baseboard
      if (hit.y < -1.36) return [0.11, 0.09, 0.075];
      const grad = 0.48 + 0.36 * clamp01((hit.y + 1.55) / 4.0);
      return [
        (0.56 + plasterGrain) * grad,
        (0.49 + plasterGrain) * grad,
        (0.42 + plasterGrain) * grad,
      ];
    }

    if (hit.face === 'nx' || hit.face === 'pz') {
      // Opposite warm terracotta/plaster studio walls with framed minimalist gallery art
      if (hit.y < -1.36) return [0.1, 0.085, 0.072];
      const wallU = hit.face === 'pz' ? hit.x : hit.z;
      if (hit.face === 'pz' && Math.abs(wallU) < 1.65 && hit.y > -0.55 && hit.y < 1.35) {
        const border = Math.abs(wallU) > 1.52 || hit.y < -0.45 || hit.y > 1.25;
        if (border) return [0.11, 0.08, 0.055];
        const art = 0.5 + 0.5 * Math.sin(wallU * 1.5 + hit.y * 1.2);
        return [mix(0.24, 0.52, art), mix(0.32, 0.45, art), mix(0.42, 0.36, art)];
      }
      const bounce = 0.36 + 0.34 * clamp01((hit.y + 1.55) / 4.1) + 0.14 * Math.exp(-wallU * wallU * 0.09);
      return [
        (0.55 + plasterGrain) * bounce,
        (0.48 + plasterGrain) * bounce,
        (0.41 + plasterGrain) * bounce,
      ];
    }

    if (hit.face === 'ceil') {
      // Loft plaster ceiling with parallel dark oak timber beams
      const beamPhase = Math.abs((((hit.z + 4.5) % 1.5) + 1.5) % 1.5 - 0.75);
      if (beamPhase < 0.14) {
        return [0.11, 0.08, 0.055];
      }
      const winSpill = 0.48 + 0.48 * smoothstep(2.0, -4.4, hit.z);
      return [0.68 * winSpill, 0.65 * winSpill, 0.61 * winSpill];
    }

    // Smooth, alias-free warm sunlit oak bounce floor for PMREM (crisp plank detail is rendered on the real 3D tabletop mesh!)
    const sunPool = smoothstep(3.2, -3.8, hit.z) * (0.45 + 0.35 * Math.cos(hit.x * 0.75) * Math.cos(hit.x * 0.75));
    const radial = Math.exp(-(hit.x * hit.x + hit.z * hit.z) * 0.045);
    return [
      0.34 + 0.14 * radial + sunPool * 0.42,
      0.25 + 0.11 * radial + sunPool * 0.34,
      0.175 + 0.075 * radial + sunPool * 0.24,
    ];
  }

  if (preset === 'sunset-terrace') {
    // Physical Golden Hour outdoor terrace: cobalt-to-amber sky + low sun + twilight ridge + warm travertine deck
    const sunDirX = 0.68;
    const sunDirY = 0.21;
    const sunDirZ = -0.70;
    const sunLen = Math.hypot(sunDirX, sunDirY, sunDirZ);
    const sunDot = (dx * sunDirX + dy * sunDirY + dz * sunDirZ) / sunLen;

    if (dy >= -0.025) {
      // Distant coastal mountain silhouette right along horizon
      const azim = Math.atan2(dx, dz);
      const ridgeH =
        0.02 +
        0.042 * Math.sin(azim * 3.0 + 0.8) +
        0.024 * Math.sin(azim * 7.0 - 1.2) +
        0.012 * Math.cos(azim * 13.0);
      if (dy < ridgeH) {
        const haze = smoothstep(-0.02, ridgeH, dy);
        return [mix(0.28, 0.14, haze), mix(0.18, 0.1, haze), mix(0.18, 0.14, haze)];
      }

      // Rayleigh + Mie golden sunset sky gradient
      const elevT = Math.pow(clamp01(dy), 0.55);
      let r = mix(1.42, 0.11, elevT);
      let g = mix(0.68, 0.19, elevT);
      let b = mix(0.42, 0.48, elevT);

      // Opposite-sun twilight lavender cooling
      const antiSun = clamp01(-sunDot * 0.5 + 0.5);
      r = mix(r, r * 0.62, antiSun * (1 - elevT) * 0.65);
      b = mix(b, b * 1.38, antiSun * (1 - elevT) * 0.55);

      // Sunlit stratocumulus sunset clouds
      if (dy > 0.04) {
        const cu = dx / (dy + 0.18);
        const cv = dz / (dy + 0.18);
        const cMask = smoothstep(0.52, 0.82, fbm2(cu * 0.55, cv * 0.55)) * smoothstep(0.04, 0.22, dy);
        const cWarm = clamp01(sunDot * 0.5 + 0.5);
        r = mix(r, mix(0.65, 2.2, cWarm), cMask * 0.65);
        g = mix(g, mix(0.42, 1.12, cWarm), cMask * 0.65);
        b = mix(b, mix(0.48, 0.62, cWarm), cMask * 0.65);
      }

      // Warm Mie solar aureole + HDR golden sun disc
      const aureole = Math.pow(Math.max(0, sunDot), 10) * 1.45 + Math.pow(Math.max(0, sunDot), 64) * 2.8;
      const sunDisc = smoothstep(0.9965, 0.9992, sunDot) * 5.2;
      r += aureole * 1.25 + sunDisc * 1.3;
      g += aureole * 0.72 + sunDisc * 1.05;
      b += aureole * 0.35 + sunDisc * 0.68;
      return [r, g, b];
    }

    // Smooth warm travertine bounce floor for PMREM (crisp stone tiles rendered on real 3D terrace tabletop!)
    const px = dx / -dy;
    const pz = dz / -dy;
    const distFade = Math.exp(-Math.hypot(px, pz) * 0.09);
    const fresnel = Math.pow(1.0 - clamp01(-dy), 3.0);
    const sunSpec = Math.pow(Math.max(0, (dx * sunDirX + dz * sunDirZ) / Math.hypot(sunDirX, sunDirZ)), 8) * fresnel;
    return [
      0.34 + 0.14 * distFade + sunSpec * 0.85 + fresnel * 0.28,
      0.26 + 0.10 * distFade + sunSpec * 0.52 + fresnel * 0.18,
      0.21 + 0.08 * distFade + sunSpec * 0.28 + fresnel * 0.14,
    ];
  }

  if (preset === 'gallery-white') {
    // Minimalist museum gallery: bright skylight coffers, matte off-white walls with wall-washers, pale concrete floor
    const hit = intersectRoom(dx, dy, dz, 5.2, -1.7, 2.9, 5.2);
    if (hit.face === 'ceil') {
      // Architectural recessed rectangular skylight coffers
      const cx = Math.abs((((hit.x + 5.2) % 2.6) + 2.6) % 2.6 - 1.3);
      const cz = Math.abs((((hit.z + 5.2) % 2.6) + 2.6) % 2.6 - 1.3);
      const inSkylight = cx < 0.85 && cz < 0.85;
      if (inSkylight) {
        return [2.75, 2.82, 2.92];
      }
      return [0.78, 0.8, 0.83];
    }

    if (hit.face === 'floor') {
      // Pale architectural terrazzo / micro-cement gallery floor
      const grain = 0.96 + 0.05 * fbm2(hit.x * 3.1, hit.z * 3.1);
      const centerGlow = 0.56 + 0.14 * Math.exp(-(hit.x * hit.x + hit.z * hit.z) * 0.05);
      return [centerGlow * grain, (centerGlow + 0.01) * grain, (centerGlow + 0.025) * grain];
    }

    // Matte white gallery walls with soft gallery wall-washer scallops & recessed shadow gap baseboard
    if (hit.y < -1.52) return [0.22, 0.23, 0.25];
    const wallU = hit.face === 'nz' || hit.face === 'pz' ? hit.x : hit.z;
    const scallop = 0.5 + 0.5 * Math.cos(wallU * 2.1);
    const wash = smoothstep(-0.8, 2.4, hit.y) * (0.28 + 0.22 * scallop);
    const base = 0.62 + wash;
    return [base * 0.99, base * 1.0, base * 1.03];
  }

  // 'neon-cyber': Moody midnight editorial studio with cyan + magenta neon light bars & wet dark horizon
  let r: number;
  let g: number;
  let b: number;
  if (dy >= 0) {
    const t = Math.pow(clamp01(dy), 0.6);
    r = mix(0.08, 0.018, t);
    g = mix(0.05, 0.022, t);
    b = mix(0.16, 0.065, t);
  } else {
    const f = Math.pow(clamp01(-dy), 0.55);
    r = mix(0.07, 0.014, f);
    g = mix(0.045, 0.018, f);
    b = mix(0.13, 0.036, f);
  }

  // Neon cyan left tube, hot magenta right tube, cool overhead strip, distant city bokeh bars
  const neons: [number, number, number, number, number, number, number, number][] = [
    [0.76, 0.34, 0.035, 0.24, 0.25, 3.8, 5.2, 4.5], // electric cyan vertical tube
    [0.24, 0.34, 0.035, 0.24, 5.0, 0.55, 2.9, 4.5], // hot magenta-pink vertical tube
    [0.5, 0.14, 0.24, 0.04, 1.9, 2.6, 3.6, 4.0], // cool ice overhead bar
    [0.03, 0.38, 0.06, 0.09, 3.8, 2.1, 0.5, 3.8], // amber rear edge rim
    // Floor reflections of the cyan & magenta tubes (below horizon!)
    [0.76, 0.66, 0.05, 0.16, 0.08, 0.95, 1.35, 2.5],
    [0.24, 0.66, 0.05, 0.16, 1.25, 0.16, 0.72, 2.5],
  ];
  for (let i = 0; i < neons.length; i++) {
    const [u0, v0, ru, rv, br, bg, bb, sharp] = neons[i];
    let du = Math.abs(u - u0);
    if (du > 0.5) du = 1.0 - du;
    const dv = Math.abs(v - v0);
    const d = Math.pow(Math.pow(du / ru, 4) + Math.pow(dv / rv, 4), 0.25);
    if (d < 1.6) {
      const w = Math.max(0, 1.0 - Math.pow(Math.max(0, d - 0.5) / 1.1, sharp));
      const fall = w * w;
      r += br * fall;
      g += bg * fall;
      b += bb * fall;
    }
  }
  return [r, g, b];
}

const pmremCache = new WeakMap<THREE.WebGLRenderer, Map<EnvPresetId, THREE.Texture>>();
const equirectCache = new Map<EnvPresetId, THREE.DataTexture>();

/**
 * Lazily generate and cache a Float32 Equirectangular HDRI DataTexture for GPU Path Tracing (MIS CDF)
 * and PMREM baking.
 */
export function getStudioEquirectEnvironment(preset: EnvPresetId): THREE.DataTexture {
  const cached = equirectCache.get(preset);
  if (cached) return cached;

  const W = 768;
  const H = 384;
  const data = new Float32Array(W * H * 4);

  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H; // 0 = zenith, 0.5 = horizon, 1 = nadir
    const theta = v * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const phi = (u - 0.5) * Math.PI * 2;
      const dx = sinT * Math.sin(phi);
      const dy = cosT;
      const dz = sinT * Math.cos(phi);

      const [r, g, b] = evalEnvRadiance(preset, u, v, dx, dy, dz);
      const idx = (y * W + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 1.0;
    }
  }

  const hdrTex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  hdrTex.mapping = THREE.EquirectangularReflectionMapping;
  hdrTex.colorSpace = THREE.LinearSRGBColorSpace;
  hdrTex.magFilter = THREE.LinearFilter;
  hdrTex.minFilter = THREE.LinearFilter;
  hdrTex.flipY = false;
  hdrTex.needsUpdate = true;
  equirectCache.set(preset, hdrTex);
  return hdrTex;
}

/** Return the active Float32 equirectangular HDRI (custom uploaded CC0 .hdr/.exr if set, else built-in procedural preset) */
export function getActiveEquirectEnvironment(preset: EnvPresetId): THREE.DataTexture {
  return customEquirectTex ?? getStudioEquirectEnvironment(preset);
}

/**
 * Lazily generate and cache a Float32 HDR PMREM CubeUV environment texture for a renderer + preset.
 * Works seamlessly for BOTH `scene.environment` (IBL reflections) AND `scene.background`
 * (visible 360° real-scene backdrop with hardware `scene.backgroundBlurriness` + `backgroundRotation`).
 */
export function getStudioEnvironment(renderer: THREE.WebGLRenderer, preset: EnvPresetId): THREE.Texture {
  let map = pmremCache.get(renderer);
  if (!map) {
    map = new Map<EnvPresetId, THREE.Texture>();
    pmremCache.set(renderer, map);
  }
  const existing = map.get(preset);
  if (existing) return existing;

  const hdrTex = getStudioEquirectEnvironment(preset);
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromEquirectangular(hdrTex);
  pmrem.dispose();

  map.set(preset, rt.texture);
  return rt.texture;
}

export function disposeRendererEnvironments(renderer: THREE.WebGLRenderer): void {
  const map = pmremCache.get(renderer);
  if (!map) return;
  for (const tex of map.values()) {
    tex.dispose();
  }
  map.clear();
  pmremCache.delete(renderer);
}

/** Soft radial edge-feather alphaMap so 3D real-scene tabletops dissolve seamlessly into the 360° HDRI horizon */
let cachedRadialAlpha: THREE.CanvasTexture | null = null;
function getRadialFadeAlphaMap(): THREE.CanvasTexture {
  if (cachedRadialAlpha) return cachedRadialAlpha;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.18, S * 0.5, S * 0.5, S * 0.5);
  grad.addColorStop(0.0, '#ffffff');
  grad.addColorStop(0.55, '#ffffff');
  grad.addColorStop(0.82, '#888888');
  grad.addColorStop(1.0, '#000000');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  cachedRadialAlpha = tex;
  return tex;
}

const tabletopMatCache = new Map<EnvPresetId, THREE.MeshStandardMaterial>();

/**
 * High-resolution 1024x1024 procedural real-world tabletop material matching each 360° Real-Scene preset:
 * - daylight-loft: Warm sunlit European Oak hardwood planks
 * - sunset-terrace: Warm travertine limestone terrace pavers
 * - gallery-white: Pale architectural micro-cement terrazzo
 * - neon-cyber: Wet dark basalt / brushed slate tabletop (catches vivid cyan/magenta IBL!)
 * - studio-softbox: Matte charcoal seamless studio surface
 */
export function getRealSceneTabletopMaterial(preset: EnvPresetId): THREE.MeshStandardMaterial {
  const cached = tabletopMatCache.get(preset);
  if (cached) return cached;

  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;

  let roughness = 0.62;
  let metalness = 0.04;

  // Deterministic pseudo-random generator so tabletop textures look crisp and identical across renders
  let seed = 1337 + preset.length * 97;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  if (preset === 'daylight-loft') {
    // Warm sunlit European Oak hardwood planks
    roughness = 0.52;
    metalness = 0.04;
    const planks = 7;
    const ph = S / planks;
    for (let p = 0; p < planks; p++) {
      const y0 = p * ph;
      const hue = 27 + (rand() - 0.5) * 5;
      const sat = 36 + (rand() - 0.5) * 8;
      const lit = 40 + (rand() - 0.5) * 9;
      ctx.fillStyle = `hsl(${hue}, ${sat}%, ${lit}%)`;
      ctx.fillRect(0, y0, S, ph);

      // Fine organic wood fibers & cathedral grain bands
      for (let g = 0; g < 65; g++) {
        const gy = y0 + rand() * ph;
        const alpha = 0.04 + rand() * 0.09;
        ctx.strokeStyle = rand() > 0.45 ? `rgba(52, 28, 12, ${alpha})` : `rgba(218, 178, 128, ${alpha * 0.7})`;
        ctx.lineWidth = 1 + rand() * 2.4;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        const wave = (rand() - 0.5) * 9;
        ctx.bezierCurveTo(S * 0.33, gy + wave, S * 0.66, gy - wave, S, gy + wave * 0.4);
        ctx.stroke();
      }
      // Subtle warm sunlight sheen along each plank
      const pg = ctx.createLinearGradient(0, y0, 0, y0 + ph);
      pg.addColorStop(0, 'rgba(30,16,6,0.28)');
      pg.addColorStop(0.05, 'rgba(255,235,205,0.06)');
      pg.addColorStop(0.95, 'rgba(0,0,0,0)');
      pg.addColorStop(1, 'rgba(25,14,5,0.34)');
      ctx.fillStyle = pg;
      ctx.fillRect(0, y0, S, ph);

      // Subtle staggered vertical plank end-joint
      const jx = Math.floor(((p * 0.37 + 0.2) % 0.85 + 0.08) * S);
      ctx.fillStyle = 'rgba(32,18,8,0.38)';
      ctx.fillRect(jx, y0, 2, ph);
    }
  } else if (preset === 'sunset-terrace') {
    // Warm Mediterranean travertine limestone pavers
    roughness = 0.70;
    metalness = 0.02;
    ctx.fillStyle = '#a48f78';
    ctx.fillRect(0, 0, S, S);
    const tiles = 4;
    const ts = S / tiles;
    for (let ty = 0; ty < tiles; ty++) {
      for (let tx = 0; tx < tiles; tx++) {
        const l = 58 + (rand() - 0.5) * 8;
        ctx.fillStyle = `hsl(30, 22%, ${l}%)`;
        ctx.fillRect(tx * ts + 3, ty * ts + 3, ts - 6, ts - 6);
      }
    }
    // Mineral travertine striations & porous specks
    for (let i = 0; i < 420; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const w = 14 + rand() * 75;
      const h = 1.5 + rand() * 4;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(240,224,200,0.08)' : 'rgba(78,58,42,0.09)';
      ctx.fillRect(x, y, w, h);
    }
    // Crisp soft mortar lines
    ctx.strokeStyle = 'rgba(65, 50, 38, 0.42)';
    ctx.lineWidth = 4;
    for (let i = 1; i < tiles; i++) {
      ctx.beginPath();
      ctx.moveTo(i * ts, 0);
      ctx.lineTo(i * ts, S);
      ctx.moveTo(0, i * ts);
      ctx.lineTo(S, i * ts);
      ctx.stroke();
    }
  } else if (preset === 'gallery-white') {
    // Minimalist pale architectural terrazzo / micro-cement gallery plinth
    roughness = 0.56;
    metalness = 0.03;
    ctx.fillStyle = '#cfd3d8';
    ctx.fillRect(0, 0, S, S);
    // Soft troweled micro-cement clouds
    for (let i = 0; i < 90; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const r = 45 + rand() * 130;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const col = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(130,138,148,0.07)';
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Subtle fine terrazzo mineral chips
    for (let i = 0; i < 650; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const sz = 1.5 + rand() * 3.8;
      const tone = rand() > 0.6 ? '#eef0f3' : rand() > 0.3 ? '#9ca3af' : '#b8a99a';
      ctx.fillStyle = tone;
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.arc(x, y, sz, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (preset === 'neon-cyber') {
    // Sleek dark wet basalt / brushed slate tabletop catching cyan + magenta neon reflections
    roughness = 0.24;
    metalness = 0.18;
    ctx.fillStyle = '#151923';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 320; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const r = 20 + rand() * 90;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rand() > 0.5 ? 'rgba(56,189,248,0.04)' : 'rgba(236,72,153,0.035)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Subtle dark architectural slate seams
    ctx.strokeStyle = 'rgba(4, 6, 12, 0.55)';
    ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      const p = (i * S) / 4;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, S);
      ctx.moveTo(0, p);
      ctx.lineTo(S, p);
      ctx.stroke();
    }
  } else {
    // studio-softbox matte charcoal tabletop
    roughness = 0.58;
    metalness = 0.06;
    ctx.fillStyle = '#252b37';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 120; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const r = 40 + rand() * 110;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.025)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({
    map,
    alphaMap: getRadialFadeAlphaMap(),
    transparent: true,
    roughness,
    metalness,
    depthWrite: true,
  });

  tabletopMatCache.set(preset, mat);
  return mat;
}
