const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const nextcloud = require('../lib/nextcloud');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

async function startTestServer(envOverrides = {}) {
  const saved = {};
  for (const [k, v] of Object.entries(envOverrides)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }

  delete require.cache[require.resolve('../server')];
  const { createApp } = require('../server');
  const { app } = createApp(process.env);

  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    close: async () => {
      await new Promise(resolve => server.close(resolve));
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    },
  };
}

test('nextcloud.buildFolderUrl menghasilkan URL folder yang benar atau kosong jika base kosong', () => {
  assert.equal(
    nextcloud.buildFolderUrl('http://100.106.94.41:8080/', 'CV-Pelamar'),
    'http://100.106.94.41:8080/index.php/apps/files/?dir=/CV-Pelamar'
  );
  assert.equal(
    nextcloud.buildFolderUrl('http://100.106.94.41:8080', 'Hasil-Wawancara'),
    'http://100.106.94.41:8080/index.php/apps/files/?dir=/Hasil-Wawancara'
  );
  assert.equal(nextcloud.buildFolderUrl('', 'CV-Pelamar'), '');
});

test('nextcloud.provisionFoldersWithRetry melakukan retry hingga Nextcloud siap dan membuat folder via MKCOL', async () => {
  const docsDir = makeTempDir('hr-docs-');
  const calls = [];
  let statusChecks = 0;

  const mockFetch = async (url, opts = {}) => {
    calls.push({ method: opts.method || 'GET', url });
    if (url.endsWith('/status.php')) {
      statusChecks++;
      if (statusChecks === 1) {
        return { ok: false, status: 503 };
      }
      return { ok: true, status: 200, json: async () => ({ installed: true, versionstring: '30.0.0' }) };
    }
    if (opts.method === 'PROPFIND') {
      if (url.endsWith('/CV-Pelamar')) return { ok: false, status: 404 };
      if (url.endsWith('/Hasil-Wawancara')) return { ok: true, status: 207 };
    }
    if (opts.method === 'MKCOL') {
      return { ok: true, status: 201 };
    }
    throw new Error(`Unexpected request: ${opts.method} ${url}`);
  };

  try {
    const state = await nextcloud.provisionFoldersWithRetry({
      config: {
        publicUrl: 'http://100.106.94.41:8080',
        internalUrl: 'http://nextcloud:80',
        username: 'admin',
        password: 'secret',
        folders: ['CV-Pelamar', 'Hasil-Wawancara'],
        docsDir,
      },
      fetchImpl: mockFetch,
      retries: 3,
      delayMs: 1,
      sleepFn: async () => {},
      logger: { log: () => {}, warn: () => {} },
    });

    assert.equal(state.ready, true);
    assert.deepEqual(state.folders, {
      'CV-Pelamar': 'created',
      'Hasil-Wawancara': 'exists',
    });
    assert.equal(fs.existsSync(path.join(docsDir, 'CV-Pelamar')), true);
    assert.equal(fs.existsSync(path.join(docsDir, 'Hasil-Wawancara')), true);
    assert.ok(calls.some(c => c.method === 'MKCOL' && c.url.endsWith('/CV-Pelamar')));
  } finally {
    fs.rmSync(docsDir, { recursive: true, force: true });
  }
});

test('nextcloud.ensureWebdavFolder menganggap HTTP 405 pada MKCOL sebagai folder sudah ada', async () => {
  const mockFetch = async (_url, opts) => {
    if (opts.method === 'PROPFIND') return { ok: false, status: 404 };
    if (opts.method === 'MKCOL') return { ok: false, status: 405 };
    throw new Error('Unexpected');
  };

  const result = await nextcloud.ensureWebdavFolder({
    internalUrl: 'http://nextcloud:80',
    username: 'admin',
    password: 'secret',
    folder: 'CV-Pelamar',
    fetchImpl: mockFetch,
  });
  assert.equal(result, 'exists');
});

test('portal HTTP routes: /health, auth guard, cookie malformed aman, login, dashboard folder & admin RBAC', async () => {
  const dataDir = makeTempDir('hr-data-');
  const docsDir = makeTempDir('hr-shared-');
  const srv = await startTestServer({
    DATA_DIR: dataDir,
    DOCS_DIR: docsDir,
    SESSION_SECRET: 'test-secret-key-123456',
    NEXTCLOUD_URL: 'http://100.106.94.41:8080',
    NEXTCLOUD_INTERNAL_URL: 'http://127.0.0.1:9',
    FOLDER_1: 'CV-Pelamar',
    FOLDER_2: 'Hasil-Wawancara',
  });

  try {
    // 1. /health tanpa login tetap bisa diakses dan melaporkan folder target
    const healthRes = await fetch(`${srv.baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, 'ok');
    assert.equal(healthJson.dataDir, 'ok');
    assert.deepEqual(healthJson.nextcloud.folders, ['CV-Pelamar', 'Hasil-Wawancara']);

    // 2. Cookie malformed (URIError) tidak membuat server crash (redirect ke /login)
    const badCookieRes = await fetch(`${srv.baseUrl}/`, {
      redirect: 'manual',
      headers: { Cookie: 'sid=%E0%A4%A' },
    });
    assert.equal(badCookieRes.status, 302);
    assert.equal(badCookieRes.headers.get('location'), '/login');

    // 3. POST /login dengan payload non-urlencoded (req.body undefined) tidak crash
    const emptyPostRes = await fetch(`${srv.baseUrl}/login`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', sandi: 'admin123' }),
    });
    assert.equal(emptyPostRes.status, 302);
    assert.equal(emptyPostRes.headers.get('location'), '/login?e=1');

    // 4. Login user biasa berhasil dan merender link Nextcloud CV-Pelamar & Hasil-Wawancara
    const userLogin = await fetch(`${srv.baseUrl}/login`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'username=user&sandi=user123',
    });
    assert.equal(userLogin.status, 302);
    assert.equal(userLogin.headers.get('location'), '/');
    const userCookie = userLogin.headers.get('set-cookie').split(';')[0];

    const homeRes = await fetch(`${srv.baseUrl}/`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.match(homeHtml, /http:\/\/100\.106\.94\.41:8080\/index\.php\/apps\/files\/\?dir=\/CV-Pelamar/);
    assert.match(homeHtml, /http:\/\/100\.106\.94\.41:8080\/index\.php\/apps\/files\/\?dir=\/Hasil-Wawancara/);

    // 5. User biasa ditolak di /admin (403)
    const forbiddenRes = await fetch(`${srv.baseUrl}/admin`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(forbiddenRes.status, 403);

    // 6. Login admin berhasil & validasi /admin/tambah dengan sandi kurang dari 6 karakter ditolak bersih
    const adminLogin = await fetch(`${srv.baseUrl}/login`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'username=admin&sandi=admin123',
    });
    assert.equal(adminLogin.status, 302);
    assert.equal(adminLogin.headers.get('location'), '/admin');
    const adminCookie = adminLogin.headers.get('set-cookie').split(';')[0];

    const invalidCreate = await fetch(`${srv.baseUrl}/admin/tambah`, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        Cookie: adminCookie,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'username=hr_staff&nama=Staf+HR&sandi=123',
    });
    assert.equal(invalidCreate.status, 302);
    assert.equal(invalidCreate.headers.get('location'), '/admin?e=invalid');

    const validCreate = await fetch(`${srv.baseUrl}/admin/tambah`, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        Cookie: adminCookie,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'username=hr_staff&nama=Staf+HR&sandi=rahasia123&peran=user',
    });
    assert.equal(validCreate.status, 302);
    assert.equal(validCreate.headers.get('location'), '/admin');
  } finally {
    await srv.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(docsDir, { recursive: true, force: true });
  }
});
