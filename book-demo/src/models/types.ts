import * as THREE from 'three';
import type { ManualBookGraph } from '../book/manualGraph';
import type { StudioMaterialLibrary } from './materials';

export type ModelCategoryId =
  | 'lights-import'
  | 'books'
  | 'boxes'
  | 'flexibles'
  | 'pharma'
  | 'food'
  | 'cad'
  | 'stationery'
  | 'media'
  | 'primitives';

export interface CategoryMeta {
  id: ModelCategoryId;
  label: string;
  shortLabel: string;
}

export const MODEL_CATEGORIES: CategoryMeta[] = [
  { id: 'lights-import', label: 'Lights & 3D Import (多灯节点/外部模型导入)', shortLabel: 'Lights & 3D' },
  { id: 'books', label: 'Books (精装/平装/杂志/错层/圆角/一页纸)', shortLabel: 'Books' },
  { id: 'boxes', label: 'Boxes & ECMA Dieline (折盒/圆角/抽屉/挂卡)', shortLabel: 'Boxes' },
  { id: 'flexibles', label: 'Flexibles & PaperBag (软体充气袋/纸袋)', shortLabel: 'Flexibles' },
  { id: 'pharma', label: 'Pharma & Tube (软管/药瓶/西林瓶/面霜罐/泡罩板)', shortLabel: 'Pharma' },
  { id: 'food', label: 'Food, Cans & Labels (锥面/贴标/酸奶/易拉罐/桶/托盘)', shortLabel: 'Food' },
  { id: 'cad', label: 'CAD, Solid, Text3D & ShrinkWrap (放样/实体/文字/热缩)', shortLabel: 'CAD/Text' },
  { id: 'stationery', label: 'Binders, Booklet, Cards & Canvas (线圈/折页/展架/画框)', shortLabel: 'Stationery' },
  { id: 'media', label: 'Devices, Badges, Discs & Mugs (电子设备/徽章/光盘/杯具)', shortLabel: 'Devices/Merch' },
  { id: 'primitives', label: 'Simple Shapes (7 解析几何体)', shortLabel: 'Primitives' },
];

export type ParamMap = Record<string, number | boolean | string>;

export type ControlDef =
  | {
      kind: 'slider';
      key: string;
      label: string;
      min: number;
      max: number;
      step: number;
      unit?: string;
      group: string;
      showIf?: (p: ParamMap) => boolean;
    }
  | {
      kind: 'checkbox';
      key: string;
      label: string;
      group: string;
      showIf?: (p: ParamMap) => boolean;
    }
  | {
      kind: 'select';
      key: string;
      label: string;
      options: { value: string; label: string }[];
      group: string;
      showIf?: (p: ParamMap) => boolean;
    }
  | {
      kind: 'segmented';
      key: string;
      label: string;
      options: { value: string; label: string }[];
      group: string;
      showIf?: (p: ParamMap) => boolean;
    }
  | {
      kind: 'text';
      key: string;
      label: string;
      placeholder?: string;
      group: string;
      showIf?: (p: ParamMap) => boolean;
    }
  | {
      kind: 'color';
      key: string;
      label: string;
      group: string;
      showIf?: (p: ParamMap) => boolean;
    }
  | {
      kind: 'action';
      key: string;
      label: string;
      variant?: 'accent' | 'flat';
      group: string;
      showIf?: (p: ParamMap) => boolean;
    }
  | {
      kind: 'action-row';
      key: string;
      label: string;
      buttons: { action: string; label: string }[];
      group: string;
      showIf?: (p: ParamMap) => boolean;
    }
  | {
      kind: 'note';
      text: string;
      group: string;
      showIf?: (p: ParamMap) => boolean;
    };

export interface Blueprint2DLayer {
  label?: string;
  color: string;
  width: number;
  dash?: number[];
  points: { x: number; y: number }[];
  closed?: boolean;
}

export interface Blueprint2DScene {
  title: string;
  layers: Blueprint2DLayer[];
  dots?: { x: number; y: number; color: string; r?: number }[];
  showZeroLine?: boolean;
  /** When present (any Book model), enables interactive 2D Bezier curve & handle dragging */
  bookGraph?: ManualBookGraph;
  /** Rigid Hardcover board length W (for circle rotation constraint) */
  bookBoardWidth?: number;
}

export interface ModelMetric {
  label: string;
  value: string;
}

export interface ModelBuildOutput {
  group: THREE.Group;
  boundingBox: THREE.Box3;
  stats: {
    vertices: number;
    triangles: number;
    buildMs: number;
    metrics: ModelMetric[];
  };
  blueprint?: Blueprint2DScene;
  svgExport?: {
    filename: string;
    content: string;
  };
}

export interface ModelSpec {
  id: string;
  category: ModelCategoryId;
  name: string;
  pluginTag: string;
  defaultParams(): ParamMap;
  controls: ControlDef[];
  build(params: ParamMap, mats: StudioMaterialLibrary): ModelBuildOutput;
}

/** Auto-grounds a THREE.Group onto Y = 0, centers X and Z around 0, enables shadows, and tallies vertices/tris. */
export function finalizeModel(
  group: THREE.Group,
  tStart: number,
  metrics: ModelMetric[],
  blueprint?: Blueprint2DScene,
  svgExport?: { filename: string; content: string },
  preserveCenter = false,
): ModelBuildOutput {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  group.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(group);
  if (!rawBox.isEmpty()) {
    const cx = preserveCenter ? 0 : 0.5 * (rawBox.min.x + rawBox.max.x);
    const cz = preserveCenter ? 0 : 0.5 * (rawBox.min.z + rawBox.max.z);
    group.position.set(group.position.x - cx, group.position.y - rawBox.min.y, group.position.z - cz);
  }
  group.updateMatrixWorld(true);
  const groundedBox = new THREE.Box3().setFromObject(group);

  let vertices = 0;
  let triangles = 0;
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const geo = obj.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute('position');
      if (pos) vertices += pos.count;
      if (geo.index) {
        triangles += geo.index.count / 3;
      } else if (pos) {
        triangles += pos.count / 3;
      }
    }
  });

  return {
    group,
    boundingBox: groundedBox,
    stats: {
      vertices,
      triangles: Math.round(triangles),
      buildMs: performance.now() - tStart,
      metrics,
    },
    blueprint,
    svgExport,
  };
}
