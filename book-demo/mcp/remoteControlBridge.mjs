/**
 * openMockup Local Control & MCP Streamable HTTP Bridge (Zero-Dependency Node.js ESM).
 *
 * Mounts cleanly inside Vite dev server (`vite.config.ts`) AND standalone production server
 * (`mcp/serve-dist.mjs`), providing BOTH:
 *   1. Local REST Control API:
 *        GET  /api/remote/status
 *        GET  /api/remote/tools
 *        POST /api/remote/command   { tool, args, timeoutMs? }
 *   2. Real Model Context Protocol (MCP) Streamable HTTP JSON-RPC 2.0 endpoint:
 *        POST /mcp                  (initialize, ping, tools/list, tools/call)
 *   3. Live Browser SSE Command Channel:
 *        GET  /api/remote/events    (Server-Sent Events pushing commands to active browser tab)
 *        POST /api/remote/result    (Browser posts back execution results / PNG / GLB payloads)
 */
import fs from 'node:fs';
import path from 'node:path';

export const MCP_SERVER_INFO = {
  name: 'openmockup',
  version: '1.0.0',
};

export const REMOTE_TOOL_DEFINITIONS = [
  {
    name: 'get_scene_state',
    description:
      'Inspect the live openMockup 3D studio state: all scene objects (uid, name, modelId, visible, castFloorShadow, params, transform, artwork slots), selected uid, active camera pose, lighting & floor shadow settings, and current workspace mode.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'list_models',
    description:
      'List all available parametric 3D mockup models (books, single paper sheet, boxes, pouches, cans, bottles, mugs, stationery, devices, lights) with their modelId, category, name, default params, and artwork slot keys.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description:
            'Optional category filter: books, boxes, flexibles, pharma, food, cad, stationery, media, lights-import, primitives, books-legacy',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'clear_scene',
    description: 'Remove all 3D objects and lights from the studio stage.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'add_object',
    description:
      'Add (or replace selected with) a parametric 3D mockup model such as book-paperback, book-hardcover, book-magazine, paper-sheet, dieline-box, food-beverage-can, media-mug-cup, light-area, etc.',
    inputSchema: {
      type: 'object',
      required: ['modelId'],
      properties: {
        modelId: { type: 'string', description: 'Model ID from list_models (e.g. "paper-sheet", "book-paperback", "dieline-box")' },
        params: { type: 'object', description: 'Optional parametric geometry overrides (width, height, preset, curlBottomRight, etc.)' },
        transform: {
          type: 'object',
          description: 'Optional transform override { x, y, z, rx, ry, rz, sx, sy, sz } in cm / degrees',
        },
        standing: { type: 'boolean', description: 'Stand upright on floor when applicable (e.g. closed books)' },
        replaceSelected: { type: 'boolean', description: 'If true, replace the currently selected object instead of adding a new one' },
        putOnFloor: { type: 'boolean', description: 'Automatically drop the lowest vertex onto floor Y = 0' },
        castFloorShadow: { type: 'boolean', description: 'Whether this object projects onto the studio floor (default true)' },
        frameAll: { type: 'boolean', description: 'Auto-frame camera to fit the stage after adding (default true)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'select_object',
    description: 'Select an active scene object by uid (e.g. "item-1") or zero-based index.',
    inputSchema: {
      type: 'object',
      properties: {
        uid: { type: 'string', description: 'Object uid' },
        index: { type: 'number', description: 'Zero-based object index if uid is omitted' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'delete_object',
    description: 'Delete a scene object by uid (or the currently selected object if uid is omitted).',
    inputSchema: {
      type: 'object',
      properties: {
        uid: { type: 'string', description: 'Object uid to delete (defaults to selected object)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'update_object_params',
    description:
      'Update one or more parametric geometry parameters on an object (e.g. width, height, thickness, preset, curlTopLeft, curlBottomRight, standing).',
    inputSchema: {
      type: 'object',
      required: ['params'],
      properties: {
        uid: { type: 'string', description: 'Target object uid (defaults to currently selected object)' },
        params: { type: 'object', description: 'Key-value map of geometry parameters to patch' },
        reframe: { type: 'boolean', description: 'Reframe camera after geometry update (default false)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'update_object_transform',
    description: 'Update object position (x,y,z cm), rotation (rx,ry,rz deg), scale (sx,sy,sz), or snap onto floor Y=0.',
    inputSchema: {
      type: 'object',
      properties: {
        uid: { type: 'string', description: 'Target object uid (defaults to selected object)' },
        x: { type: 'number' },
        y: { type: 'number' },
        z: { type: 'number' },
        rx: { type: 'number' },
        ry: { type: 'number' },
        rz: { type: 'number' },
        sx: { type: 'number' },
        sy: { type: 'number' },
        sz: { type: 'number' },
        uniformScale: { type: 'boolean' },
        putOnFloor: { type: 'boolean', description: 'Drop object onto Y=0 after applying transform' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'set_object_floor_shadow',
    description:
      'Toggle whether a single object casts a shadow onto the studio floor (Y=0). Never affects inter-object shadows.',
    inputSchema: {
      type: 'object',
      required: ['castFloorShadow'],
      properties: {
        uid: { type: 'string', description: 'Target object uid (defaults to selected object)' },
        castFloorShadow: { type: 'boolean' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'set_material_artwork',
    description:
      'Apply a local image file (imagePath) or dataUrl onto a model artwork slot (e.g. frontCover, backCover, spine, paperFront, paperBack, cartonOuter, canLabel).',
    inputSchema: {
      type: 'object',
      required: ['slotKey'],
      properties: {
        uid: { type: 'string', description: 'Target object uid (defaults to selected object)' },
        slotKey: { type: 'string', description: 'Artwork slot key (check get_scene_state -> artworkSlots)' },
        imagePath: { type: 'string', description: 'Absolute local path to PNG/JPG/WebP/SVG file on disk' },
        dataUrl: { type: 'string', description: 'Optional inline data:image/... URL (alternative to imagePath)' },
        filename: { type: 'string', description: 'Optional display filename when using dataUrl' },
        clear: { type: 'boolean', description: 'Set true to remove custom artwork from this slot' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'set_material_pbr',
    description: 'Override PBR material properties (color hex, roughness, metalness, clearcoat, transmission, ior, opacity, UV transform) on a material slot.',
    inputSchema: {
      type: 'object',
      required: ['slotKey'],
      properties: {
        uid: { type: 'string', description: 'Target object uid (defaults to selected object)' },
        slotKey: { type: 'string', description: 'Material slot key' },
        override: {
          type: 'object',
          description:
            'PBR override { color, roughness, metalness, clearcoat, transmission, ior, opacity, uvOffsetX, uvOffsetY, uvScaleX, uvScaleY, uvRotation, uvRepeat }',
        },
        reset: { type: 'boolean', description: 'Set true to reset PBR overrides on this slot' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'fit_to_images',
    description: 'Automatically adjust the object physical width/height to match uploaded artwork aspect ratios.',
    inputSchema: {
      type: 'object',
      properties: {
        uid: { type: 'string', description: 'Target object uid (defaults to selected object)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'set_lighting',
    description:
      'Update studio backdrop (transparent, white, obsidian, cream, real-scene), HDRI preset, exposure, sun light, and floor shadow parameters (showFloor, floorShadowOpacity, floorShadowContact, floorShadowHalo, floorShadowSoftness, floorShadowSpread, floorShadowDirectional, floorShadowColor).',
    inputSchema: {
      type: 'object',
      required: ['patch'],
      properties: {
        patch: { type: 'object', description: 'Partial StudioLightParams patch' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'set_camera',
    description:
      'Control camera position, target, FOV, projection (perspective/orthographic), preset (studio/top/spine/foreEdge), frameAll, or screen-space panDelta [dx, dy].',
    inputSchema: {
      type: 'object',
      properties: {
        position: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
        target: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
        fov: { type: 'number' },
        projection: { type: 'string', enum: ['perspective', 'orthographic'] },
        preset: { type: 'string', enum: ['studio', 'top', 'spine', 'foreEdge'] },
        axis: { type: 'string', enum: ['+x', '-x', '+y', '-y', '+z', '-z'] },
        frameAll: { type: 'boolean' },
        panDelta: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'capture_viewport_png',
    description:
      'Capture an instant lossless PNG screenshot of the live 3D WebGL viewport (preserving transparent alpha if backdrop is transparent) and save it locally.',
    inputSchema: {
      type: 'object',
      properties: {
        outputPath: { type: 'string', description: 'Optional absolute file path to write the PNG (defaults to exports/remote/<timestamp>_viewport.png)' },
        includeImage: { type: 'boolean', description: 'Include base64 PNG image block in MCP response (default true)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'render_photo_png',
    description:
      'Render a high-definition multi-sample Studio HD PNG (AgX/ACES tone mapping, 2x SSAA, CAS sharpening, soft studio floor shadows, transparent alpha support) and save it locally.',
    inputSchema: {
      type: 'object',
      properties: {
        resolution: {
          type: 'string',
          enum: ['viewport', '1920x1080', '2560x1440', '3840x2160', '4096x4096'],
          description: 'Output pixel resolution (default "viewport")',
        },
        samples: { type: 'number', description: 'Multi-sample count 8..128 (default 32)' },
        backdrop: { type: 'string', enum: ['transparent', 'white', 'obsidian', 'cream', 'real-scene'] },
        supersample: { type: 'number', enum: [1, 2] },
        sharpness: { type: 'number' },
        exposure: { type: 'number' },
        toneMapping: { type: 'string', enum: ['agx', 'aces'] },
        outputPath: { type: 'string', description: 'Optional absolute file path to write the rendered PNG' },
        includeImage: { type: 'boolean', description: 'Include base64 PNG image block in MCP response (default true)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'export_glb',
    description: 'Export the live 3D mockup scene as a binary GLB mesh file saved to disk.',
    inputSchema: {
      type: 'object',
      properties: {
        outputPath: { type: 'string', description: 'Optional absolute file path to write the .glb file' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'run_script',
    description: 'Run a JavaScript snippet inside the openMockup studio scripting context (studio.clear, studio.add, studio.setCamera, etc.).',
    inputSchema: {
      type: 'object',
      required: ['code'],
      properties: {
        code: { type: 'string', description: 'JavaScript automation snippet using the `studio` helper object' },
      },
      additionalProperties: false,
    },
  },
];

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Mcp-Session-Id');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.end(JSON.stringify(body));
}

function readJsonBody(req, maxBytes = 64 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) {
        reject(new Error(`Request payload exceeded ${Math.round(maxBytes / (1024 * 1024))} MB limit`));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function mimeFromExt(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.bmp') return 'image/bmp';
  if (ext === '.gif') return 'image/gif';
  return 'application/octet-stream';
}

const BROADCAST_MUTATION_TOOLS = new Set([
  'set_lighting',
  'set_camera',
  'add_object',
  'update_object_params',
  'update_object_transform',
  'set_object_floor_shadow',
  'set_material_artwork',
  'set_material_pbr',
  'fit_to_images',
  'select_object',
  'delete_object',
  'clear_scene',
  'run_script',
]);

export function createRemoteControlHandler(options = {}) {
  const exportsRootDir = options.exportsRootDir || path.resolve(process.cwd(), 'exports', 'remote');

  /** @type {Map<string, { id: string, res: import('node:http').ServerResponse, connectedAt: string, connectedMs: number, visible: boolean, focused: boolean, lastActiveAt: number, userAgent: string, heartbeat: NodeJS.Timeout }>} */
  const sseClients = new Map();
  /** @type {Map<string, { resolve: Function, reject: Function, timer: NodeJS.Timeout, tool: string, startedAt: number }>} */
  const pendingCommands = new Map();
  /** @type {Array<{ id: string, tool: string, ok: boolean, elapsedMs: number, at: string, error?: string }>} */
  const recentLog = [];

  let clientSeq = 1;
  let cmdSeq = 1;

  function recordLog(entry) {
    recentLog.unshift(entry);
    if (recentLog.length > 30) recentLog.length = 30;
  }

  function getActiveClient() {
    // Prefer focused+visible tab first, then visible tab, then most recently active/connected
    let best = null;
    let bestRank = -1;
    let bestTime = -1;
    for (const c of sseClients.values()) {
      const rank = c.focused && c.visible ? 3 : c.visible ? 2 : c.focused ? 1 : 0;
      const t = c.lastActiveAt || c.connectedMs || 0;
      if (rank > bestRank || (rank === bestRank && t >= bestTime)) {
        best = c;
        bestRank = rank;
        bestTime = t;
      }
    }
    return best;
  }

  function preprocessArgs(tool, rawArgs) {
    const args = rawArgs && typeof rawArgs === 'object' ? { ...rawArgs } : {};
    if (tool === 'set_material_artwork' && typeof args.imagePath === 'string' && args.imagePath.trim()) {
      const resolved = path.resolve(args.imagePath.trim());
      if (!fs.existsSync(resolved)) {
        throw new Error(`Image file not found on disk: ${resolved}`);
      }
      const buf = fs.readFileSync(resolved);
      const mime = mimeFromExt(resolved);
      args.dataUrl = `data:${mime};base64,${buf.toString('base64')}`;
      args.filename = args.filename || path.basename(resolved);
    }
    return args;
  }

  function postprocessResult(tool, rawArgs, rawResult) {
    const res = rawResult && typeof rawResult === 'object' ? { ...rawResult } : rawResult;
    if (!res || typeof res !== 'object') return { payload: res, imageBase64: null };

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    let imageBase64 = null;

    if ((tool === 'capture_viewport_png' || tool === 'render_photo_png') && typeof res.pngBase64 === 'string') {
      imageBase64 = res.pngBase64;
      const defaultName = `${stamp}_${tool === 'render_photo_png' ? 'render' : 'viewport'}.png`;
      const targetPath =
        rawArgs && typeof rawArgs.outputPath === 'string' && rawArgs.outputPath.trim()
          ? path.resolve(rawArgs.outputPath.trim())
          : path.join(exportsRootDir, defaultName);
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      const buf = Buffer.from(res.pngBase64, 'base64');
      fs.writeFileSync(targetPath, buf);
      delete res.pngBase64;
      res.filePath = targetPath;
      res.bytes = buf.length;
    } else if (tool === 'export_glb' && typeof res.glbBase64 === 'string') {
      const targetPath =
        rawArgs && typeof rawArgs.outputPath === 'string' && rawArgs.outputPath.trim()
          ? path.resolve(rawArgs.outputPath.trim())
          : path.join(exportsRootDir, `${stamp}_scene.glb`);
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      const buf = Buffer.from(res.glbBase64, 'base64');
      fs.writeFileSync(targetPath, buf);
      delete res.glbBase64;
      res.filePath = targetPath;
      res.bytes = buf.length;
    }

    return { payload: res, imageBase64 };
  }

  async function executeToolOnBrowser(tool, rawArgs = {}, timeoutMs) {
    if (!REMOTE_TOOL_DEFINITIONS.some((t) => t.name === tool)) {
      throw new Error(`Unknown openMockup tool "${tool}". Call list_models or tools/list to inspect available tools.`);
    }

    const client = getActiveClient();
    if (!client) {
      throw new Error(
        'No active openMockup browser tab connected. Open http://127.0.0.1:5173/ in a browser so the WebGL studio can execute commands.',
      );
    }

    const preparedArgs = preprocessArgs(tool, rawArgs);
    const id = `cmd-${Date.now()}-${cmdSeq++}`;
    const effTimeout =
      typeof timeoutMs === 'number' && timeoutMs > 0
        ? timeoutMs
        : tool === 'render_photo_png'
          ? 120_000
          : 25_000;

    const startedAt = Date.now();
    const rawResult = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingCommands.delete(id);
        reject(new Error(`Timed out after ${Math.round(effTimeout / 1000)}s waiting for browser to complete "${tool}"`));
      }, effTimeout);

      pendingCommands.set(id, { resolve, reject, timer, tool, startedAt });

      const frame = `event: command\ndata: ${JSON.stringify({ id, tool, args: preparedArgs })}\n\n`;
      try {
        client.res.write(frame);
      } catch (err) {
        clearTimeout(timer);
        pendingCommands.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
        return;
      }

      // Mirror scene/lighting/camera mutations to all other open tabs so every visible viewport updates live!
      if (BROADCAST_MUTATION_TOOLS.has(tool) && sseClients.size > 1) {
        const mirrorFrame = `event: command\ndata: ${JSON.stringify({ id, tool, args: preparedArgs, mirror: true })}\n\n`;
        for (const other of sseClients.values()) {
          if (other.id === client.id) continue;
          try {
            other.res.write(mirrorFrame);
          } catch {
            clearInterval(other.heartbeat);
            sseClients.delete(other.id);
          }
        }
      }
    });

    const elapsedMs = Date.now() - startedAt;
    const { payload, imageBase64 } = postprocessResult(tool, rawArgs, rawResult);
    recordLog({ id, tool, ok: true, elapsedMs, at: new Date().toISOString() });
    return { payload, imageBase64, elapsedMs };
  }

  async function handleMcpJsonRpc(rpc) {
    const id = rpc?.id ?? null;
    const method = String(rpc?.method || '');
    const params = rpc?.params && typeof rpc.params === 'object' ? rpc.params : {};

    if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
      return null; // JSON-RPC notification: no response body required
    }

    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: typeof params.protocolVersion === 'string' ? params.protocolVersion : '2024-11-05',
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: MCP_SERVER_INFO,
        },
      };
    }

    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: REMOTE_TOOL_DEFINITIONS,
        },
      };
    }

    if (method === 'tools/call') {
      const toolName = String(params.name || '');
      const toolArgs = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      try {
        const { payload, imageBase64 } = await executeToolOnBrowser(toolName, toolArgs);
        const content = [
          {
            type: 'text',
            text: JSON.stringify(payload, null, 2),
          },
        ];
        if (imageBase64 && toolArgs.includeImage !== false) {
          content.push({
            type: 'image',
            data: imageBase64,
            mimeType: 'image/png',
          });
        }
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content,
            isError: false,
          },
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        recordLog({ id: `err-${Date.now()}`, tool: toolName || 'unknown', ok: false, elapsedMs: 0, at: new Date().toISOString(), error: msg });
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: `Error: ${msg}` }],
            isError: true,
          },
        };
      }
    }

    return {
      jsonrpc: '2.0',
      id,
      error: {
        code: -32601,
        message: `Method not found: ${method}`,
      },
    };
  }

  /** Express/Connect/Vite-compatible middleware: returns true if handled, false to call next() */
  async function handleRequest(req, res) {
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = urlObj.pathname;

    if (!pathname.startsWith('/api/remote/') && pathname !== '/mcp') {
      return false;
    }

    // Handle CORS & Chrome Private Network Access (HTTPS GitHub Pages -> http://127.0.0.1) preflight cleanly
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Mcp-Session-Id');
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
      res.end();
      return true;
    }

    // 1. Live Browser SSE Command Stream
    if (req.method === 'GET' && pathname === '/api/remote/events') {
      const clientId = `client-${clientSeq++}`;
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
      res.flushHeaders?.();

      res.write(`event: connected\ndata: ${JSON.stringify({ clientId, server: MCP_SERVER_INFO })}\n\n`);

      const heartbeat = setInterval(() => {
        try {
          res.write(`: heartbeat ${Date.now()}\n\n`);
        } catch {
          clearInterval(heartbeat);
          sseClients.delete(clientId);
        }
      }, 15_000);

      const nowMs = Date.now();
      sseClients.set(clientId, {
        id: clientId,
        res,
        connectedAt: new Date(nowMs).toISOString(),
        connectedMs: nowMs,
        visible: true,
        focused: false,
        lastActiveAt: nowMs,
        userAgent: String(req.headers['user-agent'] || '').slice(0, 80),
        heartbeat,
      });

      req.on('close', () => {
        clearInterval(heartbeat);
        sseClients.delete(clientId);
      });
      return true;
    }

    // 1b. Browser Tab Visibility / Focus State Update
    if (req.method === 'POST' && pathname === '/api/remote/client-state') {
      try {
        const body = await readJsonBody(req);
        const target = sseClients.get(String(body.clientId || ''));
        if (target) {
          if (typeof body.visible === 'boolean') target.visible = body.visible;
          if (typeof body.focused === 'boolean') target.focused = body.focused;
          if (target.focused || target.visible) target.lastActiveAt = Date.now();
        }
        sendJson(res, 200, { ok: true });
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return true;
    }

    // 2. Browser Result Callback
    if (req.method === 'POST' && pathname === '/api/remote/result') {
      try {
        const body = await readJsonBody(req);
        const id = String(body.id || '');
        const pending = pendingCommands.get(id);
        if (pending) {
          clearTimeout(pending.timer);
          pendingCommands.delete(id);
          if (body.ok) {
            pending.resolve(body.result);
          } else {
            const errMsg = String(body.error || 'Unknown browser command error');
            recordLog({
              id,
              tool: pending.tool,
              ok: false,
              elapsedMs: Date.now() - pending.startedAt,
              at: new Date().toISOString(),
              error: errMsg,
            });
            pending.reject(new Error(errMsg));
          }
        }
        sendJson(res, 200, { ok: true });
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return true;
    }

    // 3. Bridge Health & Connected Client Status
    if (req.method === 'GET' && pathname === '/api/remote/status') {
      const host = req.headers.host || '127.0.0.1:5173';
      const active = getActiveClient();
      const clients = Array.from(sseClients.values()).map((c) => ({
        id: c.id,
        connectedAt: c.connectedAt,
        visible: c.visible,
        focused: c.focused,
        lastActiveAt: c.lastActiveAt,
      }));
      sendJson(res, 200, {
        ok: true,
        server: MCP_SERVER_INFO,
        connected: clients.length > 0,
        activeClientId: active ? active.id : null,
        clientCount: clients.length,
        clients,
        toolsCount: REMOTE_TOOL_DEFINITIONS.length,
        exportsDir: exportsRootDir,
        endpoints: {
          mcpHttp: `http://${host}/mcp`,
          httpCommand: `http://${host}/api/remote/command`,
          tools: `http://${host}/api/remote/tools`,
          status: `http://${host}/api/remote/status`,
        },
        recentLog,
      });
      return true;
    }

    // 4. Discover Available Tools
    if (req.method === 'GET' && pathname === '/api/remote/tools') {
      sendJson(res, 200, {
        ok: true,
        count: REMOTE_TOOL_DEFINITIONS.length,
        tools: REMOTE_TOOL_DEFINITIONS,
      });
      return true;
    }

    // 5. Direct Local HTTP REST Command Execution
    if (req.method === 'POST' && pathname === '/api/remote/command') {
      try {
        const body = await readJsonBody(req);
        const tool = String(body.tool || body.name || '');
        const args = body.args ?? body.arguments ?? {};
        const timeoutMs = typeof body.timeoutMs === 'number' ? body.timeoutMs : undefined;
        const { payload, elapsedMs } = await executeToolOnBrowser(tool, args, timeoutMs);
        sendJson(res, 200, { ok: true, tool, elapsedMs, result: payload });
      } catch (err) {
        sendJson(res, 200, {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      return true;
    }

    // 6. MCP Streamable HTTP JSON-RPC 2.0 Endpoint (`/mcp`)
    if (pathname === '/mcp') {
      if (req.method === 'GET') {
        sendJson(res, 200, {
          name: MCP_SERVER_INFO.name,
          version: MCP_SERVER_INFO.version,
          transport: 'streamable-http',
          protocol: 'jsonrpc-2.0',
          connectedBrowserClients: sseClients.size,
          toolsCount: REMOTE_TOOL_DEFINITIONS.length,
        });
        return true;
      }
      if (req.method === 'DELETE') {
        res.statusCode = 200;
        res.end();
        return true;
      }
      if (req.method === 'POST') {
        try {
          const body = await readJsonBody(req);
          if (Array.isArray(body)) {
            const replies = [];
            for (const item of body) {
              const r = await handleMcpJsonRpc(item);
              if (r !== null) replies.push(r);
            }
            if (replies.length === 0) {
              res.statusCode = 202;
              res.end();
            } else {
              sendJson(res, 200, replies);
            }
          } else {
            const reply = await handleMcpJsonRpc(body);
            if (reply === null) {
              res.statusCode = 202;
              res.end();
            } else {
              sendJson(res, 200, reply);
            }
          }
        } catch (err) {
          sendJson(res, 400, {
            jsonrpc: '2.0',
            id: null,
            error: {
              code: -32700,
              message: err instanceof Error ? err.message : 'Parse error',
            },
          });
        }
        return true;
      }
    }

    return false;
  }

  return {
    handleRequest,
    executeToolOnBrowser,
    getClientCount: () => sseClients.size,
  };
}
