/**
 * Real-Time Hemisphere Dual-Scale Studio Contact AO Shadow Rig for Three.js.
 *
 * Computes geometry-exact soft ambient occlusion & grounding studio floor shadows on Y = 0:
 *  1. Tight Contact Seam (`rtTight`): straight-down floor-kissing projection capturing the
 *     exact base outline touching Y = 0, gently softened so the object sits firmly grounded.
 *  2. Hemisphere Softbox Halo (`rtWide`): projects all visible stage meshes onto Y = 0 across
 *     a 16-direction overhead studio dome (inner zenith ring + outer softbox ring) plus an
 *     optional 5-sample jittered Key Softbox directional cluster. Each direction uses WebGL2
 *     `MaxEquation` blending to capture the closest floor-occluding surface with zero overdraw,
 *     then accumulates & smooths with multi-pass separable Gaussian blur into a silky studio cloud.
 *  3. Composites cleanly onto a single transparent horizontal floor plane (`rgba(color, alpha)`),
 *     working identically on Transparent Alpha, Pure White, Cream, Real-Scene, and Obsidian stages.
 *  4. Re-bakes ONLY when geometry, transforms, or lighting change (0 ms/frame while orbiting!).
 */
import * as THREE from 'three';

const PROJECT_VERT = /* glsl */ `
  uniform vec2 uCenter;
  uniform float uHalfSpan;
  uniform vec2 uShear;
  varying float vHeight;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vHeight = wp.y;
    float h = max(0.0, wp.y);
    // Planar oblique projection along overhead hemisphere ray onto Y = 0
    vec2 floorXZ = wp.xz - h * uShear;
    vec2 ndc = (floorXZ - uCenter) / max(0.001, uHalfSpan);
    // PlaneGeometry rotated -PI/2 around X maps v = 1 to -Z and v = 0 to +Z,
    // which matches gl_Position.y = -ndc.y identically with zero UV mirroring!
    gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
  }
`;

const PROJECT_FRAG = /* glsl */ `
  uniform float uMaxHeight;
  uniform float uPower;
  varying float vHeight;

  void main() {
    if (vHeight < -0.25) discard;
    float h = max(0.0, vHeight);
    float atten = pow(clamp(1.0 - h / max(0.001, uMaxHeight), 0.0, 1.0), uPower);
    gl_FragColor = vec4(atten, atten, atten, 1.0);
  }
`;

const QUAD_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const ACCUM_FRAG = /* glsl */ `
  uniform sampler2D tSrc;
  uniform float uWeight;
  varying vec2 vUv;

  void main() {
    float v = texture2D(tSrc, vUv).r * uWeight;
    gl_FragColor = vec4(v, v, v, 1.0);
  }
`;

const BLUR_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uDir;
  varying vec2 vUv;

  void main() {
    vec4 sum = vec4(0.0);
    sum += texture2D(tDiffuse, vUv - 4.0 * uDir) * 0.051;
    sum += texture2D(tDiffuse, vUv - 3.0 * uDir) * 0.0918;
    sum += texture2D(tDiffuse, vUv - 2.0 * uDir) * 0.12245;
    sum += texture2D(tDiffuse, vUv - 1.0 * uDir) * 0.1531;
    sum += texture2D(tDiffuse, vUv)              * 0.1633;
    sum += texture2D(tDiffuse, vUv + 1.0 * uDir) * 0.1531;
    sum += texture2D(tDiffuse, vUv + 2.0 * uDir) * 0.12245;
    sum += texture2D(tDiffuse, vUv + 3.0 * uDir) * 0.0918;
    sum += texture2D(tDiffuse, vUv + 4.0 * uDir) * 0.051;
    gl_FragColor = sum;
  }
`;

const DISPLAY_FRAG = /* glsl */ `
  uniform sampler2D tTight;
  uniform sampler2D tWide;
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uContact;
  uniform float uHalo;
  varying vec2 vUv;

  void main() {
    float tight = texture2D(tTight, vUv).r;
    float wide = texture2D(tWide, vUv).r;
    // Soft radial vignette prevents any hard quad edge even on wide studio halos
    float edgeFade = 1.0 - smoothstep(0.36, 0.495, length(vUv - 0.5));
    // Punchy yet velvety studio AO response: rich grounding seam + clearly readable softbox halo
    float halo = clamp(pow(clamp(wide, 0.0, 1.0), 0.92) * 0.68 * uHalo, 0.0, 0.96);
    float seam = clamp(pow(clamp(tight, 0.0, 1.0), 0.95) * 0.82 * uContact, 0.0, 0.98);
    float combined = 1.0 - (1.0 - halo) * (1.0 - seam);
    float alpha = clamp(combined * uOpacity * edgeFade, 0.0, 0.96);
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const DISPLAY_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

interface DomeSample {
  sx: number;
  sz: number;
  weight: number;
}

/** Precomputed 16-direction overhead studio softbox dome (inner zenith ring + outer softbox ring) */
function buildStudioDomeSamples(): DomeSample[] {
  const out: DomeSample[] = [];
  // Inner overhead ring: 6 directions at 64° elevation (cot(64°) ≈ 0.488)
  const rInner = 1 / Math.tan(THREE.MathUtils.degToRad(64));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.25;
    out.push({ sx: Math.sin(a) * rInner, sz: Math.cos(a) * rInner, weight: 1.25 });
  }
  // Outer studio softbox ring: 10 directions at 39° elevation (cot(39°) ≈ 1.235)
  const rOuter = 1 / Math.tan(THREE.MathUtils.degToRad(39));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    out.push({ sx: Math.sin(a) * rOuter, sz: Math.cos(a) * rOuter, weight: 1.0 });
  }
  return out;
}

const STUDIO_DOME_SAMPLES = buildStudioDomeSamples();

export class ContactShadowRig {
  readonly mesh: THREE.Mesh;

  private readonly res = 512;
  private readonly rtRaw: THREE.WebGLRenderTarget;
  private readonly rtTight: THREE.WebGLRenderTarget;
  private readonly rtWide: THREE.WebGLRenderTarget;
  private readonly rtPing: THREE.WebGLRenderTarget;

  private readonly cullCam: THREE.OrthographicCamera;
  private readonly projectMat: THREE.ShaderMaterial;
  private readonly accumMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly quadScene: THREE.Scene;
  private readonly quadCam: THREE.OrthographicCamera;
  private readonly quadMesh: THREE.Mesh;
  private readonly displayMat: THREE.ShaderMaterial;

  private sunEnabled = true;
  private sunHeightDeg = 46;
  private sunRotationDeg = 38;
  private sunIntensity = 2.0;

  private softness = 0.85;
  private spread = 1.0;
  private directional = 0.45;

  private desiredVisible = true;
  private dirty = true;

  constructor() {
    const rtOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.rtRaw = new THREE.WebGLRenderTarget(this.res, this.res, rtOpts);
    this.rtTight = new THREE.WebGLRenderTarget(this.res, this.res, rtOpts);
    this.rtWide = new THREE.WebGLRenderTarget(this.res, this.res, rtOpts);
    this.rtPing = new THREE.WebGLRenderTarget(this.res, this.res, rtOpts);

    // Generous top-down orthographic camera used strictly to keep every stage mesh inside CPU frustum
    this.cullCam = new THREE.OrthographicCamera(-200, 200, 200, -200, -500, 500);
    this.cullCam.position.set(0, 100, 0);
    this.cullCam.lookAt(0, 0, 0);

    // WebGL2 MaxEquation captures the closest-to-floor occluder along each ray with zero overdraw!
    this.projectMat = new THREE.ShaderMaterial({
      vertexShader: PROJECT_VERT,
      fragmentShader: PROJECT_FRAG,
      uniforms: {
        uCenter: { value: new THREE.Vector2(0, 0) },
        uHalfSpan: { value: 36.0 },
        uShear: { value: new THREE.Vector2(0, 0) },
        uMaxHeight: { value: 24.0 },
        uPower: { value: 1.0 },
      },
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
    });

    this.accumMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: ACCUM_FRAG,
      uniforms: {
        tSrc: { value: this.rtRaw.texture },
        uWeight: { value: 1 / 16 },
      },
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.AdditiveBlending,
    });

    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: BLUR_FRAG,
      uniforms: {
        tDiffuse: { value: null },
        uDir: { value: new THREE.Vector2(1 / this.res, 0) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blurMat);
    this.quadScene.add(this.quadMesh);

    this.displayMat = new THREE.ShaderMaterial({
      vertexShader: DISPLAY_VERT,
      fragmentShader: DISPLAY_FRAG,
      uniforms: {
        tTight: { value: this.rtTight.texture },
        tWide: { value: this.rtWide.texture },
        uColor: { value: new THREE.Color(0x0a0e17) },
        uOpacity: { value: 1.0 },
        uContact: { value: 1.05 },
        uHalo: { value: 1.05 },
      },
      transparent: true,
      depthWrite: false,
    });

    const planeGeo = new THREE.PlaneGeometry(1, 1);
    this.mesh = new THREE.Mesh(planeGeo, this.displayMat);
    this.mesh.rotation.x = -Math.PI * 0.5;
    this.mesh.position.set(0, -0.003, 0);
    this.mesh.renderOrder = 2;
  }

  markDirty(): void {
    this.dirty = true;
  }

  setStyle(
    opacity: number,
    color: string | number = 0x0a0e17,
    contact = 1.05,
    halo = 1.05,
  ): void {
    this.displayMat.uniforms.uOpacity.value = Math.max(0, Math.min(2.0, opacity));
    this.displayMat.uniforms.uContact.value = Math.max(0, Math.min(2.0, contact));
    this.displayMat.uniforms.uHalo.value = Math.max(0, Math.min(2.0, halo));
    const col = this.displayMat.uniforms.uColor.value as THREE.Color;
    if (typeof color === 'number') {
      col.setHex(color);
    } else {
      col.set(color || '#0a0e17');
    }
  }

  setGeometryOptions(softness: number, spread: number, directional: number): void {
    const nextSoft = Math.max(0.2, Math.min(2.2, softness));
    const nextSpread = Math.max(0.35, Math.min(2.0, spread));
    const nextDir = Math.max(0, Math.min(2.0, directional));
    if (
      Math.abs(this.softness - nextSoft) > 0.005 ||
      Math.abs(this.spread - nextSpread) > 0.005 ||
      Math.abs(this.directional - nextDir) > 0.005
    ) {
      this.softness = nextSoft;
      this.spread = nextSpread;
      this.directional = nextDir;
      this.dirty = true;
    }
  }

  setSun(enabled: boolean, heightDeg: number, rotationDeg: number, intensity: number): void {
    if (
      this.sunEnabled !== enabled ||
      Math.abs(this.sunHeightDeg - heightDeg) > 0.25 ||
      Math.abs(this.sunRotationDeg - rotationDeg) > 0.25 ||
      Math.abs(this.sunIntensity - intensity) > 0.05
    ) {
      this.sunEnabled = enabled;
      this.sunHeightDeg = heightDeg;
      this.sunRotationDeg = rotationDeg;
      this.sunIntensity = intensity;
      this.dirty = true;
    }
  }

  setVisible(visible: boolean): void {
    this.desiredVisible = visible;
    this.mesh.visible = visible;
    if (visible) this.dirty = true;
  }

  private blurPass(
    renderer: THREE.WebGLRenderer,
    src: THREE.WebGLRenderTarget,
    dst: THREE.WebGLRenderTarget,
    radiusPx: number,
  ): void {
    const step = radiusPx / this.res;
    this.quadMesh.material = this.blurMat;

    this.blurMat.uniforms.tDiffuse.value = src.texture;
    (this.blurMat.uniforms.uDir.value as THREE.Vector2).set(step, 0);
    renderer.setRenderTarget(this.rtPing);
    renderer.render(this.quadScene, this.quadCam);

    this.blurMat.uniforms.tDiffuse.value = this.rtPing.texture;
    (this.blurMat.uniforms.uDir.value as THREE.Vector2).set(0, step);
    renderer.setRenderTarget(dst);
    renderer.render(this.quadScene, this.quadCam);
  }

  private buildDirectionalSamples(): DomeSample[] {
    const samples: DomeSample[] = STUDIO_DOME_SAMPLES.map((s) => ({
      sx: s.sx * this.spread,
      sz: s.sz * this.spread,
      weight: s.weight,
    }));
    if (this.sunEnabled && this.sunIntensity > 0.05 && this.directional > 0.01) {
      const clampedElev = Math.max(20, Math.min(82, this.sunHeightDeg));
      const elevRad = THREE.MathUtils.degToRad(clampedElev);
      const azimRad = THREE.MathUtils.degToRad(this.sunRotationDeg);
      const cotE = Math.min(2.1, (1 / Math.tan(elevRad)) * Math.max(0.65, this.spread));
      const baseSx = Math.sin(azimRad) * cotE;
      const baseSz = Math.cos(azimRad) * cotE;
      // Soft 5-sample studio key softbox cluster controlled directly by floorShadowDirectional
      const sunStrength = Math.min(1.3, this.sunIntensity / 1.8) * (this.directional / 0.45);
      const jitter = Math.max(0.08, 0.22 * this.softness);
      const clusterOffsets: [number, number, number][] = [
        [0, 0, 1.45],
        [jitter, jitter * 0.5, 0.85],
        [-jitter, -jitter * 0.5, 0.85],
        [-jitter * 0.5, jitter, 0.85],
        [jitter * 0.5, -jitter, 0.85],
      ];
      for (const [ox, oz, w] of clusterOffsets) {
        samples.push({
          sx: baseSx + ox,
          sz: baseSz + oz,
          weight: w * sunStrength,
        });
      }
    }
    return samples;
  }

  updateIfDirty(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    stageRoot: THREE.Group,
    extraHidden: THREE.Object3D[],
  ): void {
    if (!this.dirty || !this.desiredVisible) return;
    this.dirty = false;

    // Measure visible non-light geometry bounds that cast onto the studio floor
    stageRoot.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const tmpBox = new THREE.Box3();
    for (const child of stageRoot.children) {
      if (!child.visible) continue;
      if (child.userData?.castFloorShadow === false) continue;
      let isLight = false;
      child.traverse((o) => {
        if (o.userData?.isLightNode) isLight = true;
      });
      if (isLight) continue;
      tmpBox.setFromObject(child);
      if (!tmpBox.isEmpty()) box.union(tmpBox);
    }

    if (box.isEmpty()) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;

    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);

    // Generous horizontal span so standing tall objects cast a complete airy studio halo without clipping
    const footprint = Math.max(size.x, size.z, 10);
    const heightRef = Math.max(size.y, 10);
    const halfSpan = Math.max(22, (footprint * 1.45 + heightRef * 0.95) * Math.max(0.88, this.spread));
    const tightHeight = Math.max(1.8, Math.min(4.2, heightRef * 0.16));
    const wideHeight = Math.max(18, heightRef * (1.25 + 0.22 * this.spread));

    const cullHalf = Math.max(halfSpan * 2.5, 120);
    this.cullCam.left = -cullHalf;
    this.cullCam.right = cullHalf;
    this.cullCam.top = cullHalf;
    this.cullCam.bottom = -cullHalf;
    this.cullCam.near = -500;
    this.cullCam.far = 500;
    this.cullCam.position.set(center.x, 120, center.z);
    this.cullCam.lookAt(center.x, 0, center.z);
    this.cullCam.updateProjectionMatrix();
    this.cullCam.updateMatrixWorld(true);

    (this.projectMat.uniforms.uCenter.value as THREE.Vector2).set(center.x, center.z);
    this.projectMat.uniforms.uHalfSpan.value = halfSpan;

    this.mesh.position.set(center.x, -0.003, center.z);
    this.mesh.scale.set(halfSpan * 2, halfSpan * 2, 1);

    // Temporarily hide non-product scene helpers, light nodes, background, and override material
    const hiddenVis: [THREE.Object3D, boolean][] = [];
    for (const obj of extraHidden) {
      hiddenVis.push([obj, obj.visible]);
      obj.visible = false;
    }
    for (const child of stageRoot.children) {
      let isLight = false;
      child.traverse((o) => {
        if (o.userData?.isLightNode) isLight = true;
      });
      const skipFloor = child.userData?.castFloorShadow === false;
      if ((isLight || skipFloor) && child.visible) {
        hiddenVis.push([child, true]);
        child.visible = false;
      }
    }

    const prevBg = scene.background;
    const prevOverride = scene.overrideMaterial;
    const prevTarget = renderer.getRenderTarget();
    const prevClearColor = new THREE.Color();
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();
    const prevShadowEnabled = renderer.shadowMap.enabled;
    const prevToneMapping = renderer.toneMapping;
    const prevAutoClear = renderer.autoClear;

    scene.background = null;
    renderer.shadowMap.enabled = false;
    renderer.toneMapping = THREE.NoToneMapping;

    // 1. Tight Contact Crease Pass (pure vertical projection directly beneath base touching Y = 0)
    scene.overrideMaterial = this.projectMat;
    (this.projectMat.uniforms.uShear.value as THREE.Vector2).set(0, 0);
    this.projectMat.uniforms.uMaxHeight.value = tightHeight;
    this.projectMat.uniforms.uPower.value = 1.75;

    renderer.setRenderTarget(this.rtRaw);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    renderer.render(scene, this.cullCam);

    // Gently soften the tight contact seam scaled by user softness
    const soft = this.softness;
    this.blurPass(renderer, this.rtRaw, this.rtTight, Math.max(0.4, 1.15 * soft));
    this.blurPass(renderer, this.rtTight, this.rtTight, Math.max(0.6, 1.95 * soft));

    // 2. Hemisphere Softbox Halo Pass (16 dome directions + optional 5-sample Key Softbox cluster)
    const samples = this.buildDirectionalSamples();
    let weightSum = 0;
    for (const s of samples) weightSum += s.weight;

    renderer.setRenderTarget(this.rtWide);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);

    this.projectMat.uniforms.uMaxHeight.value = wideHeight;
    this.projectMat.uniforms.uPower.value = 0.72;
    this.accumMat.uniforms.tSrc.value = this.rtRaw.texture;

    for (const s of samples) {
      scene.overrideMaterial = this.projectMat;
      (this.projectMat.uniforms.uShear.value as THREE.Vector2).set(s.sx, s.sz);

      renderer.setRenderTarget(this.rtRaw);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      renderer.render(scene, this.cullCam);

      // Accumulate into rtWide with AdditiveBlending (no clear!)
      scene.overrideMaterial = null;
      this.quadMesh.material = this.accumMat;
      this.accumMat.uniforms.uWeight.value = s.weight / Math.max(0.001, weightSum);
      renderer.autoClear = false;
      renderer.setRenderTarget(this.rtWide);
      renderer.render(this.quadScene, this.quadCam);
      renderer.autoClear = true;
    }

    // 3. Multi-pass Gaussian blur melts all hemisphere angles into a silky, seamless studio cloud
    this.blurPass(renderer, this.rtWide, this.rtWide, Math.max(0.8, 2.8 * soft));
    this.blurPass(renderer, this.rtWide, this.rtWide, Math.max(1.4, 6.0 * soft));
    this.blurPass(renderer, this.rtWide, this.rtWide, Math.max(2.0, 10.5 * soft));

    // Restore full renderer & scene state
    scene.background = prevBg;
    scene.overrideMaterial = prevOverride;
    renderer.shadowMap.enabled = prevShadowEnabled;
    renderer.toneMapping = prevToneMapping;
    renderer.autoClear = prevAutoClear;
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClearColor, prevClearAlpha);
    for (const [obj, wasVis] of hiddenVis) {
      obj.visible = wasVis;
    }
  }

  dispose(): void {
    this.rtRaw.dispose();
    this.rtTight.dispose();
    this.rtWide.dispose();
    this.rtPing.dispose();
    this.projectMat.dispose();
    this.accumMat.dispose();
    this.blurMat.dispose();
    this.displayMat.dispose();
    this.quadMesh.geometry.dispose();
    this.mesh.geometry.dispose();
  }
}
