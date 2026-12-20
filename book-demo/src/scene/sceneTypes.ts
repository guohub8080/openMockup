/**
 * openMockup Multi-Object Scene Graph & Local Node Transform Math.
 *
 * Local TRS matrix convention:
 *   M_local = T(x, y, z) * R_z(+rz) * R_y(-ry) * R_x(-rx) * S(sx, sy, sz)
 */
import * as THREE from 'three';
import type { StudioLightParams } from '../book/types';
import { ParamMap } from '../models/types';

export type GizmoMode = 'off' | 'pan' | 'translate' | 'rotate' | 'scale';

export interface NodeTransform {
  x: number; // cm (translation-x)
  y: number; // cm (translation-y, floor plane Y=0)
  z: number; // cm (translation-z)
  rx: number; // deg (rotation-x, local Euler sign: -rx)
  ry: number; // deg (rotation-y, local Euler sign: -ry)
  rz: number; // deg (rotation-z, local Euler sign: +rz)
  sx: number; // scale-x
  sy: number; // scale-y
  sz: number; // scale-z
  uniformScale: boolean;
}

export interface ItemArtworkEntry {
  dataUrl: string;
  filename: string;
  width: number;
  height: number;
}

export interface SlotMaterialOverride {
  /** Hex tint string e.g. "#ffffff" */
  color?: string;
  roughness?: number;
  metalness?: number;
  /** Advanced PBR channels */
  transmission?: number;
  ior?: number;
  opacity?: number;
  clearcoat?: number;
  /** Anti-glare / matte frosted display coating override (works on imported .glb/.fbx/.obj screens too!) */
  screenCoating?: 'default' | 'glossy' | 'anti-glare' | 'matte-paper';
  /** Enable self-emissive screen glow synced with the slot's texture map */
  emissiveScreen?: boolean;
  emissiveIntensity?: number;
  bumpDataUrl?: string;
  bumpFilename?: string;
  bumpScale?: number;
  /** UV Crop & Transform */
  uvOffsetX?: number;
  uvOffsetY?: number;
  uvScaleX?: number;
  uvScaleY?: number;
  uvRotation?: number;
  uvRepeat?: boolean;
}

export type ExternalModelFormat = 'glb' | 'gltf' | 'obj' | 'stl' | 'fbx' | 'dae' | 'ply';

export interface EmbeddedModelPayload {
  filename: string;
  format: ExternalModelFormat;
  /** Base64 data URL (persisted inside .openmockup.json when embedded!) */
  dataUrl: string;
  animations: string[];
  materialNames: string[];
  vertexCount: number;
  triangleCount: number;
}

export interface SurfaceDecalSpec {
  id: string;
  filename: string;
  dataUrl: string;
  /** Local position inside the item wrapper */
  position: [number, number, number];
  /** Local Euler rotation (deg) aligned to the hit surface normal */
  rotation: [number, number, number];
  width: number;
  height: number;
  depth: number;
  opacity: number;
  roughness: number;
  visible: boolean;
}

export interface CameraState {
  projection: 'perspective' | 'orthographic';
  fov: number;
  position: [number, number, number];
  target: [number, number, number];
  dofEnabled: boolean;
  focusDistance: number;
  fStop: number;
}

export interface SceneSnapshotCard {
  id: string;
  name: string;
  createdAt: string;
  thumbnailDataUrl: string;
  camera: CameraState;
  light: StudioLightParams;
  itemsState: { uid: string; visible: boolean; castFloorShadow?: boolean; transform: NodeTransform }[];
}

export interface SceneItemState {
  uid: string;
  name: string;
  modelId: string;
  visible: boolean;
  /** Whether this object projects a shadow onto the Y=0 studio floor (never affects inter-object shadows!) */
  castFloorShadow?: boolean;
  transform: NodeTransform;
  params: ParamMap;
  /** Per-object custom uploaded local textures keyed by ArtworkSlotDef.key */
  artworks: Record<string, ItemArtworkEntry>;
  /** Per-object PBR material overrides (tint, roughness, metalness, transmission, bump, UV) keyed by slot key */
  materialOverrides: Record<string, SlotMaterialOverride>;
  /** Optional embedded external 3D model payload */
  embeddedModel?: EmbeddedModelPayload;
  /** Optional surface decals projected onto this object's mesh */
  decals?: SurfaceDecalSpec[];
}

export function isLightModelId(modelId: string): boolean {
  return modelId.startsWith('light-');
}

export function createDefaultTransform(x = 0, y = 0, z = 0, ry = 0): NodeTransform {
  return {
    x,
    y,
    z,
    rx: 0,
    ry,
    rz: 0,
    sx: 1,
    sy: 1,
    sz: 1,
    uniformScale: true,
  };
}

function roundTo(v: number, digits: number): number {
  const m = Math.pow(10, digits);
  return Math.round(v * m) / m;
}

/** Apply local TRS matrix onto a Three.js Object3D */
export function applyNodeTransform(obj: THREE.Object3D, tr: NodeTransform): void {
  obj.position.set(tr.x, tr.y, tr.z);
  // Three.js Euler(ax, ay, az, 'ZYX') composes R_z(az) * R_y(ay) * R_x(ax) -> R_z(+rz) * R_y(-ry) * R_x(-rx)
  obj.rotation.set(
    THREE.MathUtils.degToRad(-tr.rx),
    THREE.MathUtils.degToRad(-tr.ry),
    THREE.MathUtils.degToRad(+tr.rz),
    'ZYX',
  );
  obj.scale.set(
    Math.max(0.05, tr.sx),
    Math.max(0.05, tr.sy),
    Math.max(0.05, tr.sz),
  );
  obj.updateMatrixWorld(true);
}

function wrapDeg180(deg: number): number {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (a <= -180) a += 360;
  return a;
}

function angDist(a: number, b: number): number {
  return Math.abs(wrapDeg180(a - b));
}

/**
 * Extract local NodeTransform back from a Three.js Object3D after 3D Gizmo manipulation.
 * Uses exact 2-solution ZYX Euler continuity unwrapping against `prev` so rotating Y past ±90°
 * NEVER causes rx/rz to violently flip by ±180°!
 */
export function readNodeTransform(
  obj: THREE.Object3D,
  uniformScale: boolean,
  prev?: NodeTransform,
): NodeTransform {
  const e = new THREE.Euler().setFromQuaternion(obj.quaternion, 'ZYX');
  let rx = wrapDeg180(-THREE.MathUtils.radToDeg(e.x));
  let ry = wrapDeg180(-THREE.MathUtils.radToDeg(e.y));
  let rz = wrapDeg180(+THREE.MathUtils.radToDeg(e.z));

  if (prev) {
    // Exact ZYX mathematical twin: Rz(rz+180) * Ry(-(180-ry)) * Rx(-(rx+180)) === Rz(rz) * Ry(-ry) * Rx(-rx)
    const rx2 = wrapDeg180(rx + 180);
    const ry2 = wrapDeg180(180 - ry);
    const rz2 = wrapDeg180(rz + 180);

    const d1 = angDist(rx, prev.rx) + angDist(ry, prev.ry) + angDist(rz, prev.rz);
    const d2 = angDist(rx2, prev.rx) + angDist(ry2, prev.ry) + angDist(rz2, prev.rz);
    if (d2 + 1e-4 < d1) {
      rx = rx2;
      ry = ry2;
      rz = rz2;
    }
  }

  let sx = Math.max(0.05, obj.scale.x);
  let sy = Math.max(0.05, obj.scale.y);
  let sz = Math.max(0.05, obj.scale.z);
  if (uniformScale) {
    const avg = (sx + sy + sz) / 3;
    sx = avg;
    sy = avg;
    sz = avg;
  }

  const cleanZero = (n: number): number => (Object.is(n, -0) || Math.abs(n) < 1e-6 ? 0 : n);

  return {
    x: cleanZero(roundTo(obj.position.x, 2)),
    y: cleanZero(roundTo(obj.position.y, 2)),
    z: cleanZero(roundTo(obj.position.z, 2)),
    rx: cleanZero(roundTo(rx, 1)),
    ry: cleanZero(roundTo(ry, 1)),
    rz: cleanZero(roundTo(rz, 1)),
    sx: roundTo(sx, 3),
    sy: roundTo(sy, 3),
    sz: roundTo(sz, 3),
    uniformScale,
  };
}
