#!/usr/bin/env node
/**
 * Standalone Production Static Server + Local HTTP/MCP Control Bridge for openMockup.
 * Run after `npm run build` via: `npm run serve` (default http://127.0.0.1:5173).
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRemoteControlHandler } from './remoteControlBridge.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const distDir = path.join(projectRoot, 'dist');
const port = Number(process.env.PORT || 5173);
const host = process.env.HOST || '127.0.0.1';

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const remoteBridge = createRemoteControlHandler({
  exportsRootDir: path.join(projectRoot, 'exports', 'remote'),
});

const server = http.createServer(async (req, res) => {
  if (await remoteBridge.handleRequest(req, res)) {
    return;
  }

  const urlObj = new URL(req.url || '/', `http://${host}:${port}`);
  let relPath = decodeURIComponent(urlObj.pathname);
  if (relPath === '/') relPath = '/index.html';

  const safePath = path.normalize(path.join(distDir, relPath));
  if (!safePath.startsWith(distDir)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  let fileToServe = safePath;
  if (!fs.existsSync(fileToServe) || fs.statSync(fileToServe).isDirectory()) {
    fileToServe = path.join(distDir, 'index.html');
  }
  if (!fs.existsSync(fileToServe)) {
    res.statusCode = 404;
    res.end('dist/index.html not found — run `npm run build` first.');
    return;
  }

  const ext = path.extname(fileToServe).toLowerCase();
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME_MAP[ext] || 'application/octet-stream');
  fs.createReadStream(fileToServe).pipe(res);
});

server.listen(port, host, () => {
  console.log(`[openMockup] Studio UI:       http://${host}:${port}/`);
  console.log(`[openMockup] MCP HTTP:        http://${host}:${port}/mcp`);
  console.log(`[openMockup] Local REST API:  http://${host}:${port}/api/remote/command`);
  console.log(`[openMockup] Status & Tools:  http://${host}:${port}/api/remote/status`);
});
