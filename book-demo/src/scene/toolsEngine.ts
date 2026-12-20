/**
 * Scene Productivity Tools:
 *   - AlignTool (`min` / `center` / `max` across X, Y, Z)
 *   - DistributeImplementation (even spacing across X, Y, Z for 3+ selected objects)
 *   - Linear Step & Repeat (`countX × countY × countZ` grid cloning)
 *   - Circular Step & Repeat (`CircularStepAndRepeatTool`: count, radius, arc sweep, faceCenter)
 *   - CopyMaterialsTool (copy artworks & PBR overrides from source item to target items)
 */
import * as THREE from 'three';
import { cloneSceneItem } from './projectManager';
import { NodeTransform, SceneItemState } from './sceneTypes';

export type AlignAxis = 'x' | 'y' | 'z';
export type AlignMode = 'min' | 'center' | 'max';

export interface ItemBoxInfo {
  uid: string;
  box: THREE.Box3;
  transform: NodeTransform;
}

/** Align target items' world bounding boxes along X, Y, or Z to min / center / max reference */
export function computeAlignedTransforms(
  entries: ItemBoxInfo[],
  axis: AlignAxis,
  mode: AlignMode,
): Map<string, NodeTransform> {
  const result = new Map<string, NodeTransform>();
  if (entries.length < 2) return result;

  const getCoord = (b: THREE.Box3): number => {
    if (mode === 'min') return b.min[axis];
    if (mode === 'max') return b.max[axis];
    return 0.5 * (b.min[axis] + b.max[axis]);
  };

  let refVal = getCoord(entries[0].box);
  if (mode === 'min') {
    refVal = Math.min(...entries.map((e) => e.box.min[axis]));
  } else if (mode === 'max') {
    refVal = Math.max(...entries.map((e) => e.box.max[axis]));
  } else {
    const lo = Math.min(...entries.map((e) => e.box.min[axis]));
    const hi = Math.max(...entries.map((e) => e.box.max[axis]));
    refVal = 0.5 * (lo + hi);
  }

  for (const e of entries) {
    const curVal = getCoord(e.box);
    const delta = refVal - curVal;
    const next: NodeTransform = { ...e.transform };
    next[axis] = Math.round((next[axis] + delta) * 100) / 100;
    result.set(e.uid, next);
  }
  return result;
}

/** Evenly distribute 3+ items' centers along X, Y, or Z while anchoring the two outermost items */
export function computeDistributedTransforms(
  entries: ItemBoxInfo[],
  axis: AlignAxis,
): Map<string, NodeTransform> {
  const result = new Map<string, NodeTransform>();
  if (entries.length < 3) return result;

  const sorted = [...entries].sort(
    (a, b) => 0.5 * (a.box.min[axis] + a.box.max[axis]) - 0.5 * (b.box.min[axis] + b.box.max[axis]),
  );
  const firstC = 0.5 * (sorted[0].box.min[axis] + sorted[0].box.max[axis]);
  const lastC = 0.5 * (sorted[sorted.length - 1].box.min[axis] + sorted[sorted.length - 1].box.max[axis]);

  for (let i = 1; i < sorted.length - 1; i++) {
    const e = sorted[i];
    const t = i / (sorted.length - 1);
    const targetC = firstC + (lastC - firstC) * t;
    const curC = 0.5 * (e.box.min[axis] + e.box.max[axis]);
    const next: NodeTransform = { ...e.transform };
    next[axis] = Math.round((next[axis] + (targetC - curC)) * 100) / 100;
    result.set(e.uid, next);
  }
  return result;
}

export interface LinearRepeatOptions {
  countX: number;
  countY: number;
  countZ: number;
  spacingX: number;
  spacingY: number;
  spacingZ: number;
}

/** Generate new transform offsets for Linear Step & Repeat (excluding the (0,0,0) original item) */
export function computeLinearRepeatTransforms(
  base: NodeTransform,
  opts: LinearRepeatOptions,
): NodeTransform[] {
  const cx = Math.max(1, Math.min(10, Math.round(opts.countX)));
  const cy = Math.max(1, Math.min(10, Math.round(opts.countY)));
  const cz = Math.max(1, Math.min(10, Math.round(opts.countZ)));
  const out: NodeTransform[] = [];

  for (let iy = 0; iy < cy; iy++) {
    for (let iz = 0; iz < cz; iz++) {
      for (let ix = 0; ix < cx; ix++) {
        if (ix === 0 && iy === 0 && iz === 0) continue;
        out.push({
          ...base,
          x: Math.round((base.x + ix * opts.spacingX) * 100) / 100,
          y: Math.round((base.y + iy * opts.spacingY) * 100) / 100,
          z: Math.round((base.z + iz * opts.spacingZ) * 100) / 100,
        });
      }
    }
  }
  return out;
}

export interface CircularRepeatOptions {
  count: number;
  radius: number;
  startAngleDeg: number;
  arcAngleDeg: number;
  faceCenter: boolean;
}

/**
 * Circular Step & Repeat Tool:
 * Places `count` copies evenly along a circle/arc of radius `R` centered at `(base.x, base.z)`!
 * Returns transforms for all `count` positions (index 0 repositions base item, indices 1..count-1 are clones).
 */
export function computeCircularRepeatTransforms(
  base: NodeTransform,
  opts: CircularRepeatOptions,
): NodeTransform[] {
  const n = Math.max(2, Math.min(24, Math.round(opts.count)));
  const R = Math.max(2, opts.radius);
  const fullCircle = Math.abs(opts.arcAngleDeg) >= 359.5;
  const out: NodeTransform[] = [];

  for (let i = 0; i < n; i++) {
    const frac = fullCircle ? i / n : i / Math.max(1, n - 1);
    const deg = opts.startAngleDeg + frac * opts.arcAngleDeg;
    const rad = THREE.MathUtils.degToRad(deg);
    const x = base.x + Math.cos(rad) * R;
    const z = base.z + Math.sin(rad) * R;
    // Local Ry sign is -ry, so facing outward/inward rotates cleanly around Y
    const ry = opts.faceCenter ? Math.round((deg + 90) * 10) / 10 : base.ry;
    out.push({
      ...base,
      x: Math.round(x * 100) / 100,
      z: Math.round(z * 100) / 100,
      ry,
    });
  }
  return out;
}

/** Copy artworks, material overrides, and decals from source item onto destination item */
export function copyMaterialsBetweenItems(src: SceneItemState, dst: SceneItemState): SceneItemState {
  const clonedSrc = cloneSceneItem(src);
  return {
    ...dst,
    artworks: clonedSrc.artworks,
    materialOverrides: clonedSrc.materialOverrides,
  };
}
