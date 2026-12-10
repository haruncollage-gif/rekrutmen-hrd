// Modul login, peran admin/user, database JSON, dan aktivitas real-time (SSE).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');

module.exports = function pasang(app, opsi) {
  const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data-app');
  const DB_FILE = path.join(DATA_DIR, 'db.json');
  const RAHASIA = process.env.SESSION_SECRET || 'ganti-rahasia-ini';
  const warna = opsi.warna || '#1f2d4d';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- database
  const hash = (pw, salt = crypto.randomBytes(8).toString('hex')) =>
    salt + ':' + crypto.scryptSync(String(pw), salt, 32).toString('hex');

  function cocok(pw, h) {
    if (typeof pw !== 'string' || typeof h !== 'string' || !h.includes(':')) return false;
    const [salt, expectedHex] = h.split(':');
    if (!salt || !expectedHex) return false;
    try {
      const actual = crypto.scryptSync(pw, salt, 32);
      const expected = Buffer.from(expectedHex, 'hex');
      return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  }

  function baca() {
    try {
      if (!fs.existsSync(DB_FILE)) return null;
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      if (!parsed || !Array.isArray(parsed.pengguna) || !Array.isArray(parsed.aktivitas)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function tulis(db) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DB_FILE + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, DB_FILE);
  }

  if (!fs.existsSync(DB_FILE)) {
    tulis({
      pengguna: [
        { id: 1, username: 'admin', nama: 'Administrator', peran: 'admin', sandi: hash(process.env.PORTAL_ADMIN_PASS), dibuat: new Date().toISOString() },
        { id: 2, username: 'user', nama: 'Pengguna Biasa', peran: 'user', sandi: hash(process.env.PORTAL_USER_PASS), dibuat: new Date().toISOString() },
      ],
      aktivitas: [],
    });
  }

  function catat(username, aksi) {
    const db = baca();
    if (!db) return;
    db.aktivitas.unshift({ waktu: new Date().toISOString(), username, aksi, server: require('os').hostname() });
    db.aktivitas = db.aktivitas.slice(0, 300);
    tulis(db);
    kirim();
  }

  // ---------- real-time (Server-Sent Events)
  const klien = new Set();
  function ringkas(db) {
    const safeDb = db || { pengguna: [], aktivitas: [] };
    const hariIni = new Date().toISOString().slice(0, 10);
    return {
      pengguna: safeDb.pengguna.length,
      admin: safeDb.pengguna.filter(p => p.peran === 'admin').length,
      hariIni: safeDb.aktivitas.filter(a => String(a.waktu || '').startsWith(hariIni)).length,
      aktivitas: safeDb.aktivitas.slice(0, 15),
    };
  }

  function kirim() {
    const db = baca();
    if (!db) return;
    const data = JSON.stringify(ringkas(db));
    for (const r of klien) {
      try {
        if (!r.writableEnded) r.write(`data: ${data}\n\n`);
      } catch {
        klien.delete(r);
      }
    }
  }

  let watcher = null;
  try {
    watcher = fs.watch(DATA_DIR, (_event, filename) => {
      if (filename && String(filename).endsWith('.tmp')) return;
      clearTimeout(kirim.t);
      kirim.t = setTimeout(kirim, 150);
    });
    if (typeof watcher.unref === 'function') watcher.unref();
  } catch {}

  // ---------- sesi (cookie bertanda tangan)
  const tanda = v => crypto.createHmac('sha256', RAHASIA).update(v).digest('hex').slice(0, 32);

  function tandaCocok(u, sig) {
    if (!u || !sig) return false;
    const expected = Buffer.from(tanda(u), 'utf8');
    const actual = Buffer.from(sig, 'utf8');
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  }

  function sesi(req) {
    const m = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie || '');
    if (!m) return null;
    let raw;
    try {
      raw = decodeURIComponent(m[1]);
    } catch {
      return null;
    }
    const dot = raw.lastIndexOf('.');
    if (dot <= 0) return null;
    const u = raw.slice(0, dot);
    const sig = raw.slice(dot + 1);
    if (!tandaCocok(u, sig)) return null;
    const db = baca();
    return (db?.pengguna || []).find(p => p.username === u) || null;
  }

  const bebas = ['/login', '/health', '/style.css', '/favicon.ico'];
  app.use(express.urlencoded({ extended: true }));
  app.use((req, res, next) => {
    req.pengguna = sesi(req);
    if (bebas.includes(req.path)) return next();
    if (!req.pengguna) return res.redirect('/login');
    if (req.path.startsWith('/admin') && req.pengguna.peran !== 'admin') {
      return res.status(403).send(halaman('Akses ditolak', '<div class="kartu"><h2>Akses ditolak</h2><p>Menu ini hanya untuk admin.</p><a href="/">Kembali</a></div>'));
    }
    if (req.method === 'POST' && !req.path.startsWith('/admin') && req.path !== '/logout') {
      res.on('finish', () => {
        if (res.statusCode < 400) catat(req.pengguna.username, `${opsi.aksi?.[req.path] || 'Mengirim data'} (${req.path})`);
      });
    }
    // sisipkan bilah pengguna ke setiap halaman HTML
    const kirimAsli = res.send.bind(res);
    res.send = body => {
      const contentType = String(res.getHeader('content-type') || '');
      if (typeof body === 'string' && !contentType.includes('application/json') && body.includes('</head>') && body.includes('<body>')) {
        const p = req.pengguna;
        const bar = `<div class="ub"><span>Masuk sebagai <b>${esc(p.nama)}</b> <em>${esc(p.peran)}</em></span><span>${p.peran === 'admin' ? '<a href="/admin">Panel Admin</a>' : ''}<a href="/">Aplikasi</a><form method="post" action="/logout"><button>Keluar</button></form></span></div>`;
        body = body.replace('</head>', `<style>${UBCSS}${opsi.css || ''}</style></head>`).replace('<body>', '<body>' + bar);
        if (req.path === '/' && opsi.hero) {
          body = opsi.heroBefore && body.includes(opsi.heroBefore)
            ? body.replace(opsi.heroBefore, opsi.hero + opsi.heroBefore)
            : body.replace(bar, bar + opsi.hero);
        }
      }
      return kirimAsli(body);
    };
    next();
  });

  const UBCSS = `.ub{display:flex;justify-content:space-between;align-items:center;gap:12px;background:#111827;color:#e5e7eb;font:12px/1 system-ui,sans-serif;padding:7px 16px}
  .ub em{font-style:normal;background:${warna};color:#fff;padding:2px 7px;border-radius:99px;margin-left:4px;font-size:11px}
  .ub span{display:flex;gap:14px;align-items:center}.ub a{color:#e5e7eb;text-decoration:none}.ub a:hover{text-decoration:underline}
  .ub form{margin:0}.ub button{background:transparent;color:#fca5a5;border:1px solid #7f1d1d;border-radius:4px;padding:3px 9px;cursor:pointer;font:inherit}`;

  // ---------- halaman login & admin
  function halaman(judul, isi, ekstra = '') {
    return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(judul)} · ${esc(opsi.brand)}</title>
    <style>*{box-sizing:border-box}body{margin:0;font:14px/1.5 system-ui,"Segoe UI",sans-serif;background:#f3f4f6;color:#1f2937}
    a{color:${warna}}.wrap{max-width:1100px;margin:24px auto;padding:0 16px}.kartu{background:#fff;border-radius:10px;box-shadow:0 1px 2px rgba(0,0,0,.05),0 8px 24px rgba(0,0,0,.06);padding:18px 20px;margin-bottom:18px}
    h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:0 0 12px}.sub{color:#6b7280;margin:0 0 18px}
    .stat{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:18px}.stat div{background:#fff;border-radius:10px;padding:14px 18px;box-shadow:0 1px 2px rgba(0,0,0,.05),0 8px 24px rgba(0,0,0,.05);border-left:4px solid ${warna}}
    .stat b{display:block;font-size:26px}.stat span{color:#6b7280;font-size:12px}
    .cols{display:grid;grid-template-columns:1fr 1fr;gap:18px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px 6px;border-bottom:1px solid #eef0f3}th{font-size:12px;color:#6b7280;font-weight:600}
    .tag{font-size:11px;padding:2px 8px;border-radius:99px;background:#eef2ff}.tag.admin{background:${warna};color:#fff}
    input,select{width:100%;padding:8px;border:1px solid #d1d5db;border-radius:6px;font:inherit}form.row{display:grid;grid-template-columns:1fr 1fr 1fr 110px 90px;gap:8px;align-items:end}
    button{background:${warna};color:#fff;border:0;border-radius:6px;padding:9px 14px;font:inherit;font-weight:600;cursor:pointer}button.hapus{background:#fee2e2;color:#b91c1c;padding:4px 10px}
    .live{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#059669}.live i{width:8px;height:8px;border-radius:50%;background:#10b981;animation:k 1.4s infinite}@keyframes k{50%{opacity:.25}}
    .feed td{font-size:13px}.baru{animation:hl 2s}@keyframes hl{from{background:#fef9c3}}
    @media(max-width:800px){.cols,.stat{grid-template-columns:1fr}form.row{grid-template-columns:1fr}}</style></head><body>${isi}${ekstra}</body></html>`;
  }

  app.get('/login', (req, res) => {
    const err = req.query.e ? '<div style="background:#fee2e2;color:#b91c1c;padding:8px 12px;border-radius:6px;margin-bottom:12px">Username atau kata sandi salah.</div>' : '';
    res.send(`<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Masuk · ${esc(opsi.brand)}</title>
    <style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;grid-template-columns:1.1fr 1fr;font:14px/1.5 system-ui,"Segoe UI",sans-serif}
    .kiri{position:relative;overflow:hidden;color:#fff;padding:48px;display:flex;flex-direction:column;justify-content:flex-end;background:${opsi.loginBg || `linear-gradient(135deg,${warna},#111827)`}}
    .kiri::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(135deg,rgba(255,255,255,.06) 0 2px,transparent 2px 18px)}
    .kiri::after{content:"";position:absolute;width:520px;height:520px;border-radius:50%;background:rgba(255,255,255,.08);right:-160px;top:-160px}
    .kiri *{position:relative;z-index:1}.kiri h1{font-size:34px;margin:0 0 8px}.kiri p{opacity:.9;max-width:440px;margin:0}
    .kanan{display:flex;align-items:center;justify-content:center;background:#f9fafb;padding:32px}
    form{width:100%;max-width:340px}h2{margin:0 0 4px}.sub{color:#6b7280;margin:0 0 22px}label{display:block;font-size:12px;color:#4b5563;margin:12px 0 4px}
    input{width:100%;padding:10px 12px;border:1px solid #d1d5db;border-radius:8px;font:inherit}input:focus{outline:2px solid ${warna};border-color:transparent}
    button{width:100%;margin-top:20px;padding:11px;border:0;border-radius:8px;background:${warna};color:#fff;font:inherit;font-weight:700;cursor:pointer}
    .demo{margin-top:18px;font-size:12px;color:#6b7280;background:#fff;border:1px dashed #d1d5db;border-radius:8px;padding:10px 12px}
    @media(max-width:760px){body{grid-template-columns:1fr}.kiri{min-height:200px;padding:28px}}</style></head><body>
    <div class="kiri"><h1>${esc(opsi.brand)}</h1><p>${esc(opsi.slogan || '')}</p></div>
    <div class="kanan"><form method="post" action="/login"><h2>Masuk</h2><p class="sub">Gunakan akun yang diberikan admin.</p>${err}
    <label>Username</label><input name="username" autofocus required><label>Kata sandi</label><input name="sandi" type="password" required>
    <button>Masuk</button><div class="demo">Akun awal: <b>admin</b> / admin123 &middot; <b>user</b> / user123</div></form></div></body></html>`);
  });

  app.post('/login', (req, res) => {
    const body = req.body || {};
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const sandi = typeof body.sandi === 'string' ? body.sandi : '';
    const db = baca();
    if (!db) return res.status(500).send('Database pengguna tidak dapat dibaca.');
    const p = db.pengguna.find(x => x.username === username);
    if (!p || !cocok(sandi, p.sandi)) return res.redirect('/login?e=1');
    res.setHeader('Set-Cookie', `sid=${encodeURIComponent(p.username + '.' + tanda(p.username))}; HttpOnly; Path=/; SameSite=Lax; Max-Age=28800`);
    catat(p.username, 'Masuk ke aplikasi');
    res.redirect(p.peran === 'admin' ? '/admin' : '/');
  });

  app.post('/logout', (req, res) => {
    if (req.pengguna) catat(req.pengguna.username, 'Keluar');
    res.setHeader('Set-Cookie', 'sid=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
    res.redirect('/login');
  });

  app.get('/admin/events', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(`data: ${JSON.stringify(ringkas(baca()))}\n\n`);
    klien.add(res);
    const ping = setInterval(() => {
      try {
        if (!res.writableEnded) res.write(': ping\n\n');
      } catch {
        clearInterval(ping);
        klien.delete(res);
      }
    }, 25000);
    if (typeof ping.unref === 'function') ping.unref();
    res.on('close', () => {
      clearInterval(ping);
      klien.delete(res);
    });
  });

  app.get('/admin', (req, res) => {
    const db = baca() || { pengguna: [], aktivitas: [] };
    const errMap = {
      invalid: 'Data pengguna tidak valid. Username hanya huruf kecil/angka/_ dan sandi minimal 6 karakter.',
      exists: 'Username sudah terdaftar.',
    };
    const errMsg = errMap[req.query.e] ? `<div style="background:#fee2e2;color:#b91c1c;padding:8px 12px;border-radius:6px;margin-bottom:12px">${esc(errMap[req.query.e])}</div>` : '';
    const baris = db.pengguna.map(p => `<tr><td><b>${esc(p.username)}</b></td><td>${esc(p.nama)}</td><td><span class="tag ${esc(p.peran)}">${esc(p.peran)}</span></td>
      <td>${new Date(p.dibuat).toLocaleDateString('id-ID')}</td><td>${p.username === 'admin' ? '' : `<form method="post" action="/admin/hapus" style="margin:0"><input type="hidden" name="id" value="${esc(p.id)}"><button class="hapus">Hapus</button></form>`}</td></tr>`).join('');
    res.send(halaman('Panel Admin', `<div class="wrap"><h1>Panel Admin</h1><p class="sub">${esc(opsi.brand)} &middot; data pengguna dan aktivitas tersimpan di database dan diperbarui langsung.</p>${errMsg}
      <div class="stat"><div><b id="s1">-</b><span>Total pengguna</span></div><div><b id="s2">-</b><span>Admin</span></div><div><b id="s3">-</b><span>Aktivitas hari ini</span></div></div>
      <div class="cols"><div class="kartu"><h2>Pengguna</h2><table><tr><th>Username</th><th>Nama</th><th>Peran</th><th>Dibuat</th><th></th></tr>${baris}</table></div>
      <div class="kartu"><h2>Aktivitas terbaru <span class="live"><i></i>langsung</span></h2><table class="feed"><thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Server</th></tr></thead><tbody id="feed"></tbody></table></div></div>
      <div class="kartu"><h2>Tambah pengguna</h2><form class="row" method="post" action="/admin/tambah"><div><label>Username</label><input name="username" required pattern="[a-z0-9_]+"></div>
      <div><label>Nama lengkap</label><input name="nama" required></div><div><label>Kata sandi</label><input name="sandi" type="password" required minlength="6"></div>
      <div><label>Peran</label><select name="peran"><option value="user">user</option><option value="admin">admin</option></select></div><button>Simpan</button></form></div></div>`,
      `<script>const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));const es=new EventSource('/admin/events');let awal=true;es.onmessage=e=>{const d=JSON.parse(e.data);s1.textContent=d.pengguna;s2.textContent=d.admin;s3.textContent=d.hariIni;
      feed.innerHTML=d.aktivitas.map((a,i)=>'<tr class="'+(!awal&&i===0?'baru':'')+'"><td>'+esc(new Date(a.waktu).toLocaleTimeString('id-ID'))+'</td><td>'+esc(a.username)+'</td><td>'+esc(a.aksi)+'</td><td style="font-size:11px;color:#6b7280">'+esc(a.server)+'</td></tr>').join('')||'<tr><td colspan=4>Belum ada aktivitas.</td></tr>';awal=false};</script>`));
  });

  app.post('/admin/tambah', (req, res) => {
    const body = req.body || {};
    const db = baca();
    if (!db) return res.status(500).send('Database pengguna tidak dapat dibaca.');
    const u = String(body.username || '').trim().toLowerCase();
    const nama = String(body.nama || '').trim();
    const sandi = typeof body.sandi === 'string' ? body.sandi : '';
    if (!/^[a-z0-9_]+$/.test(u) || !nama || sandi.length < 6) {
      return res.redirect('/admin?e=invalid');
    }
    if (db.pengguna.some(p => p.username === u)) {
      return res.redirect('/admin?e=exists');
    }
    const nextId = Math.max(0, ...db.pengguna.map(p => Number(p.id) || 0)) + 1;
    db.pengguna.push({
      id: nextId,
      username: u,
      nama,
      peran: body.peran === 'admin' ? 'admin' : 'user',
      sandi: hash(sandi),
      dibuat: new Date().toISOString(),
    });
    tulis(db);
    catat(req.pengguna.username, `Menambah pengguna ${u}`);
    res.redirect('/admin');
  });

  app.post('/admin/hapus', (req, res) => {
    const body = req.body || {};
    const db = baca();
    if (!db) return res.status(500).send('Database pengguna tidak dapat dibaca.');
    const id = Number(body.id);
    if (Number.isInteger(id)) {
      const p = db.pengguna.find(x => x.id === id);
      if (p && p.username !== 'admin') {
        db.pengguna = db.pengguna.filter(x => x !== p);
        tulis(db);
        catat(req.pengguna.username, `Menghapus pengguna ${p.username}`);
      }
    }
    res.redirect('/admin');
  });

  return {
    isDbReady: () => {
      try {
        fs.accessSync(DATA_DIR, fs.constants.R_OK | fs.constants.W_OK);
        return Boolean(baca());
      } catch {
        return false;
      }
    },
  };
};
