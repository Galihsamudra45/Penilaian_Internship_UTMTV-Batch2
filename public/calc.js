// Single source of truth untuk perhitungan Sistem Penilaian Internship UTM TV
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GradingCalc = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const AS = [
    'Kedisiplinan',
    'Tanggung Jawab',
    'Etika dan Sikap',
    'Kerja Sama Tim',
    'Keaktifan dan Inisiatif',
    'Kemampuan Belajar dan Adaptasi'
  ];
  const AW = [20, 20, 15, 15, 15, 15];
  const MAIN_WEIGHTS = [40, 60];
  const MAX_BONUS_HS = 0.25;
  const MAX_BONUS_SS = 0.25;
  const MAX_FINAL_SCORE = 5;

  const DEF_HS = [
    'Bahasa Inggris',
    'Pemrograman / Web',
    'Editing Video',
    'Desain Grafis'
  ];
  const DEF_SS = [
    'Kepemimpinan',
    'Komunikasi',
    'Kerja Sama Tim',
    'Manajemen Waktu'
  ];

  const PS = [
    ['4.51 – 5.00', 'Sangat Baik'],
    ['3.51 – 4.50', 'Baik'],
    ['2.51 – 3.50', 'Cukup'],
    ['1.51 – 2.50', 'Kurang'],
    ['1.00 – 1.50', 'Sangat Kurang']
  ];

  function num(v) {
    if (v === '' || v == null || typeof v === 'boolean') return null;
    if (typeof v === 'string' && v.trim() === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function skillNum(v) {
    const n = num(v);
    if (n == null || n < 1 || n > 5) return null;
    return n;
  }

  function validateSkillInput(v) {
    if (v === '' || v == null || (typeof v === 'string' && v.trim() === '')) {
      return { ok: true, value: null };
    }
    const n = Number(v);
    if (!Number.isFinite(n)) {
      return { ok: false, err: 'Nilai skill harus berupa angka 1–5 atau dikosongkan.' };
    }
    if (n === 0) {
      return { ok: false, err: 'Angka 0 tidak diperbolehkan sebagai nilai skill. Kosongkan kolom jika tidak dinilai.' };
    }
    if (n < 1 || n > 5) {
      return { ok: false, err: 'Nilai skill harus berada pada rentang 1 sampai 5.' };
    }
    return { ok: true, value: n };
  }

  function validateScoreInput(v) {
    if (v === '' || v == null || (typeof v === 'string' && v.trim() === '')) {
      return { ok: true, value: '' };
    }
    const n = Number(v);
    if (!Number.isFinite(n)) {
      return { ok: false, err: 'Nilai harus berupa angka 1–5 atau dikosongkan.' };
    }
    if (n === 0) {
      return { ok: false, err: 'Angka 0 tidak diperbolehkan. Masukkan nilai 1–5 atau kosongkan kolom jika tidak menilai.' };
    }
    if (n < 1 || n > 5) {
      return { ok: false, err: 'Nilai harus berada pada rentang 1 sampai 5.' };
    }
    return { ok: true, value: n };
  }

  function round2(v) {
    if (v == null || !Number.isFinite(v)) return null;
    return Math.round((v + 1e-12) * 100) / 100;
  }

  function avg(arr) {
    const a = (Array.isArray(arr) ? arr : []).map(num).filter(x => x != null);
    return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  }

  function tavg(arr, tr) {
    let a = (Array.isArray(arr) ? arr : []).map(num).filter(x => x != null).sort((x, y) => x - y);
    if (tr && a.length >= 5) a = a.slice(1, -1);
    return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  }

  function wavg(vals, weights) {
    let s = 0;
    let m = 0;
    vals.forEach((v, i) => {
      if (v != null) {
        s += weights[i];
        m += v * weights[i];
      }
    });
    return s ? m / s : null;
  }

  function avgSkills(items) {
    const a = (Array.isArray(items) ? items : [])
      .map(it => skillNum(it && typeof it === 'object' ? it.v : it))
      .filter(v => v != null);
    return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  }

  function bonusFromAvg(avgVal, maxBonus) {
    const cap = maxBonus == null ? MAX_BONUS_HS : maxBonus;
    if (avgVal == null) return 0;
    return (avgVal / 5) * cap;
  }

  function normalizeSettings(s) {
    const out = Object.assign({}, s && typeof s === 'object' ? s : {});
    out.w = MAIN_WEIGHTS.slice();
    return out;
  }

  function getSingleU(uVal) {
    if (Array.isArray(uVal)) return avg(uVal);
    return num(uVal);
  }

  function calc(p, s) {
    const x = (p && p.x) || {};
    const uArr = Array.isArray(x.u) ? x.u : [];
    const kArr = Array.isArray(x.k) ? x.k : [];
    const mArr = Array.isArray(x.m) ? x.m : [];
    const r = {};

    // 1. Penilaian Umum (40%, diisi 1 koordinator masing-masing divisi)
    r.asp = AS.map((_, i) => getSingleU(uArr[i]));
    r.u = wavg(r.asp, AW);

    // 2. Penilaian Khusus Divisi (60%, diisi 1 koordinator masing-masing divisi)
    r.ind = Array.from({ length: Math.max(6, kArr.length) }, (_, i) => {
      const k = num(kArr[i]);
      return k != null ? k : num(mArr[i]);
    });
    r.kh = avg(r.ind);

    // 3. Nilai Utama = (Penilaian Umum * 0.40) + (Penilaian Khusus * 0.60)
    if (r.u != null && r.kh != null) {
      r.ut = r.u * 0.40 + r.kh * 0.60;
    } else {
      r.ut = wavg([r.u, r.kh], MAIN_WEIGHTS);
    }

    // 4. Skill Tambahan (Bonus opsional, presisi penuh sebelum pembulatan akhir)
    r.hd = avgSkills(x.hs);
    r.sf = avgSkills(x.ss);
    r.bhd = bonusFromAvg(r.hd, MAX_BONUS_HS);
    r.bsf = bonusFromAvg(r.sf, MAX_BONUS_SS);
    r.btot = r.bhd + r.bsf;

    // 5. Nilai Akhir = MIN(5.00, Nilai Utama + Bonus Hard Skill + Bonus Soft Skill)
    if (r.ut == null) {
      r.rawFinal = null;
      r.fFull = null;
      r.f = null;
    } else {
      r.rawFinal = r.ut + r.bhd + r.bsf;
      r.fFull = Math.min(MAX_FINAL_SCORE, r.rawFinal);
      r.f = round2(r.fFull);
    }

    r.v = [r.u, r.kh, r.ut, r.bhd, r.bsf];
    return r;
  }

  function pr(v) {
    if (v == null || !Number.isFinite(v)) return '';
    const n = round2(v);
    if (n >= 4.51) return 'Sangat Baik';
    if (n >= 3.51) return 'Baik';
    if (n >= 2.51) return 'Cukup';
    if (n >= 1.51) return 'Kurang';
    return 'Sangat Kurang';
  }

  function rank(p, list, s) {
    if (!p || !Array.isArray(list)) return ['', ''];
    const fp = calc(p, s).f;
    if (fp == null) return ['', ''];
    const scored = list.map(q => ({ q, f: calc(q, s).f })).filter(it => it.f != null);
    const divScored = scored.filter(it => it.q.dv == p.dv);
    const overallRank = scored.filter(it => it.f > fp).length + 1;
    const divRank = divScored.filter(it => it.f > fp).length + 1;
    return [
      overallRank + ' dari ' + scored.length,
      divRank + ' dari ' + divScored.length
    ];
  }

  function sanitizeSkillList(list) {
    if (!Array.isArray(list)) return { ok: true, list: [] };
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i] && typeof list[i] === 'object' ? list[i] : { n: '', v: null };
      const check = validateSkillInput(item.v);
      if (!check.ok) return { ok: false, err: check.err };
      out.push({ n: String(item.n == null ? '' : item.n), v: check.value });
    }
    return { ok: true, list: out };
  }

  function sanitizeParticipantForSave(p) {
    if (!p || typeof p !== 'object' || !p.id) {
      return { ok: false, err: 'Data peserta tidak valid' };
    }
    const copy = JSON.parse(JSON.stringify(p));
    const dvNum = copy.dv == null ? 0 : Number(copy.dv);
    if (!Number.isInteger(dvNum) || dvNum < 0 || dvNum > 8) {
      return { ok: false, err: 'Divisi peserta tidak valid' };
    }
    copy.dv = dvNum;
    if (!copy.x || typeof copy.x !== 'object') copy.x = {};

    const hsRes = sanitizeSkillList(copy.x.hs);
    if (!hsRes.ok) return hsRes;
    copy.x.hs = hsRes.list;

    const ssRes = sanitizeSkillList(copy.x.ss);
    if (!ssRes.ok) return ssRes;
    copy.x.ss = ssRes.list;

    if (Array.isArray(copy.x.u)) {
      for (let i = 0; i < copy.x.u.length; i++) {
        if (Array.isArray(copy.x.u[i])) {
          for (let j = 0; j < copy.x.u[i].length; j++) {
            const c = validateScoreInput(copy.x.u[i][j]);
            if (!c.ok) return c;
            copy.x.u[i][j] = c.value;
          }
        } else {
          const c = validateScoreInput(copy.x.u[i]);
          if (!c.ok) return c;
          copy.x.u[i] = c.value;
        }
      }
    }
    for (const key of ['k', 'm']) {
      if (Array.isArray(copy.x[key])) {
        for (let i = 0; i < copy.x[key].length; i++) {
          const c = validateScoreInput(copy.x[key][i]);
          if (!c.ok) return c;
          copy.x[key][i] = c.value;
        }
      }
    }

    return { ok: true, p: copy };
  }

  return {
    AS,
    AW,
    MAIN_WEIGHTS,
    MAX_BONUS_HS,
    MAX_BONUS_SS,
    MAX_FINAL_SCORE,
    DEF_HS,
    DEF_SS,
    PS,
    num,
    skillNum,
    validateSkillInput,
    validateScoreInput,
    round2,
    avg,
    tavg,
    wavg,
    avgSkills,
    bonusFromAvg,
    normalizeSettings,
    getSingleU,
    calc,
    pr,
    rank,
    sanitizeParticipantForSave
  };
}));
