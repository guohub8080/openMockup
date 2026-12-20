#!/usr/bin/env node
/**
 * openMockup MCP stdio Server (Zero-Dependency Node.js ESM).
 *
 * Works seamlessly with BOTH:
 *   1. Static GitHub Pages hosting (`https://<user>.github.io/openMockup/`):
 *      Automatically starts an embedded local HTTP/SSE bridge on `http://127.0.0.1:17321`
 *      (with CORS + Private Network Access headers) so your hosted browser tab connects
 *      straight to this MCP process — ZERO separate local server needed!
 *   2. Local Vite dev (`npm run dev` on :5173) or standalone `npm run bridge` (:17321):
 *      Automatically forwards tool calls to whichever running local bridge has an active browser tab!
 *
 * Environment variables:
 *   OPENMOCKUP_URL          — Optional preferred HTTP bridge URL (e.g. http://127.0.0.1:5173)
 *   OPENMOCKUP_BRIDGE_PORT  — Embedded local bridge port (default: 17321, set "0" to disable)
 */
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  MCP_SERVER_INFO,
  REMOTE_TOOL_DEFINITIONS,
  createRemoteControlHandler,
} from './remoteControlBridge.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

const BRIDGE_PORT = Number(process.env.OPENMOCKUP_BRIDGE_PORT ?? 17321);
const EXPLICIT_URL = (process.env.OPENMOCKUP_URL || '').trim().replace(/\/+$/, '');

// 1. Start embedded local HTTP/SSE bridge on 127.0.0.1:17321 so GitHub Pages tabs can connect directly!
const embeddedBridge = createRemoteControlHandler({
  exportsRootDir: path.join(projectRoot, 'exports', 'remote'),
});

let embeddedListening = false;
if (BRIDGE_PORT > 0) {
  const srv = http.createServer(async (req, res) => {
    if (await embeddedBridge.handleRequest(req, res)) {
      return;
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.end(
      JSON.stringify({
        name: 'openmockup-mcp-embedded-bridge',
        ok: true,
        connectedBrowserClients: embeddedBridge.getClientCount(),
        bridgeUrl: `http://127.0.0.1:${BRIDGE_PORT}`,
      }),
    );
  });
  srv.on('error', (err) => {
    // Port already bound by `npm run bridge` or another MCP instance — fall back cleanly to HTTP forwarding
    process.stderr.write(
      `[openmockup-mcp] Local bridge port ${BRIDGE_PORT} already in use (${err.code || err.message}); will forward via HTTP.\n`,
    );
  });
  srv.listen(BRIDGE_PORT, '127.0.0.1', () => {
    embeddedListening = true;
    process.stderr.write(
      `[openmockup-mcp] Embedded GitHub-Pages bridge active at http://127.0.0.1:${BRIDGE_PORT} (connect via ?bridge=http://127.0.0.1:${BRIDGE_PORT})\n`,
    );
  });
}

function writeRpc(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

function getCandidateHttpUrls() {
  const urls = [];
  if (EXPLICIT_URL) urls.push(EXPLICIT_URL);
  if (BRIDGE_PORT > 0 && !embeddedListening) {
    urls.push(`http://127.0.0.1:${BRIDGE_PORT}`);
  }
  urls.push('http://127.0.0.1:5173');
  if (BRIDGE_PORT !== 17321) {
    urls.push('http://127.0.0.1:17321');
  }
  return Array.from(new Set(urls));
}

async function resolveRemoteMcpEndpoint() {
  const candidates = getCandidateHttpUrls();
  let firstReachable = null;
  for (const base of candidates) {
    try {
      const resp = await fetch(`${base}/api/remote/status`, { signal: AbortSignal.timeout(1200) });
      if (!resp.ok) continue;
      const st = await resp.json();
      if (!firstReachable) firstReachable = base;
      if (st?.connected) return base;
    } catch {
      // try next candidate
    }
  }
  return firstReachable;
}

async function handleMessage(msg) {
  const id = msg?.id ?? null;
  const method = String(msg?.method || '');
  const params = msg?.params && typeof msg.params === 'object' ? msg.params : {};

  if (method.startsWith('notifications/')) {
    return;
  }

  if (method === 'initialize') {
    writeRpc({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: typeof params.protocolVersion === 'string' ? params.protocolVersion : '2024-11-05',
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: MCP_SERVER_INFO,
      },
    });
    return;
  }

  if (method === 'ping') {
    writeRpc({ jsonrpc: '2.0', id, result: {} });
    return;
  }

  if (method === 'tools/list') {
    writeRpc({
      jsonrpc: '2.0',
      id,
      result: {
        tools: REMOTE_TOOL_DEFINITIONS,
      },
    });
    return;
  }

  if (method === 'tools/call') {
    const toolName = String(params.name || '');
    const toolArgs = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};

    // Fast path: if a browser tab (e.g. GitHub Pages!) is connected directly to our embedded local bridge
    if (embeddedBridge.getClientCount() > 0) {
      try {
        const { payload, imageBase64 } = await embeddedBridge.executeToolOnBrowser(toolName, toolArgs);
        const content = [{ type: 'text', text: JSON.stringify(payload, null, 2) }];
        if (imageBase64 && toolArgs.includeImage !== false) {
          content.push({ type: 'image', data: imageBase64, mimeType: 'image/png' });
        }
        writeRpc({ jsonrpc: '2.0', id, result: { content, isError: false } });
      } catch (err) {
        writeRpc({
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: `Error: ${err instanceof Error ? err.message : String(err)}` }],
          },
        });
      }
      return;
    }

    // Fallback: forward to running local Vite (:5173) or standalone `npm run bridge` (:17321)
    const remoteBase = await resolveRemoteMcpEndpoint();
    if (!remoteBase) {
      const hintUrl = embeddedListening
        ? `http://127.0.0.1:${BRIDGE_PORT}`
        : `http://127.0.0.1:${BRIDGE_PORT || 5173}`;
      writeRpc({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [
            {
              type: 'text',
              text:
                `No active openMockup browser tab connected.\n` +
                `- If using GitHub Pages: open your site with ?bridge=${hintUrl} (or click Connect in Tools -> MCP & Local Control Server).\n` +
                `- If running locally: start \`npm run dev\` and open http://127.0.0.1:5173/`,
            },
          ],
        },
      });
      return;
    }

    try {
      const resp = await fetch(`${remoteBase}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status} from ${remoteBase}/mcp`);
      const data = await resp.json();
      writeRpc({
        jsonrpc: '2.0',
        id,
        ...(data.error ? { error: data.error } : { result: data.result }),
      });
    } catch (err) {
      writeRpc({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Failed to reach ${remoteBase}/mcp: ${err instanceof Error ? err.message : String(err)}`,
            },
          ],
        },
      });
    }
    return;
  }

  if (id !== null) {
    writeRpc({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const parsed = JSON.parse(trimmed);
    void handleMessage(parsed);
  } catch (err) {
    process.stderr.write(`[openmockup-mcp] Invalid JSON input: ${err instanceof Error ? err.message : String(err)}\n`);
  }
});

process.stderr.write(`[openmockup-mcp] stdio MCP server ready\n`);
