// Cloudflare Pages Function – MCP (Model Context Protocol) Streamable HTTP Endpunkt (/api/mcp)
// Ermöglicht KI-Agenten (wie Antigravity) den sicheren Zugriff auf Einkaufsliste,
// Rezepte mit Datum (Speiseplan) und Kalorien-Daten.

import {
  createKvStorageAdapter,
  handleMcpJsonRpc,
  MCP_SERVER_INFO,
  MCP_PROTOCOL_VERSION,
  MCP_TOOLS,
} from '../../src/modules/mcpTools.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Tischplan-Key, Mcp-Session-Id',
  'Content-Type': 'application/json',
};

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length === 0 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function extractTokenFromRequest(request) {
  const url = new URL(request.url);
  const queryKey = url.searchParams.get('key') || url.searchParams.get('token');
  if (queryKey) return queryKey.trim();

  const headerKey = request.headers.get('x-tischplan-key');
  if (headerKey) return headerKey.trim();

  const auth = request.headers.get('authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

async function resolveExpectedTokens(env, kv) {
  const tokens = [];
  if (env?.TISCHPLAN_MCP_KEY && String(env.TISCHPLAN_MCP_KEY).trim()) {
    tokens.push(String(env.TISCHPLAN_MCP_KEY).trim());
  }
  if (kv) {
    try {
      const settingsRaw = await kv.get('settings');
      if (settingsRaw) {
        const settings = JSON.parse(settingsRaw);
        if (settings?.mcpEnabled !== false && settings?.mcpApiKey && String(settings.mcpApiKey).trim()) {
          tokens.push(String(settings.mcpApiKey).trim());
        }
      }
    } catch (_) {}
  }
  return tokens;
}

async function authorizeMcpRequest(context) {
  const kv = context.env?.TISCHPLAN_STORAGE;
  if (!kv) {
    return {
      ok: false,
      status: 500,
      error: 'KV Namespace TISCHPLAN_STORAGE ist nicht gebunden.',
    };
  }

  // Prüfe, ob MCP in den Einstellungen explizit deaktiviert wurde
  try {
    const settingsRaw = await kv.get('settings');
    if (settingsRaw) {
      const settings = JSON.parse(settingsRaw);
      if (settings?.mcpEnabled === false && !context.env?.TISCHPLAN_MCP_KEY) {
        return {
          ok: false,
          status: 403,
          error: 'MCP-Zugriff ist in den Tischplan-Einstellungen deaktiviert.',
        };
      }
    }
  } catch (_) {}

  const expectedTokens = await resolveExpectedTokens(context.env, kv);
  if (expectedTokens.length === 0) {
    return {
      ok: false,
      status: 401,
      error:
        'Kein MCP-Schlüssel konfiguriert. Bitte generiere einen MCP-Schlüssel in den Tischplan-Einstellungen oder setze TISCHPLAN_MCP_KEY in Cloudflare.',
    };
  }

  const provided = extractTokenFromRequest(context.request);
  if (!provided) {
    return {
      ok: false,
      status: 401,
      error: 'MCP-Authentifizierung fehlt. Übergib ?key=<TOKEN> in der URL oder Authorization: Bearer <TOKEN>.',
    };
  }

  const valid = expectedTokens.some(expected => timingSafeEqualStr(provided, expected));
  if (!valid) {
    return {
      ok: false,
      status: 403,
      error: 'Ungültiger MCP-Schlüssel.',
    };
  }

  return { ok: true, kv };
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet(context) {
  const auth = await authorizeMcpRequest(context);
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: CORS_HEADERS,
    });
  }

  return new Response(
    JSON.stringify({
      status: 'ok',
      protocolVersion: MCP_PROTOCOL_VERSION,
      serverInfo: MCP_SERVER_INFO,
      transport: 'streamable-http',
      tools: MCP_TOOLS.map(t => ({ name: t.name, description: t.description })),
    }),
    { status: 200, headers: CORS_HEADERS }
  );
}

export async function onRequestPost(context) {
  const auth = await authorizeMcpRequest(context);
  if (!auth.ok) {
    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32001, message: auth.error },
      }),
      { status: auth.status, headers: CORS_HEADERS }
    );
  }

  let payload;
  try {
    payload = await context.request.json();
  } catch (_) {
    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error: Ungültiges JSON' },
      }),
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const storage = createKvStorageAdapter(auth.kv);
  const response = await handleMcpJsonRpc(payload, storage);

  if (response === null || (Array.isArray(response) && response.length === 0)) {
    return new Response(null, { status: 202, headers: CORS_HEADERS });
  }

  return new Response(JSON.stringify(response), {
    status: 200,
    headers: CORS_HEADERS,
  });
}

export async function onRequestDelete() {
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: CORS_HEADERS,
  });
}
