require('dotenv').config();
const express = require('express');
const os = require('os');
const path = require('path');
const info = require('./data/info.json');
const pasangAuth = require('./lib/auth');
const nextcloud = require('./lib/nextcloud');

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function createApp(env = process.env) {
  const app = express();
  const ncConfig = nextcloud.getConfig(env);
  const provisionState = {
    ready: false,
    sharedDirs: nextcloud.ensureSharedDirs(ncConfig.docsDir, ncConfig.folders),
    folders: {},
    lastError: null,
    lastAttemptAt: null,
  };

  const authStatus = pasangAuth(app, {
    brand: 'PT Nusantara Logistik',
    warna: '#9a3412',
    slogan: 'Kelola CV pelamar dan hasil wawancara dalam satu portal.',
    loginBg: '',
    aksi: {},
  });

  app.use(express.static(path.join(__dirname, 'public')));

  const NC = ncConfig.publicUrl;
  const FOLDER = ncConfig.folders;

  app.get('/', (req, res) => {
    const baris = info.rak.map(r => {
      const folderName = FOLDER[r.folder] || '';
      const folderHref = nextcloud.buildFolderUrl(NC, folderName);
      const actionLink = folderHref
        ? `<a href="${esc(folderHref)}" target="_blank" rel="noopener">Buka folder</a>`
        : '<span class="warn">URL belum diatur</span>';
      return `<tr><td><b>${esc(r.nama)}</b><br><span style="color:#666;font-size:12px">${esc(r.isi)}</span></td>
      <td>${esc(r.akses)}</td><td>${actionLink}</td></tr>`;
    }).join('');

    const news = info.berita.map(b => `<li><span class="d">${esc(b[0])}</span><b>${esc(b[1])}</b>${esc(b[2])}</li>`).join('');
    const docTab = NC ? `<a href="${esc(NC)}" target="_blank" rel="noopener">Dokumen</a>` : '<a href="#akses-dokumen">Dokumen</a>';
    const ncButton = NC
      ? `<p><a href="${esc(NC)}" target="_blank" rel="noopener">Buka Nextcloud &rarr;</a></p>`
      : '<p class="warn">Alamat Nextcloud belum dikonfigurasi.</p>';

    res.send(`<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>PT Nusantara Logistik</title><link rel="stylesheet" href="/style.css"></head><body>
    <div class="head"><div class="in"><div class="logo">PT Nusantara Logistik<small>Portal Rekrutmen HRD</small></div>
    <div class="tabs"><a class="on" href="/">Beranda</a>${docTab}<a href="/health">Status</a></div></div></div><section class="hero"><div class="hin"><div><h2>Rekrutmen 2026</h2><p>Kelola CV pelamar dan hasil wawancara dalam satu portal.</p><div class="chips"><span>3 lowongan aktif</span><span>128 pelamar</span><span>Batas berkas 20 Des</span></div></div><svg viewBox="0 0 150 150"><rect x="35" y="15" width="80" height="115" rx="8"/><circle cx="75" cy="58" r="18" fill="rgba(0,0,0,.25)"/><rect x="52" y="88" width="46" height="8" rx="4" fill="rgba(0,0,0,.25)"/><rect x="60" y="103" width="30" height="6" rx="3" fill="rgba(0,0,0,.25)"/></svg></div></section>
    <div class="wrap"><div>
      <div class="box"><h3>Berkas Rekrutmen</h3><table><tr><th>Folder</th><th>Akses</th><th></th></tr>${baris}</table></div>
      <div class="box"><h3>Pengumuman</h3><ul class="news">${news}</ul></div></div>
    <div><div class="box" id="akses-dokumen"><h3>Akses Dokumen</h3><div class="bd">Gunakan akun HRD.
      ${ncButton}
      <p style="font-size:12px">Alamat server: <span class="url">${NC ? esc(NC) : '<span class="warn">NEXTCLOUD_URL belum diatur</span>'}</span></p>
      <p style="font-size:12px;color:#666">Folder target: <code>${esc(FOLDER[0])}</code> &amp; <code>${esc(FOLDER[1])}</code></p></div></div>
      <div class="box"><h3>Kontak</h3><div class="bd">hrd@nusantaralog.co.id</div></div></div></div>
    <div class="foot">Server ${esc(os.hostname())} &middot; Akses melalui jaringan privat.</div></body></html>`);
  });

  app.get('/health', async (_req, res) => {
    const dbReady = authStatus.isDbReady();
    const ncStatus = await nextcloud.checkNextcloudStatus(ncConfig.internalUrl);
    const payload = {
      status: dbReady ? 'ok' : 'degraded',
      dataDir: dbReady ? 'ok' : 'error',
      nextcloud: {
        publicUrl: NC,
        internalUrl: ncConfig.internalUrl,
        reachable: ncStatus.reachable,
        installed: ncStatus.installed,
        folders: FOLDER,
        provisioned: provisionState.ready,
        folderStatus: provisionState.folders,
        sharedDirs: provisionState.sharedDirs,
      },
    };
    res.status(dbReady ? 200 : 503).json(payload);
  });

  return { app, ncConfig, provisionState };
}

function start() {
  const { app, ncConfig, provisionState } = createApp();
  const PORT = Number(process.env.PORT || process.env.HR_PORT || 5003);
  const HOST = process.env.HR_HOST || '0.0.0.0';

  const server = app.listen(PORT, HOST, () => {
    console.log(`PT Nusantara Logistik berjalan di http://${HOST}:${PORT}`);
    nextcloud.provisionFoldersWithRetry({
      config: ncConfig,
      stateTarget: provisionState,
    });
  });

  return server;
}

if (require.main === module) {
  start();
}

module.exports = { createApp, start };
