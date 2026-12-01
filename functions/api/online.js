const ACTIVE_WINDOW_MS = 45_000;
let schemaReady = false;

async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS active_visitors (
        session_id TEXT PRIMARY KEY,
        last_seen INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_active_visitors_last_seen
      ON active_visitors(last_seen)
    `),
  ]);
  schemaReady = true;
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

export async function onRequestGet({ env }) {
  if (!env.DB) {
    return jsonResponse({ online: null, error: 'D1 binding "DB" is not configured.' }, 503);
  }

  try {
    await ensureSchema(env.DB);
    const cutoff = Date.now() - ACTIVE_WINDOW_MS;

    const [, countResult] = await env.DB.batch([
      env.DB.prepare('DELETE FROM active_visitors WHERE last_seen < ?').bind(cutoff),
      env.DB.prepare('SELECT COUNT(*) AS count FROM active_visitors'),
    ]);

    const online = Number(countResult.results?.[0]?.count ?? 0);
    return jsonResponse({ online });
  } catch (err) {
    return jsonResponse({ online: null, error: err.message }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) {
    return jsonResponse({ online: null, error: 'D1 binding "DB" is not configured.' }, 503);
  }

  try {
    await ensureSchema(env.DB);

    let payload = {};
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400);
    }

    const sessionId = typeof payload.id === 'string' ? payload.id.trim().slice(0, 64) : '';
    if (!sessionId) {
      return jsonResponse({ error: 'Missing session id.' }, 400);
    }

    const now = Date.now();
    const cutoff = now - ACTIVE_WINDOW_MS;

    if (payload.action === 'leave') {
      await env.DB.prepare('DELETE FROM active_visitors WHERE session_id = ?')
        .bind(sessionId)
        .run();
      return jsonResponse({ ok: true });
    }

    const [, , countResult] = await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO active_visitors (session_id, last_seen)
        VALUES (?, ?)
        ON CONFLICT(session_id) DO UPDATE SET last_seen = excluded.last_seen
      `).bind(sessionId, now),
      env.DB.prepare('DELETE FROM active_visitors WHERE last_seen < ?').bind(cutoff),
      env.DB.prepare('SELECT COUNT(*) AS count FROM active_visitors'),
    ]);

    const online = Number(countResult.results?.[0]?.count ?? 1);
    return jsonResponse({ online });
  } catch (err) {
    return jsonResponse({ online: null, error: err.message }, 500);
  }
}
