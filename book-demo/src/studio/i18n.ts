/**
 * Reactive Chinese / English Bilingual i18n Layer (`zh` | `en`).
 * Stored in `studioStore.lang` and persisted in `localStorage`.
 *
 * Guarantees strict single-language purity in both `zh` (pure Chinese) and `en` (pure English):
 * - `localizeBiText(raw, lang)` splits dual-language strings and maps all 239+ parametric control labels.
 * - `localizeGroupTitle(group, lang)` translates all 95+ parametric control group headers.
 * - `localizeSlotHint(hint, lang)` translates all 64+ artwork slot descriptions.
 * - `localizeItemName(item, lang)` localizes scene node & model names dynamically while preserving `#2` suffixes.
 */
import { useSelector } from '@tanstack/react-store';
import { getModelById } from '../models/registry';
import { StudioLang, studioStore } from './studioStore';

export function useLang(): StudioLang {
  return useSelector(studioStore, (s) => s.lang);
}

/** Concise inline bilingual helper: `bi(lang, '中文', 'English')` */
export function bi(lang: StudioLang, zh: string, en: string): string {
  return lang === 'zh' ? zh : en;
}

/** Reactive hook returning a compact bilingual chooser `(zh, en) => string` */
export function useBi(): { lang: StudioLang; t: (zh: string, en: string) => string } {
  const lang = useLang();
  return {
    lang,
    t: (zh: string, en: string) => (lang === 'zh' ? zh : en),
  };
}

const CJK_RE = /[\u4e00-\u9fff]/;

/** Crisp pure-Chinese display names for all 49 parametric models (keyed by modelId) */
export const MODEL_NAME_ZH: Record<string, string> = {
  'book-hardcover': '精装书',
  'book-paperback': '平装书',
  'book-magazine': '骑马钉杂志',
  'book-stepback': '错层短封面书',
  'book-paperback-round': '圆角平装书',
  'paper-sheet': '一页纸',
  'dieline-box': '折叠纸盒',
  'rounded-box': '圆角纸盒',
  'sliding-box': '抽屉礼盒',
  'tagged-box': '挂卡陈列盒',
  'flexible-pouch': '复合软袋',
  'paper-bag': '手提纸袋',
  'tote-bag': '有底帆布手提袋',
  'tote-bag-flat': '无底扁平帆布袋',
  'pharma-tube': '化妆品软管',
  'pharma-bottle': '参数化玻璃瓶',
  'pharma-creme-jar': '面霜罐',
  'pharma-pills': '药片泡罩板',
  'pharma-vial': '西林瓶与滴管瓶',
  'food-conical-label': '锥面贴标杯',
  'food-yogurt-pack': '酸奶联杯',
  'food-beverage-can': '金属易拉罐',
  'food-bucket': '带提手塑料桶',
  'food-pallet': '标准木托盘',
  'food-flat-label': '异形贴纸标签',
  'cad-lathe': '旋转体容器',
  'cad-loft': '多截面放样体',
  'cad-extrude': '矢量挤出徽章',
  'cad-shrink-wrap': '热缩膜包装',
  'cad-text3d': '3D 立体文字',
  'cad-solid-occt': '参数化工程实体',
  'stationery-binder': '活页装订本',
  'stationery-booklet': '折页宣传册',
  'stationery-easel': '三角立式展板',
  'stationery-cards': '卡片与堆叠',
  'stationery-canvas': '无框油画布框',
  'device-phone': '现代旗舰手机',
  'device-tablet': '全面屏平板电脑',
  'device-laptop': '轻薄铝合金笔记本',
  'device-monitor': '影棚桌面显示器',
  'pin-badge': '圆形金属徽章',
  'media-disc-box': '光盘盒',
  'media-mug-cup': '马克杯与咖啡杯',
  'media-device': '经典电子设备',
  'light-omni': '点光源',
  'light-spot': '聚光灯',
  'light-area': '摄影棚柔光箱',
  'embedded-model': '外部 3D 模型',
  'primitives-simple-shapes': '基础几何体',
};

/** Exact ZH translations for all 95+ parametric ControlDef.group section headers */
const GROUP_TITLE_ZH: Record<string, string> = {
  '2-Axis Curvature': '双轴弯曲',
  '2D Profile': '2D 轮廓',
  '6 Independent Radii': '6 组独立圆角',
  Accessories: '配件与附件',
  'Analytical Primitive': '解析几何体',
  Animation: '开合与动画',
  'Animation (GLB / FBX)': '内置动画（GLB / FBX）',
  'Articulated Hinges': '铰链开合',
  Articulation: '活动关节',
  'Badge Style': '徽章样式',
  'Bag Dimensions': '袋体尺寸',
  'Bag Style': '袋型风格',
  'Binder Mechanism': '装订机构',
  'Blister Grid': '泡罩网格',
  'Book Pose & Preset': '翻页姿态与预设',
  'Bottle Profile': '瓶身轮廓',
  'Brochure Mode': '折页方式',
  'Bucket Body': '桶身尺寸',
  'CAD Solid Parameters': '工程实体参数',
  'Can Dimensions': '罐体尺寸',
  'Card Dimensions': '卡片尺寸',
  'Card Layout': '卡片排布',
  'Case Format': '光盘盒规格',
  'Cloth Drape': '布料垂坠褶皱',
  'Cluster Grid': '阵列排布',
  'Collision & Friction': '碰撞与摩擦',
  Contents: '内部配件',
  'Core Dimensions': '核心尺寸',
  'Cover & Structure': '封面与装帧结构',
  'Cover Pose': '封面开合',
  'Cross Sections': '放样截面',
  'Cup Geometry': '杯体几何',
  'Curl & Bend': '卷曲与弯折',
  'Cutaway & Liquid': '剖面与液位',
  'Deterministic Wrinkles': '软袋褶皱细节',
  'Device Type': '设备类型',
  'Dieline Specification': '刀版规格',
  Dimensions: '主体尺寸',
  'Dimensions & Seals': '尺寸与封边',
  'Dimensions & Twist': '尺寸与扭转',
  'Display Board': '展板尺寸',
  'Display Glass': '屏幕玻璃与镀膜',
  'Display Style': '显示器外观',
  Drinkware: '杯具类型',
  'External 3D File': '外部 3D 模型文件',
  'Extrusion & Bevel': '挤出与倒角',
  'Floor Arch': '底部拱曲',
  'Foil & Label': '铝箔与标签',
  'Frustum Cone': '锥台几何',
  'Gallery Canvas': '画框尺寸',
  Handles: '手提绳与提手',
  'Hang Tag': '挂孔吊牌',
  'Head & Cap': '管头与瓶盖',
  'Headband & Dust Jacket': '堵头布与护封',
  'Import Fit & Grounding': '导入缩放与贴地',
  'Jar Geometry': '罐体结构',
  'Label & Closure': '标签与瓶盖',
  'Label & Finish': '标签与质感',
  'Label & Ribs': '标签与滚花纹',
  'Label Placement': '贴标位置',
  'Laptop Style': '笔记本外观',
  'Lathe Profile': '旋转体轮廓',
  'Lid & Bail Handle': '桶盖与提梁',
  'Lid & Pull-Tab': '顶盖与拉环',
  'Liquid & Material': '液体与材质',
  'Manual Partial Open (自由半开 / 分块)': '手动自由翻页',
  'Mode Parameters': '模式参数',
  'Notebook Geometry': '笔记本装订尺寸',
  'Omni Light (node.light)': '点光源参数',
  'Pages & Discretization': '内页与细分精度',
  'Panel Dimensions': '折页尺寸',
  Parameters: '基础参数',
  'Phone Style': '手机外观与结构',
  'Pills & Orientation': '药丸形态与排布',
  'Rear Cardboard Easel': '背部支撑脚架',
  'Relief & Edge': '浮雕与包边',
  'RigidBox Double-Wall': '天地盖双层盒壁',
  'ShrinkWrap Target': '热缩膜包裹对象',
  'Soft-Body Pouch': '软袋袋型',
  'Spot Light': '聚光灯参数',
  Standard: '托盘标准',
  'Sticker Geometry': '贴纸几何',
  'Studio Softbox': '柔光箱参数',
  Style: '外观风格',
  'Tablet Style': '平板外观与结构',
  'Tail Crimp': '尾端封口',
  'Thermal Physics': '热收缩物理',
  'Tube Body': '软管管身',
  Typography: '3D 立体文字',
  'USB Mechanics': 'U 盘结构',
  'Vial / Cap Geometry': '西林瓶与瓶盖',
  'Webbing Straps': '织带提手',
  '四角卷曲 (Corner Curl)': '四角卷曲',
  '姿态与摆放 (Posture)': '姿态与摆放',
  '纸张尺寸 (Paper Size)': '纸张尺寸',
};

const GROUP_TITLE_EN: Record<string, string> = {
  'Manual Partial Open (自由半开 / 分块)': 'Manual Partial Open',
  'Omni Light (node.light)': 'Omni / Point Light',
  '四角卷曲 (Corner Curl)': 'Corner Curl',
  '姿态与摆放 (Posture)': 'Posture',
  '纸张尺寸 (Paper Size)': 'Paper Size',
};

/** Exact ZH lookup for ALL pure-English & edge-case ControlDef labels, options, and notes across all 49 models */
const EXACT_LABEL_ZH: Record<string, string> = {
  // Embedded 3D Model
  '📂 Browse 3D Model (.glb / .obj / .stl / .fbx)': '浏览导入 3D 模型 (.glb / .obj / .stl / .fbx)',
  '✦ Load Built-In Sample 3D Asset': '加载内置示例 3D 模型',
  'Clear Loaded Model': '清空已加载模型',
  'Auto-Normalize Scale (cm)': '自动归一化尺寸 (cm)',
  'Target Max Dimension': '目标最大边长',
  'Auto-Ground onto Floor (Y=0)': '自动落地贴平地面 (Y=0)',
  'Animation Clip Index': '动画片段序号',
  'Animation Progress': '动画播放进度',
  'Supports GLB, GLTF, OBJ, STL, FBX, DAE, PLY. Drag & drop any 3D file directly onto the viewport! Imported meshes embed cleanly into .openmockup.json and expose every sub-material in the Materials tab.':
    '支持 GLB、GLTF、OBJ、STL、FBX、DAE、PLY 格式。可直接将 3D 文件拖入视口！导入的网格会自动嵌入工程文件，并在「材质」面板中拆分全部子材质槽位。',

  // Boxes & Dielines
  'ECMA / Box Standard': '纸盒结构标准',
  'ECMA A20200103 (Reverse Tuck 对插盒)': '对插折叠盒 (ECMA A20200103)',
  'ECMA A20200301 (Straight Tuck 顺插盒)': '顺插折叠盒 (ECMA A20200301)',
  'Width (W)': '宽度',
  'Height (H)': '高度',
  'Depth (L)': '深度',
  'Length (L)': '长度',
  'Box Height (H)': '盒身高度',
  'Width / Depth (W)': '盒身宽度 / 深度',
  'Paper Thickness (t_p)': '纸张厚度',
  'Dimension Reference': '尺寸基准面',
  'Fold Timeline Progress': '折盒动画进度',
  'Generate Inside Shell (+0.0001)': '生成内壁盒壳',
  'Rigid Inner Wall Depth (flap)': '天地盖内壁折深',
  'Hollow Rim Wall Thickness (>2tp = Rolled)': '空心卷边盒壁厚度',
  'Vertical Corner 1 (r_V1)': '立棱圆角 1',
  'Vertical Corner 2 (r_V2)': '立棱圆角 2',
  'Vertical Corner 3 (r_V3)': '立棱圆角 3',
  'Vertical Corner 4 (r_V4)': '立棱圆角 4',
  'Top Ring Radius (r_top)': '顶面圆角半径',
  'Bottom Ring Radius (r_bot)': '底面圆角半径',
  'Round Corner Sleeve': '圆角抽拉外盒',
  'Drawer Slide Out (innerBox)': '抽屉拉出进度',
  'Corner Glue Tab (side-flap)': '侧边粘口折耳',
  'Hang Tab Fold (tagPosition)': '挂卡折叠角度',
  'Solid Paperboard': '实心卡纸',
  'Horizontal Corrugated': '横向瓦楞',
  'Vertical Corrugated': '纵向瓦楞',
  'ECMA Folding Carton: w_glue=0.1L, l_tuck=min(0.1H,0.3W) w/ κ=0.5522848 Bézier, h_dust=min(0.4L,0.8W) 7-pt notched flap, 12.1s timeline (120°/-60°/110° over-bend). RigidBox: 4 clamps + square/rolled hollow wall.':
    '内置标准 ECMA 折叠纸盒（含粘舌、插舌贝塞尔圆弧与防尘翼）及精装天地盖双层盒壁结构，支持全流程折盒动画与矢量刀版导出。',

  // Flexible Pouches & Paper Bags
  'Pouch Type': '软袋类型',
  'Doypack (自立袋 · 4 Patches)': '自立拉链袋',
  'GussetedBag (风琴袋 · 6 Patches)': '侧风琴袋',
  'PillowBag (枕式袋 · 2 Patches)': '背封枕式袋',
  'SachetBag (四边封小袋 · 2 Patches)': '四边封小袋',
  'Gusset Depth (T)': '侧底展开深度',
  'Gusset Thickness (T)': '侧边风琴厚度',
  'Top Heat Seal': '顶部热封边宽度',
  'Bottom Heat Seal': '底部热封边宽度',
  'Side / Back Seal': '侧边 / 背封边宽度',
  'Inflation Volume (t ∈ [0, 5s])': '充气饱满度',
  'Wrinkle Deformation': '表面褶皱强度',
  'Top Spread (1 - t_anim)': '袋口撑开程度',
  'Handle Style': '手提绳样式',
  'Twisted Rope Handles Up': '立起扭股纸绳提手',
  'Flat Paper Tape Handles': '扁平纸带提手',
  'Handles Folded Down': '提手向下收折',
  'Handle Pivot Angle (HandleAxis)': '提手摆动角度',
  'Show Handles': '显示手提绳',
  'Bottom Taper Ratio': '底部收窄比例',

  // Pharma & Cosmetic Containers
  'Tube Diameter (D)': '管身直径',
  'Body Length (H)': '管身长度',
  'Crimp Tail Length': '尾部压封长度',
  'Crimp Rib Depth': '尾封压纹深度',
  'Shoulder Height': '管肩高度',
  'Shoulder + Neck H': '肩部与瓶颈总高',
  'Shoulder Bézier Curve': '瓶肩曲线弧度',
  'Neck Diameter': '瓶口直径',
  'Neck Length': '瓶颈长度',
  'Cap Style': '瓶盖样式',
  'Cap Height': '瓶盖高度',
  'Closure Type': '封口瓶盖类型',
  'Closure / Cap Height': '瓶盖高度',
  'Stand Upright on Cap': '瓶盖朝下倒立摆放',
  'Body Diameter': '瓶身直径',
  'Base Heel Fillet': '瓶底倒角半径',
  'Glass Tint': '玻璃色调',
  'Clear Flint Glass': '透明高白玻璃',
  'Amber Apothecary Glass': '琥珀棕色避光玻璃',
  'Frosted Acrylic Double Wall': '磨砂双层亚克力',
  'Show Inner Liquid': '显示内部液体',
  'Liquid Fill Level': '液体填充高度',
  'Show Wrap Label': '显示环绕标签',
  'Wrap Label Height': '标签高度',
  'Label Height': '标签高度',
  'Label Bottom Offset': '标签距底偏移',
  'Label Offset': '标签垂直偏移',
  'Band Label Height': '围标高度',
  'Jar Diameter': '罐体直径',
  'Lid Height Ratio': '盖子高度比例',
  'Fill Fullness (Volume)': '膏体填充量',
  'Pill Geometry': '药片形态',
  Columns: '列数',
  Rows: '行数',
  'Column Gap': '列间距',
  'Row Gap': '行间距',
  'Corner Radius': '圆角半径',
  'Bend Axis 1 (X)': 'X 轴弯曲度',
  'Bend Axis 2 (Z)': 'Z 轴弯曲度',
  'Discrete Random Angles {0,30,45,60,120,135,150}°': '离散随机角度排布',
  'Random Seed': '随机种子',
  'Radial Segments (LOD)': '径向细分精度',
  'Radial Resolution': '圆周分辨率',
  'Circumferential Segments': '周向分段数',
  'Angular Segments': '角度分段数',

  // Food, Cans, Buckets & Logistics
  'Can Standard Format': '易拉罐容量规格',
  '250 ml Slim (5.3 × 13.4 cm)': '250 ml 纤体罐 (5.3×13.4 cm)',
  '330 ml Standard (6.6 × 11.5 cm)': '330 ml 标准罐 (6.6×11.5 cm)',
  '500 ml Tallboy (6.6 × 16.8 cm)': '500 ml 高身罐 (6.6×16.8 cm)',
  'Pull-Tab Lift Angle': '拉环掀开角度',
  'Top Diameter': '顶部直径',
  'Top Diameter (Dt)': '顶口直径',
  'Bottom Diameter': '底部直径',
  'Bottom Diameter (Db)': '底面直径',
  'Cone Height (H)': '锥体高度',
  'Label Arc Width': '标签包覆弧宽',
  'Label Slant Height': '标签斜高',
  'Show Reference Cup Frustum': '显示参考杯身',
  'Cup Top Width': '杯口宽度',
  'Cup Top Length': '杯口长度',
  'Cup Height': '杯身高度',
  'Cups In Row (X)': '每排杯数 (X)',
  'Number of Rows (Z)': '排数 (Z)',
  'Foil Lid Pillow Bump': '铝箔封口微鼓',
  'Show Tamper-Evident Lid': '显示防拆桶盖',
  'Show Bail Handle': '显示提梁把手',
  'Pallet Standard': '托盘规格标准',
  'EUR / EPAL 1 (1200 × 800 × 144 mm)': '欧标 EUR / EPAL 1 (1200×800 mm)',
  'ISO / GMA (1200 × 1000 × 144 mm)': '美标 / ISO (1200×1000 mm)',
  'Top Deck Boards': '顶面铺板数量',

  // CAD, Lathe, Loft, Extrude, Text3D & ShrinkWrap
  'Profile Preset': '轮廓预设',
  'Wine Glass (高脚杯 · Glass + Wine)': '高脚红酒杯（玻璃 + 液体）',
  'Revolution Sweep (<360° = Cutaway)': '旋转扫掠角（<360° 剖切展示）',
  'Enable FillLathe Liquid Mesh': '启用内部液面填充',
  'Total Height': '总高度',
  'Loft Height': '放样总高',
  'Bottom Cross-Section': '底部截面形状',
  'Middle Cross-Section': '中部截面形状',
  'Top Cross-Section': '顶部截面形状',
  'Bottom Width': '底部宽度',
  'Middle Width': '中部宽度',
  'Top Width': '顶部宽度',
  'Middle Twist': '中部扭转角',
  'Top Twist': '顶部扭转角',
  'Circle / Ellipse': '圆形 / 椭圆',
  'Rounded Square': '圆角方形',
  Hexagon: '正六边形',
  '6-Flute Star': '六瓣星槽',
  'Vector Contour': '矢量轮廓样式',
  '6-Point Star Emblem': '六芒星徽章',
  'Heraldic Badge Shield': '盾形纹章',
  'Precision Gear (10-Tooth Cog)': '10 齿精密齿轮',
  'Hollow Architectural Arch': '镂空建筑拱门',
  'Extrude Depth': '挤出厚度',
  'Bevel Size': '倒角尺寸',
  'Bevel Segments': '倒角细分',
  Scale: '缩放比例',
  'Uniform Scale': '等比例缩放',
  'Wrapped Payload Cluster': '被包裹物体组合',
  '6-Pack Beverage Cans (3×2 Tapered Cans)': '6 罐装易拉罐组合 (3×2)',
  'Twin Retail Cartons (2×1)': '双联零售纸盒 (2×1)',
  'Bottle Trio (3 Contoured Bottles)': '三联轮廓瓶组',
  'Initial Film Maker': '初始膜套形态',
  'Show Translucent Shrink Film': '显示半透明热缩膜',
  'Horizontal Shrink Ratio (s_H)': '横向收缩率',
  'Vertical Shrink Ratio (s_V)': '纵向收缩率',
  'Film Thickness Clearance': '膜层贴合间隙',
  'Simulation Steps': '物理迭代步数',
  'Gravity Scale (-9.8g)': '重力系数',
  'Coulomb Friction (μ)': '库仑摩擦系数',
  'Thermal mass-spring solver: Heron mass m, CFL Δt=(π/10)√(m/k), Rayleigh damping c=2ζ√(km), orthogonal-only anisotropic springs L₀=L/s_H & L/s_V, ray-CCD + edge-midpoint collision + Coulomb friction.':
    '内置各向异性热收缩质点弹簧求解器，模拟热缩膜紧贴罐组与纸盒轮廓的自然张紧与褶皱效果。',
  'Geometric Vector Sans (A-Z / 0-9)': '几何无衬线立体字 (A-Z / 0-9)',

  // Stationery, Binders, Brochures, Easel, Cards & Canvas
  'Binding Mechanism': '装订机构样式',
  'Page Width (W)': '内页宽度',
  'Spine Height (H)': '书脊高度',
  'Page Block Thickness (T)': '纸芯厚度',
  'Modular Ring Pitch': '装订环间距',
  'Ring Radius': '装订环半径',
  'Show Front & Back Covers': '显示前后封面',
  'Front Cover Open Angle': '封面翻开角度',
  'Panel Count (2–6)': '折页面数 (2–6)',
  'Single Panel Width': '单页宽度',
  'Brochure Height': '折页高度',
  'Crease 1 Angle': '第 1 折痕角',
  'Crease 2 Angle': '第 2 折痕角',
  'Crease 3 Angle': '第 3 折痕角',
  'Crease 4 Angle': '第 4 折痕角',
  'Crease 5 Angle': '第 5 折痕角',
  'Floor Crease Arch Lift': '底边自然拱起',
  'Display Mode': '展示模式',
  'Display Width': '展板宽度',
  'Display Height': '展板高度',
  'Foamboard Thickness': '展板厚度',
  'Board Back Tilt Angle': '展板后倾角度',
  'Easel Wing Height Ratio': '背撑脚架高度比',
  'Arrangement Mode': '卡片排布方式',
  'Number of Cards': '卡片数量',
  'Card Width': '卡片宽度',
  'Card Depth / Length': '卡片高度 / 长度',
  'Fan Sweep Angle': '扇形展开角度',
  'Stack + 1 Leaning Card (arcsin(H/L))': '堆叠 + 斜靠展示卡',
  'Stack Micro-Twist Disorder': '堆叠微错位自然度',
  'Canvas Width (W)': '画框宽度',
  'Canvas Height (H)': '画框高度',
  'Stretcher Depth (T)': '画框厚度',
  'Wrap Edge Radius (r)': '包边圆角半径',
  'Show Wooden Stretcher Bars': '显示背面木内框',
  'Print Bend Curvature': '画面微弯弧度',

  // Media, Devices & Primitives
  'Media Case Standard': '光盘盒规格',
  'Blu-Ray Translucent Blue Case (13.5×17.0×1.2)': '蓝光透明蓝盒 (13.5×17.0×1.2 cm)',
  'Standard Keep DVD Case (13.5×19.0×1.4)': '标准 DVD 盒 (13.5×19.0×1.4 cm)',
  'Clear CD Jewel Case (14.2×12.5×1.0)': '透明 CD 亚克力盒 (14.2×12.5×1.0 cm)',
  'Cardboard CD Digipak (14.0×12.6×0.7)': '纸质 CD 折叠盒 (14.0×12.6×0.7 cm)',
  'Standalone Optical Disc (12 cm)': '单张光盘 (12 cm)',
  'Case Cover Open Angle': '盒盖翻开角度',
  'Show Optical Disc': '显示光盘',
  'Show Booklet Insert': '显示盒内小册子',
  'Drinkware Model': '杯具样式',
  'Rim Diameter': '杯口直径',
  'Show Domed Sip Lid': '显示外带杯盖',
  'Empty Cup (Hide Liquid)': '空杯（隐藏饮品）',
  'Device Model': '设备型号',
  'Studio Monitor (16:9 Widescreen)': '桌面宽屏显示器 (16:9)',
  'Creator Display (3:2 Aspect)': '创作者显示器 (3:2)',
  'USB Retract / Swivel Phase': 'U 盘推拉 / 旋转进度',
  'Show Swivel Metal Shield': '显示旋转金属护壳',
  'Show Keychain Loop': '显示钥匙扣挂环',
  'Primitive Shape (All 7)': '基础几何体类型',
  'TorusKnot (p, q 环面结 · 0.001 FD Frame)': '环面结 (p, q)',
  'Major Radius / Size': '主半径 / 尺寸',
  'Tube / Wire Radius': '管径 / 线径',
  'Height / Span': '高度 / 跨度',
  Height: '高度',
  Width: '宽度',
  Length: '长度',
  Depth: '深度',
  Thickness: '厚度',
  Radius: '半径',
  Diameter: '直径',
  Segments: '细分段数',
  'Top Bevel Radius (r_t)': '顶部倒角半径',
  'Bottom Bevel Radius (r_b)': '底部倒角半径',
  'Helix Turns': '螺旋圈数',
  'Coil End Cap': '螺旋端帽样式',
  'Flat Cut Caps': '平切端面',
  'Hemispherical Dome Caps': '半球圆端帽',
  'TorusKnot Winds p': '环面结缠绕数 p',
  'TorusKnot Coils q': '环面结螺旋数 q',
  'Hollow Cutaway Hemisphere': '空心剖面半球',
  Asymmetry: '偏心不对称度',
  'Angular Shift': '角度相位偏移',
  'Vertical Offset (Y)': '垂直偏移 (Y)',

  // Lights
  'Range (0=∞)': '照明衰减范围 (0=无限)',
  'Attenuation Range (0=∞)': '照明衰减范围 (0=无限)',
  'Use Move Gizmo (W) or Transform tab to position freely in 3D space. Syncs to Preview, Photo Render (soft sphere jitter), and Blender Cycles POINT light.':
    '使用移动手柄 (W) 或「变换」面板自由摆放点光源，实时同步预览、高清渲染与 Blender Cycles 灯光。',
  'Beam shoots along local -Y axis. Use Move (W) and Rotate (E) Gizmo to aim precisely. Syncs to Blender Cycles SPOT light.':
    '光束沿局部 -Y 轴方向投射，使用移动 (W) 与旋转 (E) 手柄精准对准主体，同步支持 Blender Cycles 聚光灯。',
  'Emits wide studio specular highlights along local -Z. Rotate (E) and Move (W) to sculpt glossy book & packaging reflections. Syncs natively to Blender Cycles AREA Softbox!':
    '沿局部 -Z 方向投射大面积影棚柔光高光，通过移动 (W) 和旋转 (E) 塑造书封与包装质感反光，原生同步 Blender Cycles 区域柔光箱。',

  // Book adapter controls (for full 49/49 schema parity)
  'Pose Preset (6)': '翻页姿态预设 (6)',
  'Pose Preset (8)': '翻页姿态预设 (8)',
  'Pose Preset (10)': '翻页姿态预设 (10)',
  'Thickness (T)': '书脊厚度',
  'Cover Thickness': '封面厚度',
  'Wrap Cover UV (Continuous)': '连体包裹封面贴图',
  'Wrap Artwork to Edge': '将图稿包裹到封面边缘',
  'Board Bevel Radius': '书壳圆角半径',
  'Joint Width (0.1–2.0)': '书槽宽度',
  'Joint Depth (0–0.30)': '书槽深度',
  'Joint Offset (0–3.0)': '书槽偏移',
  'Board Overhang Gap': '飘口间隙',
  'Leaves Length Adj': '内页长度微调',
  'Spine-Leaf Arch Adj': '书脊拱弧调节',
  'Headband Thickness': '堵头布厚度',
  'Headband Height': '堵头布高度',
  'Headband Padding': '堵头布缩进',
  'Show Dust Jacket (Solver F)': '显示外护封',
  'Dust Jacket Width': '护封展开总宽',
  'Dust Jacket Thickness': '护封厚度',
  'Wrap Dust Jacket Artwork to Edge': '护封边缘包裹贴图',
  'MT19937(100) Complex Leaves': '随机化真实书页边缘',
  'Leaves Per cm': '每厘米书页密度',
  'Leaf H-Jitter': '书页水平随机偏移',
  'Leaf V-Jitter': '书页垂直随机偏移',
  '3-Side Fore-Edge Wrap UV': '三面书口包裹贴图',
  'LOD Quality': '网格细分精度',
  '点击上方「Open 2D Bezier Curve Editor」或底部状态栏「2D Curve Editor」展开底部 2D 曲线停靠栏，可直拖锚点与切线手柄、+Split 分块、+Node 任意捏出 S 弯！':
    '点击上方「编辑书 · 2D 曲线」或按快捷键 B 打开底部 2D 曲线编辑器，可直接拖动锚点、切线手柄与分块节点自由塑形。',

  // Artwork slot labels with residual English inside parens
  'Full Spread Cover (连体封面 Back+Front)': '连体展开封面（封底 + 封面）',
  'Full Wrap Cover (连体封面 Back+Spine+Front)': '连体包覆封面（封底 + 书脊 + 封面）',
  'Left Spread Page (左内页 Page 1)': '左展开内页',
  'Right Spread Page (右内页 Page 2)': '右展开内页',
};

/** Exact EN overrides for strings that contain mixed Chinese or verbose tags */
const EXACT_LABEL_EN: Record<string, string> = {
  'ECMA A20200103 (Reverse Tuck 对插盒)': 'ECMA A20200103 (Reverse Tuck)',
  'ECMA A20200301 (Straight Tuck 顺插盒)': 'ECMA A20200301 (Straight Tuck)',
  'Wine Glass (高脚杯 · Glass + Wine)': 'Wine Glass (Glass + Liquid)',
  'Doypack (自立袋 · 4 Patches)': 'Doypack Stand-Up Pouch',
  'GussetedBag (风琴袋 · 6 Patches)': 'Gusseted Side Pouch',
  'PillowBag (枕式袋 · 2 Patches)': 'Pillow Back-Seal Pouch',
  'SachetBag (四边封小袋 · 2 Patches)': '4-Side Seal Sachet',
  'TorusKnot (p, q 环面结 · 0.001 FD Frame)': 'Torus Knot (p, q)',
  '点击上方「Open 2D Bezier Curve Editor」或底部状态栏「2D Curve Editor」展开底部 2D 曲线停靠栏，可直拖锚点与切线手柄、+Split 分块、+Node 任意捏出 S 弯！':
    'Click "Edit Book · 2D Curve" or press B to open the 2D Bezier Curve Editor to drag anchors, tangent handles, and page splits.',
};

/** Exact ZH lookup for all 64 ArtworkSlotDef.hint descriptions */
const SLOT_HINT_ZH: Record<string, string> = {
  '16:10 desktop web app, SaaS dashboard or wallpaper (auto-emissive)': '16:10 桌面界面、网页截图或壁纸（自动开启屏幕自发光）',
  '360° cylindrical aluminum wrap label': '360° 圆柱罐身环绕印刷图',
  'Alternating card graphic in fan layout': '扇形排布中的交替卡片画面',
  'Applied across the outer carton panels': '平铺映射至外盒各印刷面',
  'Arc-length UV mapped across cylinder & double bevels': '按弧长无畸变映射至圆柱与上下倒角',
  'Back printed flexible laminate film': '软袋背面复合材料印刷图',
  'Blank matte paper by default — upload optional back-side artwork anytime': '默认哑光空白纸背，可随时上传背面印刷图',
  'Circular 1:1 artwork mapped cleanly onto the domed / enamel badge face': '1:1 圆形图案精准贴合至穹顶或珐琅徽章表面',
  'Circular disc top print': '圆形光盘盘面印刷图',
  'Conical printed sleeve around the paper cup': '纸杯锥面杯套环绕印刷图',
  'Continuous unfolded cover spread (auto-enables Wrap Cover UV)': '连体展开完整封面（上传后自动开启包裹封面模式）',
  'Custom studio sweep texture & matte finish': '自定义背景板纹理与哑光质感',
  'Custom surface texture, color, roughness & metalness': '自定义表面贴图、基础色调、粗糙度与金属度',
  'Custom texture & full PBR material override for this imported sub-mesh': '为此导入子网格上传贴图或自定义完整 PBR 材质',
  'Custom texture, tint, roughness & metalness': '自定义贴图、着色、粗糙度与金属度',
  'Cylindrical / perimeter-conserved wrap artwork': '圆柱/周长守恒环绕印刷贴图',
  'Displayed on monitor, smartphone, or tablet screen': '显示在显示器、手机或平板屏幕上',
  'Distortion-free frustum / tapered wrap graphic': '锥台无拉伸环绕贴标图',
  'Exposed artwork plate revealed beside the trimmed front cover': '短封面右侧露出的错层内封画面',
  'Fine-tune rim, crimped shell, safety pin, magnet puck, or butterfly clutch metal PBR': '微调包边、金属壳及背面别针/磁铁/蝴蝶扣质感',
  'Front cover graphic': '封面正面印刷画面',
  'Front printed artwork (never bleeds through to the back face)': '正面印刷图案（绝不会反透至背面）',
  'Front printed flexible laminate film': '软袋正面复合材料印刷图',
  'Front printed poster mounted on the easel stand': '展板正面装裱海报画面',
  'Full dust jacket artwork (auto-enables Show Dust Jacket)': '完整护封展开图（上传后自动开启显示护封）',
  'High-resolution tablet app UI or wallpaper (auto-emissive display)': '高清平板界面截图或壁纸（自动开启屏幕自发光）',
  'Independent back canvas panel (blank by default, zero front bleed-through)': '独立背面帆布印刷区（默认空白，与正面互不透色）',
  'Inner / back folded brochure design': '宣传册背面/内侧折页画面',
  'Label wrapped around the 6-pack cans': '包裹在 6 联易拉罐上的罐身标签',
  'Metallic aluminum seal or cap finish': '铝塑封口或金属瓶盖质感',
  'Metallic foil card surface texture / finish': '泡罩铝箔背板纹理与金属质感',
  'Outer / front folded brochure design': '宣传册正面/外侧折页画面',
  'Outer graphic on the wrapped twin cartons': '热缩膜内双联纸盒的外盒印刷图',
  'Override CNC aluminum deck & lid color, metalness & roughness': '自定义笔记本 CNC 铝合金机身色调与金属质感',
  'Override CNC titanium / aluminum chassis color, metalness & roughness': '自定义手机 CNC 钛金属/铝合金中框色调与质感',
  'Override machined aluminum shell & L-stand color and PBR finish': '自定义显示器铝合金机身与 L 型支架质感',
  'Override unibody aluminum color, metalness & roughness': '自定义平板一体化铝合金机身色调与质感',
  'Override woven cotton strap material & PBR finish': '自定义棉织带提手颜色与表面质感',
  'Portrait or landscape mobile app UI / wallpaper (auto-emissive OLED)': '竖屏或横屏手机界面/壁纸（自动开启 OLED 自发光）',
  'Primary capsule / tablet color & roughness': '胶囊/药片主色与表面光泽',
  'Primary ceramic / loft surface texture & finish': '主体陶瓷或放样曲面材质与贴图',
  'Primary metallic / painted / glossy surface finish': '主体金属、烤漆或高光表面质感',
  'Primary printed card face': '卡片主印刷面画面',
  'Primary solid housing / enclosure finish': '主体外壳或实体表面质感',
  'Printed artwork panel flush on the slanted front wall': '贴合纸袋倾斜正面的印刷画面',
  'Printed booklet clipped inside lid': '卡在光盘盒盖内的说明书封面',
  'Printed face of the die-cut adhesive sticker or label': '模切不干胶贴纸或标签的正面画面',
  'Printed front insert sleeve': '光盘盒正面插页封面',
  'Printed top sheet under front cover': '翻开封面后露出的首张内页画面',
  'Screen print / graphic on the front canvas face (transparent PNG blends cleanly onto canvas color)':
    '帆布袋正面印花（透明底 PNG 会自然融合布面底色）',
  'Secondary brass / metallic cap surface': '辅助黄铜或金属配件表面质感',
  'Secondary capsule / tablet color & roughness': '胶囊/药片副色与表面光泽',
  'Secondary machined flange or trim finish': '辅助金属法兰或倒角装饰质感',
  'Single back cover artwork': '单页封底印刷画面',
  'Single front cover artwork (auto-switches off Wrap Cover)': '单页封面印刷图（上传后自动切换为独立封面模式）',
  'Sprayed-edge or fore-edge artwork strip': '三面书口刷边或切口印刷条纹',
  'Sublimation wrap print around the mug exterior': '马克杯杯身 360° 热转印环绕图案',
  'Vertical spine strip artwork': '书脊竖向印刷条幅',
  'Visible left page artwork on open spreads': '翻开状态下左侧可见内页画面',
  'Visible right page artwork on open spreads': '翻开状态下右侧可见内页画面',
  'Widescreen / ultrawide desktop UI or presentation slide (auto-emissive)': '宽屏桌面界面、应用截图或演示幻灯片（自动开启自发光）',
  'Wood grain texture & surface finish': '木托盘天然木纹贴图与粗糙度',
  'Wrap-around pharmaceutical label on vial glass wall': '西林瓶玻璃瓶壁环绕药签',
  'Wraps smoothly around all 4 rounded edges via W+2T+(π-4)r': '按弧长无拉伸包裹画框四边与圆角折边',
};

/**
 * Cleanly localize any single- or dual-language string (`"English (中文)"` / `"中文 (English)"` / pure English)
 * so Chinese mode displays pure Chinese and English mode displays pure English with zero mixed parentheses.
 */
export function localizeBiText(raw: string, lang: StudioLang): string {
  if (!raw) return raw;
  const trimmed = raw.trim();

  if (lang === 'zh' && EXACT_LABEL_ZH[trimmed]) {
    return EXACT_LABEL_ZH[trimmed];
  }
  if (lang === 'en' && EXACT_LABEL_EN[trimmed]) {
    return EXACT_LABEL_EN[trimmed];
  }

  // Handle embedded model slot label: `<matName> (导入网格材质 #N)`
  const embMatch = /^(.+?)\s*\(导入网格材质\s*(#\d+)\)$/.exec(trimmed);
  if (embMatch) {
    return lang === 'zh' ? `${embMatch[1]} · 导入材质 ${embMatch[2]}` : `${embMatch[1]} · Imported Material ${embMatch[2]}`;
  }

  // Match trailing parenthetical pair: "Prefix (Inner)"
  const m = /^(.+?)\s*\(([^()]+)\)\s*$/.exec(trimmed);
  if (m) {
    const outer = m[1].trim();
    const inner = m[2].trim();
    const outerHasCjk = CJK_RE.test(outer);
    const innerHasCjk = CJK_RE.test(inner);
    // Only split when one side is Chinese and the other side is English/Latin (keeps technical tags like "(Y=0)" or "(cm)" intact)
    if (outerHasCjk !== innerHasCjk) {
      return lang === 'zh' ? (innerHasCjk ? inner : outer) : innerHasCjk ? outer : inner;
    }
  }

  // If still in EN mode and contains a CJK parenthetical in the middle, strip the CJK parenthetical cleanly
  if (lang === 'en' && CJK_RE.test(trimmed)) {
    const stripped = trimmed
      .replace(/\s*\([^)]*[\u4e00-\u9fff][^)]*\)/g, '')
      .replace(/\s*·\s*[\u4e00-\u9fff][^·]*/g, '')
      .trim();
    if (stripped && !CJK_RE.test(stripped)) return stripped;
  }

  return trimmed;
}

/** Localize a ControlDef.group header cleanly in both ZH and EN */
export function localizeGroupTitle(group: string, lang: StudioLang): string {
  if (lang === 'zh') {
    return GROUP_TITLE_ZH[group] ?? localizeBiText(group, 'zh');
  }
  return GROUP_TITLE_EN[group] ?? localizeBiText(group, 'en');
}

/** Localize an ArtworkSlotDef.hint description cleanly in both ZH and EN */
export function localizeSlotHint(hint: string, lang: StudioLang): string {
  if (!hint) return hint;
  if (lang === 'zh') {
    return SLOT_HINT_ZH[hint.trim()] ?? localizeBiText(hint, 'zh');
  }
  return localizeBiText(hint, 'en');
}

/** Localize model display name cleanly in both ZH and EN (accepts either raw spec.name or modelId) */
export function localizeModelName(rawName: string, lang: StudioLang, modelId?: string): string {
  if (lang === 'zh' && modelId && MODEL_NAME_ZH[modelId]) {
    return MODEL_NAME_ZH[modelId];
  }
  if (lang === 'zh') {
    const m = /\(([^·)]+)/.exec(rawName);
    if (m && CJK_RE.test(m[1])) return m[1].trim();
  }
  return rawName.replace(/\s*\([^)]*\)/g, '').trim();
}

/**
 * Localize a live SceneItem's display name dynamically across `zh` / `en`,
 * preserving instance counters (`#2`, `#3`) and user-imported 3D filenames.
 */
export function localizeItemName(
  item: { name: string; modelId: string; embeddedModel?: { filename: string } },
  lang: StudioLang,
): string {
  if (item.modelId === 'embedded-model' && item.embeddedModel) {
    return item.name;
  }
  const spec = getModelById(item.modelId);
  const enBase = localizeModelName(spec.name, 'en', spec.id);
  const zhBase = localizeModelName(spec.name, 'zh', spec.id);
  const targetBase = lang === 'zh' ? zhBase : enBase;

  if (item.name === enBase || item.name === zhBase) {
    return targetBase;
  }
  const suffixMatch = /^(.*?)\s*(#\d+)$/.exec(item.name);
  if (suffixMatch) {
    const base = suffixMatch[1].trim();
    if (base === enBase || base === zhBase) {
      return `${targetBase} ${suffixMatch[2]}`;
    }
  }
  return localizeBiText(item.name, lang);
}

/** Localize Book Preset labels cleanly in both ZH and EN */
export const BOOK_PRESET_LABELS: Record<string, { zh: string; en: string }> = {
  Closed: { zh: '合上', en: 'Closed' },
  CoverOpenABit: { zh: '封面微掀', en: 'Cover Open a Bit' },
  OpenABit: { zh: '微张弯曲', en: 'Open a Bit' },
  OpenFlatSides: { zh: '平直微开 (±5°)', en: 'Open Flat Sides (±5°)' },
  OpenInTheMiddle: { zh: '中段微翻', en: 'Open in the Middle' },
  SpreadFirstPage: { zh: '翻开扉页', en: 'Spread First Page' },
  SpreadBeginning: { zh: '前部摊开 (30/70)', en: 'Spread Beginning (30/70)' },
  SpreadMiddle: { zh: '中缝对开 (50/50)', en: 'Spread Middle (50/50)' },
  SpreadEnd: { zh: '后部摊开 (70/30)', en: 'Spread End (70/30)' },
  Manual: { zh: '手动局部翻开', en: 'Manual (2D Curve)' },
};

/** Localize PBR Material Preset names */
export const MATERIAL_PRESET_LABELS: Record<string, { zh: string; en: string }> = {
  'Matte Paper': { zh: '哑光纸', en: 'Matte Paper' },
  'Glossy UV': { zh: '亮光 UV', en: 'Glossy UV' },
  'Gloss Laminated': { zh: '亮膜覆面', en: 'Gloss Laminated' },
  'Brushed Metal': { zh: '拉丝金属', en: 'Brushed Metal' },
  'Gold Foil': { zh: '金属烫金', en: 'Gold Foil' },
  'Brushed Chrome': { zh: '拉丝铬', en: 'Brushed Chrome' },
  'Clear Glass': { zh: '透明玻璃', en: 'Clear Glass' },
  Frosted: { zh: '磨砂半透', en: 'Frosted' },
  'Frosted Acrylic': { zh: '磨砂亚克力', en: 'Frosted Acrylic' },
  'Linen / Leather': { zh: '布纹/皮革', en: 'Linen / Leather' },
  'Soft-Touch Velvet': { zh: '柔触丝绒', en: 'Soft-Touch Velvet' },
  'Anti-Glare Screen': { zh: '防反光屏幕', en: 'Anti-Glare Screen' },
  'Matte Frosted Screen': { zh: '磨砂类纸屏', en: 'Matte Frosted Screen' },
};

/** Localize Backdrop dropdown options (pure ZH / pure EN) */
export const BACKDROP_LABELS: Record<string, { zh: string; en: string }> = {
  obsidian: { zh: '暗黑影棚', en: 'Dark Obsidian Studio' },
  studio: { zh: '暖灰影棚', en: 'Warm Studio Grey' },
  white: { zh: '纯白无影棚', en: 'Pure White Cyclorama' },
  'real-scene': { zh: '360° 实景环境', en: '360° Real-Scene HDRI' },
  transparent: { zh: '透明背景', en: 'Transparent (Alpha PNG)' },
};

/** Localize HDRI preset dropdown options (pure ZH / pure EN) */
export const ENV_PRESET_LABELS: Record<string, { zh: string; en: string }> = {
  'studio-softbox': { zh: '双柔光箱棚拍', en: 'Studio Softbox Rig' },
  'gallery-daylight': { zh: '画廊自然天光', en: 'Gallery Daylight' },
  'warm-library': { zh: '暖调书房实景', en: 'Warm Study Library' },
  'nordic-loft': { zh: '北欧极简室内', en: 'Nordic Minimalist Loft' },
  'outdoor-overcast': { zh: '户外柔云天光', en: 'Outdoor Soft Overcast' },
  'rim-dramatic': { zh: '暗调轮廓硬光', en: 'Dramatic Rim Studio' },
};
