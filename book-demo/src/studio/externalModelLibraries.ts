/**
 * Curated direct-access links to free downloadable 3D electronic device model libraries
 * (GLB / GLTF / OBJ / FBX / STEP) organized by category for openMockup's External 3D Importer.
 */

export interface External3DSourceLink {
  nameZh: string;
  nameEn: string;
  url: string;
  badge: string;
  tipZh: string;
  tipEn: string;
}

export interface External3DSourceGroup {
  id: 'phones' | 'computers' | 'general';
  titleZh: string;
  titleEn: string;
  links: External3DSourceLink[];
}

export const FREE_3D_DEVICE_LIBRARIES: External3DSourceGroup[] = [
  {
    id: 'phones',
    titleZh: '智能手机实机 (GLB / FBX / OBJ)',
    titleEn: 'Smartphones (GLB / FBX / OBJ)',
    links: [
      {
        nameZh: 'Sketchfab · 华为手机',
        nameEn: 'Sketchfab · Huawei',
        url: 'https://sketchfab.com/search?q=huawei+phone&features=downloadable&sort_by=-likeCount&type=models',
        badge: 'GLB',
        tipZh: '免费可下载筛选页（含 Mate / Pura 系列社区实机模型）',
        tipEn: 'Free downloadable filter (Mate / Pura community models)',
      },
      {
        nameZh: 'Sketchfab · vivo 手机',
        nameEn: 'Sketchfab · vivo',
        url: 'https://sketchfab.com/search?q=vivo+phone&features=downloadable&sort_by=-likeCount&type=models',
        badge: 'GLB',
        tipZh: '免费可下载筛选页（含 X200 / X300 等社区实机模型）',
        tipEn: 'Free downloadable filter (X200 / X300 community models)',
      },
      {
        nameZh: 'Sketchfab · OPPO / 小米',
        nameEn: 'Sketchfab · OPPO / Xiaomi',
        url: 'https://sketchfab.com/search?q=oppo+xiaomi+smartphone&features=downloadable&sort_by=-likeCount&type=models',
        badge: 'GLB',
        tipZh: '免费可下载筛选页（OPPO Find / 小米旗舰模型）',
        tipEn: 'Free downloadable filter (OPPO / Xiaomi flagships)',
      },
      {
        nameZh: 'Sketchfab · iPhone / Galaxy',
        nameEn: 'Sketchfab · iPhone / Galaxy',
        url: 'https://sketchfab.com/search?q=iphone+17+pro+galaxy+s25&features=downloadable&sort_by=-likeCount&type=models',
        badge: 'GLB',
        tipZh: '免费可下载筛选页（最新 Pro / Ultra 旗舰精模）',
        tipEn: 'Free downloadable filter (latest Pro / Ultra flagships)',
      },
    ],
  },
  {
    id: 'computers',
    titleZh: '笔记本 / 平板 / 电脑显示器',
    titleEn: 'Laptops, Tablets & Desktops',
    links: [
      {
        nameZh: 'Sketchfab · 笔记本电脑',
        nameEn: 'Sketchfab · Laptops',
        url: 'https://sketchfab.com/search?q=laptop+macbook+thinkpad&features=downloadable&sort_by=-likeCount&type=models',
        badge: 'GLB',
        tipZh: '免费可下载笔记本电脑 3D 模型（MacBook / ThinkPad / 游戏本）',
        tipEn: 'Free downloadable laptop 3D models (GLB / FBX)',
      },
      {
        nameZh: 'Sketchfab · 平板电脑',
        nameEn: 'Sketchfab · Tablets',
        url: 'https://sketchfab.com/search?q=tablet+ipad+pro&features=downloadable&sort_by=-likeCount&type=models',
        badge: 'GLB',
        tipZh: '免费可下载平板与手写笔 3D 模型',
        tipEn: 'Free downloadable tablet & stylus 3D models',
      },
      {
        nameZh: 'Sketchfab · 显示器 / 主机',
        nameEn: 'Sketchfab · Monitors & PC',
        url: 'https://sketchfab.com/search?q=computer+monitor+desktop+pc&features=downloadable&sort_by=-likeCount&type=models',
        badge: 'GLB',
        tipZh: '免费可下载桌面显示器、一体机与电脑主机 3D 模型',
        tipEn: 'Free downloadable desktop monitors, iMacs & PC setups',
      },
      {
        nameZh: 'GrabCAD · 工程 CAD 电子库',
        nameEn: 'GrabCAD · CAD Devices',
        url: 'https://grabcad.com/library?query=smartphone+laptop+tablet+monitor',
        badge: 'CAD',
        tipZh: '工程师按实机尺寸建的手机/平板/电脑 CAD 模型（可用 Blender 转 GLB）',
        tipEn: 'Dimensionally accurate CAD device models (convert via Blender to GLB)',
      },
    ],
  },
  {
    id: 'general',
    titleZh: '综合免费 / CC0 3D 模型站',
    titleEn: 'Free & CC0 3D Asset Hubs',
    links: [
      {
        nameZh: 'Poly Haven (CC0)',
        nameEn: 'Poly Haven (CC0)',
        url: 'https://polyhaven.com/models',
        badge: 'CC0',
        tipZh: '100% CC0 免费商用高写实 PBR 3D 资产（直接下 GLB）',
        tipEn: '100% CC0 commercial-safe PBR 3D models (direct GLB)',
      },
      {
        nameZh: 'CGTrader 免费电子区',
        nameEn: 'CGTrader Free Tech',
        url: 'https://www.cgtrader.com/free-3d-models/electronics',
        badge: 'FREE',
        tipZh: 'CGTrader 免费消费电子类 3D 模型（OBJ / FBX / GLB）',
        tipEn: 'CGTrader free electronics 3D models (OBJ / FBX / GLB)',
      },
      {
        nameZh: 'Free3D 免费电子区',
        nameEn: 'Free3D Electronics',
        url: 'https://free3d.com/3d-models/electronics',
        badge: 'FREE',
        tipZh: '免费手机、笔记本、电脑外设 OBJ / FBX 资源',
        tipEn: 'Free phones, laptops & computer hardware (OBJ / FBX)',
      },
      {
        nameZh: 'ambientCG (CC0)',
        nameEn: 'ambientCG (CC0)',
        url: 'https://ambientcg.com/list?type=3DModel',
        badge: 'CC0',
        tipZh: 'CC0 公共领域 3D 模型与贴图素材库',
        tipEn: 'CC0 public-domain 3D models and PBR textures',
      },
    ],
  },
];
