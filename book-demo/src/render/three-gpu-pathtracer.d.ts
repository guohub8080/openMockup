declare module 'three-gpu-pathtracer' {
  import * as THREE from 'three';

  export class PhysicalCamera extends THREE.PerspectiveCamera {
    fStop: number;
    apertureBlades: number;
    apertureRotation: number;
    focusDistance: number;
    anamorphicRatio: number;
    bokehSize: number;
    constructor(fov?: number, aspect?: number, near?: number, far?: number);
  }

  export class WebGLPathTracer {
    multipleImportanceSampling: boolean;
    transmissiveBounces: number;
    bounces: number;
    filterGlossyFactor: number;
    readonly samples: number;
    readonly target: THREE.WebGLRenderTarget;
    readonly tiles: THREE.Vector2;
    stableNoise: boolean;
    readonly isCompiling: boolean;
    renderDelay: number;
    minSamples: number;
    fadeDuration: number;
    enablePathTracing: boolean;
    pausePathTracing: boolean;
    dynamicLowRes: boolean;
    lowResScale: number;
    renderScale: number;
    synchronizeRenderSize: boolean;
    rasterizeScene: boolean;
    renderToCanvas: boolean;
    textureSize: THREE.Vector2;

    constructor(renderer: THREE.WebGLRenderer);
    setScene(scene: THREE.Scene, camera: THREE.Camera, options?: { onProgress?: (p: number) => void }): unknown;
    setCamera(camera: THREE.Camera): void;
    updateCamera(): void;
    updateMaterials(): void;
    updateLights(): void;
    updateEnvironment(): void;
    renderSample(): void;
    reset(): void;
    dispose(): void;
  }
}
