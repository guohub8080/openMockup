/**
 * Native Browser GPU BVH Monte Carlo Path Tracer (`three-gpu-pathtracer` + `three-mesh-bvh`).
 *
 * Delivers Cycles-class offline Monte Carlo path tracing directly in WebGL2:
 *  - SAH BVH ray-triangle intersection across all parametric books, packaging, glass & CAD meshes
 *  - Multi-bounce diffuse GI, glossy microfacet reflections, physical glass transmission & refraction
 *  - Float32 360° Equirectangular HDRI Multiple Importance Sampling (MIS) + physical RectAreaLight softboxes
 *  - Built-in physical Shadow Catcher (`matte: true`) for crisp Transparent Alpha PNG cutouts
 *  - PhysicalCamera optical Depth of Field (pinhole sharp when DoF is off; circular bokeh when enabled)
 *  - Dedicated offscreen WebGL2 renderer (zero state conflict with 60fps viewport; supports up to 4K PNG export)
 */
import * as THREE from 'three';
import { PhysicalCamera, WebGLPathTracer } from 'three-gpu-pathtracer';
import { StudioLightParams } from '../book/types';
import {
  getActiveEquirectEnvironment,
  getRealSceneTabletopMaterial,
  kelvinToHex,
} from '../scene/environments';
import { PhotoRenderProgress, PhotoRenderSettings } from './photoRenderer';

function createPtCycloramaGeometry(width: number, floorDepth: number, wallHeight: number, curveR: number): THREE.BufferGeometry {
  const segsProfile = 24;
  const profile: [number, number][] = [];
  const zCurveStart = -floorDepth * 0.34;
  profile.push([floorDepth, 0]);
  profile.push([zCurveStart, 0]);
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

/**
 * Clone a Float32 equirectangular HDRI texture cleanly with `flipY = true` because
 * `three-gpu-pathtracer`'s `EquirectHdrInfoUniform` mutates pixel buffers in-place
 * and flips `flipY=true` rows so zenith (+Y) aligns cleanly with world +Y.
 */
function cloneEquirectForPathTracer(src: THREE.DataTexture): THREE.DataTexture {
  const srcImg = src.image as { data: Float32Array; width: number; height: number };
  const copyData = new Float32Array(srcImg.data);
  const tex = new THREE.DataTexture(copyData, srcImg.width, srcImg.height, THREE.RGBAFormat, THREE.FloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.flipY = true;
  tex.needsUpdate = true;
  return tex;
}

/** Ensure every geometry cloned for BVH generation has clean position, normal, and uv attributes */
function prepareGeometryForBvh(srcGeo: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = srcGeo.clone();
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  if (!geo.attributes.uv) {
    const count = geo.attributes.position?.count ?? 0;
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  return geo;
}

/** Convert any Three.js material into a PathTracer-friendly Physical/Standard clone without mutating live scene */
function cloneMaterialForPathTracer(mat: THREE.Material): THREE.Material {
  if (mat instanceof THREE.MeshPhysicalMaterial || mat instanceof THREE.MeshStandardMaterial) {
    return mat.clone();
  }
  const anyMat = mat as unknown as {
    color?: THREE.Color;
    map?: THREE.Texture | null;
    opacity?: number;
    transparent?: boolean;
    side?: THREE.Side;
  };
  return new THREE.MeshStandardMaterial({
    color: anyMat.color ? anyMat.color.clone() : new THREE.Color(0xffffff),
    map: anyMat.map ?? null,
    roughness: 0.65,
    metalness: 0.0,
    opacity: anyMat.opacity ?? 1,
    transparent: Boolean(anyMat.transparent),
    side: anyMat.side ?? THREE.FrontSide,
  });
}

export class StudioGpuPathTracer {
  private ptRenderer: THREE.WebGLRenderer | null = null;
  private pathTracer: WebGLPathTracer | null = null;
  private displayCtx: CanvasRenderingContext2D;

  private rafId = 0;
  private activeToken = 0;
  private ownedDisposables: { dispose(): void }[] = [];

  constructor(private displayCanvas: HTMLCanvasElement) {
    this.displayCtx = displayCanvas.getContext('2d')!;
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

  private ensureEngine(): { renderer: THREE.WebGLRenderer; tracer: WebGLPathTracer } {
    if (this.ptRenderer && this.pathTracer) {
      return { renderer: this.ptRenderer, tracer: this.pathTracer };
    }
    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = 1.0;

    const tracer = new WebGLPathTracer(renderer);
    tracer.multipleImportanceSampling = true;
    tracer.filterGlossyFactor = 0.35;
    tracer.renderDelay = 0;
    tracer.minSamples = 1;
    tracer.fadeDuration = 0;
    tracer.dynamicLowRes = false;
    tracer.rasterizeScene = false;
    tracer.renderToCanvas = true;
    tracer.synchronizeRenderSize = true;
    tracer.textureSize.set(2048, 2048);

    this.ptRenderer = renderer;
    this.pathTracer = tracer;
    return { renderer, tracer };
  }

  private clearOwned(): void {
    for (const d of this.ownedDisposables) {
      try {
        d.dispose();
      } catch {
        /* ignore */
      }
    }
    this.ownedDisposables = [];
  }

  cancel(): void {
    this.activeToken++;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  renderProgressive(
    modelGroup: THREE.Group,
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

    const { renderer, tracer } = this.ensureEngine();
    const maxTex = Math.min(4096, renderer.capabilities.maxTextureSize || 4096);

    // Output resolution (crisp native/2x/HD/2K/4K, cleanly clamped to GPU limits)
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
      const effScale = Math.min(2, Math.max(window.devicePixelRatio || 1, settings.supersample === 2 ? 1.5 : 1));
      outW = Math.max(640, Math.round(viewportWidth * effScale));
      outH = Math.max(480, Math.round(viewportHeight * effScale));
      const scaleDown = Math.min(1, 2560 / Math.max(outW, outH));
      outW = Math.round(outW * scaleDown);
      outH = Math.round(outH * scaleDown);
    }

    renderer.setSize(outW, outH, false);
    renderer.toneMapping = settings.toneMapping === 'agx' ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = settings.exposure;
    if (this.displayCanvas.width !== outW || this.displayCanvas.height !== outH) {
      this.displayCanvas.width = outW;
      this.displayCanvas.height = outH;
    }

    const totalSamples = Math.max(8, Math.round(settings.samples));
    onProgress({
      sample: 0,
      totalSamples,
      width: outW,
      height: outH,
      elapsedMs: 0,
      done: false,
      engine: 'pathtracer',
      phaseLabel: 'Building SAH BVH & packing 2K PBR textures...',
    });

    // Defer heavy BVH build by 1 animation frame so UI status bar renders immediately!
    this.rafId = requestAnimationFrame(() => {
      if (token !== this.activeToken) return;
      this.clearOwned();

      const ptScene = new THREE.Scene();
      modelGroup.updateMatrixWorld(true);

      // Compute visible stage bounds & clone all visible non-helper meshes + scene lights into ptScene
      const box = new THREE.Box3();
      const meshGroup = new THREE.Group();

      modelGroup.traverse((obj) => {
        if (!obj.visible) return;
        // Skip hidden ancestor subtrees
        let cur: THREE.Object3D | null = obj;
        while (cur && cur !== modelGroup) {
          if (!cur.visible) return;
          cur = cur.parent;
        }
        if (obj.userData.isLightHelper || obj.userData.isLightBulb) return;

        if (obj instanceof THREE.Mesh && obj.geometry && obj.geometry.attributes.position) {
          const clonedGeo = prepareGeometryForBvh(obj.geometry);
          this.ownedDisposables.push(clonedGeo);

          let clonedMat: THREE.Material | THREE.Material[];
          if (Array.isArray(obj.material)) {
            clonedMat = obj.material.map((m) => {
              const cm = cloneMaterialForPathTracer(m);
              this.ownedDisposables.push(cm);
              return cm;
            });
          } else {
            const cm = cloneMaterialForPathTracer(obj.material);
            this.ownedDisposables.push(cm);
            clonedMat = cm;
          }

          const m = new THREE.Mesh(clonedGeo, clonedMat);
          m.matrixAutoUpdate = false;
          m.matrix.copy(obj.matrixWorld);
          m.matrixWorld.copy(obj.matrixWorld);
          meshGroup.add(m);

          clonedGeo.computeBoundingBox();
          if (clonedGeo.boundingBox) {
            box.union(clonedGeo.boundingBox.clone().applyMatrix4(obj.matrixWorld));
          }
        } else if (
          obj instanceof THREE.RectAreaLight ||
          obj instanceof THREE.PointLight ||
          obj instanceof THREE.SpotLight
        ) {
          const lightClone = obj.clone();
          lightClone.matrixAutoUpdate = false;
          lightClone.matrix.copy(obj.matrixWorld);
          lightClone.matrixWorld.copy(obj.matrixWorld);
          ptScene.add(lightClone);
        }
      });

      ptScene.add(meshGroup);

      if (box.isEmpty()) {
        box.set(new THREE.Vector3(-10, 0, -10), new THREE.Vector3(10, 10, 10));
      }
      const center = new THREE.Vector3();
      const sphere = new THREE.Sphere();
      box.getCenter(center);
      box.getBoundingSphere(sphere);
      const boundR = Math.max(10, sphere.radius);

      // 1. Float32 Equirectangular HDRI Environment (supports custom uploaded CC0 .hdr/.exr + built-in presets!)
      const rawEq = getActiveEquirectEnvironment(lightParams.envPreset);
      const eqTex = cloneEquirectForPathTracer(rawEq);
      this.ownedDisposables.push(eqTex);
      ptScene.environment = eqTex;

      const isTransparent = settings.backdrop === 'transparent';
      const isRealScene = settings.backdrop === 'real-scene';
      const envMult =
        settings.backdrop === 'white'
          ? 0.92
          : isTransparent
            ? 0.90
            : settings.backdrop === 'cream'
              ? 0.85
              : isRealScene
                ? 0.95
                : 0.72;
      ptScene.environmentIntensity = Math.max(0.25, lightParams.environmentIntensity * envMult);
      if ('environmentRotation' in ptScene) {
        ptScene.environmentRotation.y = THREE.MathUtils.degToRad(lightParams.environmentOffsetH);
      }

      // 2. Backdrop & Physical Floor / Cyclorama / Shadow Catcher
      const camYaw = Math.atan2(sourceCam.position.x - targetPos.x, sourceCam.position.z - targetPos.z);
      const cycScale = Math.max(1.0, boundR / 18);

      if (isTransparent) {
        ptScene.background = null;
        if (lightParams.showFloor) {
          const scGeo = new THREE.PlaneGeometry(240 * cycScale, 240 * cycScale);
          const scMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 1.0,
            metalness: 0.0,
          });
          // Built-in three-gpu-pathtracer physical shadow catcher flag!
          (scMat as unknown as { matte: boolean }).matte = true;
          this.ownedDisposables.push(scGeo, scMat);
          const scMesh = new THREE.Mesh(scGeo, scMat);
          scMesh.rotation.x = -Math.PI * 0.5;
          scMesh.position.set(center.x, -0.015, center.z);
          ptScene.add(scMesh);
        }
      } else if (isRealScene) {
        ptScene.background = eqTex;
        ptScene.backgroundBlurriness = lightParams.envBgBlur;
        ptScene.backgroundIntensity = Math.max(0.45, lightParams.environmentIntensity * 0.88);
        if ('backgroundRotation' in ptScene) {
          ptScene.backgroundRotation.y = THREE.MathUtils.degToRad(lightParams.environmentOffsetH);
        }
        if (lightParams.showFloor) {
          const tGeo = new THREE.PlaneGeometry(150 * cycScale, 150 * cycScale);
          const tMat = getRealSceneTabletopMaterial(lightParams.envPreset).clone();
          this.ownedDisposables.push(tGeo, tMat);
          const tMesh = new THREE.Mesh(tGeo, tMat);
          tMesh.rotation.x = -Math.PI * 0.5;
          tMesh.position.set(center.x, -0.018, center.z);
          ptScene.add(tMesh);
        }
      } else {
        const cycGeo = createPtCycloramaGeometry(280, 120, 140, 38);
        let bgHex = 0x090c12;
        let cycHex = 0x101520;
        let cycRough = Math.max(0.16, 0.52 - settings.floorReflection * 0.65);
        if (settings.backdrop === 'white') {
          bgHex = 0xf4f6f9;
          cycHex = 0xeff2f6;
          cycRough = Math.max(0.28, 0.78 - settings.floorReflection * 0.55);
        } else if (settings.backdrop === 'cream') {
          bgHex = 0xd2c4ae;
          cycHex = 0xcbbba4;
          cycRough = Math.max(0.32, 0.82 - settings.floorReflection * 0.5);
        }
        ptScene.background = new THREE.Color(bgHex);
        const cycMat = new THREE.MeshStandardMaterial({
          color: cycHex,
          roughness: cycRough,
          metalness: settings.backdrop === 'obsidian' ? 0.04 : 0.0,
        });
        this.ownedDisposables.push(cycGeo, cycMat);
        const cycMesh = new THREE.Mesh(cycGeo, cycMat);
        cycMesh.position.set(center.x, -0.025, center.z);
        cycMesh.rotation.y = camYaw;
        cycMesh.scale.setScalar(cycScale);
        ptScene.add(cycMesh);
      }

      // 3. Physical Studio Key & Fill Area Softboxes (true ray-traced area lights!)
      const elev = THREE.MathUtils.degToRad(lightParams.sunHeight);
      const azim = THREE.MathUtils.degToRad(lightParams.sunRotation);
      const keyDist = Math.max(42, boundR * 3.4);
      const keyDir = new THREE.Vector3(
        Math.cos(elev) * Math.sin(azim),
        Math.sin(elev),
        Math.cos(elev) * Math.cos(azim),
      ).normalize();

      if (lightParams.sunEnabled && lightParams.sunIntensity > 0.02) {
        const sbSize = Math.max(6, settings.softboxRadius * 2.6 + 8);
        // Scale physical area-light radiance so inverse-square falloff matches studio distance cleanly
        const keyRadiance = lightParams.sunIntensity * (keyDist * keyDist) / (sbSize * sbSize * 0.95);
        const keyRect = new THREE.RectAreaLight(
          kelvinToHex(lightParams.sunColorTemp),
          keyRadiance,
          sbSize,
          sbSize * 0.82,
        );
        keyRect.position.copy(center).addScaledVector(keyDir, keyDist);
        keyRect.lookAt(center);
        ptScene.add(keyRect);
      }

      // Gentle opposing studio bounce card (soft fill)
      const fillDir = new THREE.Vector3(-keyDir.x * 0.85, Math.max(0.45, keyDir.y * 0.72), keyDir.z * 0.45 + 0.5).normalize();
      const fillSize = Math.max(14, boundR * 1.4);
      const fillDist = keyDist * 1.1;
      const fillRect = new THREE.RectAreaLight(
        0xdce8ff,
        0.42 * (fillDist * fillDist) / (fillSize * fillSize),
        fillSize,
        fillSize * 0.85,
      );
      fillRect.position.copy(center).addScaledVector(fillDir, fillDist);
      fillRect.lookAt(center);
      ptScene.add(fillRect);

      if (lightParams.omniEnabled && lightParams.omniIntensity > 0.02) {
        const omni = new THREE.PointLight(0xffe1bc, lightParams.omniIntensity * 120, 0, 2);
        omni.position.set(center.x + boundR * 1.4, center.y + boundR * 1.1, center.z + boundR * 1.2);
        ptScene.add(omni);
      }

      // 4. PhysicalCamera (exact FOV + pinhole sharp unless DoF is explicitly turned ON!)
      const ptCam = new PhysicalCamera(sourceCam.fov, outW / outH, sourceCam.near, sourceCam.far);
      ptCam.position.copy(sourceCam.position);
      ptCam.up.copy(sourceCam.up);
      ptCam.lookAt(targetPos);
      ptCam.updateProjectionMatrix();
      ptCam.updateMatrixWorld(true);

      const baseDist = Math.max(3, sourceCam.position.distanceTo(center) + settings.focusOffset);
      ptCam.focusDistance = baseDist;
      if (settings.dofEnabled && settings.aperture > 0.01) {
        ptCam.fStop = Math.max(1.2, Math.min(22, 2.2 / settings.aperture));
      } else {
        ptCam.fStop = 10000; // Pinhole razor sharp across entire scene!
      }

      // 5. Configure WebGLPathTracer BVH & tiles
      tracer.bounces = Math.max(2, Math.min(10, Math.round(settings.ptBounces || 5)));
      tracer.transmissiveBounces = Math.max(2, Math.min(10, Math.round(settings.ptTransmissiveBounces || 6)));
      const tileGrid = outW * outH > 2_600_000 ? 3 : outW * outH > 1_100_000 ? 2 : 1;
      tracer.tiles.set(tileGrid, tileGrid);

      try {
        tracer.setScene(ptScene, ptCam);
      } catch (err) {
        onProgress({
          sample: 0,
          totalSamples,
          width: outW,
          height: outH,
          elapsedMs: performance.now() - tStart,
          done: true,
          engine: 'pathtracer',
          phaseLabel: `Path Tracer init failed: ${err instanceof Error ? err.message : String(err)}`,
        });
        return;
      }

      let lastDisplayedSample = -1;
      const tilesPerSample = tileGrid * tileGrid;

      const stepFrame = () => {
        if (token !== this.activeToken) return;

        // Render 1–2 tile passes per frame to keep UI smooth and never trip WebGL watchdog!
        const tileBudget = tilesPerSample === 1 ? 1 : 2;
        for (let k = 0; k < tileBudget; k++) {
          if (tracer.samples >= totalSamples) break;
          tracer.renderSample();
        }

        const curSample = Math.min(totalSamples, Math.floor(tracer.samples));
        const done = tracer.samples >= totalSamples;

        if (tracer.samples >= 1 && (curSample > lastDisplayedSample || done)) {
          lastDisplayedSample = curSample;
          this.displayCtx.clearRect(0, 0, outW, outH);
          this.displayCtx.drawImage(renderer.domElement, 0, 0, outW, outH);
        }

        onProgress({
          sample: Math.max(curSample, done ? totalSamples : 0),
          totalSamples,
          width: outW,
          height: outH,
          elapsedMs: performance.now() - tStart,
          done,
          engine: 'pathtracer',
        });

        if (!done) {
          this.rafId = requestAnimationFrame(stepFrame);
        } else {
          this.rafId = 0;
        }
      };

      this.rafId = requestAnimationFrame(stepFrame);
    });
  }

  dispose(): void {
    this.cancel();
    this.clearOwned();
    try {
      this.pathTracer?.dispose();
    } catch {
      /* ignore */
    }
    this.ptRenderer?.dispose();
    this.pathTracer = null;
    this.ptRenderer = null;
  }
}
