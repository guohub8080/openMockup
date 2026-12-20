<div align="center">

<img src="./book-demo/public/favicon.svg" alt="openMockup Logo" width="72" height="72" />

# openMockup

**Open-Source Parametric 3D Mockup Studio in the Browser**

Build, light, texture, and render books, packaging, merchandise, and flagship electronics with real-time WebGL2 PBR preview, browser GPU path tracing, Blender Cycles export, and an MCP / HTTP automation server.

**English** | [简体中文](./README_CN.md) · [Live Demo](https://guohub8080.github.io/openMockup/)

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![Three.js](https://img.shields.io/badge/Three.js-0.174-000000?style=flat-square&logo=threedotjs&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-22C55E?style=flat-square)

</div>

---

## Highlights

- **49 Parametric 3D Models Across 10 Categories** — resize width, height, thickness, bevels, curves, and materials smoothly without stretching UV artwork, plus drag-and-drop external `.glb / .gltf / .obj / .stl / .fbx / .dae / .ply` import.
- **Interactive 2D Book Curve Editor (`B`)** — sculpt hardcover, paperback, and magazine spreads with draggable Bezier anchors, tangent handles, multi-block page splits, and realistic randomized page edges.
- **Flagship Device & Merchandise Suite** — 8 multi-brand smartphone rear/front archetypes (flat & equal-depth quad-curved glass, stadium CNC USB-C port, Glossy / Anti-Glare Nano-Texture / Matte Paper screen coatings), tablet, slim aluminum laptop, studio display, gusseted & flat canvas tote bags, and round metal pin badges.
- **Blender-Style Dark Workspace (`EN` / `中文`)** — full-height 3D viewport, floating `T` tool shelf, interactive 3D XYZ orientation orb, resizable Outliner / Assets / Snapshots dock, and strict single-language bilingual UI (`File → Language`).
- **3-Engine Render Pipeline**:
  1. **Studio HD** — 2× supersampled HiDPI / 2K / 4K raster output with 4096 softbox shadows and CAS sharpening.
  2. **Browser GPU Path Tracer** — WebGL2 BVH physical path tracing (`three-gpu-pathtracer`) with AgX / ACES tone mapping and optical DoF.
  3. **Blender Cycles / EEVEE Bridge** — export self-contained `.zip` bundles (`GLB + scene_params.json + render_in_blender.py`) or invoke local Blender directly.
- **Dedicated Floor Shadow & Studio Lighting** — 6 procedural Float32 HDRI rigs, custom `.hdr / .exr` upload, transparent Alpha PNG backdrop, and per-object floor shadow toggles (without affecting inter-object shadows).
- **Live MCP & HTTP Remote Control** — 18 tools (`Streamable HTTP` + `stdio`) for AI agents and scripts, working both locally and with static GitHub Pages deployments via the localhost bridge.

---

## Model Catalog (49 Built-In Generators)

| Category | Models |
| :--- | :--- |
| **Books & Sheets** | Hardcover Book, Paperback Book, Saddle-Stitched Magazine, Stepback Book, Round-Corner Paperback, Single Paper Sheet (4-Corner Curl & Blank Back) |
| **Devices, Badges & Merch** | Flagship Smartphone (8 archetypes), Pro Aluminum Tablet, Slim Aluminum Laptop, Studio Desktop Display, Round Metal Pin Badge, Optical Disc Cases, Ceramic Mug & Coffee Cup |
| **Tote, Pouches & Bags** | Gusseted Canvas Tote Bag, Flat No-Gusset Canvas Tote, Stand-Up / Gusseted / Pillow / Sachet Flexible Pouches, Paper Shopping Bag |
| **Boxes & Dielines** | ECMA Folding Cartons (Reverse/Straight Tuck + RigidBox + SVG Dieline), Rounded Box (6 Radii), Sliding Drawer Box, Tagged Retail Box |
| **Pharma & Tubes** | Cosmetic Squeeze Tube, Glass Bottle, Cream Jar, Pills Blister Pack, Pharma Vial & Dropper Cap |
| **Cans, Jars & Labels** | Aluminum Beverage Can, Conical Label Wrap (with SVG fan dieline), Yogurt Multi-Pack, Plastic Pail/Bucket, Die-Cut Sticker, Wooden Pallet |
| **CAD / 3D Text / Shrink** | Lathe + Liquid Fill, Multi-Section Loft, Beveled 2D Extrude, 3D Extruded Text, Engineering Solid, Thermal Mass-Spring ShrinkWrap |
| **Binding & Stationery** | Spiral/Wire/Comb Binder, Multi-Fold Brochure (2–6 panels), Easel Back Display Stand, Cards / Fan / Stack, Gallery Wrap Canvas |
| **Lights & 3D Import** | Studio Softbox Area Light, Point / Omni Light, Spot Light, Embedded External 3D Model (`.glb/.gltf/.obj/.stl/.fbx/.dae/.ply`) |
| **Primitives** | 7 Analytical Primitives (Beveled Cylinder, Helix Coil, Torus Knot, Cutaway Hemisphere, etc.) |

---

## Quick Start

Requires **Node.js 20+**.

```bash
git clone https://github.com/guohub8080/openMockup.git
cd openMockup/book-demo
npm install
npm run dev
```

Open `http://127.0.0.1:5173/` in your browser.

### Production Build & Local Static Server

```bash
cd book-demo
npm run build   # TypeScript check + Vite bundle -> book-demo/dist
npm run serve   # Serve book-demo/dist locally with MCP/HTTP bridge
```

---

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `Q` | Select & Orbit mode |
| `H` / Middle-Mouse / Hold `Space` | Pan view (keep camera angle fixed) |
| `W` / `E` / `R` | Move / Rotate / Scale 3D gizmo |
| `F` | Reset 3/4 view & frame all objects |
| `T` | Toggle left floating tool shelf |
| `B` | Toggle 2D Book Curve / Dieline editor |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo |
| `Ctrl+S` | Save `.openmockup.json` project |
| `Del` | Delete selected object |

---

## MCP & Local Automation

`openMockup` exposes **18 live control tools** (`get_scene_state`, `list_models`, `add_object`, `update_object_params`, `update_object_transform`, `set_object_floor_shadow`, `set_material_artwork`, `set_material_pbr`, `fit_to_images`, `set_lighting`, `set_camera`, `capture_viewport_png`, `render_photo_png`, `export_glb`, etc.).

### 1. Local Dev Server (Streamable HTTP)
While `npm run dev` is active, connect MCP clients to:
```text
http://127.0.0.1:5173/mcp
```

### 2. MCP `stdio` Configuration (Claude Desktop / Cursor / Antigravity)
```json
{
  "mcpServers": {
    "openmockup": {
      "command": "node",
      "args": ["mcp/openmockup-mcp.mjs"],
      "cwd": "<path-to-repo>/book-demo"
    }
  }
}
```

### 3. Connecting MCP to Static GitHub Pages Deployments
Start the lightweight localhost bridge on your computer:
```bash
cd book-demo
npm run bridge
# Listens on http://127.0.0.1:17321 (CORS-enabled for static origins)
```
Then open your hosted GitHub Pages site (or pass `?bridge=http://127.0.0.1:17321` / configure via `Tools → MCP & Local Control Server`).

---

## Deploy to GitHub Pages

[`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) and `base: './'` in [`book-demo/vite.config.ts`](./book-demo/vite.config.ts) are preconfigured:

1. Push to GitHub (`main` branch).
2. In **Settings → Pages → Build and deployment → Source**, select **GitHub Actions**.
3. Every push to `main` automatically builds `book-demo/dist` and publishes it to GitHub Pages.

---

## Project Structure

```text
.
├── .github/workflows/deploy.yml   # Automated GitHub Pages CI/CD
├── book-demo/                     # Main Vite + React 19 + Three.js studio app
│   ├── mcp/                       # MCP stdio server, localhost bridge & static server
│   ├── public/favicon.svg         # Brand vector emblem
│   └── src/
│       ├── book/                  # Parametric book geometry, Bezier curves & 2D solver
│       ├── components/            # Blender-style dark workspace UI & modals
│       ├── models/                # 49 parametric 3D model generators & PBR materials
│       ├── render/                # Studio HD, WebGL2 GPU Path Tracer & Blender bridge
│       ├── scene/                 # Three.js stage, HDRI rigs, contact shadows & decals
│       └── studio/                # Controller, TanStack stores, i18n & remote bridge
├── LICENSE                        # MIT License
├── README.md                      # English documentation
└── README_CN.md                   # Chinese documentation
```

---

## License

Released under the [MIT License](./LICENSE).
