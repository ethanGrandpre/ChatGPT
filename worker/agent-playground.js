const routes = new Map([
  ['/_agent/status', 'GET'],
  ['/_agent/models', 'GET'],
  ['/_agent/frame', 'GET'],
  ['/_agent/start', 'POST'],
  ['/_agent/prompt', 'POST'],
  ['/_agent/stop', 'POST'],
  ['/_agent/reset', 'POST'],
]);

function error(message, status, extra = {}) {
  return Response.json({ error: message }, {
    status, headers: { 'Cache-Control': 'private, no-store', ...extra },
  });
}

export async function agentPlayground(request, env, networkFetch) {
  const url = new URL(request.url);
  const method = routes.get(url.pathname);
  if (!method || url.search) return error('Not found.', 404);
  if (request.method !== method) return error('Method not allowed.', 405, { Allow: method });

  let endpoint;
  try {
    endpoint = new URL(env.AGENT_SERVER_URL);
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password ||
      endpoint.pathname !== '/' || endpoint.search || endpoint.hash) throw Error();
    if (typeof env.AGENT_SERVER_SECRET !== 'string' || env.AGENT_SERVER_SECRET.length < 32) throw Error();
  } catch {
    return error('Dock needs the runtime tunnel URL and matching secret in its Worker settings.', 503);
  }

  const headers = new Headers({ Authorization: 'Bearer ' + env.AGENT_SERVER_SECRET, Origin: url.origin });
  let body;
  if (method === 'POST') {
    if (request.headers.get('Origin') !== url.origin) return error('Invalid origin.', 403);
    if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') {
      return error('Expected JSON.', 415);
    }
    let bytes = 0;
    const chunks = [];
    try {
      for await (const chunk of request.body || []) {
        bytes += chunk.length;
        if (bytes > 16000) return error('Request too large.', 413);
        chunks.push(chunk);
      }
      body = new Uint8Array(bytes);
      let offset = 0;
      for (const chunk of chunks) {
        body.set(chunk, offset);
        offset += chunk.length;
      }
    } catch {
      return error('Invalid request.', 400);
    }
    headers.set('Content-Type', 'application/json');
  }

  try {
    const upstream = await networkFetch(new Request(new URL(url.pathname, endpoint), {
      method, headers, body, redirect: 'error', signal: AbortSignal.timeout(method === 'POST' ? 21000 : 8000),
    }));
    const type = upstream.headers.get('Content-Type')?.split(';')[0].toLowerCase();
    const expected = url.pathname === '/_agent/frame' && upstream.ok ? 'image/jpeg' : 'application/json';
    if (type !== expected) throw Error();
    if (upstream.status === 403) {
      return error('The desktop runtime rejected Dock. Check DOCK_ORIGIN and the shared secret.', 502);
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        'Content-Type': expected,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
      },
    });
  } catch {
    return error('Desktop runtime is unavailable. Check the runtime and its tunnel.', 502);
  }
}
