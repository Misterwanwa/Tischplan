#!/usr/bin/env node
// Lokaler Stdio-MCP-Server für Tischplan (z. B. für Antigravity / Claude Code / Cursor).
// Kann auf zwei Arten betrieben werden:
// 1. Remote-Bridge (Standard): Leitet alle MCP-Aufrufe an deine Live-Tischplan-Instanz
//    unter TISCHPLAN_URL (z. B. https://tischplan.pages.dev/api/mcp) mit TISCHPLAN_MCP_KEY weiter.
// 2. Lokaler Dateimodus (Fallback, wenn TISCHPLAN_URL nicht gesetzt ist):
//    Arbeitet auf einer lokalen JSON-Datei (TISCHPLAN_LOCAL_FILE oder .tischplan-mcp-store.json).

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { handleMcpJsonRpc } from '../src/modules/mcpTools.js';

function parseCliArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--url' && argv[i + 1]) out.url = argv[++i];
    else if (arg.startsWith('--url=')) out.url = arg.slice(6);
    else if (arg === '--key' && argv[i + 1]) out.key = argv[++i];
    else if (arg.startsWith('--key=')) out.key = arg.slice(6);
    else if (arg === '--file' && argv[i + 1]) out.file = argv[++i];
    else if (arg.startsWith('--file=')) out.file = arg.slice(7);
  }
  return out;
}

const cli = parseCliArgs(process.argv.slice(2));
const remoteBaseUrl = (cli.url || process.env.TISCHPLAN_URL || '').trim();
const mcpKey = (cli.key || process.env.TISCHPLAN_MCP_KEY || '').trim();
const localFilePath = path.resolve(
  cli.file || process.env.TISCHPLAN_LOCAL_FILE || path.join(process.cwd(), '.tischplan-mcp-store.json')
);

function buildRemoteEndpoint(urlStr) {
  const clean = urlStr.replace(/\/+$/, '');
  if (clean.endsWith('/api/mcp')) return clean;
  return `${clean}/api/mcp`;
}

function createLocalFileStorage(filePath) {
  const readStore = () => {
    try {
      if (!fs.existsSync(filePath)) return {};
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) || {};
    } catch (_) {
      return {};
    }
  };
  const writeStore = (data) => {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  };
  return {
    async get(key, fallback = null) {
      const store = readStore();
      return store[key] !== undefined ? store[key] : fallback;
    },
    async set(key, value) {
      const store = readStore();
      store[key] = value;
      writeStore(store);
      return { success: true, updatedAt: Date.now() };
    },
  };
}

async function forwardToRemoteMcp(msg) {
  const endpoint = buildRemoteEndpoint(remoteBaseUrl);
  const headers = { 'Content-Type': 'application/json' };
  if (mcpKey) {
    headers['Authorization'] = `Bearer ${mcpKey}`;
    headers['X-Tischplan-Key'] = mcpKey;
  }
  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(msg),
  });
  if (res.status === 202) return null;
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (_) {
    return {
      jsonrpc: '2.0',
      id: msg?.id ?? null,
      error: { code: -32603, message: `Ungültige Antwort von ${endpoint} (HTTP ${res.status}): ${text.slice(0, 200)}` },
    };
  }
}

const localStorageAdapter = createLocalFileStorage(localFilePath);

async function handleIncomingLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (_) {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      }) + '\n'
    );
    return;
  }

  let response;
  if (remoteBaseUrl) {
    try {
      response = await forwardToRemoteMcp(parsed);
    } catch (err) {
      response = {
        jsonrpc: '2.0',
        id: parsed?.id ?? null,
        error: { code: -32603, message: `Verbindung zu ${remoteBaseUrl} fehlgeschlagen: ${err.message}` },
      };
    }
  } else {
    response = await handleMcpJsonRpc(parsed, localStorageAdapter);
  }

  if (response !== null && response !== undefined) {
    process.stdout.write(JSON.stringify(response) + '\n');
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  terminal: false,
});

rl.on('line', (line) => {
  handleIncomingLine(line).catch((err) => {
    process.stderr.write(`[tischplan-mcp] Fehler: ${err.message}\n`);
  });
});
