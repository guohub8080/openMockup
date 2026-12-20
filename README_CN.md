<div align="center">

<img src="./book-demo/public/favicon.svg" alt="openMockup Logo" width="72" height="72" />

# openMockup

**运行在浏览器中的开源参数化 3D 样机工作室**

实时构建、打光、贴图并渲染书籍、包装、文创周边与旗舰电子设备，内置 WebGL2 实时 PBR 预览、浏览器 GPU 路径追踪、Blender Cycles 渲染桥以及 MCP / HTTP 自动化控制服务。

[English](./README.md) | **简体中文** · [在线体验](https://guohub8080.github.io/openMockup/)

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![Three.js](https://img.shields.io/badge/Three.js-0.174-000000?style=flat-square&logo=threedotjs&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-22C55E?style=flat-square)

</div>

---

## 核心特性

- **49 款参数化 3D 样机（10 大分类）** — 自由调节长宽高、倒角、卷曲与开合角度且保持 UV 贴图无拉伸变形，并支持直接拖入外部 `.glb / .gltf / .obj / .stl / .fbx / .dae / .ply` 3D 模型。
- **交互式 2D 书页贝塞尔曲线编辑器（`B`）** — 精装书、平装书与骑马钉杂志支持直拖锚点、切线手柄与多块分节翻页，还原自然纸页层次与真实书口。
- **旗舰电子设备与文创周边套件** — 内置 8 种多品牌旗舰手机模组（纯直屏与等深四微曲玻璃、跑道圆角 CNC Type-C 接口、镜面 / 防反光纳米蚀刻 / 重度磨砂类纸膜镀膜）、全面屏平板、轻薄铝合金笔记本、桌面显示器、有底与无底扁平帆布袋以及多款圆形金属徽章。
- **Blender 风格深色工作室界面（中英纯双语）** — 完整视口、左侧 `T` 悬浮工具架、实时联动 3D XYZ 导航球、可拖动大纲/资产/快照面板；通过顶部 `文件 → 界面语言` 一键切换纯中文或纯英文。
- **三引擎出图管线**：
  1. **高清光栅（Studio HD）** — 2× 超采样高分 / 2K / 4K 出图 + 4096 柔光箱阴影 + CAS 照片锐化。
  2. **浏览器 GPU 光追（Path Trace）** — 基于 WebGL2 BVH（`three-gpu-pathtracer`）的多反弹物理路径追踪，支持 AgX / ACES 色调映射与大光圈景深。
  3. **Blender Cycles / EEVEE 桥接** — 一键调用本机 Blender 出图，或导出完整自包含 `.zip` 工程包（`GLB + scene_params.json + render_in_blender.py`）。
- **独立地面阴影与影棚光照** — 内置 6 套程序化 Float32 HDRI 灯光方案、支持自定义 `.hdr / .exr` 导入与透明背景 PNG 输出；每个物体均可独立开关地面投影（互不影响物体间的互相投影）。
- **实时 MCP 与本地 HTTP 控场** — 暴露 18 个控制工具（支持 `Streamable HTTP` 与 `stdio`），支持 AI 智能体或脚本自动摆拍、换图与出图，纯静态部署到 GitHub Pages 后仍可通过本机桥接跨域控制。

---

## 内置样机一览（49 款）

| 分类 | 包含样机 |
| :--- | :--- |
| **书籍与单页** | 精装书、平装书、骑马钉杂志、错层短封面书、圆角平装书、四角卷曲一页纸（独立空白背面） |
| **电子设备、徽章与周边** | 现代旗舰手机（8 种镜头与中框风格）、全面屏平板电脑、轻薄铝合金笔记本、影棚桌面显示器、圆形金属徽章（马口铁/硬边滑面/磁吸/齿纹浮雕）、光盘盒、陶瓷马克杯与咖啡杯 |
| **帆布袋、软袋与纸袋** | 有底帆布手提袋、无底扁平帆布袋、复合软袋（自立袋/风琴袋/枕式袋/四边封小袋）、手提纸袋 |
| **盒子与刀版** | ECMA 折叠纸盒（对插/顺插/精装天地盖 + 矢量 SVG 刀版导出）、6 组独立圆角纸盒、抽屉礼盒、挂卡陈列盒 |
| **医药与软管** | 化妆品压尾软管、参数化玻璃瓶、面霜罐、药片泡罩板、西林瓶与滴管瓶 |
| **食品罐桶与贴标** | 金属易拉罐、锥面无畸变贴标杯（含扇形 SVG 刀版）、酸奶联杯、带提手塑料桶、异形不干胶贴纸、标准木托盘 |
| **CAD / 3D 文字 / 热缩** | 旋转体容器（含剖面与液位）、多截面放样体、矢量挤出徽章、3D 立体文字、参数化工程实体、热缩膜质点弹簧包裹 |
| **装订、画框与文具** | 活页装订本、多折页宣传册（2–6 页）、三角立式展板、名片与卡片堆叠、弧长无框油画布框 |
| **灯光与外部 3D 模型** | 摄影棚区域柔光箱、点光源、聚光灯、外部 3D 模型导入（`.glb/.gltf/.obj/.stl/.fbx/.dae/.ply`） |
| **基础几何体** | 7 种解析几何体（倒角圆柱、螺旋线圈、环面结、空心剖面半球等） |

---

## 快速开始

需要 **Node.js 20+**。

```bash
git clone https://github.com/guohub8080/openMockup.git
cd openMockup/book-demo
npm install
npm run dev
```

浏览器访问 `http://127.0.0.1:5173/` 即可使用。

### 生产构建与本地静态托管

```bash
cd book-demo
npm run build   # TypeScript 检查 + Vite 打包 -> book-demo/dist
npm run serve   # 本地启动静态产物服务（自带 MCP / HTTP 桥接）
```

---

## 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Q` | 选择与轨道旋转视角 |
| `H` / 鼠标中键 / 按住 `空格` | 平移画面（保持相机角度不变） |
| `W` / `E` / `R` | 3D 移动 / 旋转 / 缩放手柄 |
| `F` | 重置 3/4 视角并居中适配全部物体 |
| `T` | 显隐左侧悬浮工具架 |
| `B` | 显隐底部 2D 书页曲线 / 刀版编辑器 |
| `Ctrl+Z` / `Ctrl+Y` | 撤销 / 重做 |
| `Ctrl+S` | 保存 `.openmockup.json` 工程文件 |
| `Del` | 删除当前选中物体 |

---

## MCP 与本地自动化控制

`openMockup` 提供 **18 个实时控制工具**（`get_scene_state`、`list_models`、`add_object`、`update_object_params`、`update_object_transform`、`set_object_floor_shadow`、`set_material_artwork`、`set_material_pbr`、`fit_to_images`、`set_lighting`、`set_camera`、`capture_viewport_png`、`render_photo_png`、`export_glb` 等）。

### 1. 本地开发模式（Streamable HTTP）
运行 `npm run dev` 后，MCP 端点自动在线：
```text
http://127.0.0.1:5173/mcp
```

### 2. MCP `stdio` 客户端配置（Claude Desktop / Cursor / Antigravity）
```json
{
  "mcpServers": {
    "openmockup": {
      "command": "node",
      "args": ["mcp/openmockup-mcp.mjs"],
      "cwd": "<仓库路径>/book-demo"
    }
  }
}
```

### 3. GitHub Pages 静态部署后连接本机 MCP
在本机启动轻量本地桥接服务：
```bash
cd book-demo
npm run bridge
# 监听 http://127.0.0.1:17321（已配置跨域支持静态站点直连）
```
随后打开你部署好的 GitHub Pages 页面即可自动连接，或在顶部 `工具 → MCP 与本地控制 API` 中自定义桥接地址（也支持 `?bridge=http://127.0.0.1:17321` 参数）。

---

## 部署到 GitHub Pages

仓库已预配置 [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) 与相对路径资源构建（[`book-demo/vite.config.ts`](./book-demo/vite.config.ts) 中的 `base: './'`）：

1. 将仓库推送至 GitHub 的 `main` 分支。
2. 打开仓库 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**。
3. 之后每次推送到 `main` 都会自动构建 `book-demo/dist` 并发布上线。

---

## 开源协议

基于 [MIT License](./LICENSE) 开源发布。
