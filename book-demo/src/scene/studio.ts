/**
 * Three.js Multi-Object Studio Lighting, Scene Graph & 3D TransformControls Controller:
 * - Multi-object stageRoot supporting Empty Scene, arbitrary items, click-to-select Raycaster,
 *   and consistent local TRS transforms (M = T * Rz(+rz) * Ry(-ry) * Rx(-rx) * S)
 * - Interactive 3D TransformControls Gizmo (Translate / Rotate / Scale) synced with OrbitControls
 * - 5 Procedural Float32 HDRI Studio & Real-Scene 360° Environments + 1024px Real-Scene Tabletops
 * - Directional Sun Light (Elevation, Azimuth, Intensity, Kelvin Color Temp, 2048px PCFSoftShadowMap)
 * - Ground Floor + Soft Shadow Catcher + Optional Engineering Grid + Omni Fill Bulb
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { EnvPresetId, StudioLightParams } from '../book/types';
import { StudioMaterialLibrary, createStudioMaterials, setLibraryWireframe } from '../models/materials';
import { ContactShadowRig } from './contactShadow';
import {
  disposeRendererEnvironments,
  getRealSceneTabletopMaterial,
  getStudioEnvironment,
  kelvinToHex,
} from './environments';
import { CameraState, GizmoMode, NodeTransform, applyNodeTransform, readNodeTransform } from './sceneTypes';

export type CameraAxisView = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';

function createFloorFadeAlphaMap(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.14, S * 0.5, S * 0.5, S * 0.5);
    g.addColorStop(0.0, '#ffffff');
    g.addColorStop(0.55, '#c8c8c8');
    g.addColorStop(0.84, '#262626');
    g.addColorStop(1.0, '#000000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createFadingStudioGrid(halfExtent = 140, step = 2): THREE.LineSegments {
  const positions: number[] = [];
  const colors: number[] = [];
  const cMinor = new THREE.Color(0x283244);
  const cMajor = new THREE.Color(0x3a475f);
  const cAxisX = new THREE.Color(0x8e3a42);
  const cAxisZ = new THREE.Color(0x37669c);

  const n = Math.floor(halfExtent / step);
  for (let i = -n; i <= n; i++) {
    const coord = i * step;
    const isMajor = i % 5 === 0;
    const colX = i === 0 ? cAxisX : isMajor ? cMajor : cMinor;
    positions.push(-halfExtent, 0, coord, halfExtent, 0, coord);
    colors.push(colX.r, colX.g, colX.b, colX.r, colX.g, colX.b);
    const colZ = i === 0 ? cAxisZ : isMajor ? cMajor : cMinor;
    positions.push(coord, 0, -halfExtent, coord, 0, halfExtent);
    colors.push(colZ.r, colZ.g, colZ.b, colZ.r, colZ.g, colZ.b);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uFadeStart: { value: halfExtent * 0.22 },
      uFadeEnd: { value: halfExtent * 0.9 },
      uBaseAlpha: { value: 0.48 },
    },
    vertexShader: `
      attribute vec3 color;
      varying vec3 vColor;
      varying vec2 vXZ;
      void main() {
        vColor = color;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vXZ = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uFadeStart;
      uniform float uFadeEnd;
      uniform float uBaseAlpha;
      varying vec3 vColor;
      varying vec2 vXZ;
      void main() {
        float r = length(vXZ);
        float fade = 1.0 - smoothstep(uFadeStart, uFadeEnd, r);
        if (fade < 0.004) discard;
        gl_FragColor = vec4(vColor, uBaseAlpha * fade * fade);
      }
    `,
  });

  return new THREE.LineSegments(geo, mat);
}

export interface StudioSelectionCallbacks {
  onSelectUid?(uid: string | null): void;
  onGizmoTransform?(uid: string, next: NodeTransform): void;
  onGizmoTransformCommit?(uid: string, finalTransform: NodeTransform): void;
  onDecalSurfacePick?(uid: string, localPoint: THREE.Vector3, localNormal: THREE.Vector3): void;
  onCameraChanged?(state: CameraState): void;
}

export class BookStudio {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly orthoCamera: THREE.OrthographicCamera;
  readonly controls: OrbitControls;
  readonly materials: StudioMaterialLibrary;
  readonly stageRoot: THREE.Group;

  private projection: 'perspective' | 'orthographic' = 'perspective';
  private dofEnabled = false;
  private focusDistance = 35;
  private fStop = 4.0;
  private customEnvTex: THREE.Texture | null = null;
  private customEnvLabel = '';
  private decalPickMode = false;
  private lastCamNotify = 0;

  private readonly sunLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.HemisphereLight;
  private readonly omniLight: THREE.PointLight;
  private readonly omniBulb: THREE.Mesh;
  private readonly floorGroup: THREE.Group;
  private readonly floorBase: THREE.Mesh;
  private readonly floorBaseMat: THREE.MeshStandardMaterial;
  private readonly realSceneTable: THREE.Mesh;
  private readonly shadowCatcher: THREE.Mesh;
  private readonly shadowMat: THREE.ShadowMaterial;
  private readonly contactShadow: ContactShadowRig;
  private readonly gridHelper: THREE.LineSegments;

  private readonly transformControls: TransformControls;
  private readonly transformHelper: THREE.Object3D;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerDownPos = new THREE.Vector2();

  private readonly itemNodes = new Map<string, THREE.Group>();
  private readonly itemTransforms = new Map<string, NodeTransform>();
  private readonly itemDisposables = new Map<string, THREE.Material[]>();
  private lastWireframe = false;
  private selectedUid: string | null = null;
  private gizmoMode: GizmoMode = 'off';
  private gizmoWasDragging = false;
  private gizmoStartScale = new THREE.Vector3(1, 1, 1);
  private currentShadowRadius = 48;
  private lastSunHeight = 46;
  private lastSunRotation = 38;
  private callbacks: StudioSelectionCallbacks = {};

  private currentEnvPreset: EnvPresetId | null = null;
  private animId = 0;
  private previewPaused = false;
  private resizeObserver: ResizeObserver;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || 1000, container.clientHeight || 700);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x131720);
    this.scene.fog = null;

    // Multi-object stage root (rendered in Preview, Photo Render, and exported as one multi-object GLB to Blender!)
    this.stageRoot = new THREE.Group();
    this.stageRoot.name = 'StudioStageRoot';
    this.scene.add(this.stageRoot);

    // PMREM Studio IBL Environment
    this.scene.environment = getStudioEnvironment(this.renderer, 'studio-softbox');
    this.currentEnvPreset = 'studio-softbox';

    // Enable physical RectAreaLight softbox shaders in WebGL
    RectAreaLightUniformsLib.init();

    // Camera (Perspective + synchronized Orthographic projection)
    const aspect = (container.clientWidth || 1000) / Math.max(1, container.clientHeight || 700);
    this.camera = new THREE.PerspectiveCamera(34, aspect, 0.8, 1800);
    this.camera.position.set(16, 26, 36);
    const orthoHalfH = 22;
    this.orthoCamera = new THREE.OrthographicCamera(
      -orthoHalfH * aspect,
      orthoHalfH * aspect,
      orthoHalfH,
      -orthoHalfH,
      -1000,
      2500,
    );
    this.orthoCamera.position.copy(this.camera.position);

    // IMPORTANT: Construct TransformControls BEFORE OrbitControls so Gizmo pointerdown runs FIRST
    // and disables OrbitControls before OrbitControls ever captures the pointer or starts orbiting!
    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.setSize(0.75);
    this.transformControls.setMode('translate');
    this.transformControls.enabled = false;
    this.transformHelper = this.transformControls.getHelper();
    this.transformHelper.visible = false;
    this.scene.add(this.transformHelper);

    // OrbitControls registered AFTER TransformControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.screenSpacePanning = true;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    this.controls.minPolarAngle = 0.02;
    this.controls.maxPolarAngle = Math.PI - 0.02;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 900;
    this.controls.target.set(0, 1.5, 0);
    this.controls.update();
    this.controls.addEventListener('change', () => {
      if (this.projection === 'orthographic') {
        this.camera.position.copy(this.orthoCamera.position);
        this.camera.quaternion.copy(this.orthoCamera.quaternion);
      } else {
        this.syncOrthoFromPerspective();
      }
      const now = performance.now();
      if (now - this.lastCamNotify > 120) {
        this.lastCamNotify = now;
        this.callbacks.onCameraChanged?.(this.getCameraState());
      }
    });

    this.transformControls.addEventListener('dragging-changed', (ev) => {
      const dragging = Boolean(ev.value);
      this.controls.enabled = !dragging && !this.previewPaused;
      if (dragging) {
        this.gizmoWasDragging = true;
        const node = this.selectedUid ? this.itemNodes.get(this.selectedUid) : undefined;
        if (node) this.gizmoStartScale.copy(node.scale);
      } else {
        // Recompute shadow frustum cleanly once after drag ends (zero mid-drag pulsing!)
        this.updateStageBounds();
        if (this.selectedUid) {
          const finalTr = this.itemTransforms.get(this.selectedUid);
          if (finalTr) {
            this.callbacks.onGizmoTransformCommit?.(this.selectedUid, { ...finalTr });
          }
        }
      }
    });
    this.transformControls.addEventListener('objectChange', () => {
      if (!this.selectedUid) return;
      const node = this.itemNodes.get(this.selectedUid);
      if (!node) return;
      const prev = this.itemTransforms.get(this.selectedUid);
      const uni = prev?.uniformScale ?? true;

      // Clean uniform scale: track whichever axis changed most relative to drag start (zero feedback oscillation!)
      if (uni && this.gizmoMode === 'scale') {
        const s0 = this.gizmoStartScale;
        const rx = s0.x > 1e-4 ? node.scale.x / s0.x : 1;
        const ry = s0.y > 1e-4 ? node.scale.y / s0.y : 1;
        const rz = s0.z > 1e-4 ? node.scale.z / s0.z : 1;
        const dx = Math.abs(rx - 1);
        const dy = Math.abs(ry - 1);
        const dz = Math.abs(rz - 1);
        const rawFactor = dx >= dy && dx >= dz ? rx : dy >= dz ? ry : rz;
        const factor = Math.max(0.05, Math.min(8.0, rawFactor));
        const uniVal = Math.max(0.05, Math.min(5.0, s0.x * factor));
        node.scale.set(uniVal, uniVal, uniVal);
      }

      const next = readNodeTransform(node, uni, prev);
      this.itemTransforms.set(this.selectedUid, next);
      this.contactShadow.markDirty();
      this.callbacks.onGizmoTransform?.(this.selectedUid, next);
    });

    // Prevent browser native text-selection / HTML5 drag hijacking during 3D Gizmo & Orbit drags!
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', (e) => {
      if (e.button === 0 || e.button === 1) e.preventDefault();
      this.pointerDownPos.set(e.clientX, e.clientY);
      if (this.gizmoMode === 'pan' && e.button === 0) {
        dom.style.cursor = 'grabbing';
      } else if (e.button === 1) {
        dom.style.cursor = 'grabbing';
      }
      if (!this.transformControls.dragging) {
        this.gizmoWasDragging = false;
      }
    });
    const restoreCursor = (): void => {
      dom.style.cursor = this.gizmoMode === 'pan' ? 'grab' : '';
    };
    dom.addEventListener('pointercancel', restoreCursor);
    dom.addEventListener('pointerup', (e) => {
      restoreCursor();
      if (this.gizmoWasDragging) {
        this.gizmoWasDragging = false;
        return;
      }
      if (this.previewPaused || this.transformControls.dragging || this.gizmoMode === 'pan') return;
      if (e.button !== 0) return;
      if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 4) return;
      if (this.decalPickMode) {
        this.pickDecalSurfaceAtClient(e.clientX, e.clientY);
        return;
      }
      this.pickItemAtClient(e.clientX, e.clientY);
    });

    // Subtle hemisphere bounce
    this.fillLight = new THREE.HemisphereLight(0xeef4ff, 0x20242c, 0.32);
    this.scene.add(this.fillLight);

    // Primary Directional Sun Light
    this.sunLight = new THREE.DirectionalLight(0xfff7ec, 2.0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 180;
    const d = this.currentShadowRadius;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.shadow.radius = 4.5;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Optional Studio OmniLight
    this.omniLight = new THREE.PointLight(0xffdfb8, 180, 120, 1.8);
    this.omniLight.position.set(18, 14, 15);
    this.omniLight.castShadow = false;
    this.omniLight.visible = false;
    this.scene.add(this.omniLight);

    this.omniBulb = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0xffe8c7 }),
    );
    this.omniBulb.position.copy(this.omniLight.position);
    this.omniBulb.visible = false;
    this.scene.add(this.omniBulb);

    // Studio Floor + Real-Scene Tabletop + Shadow Catcher + Engineering Grid
    this.floorGroup = new THREE.Group();
    this.floorBaseMat = new THREE.MeshStandardMaterial({
      color: 0x1b202b,
      roughness: 0.86,
      metalness: 0.04,
      alphaMap: createFloorFadeAlphaMap(),
      transparent: true,
      depthWrite: false,
    });
    this.floorBase = new THREE.Mesh(new THREE.CircleGeometry(360, 72), this.floorBaseMat);
    this.floorBase.rotation.x = -Math.PI * 0.5;
    this.floorBase.position.y = -0.02;
    this.floorBase.receiveShadow = false;
    this.floorGroup.add(this.floorBase);

    this.realSceneTable = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420),
      getRealSceneTabletopMaterial('daylight-loft'),
    );
    this.realSceneTable.rotation.x = -Math.PI * 0.5;
    this.realSceneTable.position.y = -0.018;
    this.realSceneTable.receiveShadow = false;
    this.realSceneTable.visible = false;
    this.floorGroup.add(this.realSceneTable);

    this.shadowMat = new THREE.ShadowMaterial({ opacity: 0.24, transparent: true });
    this.shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), this.shadowMat);
    this.shadowCatcher.rotation.x = -Math.PI * 0.5;
    this.shadowCatcher.position.y = -0.005;
    this.shadowCatcher.receiveShadow = true;
    this.floorGroup.add(this.shadowCatcher);

    this.contactShadow = new ContactShadowRig();
    this.floorGroup.add(this.contactShadow.mesh);

    this.gridHelper = createFadingStudioGrid(140, 2);
    this.gridHelper.position.y = -0.012;
    this.floorGroup.add(this.gridHelper);

    this.scene.add(this.floorGroup);

    this.materials = createStudioMaterials();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.startLoop();
  }

  setSelectionCallbacks(cb: StudioSelectionCallbacks): void {
    this.callbacks = cb;
  }

  getActiveCamera(): THREE.PerspectiveCamera | THREE.OrthographicCamera {
    return this.projection === 'orthographic' ? this.orthoCamera : this.camera;
  }

  private syncOrthoFromPerspective(): void {
    const aspect = Math.max(0.2, this.camera.aspect);
    const dist = Math.max(4, this.camera.position.distanceTo(this.controls.target));
    // Dynamically adapt perspective near/far clip planes to camera distance so thin 0.02 cm covers
    // keep high 24-bit depth precision (zero Z-fighting!) from macro close-up to 900 cm wide shots.
    const nextNear = Math.max(0.5, Math.min(24, dist * 0.02));
    const nextFar = Math.max(1400, dist * 12);
    if (Math.abs(nextNear - this.camera.near) > 0.04 || Math.abs(nextFar - this.camera.far) > 20) {
      this.camera.near = nextNear;
      this.camera.far = nextFar;
      this.camera.updateProjectionMatrix();
    }
    const halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * dist;
    this.orthoCamera.left = -halfH * aspect;
    this.orthoCamera.right = halfH * aspect;
    this.orthoCamera.top = halfH;
    this.orthoCamera.bottom = -halfH;
    this.orthoCamera.position.copy(this.camera.position);
    this.orthoCamera.quaternion.copy(this.camera.quaternion);
    this.orthoCamera.updateProjectionMatrix();
  }

  setDecalPickMode(enabled: boolean): void {
    this.decalPickMode = enabled;
    this.renderer.domElement.style.cursor = enabled ? 'crosshair' : '';
  }

  private pickDecalSurfaceAtClient(clientX: number, clientY: number): void {
    if (this.itemNodes.size === 0) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.getActiveCamera());
    const targetList =
      this.selectedUid && this.itemNodes.has(this.selectedUid)
        ? [this.itemNodes.get(this.selectedUid)!]
        : this.stageRoot.children;
    const hits = this.raycaster
      .intersectObjects(targetList, true)
      .filter((h) => !h.object.userData.isLightHelper && !h.object.userData.isLightBulb && !h.object.userData.isSurfaceDecal);
    if (hits.length === 0) return;
    const hit = hits[0];
    let cur: THREE.Object3D | null = hit.object;
    while (cur && cur.parent !== this.stageRoot) {
      cur = cur.parent;
    }
    const uid = cur?.userData?.sceneUid as string | undefined;
    if (!uid || !cur) return;

    cur.updateMatrixWorld(true);
    const invWorld = cur.matrixWorld.clone().invert();
    const localPoint = hit.point.clone().applyMatrix4(invWorld);

    const worldNormal = hit.face
      ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
      : new THREE.Vector3(0, 0, 1);
    const localNormal = worldNormal.clone().transformDirection(invWorld).normalize();
    this.callbacks.onDecalSurfacePick?.(uid, localPoint, localNormal);
  }

  private pickItemAtClient(clientX: number, clientY: number): void {
    if (this.itemNodes.size === 0) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.getActiveCamera());
    const hits = this.raycaster.intersectObjects(this.stageRoot.children, true);
    if (hits.length === 0) return;
    let cur: THREE.Object3D | null = hits[0].object;
    while (cur && cur.parent !== this.stageRoot) {
      cur = cur.parent;
    }
    const uid = cur?.userData?.sceneUid as string | undefined;
    if (uid && uid !== this.selectedUid) {
      this.setSelectedItem(uid);
      this.callbacks.onSelectUid?.(uid);
    }
  }

  /** Raycast screen client coordinates onto the Y = 0 studio floor plane for drag-and-drop shape placement */
  raycastFloorPosition(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.getActiveCamera());
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(floorPlane, hit)) return null;
    const clampedX = Math.max(-45, Math.min(45, hit.x));
    const clampedZ = Math.max(-45, Math.min(45, hit.z));
    return {
      x: Math.round(clampedX * 2) / 2,
      z: Math.round(clampedZ * 2) / 2,
    };
  }

  /** Move the persistent WebGL canvas cleanly into a new host container (e.g. desktop <-> mobile shell switch) */
  reattachContainer(nextContainer: HTMLElement): void {
    const isChecker = this.container.classList.contains('checkerboard');
    if (this.container !== nextContainer) {
      this.resizeObserver.unobserve(this.container);
      this.container = nextContainer;
      this.resizeObserver.observe(nextContainer);
    }
    nextContainer.classList.toggle('checkerboard', isChecker);
    if (this.renderer.domElement.parentElement !== nextContainer) {
      nextContainer.appendChild(this.renderer.domElement);
    }
    this.handleResize();
  }

  private handleResize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.syncOrthoFromPerspective();
    this.renderer.setSize(w, h);
    if (!this.previewPaused) {
      this.renderer.render(this.scene, this.getActiveCamera());
    }
  }

  private startLoop(): void {
    const tick = (): void => {
      this.animId = requestAnimationFrame(tick);
      if (this.previewPaused) return;
      if (this.controls.enabled && !this.transformControls.dragging) {
        this.controls.update();
      }
      this.contactShadow.updateIfDirty(this.renderer, this.scene, this.stageRoot, [
        this.floorGroup,
        this.transformHelper,
        this.omniBulb,
      ]);
      this.renderer.render(this.scene, this.getActiveCamera());
    };
    tick();
  }

  setPreviewPaused(paused: boolean): void {
    this.previewPaused = paused;
    this.controls.enabled = !paused;
    this.refreshGizmoAttachment();
  }

  /** Returns the entire multi-object stageRoot for Photo Render & Blender GLB export */
  getActiveModelGroup(): THREE.Group | null {
    return this.stageRoot.children.length > 0 ? this.stageRoot : null;
  }

  getItemNode(uid: string): THREE.Group | null {
    return this.itemNodes.get(uid) ?? null;
  }

  private disposeGroupGeometries(grp: THREE.Object3D): void {
    grp.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
  }

  private disposeItemMaterials(uid: string): void {
    const mats = this.itemDisposables.get(uid);
    if (!mats) return;
    for (const m of mats) {
      m.dispose();
    }
    this.itemDisposables.delete(uid);
  }

  /** Add or replace a scene item's parametric geometry while keeping its exact BasicNode transform */
  upsertSceneItem(
    uid: string,
    name: string,
    contentGroup: THREE.Group,
    transform: NodeTransform,
    visible: boolean,
    disposables: THREE.Material[] = [],
    castFloorShadow = true,
  ): void {
    this.disposeItemMaterials(uid);
    let wrapper = this.itemNodes.get(uid);
    if (!wrapper) {
      wrapper = new THREE.Group();
      wrapper.userData.sceneUid = uid;
      this.itemNodes.set(uid, wrapper);
      this.stageRoot.add(wrapper);
    } else {
      for (const oldChild of [...wrapper.children]) {
        wrapper.remove(oldChild);
        this.disposeGroupGeometries(oldChild);
      }
    }
    if (disposables.length > 0) {
      for (const m of disposables) {
        if ('wireframe' in m) {
          (m as THREE.MeshStandardMaterial).wireframe = this.lastWireframe;
        }
      }
      this.itemDisposables.set(uid, disposables);
    }
    wrapper.name = name;
    wrapper.visible = visible;
    wrapper.userData.castFloorShadow = castFloorShadow;
    wrapper.add(contentGroup);
    this.itemTransforms.set(uid, { ...transform });
    applyNodeTransform(wrapper, transform);
    this.updateStageBounds();
    this.contactShadow.markDirty();
    this.refreshGizmoAttachment();
  }

  updateItemTransform(uid: string, transform: NodeTransform): void {
    const wrapper = this.itemNodes.get(uid);
    if (!wrapper) return;
    this.itemTransforms.set(uid, { ...transform });
    applyNodeTransform(wrapper, transform);
    this.contactShadow.markDirty();
    // Keep shadow frustum stable during live slider scrubbing (only expand coarsely if object exceeds bounds!)
    const maxCoord = Math.max(Math.abs(transform.x), Math.abs(transform.z), Math.abs(transform.y)) + 26;
    if (maxCoord > this.currentShadowRadius) {
      this.syncShadowFrustum(Math.ceil(maxCoord / 16) * 16);
    }
  }

  updateItemVisibility(uid: string, visible: boolean): void {
    const wrapper = this.itemNodes.get(uid);
    if (!wrapper) return;
    wrapper.visible = visible;
    this.refreshGizmoAttachment();
    this.updateStageBounds();
    this.contactShadow.markDirty();
  }

  /** Toggle floor shadow projection strictly for this object without altering inter-object mesh shadows */
  updateItemFloorShadow(uid: string, castFloorShadow: boolean): void {
    const wrapper = this.itemNodes.get(uid);
    if (!wrapper) return;
    wrapper.userData.castFloorShadow = castFloorShadow;
    this.contactShadow.markDirty();
  }

  removeSceneItem(uid: string): void {
    const wrapper = this.itemNodes.get(uid);
    if (!wrapper) return;
    if (this.selectedUid === uid) {
      this.selectedUid = null;
      this.transformControls.detach();
    }
    this.stageRoot.remove(wrapper);
    this.disposeGroupGeometries(wrapper);
    this.disposeItemMaterials(uid);
    this.itemNodes.delete(uid);
    this.itemTransforms.delete(uid);
    this.updateStageBounds();
    this.contactShadow.markDirty();
    this.refreshGizmoAttachment();
  }

  clearScene(): void {
    this.selectedUid = null;
    this.transformControls.detach();
    for (const [uid, wrapper] of this.itemNodes.entries()) {
      this.stageRoot.remove(wrapper);
      this.disposeGroupGeometries(wrapper);
      this.disposeItemMaterials(uid);
    }
    this.itemNodes.clear();
    this.itemTransforms.clear();
    this.itemDisposables.clear();
    this.refreshGizmoAttachment();
    this.updateStageBounds();
    this.contactShadow.markDirty();
  }

  setSelectedItem(uid: string | null): void {
    this.selectedUid = uid;
    this.refreshGizmoAttachment();
  }

  setGizmoMode(mode: GizmoMode): void {
    this.gizmoMode = mode;
    const isPan = mode === 'pan';
    this.controls.mouseButtons = {
      LEFT: isPan ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.controls.touches = {
      ONE: isPan ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    this.renderer.domElement.style.cursor = isPan ? 'grab' : '';
    if (mode !== 'off' && mode !== 'pan') {
      this.transformControls.setMode(mode);
    }
    this.refreshGizmoAttachment();
  }

  getGizmoMode(): GizmoMode {
    return this.gizmoMode;
  }

  private refreshGizmoAttachment(): void {
    const node = this.selectedUid ? this.itemNodes.get(this.selectedUid) : undefined;
    const show =
      !this.previewPaused &&
      this.gizmoMode !== 'off' &&
      this.gizmoMode !== 'pan' &&
      Boolean(node && node.visible);
    this.transformControls.enabled = show;
    if (show && node) {
      this.transformControls.attach(node);
      this.transformHelper.visible = true;
    } else {
      this.transformControls.detach();
      this.transformHelper.visible = false;
    }
  }

  /** Compute exact world-space bounding box of one item and drop its lowest rotated vertex onto floor Y = 0 */
  computePutOnFloorY(uid: string): number | null {
    const node = this.itemNodes.get(uid);
    if (!node) return null;
    node.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(node);
    if (box.isEmpty()) return 0;
    return Math.round((node.position.y - box.min.y) * 100) / 100;
  }

  /** Compute exact world-space bounding box of one item (for Align & Distribute) */
  getItemWorldBox(uid: string): THREE.Box3 | null {
    const node = this.itemNodes.get(uid);
    if (!node) return null;
    node.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(node);
    return box.isEmpty() ? null : box;
  }

  /** Compute bounding box across all visible non-light items in the stage (falls back to lights if scene only has lights) */
  getStageBoundingBox(): THREE.Box3 {
    const box = new THREE.Box3();
    for (const node of this.itemNodes.values()) {
      if (!node.visible) continue;
      const isLight = node.children.some((c) => Boolean(c.userData.isLightNode));
      if (!isLight) {
        box.expandByObject(node);
      }
    }
    if (box.isEmpty()) {
      for (const node of this.itemNodes.values()) {
        if (node.visible) box.expandByObject(node);
      }
    }
    if (box.isEmpty()) {
      box.set(new THREE.Vector3(-12, 0, -12), new THREE.Vector3(12, 12, 12));
    }
    return box;
  }

  private syncShadowFrustum(radius: number): void {
    this.currentShadowRadius = radius;
    const sunR = Math.max(62, radius * 1.35);
    const elev = THREE.MathUtils.degToRad(this.lastSunHeight);
    const azim = THREE.MathUtils.degToRad(this.lastSunRotation);
    this.sunLight.position.set(
      sunR * Math.cos(elev) * Math.sin(azim),
      sunR * Math.sin(elev),
      sunR * Math.cos(elev) * Math.cos(azim),
    );
    this.sunLight.shadow.camera.left = -radius;
    this.sunLight.shadow.camera.right = radius;
    this.sunLight.shadow.camera.top = radius;
    this.sunLight.shadow.camera.bottom = -radius;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = Math.max(220, sunR + radius * 2.5);
    this.sunLight.shadow.camera.updateProjectionMatrix();
  }

  private updateStageBounds(): void {
    const box = this.getStageBoundingBox();
    const maxExtent = Math.max(
      Math.abs(box.min.x),
      Math.abs(box.max.x),
      Math.abs(box.min.z),
      Math.abs(box.max.z),
      Math.abs(box.max.y),
    );
    const needed = Math.max(48, Math.ceil((maxExtent + 16) / 16) * 16);
    if (needed !== this.currentShadowRadius) {
      this.syncShadowFrustum(needed);
    }
  }

  getCameraState(): CameraState {
    return {
      projection: this.projection,
      fov: Math.round(this.camera.fov * 10) / 10,
      position: [
        Math.round(this.camera.position.x * 100) / 100,
        Math.round(this.camera.position.y * 100) / 100,
        Math.round(this.camera.position.z * 100) / 100,
      ],
      target: [
        Math.round(this.controls.target.x * 100) / 100,
        Math.round(this.controls.target.y * 100) / 100,
        Math.round(this.controls.target.z * 100) / 100,
      ],
      dofEnabled: this.dofEnabled,
      focusDistance: Math.round(this.focusDistance * 10) / 10,
      fStop: Math.round(this.fStop * 10) / 10,
    };
  }

  applyCameraState(next: Partial<CameraState>): void {
    if (next.fov !== undefined) {
      this.camera.fov = Math.max(10, Math.min(95, next.fov));
      this.camera.updateProjectionMatrix();
    }
    if (next.position) {
      this.camera.position.set(next.position[0], next.position[1], next.position[2]);
    }
    if (next.target) {
      this.controls.target.set(next.target[0], next.target[1], next.target[2]);
    }
    if (next.dofEnabled !== undefined) this.dofEnabled = next.dofEnabled;
    if (next.focusDistance !== undefined) this.focusDistance = Math.max(2, next.focusDistance);
    if (next.fStop !== undefined) this.fStop = Math.max(1.2, Math.min(22, next.fStop));

    if (next.projection && next.projection !== this.projection) {
      this.projection = next.projection;
      this.syncOrthoFromPerspective();
      const activeCam = this.getActiveCamera();
      this.controls.object = activeCam;
      this.transformControls.camera = activeCam;
    } else {
      this.syncOrthoFromPerspective();
    }
    this.controls.update();
  }

  /** Center camera orbit target & focus distance on the selected object */
  focusSelectedItem(): void {
    if (!this.selectedUid) {
      this.frameStage();
      return;
    }
    const box = this.getItemWorldBox(this.selectedUid);
    if (!box) {
      this.frameStage();
      return;
    }
    const center = new THREE.Vector3();
    box.getCenter(center);
    this.controls.target.copy(center);
    this.focusDistance = Math.max(4, this.camera.position.distanceTo(center));
    this.syncOrthoFromPerspective();
    this.controls.update();
    this.callbacks.onCameraChanged?.(this.getCameraState());
  }

  /** Capture a crisp resized JPEG thumbnail straight from the live WebGL viewport for SnapshotsPanel */
  captureThumbnailDataUrl(width = 240, height = 148): string {
    this.contactShadow.updateIfDirty(this.renderer, this.scene, this.stageRoot, [
      this.floorGroup,
      this.transformHelper,
      this.omniBulb,
    ]);
    this.renderer.render(this.scene, this.getActiveCamera());
    const tmp = document.createElement('canvas');
    tmp.width = width;
    tmp.height = height;
    const ctx = tmp.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(this.renderer.domElement, 0, 0, width, height);
    return tmp.toDataURL('image/jpeg', 0.82);
  }

  /** Capture full-resolution lossless PNG (preserving transparent alpha) directly from the live WebGL canvas */
  captureViewportPngBase64(): { pngBase64: string; width: number; height: number } {
    this.contactShadow.updateIfDirty(this.renderer, this.scene, this.stageRoot, [
      this.floorGroup,
      this.transformHelper,
      this.omniBulb,
    ]);
    this.renderer.render(this.scene, this.getActiveCamera());
    const dataUrl = this.renderer.domElement.toDataURL('image/png');
    const comma = dataUrl.indexOf(',');
    return {
      pngBase64: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl,
      width: this.renderer.domElement.width,
      height: this.renderer.domElement.height,
    };
  }

  setCustomEnvironment(tex: THREE.Texture | null, label = ''): void {
    if (this.customEnvTex && this.customEnvTex !== tex) {
      this.customEnvTex.dispose();
    }
    this.customEnvTex = tex;
    this.customEnvLabel = label;
    if (tex) {
      this.scene.environment = tex;
    }
  }

  getCustomEnvironmentLabel(): string {
    return this.customEnvLabel;
  }

  /** Restore an exact saved camera position and orbit target (e.g. on .openmockup.json project open) */
  setCameraPose(pos: [number, number, number], target: [number, number, number]): void {
    this.camera.position.set(pos[0], pos[1], pos[2]);
    this.controls.target.set(target[0], target[1], target[2]);
    this.syncOrthoFromPerspective();
    this.controls.update();
  }

  /** Read active camera quaternion for live 3D Axis Orientation Gizmo sync */
  getCameraQuaternion(): [number, number, number, number] {
    const cam = this.getActiveCamera();
    return [cam.quaternion.x, cam.quaternion.y, cam.quaternion.z, cam.quaternion.w];
  }

  /** Orbit camera smoothly around current target from screen pixel deltas (for 3D Axis Gizmo drag) */
  orbitCameraByScreenDelta(dx: number, dy: number): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    sph.theta -= dx * 0.012;
    sph.phi = Math.max(0.04, Math.min(Math.PI - 0.04, sph.phi - dy * 0.012));
    offset.setFromSpherical(sph);
    this.camera.position.copy(this.controls.target).add(offset);
    this.camera.lookAt(this.controls.target);
    this.syncOrthoFromPerspective();
    this.controls.update();
    this.callbacks.onCameraChanged?.(this.getCameraState());
  }

  /** Pan camera & target together in screen space (keeps viewing angle 100% locked!) */
  panCameraByScreenDelta(dx: number, dy: number): void {
    const cam = this.getActiveCamera();
    cam.updateMatrixWorld(true);
    const camRight = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).normalize();
    const camUp = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1).normalize();

    const hPx = Math.max(1, this.container.clientHeight);
    let viewHeight: number;
    if (this.projection === 'orthographic') {
      viewHeight = (this.orthoCamera.top - this.orthoCamera.bottom) / Math.max(0.01, this.orthoCamera.zoom);
    } else {
      const dist = Math.max(1, this.camera.position.distanceTo(this.controls.target));
      viewHeight = 2 * dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    }
    const worldPerPx = viewHeight / hPx;

    const delta = new THREE.Vector3()
      .addScaledVector(camRight, -dx * worldPerPx)
      .addScaledVector(camUp, dy * worldPerPx);

    this.camera.position.add(delta);
    this.controls.target.add(delta);
    this.syncOrthoFromPerspective();
    this.controls.update();
    this.callbacks.onCameraChanged?.(this.getCameraState());
  }

  /** Snap camera to an axis-aligned view (+X Right, -X Left, +Y Top, -Y 3/4 Reset, +Z Front, -Z Back) */
  snapCameraAxis(axis: CameraAxisView): void {
    const box = this.getStageBoundingBox();
    const center = new THREE.Vector3();
    const sphere = new THREE.Sphere();
    box.getCenter(center);
    box.getBoundingSphere(sphere);
    const r = Math.max(sphere.radius, 6.0);
    const portraitScale = this.camera.aspect < 1 ? 1 / Math.max(0.56, this.camera.aspect) : 1;
    const dist = Math.max(18, r * 3.75 * portraitScale);
    const targetY = Math.max(0.5, center.y);

    this.controls.target.set(center.x, targetY, center.z);
    if (axis === '+x') {
      this.camera.position.set(center.x + dist, targetY, center.z);
    } else if (axis === '-x') {
      this.camera.position.set(center.x - dist, targetY, center.z);
    } else if (axis === '+y') {
      this.camera.position.set(center.x, targetY + dist, center.z + 0.08);
    } else if (axis === '+z') {
      this.camera.position.set(center.x, targetY, center.z + dist);
    } else if (axis === '-z') {
      this.camera.position.set(center.x, targetY, center.z - dist);
    } else {
      // -Y resets cleanly to classic 3/4 studio angle (keeps camera above studio floor)
      this.camera.position.set(center.x + dist * 0.44, center.y + dist * 0.5, center.z + dist * 0.84);
    }
    this.camera.lookAt(this.controls.target);
    this.syncOrthoFromPerspective();
    this.controls.update();
    this.callbacks.onCameraChanged?.(this.getCameraState());
  }

  /** Smoothly position camera to inspect the full composed stage (or a specific bounding box) */
  frameStage(customBox?: THREE.Box3): void {
    const box = customBox ?? this.getStageBoundingBox();
    const center = new THREE.Vector3();
    const sphere = new THREE.Sphere();
    box.getCenter(center);
    box.getBoundingSphere(sphere);
    const r = Math.max(sphere.radius, 6.0);
    const portraitScale = this.camera.aspect < 1 ? 1 / Math.max(0.56, this.camera.aspect) : 1;
    const dist = Math.max(18, r * 3.75 * portraitScale);
    this.controls.target.set(center.x, Math.max(0.5, center.y), center.z);
    this.camera.position.set(center.x + dist * 0.44, center.y + dist * 0.5, center.z + dist * 0.84);
    this.syncOrthoFromPerspective();
    this.controls.update();
    this.callbacks.onCameraChanged?.(this.getCameraState());
  }

  /** Snap to preset inspection camera views around the active stage */
  setCameraPreset(view: 'studio' | 'top' | 'spine' | 'foreEdge'): void {
    const box = this.getStageBoundingBox();
    const center = new THREE.Vector3();
    const sphere = new THREE.Sphere();
    box.getCenter(center);
    box.getBoundingSphere(sphere);
    const r = Math.max(sphere.radius, 6.0);
    const portraitScale = this.camera.aspect < 1 ? 1 / Math.max(0.56, this.camera.aspect) : 1;
    const dist = Math.max(18, r * 3.75 * portraitScale);

    this.controls.target.set(center.x, Math.max(0.5, center.y), center.z);
    if (view === 'top') {
      this.camera.position.set(center.x, center.y + dist * 1.15, center.z + 2.2);
    } else if (view === 'spine') {
      this.camera.position.set(center.x - dist * 0.96, center.y + dist * 0.28, center.z + dist * 0.34);
    } else if (view === 'foreEdge') {
      this.camera.position.set(center.x, center.y + dist * 0.24, center.z + dist * 1.05);
    } else {
      this.camera.position.set(center.x + dist * 0.44, center.y + dist * 0.5, center.z + dist * 0.84);
    }
    this.syncOrthoFromPerspective();
    this.controls.update();
    this.callbacks.onCameraChanged?.(this.getCameraState());
  }

  /** Apply studio lighting, HDRI environment preset, and backdrop mode live in Preview */
  applyLighting(lp: StudioLightParams): void {
    const envTex = this.customEnvTex ?? getStudioEnvironment(this.renderer, lp.envPreset);
    if (this.customEnvTex || this.currentEnvPreset !== lp.envPreset) {
      this.scene.environment = envTex;
      if (!this.customEnvTex) this.currentEnvPreset = lp.envPreset;
    }
    this.scene.environmentIntensity = lp.environmentIntensity;
    const envRotRad = THREE.MathUtils.degToRad(lp.environmentOffsetH);
    if ('environmentRotation' in this.scene) {
      this.scene.environmentRotation.y = envRotRad;
    }
    this.renderer.toneMappingExposure = lp.exposure;

    this.container.classList.toggle('checkerboard', lp.backdrop === 'transparent');
    if (lp.backdrop === 'transparent') {
      this.scene.background = null;
      this.scene.backgroundBlurriness = 0;
      this.scene.fog = null;
      this.renderer.setClearColor(0x000000, 0);
      this.floorBase.visible = false;
      this.realSceneTable.visible = false;
      this.shadowCatcher.visible = false;
      this.gridHelper.visible = lp.showFloor && lp.showGrid;
      this.fillLight.intensity = 0.52;
    } else if (lp.backdrop === 'real-scene') {
      this.scene.background = envTex;
      this.scene.backgroundBlurriness = lp.envBgBlur;
      this.scene.backgroundIntensity = Math.max(0.45, lp.environmentIntensity * 0.85);
      if ('backgroundRotation' in this.scene) {
        this.scene.backgroundRotation.y = envRotRad;
      }
      this.scene.fog = null;
      this.renderer.setClearColor(0x000000, 1);
      this.floorBase.visible = false;
      this.realSceneTable.material = getRealSceneTabletopMaterial(lp.envPreset);
      this.realSceneTable.visible = lp.showFloor;
      this.shadowCatcher.visible = false;
      this.gridHelper.visible = lp.showFloor && lp.showGrid;
      this.fillLight.intensity = 0.26;
    } else if (lp.backdrop === 'white') {
      // Seamless pure white studio infinity backdrop + soft natural floor shadow
      this.scene.background = new THREE.Color(0xffffff);
      this.scene.backgroundBlurriness = 0;
      this.scene.fog = null;
      this.renderer.setClearColor(0xffffff, 1);
      this.floorBase.visible = false;
      this.realSceneTable.visible = false;
      this.shadowCatcher.visible = false;
      this.gridHelper.visible = lp.showFloor && lp.showGrid;
      this.fillLight.intensity = 0.54;
    } else if (lp.backdrop === 'cream') {
      this.scene.background = new THREE.Color(0xd5c7b2);
      this.scene.backgroundBlurriness = 0;
      this.scene.fog = null;
      this.renderer.setClearColor(0xd5c7b2, 1);
      this.floorBaseMat.color.setHex(0xc8b8a0);
      this.floorBase.visible = lp.showFloor;
      this.realSceneTable.visible = false;
      this.shadowCatcher.visible = false;
      this.gridHelper.visible = lp.showFloor && lp.showGrid;
      this.fillLight.intensity = 0.35;
    } else {
      this.scene.background = new THREE.Color(0x131720);
      this.scene.backgroundBlurriness = 0;
      this.scene.fog = null;
      this.renderer.setClearColor(0x131720, 1);
      this.floorBaseMat.color.setHex(0x252c3b);
      this.floorBase.visible = lp.showFloor;
      this.realSceneTable.visible = false;
      this.shadowCatcher.visible = false;
      this.gridHelper.visible = lp.showFloor && lp.showGrid;
      this.fillLight.intensity = 0.32;
    }

    this.sunLight.visible = lp.sunEnabled;
    this.sunLight.intensity = lp.sunIntensity;
    this.sunLight.color.setHex(kelvinToHex(lp.sunColorTemp));
    this.lastSunHeight = lp.sunHeight;
    this.lastSunRotation = lp.sunRotation;
    this.syncShadowFrustum(this.currentShadowRadius);

    this.omniLight.visible = lp.omniEnabled;
    this.omniLight.intensity = lp.omniIntensity;
    this.omniBulb.visible = lp.omniEnabled;
    this.omniBulb.scale.setScalar(Math.max(0.25, lp.omniRadius * 0.45));

    this.floorGroup.visible = lp.showFloor;
    // Keep real-scene tabletop directional shadow subtle while Hemisphere ContactShadowRig carries silky studio floors
    this.shadowMat.opacity = Math.min(0.22, lp.floorShadowOpacity * 0.2);
    this.contactShadow.setVisible(lp.showFloor);
    this.contactShadow.setSun(lp.sunEnabled, lp.sunHeight, lp.sunRotation, lp.sunIntensity);
    this.contactShadow.setGeometryOptions(
      lp.floorShadowSoftness ?? 0.85,
      lp.floorShadowSpread ?? 1.0,
      lp.floorShadowDirectional ?? 0.45,
    );
    this.contactShadow.setStyle(
      lp.floorShadowOpacity,
      lp.floorShadowColor || (lp.backdrop === 'cream' ? '#241c14' : '#0a0e17'),
      lp.floorShadowContact ?? 1.05,
      lp.floorShadowHalo ?? 1.05,
    );

    this.lastWireframe = lp.wireframe;
    setLibraryWireframe(this.materials, lp.wireframe);
    for (const mats of this.itemDisposables.values()) {
      for (const m of mats) {
        if ('wireframe' in m) {
          (m as THREE.MeshStandardMaterial).wireframe = lp.wireframe;
        }
      }
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.animId);
    this.resizeObserver.disconnect();
    this.transformControls.dispose();
    this.controls.dispose();
    this.contactShadow.dispose();
    disposeRendererEnvironments(this.renderer);
    this.renderer.dispose();
  }
}
