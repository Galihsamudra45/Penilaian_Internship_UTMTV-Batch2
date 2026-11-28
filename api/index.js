// API Sistem Penilaian Internship UTM TV - Vercel (Node.js) + Postgres (Neon)
const crypto = require('crypto');
const { neon } = require('@neondatabase/serverless');

const DB_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update('utmtv|' + (DB_URL || '')).digest('hex');
const COOKIE = 'utm_sess';
const MAXAGE = 12 * 60 * 60; // sesi login 12 jam

let sql = null, ready = null;
function init() {
  if (!DB_URL) { const e = new Error('DATABASE_URL belum diatur di Vercel (hubungkan database Neon ke project)'); e.status = 500; throw e; }
  if (!sql) sql = neon(DB_URL);
  if (!ready) {
    ready = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS peserta (id TEXT PRIMARY KEY, data TEXT NOT NULL, dibuat TEXT, diubah TEXT)`;
      await sql`CREATE TABLE IF NOT EXISTS pengaturan (k TEXT PRIMARY KEY, v TEXT)`;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

const kv = async k => { const r = await sql`SELECT v FROM pengaturan WHERE k = ${k}`; return r.length ? r[0].v : null; };
const setkv = (k, v) => sql`INSERT INTO pengaturan (k, v) VALUES (${k}, ${v}) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v`;
const upsert = p => { const now = new Date().toISOString(); return sql`INSERT INTO peserta (id, data, dibuat, diubah) VALUES (${String(p.id)}, ${JSON.stringify(p)}, ${now}, ${now}) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, diubah = EXCLUDED.diubah`; };

// ---- sandi & sesi (tanpa library tambahan)
const hashPw = pw => { const salt = crypto.randomBytes(16).toString('hex'); return 'scrypt$' + salt + '$' + crypto.scryptSync(pw, salt, 64).toString('hex'); };
function checkPw(pw, h) {
  try { const [, salt, hex] = h.split('$'); const a = Buffer.from(hex, 'hex'), b = crypto.scryptSync(pw, salt, 64); return a.length === b.length && crypto.timingSafeEqual(a, b); } catch (e) { return false; }
}
const sig = s => crypto.createHmac('sha256', SECRET).update(s).digest('hex');
const makeToken = () => { const p = Buffer.from(JSON.stringify({ exp: Date.now() + MAXAGE * 1000 })).toString('base64url'); return p + '.' + sig(p); };
function authed(req) {
  const m = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  if (!m) return false;
  const [p, s] = m.slice(COOKIE.length + 1).split('.');
  if (!p || !s) return false;
  const good = sig(p);
  if (s.length !== good.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good))) return false;
  try { return JSON.parse(Buffer.from(p, 'base64url').toString()).exp > Date.now(); } catch (e) { return false; }
}
const cookie = (v, age) => `${COOKIE}=${v}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${age}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

module.exports = async (req, res) => {
  const out = (code, obj) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(obj)); };
  try {
    await init();
    const a = new URL(req.url, 'http://x').searchParams.get('a') || '';
    let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b && typeof b === 'object' ? b : {};
    const hash = await kv('admin_hash');

    if (a === 'status') return out(200, { setup: !hash, auth: authed(req) });
    if (a === 'login') {
      const pw = String(b.pw || '');
      if (!hash) { if (pw.length < 6) return out(400, { err: 'Kata sandi minimal 6 karakter' }); await setkv('admin_hash', hashPw(pw)); }
      else if (!checkPw(pw, hash)) { await sleep(700); return out(401, { err: 'Kata sandi salah' }); }
      res.setHeader('Set-Cookie', cookie(makeToken(), MAXAGE));
      return out(200, { ok: 1 });
    }
    if (a === 'logout') { res.setHeader('Set-Cookie', cookie('', 0)); return out(200, { ok: 1 }); }
    if (!authed(req)) return out(401, { err: 'Belum login' });

    if (a === 'load') {
      const rows = await sql`SELECT data FROM peserta ORDER BY dibuat, id`;
      const s = await kv('s');
      return out(200, { s: s ? JSON.parse(s) : null, p: rows.map(r => JSON.parse(r.data)) });
    }
    // aksi yang mengubah data: wajib POST + header X-Req (perlindungan CSRF)
    if (req.method !== 'POST' || !req.headers['x-req']) return out(400, { err: 'Permintaan tidak valid' });

    if (a === 'savep') { if (!b.p || !b.p.id) return out(400, { err: 'Data tidak valid' }); await upsert(b.p); return out(200, { ok: 1 }); }
    if (a === 'delp') { if (!b.id) return out(400, { err: 'ID kosong' }); await sql`DELETE FROM peserta WHERE id = ${String(b.id)}`; return out(200, { ok: 1 }); }
    if (a === 'saves') { if (!b.s || typeof b.s !== 'object') return out(400, { err: 'Data tidak valid' }); await setkv('s', JSON.stringify(b.s)); return out(200, { ok: 1 }); }
    if (a === 'restore') {
      const q = [sql`DELETE FROM peserta`];
      (Array.isArray(b.p) ? b.p : []).forEach(p => { if (p && p.id) q.push(upsert(p)); });
      if (b.s && typeof b.s === 'object') q.push(setkv('s', JSON.stringify(b.s)));
      await sql.transaction(q);
      return out(200, { ok: 1 });
    }
    if (a === 'reset') { await sql.transaction([sql`DELETE FROM peserta`, sql`DELETE FROM pengaturan WHERE k = 's'`]); return out(200, { ok: 1 }); }
    if (a === 'chpw') {
      if (!checkPw(String(b.old || ''), hash)) return out(401, { err: 'Kata sandi lama salah' });
      if (String(b.nw || '').length < 6) return out(400, { err: 'Kata sandi baru minimal 6 karakter' });
      await setkv('admin_hash', hashPw(String(b.nw))); return out(200, { ok: 1 });
    }
    return out(404, { err: 'Aksi tidak dikenal' });
  } catch (e) {
    return out(e.status || 500, { err: e.status ? e.message : 'Kesalahan server/database' });
  }
};
