// API Sistem Penilaian Internship UTM TV - Vercel (Node.js) + Postgres (Neon)
const crypto = require('crypto');
const { neon } = require('@neondatabase/serverless');
const Calc = require('../public/calc.js');

const DB_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update('utmtv|' + (DB_URL || '')).digest('hex');
const COOKIE = 'utm_sess';
const MAXAGE = 12 * 60 * 60; // sesi login 12 jam
const DEF_KOR_USERS = ['koord_admin', 'koord_medsos', 'koord_host', 'koord_cc', 'koord_editor', 'koord_campers', 'koord_desain', 'koord_reporter', 'koord_it'];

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

const cleanUser = u => String(u || '').trim().toLowerCase();
const validUser = u => /^[a-z0-9._-]{3,32}$/.test(u);

async function getKorAccounts() {
  const raw = await kv('kor_accounts');
  if (raw) {
    try { const j = JSON.parse(raw); if (j && typeof j === 'object') return j; } catch (e) {}
  }
  // Kompatibilitas mundur jika sebelumnya memakai kor_hashes
  const oldRaw = await kv('kor_hashes');
  if (oldRaw) {
    try {
      const old = JSON.parse(oldRaw);
      if (old && typeof old === 'object') {
        const out = {};
        for (let i = 0; i < 9; i++) {
          if (old[String(i)]) out[String(i)] = { user: DEF_KOR_USERS[i], hash: old[String(i)] };
        }
        return out;
      }
    } catch (e) {}
  }
  return {};
}
function toKorMeta(ka) {
  const out = {};
  for (let i = 0; i < 9; i++) {
    const acc = ka[String(i)];
    out[i] = acc && acc.user && acc.hash ? { user: acc.user, active: true } : { user: DEF_KOR_USERS[i], active: false };
  }
  return out;
}

// ---- sandi & sesi (tanpa library tambahan)
const hashPw = pw => { const salt = crypto.randomBytes(16).toString('hex'); return 'scrypt$' + salt + '$' + crypto.scryptSync(pw, salt, 64).toString('hex'); };
function checkPw(pw, h) {
  try { const [, salt, hex] = h.split('$'); const a = Buffer.from(hex, 'hex'), b = crypto.scryptSync(pw, salt, 64); return a.length === b.length && crypto.timingSafeEqual(a, b); } catch (e) { return false; }
}
const sig = s => crypto.createHmac('sha256', SECRET).update(s).digest('hex');
const makeToken = payload => {
  const data = Object.assign({ role: 'admin', user: 'admin', dv: null }, payload, { exp: Date.now() + MAXAGE * 1000 });
  const p = Buffer.from(JSON.stringify(data)).toString('base64url');
  return p + '.' + sig(p);
};
function getSession(req) {
  const m = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  if (!m) return null;
  const [p, s] = m.slice(COOKIE.length + 1).split('.');
  if (!p || !s) return null;
  const good = sig(p);
  if (s.length !== good.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good))) return null;
  try {
    const obj = JSON.parse(Buffer.from(p, 'base64url').toString());
    if (!obj || !(obj.exp > Date.now())) return null;
    const role = obj.role === 'kor' ? 'kor' : 'admin';
    const dv = role === 'kor' ? Number(obj.dv) : null;
    if (role === 'kor' && (!Number.isInteger(dv) || dv < 0 || dv > 8)) return null;
    const user = cleanUser(obj.user || (role === 'kor' ? DEF_KOR_USERS[dv] : 'admin'));
    return { role, user, dv };
  } catch (e) { return null; }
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
    const adminUser = cleanUser((await kv('admin_user')) || 'admin');
    const sess = getSession(req);

    if (a === 'status') {
      return out(200, {
        setup: !hash,
        auth: !!sess,
        role: sess ? sess.role : null,
        user: sess ? sess.user : null,
        dv: sess ? sess.dv : null
      });
    }

    if (a === 'login') {
      const pw = String(b.pw || '');
      if (!hash) {
        const u = cleanUser(b.user || 'admin');
        if (!validUser(u)) return out(400, { err: 'Username minimal 3 karakter (huruf kecil, angka, titik, _ atau -)' });
        if (pw.length < 6) return out(400, { err: 'Kata sandi Admin minimal 6 karakter' });
        await sql.transaction([setkv('admin_user', u), setkv('admin_hash', hashPw(pw))]);
        res.setHeader('Set-Cookie', cookie(makeToken({ role: 'admin', user: u, dv: null }), MAXAGE));
        return out(200, { ok: 1, role: 'admin', user: u, dv: null });
      }
      const u = cleanUser(b.user);
      if (!u || !pw) return out(400, { err: 'Masukkan username dan kata sandi' });
      if (u === adminUser && checkPw(pw, hash)) {
        res.setHeader('Set-Cookie', cookie(makeToken({ role: 'admin', user: adminUser, dv: null }), MAXAGE));
        return out(200, { ok: 1, role: 'admin', user: adminUser, dv: null });
      }
      const ka = await getKorAccounts();
      for (let i = 0; i < 9; i++) {
        const acc = ka[String(i)];
        if (acc && cleanUser(acc.user) === u && acc.hash && checkPw(pw, acc.hash)) {
          res.setHeader('Set-Cookie', cookie(makeToken({ role: 'kor', user: u, dv: i }), MAXAGE));
          return out(200, { ok: 1, role: 'kor', user: u, dv: i });
        }
      }
      await sleep(700);
      return out(401, { err: 'Username atau kata sandi salah' });
    }

    if (a === 'logout') { res.setHeader('Set-Cookie', cookie('', 0)); return out(200, { ok: 1 }); }
    if (!sess) return out(401, { err: 'Belum login' });

    if (a === 'load') {
      const rows = await sql`SELECT data FROM peserta ORDER BY dibuat, id`;
      const sRaw = await kv('s');
      const ka = await getKorAccounts();
      let list = rows.map(r => JSON.parse(r.data));
      if (sess.role === 'kor') list = list.filter(p => Number(p.dv) === sess.dv);
      return out(200, {
        s: sRaw ? Calc.normalizeSettings(JSON.parse(sRaw)) : null,
        p: list,
        role: sess.role,
        user: sess.user,
        dv: sess.dv,
        adminUser: sess.role === 'admin' ? adminUser : undefined,
        korMeta: sess.role === 'admin' ? toKorMeta(ka) : undefined
      });
    }

    if (a === 'rekap') {
      const rows = await sql`SELECT data FROM peserta ORDER BY dibuat, id`;
      const sRaw = await kv('s');
      const s = Calc.normalizeSettings(sRaw ? JSON.parse(sRaw) : {});
      let list = rows.map(r => JSON.parse(r.data));
      if (sess.role === 'kor') list = list.filter(p => Number(p.dv) === sess.dv);
      return out(200, {
        s,
        role: sess.role,
        user: sess.user,
        dv: sess.dv,
        items: list.map(p => {
          const hasil = Calc.calc(p, s);
          return { id: p.id, nama: p.nama, nim: p.nim, dv: p.dv, hasil, predikat: Calc.pr(hasil.f), peringkat: Calc.rank(p, list, s) };
        })
      });
    }

    if (a === 'img') return out(200, { cv: await kv('img_cv'), bg: await kv('img_bg') });

    // aksi yang mengubah data: wajib POST + header X-Req (perlindungan CSRF)
    if (req.method !== 'POST' || !req.headers['x-req']) return out(400, { err: 'Permintaan tidak valid' });

    if (a === 'savep') {
      const check = Calc.sanitizeParticipantForSave(b.p);
      if (!check.ok) return out(400, { err: check.err });
      if (sess.role === 'kor') {
        if (check.p.dv !== sess.dv) return out(403, { err: 'Akses ditolak: hanya dapat menyimpan peserta divisi sendiri' });
        const existing = await sql`SELECT data FROM peserta WHERE id = ${String(check.p.id)}`;
        if (existing.length && Number(JSON.parse(existing[0].data).dv) !== sess.dv) {
          return out(403, { err: 'Akses ditolak: peserta berada di divisi lain' });
        }
      }
      await upsert(check.p);
      const sRaw = await kv('s');
      const s = Calc.normalizeSettings(sRaw ? JSON.parse(sRaw) : {});
      return out(200, { ok: 1, hasil: Calc.calc(check.p, s) });
    }

    if (a === 'savep_batch') {
      const list = Array.isArray(b.list) ? b.list : [];
      if (!list.length) return out(400, { err: 'Tidak ada data yang disimpan' });
      const cleanList = [];
      for (const item of list) {
        const check = Calc.sanitizeParticipantForSave(item);
        if (!check.ok) return out(400, { err: `${item && item.nama ? item.nama + ': ' : ''}${check.err}` });
        if (sess.role === 'kor' && check.p.dv !== sess.dv) {
          return out(403, { err: 'Akses ditolak: terdapat peserta di luar divisi Anda' });
        }
        cleanList.push(check.p);
      }
      if (sess.role === 'kor') {
        const rows = await sql`SELECT id, data FROM peserta`;
        const byId = new Map(rows.map(r => [r.id, JSON.parse(r.data)]));
        for (const p of cleanList) {
          const ex = byId.get(String(p.id));
          if (ex && Number(ex.dv) !== sess.dv) {
            return out(403, { err: 'Akses ditolak: peserta berada di divisi lain' });
          }
        }
      }
      await sql.transaction(cleanList.map(p => upsert(p)));
      return out(200, { ok: 1, saved: cleanList.length });
    }

    if (a === 'delp') {
      if (!b.id) return out(400, { err: 'ID kosong' });
      if (sess.role === 'kor') {
        const existing = await sql`SELECT data FROM peserta WHERE id = ${String(b.id)}`;
        if (existing.length && Number(JSON.parse(existing[0].data).dv) !== sess.dv) {
          return out(403, { err: 'Akses ditolak: hanya dapat menghapus peserta divisi sendiri' });
        }
      }
      await sql`DELETE FROM peserta WHERE id = ${String(b.id)}`;
      return out(200, { ok: 1 });
    }

    if (a === 'delall') {
      if (sess.role === 'admin') {
        await sql`DELETE FROM peserta`;
        return out(200, { ok: 1 });
      }
      const rows = await sql`SELECT id, data FROM peserta`;
      const ids = rows.filter(r => Number(JSON.parse(r.data).dv) === sess.dv).map(r => r.id);
      if (ids.length) await sql.transaction(ids.map(id => sql`DELETE FROM peserta WHERE id = ${String(id)}`));
      return out(200, { ok: 1, deleted: ids.length });
    }

    if (a === 'chpw') {
      const oldPw = String(b.old || '');
      const nwPw = String(b.nw || '');
      if (sess.role === 'kor') {
        const ka = await getKorAccounts();
        const acc = ka[String(sess.dv)];
        if (!acc || !acc.hash || !checkPw(oldPw, acc.hash)) return out(401, { err: 'Kata sandi lama salah' });
        if (nwPw.length < 4) return out(400, { err: 'Kata sandi baru minimal 4 karakter' });
        acc.hash = hashPw(nwPw);
        ka[String(sess.dv)] = acc;
        await setkv('kor_accounts', JSON.stringify(ka));
        return out(200, { ok: 1 });
      }
      if (!checkPw(oldPw, hash)) return out(401, { err: 'Kata sandi lama salah' });
      const newUser = b.newUser !== undefined ? cleanUser(b.newUser) : adminUser;
      if (!validUser(newUser)) return out(400, { err: 'Username Admin tidak valid (min. 3 karakter huruf/angka/._-)' });
      const ka = await getKorAccounts();
      for (let i = 0; i < 9; i++) {
        if (ka[String(i)] && cleanUser(ka[String(i)].user) === newUser) {
          return out(400, { err: 'Username sudah dipakai oleh akun Koordinator Divisi' });
        }
      }
      const ops = [setkv('admin_user', newUser)];
      if (nwPw) {
        if (nwPw.length < 6) return out(400, { err: 'Kata sandi baru Admin minimal 6 karakter' });
        ops.push(setkv('admin_hash', hashPw(nwPw)));
      }
      await sql.transaction(ops);
      res.setHeader('Set-Cookie', cookie(makeToken({ role: 'admin', user: newUser, dv: null }), MAXAGE));
      return out(200, { ok: 1, user: newUser });
    }

    // Aksi khusus Admin
    if (sess.role !== 'admin') return out(403, { err: 'Akses ditolak: fitur ini khusus Admin' });

    if (a === 'setkor' || a === 'setkorpw') {
      const dv = Number(b.dv);
      if (!Number.isInteger(dv) || dv < 0 || dv > 8) return out(400, { err: 'Divisi tidak valid' });
      const ka = await getKorAccounts();
      if (b.clear || (b.pw === null && !b.user)) {
        delete ka[String(dv)];
        await setkv('kor_accounts', JSON.stringify(ka));
        return out(200, { ok: 1, korMeta: toKorMeta(ka) });
      }
      const u = cleanUser(b.user || DEF_KOR_USERS[dv]);
      if (!validUser(u)) return out(400, { err: 'Username minimal 3 karakter (huruf kecil, angka, titik, _ atau -)' });
      if (u === adminUser) return out(400, { err: 'Username tidak boleh sama dengan username Admin' });
      for (let i = 0; i < 9; i++) {
        if (i !== dv && ka[String(i)] && cleanUser(ka[String(i)].user) === u) {
          return out(400, { err: 'Username sudah digunakan oleh divisi lain' });
        }
      }
      const existing = ka[String(dv)];
      let nextHash = existing && existing.hash ? existing.hash : null;
      const pw = b.pw == null ? '' : String(b.pw);
      if (pw !== '') {
        if (pw.length < 4) return out(400, { err: 'Kata sandi koordinator minimal 4 karakter' });
        nextHash = hashPw(pw);
      } else if (!nextHash) {
        return out(400, { err: 'Masukkan kata sandi (minimal 4 karakter) untuk mengaktifkan akun' });
      }
      ka[String(dv)] = { user: u, hash: nextHash };
      await setkv('kor_accounts', JSON.stringify(ka));
      return out(200, { ok: 1, korMeta: toKorMeta(ka) });
    }

    if (a === 'saves') { if (!b.s || typeof b.s !== 'object') return out(400, { err: 'Data tidak valid' }); await setkv('s', JSON.stringify(Calc.normalizeSettings(b.s))); return out(200, { ok: 1 }); }
    if (a === 'saveimg') {
      if (!['cv', 'bg'].includes(b.k)) return out(400, { err: 'Jenis gambar tidak valid' });
      if (b.d === null) { await sql`DELETE FROM pengaturan WHERE k = ${'img_' + b.k}`; return out(200, { ok: 1 }); }
      if (typeof b.d !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(b.d) || b.d.length > 4000000) return out(400, { err: 'Gambar tidak valid atau terlalu besar (maks. sekitar 3 MB)' });
      await setkv('img_' + b.k, b.d); return out(200, { ok: 1 });
    }
    if (a === 'restore') {
      const q = [sql`DELETE FROM peserta`];
      (Array.isArray(b.p) ? b.p : []).forEach(p => { if (p && p.id) q.push(upsert(p)); });
      if (b.s && typeof b.s === 'object') q.push(setkv('s', JSON.stringify(Calc.normalizeSettings(b.s))));
      await sql.transaction(q);
      return out(200, { ok: 1 });
    }
    if (a === 'reset') { await sql.transaction([sql`DELETE FROM peserta`, sql`DELETE FROM pengaturan WHERE k = 's'`]); return out(200, { ok: 1 }); }

    return out(404, { err: 'Aksi tidak dikenal' });
  } catch (e) {
    return out(e.status || 500, { err: e.status ? e.message : 'Kesalahan server/database' });
  }
};
