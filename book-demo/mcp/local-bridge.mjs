#!/usr/bin/env node
/**
 * Standalone Lightweight Local Control & MCP Bridge Daemon (`npm run bridge`).
 *
 * Ideal when openMockup is hosted as a pure static site (e.g. GitHub Pages):
 *   1. Run `npm run bridge` (or `node mcp/local-bridge.mjs`) on your local machine.
 *   2. Open your hosted openMockup page (e.g. https://<user>.github.io/openMockup/?bridge=http://127.0.0.1:17321)
 *      or set the Bridge URL inside `Tools -> MCP & Local Control Server`.
 *   3. Control the hosted 3D studio tab via MCP (`http://127.0.0.1:17321/mcp`),
 *      MCP stdio (`mcp/openmockup-mcp.mjs`), or HTTP REST (`http://127.0.0.1:17321/api/remote/command`)!
 */
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRemoteControlHandler } from './remoteControlBridge.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const port = Number(process.env.OPENMOCKUP_BRIDGE_PORT || process.env.PORT || 17321);
const host = process.env.HOST || '127.0.0.1';

const bridge = createRemoteControlHandler({
  exportsRootDir: path.join(projectRoot, 'exports', 'remote'),
});

const server = http.createServer(async (req, res) => {
  if (await bridge.handleRequest(req, res)) {
    return;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.end(
    JSON.stringify({
      name: 'openmockup-local-bridge',
      ok: true,
      connectedBrowserClients: bridge.getClientCount(),
      bridgeUrl: `http://${host}:${port}`,
      mcpHttp: `http://${host}:${port}/mcp`,
      httpCommand: `http://${host}:${port}/api/remote/command`,
      tip: `Open your hosted openMockup page with ?bridge=http://${host}:${port}`,
    }),
  );
});

server.listen(port, host, () => {
  console.log(`[openMockup Bridge] Listening on http://${host}:${port}`);
  console.log(`[openMockup Bridge] GitHub Pages query: ?bridge=http://${host}:${port}`);
  console.log(`[openMockup Bridge] MCP Streamable HTTP: http://${host}:${port}/mcp`);
  console.log(`[openMockup Bridge] Local HTTP Command:  http://${host}:${port}/api/remote/command`);
});
