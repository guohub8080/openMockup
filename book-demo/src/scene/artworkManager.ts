/**
 * Per-Object Local Artwork & Texture Upload Engine + Automatic Aspect-Ratio `fitToImages`.
 *
 * Architecture:
 * - Each SceneItemState owns its own `artworks: Record<slotKey, ItemArtworkEntry>` so uploading artwork
 *   to one object NEVER leaks onto sibling objects in a multi-object scene!
 * - `buildItemMaterialOverlay()` builds a zero-overhead shallow overlay of `StudioMaterialLibrary`,
 *   cloning ONLY the customized material slots and returning a `disposables` list cleaned up automatically
 *   whenever the item is rebuilt or deleted.
 * - Images are normalized into clean HTMLCanvasElement-backed `THREE.CanvasTexture`s (max 2048px, sRGB,
 *   anisotropy 8) so PNG/JPEG/WebP/SVG all render identically in Preview, Photo Render, AND Blender GLB export!
 */
import * as THREE from 'three';
import type { BookMaterialSet } from '../book/meshBuilder';
import { getAntiGlareNormalTex, type StudioMaterialLibrary } from '../models/materials';
import { TOTE_FABRIC_COLORS } from '../models/toteBag';
import type { ParamMap } from '../models/types';
import type { EmbeddedModelPayload, ItemArtworkEntry, SlotMaterialOverride } from './sceneTypes';

export interface MaterialPbrPreset {
  id: string;
  label: string;
  override: SlotMaterialOverride;
}

export const MATERIAL_PBR_PRESETS: MaterialPbrPreset[] = [
  { id: 'matte-paper', label: 'Matte Paper', override: { roughness: 0.84, metalness: 0.0, clearcoat: 0, transmission: 0, opacity: 1 } },
  { id: 'gloss-coated', label: 'Glossy UV', override: { roughness: 0.22, metalness: 0.02, clearcoat: 0.72, transmission: 0, opacity: 1 } },
  { id: 'brushed-metal', label: 'Brushed Metal', override: { roughness: 0.28, metalness: 0.92, clearcoat: 0.15, transmission: 0, opacity: 1 } },
  { id: 'gold-foil', label: 'Gold Foil', override: { color: '#eab308', roughness: 0.2, metalness: 0.96, clearcoat: 0.25, transmission: 0, opacity: 1 } },
  { id: 'clear-glass', label: 'Clear Glass', override: { color: '#f4fbff', roughness: 0.06, metalness: 0.0, transmission: 0.92, ior: 1.52, clearcoat: 0.5, opacity: 1 } },
  { id: 'frosted-plastic', label: 'Frosted', override: { color: '#f8fafc', roughness: 0.42, metalness: 0.0, transmission: 0.52, ior: 1.46, clearcoat: 0.15, opacity: 0.92 } },
  { id: 'linen-cloth', label: 'Linen / Leather', override: { roughness: 0.78, metalness: 0.02, clearcoat: 0.05, transmission: 0, opacity: 1 } },
  {
    id: 'anti-glare-screen',
    label: 'Anti-Glare Screen',
    override: { screenCoating: 'anti-glare', emissiveScreen: true, emissiveIntensity: 0.55 },
  },
  {
    id: 'matte-paper-screen',
    label: 'Matte Frosted Screen',
    override: { screenCoating: 'matte-paper', emissiveScreen: true, emissiveIntensity: 0.52 },
  },
];

export type MaterialSlotPath =
  | 'book.frontCover'
  | 'book.backCover'
  | 'book.spine'
  | 'book.wrapCover'
  | 'book.dustJacket'
  | 'book.page1'
  | 'book.page2'
  | 'book.stepbackFront'
  | 'book.leaves'
  | 'cartonOuter'
  | 'pouchFront'
  | 'pouchBack'
  | 'toteFront'
  | 'toteBack'
  | 'toteBody'
  | 'toteStrap'
  | 'badgeFront'
  | 'badgeMetal'
  | 'tubeLabel'
  | 'canLabel'
  | 'conicalLabel'
  | 'paperSheetFront'
  | 'paperSheetBack'
  | 'galleryCanvas'
  | 'brochureFront'
  | 'brochureBack'
  | 'easelFront'
  | 'discLabel'
  | 'coffeeCup'
  | 'deviceScreen'
  | 'phoneScreen'
  | 'deviceBody'
  | 'cadCeramic'
  | 'cadBrass'
  | 'woodPallet'
  | 'foilSilver'
  | 'pillA'
  | 'pillB'
  | 'primitivePrimary'
  | 'primitiveSecondary';

export interface ArtworkSlotDef {
  key: string;
  label: string;
  hint: string;
  materialPath: MaterialSlotPath;
  /** Default substrate background color under transparent PNG cutouts */
  substrateHex: string;
  /** Optional param patches auto-applied when the user uploads into this slot (e.g. wrapCover / showDustJacket) */
  autoEnableParams?: ParamMap;
}

export function getArtworkSlotsForModel(
  modelId: string,
  params: ParamMap,
  embeddedModel?: EmbeddedModelPayload,
): ArtworkSlotDef[] {
  if (modelId === 'embedded-model') {
    const names = embeddedModel?.materialNames ?? [];
    if (names.length === 0) return [];
    return names.map((label, idx) => ({
      key: `emb_${idx}`,
      label: `${label} (导入网格材质 #${idx + 1})`,
      hint: 'Custom texture & full PBR material override for this imported sub-mesh',
      materialPath: 'cadCeramic',
      substrateHex: '#ffffff',
    }));
  }

  if (modelId.startsWith('light-')) {
    return [];
  }

  if (modelId === 'tote-bag' || modelId === 'tote-bag-flat') {
    const fabKey = String(params.fabricColor ?? 'natural');
    const subHex = (TOTE_FABRIC_COLORS[fabKey] ?? TOTE_FABRIC_COLORS.natural).css;
    return [
      {
        key: 'toteFront',
        label: 'Front Print (帆布袋正面印花)',
        hint: 'Screen print / graphic on the front canvas face (transparent PNG blends cleanly onto canvas color)',
        materialPath: 'toteFront',
        substrateHex: subHex,
      },
      {
        key: 'toteBack',
        label: 'Back Print (帆布袋背面 · 默认空白)',
        hint: 'Independent back canvas panel (blank by default, zero front bleed-through)',
        materialPath: 'toteBack',
        substrateHex: subHex,
      },
      {
        key: 'toteStrap',
        label: 'Webbing Straps (棉织带提手)',
        hint: 'Override woven cotton strap material & PBR finish',
        materialPath: 'toteStrap',
        substrateHex: subHex,
      },
    ];
  }

  if (modelId === 'pin-badge') {
    return [
      {
        key: 'badgeFront',
        label: 'Badge Artwork (徽章正面圆形图案)',
        hint: 'Circular 1:1 artwork mapped cleanly onto the domed / enamel badge face',
        materialPath: 'badgeFront',
        substrateHex: '#1a3260',
      },
      {
        key: 'badgeMetal',
        label: 'Metal Rim & Hardware (金属包边与背面配件)',
        hint: 'Fine-tune rim, crimped shell, safety pin, magnet puck, or butterfly clutch metal PBR',
        materialPath: 'badgeMetal',
        substrateHex: '#dde3eb',
      },
    ];
  }

  if (modelId === 'paper-sheet') {
    return [
      {
        key: 'paperFront',
        label: 'Front Face (纸张正面)',
        hint: 'Front printed artwork (never bleeds through to the back face)',
        materialPath: 'paperSheetFront',
        substrateHex: '#faf7f0',
      },
      {
        key: 'paperBack',
        label: 'Back Face (纸张背面 · 默认空白)',
        hint: 'Blank matte paper by default — upload optional back-side artwork anytime',
        materialPath: 'paperSheetBack',
        substrateHex: '#f6f4ef',
      },
    ];
  }

  if (modelId.startsWith('book-')) {
    const isHardCover = modelId === 'book-hardcover';
    const isMagazine = modelId === 'book-magazine';
    const isStepback = modelId === 'book-stepback';
    const slots: ArtworkSlotDef[] = [
      {
        key: 'frontCover',
        label: 'Front Cover (封面正面)',
        hint: 'Single front cover artwork (auto-switches off Wrap Cover)',
        materialPath: 'book.frontCover',
        substrateHex: '#f7f4ee',
        autoEnableParams: { wrapCover: false },
      },
      ...(!isMagazine
        ? [
            {
              key: 'spine',
              label: 'Spine (书脊)',
              hint: 'Vertical spine strip artwork',
              materialPath: 'book.spine' as MaterialSlotPath,
              substrateHex: '#f7f4ee',
              autoEnableParams: { wrapCover: false },
            },
          ]
        : []),
      {
        key: 'backCover',
        label: 'Back Cover (封底)',
        hint: 'Single back cover artwork',
        materialPath: 'book.backCover',
        substrateHex: '#f7f4ee',
        autoEnableParams: { wrapCover: false },
      },
      {
        key: 'wrapCover',
        label: isMagazine ? 'Full Spread Cover (连体封面 Back+Front)' : 'Full Wrap Cover (连体封面 Back+Spine+Front)',
        hint: 'Continuous unfolded cover spread (auto-enables Wrap Cover UV)',
        materialPath: 'book.wrapCover',
        substrateHex: '#f7f4ee',
        autoEnableParams: { wrapCover: true },
      },
      ...(isStepback
        ? [
            {
              key: 'stepbackFront',
              label: 'Stepback Inner Plate (错层内封底图)',
              hint: 'Exposed artwork plate revealed beside the trimmed front cover',
              materialPath: 'book.stepbackFront' as MaterialSlotPath,
              substrateHex: '#f7f4ee',
            },
          ]
        : []),
      {
        key: 'page1',
        label: 'Left Spread Page (左内页 Page 1)',
        hint: 'Visible left page artwork on open spreads',
        materialPath: 'book.page1',
        substrateHex: '#faf7f0',
      },
      {
        key: 'page2',
        label: 'Right Spread Page (右内页 Page 2)',
        hint: 'Visible right page artwork on open spreads',
        materialPath: 'book.page2',
        substrateHex: '#faf7f0',
      },
      ...(isHardCover
        ? [
            {
              key: 'dustJacket',
              label: 'Dust Jacket (护封展开图)',
              hint: 'Full dust jacket artwork (auto-enables Show Dust Jacket)',
              materialPath: 'book.dustJacket' as MaterialSlotPath,
              substrateHex: '#f7f4ee',
              autoEnableParams: { showDustJacket: true },
            },
          ]
        : []),
      {
        key: 'leaves',
        label: 'Page Block Edges (书口图案/刷边)',
        hint: 'Sprayed-edge or fore-edge artwork strip',
        materialPath: 'book.leaves',
        substrateHex: '#efe8da',
      },
    ];
    return slots;
  }

  switch (modelId) {
    case 'dieline-box':
    case 'rounded-box':
    case 'sliding-box':
    case 'tagged-box':
      return [
        {
          key: 'cartonOuter',
          label: 'Outer Box Surface (外盒印刷图)',
          hint: 'Applied across the outer carton panels',
          materialPath: 'cartonOuter',
          substrateHex: '#f5f2eb',
        },
      ];
    case 'flexible-pouch':
      return [
        {
          key: 'pouchFront',
          label: 'Pouch Front Artwork (袋身正面)',
          hint: 'Front printed flexible laminate film',
          materialPath: 'pouchFront',
          substrateHex: '#ffffff',
        },
        {
          key: 'pouchBack',
          label: 'Pouch Back Artwork (袋身背面)',
          hint: 'Back printed flexible laminate film',
          materialPath: 'pouchBack',
          substrateHex: '#ffffff',
        },
      ];
    case 'paper-bag':
      return [
        {
          key: 'bagFront',
          label: 'Bag Front Artwork (纸袋正面贴图)',
          hint: 'Printed artwork panel flush on the slanted front wall',
          materialPath: 'book.frontCover',
          substrateHex: '#f5efe6',
        },
      ];
    case 'pharma-tube':
    case 'pharma-bottle':
    case 'pharma-creme-jar':
      return [
        {
          key: 'tubeLabel',
          label: modelId === 'pharma-tube' ? 'Tube Body Artwork (软管管身贴图)' : 'Wrap Label Artwork (瓶罐环绕标签)',
          hint: 'Cylindrical / perimeter-conserved wrap artwork',
          materialPath: 'tubeLabel',
          substrateHex: '#f7f5f0',
          ...(modelId === 'pharma-bottle' ? { autoEnableParams: { showLabel: true } } : {}),
        },
      ];
    case 'food-conical-label':
    case 'food-yogurt-pack':
    case 'food-bucket':
      return [
        {
          key: 'conicalLabel',
          label:
            modelId === 'food-conical-label'
              ? 'Conical Label Graphic (锥面贴标图)'
              : modelId === 'food-bucket'
                ? 'Bucket Wrap Label (桶身标签)'
                : 'Cup Band Label (联杯围标)',
          hint: 'Distortion-free frustum / tapered wrap graphic',
          materialPath: 'conicalLabel',
          substrateHex: '#ffffff',
        },
      ];
    case 'food-beverage-can':
      return [
        {
          key: 'canLabel',
          label: 'Can Body Artwork (易拉罐罐身贴图)',
          hint: '360° cylindrical aluminum wrap label',
          materialPath: 'canLabel',
          substrateHex: '#ffffff',
        },
      ];
    case 'cad-shrink-wrap':
      if (params.payload === 'twin-boxes') {
        return [
          {
            key: 'cartonOuter',
            label: 'Wrapped Carton Artwork (盒面贴图)',
            hint: 'Outer graphic on the wrapped twin cartons',
            materialPath: 'cartonOuter',
            substrateHex: '#f5f2eb',
          },
        ];
      }
      if (params.payload === 'six-pack') {
        return [
          {
            key: 'canLabel',
            label: 'Wrapped Can Artwork (易拉罐贴图)',
            hint: 'Label wrapped around the 6-pack cans',
            materialPath: 'canLabel',
            substrateHex: '#ffffff',
          },
        ];
      }
      return [];
    case 'stationery-canvas':
      return [
        {
          key: 'galleryCanvas',
          label: 'Gallery Wrap Artwork (画框全幅画面)',
          hint: 'Wraps smoothly around all 4 rounded edges via W+2T+(π-4)r',
          materialPath: 'galleryCanvas',
          substrateHex: '#f7f5f0',
        },
      ];
    case 'stationery-binder':
      return [
        {
          key: 'frontCover',
          label: 'Binder Front Cover (装订本封面)',
          hint: 'Front cover graphic',
          materialPath: 'book.frontCover',
          substrateHex: '#f7f4ee',
          autoEnableParams: { showCover: true },
        },
        {
          key: 'page2',
          label: 'Top Page Artwork (首张内页)',
          hint: 'Printed top sheet under front cover',
          materialPath: 'book.page2',
          substrateHex: '#faf7f0',
        },
      ];
    case 'stationery-booklet':
      return [
        {
          key: 'brochureFront',
          label: 'Brochure Front Panels (折页正面)',
          hint: 'Outer / front folded brochure design',
          materialPath: 'brochureFront',
          substrateHex: '#ffffff',
        },
        {
          key: 'brochureBack',
          label: 'Brochure Back Panels (折页背面)',
          hint: 'Inner / back folded brochure design',
          materialPath: 'brochureBack',
          substrateHex: '#ffffff',
        },
      ];
    case 'stationery-easel':
      return [
        {
          key: 'easelFront',
          label: 'Display Board Poster (展板海报画面)',
          hint: 'Front printed poster mounted on the easel stand',
          materialPath: 'easelFront',
          substrateHex: '#ffffff',
        },
      ];
    case 'stationery-cards':
      return [
        {
          key: 'frontCover',
          label: 'Card Front Artwork (卡片主面)',
          hint: 'Primary printed card face',
          materialPath: 'book.frontCover',
          substrateHex: '#ffffff',
        },
        {
          key: 'page2',
          label: 'Card Alternate Face (卡片副面)',
          hint: 'Alternating card graphic in fan layout',
          materialPath: 'book.page2',
          substrateHex: '#ffffff',
        },
      ];
    case 'media-disc-box':
      return [
        {
          key: 'frontCover',
          label: 'Case Sleeve Cover (光盘盒封面)',
          hint: 'Printed front insert sleeve',
          materialPath: 'book.frontCover',
          substrateHex: '#ffffff',
        },
        {
          key: 'discLabel',
          label: 'Optical Disc Face (光盘盘面贴图)',
          hint: 'Circular disc top print',
          materialPath: 'discLabel',
          substrateHex: '#ffffff',
          autoEnableParams: { showDisc: true },
        },
        {
          key: 'page2',
          label: 'Inner Booklet Page (盒内小册子)',
          hint: 'Printed booklet clipped inside lid',
          materialPath: 'book.page2',
          substrateHex: '#faf7f0',
          autoEnableParams: { showInsert: true },
        },
      ];
    case 'media-mug-cup':
      return params.vesselType === 'tea-mug'
        ? [
            {
              key: 'canLabel',
              label: 'Ceramic Mug Print (马克杯印花)',
              hint: 'Sublimation wrap print around the mug exterior',
              materialPath: 'canLabel',
              substrateHex: '#f4f1ea',
            },
          ]
        : [
            {
              key: 'coffeeCup',
              label: 'Coffee Cup Sleeve (咖啡杯围标)',
              hint: 'Conical printed sleeve around the paper cup',
              materialPath: 'coffeeCup',
              substrateHex: '#f7f5f0',
            },
          ];
    case 'device-phone':
      return [
        {
          key: 'phoneScreen',
          label: 'Phone Screen UI (手机屏幕画面)',
          hint: 'Portrait or landscape mobile app UI / wallpaper (auto-emissive OLED)',
          materialPath: 'phoneScreen',
          substrateHex: '#0b1120',
        },
        {
          key: 'deviceBody',
          label: 'Metal Frame & Finish (机身金属材质)',
          hint: 'Override CNC titanium / aluminum chassis color, metalness & roughness',
          materialPath: 'deviceBody',
          substrateHex: '#c8c2b8',
        },
      ];
    case 'device-tablet':
      return [
        {
          key: 'deviceScreen',
          label: 'Tablet Display UI (平板屏幕画面)',
          hint: 'High-resolution tablet app UI or wallpaper (auto-emissive display)',
          materialPath: 'deviceScreen',
          substrateHex: '#0b1120',
        },
        {
          key: 'deviceBody',
          label: 'Aluminum Unibody (平板铝合金机身)',
          hint: 'Override unibody aluminum color, metalness & roughness',
          materialPath: 'deviceBody',
          substrateHex: '#2a2e36',
        },
      ];
    case 'device-laptop':
      return [
        {
          key: 'deviceScreen',
          label: 'Laptop Screen UI (笔记本屏幕画面)',
          hint: '16:10 desktop web app, SaaS dashboard or wallpaper (auto-emissive)',
          materialPath: 'deviceScreen',
          substrateHex: '#0b1120',
        },
        {
          key: 'deviceBody',
          label: 'Laptop Aluminum Chassis (笔记本机身材质)',
          hint: 'Override CNC aluminum deck & lid color, metalness & roughness',
          materialPath: 'deviceBody',
          substrateHex: '#dde2e9',
        },
      ];
    case 'device-monitor':
      return [
        {
          key: 'deviceScreen',
          label: 'Monitor Display UI (显示器屏幕画面)',
          hint: 'Widescreen / ultrawide desktop UI or presentation slide (auto-emissive)',
          materialPath: 'deviceScreen',
          substrateHex: '#0b1120',
        },
        {
          key: 'deviceBody',
          label: 'Display Chassis & Stand (显示器机身与支架)',
          hint: 'Override machined aluminum shell & L-stand color and PBR finish',
          materialPath: 'deviceBody',
          substrateHex: '#dde2e9',
        },
      ];
    case 'media-device':
      return params.deviceType !== 'usb'
        ? [
            {
              key: 'deviceScreen',
              label: 'Screen UI / Wallpaper (设备屏幕画面)',
              hint: 'Displayed on monitor, smartphone, or tablet screen',
              materialPath: 'deviceScreen',
              substrateHex: '#0f172a',
            },
          ]
        : [];
    case 'pharma-pills':
      return [
        {
          key: 'foilSilver',
          label: 'Aluminum Foil Backing (铝箔背板)',
          hint: 'Metallic foil card surface texture / finish',
          materialPath: 'foilSilver',
          substrateHex: '#d5dce4',
        },
        {
          key: 'pillA',
          label: 'Capsule Color A (胶囊主色)',
          hint: 'Primary capsule / tablet color & roughness',
          materialPath: 'pillA',
          substrateHex: '#dc2626',
        },
        {
          key: 'pillB',
          label: 'Capsule Color B (胶囊副色)',
          hint: 'Secondary capsule / tablet color & roughness',
          materialPath: 'pillB',
          substrateHex: '#f8fafc',
        },
      ];
    case 'food-pallet':
      return [
        {
          key: 'woodPallet',
          label: 'Pallet Timber Texture (木托盘木纹)',
          hint: 'Wood grain texture & surface finish',
          materialPath: 'woodPallet',
          substrateHex: '#b99362',
        },
      ];
    case 'cad-lathe':
    case 'cad-loft':
      return [
        {
          key: 'cadCeramic',
          label: 'Main Vessel / Loft Surface (主体陶瓷/材质)',
          hint: 'Primary ceramic / loft surface texture & finish',
          materialPath: 'cadCeramic',
          substrateHex: '#e8e2d5',
        },
        {
          key: 'cadBrass',
          label: 'Accent / Cap / Cutaway Metal (金属/剖面)',
          hint: 'Secondary brass / metallic cap surface',
          materialPath: 'cadBrass',
          substrateHex: '#d4a853',
        },
      ];
    case 'cad-extrude':
    case 'cad-text3d':
      return [
        {
          key: 'cadBrass',
          label: modelId === 'cad-text3d' ? '3D Text Material (立体文字材质)' : 'Extruded Emblem Material (挤出徽章材质)',
          hint: 'Primary metallic / painted / glossy surface finish',
          materialPath: 'cadBrass',
          substrateHex: '#d4a853',
        },
      ];
    case 'cad-solid-occt':
      return [
        {
          key: 'cadCeramic',
          label: 'Solid Body Material (实体主体材质)',
          hint: 'Primary solid housing / enclosure finish',
          materialPath: 'cadCeramic',
          substrateHex: '#e2e8f0',
        },
        {
          key: 'cadBrass',
          label: 'Hardware / Bore Trim (金属内衬/细节)',
          hint: 'Secondary machined flange or trim finish',
          materialPath: 'cadBrass',
          substrateHex: '#d4a853',
        },
      ];
    case 'pharma-vial':
      return [
        {
          key: 'tubeLabel',
          label: 'Vial Dosage Label (西林瓶标签)',
          hint: 'Wrap-around pharmaceutical label on vial glass wall',
          materialPath: 'tubeLabel',
          substrateHex: '#ffffff',
        },
        {
          key: 'cadBrass',
          label: 'Crimp Collar / Cap (铝盖/滴管盖)',
          hint: 'Metallic aluminum seal or cap finish',
          materialPath: 'cadBrass',
          substrateHex: '#d4a853',
        },
      ];
    case 'food-flat-label':
      return [
        {
          key: 'flatLabel',
          label: 'Sticker / Label Graphic (贴纸标签主图)',
          hint: 'Printed face of the die-cut adhesive sticker or label',
          materialPath: 'conicalLabel',
          substrateHex: '#ffffff',
        },
      ];
    case 'primitives-simple-shapes':
      if (params.shapeType === 'cylinder') {
        return [
          {
            key: 'conicalLabel',
            label: 'Cylinder Wrap Texture (圆柱表面贴图)',
            hint: 'Arc-length UV mapped across cylinder & double bevels',
            materialPath: 'conicalLabel',
            substrateHex: '#ffffff',
          },
        ];
      }
      if (params.shapeType === 'coil' || params.shapeType === 'torus') {
        return [
          {
            key: 'cadBrass',
            label: 'Metallic Surface (金属表面材质)',
            hint: 'Custom texture, tint, roughness & metalness',
            materialPath: 'cadBrass',
            substrateHex: '#d4a853',
          },
        ];
      }
      if (params.shapeType === 'plane') {
        return [
          {
            key: 'cadCeramic',
            label: 'Backdrop Plane Surface (背景板贴图)',
            hint: 'Custom studio sweep texture & matte finish',
            materialPath: 'cadCeramic',
            substrateHex: '#e8e2d5',
          },
        ];
      }
      return [
        {
          key: 'primitivePrimary',
          label: 'Primary Shape Material (几何体表面贴图)',
          hint: 'Custom surface texture, color, roughness & metalness',
          materialPath: 'primitivePrimary',
          substrateHex: '#38bdf8',
        },
      ];
    default:
      return [];
  }
}

/** LRU-like cache of GPU-ready textures keyed by normalized dataUrl (zero re-upload during 60fps slider scrubs!) */
const textureCache = new Map<string, THREE.Texture>();

function createConfiguredCanvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.flipY = true;
  tex.needsUpdate = true;
  return tex;
}

function storeTextureInCache(dataUrl: string, tex: THREE.Texture): void {
  if (textureCache.size >= 48) {
    const oldestKey = textureCache.keys().next().value;
    if (oldestKey && oldestKey !== dataUrl) {
      textureCache.get(oldestKey)?.dispose();
      textureCache.delete(oldestKey);
    }
  }
  textureCache.set(dataUrl, tex);
}

/** Decode any local image File (PNG/JPG/WebP/SVG/BMP) into a normalized 2048px-capped PNG dataUrl + dimensions and pre-populate GPU CanvasTexture synchronously! */
export function loadArtworkFile(file: File, substrateHex = '#ffffff'): Promise<ItemArtworkEntry> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Failed to read image file: ${file.name}`));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const natW = Math.max(1, img.naturalWidth || img.width || 512);
        const natH = Math.max(1, img.naturalHeight || img.height || 512);
        const maxDim = 2048;
        const scale = Math.min(1, maxDim / Math.max(natW, natH));
        const outW = Math.max(1, Math.round(natW * scale));
        const outH = Math.max(1, Math.round(natH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d')!;
        // Fill substrate under transparent PNG areas so logos never render on black voids!
        ctx.fillStyle = substrateHex;
        ctx.fillRect(0, 0, outW, outH);
        ctx.drawImage(img, 0, 0, outW, outH);

        const normalizedDataUrl = canvas.toDataURL('image/png');
        // Pre-cache the full-resolution CanvasTexture synchronously so WebGL2 NEVER binds a 4x4 placeholder!
        if (!textureCache.has(normalizedDataUrl)) {
          storeTextureInCache(normalizedDataUrl, createConfiguredCanvasTexture(canvas));
        }

        resolve({
          dataUrl: normalizedDataUrl,
          filename: file.name,
          width: natW,
          height: natH,
        });
      };
      img.onerror = () => reject(new Error(`Unsupported or corrupted image file: ${file.name}`));
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

/** Pre-decode a saved dataUrl (e.g. from .openmockup.json) into a full-resolution CanvasTexture before mounting the scene */
export function preloadArtworkTexture(dataUrl: string): Promise<THREE.Texture> {
  const cached = textureCache.get(dataUrl);
  if (cached && cached.image) return Promise.resolve(cached);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = Math.max(1, img.naturalWidth || img.width || 512);
      const h = Math.max(1, img.naturalHeight || img.height || 512);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, w, h);
      const tex = createConfiguredCanvasTexture(canvas);
      storeTextureInCache(dataUrl, tex);
      resolve(tex);
    };
    img.onerror = () => {
      const fallback = new THREE.Texture();
      resolve(fallback);
    };
    img.src = dataUrl;
  });
}

export function getOrCreateArtworkTexture(dataUrl: string, onLoaded?: () => void): THREE.Texture {
  const cached = textureCache.get(dataUrl);
  if (cached) return cached;

  // NEVER bind a 4x4 dummy canvas (WebGL2 texStorage2D makes 4x4 immutable and breaks resizing!).
  // Leave image unset until the full-resolution canvas is ready, then assign tex.image once.
  const tex = new THREE.Texture();
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.flipY = true;
  storeTextureInCache(dataUrl, tex);

  const img = new Image();
  img.onload = () => {
    const w = Math.max(1, img.naturalWidth || img.width || 512);
    const h = Math.max(1, img.naturalHeight || img.height || 512);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, w, h);
    tex.image = canvas;
    tex.needsUpdate = true;
    onLoaded?.();
  };
  img.src = dataUrl;
  return tex;
}

export function getBaseSlotPbrDefaults(
  base: StudioMaterialLibrary,
  slot: ArtworkSlotDef,
): { color: string; roughness: number; metalness: number } {
  let mat: THREE.MeshStandardMaterial;
  if (slot.materialPath.startsWith('book.')) {
    const subKey = slot.materialPath.slice(5) as keyof BookMaterialSet;
    mat = base.book[subKey];
  } else {
    const topKey = slot.materialPath as Exclude<MaterialSlotPath, `book.${string}`>;
    mat = base[topKey];
  }
  return {
    color: `#${mat.color.getHexString()}`,
    roughness: Number(mat.roughness.toFixed(2)),
    metalness: Number(mat.metalness.toFixed(2)),
  };
}

function applyUvTransform(tex: THREE.Texture, ov?: SlotMaterialOverride): THREE.Texture {
  if (!ov) return tex;
  const offX = ov.uvOffsetX ?? 0;
  const offY = ov.uvOffsetY ?? 0;
  const scX = ov.uvScaleX ?? 1;
  const scY = ov.uvScaleY ?? 1;
  const rotDeg = ov.uvRotation ?? 0;
  const rep = Boolean(ov.uvRepeat);
  const hasUvEdit =
    Math.abs(offX) > 1e-4 ||
    Math.abs(offY) > 1e-4 ||
    Math.abs(scX - 1) > 1e-4 ||
    Math.abs(scY - 1) > 1e-4 ||
    Math.abs(rotDeg) > 1e-4 ||
    rep;
  if (!hasUvEdit) return tex;

  // Clone lightweight texture handle sharing the exact same canvas/image so cache isn't mutated!
  const t = tex.clone();
  t.center.set(0.5, 0.5);
  t.offset.set(offX, offY);
  t.repeat.set(Math.max(0.05, scX), Math.max(0.05, scY));
  t.rotation = THREE.MathUtils.degToRad(rotDeg);
  t.wrapS = rep ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = rep ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

/**
 * Clone any MeshStandardMaterial and apply custom albedo map, bump map, UV crop/transform,
 * and full PBR material channels (color, roughness, metalness, clearcoat, transmission, IOR, opacity).
 */
export function applyMaterialOverrideToStandard(
  src: THREE.MeshStandardMaterial,
  entry?: ItemArtworkEntry,
  ov?: SlotMaterialOverride,
  onTextureReady?: () => void,
): THREE.MeshStandardMaterial {
  const hasScreenCoating = Boolean(ov?.screenCoating && ov.screenCoating !== 'default');
  const needsPhysical =
    hasScreenCoating ||
    (ov?.transmission !== undefined && ov.transmission > 0.005) ||
    (ov?.clearcoat !== undefined && ov.clearcoat > 0.005) ||
    (ov?.ior !== undefined && Math.abs(ov.ior - 1.5) > 0.01);

  let mat: THREE.MeshStandardMaterial;
  if (needsPhysical && !(src instanceof THREE.MeshPhysicalMaterial)) {
    const phys = new THREE.MeshPhysicalMaterial({
      color: src.color.clone(),
      map: src.map,
      roughness: src.roughness,
      roughnessMap: src.roughnessMap,
      metalness: src.metalness,
      bumpMap: src.bumpMap,
      bumpScale: src.bumpScale,
      normalMap: src.normalMap,
      normalScale: src.normalScale.clone(),
      side: src.side,
      transparent: src.transparent,
      opacity: src.opacity,
      envMapIntensity: src.envMapIntensity,
      emissive: src.emissive.clone(),
      emissiveMap: src.emissiveMap,
      emissiveIntensity: src.emissiveIntensity,
    });
    phys.name = src.name;
    mat = phys;
  } else {
    mat = src.clone();
  }

  if (entry?.dataUrl) {
    const baseTex = getOrCreateArtworkTexture(entry.dataUrl, onTextureReady);
    const transformed = applyUvTransform(baseTex, ov);
    mat.map = transformed;
    if (mat.emissiveMap) {
      mat.emissiveMap = transformed;
    }
    mat.color.setHex(0xffffff);
    mat.userData = { ...mat.userData, isCustomArtwork: true };
  } else if (mat.map && ov) {
    const transformed = applyUvTransform(mat.map, ov);
    mat.map = transformed;
    if (mat.emissiveMap) {
      mat.emissiveMap = transformed;
    }
  }

  if (
    ov &&
    (ov.color !== undefined ||
      ov.roughness !== undefined ||
      ov.metalness !== undefined ||
      ov.clearcoat !== undefined ||
      hasScreenCoating ||
      ov.emissiveScreen !== undefined)
  ) {
    mat.userData = { ...mat.userData, isCustomPbr: true };
  }

  if (ov?.color) {
    mat.color.set(ov.color);
  }
  if (ov?.roughness !== undefined) {
    mat.roughness = ov.roughness;
  }
  if (ov?.metalness !== undefined) {
    mat.metalness = ov.metalness;
  }
  if (ov?.bumpDataUrl) {
    const bTex = getOrCreateArtworkTexture(ov.bumpDataUrl, onTextureReady);
    mat.bumpMap = applyUvTransform(bTex, ov);
    mat.bumpScale = ov.bumpScale ?? 0.06;
  } else if (ov?.bumpScale !== undefined && mat.bumpMap) {
    mat.bumpScale = ov.bumpScale;
  }
  if (ov?.opacity !== undefined) {
    mat.opacity = Math.max(0.05, Math.min(1, ov.opacity));
    mat.transparent = mat.opacity < 0.995 || (ov.transmission ?? 0) > 0.005;
  }
  if (mat instanceof THREE.MeshPhysicalMaterial) {
    if (ov?.clearcoat !== undefined) {
      mat.clearcoat = Math.max(0, Math.min(1, ov.clearcoat));
      mat.clearcoatRoughness = Math.max(0.04, (ov.roughness ?? mat.roughness) * 0.45);
    }
    if (ov?.transmission !== undefined) {
      mat.transmission = Math.max(0, Math.min(1, ov.transmission));
      if (mat.transmission > 0.005) {
        mat.thickness = 1.4;
        mat.transparent = true;
      }
    }
    if (ov?.ior !== undefined) {
      mat.ior = Math.max(1.0, Math.min(2.4, ov.ior));
    }

    // Physical Screen Coating override (works uniformly on imported .glb/.fbx/.obj screens AND built-in devices!)
    if (ov?.screenCoating === 'matte-paper') {
      mat.roughness = 0.8;
      mat.metalness = 0.0;
      mat.clearcoat = 0.0;
      mat.clearcoatRoughness = 0.85;
      mat.reflectivity = 0.08;
      mat.sheen = 0.48;
      mat.sheenRoughness = 0.72;
      mat.sheenColor = new THREE.Color(0xe6edf6);
      mat.envMapIntensity = 0.42;
      mat.normalMap = getAntiGlareNormalTex();
      mat.normalScale = new THREE.Vector2(0.32, 0.32);
    } else if (ov?.screenCoating === 'anti-glare') {
      mat.roughness = 0.42;
      mat.metalness = 0.01;
      mat.clearcoat = 0.1;
      mat.clearcoatRoughness = 0.52;
      mat.reflectivity = 0.28;
      mat.sheen = 0.18;
      mat.sheenRoughness = 0.55;
      mat.sheenColor = new THREE.Color(0xdbe6f2);
      mat.envMapIntensity = 0.62;
      mat.normalMap = getAntiGlareNormalTex();
      mat.normalScale = new THREE.Vector2(0.15, 0.15);
    } else if (ov?.screenCoating === 'glossy') {
      mat.roughness = 0.04;
      mat.metalness = 0.04;
      mat.clearcoat = 0.96;
      mat.clearcoatRoughness = 0.025;
      mat.reflectivity = 0.98;
      mat.sheen = 0.0;
      mat.envMapIntensity = 1.65;
      mat.normalMap = src.normalMap;
    }
  }

  // Self-emissive display toggle so imported .glb/.fbx/.obj screens stay bright & crisp under studio lighting
  if (ov?.emissiveScreen === true) {
    mat.emissive.setHex(0xffffff);
    if (mat.map) {
      mat.emissiveMap = mat.map;
    }
    mat.emissiveIntensity = THREE.MathUtils.clamp(ov.emissiveIntensity ?? 0.55, 0, 1.8);
  } else if (ov?.emissiveScreen === false) {
    mat.emissive.setHex(0x000000);
    mat.emissiveMap = null;
    mat.emissiveIntensity = 0;
  } else if (ov?.emissiveIntensity !== undefined && mat.emissiveMap) {
    mat.emissiveIntensity = THREE.MathUtils.clamp(ov.emissiveIntensity, 0, 1.8);
  }
  mat.needsUpdate = true;
  return mat;
}

/**
 * Create a lightweight per-item shallow overlay of StudioMaterialLibrary so custom textures
 * AND per-slot PBR material overrides affect ONLY this item (zero cross-item bleeding!)
 * and return all cloned materials for clean GPU disposal.
 */
export function buildItemMaterialOverlay(
  base: StudioMaterialLibrary,
  modelId: string,
  params: ParamMap,
  artworks: Record<string, ItemArtworkEntry>,
  materialOverrides: Record<string, SlotMaterialOverride> = {},
  onTextureReady?: () => void,
): { materials: StudioMaterialLibrary; disposables: THREE.Material[] } {
  const activeSlotKeys = new Set([...Object.keys(artworks), ...Object.keys(materialOverrides)]);
  if (activeSlotKeys.size === 0) {
    return { materials: base, disposables: [] };
  }

  const slots = getArtworkSlotsForModel(modelId, params);
  const slotByKey = new Map(slots.map((s) => [s.key, s]));
  const disposables: THREE.Material[] = [];

  let bookCopy: BookMaterialSet | null = null;
  const overlay: StudioMaterialLibrary = { ...base };

  const cloneCustomized = (
    src: THREE.MeshStandardMaterial,
    entry?: ItemArtworkEntry,
    ov?: SlotMaterialOverride,
  ): THREE.MeshStandardMaterial => {
    const cloned = applyMaterialOverrideToStandard(src, entry, ov, onTextureReady);
    disposables.push(cloned);
    return cloned;
  };

  for (const slotKey of activeSlotKeys) {
    const def = slotByKey.get(slotKey);
    if (!def) continue;
    const entry = artworks[slotKey];
    const ov = materialOverrides[slotKey];
    if (!entry?.dataUrl && !ov) continue;

    if (def.materialPath.startsWith('book.')) {
      const subKey = def.materialPath.slice(5) as keyof BookMaterialSet;
      if (!bookCopy) {
        bookCopy = { ...base.book };
        overlay.book = bookCopy;
      }
      bookCopy[subKey] = cloneCustomized(base.book[subKey], entry, ov);
    } else {
      const topKey = def.materialPath as Exclude<MaterialSlotPath, `book.${string}`>;
      (overlay as unknown as Record<string, THREE.MeshStandardMaterial>)[topKey] = cloneCustomized(
        base[topKey],
        entry,
        ov,
      );
    }
  }

  return { materials: overlay, disposables };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function roundStep(v: number, step: number): number {
  return Number((Math.round(v / step) * step).toFixed(4));
}

/**
 * Automatic `fitToImages` aspect-ratio solver for all printable models.
 * Reads natural pixel dimensions of uploaded artwork slots and computes clean physical cm dimensions
 * matching image aspect ratios without distortion.
 */
export function computeFitToImagesParams(
  modelId: string,
  params: ParamMap,
  artworks: Record<string, ItemArtworkEntry>,
): { nextParams: ParamMap; summary: string; quickAction?: string } | null {
  const entries = Object.entries(artworks);
  if (entries.length === 0) return null;

  const next: ParamMap = { ...params };
  const changes: string[] = [];
  let quickAction: string | undefined;

  if (modelId.startsWith('book-')) {
    const curW = Number(params.width ?? 15);
    const curH = Number(params.height ?? 22);
    const curT = Number(params.thickness ?? 2.4);
    const isWrap = Boolean(params.wrapCover);

    if (isWrap && artworks.wrapCover) {
      // Continuous wrap cover: S_c = 2*W + T (or 2*W for Magazine), aspect = S_c / H
      const img = artworks.wrapCover;
      const aspect = img.width / Math.max(1, img.height);
      const isMag = modelId === 'book-magazine';
      const targetSc = curH * aspect;
      const rawW = isMag ? targetSc * 0.5 : (targetSc - curT) * 0.5;
      if (rawW >= 6 && rawW <= 30) {
        const wNew = roundStep(clamp(rawW, 6, 30), 0.1);
        next.width = wNew;
        changes.push(`W=${wNew.toFixed(1)}cm`);
      } else {
        const hNew = roundStep(clamp((isMag ? 2 * curW : 2 * curW + curT) / aspect, 8, 36), 0.1);
        next.height = hNew;
        changes.push(`H=${hNew.toFixed(1)}cm`);
      }
    } else {
      // Front/Back/Page sets W:H aspect, optional Spine sets T
      const faceImg = artworks.frontCover ?? artworks.backCover ?? artworks.page1 ?? artworks.page2 ?? artworks.stepbackFront;
      let refH = curH;
      if (faceImg) {
        const aspect = faceImg.width / Math.max(1, faceImg.height);
        const rawW = curH * aspect;
        if (rawW >= 6 && rawW <= 30) {
          const wNew = roundStep(rawW, 0.1);
          next.width = wNew;
          changes.push(`W=${wNew.toFixed(1)}cm`);
        } else {
          refH = roundStep(clamp(curW / aspect, 8, 36), 0.1);
          next.height = refH;
          changes.push(`H=${refH.toFixed(1)}cm`);
        }
      }
      if (artworks.spine && modelId !== 'book-magazine') {
        const sp = artworks.spine;
        const spAspect = sp.width / Math.max(1, sp.height);
        const tNew = roundStep(clamp(refH * spAspect, 0.25, 8.0), 0.05);
        next.thickness = tNew;
        changes.push(`T=${tNew.toFixed(2)}cm`);
      }
    }

    if (artworks.dustJacket && modelId === 'book-hardcover') {
      const dj = artworks.dustJacket;
      const hUse = Number(next.height ?? curH);
      const djW = roundStep(clamp(hUse * (dj.width / Math.max(1, dj.height)), 34, 72), 0.5);
      next.dustJacketWidth = djW;
      changes.push(`DJ_W=${djW.toFixed(1)}cm`);
    }
  } else if ((modelId === 'tote-bag' || modelId === 'tote-bag-flat') && (artworks.toteFront || artworks.toteBack)) {
    const img = artworks.toteFront ?? artworks.toteBack;
    const aspect = img.width / Math.max(1, img.height);
    const curH = Number(params.height ?? 27.0);
    const wNew = roundStep(clamp(curH * aspect, 14, 46), 0.5);
    next.width = wNew;
    changes.push(`W=${wNew.toFixed(1)}cm`);
  } else if (modelId === 'paper-sheet' && (artworks.paperFront || artworks.paperBack)) {
    const img = artworks.paperFront ?? artworks.paperBack;
    const aspect = img.width / Math.max(1, img.height);
    const curH = Number(params.height ?? 29.7);
    const curW = Number(params.width ?? 21.0);
    const rawW = curH * aspect;
    if (rawW >= 6 && rawW <= 42) {
      const wNew = roundStep(rawW, 0.1);
      next.width = wNew;
      changes.push(`W=${wNew.toFixed(1)}cm`);
    } else {
      const hNew = roundStep(clamp(curW / aspect, 6, 45), 0.1);
      next.height = hNew;
      changes.push(`H=${hNew.toFixed(1)}cm`);
    }
  } else if (modelId === 'stationery-canvas' && artworks.galleryCanvas) {
    // Exact Gallery-Wrap Arc-Length Bleed Formula: U_span / V_span = imgW / imgH
    const img = artworks.galleryCanvas;
    const aspect = img.width / Math.max(1, img.height);
    const H = Number(params.height ?? 20);
    const T = Number(params.thickness ?? 3.4);
    const r = Number(params.edgeRadius ?? 0.45);
    const bleed = 2 * T + (Math.PI - 4) * r;
    const vSpan = H + bleed;
    const rawW = vSpan * aspect - bleed;
    if (rawW >= 10 && rawW <= 32) {
      const wNew = roundStep(rawW, 0.2);
      next.width = wNew;
      changes.push(`W=${wNew.toFixed(1)}cm`);
    } else {
      const W = Number(params.width ?? 20);
      const hNew = roundStep(clamp((W + bleed) / aspect - bleed, 10, 32), 0.2);
      next.height = hNew;
      changes.push(`H=${hNew.toFixed(1)}cm`);
    }
  } else if (modelId === 'food-conical-label' && artworks.conicalLabel) {
    const img = artworks.conicalLabel;
    const aspect = img.width / Math.max(1, img.height);
    const labH = Number(params.labelHeight ?? 7.2);
    const labW = roundStep(clamp(labH * aspect, 4, 36), 0.2);
    next.labelWidth = labW;
    changes.push(`LabelW=${labW.toFixed(1)}cm`);
  } else if ((modelId === 'flexible-pouch' || modelId === 'paper-bag') && (artworks.pouchFront || artworks.pouchBack || artworks.bagFront)) {
    const img = artworks.pouchFront ?? artworks.pouchBack ?? artworks.bagFront;
    const aspect = img.width / Math.max(1, img.height);
    const H = Number(params.height ?? 21);
    const wNew = roundStep(clamp(H * aspect, 8, 32), 0.2);
    next.width = wNew;
    changes.push(`W=${wNew.toFixed(1)}cm`);
  } else if (modelId === 'stationery-easel' && artworks.easelFront) {
    const aspect = artworks.easelFront.width / Math.max(1, artworks.easelFront.height);
    const H = Number(params.height ?? 25);
    const wNew = roundStep(clamp(H * aspect, 8, 32), 0.2);
    next.width = wNew;
    changes.push(`W=${wNew.toFixed(1)}cm`);
  } else if (modelId === 'stationery-cards' && (artworks.frontCover || artworks.page2)) {
    const img = artworks.frontCover ?? artworks.page2;
    const aspect = img.width / Math.max(1, img.height);
    const L = Number(params.height ?? 5.4);
    const wNew = roundStep(clamp(L * aspect, 5, 18), 0.1);
    next.width = wNew;
    changes.push(`W=${wNew.toFixed(1)}cm`);
  } else if (modelId === 'stationery-booklet' && (artworks.brochureFront || artworks.brochureBack)) {
    const img = artworks.brochureFront ?? artworks.brochureBack;
    const aspect = img.width / Math.max(1, img.height);
    const H = Number(params.height ?? 21);
    const pw = roundStep(clamp(H * aspect, 5, 16), 0.2);
    next.panelWidth = pw;
    changes.push(`PanelW=${pw.toFixed(1)}cm`);
  } else if (modelId === 'stationery-binder' && (artworks.frontCover || artworks.page2)) {
    const img = artworks.frontCover ?? artworks.page2;
    const aspect = img.width / Math.max(1, img.height);
    const H = Number(params.height ?? 21);
    const wNew = roundStep(clamp(H * aspect, 10, 24), 0.2);
    next.width = wNew;
    changes.push(`W=${wNew.toFixed(1)}cm`);
  } else if ((modelId === 'dieline-box' || modelId === 'rounded-box' || modelId === 'sliding-box' || modelId === 'tagged-box') && artworks.cartonOuter) {
    const aspect = artworks.cartonOuter.width / Math.max(1, artworks.cartonOuter.height);
    const H = Number(params.height ?? 16);
    if (modelId === 'dieline-box') {
      const lNew = roundStep(clamp(H * aspect, 4, 26), 0.2);
      next.length = lNew;
      changes.push(`L=${lNew.toFixed(1)}cm`);
    } else {
      const wNew = roundStep(clamp(H * aspect, 5, 30), 0.2);
      next.width = wNew;
      changes.push(`W=${wNew.toFixed(1)}cm`);
    }
  } else if (modelId === 'pharma-tube' && artworks.tubeLabel) {
    const aspect = artworks.tubeLabel.width / Math.max(1, artworks.tubeLabel.height);
    const D = Number(params.diameter ?? 4.2);
    const perim = Math.PI * D;
    const hNew = roundStep(clamp(perim / aspect, 6, 24), 0.2);
    next.height = hNew;
    changes.push(`H=${hNew.toFixed(1)}cm`);
  } else if ((modelId === 'pharma-bottle' || modelId === 'pharma-creme-jar' || modelId === 'pharma-vial') && artworks.tubeLabel) {
    const aspect = artworks.tubeLabel.width / Math.max(1, artworks.tubeLabel.height);
    const D = Number(params.diameter ?? (modelId === 'pharma-vial' ? 3.2 : 6.4));
    const arcW = modelId === 'pharma-creme-jar' ? Math.PI * D : Math.PI * D * 0.82;
    const labH = roundStep(clamp(arcW / aspect, 1.0, 14.0), 0.1);
    next.labelHeight = labH;
    changes.push(`LabelH=${labH.toFixed(1)}cm`);
  } else if (modelId === 'food-flat-label' && artworks.flatLabel) {
    const aspect = artworks.flatLabel.width / Math.max(1, artworks.flatLabel.height);
    const H = Number(params.height ?? 8.5);
    const wNew = roundStep(clamp(H * aspect, 3.0, 30.0), 0.1);
    next.width = wNew;
    changes.push(`W=${wNew.toFixed(1)}cm`);
  } else if (modelId === 'device-phone' && artworks.phoneScreen) {
    const img = artworks.phoneScreen;
    const aspect = img.width / Math.max(1, img.height);
    if (aspect > 1.15) {
      quickAction = 'orient:landscape';
      const curW = Number(params.width ?? 7.7);
      const hNew = roundStep(clamp(curW * aspect, 12.0, 19.5), 0.1);
      next.height = hNew;
      changes.push(`Landscape H=${hNew.toFixed(1)}cm`);
    } else {
      quickAction = 'orient:portrait';
      const curH = Number(params.height ?? 16.0);
      const wNew = roundStep(clamp(curH * aspect, 6.0, 10.0), 0.1);
      next.width = wNew;
      changes.push(`Portrait W=${wNew.toFixed(1)}cm`);
    }
  } else if (modelId === 'device-tablet' && artworks.deviceScreen) {
    const img = artworks.deviceScreen;
    const aspect = img.width / Math.max(1, img.height);
    if (aspect < 0.92) {
      quickAction = 'orient:portrait';
      const curH = Number(params.height ?? 17.8);
      const wNew = roundStep(clamp(curH / Math.max(0.4, aspect), 16.0, 33.0), 0.2);
      next.width = wNew;
      changes.push(`Portrait W=${wNew.toFixed(1)}cm`);
    } else {
      quickAction = 'orient:landscape';
      const curH = Number(params.height ?? 17.8);
      const wNew = roundStep(clamp(curH * aspect, 16.0, 33.0), 0.2);
      next.width = wNew;
      changes.push(`Landscape W=${wNew.toFixed(1)}cm`);
    }
  } else if (modelId === 'device-monitor' && artworks.deviceScreen) {
    const img = artworks.deviceScreen;
    const aspect = img.width / Math.max(1, img.height);
    const candidates: Array<{ key: string; ratio: number }> = [
      { key: '3:2', ratio: 1.5 },
      { key: '16:10', ratio: 1.6 },
      { key: '16:9', ratio: 16 / 9 },
      { key: '21:9', ratio: 21 / 9 },
    ];
    candidates.sort((a, b) => Math.abs(a.ratio - aspect) - Math.abs(b.ratio - aspect));
    next.aspect = candidates[0].key;
    changes.push(`Aspect=${candidates[0].key}`);
  }

  if (changes.length === 0) return null;
  return { nextParams: next, summary: `Fitted: ${changes.join(', ')}`, quickAction };
}
