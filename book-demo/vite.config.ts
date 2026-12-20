import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
// @ts-expect-error — pure Node ESM bridge shared with standalone production & MCP stdio server
import { createRemoteControlHandler } from './mcp/remoteControlBridge.mjs';

function discoverBlenderExecutable(customPath?: string): { executable: string | null; version: string | null; searched: string[] } {
  const searched: string[] = [];
  const candidates: string[] = [];

  if (customPath && customPath.trim()) {
    candidates.push(customPath.trim().replace(/^"(.*)"$/, '$1'));
  }

  // Standard Windows Blender Foundation install directories (newest version first)
  const progDirs = ['C:\\Program Files\\Blender Foundation', 'D:\\Program Files\\Blender Foundation'];
  for (const dir of progDirs) {
    searched.push(dir);
    if (fs.existsSync(dir)) {
      try {
        const subdirs = fs
          .readdirSync(dir, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => d.name)
          .sort()
          .reverse();
        for (const sub of subdirs) {
          candidates.push(path.join(dir, sub, 'blender.exe'));
        }
      } catch {
        // ignore unreadable directories
      }
    }
  }

  // Scoop / Steam / macOS / Linux common locations
  const extraPaths = [
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Blender Foundation', 'Blender', 'blender.exe'),
    path.join(process.env.USERPROFILE || '', 'scoop', 'shims', 'blender.exe'),
    'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Blender\\blender.exe',
    'D:\\SteamLibrary\\steamapps\\common\\Blender\\blender.exe',
    '/Applications/Blender.app/Contents/MacOS/Blender',
    '/usr/bin/blender',
  ];
  for (const ep of extraPaths) {
    if (ep) candidates.push(ep);
  }

  // Also test PATH lookup
  candidates.push(process.platform === 'win32' ? 'blender.exe' : 'blender');
  searched.push('System PATH (blender)');

  for (const cand of candidates) {
    const isAbsolute = path.isAbsolute(cand);
    if (isAbsolute && !fs.existsSync(cand)) continue;
    try {
      const out = execFileSync(cand, ['--version'], { timeout: 5000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      const firstLine = out.split(/\r?\n/).find((l) => l.trim().length > 0)?.trim() || 'Blender detected';
      return { executable: cand, version: firstLine, searched };
    } catch {
      // keep searching
    }
  }

  return { executable: null, version: null, searched };
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function runBlenderCli(
  executable: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
): Promise<{ exitCode: number; stdout: string; elapsedMs: number }> {
  const t0 = Date.now();
  const logs: string[] = [];
  return new Promise((resolve) => {
    const child = spawn(executable, args, { cwd, windowsHide: true });
    child.stdout.on('data', (d: Buffer) => logs.push(d.toString('utf8')));
    child.stderr.on('data', (d: Buffer) => logs.push(d.toString('utf8')));

    const timer = setTimeout(() => {
      child.kill();
      logs.push(`\n[TIMEOUT] Blender process exceeded ${Math.round(timeoutMs / 1000)}s limit.`);
      resolve({ exitCode: -1, stdout: logs.join('').slice(-5000), elapsedMs: Date.now() - t0 });
    }, timeoutMs);

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ exitCode: code ?? -1, stdout: logs.join('').slice(-5000), elapsedMs: Date.now() - t0 });
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      logs.push(`\n[SPAWN ERROR] ${err.message}`);
      resolve({ exitCode: -1, stdout: logs.join('').slice(-5000), elapsedMs: Date.now() - t0 });
    });
  });
}

function blenderBridgePlugin(): Plugin {
  const remoteBridge = createRemoteControlHandler({
    exportsRootDir: path.resolve(process.cwd(), 'exports', 'remote'),
  });

  return {
    name: 'local-blender-and-mcp-bridge',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (await remoteBridge.handleRequest(req, res)) {
          return;
        }
        const urlObj = new URL(req.url || '/', 'http://127.0.0.1');

        if (req.method === 'GET' && urlObj.pathname === '/api/blender/status') {
          const customPath = urlObj.searchParams.get('customPath') || '';
          const found = discoverBlenderExecutable(customPath);
          sendJson(res, 200, {
            installed: Boolean(found.executable),
            executable: found.executable,
            version: found.version,
            searched: found.searched,
          });
          return;
        }

        if (req.method === 'POST' && urlObj.pathname === '/api/blender/open-blend') {
          try {
            const body = await readJsonBody(req);
            const blendPath = String(body.blendPath || '');
            const customPath = String(body.customBlenderPath || '');
            const found = discoverBlenderExecutable(customPath);
            if (!found.executable) {
              sendJson(res, 200, { ok: false, error: '未检测到本机 Blender 可执行文件。' });
              return;
            }
            if (!blendPath || !fs.existsSync(blendPath)) {
              sendJson(res, 200, { ok: false, error: `未找到工程文件: ${blendPath}` });
              return;
            }
            const gui = spawn(found.executable, [blendPath], {
              cwd: path.dirname(blendPath),
              detached: true,
              windowsHide: false,
              stdio: 'ignore',
            });
            gui.unref();
            sendJson(res, 200, { ok: true, blendPath, executable: found.executable });
          } catch (err) {
            sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
          }
          return;
        }

        if (req.method === 'POST' && urlObj.pathname === '/api/blender/render') {
          try {
            const body = await readJsonBody(req);
            const rawMode = String(body.mode || 'render');
            const mode: 'render' | 'open-gui' | 'save-bundle' =
              rawMode === 'save-bundle' ? 'save-bundle' : rawMode === 'open-gui' ? 'open-gui' : 'render';
            const modelId = String(body.modelId || 'model').replace(/[^a-z0-9-_]/gi, '_');
            const glbBase64 = String(body.glbBase64 || '');
            const paramsJson = String(body.paramsJson || '{}');
            const pythonScript = String(body.pythonScript || '');
            const batScript = String(body.batScript || '');
            const openBatScript = String(body.openBatScript || '');
            const customPath = String(body.customBlenderPath || '');

            const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            const exportDir = path.resolve(process.cwd(), 'exports', `${stamp}_${modelId}`);
            const latestDir = path.resolve(process.cwd(), 'exports', 'latest');
            fs.mkdirSync(exportDir, { recursive: true });
            fs.mkdirSync(latestDir, { recursive: true });

            const glbBuf = Buffer.from(glbBase64, 'base64');
            const writeBundleFiles = (dir: string) => {
              fs.writeFileSync(path.join(dir, 'model.glb'), glbBuf);
              fs.writeFileSync(path.join(dir, 'scene_params.json'), paramsJson, 'utf8');
              fs.writeFileSync(path.join(dir, 'render_in_blender.py'), pythonScript, 'utf8');
              fs.writeFileSync(path.join(dir, 'run_blender_render.bat'), batScript, 'utf8');
              if (openBatScript) {
                fs.writeFileSync(path.join(dir, 'open_in_blender.bat'), openBatScript, 'utf8');
              }
            };
            writeBundleFiles(exportDir);
            writeBundleFiles(latestDir);

            const pyPath = path.join(exportDir, 'render_in_blender.py');
            const blendPath = path.join(exportDir, 'studio_scene.blend');
            const paramsPath = path.join(exportDir, 'scene_params.json');
            const pngPath = path.join(exportDir, 'render.png');

            if (mode === 'save-bundle') {
              sendJson(res, 200, { ok: true, mode, exportDir, latestDir, paramsPath });
              return;
            }

            const found = discoverBlenderExecutable(customPath);
            if (!found.executable) {
              sendJson(res, 200, {
                ok: false,
                mode,
                exportDir,
                latestDir,
                paramsPath,
                error:
                  '未检测到本机 Blender 可执行文件。工程包 (model.glb + scene_params.json + render_in_blender.py + run_blender_render.bat) 已保存到本地 exports 目录；请在面板中填写自定义 blender.exe 路径，或安装 Blender 后重试。',
              });
              return;
            }

            if (mode === 'open-gui') {
              // Step 1: Assemble & save studio_scene.blend cleanly in ~1s without rendering
              const buildRes = await runBlenderCli(found.executable, ['-b', '-P', pyPath, '--', '--no-render'], exportDir, 60_000);
              if (buildRes.exitCode !== 0 || !fs.existsSync(blendPath)) {
                sendJson(res, 200, {
                  ok: false,
                  mode,
                  exportDir,
                  latestDir,
                  paramsPath,
                  elapsedMs: buildRes.elapsedMs,
                  stdout: buildRes.stdout,
                  error: `构建 studio_scene.blend 失败（退出码 ${buildRes.exitCode}）。请查看下方控制台日志。`,
                });
                return;
              }
              // Mirror studio_scene.blend to exports/latest/ too
              try {
                fs.copyFileSync(blendPath, path.join(latestDir, 'studio_scene.blend'));
              } catch {
                // non-fatal
              }

              // Step 2: Launch Blender GUI directly with studio_scene.blend!
              const gui = spawn(found.executable, [blendPath], {
                cwd: exportDir,
                detached: true,
                windowsHide: false,
                stdio: 'ignore',
              });
              gui.unref();

              sendJson(res, 200, {
                ok: true,
                mode,
                exportDir,
                latestDir,
                blendPath,
                paramsPath,
                elapsedMs: buildRes.elapsedMs,
                stdout: buildRes.stdout,
              });
              return;
            }

            // mode === 'render': Full headless Cycles/EEVEE render + save studio_scene.blend
            const runRes = await runBlenderCli(found.executable, ['-b', '-P', pyPath], exportDir, 180_000);

            if (runRes.exitCode !== 0 || !fs.existsSync(pngPath)) {
              sendJson(res, 200, {
                ok: false,
                mode,
                exportDir,
                latestDir,
                paramsPath,
                blendPath: fs.existsSync(blendPath) ? blendPath : undefined,
                elapsedMs: runRes.elapsedMs,
                stdout: runRes.stdout,
                error: `Blender 渲染进程退出码 ${runRes.exitCode}，未生成 render.png。请查看下方控制台日志。`,
              });
              return;
            }

            try {
              if (fs.existsSync(blendPath)) fs.copyFileSync(blendPath, path.join(latestDir, 'studio_scene.blend'));
              fs.copyFileSync(pngPath, path.join(latestDir, 'render.png'));
            } catch {
              // non-fatal
            }

            const pngBase64 = fs.readFileSync(pngPath).toString('base64');
            sendJson(res, 200, {
              ok: true,
              mode,
              exportDir,
              latestDir,
              paramsPath,
              blendPath: fs.existsSync(blendPath) ? blendPath : undefined,
              imagePath: pngPath,
              imageDataUrl: `data:image/png;base64,${pngBase64}`,
              elapsedMs: runRes.elapsedMs,
              stdout: runRes.stdout,
            });
          } catch (err) {
            sendJson(res, 500, {
              ok: false,
              mode: 'render',
              exportDir: '',
              error: err instanceof Error ? err.message : String(err),
            });
          }
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), blenderBridgePlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
});
