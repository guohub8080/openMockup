/**
 * Offline-Quality Progressive Studio Photo Renderer (WebGL2 HalfFloat Accumulator).
 * Distinct from the 60fps Preview Mode, this engine computes true multi-sample studio photography:
 * 1. Floating-point HDR Equirectangular Softbox PMREM Environment (peak radiance 7.5+)
 * 2. Progressive Stochastic Area-Light Penumbra Soft Shadows (dual 4096px/2048px softbox disks via R2 QMC)
 * 3. Progressive Optical Thin-Lens Depth of Field (Bokeh) + Halton(2,3) Sub-Pixel SSAA
 * 4. Seamless Camera-Aligned Studio Infinity Cyclorama (Obsidian / High-Key White / Editorial Cream / Alpha PNG)
 * 5. Physically Blurred Glossy Studio Tabletop Reflection (planar mirror + micro-roughness sample jitter)
 * 6. AgX / ACES Filmic Tone Mapping + Specular Highlight Bloom + Filmic Vignette + HD/2K/4K PNG Export
 */
import * as THREE from 'three';
import { StudioBackdropId, StudioLightParams } from '../book/types';
import { ContactShadowRig } from '../scene/contactShadow';
import { getRealSceneTabletopMaterial, getStudioEnvironment, kelvinToHex } from '../scene/environments';

export type { StudioBackdropId };
export type RenderEngineId = 'studio' | 'pathtracer';
export type RenderResolutionId = 'viewport' | '1920x1080' | '2560x1440' | '3840x2160' | '4096x4096';

export interface PhotoRenderSettings {
  engine: RenderEngineId;
  backdrop: StudioBackdropId;
  samples: number; // 16..256
  resolution: RenderResolutionId;
  supersample: 1 | 2; // 1x native or 2x SSAA HiDPI supersampling (capped cleanly at 4096px)
  sharpness: number; // 0..1 Contrast-Adaptive Sharpening (CAS)
  softboxRadius: number; // 0..18 cm (area light penumbra radius)
  dofEnabled: boolean;
  aperture: number; // 0..1.5 cm (thin lens radius)
  focusOffset: number; // -15..+15 cm from model center
  floorReflection: number; // 0..0.6
  bloomStrength: number; // 0..0.45
  exposure: number; // 0.6..2.0
  vignette: number; // 0..0.55
  toneMapping: 'agx' | 'aces';
  // GPU BVH Path Tracer parameters
  ptBounces: number; // 2..10
  ptTransmissiveBounces: number; // 2..10
}

export const DEFAULT_PHOTO_RENDER_SETTINGS: PhotoRenderSettings = {
  engine: 'studio',
  backdrop: 'transparent',
  samples: 48,
  resolution: 'viewport',
  supersample: 2,
  sharpness: 0.32,
  softboxRadius: 10.0,
  dofEnabled: false,
  aperture: 0.14,
  focusOffset: 0.0,
  floorReflection: 0.28,
  bloomStrength: 0.0,
  exposure: 1.0,
  vignette: 0.18,
  toneMapping: 'agx',
  ptBounces: 5,
  ptTransmissiveBounces: 6,
};

export interface PhotoRenderProgress {
  sample: number;
  totalSamples: number;
  width: number;
  height: number;
  elapsedMs: number;
  done: boolean;
  engine?: RenderEngineId;
  phaseLabel?: string;
}

/** Low-discrepancy Halton sequence in [0, 1) */
function halton(index: number, base: number): number {
  let f = 1;
  let r = 0;
  let i = index;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

/** R2 quasi-random 2D sequence in [0, 1)^2 */
function r2Sample(n: number): [number, number] {
  const g = 1.324717957244746;
  const a1 = 1 / g;
  const a2 = 1 / (g * g);
  return [(0.5 + a1 * n) % 1, (0.5 + a2 * n) % 1];
}

/** Concentric disk map from [0,1)^2 -> unit disk */
function concentricDisk(u1: number, u2: number): [number, number] {
  const sx = 2 * u1 - 1;
  const sy = 2 * u2 - 1;
  if (sx === 0 && sy === 0) return [0, 0];
  let r: number;
  let theta: number;
  if (Math.abs(sx) > Math.abs(sy)) {
    r = sx;
    theta = (Math.PI / 4) * (sy / sx);
  } else {
    r = sy;
    theta = Math.PI / 2 - (Math.PI / 4) * (sx / sy);
  }
  return [r * Math.cos(theta), r * Math.sin(theta)];
}

/** Build a seamless studio infinity cyclorama sweep mesh (floor curving smoothly into vertical backdrop) */
function createCycloramaGeometry(width: number, floorDepth: number, wallHeight: number, curveR: number): THREE.BufferGeometry {
  const segsProfile = 32;
  const profile: [number, number][] = []; // [z, y] in cyclorama local coords (backdrop sits along -Z)
  // Front flat floor: z from +floorDepth down to -floorDepth*0.35
  const zCurveStart = -floorDepth * 0.32;
  profile.push([floorDepth, 0]);
  profile.push([zCurveStart, 0]);
  // Quarter-circle cove sweep into vertical rear wall
  for (let i = 1; i <= segsProfile; i++) {
    const a = (i / segsProfile) * (Math.PI * 0.5);
    profile.push([zCurveStart - Math.sin(a) * curveR, curveR - Math.cos(a) * curveR]);
  }
  profile.push([zCurveStart - curveR, curveR + wallHeight]);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const hw = width * 0.5;
  for (let i = 0; i < profile.length; i++) {
    const [z, y] = profile[i];
    const v = i / (profile.length - 1);
    positions.push(-hw, y, z, +hw, y, z);
    uvs.push(0, v, 1, v);
  }
  for (let i = 0; i < profile.length - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 3;
    const d = a + 2;
    indices.push(a, b, c, a, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const ACCUM_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const ACCUM_FRAG = /* glsl */ `
  uniform sampler2D uPrev;
  uniform sampler2D uCurr;
  uniform float uWeight;
  varying vec2 vUv;
  void main() {
    vec4 prev = texture2D(uPrev, vUv);
    vec4 curr = texture2D(uCurr, vUv);
    gl_FragColor = mix(prev, curr, uWeight);
  }
`;

const DISPLAY_FRAG = /* glsl */ `
  uniform sampler2D uAccum;
  uniform vec2 uTexelSize;
  uniform float uExposure;
  uniform float uBloom;
  uniform float uVignette;
  uniform float uSharpness;
  uniform int uToneMap; // 0 = AgX, 1 = ACES
  uniform int uTransparent;
  varying vec2 vUv;

  // Khronos PBR Neutral / AgX Filmic approximation (matches Blender 4.x AgX look!)
  vec3 agxDefaultContrastApprox(vec3 x) {
    vec3 x2 = x * x;
    vec3 x4 = x2 * x2;
    return + 15.5     * x4 * x2
           - 40.14    * x4 * x
           + 31.96    * x4
           - 6.868    * x2 * x
           + 0.4298   * x2
           + 0.1191   * x
           - 0.00232;
  }

  vec3 agxToneMap(vec3 col) {
    const mat3 agxMat = mat3(
      0.842479062253094, 0.0423282422610123, 0.0423756549057051,
      0.0784335999999992, 0.878468636469772, 0.0784336,
      0.0792237451477643, 0.0791661274605434, 0.879142973793104
    );
    const mat3 agxInv = mat3(
      1.19687900512017, -0.0528968517574562, -0.0529716355144438,
      -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
      -0.0990297440797205, -0.0989611768448433, 1.15107367264116
    );
    col = max(col, vec3(0.0));
    col = agxMat * col;
    col = clamp(log2(max(col, vec3(1e-6))), -12.47393, 4.026069);
    col = (col - (-12.47393)) / (4.026069 - (-12.47393));
    col = agxDefaultContrastApprox(col);
    col = agxInv * col;
    return clamp(col, 0.0, 1.0);
  }

  vec3 acesToneMap(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  vec3 linearToSrgb(vec3 c) {
    vec3 lo = c * 12.92;
    vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
  }

  vec3 gradeLinear(vec3 lin) {
    if (uToneMap == 0) {
      vec3 agx = agxToneMap(lin);
      return clamp(pow(agx, vec3(1.12)), 0.0, 1.0);
    }
    return linearToSrgb(acesToneMap(lin));
  }

  vec3 sampleLinearRgb(vec2 uv) {
    vec4 t = texture2D(uAccum, clamp(uv, vec2(0.0), vec2(1.0)));
    return uTransparent == 1 ? (t.a > 1e-4 ? t.rgb / t.a : vec3(0.0)) : t.rgb;
  }

  void main() {
    vec4 raw = texture2D(uAccum, vUv);
    float alpha = uTransparent == 1 ? clamp(raw.a, 0.0, 1.0) : 1.0;
    // Un-premultiply linear RGB before nonlinear tone mapping in Transparent Alpha mode
    // to eliminate dark fringing on anti-aliased silhouettes and soft shadows!
    vec3 col = uTransparent == 1
      ? (alpha > 1e-4 ? raw.rgb / alpha : vec3(0.0))
      : raw.rgb;

    // Subtle 13-tap bright-pass photographic highlight bloom (softens chrome & glass glints)
    if (uBloom > 0.001 && (uTransparent == 0 || alpha > 1e-3)) {
      vec3 glow = vec3(0.0);
      float radii[2];
      radii[0] = 2.5;
      radii[1] = 6.0;
      for (int r = 0; r < 2; r++) {
        float rad = radii[r];
        for (int k = 0; k < 6; k++) {
          float ang = float(k) * 1.04719755 + float(r) * 0.52;
          vec2 off = vec2(cos(ang), sin(ang)) * rad * uTexelSize;
          vec3 s = sampleLinearRgb(vUv + off);
          float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
          glow += s * max(0.0, lum - 1.15) / max(lum, 0.001);
        }
      }
      col += (glow / 12.0) * uBloom;
    }

    col *= uExposure;

    // Subtle optical lens vignette (skipped on transparent PNG so cutout alpha stays clean)
    if (uVignette > 0.001 && uTransparent == 0) {
      vec2 d = (vUv - 0.5) * vec2(1.35, 1.0);
      float vig = clamp(1.0 - dot(d, d) * uVignette * 1.35, 0.45, 1.0);
      col *= vig;
    }

    vec3 srgb = gradeLinear(col);

    // FidelityFX-inspired Contrast-Adaptive Sharpening (CAS) — razor-crisp typography & paper micro-edges with zero halo ringing!
    if (uSharpness > 0.005 && (uTransparent == 0 || alpha > 0.92)) {
      vec3 n = gradeLinear(sampleLinearRgb(vUv + vec2(0.0, uTexelSize.y)) * uExposure);
      vec3 s = gradeLinear(sampleLinearRgb(vUv - vec2(0.0, uTexelSize.y)) * uExposure);
      vec3 e = gradeLinear(sampleLinearRgb(vUv + vec2(uTexelSize.x, 0.0)) * uExposure);
      vec3 w = gradeLinear(sampleLinearRgb(vUv - vec2(uTexelSize.x, 0.0)) * uExposure);
      vec3 mn = min(srgb, min(min(n, s), min(e, w)));
      vec3 mx = max(srgb, max(max(n, s), max(e, w)));
      // Adaptive weight dampens high-contrast edges to prevent ringing while crisping fine detail
      vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0);
      amp = sqrt(amp);
      float peak = -1.0 / mix(8.0, 5.0, clamp(uSharpness, 0.0, 1.0));
      vec3 wt = amp * (peak * clamp(uSharpness * 1.35, 0.0, 1.35));
      vec3 sharpened = (srgb + (n + s + e + w) * wt) / (1.0 + 4.0 * wt);
      srgb = clamp(sharpened, 0.0, 1.0);
    }

    // WebGLRenderer default premultipliedAlpha=true expects single-premultiplied RGB in framebuffer
    gl_FragColor = uTransparent == 1 ? vec4(srgb * alpha, alpha) : vec4(srgb, 1.0);
  }
`;

export class StudioPhotoRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private displayCtx: CanvasRenderingContext2D;
  private readonly photoScene: THREE.Scene;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly omniLight: THREE.PointLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly cycloramaMesh: THREE.Mesh;
  private readonly cycloramaMat: THREE.MeshStandardMaterial;
  private readonly realSceneTableMesh: THREE.Mesh;
  private readonly reflFloorMesh: THREE.Mesh;
  private readonly reflFloorMat: THREE.ShaderMaterial;
  private readonly alphaShadowMesh: THREE.Mesh;
  private readonly alphaShadowMat: THREE.ShadowMaterial;
  private readonly contactShadow: ContactShadowRig;

  private readonly quadScene: THREE.Scene;
  private readonly quadCam: THREE.OrthographicCamera;
  private readonly accumMat: THREE.ShaderMaterial;
  private readonly displayMat: THREE.ShaderMaterial;
  private readonly quadMesh: THREE.Mesh;

  private sampleRT: THREE.WebGLRenderTarget | null = null;
  private reflRT: THREE.WebGLRenderTarget | null = null;
  private accumA: THREE.WebGLRenderTarget | null = null;
  private accumB: THREE.WebGLRenderTarget | null = null;
  private rtW = 0;
  private rtH = 0;

  private rafId = 0;
  private activeToken = 0;

  constructor(renderer: THREE.WebGLRenderer, private displayCanvas: HTMLCanvasElement) {
    this.renderer = renderer;
    this.displayCtx = displayCanvas.getContext('2d')!;
    this.photoScene = new THREE.Scene();

    // Dual shadow-casting stochastic Area Softbox lights + Rim Kicker
    this.hemiLight = new THREE.HemisphereLight(0xeef3ff, 0x10131a, 0.14);
    this.photoScene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff6ea, 2.4);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(4096, 4096);
    this.keyLight.shadow.camera.near = 4;
    this.keyLight.shadow.camera.far = 220;
    this.keyLight.shadow.bias = -0.0002;
    this.keyLight.shadow.normalBias = 0.018;
    this.photoScene.add(this.keyLight);
    this.photoScene.add(this.keyLight.target);

    this.fillLight = new THREE.DirectionalLight(0xd8e8ff, 0.95);
    this.fillLight.castShadow = true;
    this.fillLight.shadow.mapSize.set(2048, 2048);
    this.fillLight.shadow.camera.near = 4;
    this.fillLight.shadow.camera.far = 220;
    this.fillLight.shadow.bias = -0.0003;
    this.fillLight.shadow.normalBias = 0.025;
    this.photoScene.add(this.fillLight);
    this.photoScene.add(this.fillLight.target);

    this.rimLight = new THREE.DirectionalLight(0xffebd4, 1.05);
    this.rimLight.castShadow = false;
    this.photoScene.add(this.rimLight);
    this.photoScene.add(this.rimLight.target);

    this.omniLight = new THREE.PointLight(0xffdfb8, 180, 120, 1.8);
    this.omniLight.position.set(18, 14, 15);
    this.omniLight.visible = false;
    this.photoScene.add(this.omniLight);

    // Seamless camera-aligned Infinity Cyclorama studio backdrop
    this.cycloramaMat = new THREE.MeshStandardMaterial({
      color: 0x161a23,
      roughness: 0.78,
      metalness: 0.04,
    });
    this.cycloramaMesh = new THREE.Mesh(createCycloramaGeometry(280, 120, 140, 38), this.cycloramaMat);
    this.cycloramaMesh.position.y = -0.025;
    this.cycloramaMesh.receiveShadow = true;
    this.photoScene.add(this.cycloramaMesh);

    // Real-World procedural tabletop (Oak / Travertine / Terrazzo / Slate) feathered seamlessly into 360° HDRI horizon
    this.realSceneTableMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(150, 150),
      getRealSceneTabletopMaterial('daylight-loft'),
    );
    this.realSceneTableMesh.rotation.x = -Math.PI * 0.5;
    this.realSceneTableMesh.position.y = -0.018;
    this.realSceneTableMesh.receiveShadow = true;
    this.realSceneTableMesh.visible = false;
    this.photoScene.add(this.realSceneTableMesh);

    // Glossy tabletop planar reflection overlay (samples reflRT with vertical Fresnel fade!)
    this.reflFloorMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uReflTex: { value: null },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uStrength: { value: 0.24 },
        uCenter: { value: new THREE.Vector3(0, 0, 0) },
        uFadeRadius: { value: 45.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uReflTex;
        uniform vec2 uResolution;
        uniform float uStrength;
        uniform vec3 uCenter;
        uniform float uFadeRadius;
        varying vec3 vWorldPos;
        void main() {
          vec2 screenUv = gl_FragCoord.xy / uResolution;
          vec4 refl = texture2D(uReflTex, vec2(screenUv.x, 1.0 - screenUv.y));
          float dist = length(vWorldPos.xz - uCenter.xz);
          float radial = smoothstep(uFadeRadius, uFadeRadius * 0.15, dist);
          float a = refl.a * uStrength * radial;
          gl_FragColor = vec4(refl.rgb, a);
        }
      `,
    });
    this.reflFloorMesh = new THREE.Mesh(new THREE.CircleGeometry(140, 64), this.reflFloorMat);
    this.reflFloorMesh.rotation.x = -Math.PI * 0.5;
    this.reflFloorMesh.position.y = -0.008;
    this.photoScene.add(this.reflFloorMesh);

    // Transparent Alpha Shadow Catcher for cutout PNG mode
    this.alphaShadowMat = new THREE.ShadowMaterial({ opacity: 0.2, transparent: true });
    this.alphaShadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), this.alphaShadowMat);
    this.alphaShadowMesh.rotation.x = -Math.PI * 0.5;
    this.alphaShadowMesh.position.y = -0.01;
    this.alphaShadowMesh.receiveShadow = true;
    this.photoScene.add(this.alphaShadowMesh);

    // Hemisphere Dual-Scale Studio Contact AO Shadow Rig (matches live viewport studio floor!)
    this.contactShadow = new ContactShadowRig();
    this.photoScene.add(this.contactShadow.mesh);

    // Full-screen post-processing quad
    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.accumMat = new THREE.ShaderMaterial({
      vertexShader: ACCUM_VERT,
      fragmentShader: ACCUM_FRAG,
      uniforms: {
        uPrev: { value: null },
        uCurr: { value: null },
        uWeight: { value: 1.0 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.displayMat = new THREE.ShaderMaterial({
      vertexShader: ACCUM_VERT,
      fragmentShader: DISPLAY_FRAG,
      uniforms: {
        uAccum: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
        uExposure: { value: 1.12 },
        uBloom: { value: 0.0 },
        uVignette: { value: 0.18 },
        uSharpness: { value: 0.32 },
        uToneMap: { value: 0 },
        uTransparent: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
      transparent: false,
    });
    this.quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.accumMat);
    this.quadScene.add(this.quadMesh);
  }

  setDisplayCanvas(nextCanvas: HTMLCanvasElement): void {
    if (this.displayCanvas === nextCanvas) return;
    const prev = this.displayCanvas;
    this.displayCanvas = nextCanvas;
    const ctx = nextCanvas.getContext('2d');
    if (ctx) {
      this.displayCtx = ctx;
      if (prev.width > 0 && prev.height > 0) {
        nextCanvas.width = prev.width;
        nextCanvas.height = prev.height;
        ctx.drawImage(prev, 0, 0);
      }
    }
  }

  private ensureTargets(w: number, h: number): void {
    if (this.rtW === w && this.rtH === h && this.sampleRT && this.reflRT && this.accumA && this.accumB) {
      return;
    }
    this.sampleRT?.dispose();
    this.reflRT?.dispose();
    this.accumA?.dispose();
    this.accumB?.dispose();

    const opts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    };
    this.sampleRT = new THREE.WebGLRenderTarget(w, h, opts);
    this.reflRT = new THREE.WebGLRenderTarget(Math.max(256, Math.round(w * 0.5)), Math.max(256, Math.round(h * 0.5)), opts);
    this.accumA = new THREE.WebGLRenderTarget(w, h, { ...opts, depthBuffer: false });
    this.accumB = new THREE.WebGLRenderTarget(w, h, { ...opts, depthBuffer: false });
    this.rtW = w;
    this.rtH = h;
    if (this.displayCanvas.width !== w || this.displayCanvas.height !== h) {
      this.displayCanvas.width = w;
      this.displayCanvas.height = h;
    }
  }

  cancel(): void {
    this.activeToken++;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  /**
   * Launch an asynchronous progressive multi-sample studio render of the live 3D model & camera.
   * Non-destructive: temporarily renders modelGroup inside the HDR photo scene and immediately restores it!
   */
  renderProgressive(
    modelGroup: THREE.Group,
    previewScene: THREE.Scene,
    sourceCam: THREE.PerspectiveCamera,
    targetPos: THREE.Vector3,
    lightParams: StudioLightParams,
    settings: PhotoRenderSettings,
    viewportWidth: number,
    viewportHeight: number,
    onProgress: (p: PhotoRenderProgress) => void,
  ): void {
    this.cancel();
    const token = this.activeToken;
    const tStart = performance.now();

    // Determine exact crisp output pixel resolution (full DPR + optional 2x SSAA, safely clamped to GPU limit!)
    const maxTex = Math.min(4096, this.renderer.capabilities.maxTextureSize || 4096);
    const ss = settings.supersample === 2 ? 2 : 1;
    let outW: number;
    let outH: number;
    if (settings.resolution === '1920x1080') {
      outW = 1920;
      outH = 1080;
    } else if (settings.resolution === '2560x1440') {
      outW = 2560;
      outH = 1440;
    } else if (settings.resolution === '3840x2160') {
      outW = 3840;
      outH = 2160;
    } else if (settings.resolution === '4096x4096') {
      outW = Math.min(4096, maxTex);
      outH = Math.min(4096, maxTex);
    } else {
      const effScale = Math.max(window.devicePixelRatio || 1, ss);
      outW = Math.max(640, Math.round(viewportWidth * effScale));
      outH = Math.max(480, Math.round(viewportHeight * effScale));
      // Keep aspect ratio locked while safely clamping within 3840px
      const scaleDown = Math.min(1, maxTex / Math.max(outW, outH));
      outW = Math.round(outW * scaleDown);
      outH = Math.round(outH * scaleDown);
    }

    this.ensureTargets(outW, outH);

    // Compute bounding sphere strictly over VISIBLE non-light meshes (Three.js Box3.setFromObject ignores .visible!)
    modelGroup.updateMatrixWorld(true);
    const box = new THREE.Box3();
    modelGroup.traverseVisible((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry && !obj.userData.isLightHelper && !obj.userData.isLightBulb) {
        obj.geometry.computeBoundingBox();
        if (obj.geometry.boundingBox) {
          box.union(obj.geometry.boundingBox.clone().applyMatrix4(obj.matrixWorld));
        }
      }
    });
    if (box.isEmpty()) {
      box.set(new THREE.Vector3(-10, 0, -10), new THREE.Vector3(10, 10, 10));
    }
    const center = new THREE.Vector3();
    const sphere = new THREE.Sphere();
    box.getCenter(center);
    box.getBoundingSphere(sphere);
    const boundR = Math.max(10, sphere.radius);

    // Configure backdrop theme & shared HDR 360° IBL environment (respects custom uploaded .hdr/.exr!)
    const isTransparent = settings.backdrop === 'transparent';
    const isRealScene = settings.backdrop === 'real-scene';
    const envTex = previewScene.environment ?? getStudioEnvironment(this.renderer, lightParams.envPreset);
    const envRotRad = THREE.MathUtils.degToRad(lightParams.environmentOffsetH);
    this.photoScene.environment = envTex;
    const envMult =
      settings.backdrop === 'white'
        ? 0.95
        : isTransparent
          ? 0.92
          : settings.backdrop === 'cream'
            ? 0.85
            : isRealScene
              ? 0.92
              : 0.78;
    this.photoScene.environmentIntensity = Math.max(0.2, lightParams.environmentIntensity * envMult);
    if ('environmentRotation' in this.photoScene) {
      this.photoScene.environmentRotation.y = envRotRad;
    }

    // Check if any visible object opted out of floor projection (inter-object shadows stay 100% active!)
    let anyFloorShadowDisabled = false;
    for (const child of modelGroup.children) {
      if (child.visible && child.userData?.castFloorShadow === false) {
        anyFloorShadowDisabled = true;
        break;
      }
    }

    // In Transparent PNG mode, cast one clean key-light studio shadow (no opposing dark fill shadow ring)
    this.fillLight.castShadow = !isTransparent;
    this.cycloramaMesh.receiveShadow = !anyFloorShadowDisabled;
    this.realSceneTableMesh.receiveShadow = !anyFloorShadowDisabled;

    if (isTransparent) {
      this.photoScene.background = null;
      this.photoScene.backgroundBlurriness = 0;
      this.cycloramaMesh.visible = false;
      this.realSceneTableMesh.visible = false;
      this.alphaShadowMesh.visible = lightParams.showFloor && !anyFloorShadowDisabled;
      this.alphaShadowMat.opacity = Math.min(0.18, lightParams.floorShadowOpacity * 0.24);
      this.hemiLight.intensity = 0.24;
    } else if (isRealScene) {
      this.photoScene.background = envTex;
      this.photoScene.backgroundBlurriness = lightParams.envBgBlur;
      this.photoScene.backgroundIntensity = Math.max(0.45, lightParams.environmentIntensity * 0.9);
      if ('backgroundRotation' in this.photoScene) {
        this.photoScene.backgroundRotation.y = envRotRad;
      }
      this.cycloramaMesh.visible = false;
      this.realSceneTableMesh.material = getRealSceneTabletopMaterial(lightParams.envPreset);
      this.realSceneTableMesh.position.set(center.x, -0.018, center.z);
      const tableScale = Math.max(1.0, boundR / 18);
      this.realSceneTableMesh.scale.setScalar(tableScale);
      this.realSceneTableMesh.visible = lightParams.showFloor;
      this.alphaShadowMesh.visible = false;
      this.hemiLight.intensity = 0.16;
    } else if (settings.backdrop === 'white') {
      this.photoScene.background = new THREE.Color(0xeef1f5);
      this.photoScene.backgroundBlurriness = 0;
      this.cycloramaMat.color.setHex(0xe8ecf2);
      this.cycloramaMat.roughness = 0.78;
      this.cycloramaMat.metalness = 0.02;
      this.cycloramaMesh.visible = true;
      this.realSceneTableMesh.visible = false;
      this.alphaShadowMesh.visible = false;
      this.hemiLight.intensity = 0.24;
    } else if (settings.backdrop === 'cream') {
      this.photoScene.background = new THREE.Color(0xcabca6);
      this.photoScene.backgroundBlurriness = 0;
      this.cycloramaMat.color.setHex(0xc4b59e);
      this.cycloramaMat.roughness = 0.82;
      this.cycloramaMat.metalness = 0.02;
      this.cycloramaMesh.visible = true;
      this.realSceneTableMesh.visible = false;
      this.alphaShadowMesh.visible = false;
      this.hemiLight.intensity = 0.18;
    } else {
      // Deep velvety Obsidian studio sweep
      this.photoScene.background = new THREE.Color(0x090c12);
      this.photoScene.backgroundBlurriness = 0;
      this.cycloramaMat.color.setHex(0x0d111a);
      this.cycloramaMat.roughness = 0.48;
      this.cycloramaMat.metalness = 0.08;
      this.cycloramaMesh.visible = true;
      this.realSceneTableMesh.visible = false;
      this.alphaShadowMesh.visible = false;
      this.hemiLight.intensity = 0.1;
    }

    // Align seamless cyclorama sweep, transparent shadow catcher & planar reflection disk with scene center!
    const camYaw = Math.atan2(sourceCam.position.x - targetPos.x, sourceCam.position.z - targetPos.z);
    const cycScale = Math.max(1.0, boundR / 18);
    this.cycloramaMesh.position.set(center.x, -0.025, center.z);
    this.cycloramaMesh.rotation.y = camYaw;
    this.cycloramaMesh.scale.setScalar(cycScale);
    this.alphaShadowMesh.position.set(center.x, -0.01, center.z);
    this.alphaShadowMesh.scale.setScalar(cycScale);
    this.reflFloorMesh.position.set(center.x, -0.008, center.z);
    this.reflFloorMesh.scale.setScalar(cycScale);

    // Configure Hemisphere Contact AO Shadow Rig (baked once on sample 0 for crisp grounded studio floor)
    this.contactShadow.setVisible(lightParams.showFloor);
    this.contactShadow.setSun(
      lightParams.sunEnabled,
      lightParams.sunHeight,
      lightParams.sunRotation,
      lightParams.sunIntensity,
    );
    this.contactShadow.setGeometryOptions(
      lightParams.floorShadowSoftness ?? 0.85,
      lightParams.floorShadowSpread ?? 1.0,
      lightParams.floorShadowDirectional ?? 0.45,
    );
    this.contactShadow.setStyle(
      lightParams.floorShadowOpacity * (isTransparent ? 0.96 : 0.78),
      lightParams.floorShadowColor || (settings.backdrop === 'cream' ? '#241c14' : '#0a0e17'),
      lightParams.floorShadowContact ?? 1.05,
      lightParams.floorShadowHalo ?? 1.05,
    );
    this.contactShadow.markDirty();

    // Base Key Sun/Softbox direction from StudioLightParams
    const elev = THREE.MathUtils.degToRad(lightParams.sunHeight);
    const azim = THREE.MathUtils.degToRad(lightParams.sunRotation);
    const keyDist = Math.max(55, boundR * 4.2);
    const baseKeyDir = new THREE.Vector3(
      Math.cos(elev) * Math.sin(azim),
      Math.sin(elev),
      Math.cos(elev) * Math.cos(azim),
    ).normalize();
    const keyRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), baseKeyDir).normalize();
    if (keyRight.lengthSq() < 0.01) keyRight.set(1, 0, 0);
    const keyUp = new THREE.Vector3().crossVectors(baseKeyDir, keyRight).normalize();

    // Base opposing Fill Softbox & Rear Rim Kicker
    const baseFillDir = new THREE.Vector3(-baseKeyDir.x * 0.9, Math.max(0.45, baseKeyDir.y * 0.75), baseKeyDir.z * 0.5 + 0.5).normalize();
    const fillRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), baseFillDir).normalize();
    const fillUp = new THREE.Vector3().crossVectors(baseFillDir, fillRight).normalize();

    const baseRimDir = new THREE.Vector3(-baseKeyDir.x * 0.6, 0.52, -baseKeyDir.z * 0.95).normalize();

    this.keyLight.visible = lightParams.sunEnabled;
    this.keyLight.color.setHex(kelvinToHex(lightParams.sunColorTemp));
    this.keyLight.intensity = lightParams.sunIntensity * (settings.backdrop === 'white' ? 0.78 : 0.92);
    this.keyLight.target.position.copy(center);
    this.fillLight.intensity = settings.backdrop === 'white' ? 0.42 : 0.48;
    this.fillLight.target.position.copy(center);
    this.rimLight.position.copy(center).addScaledVector(baseRimDir, keyDist * 0.9);
    this.rimLight.target.position.copy(center);
    this.rimLight.intensity = settings.backdrop === 'obsidian' ? 0.95 : 0.45;
    this.omniLight.visible = lightParams.omniEnabled;
    this.omniLight.intensity = lightParams.omniIntensity;
    this.omniLight.position.set(center.x + boundR * 1.4, center.y + boundR * 1.1, center.z + boundR * 1.2);

    // Tighten shadow frustums + dynamically adapt near/far to keyDist so shadows NEVER clip on wide scenes!
    const shR = boundR * 1.65;
    for (const l of [this.keyLight, this.fillLight]) {
      l.shadow.camera.left = -shR;
      l.shadow.camera.right = shR;
      l.shadow.camera.top = shR;
      l.shadow.camera.bottom = -shR;
      l.shadow.camera.near = Math.max(1.0, keyDist - boundR * 3.0);
      l.shadow.camera.far = keyDist + boundR * 3.5;
      l.shadow.camera.updateProjectionMatrix();
    }

    // Clone camera basis for thin-lens DoF & Halton sub-pixel SSAA
    const baseCamPos = sourceCam.position.clone();
    const baseForward = new THREE.Vector3().subVectors(targetPos, baseCamPos).normalize();
    const baseCamRight = new THREE.Vector3().crossVectors(baseForward, sourceCam.up).normalize();
    const baseCamUp = new THREE.Vector3().crossVectors(baseCamRight, baseForward).normalize();
    const focusDist = Math.max(3.0, baseCamPos.distanceTo(center) + settings.focusOffset);
    const focusPoint = baseCamPos.clone().addScaledVector(baseForward, focusDist);

    const renderCam = new THREE.PerspectiveCamera(sourceCam.fov, outW / outH, sourceCam.near, sourceCam.far);
    const reflCam = new THREE.PerspectiveCamera(sourceCam.fov, outW / outH, sourceCam.near, sourceCam.far);

    // Clear accumulators
    this.renderer.setRenderTarget(this.accumA);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.setRenderTarget(this.accumB);
    this.renderer.clear();

    const totalSamples = Math.max(4, Math.round(settings.samples));
    const samplesPerFrame = outW >= 2560 ? 1 : 2;
    let sampleIdx = 0;

    const stepFrame = (): void => {
      if (token !== this.activeToken) return;

      const batchEnd = Math.min(totalSamples, sampleIdx + samplesPerFrame);

      // Temporarily attach active model to HDR Photo Scene and save preview renderer state (always restored in finally!)
      const prevParent = modelGroup.parent;
      const prevToneMapping = this.renderer.toneMapping;
      const prevOutputCS = this.renderer.outputColorSpace;
      const prevPixelRatio = this.renderer.getPixelRatio();
      const prevSize = new THREE.Vector2();
      this.renderer.getSize(prevSize);
      const prevClearColor = new THREE.Color();
      this.renderer.getClearColor(prevClearColor);
      const prevClearAlpha = this.renderer.getClearAlpha();

      // Hide preview-only light wireframe helpers during HDR Photo Render (always restored in finally!)
      const hiddenHelpers: THREE.Object3D[] = [];
      modelGroup.traverse((o) => {
        if (o.userData.isLightHelper && o.visible) {
          o.visible = false;
          hiddenHelpers.push(o);
        }
      });

      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      this.renderer.setPixelRatio(1);
      this.photoScene.add(modelGroup);

      if (sampleIdx === 0 && lightParams.showFloor) {
        this.contactShadow.updateIfDirty(this.renderer, this.photoScene, modelGroup, [
          this.cycloramaMesh,
          this.realSceneTableMesh,
          this.reflFloorMesh,
          this.alphaShadowMesh,
          this.contactShadow.mesh,
        ]);
      }

      try {
        for (; sampleIdx < batchEnd; sampleIdx++) {
          const sNum = sampleIdx + 1;

          // 1. Halton(2, 3) sub-pixel Anti-Aliasing jitter
          const jx = (halton(sNum, 2) - 0.5) / outW;
          const jy = (halton(sNum, 3) - 0.5) / outH;

          // 2. Stochastic Thin-Lens Aperture Depth of Field jitter
          renderCam.position.copy(baseCamPos);
          if (settings.dofEnabled && settings.aperture > 0.005) {
            const [u1, u2] = r2Sample(sNum + 17);
            const [dx, dy] = concentricDisk(u1, u2);
            renderCam.position.addScaledVector(baseCamRight, dx * settings.aperture);
            renderCam.position.addScaledVector(baseCamUp, dy * settings.aperture);
          }
          renderCam.up.copy(baseCamUp);
          renderCam.lookAt(focusPoint);
          renderCam.updateProjectionMatrix();
          renderCam.projectionMatrix.elements[8] += jx * 2.0;
          renderCam.projectionMatrix.elements[9] += jy * 2.0;

          // 3. Stochastic Physical Area-Light Softbox Jitter (true progressive soft shadow penumbras!)
          const [lu1, lu2] = r2Sample(sNum * 3 + 5);
          const [ldx, ldy] = concentricDisk(lu1, lu2);
          const softR = settings.softboxRadius;
          this.keyLight.position
            .copy(center)
            .addScaledVector(baseKeyDir, keyDist)
            .addScaledVector(keyRight, ldx * softR)
            .addScaledVector(keyUp, ldy * softR);

          const [fu1, fu2] = r2Sample(sNum * 5 + 31);
          const [fdx, fdy] = concentricDisk(fu1, fu2);
          this.fillLight.position
            .copy(center)
            .addScaledVector(baseFillDir, keyDist)
            .addScaledVector(fillRight, fdx * softR * 1.45)
            .addScaledVector(fillUp, fdy * softR * 1.45);

          // 4. Optional Physically Blurred Tabletop Planar Reflection Pass
          const doRefl = !isTransparent && lightParams.showFloor && settings.floorReflection > 0.01;
          if (doRefl && this.reflRT) {
            const [ru1, ru2] = r2Sample(sNum * 7 + 71);
            const [rdx, rdy] = concentricDisk(ru1, ru2);
            reflCam.position.set(renderCam.position.x + rdx * 0.24, -renderCam.position.y, renderCam.position.z + rdy * 0.24);
            reflCam.up.set(0, 1, 0);
            reflCam.lookAt(focusPoint.x, -focusPoint.y, focusPoint.z);
            reflCam.updateProjectionMatrix();
            reflCam.projectionMatrix.elements[8] += jx * 2.0;
            reflCam.projectionMatrix.elements[9] -= jy * 2.0;

            const prevBg = this.photoScene.background;
            const prevCycVis = this.cycloramaMesh.visible;
            const prevTableVis = this.realSceneTableMesh.visible;
            const prevShadowVis = this.alphaShadowMesh.visible;
            const prevContactVis = this.contactShadow.mesh.visible;
            this.photoScene.background = null;
            this.cycloramaMesh.visible = false;
            this.realSceneTableMesh.visible = false;
            this.alphaShadowMesh.visible = false;
            this.contactShadow.mesh.visible = false;
            this.reflFloorMesh.visible = false;

            this.renderer.setRenderTarget(this.reflRT);
            this.renderer.setClearColor(0x000000, 0);
            this.renderer.clear();
            this.renderer.render(this.photoScene, reflCam);

            this.photoScene.background = prevBg;
            this.cycloramaMesh.visible = prevCycVis;
            this.realSceneTableMesh.visible = prevTableVis;
            this.alphaShadowMesh.visible = prevShadowVis;
            this.contactShadow.mesh.visible = prevContactVis;
            this.reflFloorMesh.visible = true;
            this.reflFloorMat.uniforms.uReflTex.value = this.reflRT.texture;
            this.reflFloorMat.uniforms.uResolution.value.set(outW, outH);
            const reflScale = settings.backdrop === 'white' ? 0.45 : isRealScene ? 0.42 : 1.0;
            this.reflFloorMat.uniforms.uStrength.value = settings.floorReflection * reflScale;
            this.reflFloorMat.uniforms.uCenter.value.copy(center);
            this.reflFloorMat.uniforms.uFadeRadius.value = boundR * 2.6;
          } else {
            this.reflFloorMesh.visible = false;
          }

          // 5. Render linear HDR sample into sampleRT
          this.renderer.setRenderTarget(this.sampleRT);
          if (isTransparent) {
            this.renderer.setClearColor(0x000000, 0);
          } else if (this.photoScene.background instanceof THREE.Color) {
            this.renderer.setClearColor(this.photoScene.background, 1);
          } else {
            this.renderer.setClearColor(0x000000, 1);
          }
          this.renderer.clear();
          this.renderer.render(this.photoScene, renderCam);

          // 6. Progressive ping-pong HalfFloat accumulation
          const readAcc = sampleIdx % 2 === 0 ? this.accumA! : this.accumB!;
          const writeAcc = sampleIdx % 2 === 0 ? this.accumB! : this.accumA!;
          this.quadMesh.material = this.accumMat;
          this.accumMat.uniforms.uPrev.value = readAcc.texture;
          this.accumMat.uniforms.uCurr.value = this.sampleRT!.texture;
          this.accumMat.uniforms.uWeight.value = 1.0 / sNum;

          this.renderer.setRenderTarget(writeAcc);
          this.renderer.render(this.quadScene, this.quadCam);
        }

        // 7. Photographic Grading Display Pass -> Blit cleanly onto 2D Display Canvas!
        const latestAcc = sampleIdx % 2 === 1 ? this.accumB! : this.accumA!;
        this.quadMesh.material = this.displayMat;
        this.displayMat.uniforms.uAccum.value = latestAcc.texture;
        this.displayMat.uniforms.uTexelSize.value.set(1 / outW, 1 / outH);
        this.displayMat.uniforms.uExposure.value = settings.exposure;
        this.displayMat.uniforms.uBloom.value = settings.bloomStrength;
        this.displayMat.uniforms.uVignette.value = settings.vignette;
        this.displayMat.uniforms.uSharpness.value = settings.sharpness ?? 0.32;
        this.displayMat.uniforms.uToneMap.value = settings.toneMapping === 'agx' ? 0 : 1;
        this.displayMat.uniforms.uTransparent.value = isTransparent ? 1 : 0;

        this.renderer.setSize(outW, outH, false);
        this.renderer.setRenderTarget(null);
        this.renderer.setClearColor(0x000000, 0);
        this.renderer.clear();
        this.renderer.render(this.quadScene, this.quadCam);

        this.displayCtx.clearRect(0, 0, outW, outH);
        this.displayCtx.drawImage(this.renderer.domElement, 0, 0, outW, outH);
      } finally {
        for (const h of hiddenHelpers) {
          h.visible = true;
        }
        // Restore Preview WebGLRenderer & Scene state cleanly
        if (prevParent) prevParent.add(modelGroup);
        else previewScene.add(modelGroup);
        this.renderer.setRenderTarget(null);
        this.renderer.setPixelRatio(prevPixelRatio);
        this.renderer.setSize(prevSize.x, prevSize.y, false);
        this.renderer.toneMapping = prevToneMapping;
        this.renderer.outputColorSpace = prevOutputCS;
        this.renderer.setClearColor(prevClearColor, prevClearAlpha);
      }

      const done = sampleIdx >= totalSamples;
      onProgress({
        sample: sampleIdx,
        totalSamples,
        width: outW,
        height: outH,
        elapsedMs: performance.now() - tStart,
        done,
        engine: 'studio',
      });

      if (!done) {
        this.rafId = requestAnimationFrame(stepFrame);
      } else {
        this.rafId = 0;
      }
    };

    this.rafId = requestAnimationFrame(stepFrame);
  }

  /** Promise wrapper around renderProgressive for sequential Batch Render Job Queue execution */
  renderToPngPromise(
    modelGroup: THREE.Group,
    previewScene: THREE.Scene,
    sourceCam: THREE.PerspectiveCamera,
    targetPos: THREE.Vector3,
    lightParams: StudioLightParams,
    settings: PhotoRenderSettings,
    viewportW: number,
    viewportH: number,
    onProgress?: (p: PhotoRenderProgress) => void,
  ): Promise<string> {
    return new Promise((resolve) => {
      this.renderProgressive(
        modelGroup,
        previewScene,
        sourceCam,
        targetPos,
        lightParams,
        settings,
        viewportW,
        viewportH,
        (prog) => {
          onProgress?.(prog);
          if (prog.done) {
            resolve(this.toPngDataUrl());
          }
        },
      );
    });
  }

  /** Export the currently converged Photo Render canvas directly as a lossless PNG data URL */
  toPngDataUrl(): string {
    return this.displayCanvas.toDataURL('image/png');
  }

  dispose(): void {
    this.cancel();
    this.contactShadow.dispose();
    this.sampleRT?.dispose();
    this.reflRT?.dispose();
    this.accumA?.dispose();
    this.accumB?.dispose();
  }
}
