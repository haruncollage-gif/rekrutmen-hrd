const fs = require('fs');
const path = require('path');

function getConfig(env = process.env) {
  const publicUrl = String(env.NEXTCLOUD_URL || '').trim().replace(/\/$/, '');
  const internalUrl = String(env.NEXTCLOUD_INTERNAL_URL || env.NEXTCLOUD_URL || '').trim().replace(/\/$/, '');
  const username = String(env.NEXTCLOUD_USER || env.NEXTCLOUD_ADMIN_USER || '').trim();
  const password = String(env.NEXTCLOUD_PASS || env.NEXTCLOUD_ADMIN_PASSWORD || '');
  const folders = [
    String(env.FOLDER_1 || 'CV-Pelamar').trim() || 'CV-Pelamar',
    String(env.FOLDER_2 || 'Hasil-Wawancara').trim() || 'Hasil-Wawancara',
  ];
  const docsDir = String(env.DOCS_DIR || '').trim();
  return { publicUrl, internalUrl, username, password, folders, docsDir };
}

function encodeFolderPath(folder) {
  return String(folder || '')
    .split('/')
    .map(s => s.trim())
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/');
}

function buildFolderUrl(publicUrl, folder) {
  const base = String(publicUrl || '').trim().replace(/\/$/, '');
  if (!base) return '';
  const encoded = encodeFolderPath(folder);
  return `${base}/index.php/apps/files/?dir=/${encoded}`;
}

function ensureSharedDirs(docsDir, folders) {
  if (!docsDir) return {};
  const results = {};
  for (const folder of folders) {
    const parts = String(folder || '').split('/').map(s => s.trim()).filter(Boolean);
    if (parts.length === 0) continue;
    const target = path.join(docsDir, ...parts);
    try {
      fs.mkdirSync(target, { recursive: true });
      results[folder] = { ok: true, path: target };
    } catch (err) {
      results[folder] = { ok: false, path: target, error: err.message };
    }
  }
  return results;
}

async function fetchWithTimeout(fetchImpl, url, options = {}, timeoutMs = 4000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (typeof timer.unref === 'function') timer.unref();
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function checkNextcloudStatus(internalUrl, fetchImpl = fetch, timeoutMs = 2000) {
  if (!internalUrl) {
    return { reachable: false, installed: false, error: 'NEXTCLOUD_INTERNAL_URL belum diatur' };
  }
  try {
    const res = await fetchWithTimeout(fetchImpl, `${internalUrl}/status.php`, { method: 'GET' }, timeoutMs);
    if (!res.ok) {
      return { reachable: false, installed: false, error: `HTTP ${res.status}` };
    }
    const data = await res.json();
    return {
      reachable: true,
      installed: Boolean(data && data.installed),
      version: data?.versionstring || null,
    };
  } catch (err) {
    return { reachable: false, installed: false, error: err.message };
  }
}

async function ensureWebdavFolder({ internalUrl, username, password, folder, fetchImpl = fetch, timeoutMs = 5000 }) {
  const segments = String(folder || '').split('/').map(s => s.trim()).filter(Boolean);
  if (segments.length === 0) return 'skipped';

  const authHeader = 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64');
  let prefix = '';
  let lastStatus = 'exists';

  for (const seg of segments) {
    prefix = prefix ? `${prefix}/${seg}` : seg;
    const url = `${internalUrl}/remote.php/dav/files/${encodeURIComponent(username)}/${encodeFolderPath(prefix)}`;

    const checkRes = await fetchWithTimeout(
      fetchImpl,
      url,
      {
        method: 'PROPFIND',
        headers: {
          Authorization: authHeader,
          Depth: '0',
        },
      },
      timeoutMs
    );

    if (checkRes.status === 207 || checkRes.status === 200) {
      lastStatus = 'exists';
      continue;
    }

    if (checkRes.status !== 404) {
      throw new Error(`PROPFIND ${prefix} gagal (HTTP ${checkRes.status})`);
    }

    const mkRes = await fetchWithTimeout(
      fetchImpl,
      url,
      {
        method: 'MKCOL',
        headers: {
          Authorization: authHeader,
        },
      },
      timeoutMs
    );

    if (mkRes.status === 201) {
      lastStatus = 'created';
    } else if (mkRes.status === 405) {
      lastStatus = 'exists';
    } else {
      throw new Error(`MKCOL ${prefix} gagal (HTTP ${mkRes.status})`);
    }
  }

  return lastStatus;
}

async function provisionFoldersWithRetry({
  config = getConfig(),
  fetchImpl = fetch,
  retries = 12,
  delayMs = 5000,
  sleepFn,
  logger = console,
  stateTarget,
} = {}) {
  const sleep = sleepFn || (ms => new Promise(resolve => {
    const t = setTimeout(resolve, ms);
    if (typeof t.unref === 'function') t.unref();
  }));

  const state = stateTarget || {
    ready: false,
    sharedDirs: {},
    folders: {},
    lastError: null,
    lastAttemptAt: null,
  };

  state.sharedDirs = ensureSharedDirs(config.docsDir, config.folders);

  if (!config.internalUrl || !config.username || !config.password) {
    state.lastError = 'Konfigurasi WebDAV Nextcloud (URL/user/password) belum lengkap';
    logger.warn(`[nextcloud] ${state.lastError}; melewati auto-create WebDAV.`);
    return state;
  }

  for (let attempt = 1; attempt <= retries; attempt++) {
    state.lastAttemptAt = new Date().toISOString();
    try {
      const ncStatus = await checkNextcloudStatus(config.internalUrl, fetchImpl, 3000);
      if (!ncStatus.reachable || !ncStatus.installed) {
        throw new Error(ncStatus.error || 'Nextcloud belum selesai instalasi');
      }

      const folderResults = {};
      for (const folder of config.folders) {
        folderResults[folder] = await ensureWebdavFolder({
          internalUrl: config.internalUrl,
          username: config.username,
          password: config.password,
          folder,
          fetchImpl,
        });
      }

      state.folders = folderResults;
      state.ready = true;
      state.lastError = null;
      logger.log('[nextcloud] Folder siap:', folderResults);
      return state;
    } catch (err) {
      state.ready = false;
      state.lastError = err.message;
      logger.warn(`[nextcloud] Percobaan ${attempt}/${retries} gagal: ${err.message}`);
      if (attempt < retries) {
        await sleep(delayMs);
      }
    }
  }

  return state;
}

module.exports = {
  getConfig,
  encodeFolderPath,
  buildFolderUrl,
  ensureSharedDirs,
  checkNextcloudStatus,
  ensureWebdavFolder,
  provisionFoldersWithRetry,
};
