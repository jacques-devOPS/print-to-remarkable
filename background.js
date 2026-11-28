'use strict';

// ── CRC32 ─────────────────────────────────────────────────────────────────────
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c;
  }
  return t;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// ── ZIP BUILDER (STORE — no compression; valid for EPUB) ──────────────────────
function buildZip(entries) {
  const enc = new TextEncoder();
  const parts = [];
  const centralDir = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const data = entry.data instanceof Uint8Array ? entry.data : enc.encode(entry.data);
    const crc = crc32(data);
    const size = data.length;

    // Local file header
    const lfh = new DataView(new ArrayBuffer(30 + nameBytes.length));
    lfh.setUint32(0,  0x04034b50, true); // signature
    lfh.setUint16(4,  20, true);          // version needed
    lfh.setUint16(6,  0, true);           // flags
    lfh.setUint16(8,  0, true);           // compression: STORE
    lfh.setUint16(10, 0, true);           // mod time
    lfh.setUint16(12, 0, true);           // mod date
    lfh.setUint32(14, crc, true);
    lfh.setUint32(18, size, true);
    lfh.setUint32(22, size, true);
    lfh.setUint16(26, nameBytes.length, true);
    lfh.setUint16(28, 0, true);
    new Uint8Array(lfh.buffer).set(nameBytes, 30);

    // Central directory entry
    const cde = new DataView(new ArrayBuffer(46 + nameBytes.length));
    cde.setUint32(0,  0x02014b50, true);
    cde.setUint16(4,  20, true);
    cde.setUint16(6,  20, true);
    cde.setUint16(8,  0, true);
    cde.setUint16(10, 0, true);
    cde.setUint16(12, 0, true);
    cde.setUint16(14, 0, true);
    cde.setUint32(16, crc, true);
    cde.setUint32(20, size, true);
    cde.setUint32(24, size, true);
    cde.setUint16(28, nameBytes.length, true);
    cde.setUint16(30, 0, true);
    cde.setUint16(32, 0, true);
    cde.setUint16(34, 0, true);
    cde.setUint16(36, 0, true);
    cde.setUint32(38, 0, true);
    cde.setUint32(42, offset, true);
    new Uint8Array(cde.buffer).set(nameBytes, 46);

    parts.push(new Uint8Array(lfh.buffer), data);
    centralDir.push(new Uint8Array(cde.buffer));
    offset += lfh.buffer.byteLength + size;
  }

  const cdOffset = offset;
  const cdSize = centralDir.reduce((s, b) => s + b.length, 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0,  0x06054b50, true);
  eocd.setUint16(4,  0, true);
  eocd.setUint16(6,  0, true);
  eocd.setUint16(8,  entries.length, true);
  eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, cdSize, true);
  eocd.setUint32(16, cdOffset, true);
  eocd.setUint16(20, 0, true);

  return new Blob([...parts, ...centralDir, new Uint8Array(eocd.buffer)],
    { type: 'application/epub+zip' });
}

// ── EPUB BUILDER ──────────────────────────────────────────────────────────────
function buildEpub(title, xhtml, images = []) {
  const id = crypto.randomUUID();
  const safeTitle = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const manifestImages = images.map((img, i) =>
    `<item id="img${i}" href="images/img${i}.${img.ext}" media-type="${img.mime}"/>`
  ).join('\n    ');

  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="uid" version="2.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>${safeTitle}</dc:title>
    <dc:language>en</dc:language>
    <dc:identifier id="uid">${id}</dc:identifier>
  </metadata>
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="content" href="content.xhtml" media-type="application/xhtml+xml"/>
    ${manifestImages}
  </manifest>
  <spine toc="ncx">
    <itemref idref="content"/>
  </spine>
</package>`;

  const ncx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="${id}"/></head>
  <docTitle><text>${safeTitle}</text></docTitle>
  <navMap>
    <navPoint id="navPoint-1" playOrder="1">
      <navLabel><text>${safeTitle}</text></navLabel>
      <content src="content.xhtml"/>
    </navPoint>
  </navMap>
</ncx>`;

  const entries = [
    { name: 'mimetype', data: 'application/epub+zip' },
    { name: 'META-INF/container.xml', data: `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>` },
    { name: 'OEBPS/content.opf', data: opf },
    { name: 'OEBPS/toc.ncx', data: ncx },
    { name: 'OEBPS/content.xhtml', data: xhtml },
  ];

  for (let i = 0; i < images.length; i++) {
    entries.push({ name: `OEBPS/images/img${i}.${images[i].ext}`, data: images[i].data });
  }

  return buildZip(entries);
}

// ── STORAGE HELPERS ───────────────────────────────────────────────────────────
async function getProfiles() {
  const r = await chrome.storage.local.get('profiles');
  return r.profiles || [];
}

async function saveProfiles(profiles) {
  await chrome.storage.local.set({ profiles });
}

async function getActiveProfileId() {
  const r = await chrome.storage.local.get('activeProfileId');
  return r.activeProfileId || null;
}

async function getActiveProfile() {
  const [profiles, activeId] = await Promise.all([getProfiles(), getActiveProfileId()]);
  if (!profiles.length) return null;
  return profiles.find(p => p.id === activeId) || profiles[0];
}

async function updateProfile(id, patch) {
  const profiles = await getProfiles();
  const idx = profiles.findIndex(p => p.id === id);
  if (idx === -1) return;
  profiles[idx] = { ...profiles[idx], ...patch };
  await saveProfiles(profiles);
  return profiles[idx];
}

async function getPrefs() {
  const r = await chrome.storage.sync.get({ defaultBehaviour: 'epub', includePageUrl: true, includeImages: false });
  return r;
}

// ── SERVER TYPES ──────────────────────────────────────────────────────────────
// rmfakecloud: everything lives on one host (your server).
// official:   official cloud — auth host VERIFIED live; connect page and storage host
//             are best-effort defaults, overridable per profile (authUrl/storageUrl/connectUrl).
const OFFICIAL_CLOUD = {
  tokenUrl:   'https://webapp.cloud.remarkable.com',             // VERIFIED live: 401 on bad bearer
  storageUrl: 'https://document-storage.cloud.remarkable.com',   // UNVERIFIED — override per profile
  connectUrl: 'https://my.remarkable.com/device/remarkable/connect',  // VERIFIED by user — pairing code page
};

function tokenBase(p) {
  if (p.serverType !== 'official') return (p.serverUrl || '').replace(/\/$/, '');
  return (p.authUrl || OFFICIAL_CLOUD.tokenUrl).replace(/\/$/, '');
}

function storageBase(p) {
  if (p.serverType !== 'official') return (p.serverUrl || '').replace(/\/$/, '');
  return (p.storageUrl || OFFICIAL_CLOUD.storageUrl).replace(/\/$/, '');
}

function connectPageUrl(p) {
  if (p.serverType !== 'official') return (p.serverUrl || '').replace(/\/$/, '') + '/connect';
  return (p.connectUrl || OFFICIAL_CLOUD.connectUrl).replace(/\/$/, '');
}

// ── API CLIENT ────────────────────────────────────────────────────────────────
async function apiRequest(profile, path, options = {}) {
  const url = tokenBase(profile) + path;
  const res = await fetch(url, {
    ...options,
    headers: {
      ...(options.headers || {}),
      'Authorization': `Bearer ${profile.userToken}`,
    },
  });
  return res;
}

async function refreshUserToken(profile) {
  const url = profile.serverUrl.replace(/\/$/, '') + '/token/json/2/user/new';
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${profile.deviceToken}` },
  });
  if (!res.ok) throw new Error('Token refresh failed — reconnect in Settings.');
  const token = await res.text();
  await updateProfile(profile.id, { userToken: token.trim() });
  return token.trim();
}

async function uploadFile(profile, blob, filename) {
  // btoa with Unicode-safe encoding
  const meta = btoa(unescape(encodeURIComponent(JSON.stringify({ file_name: filename }))));

  const attempt = (userToken) => {
    if (profile.serverType === 'official') {
      // Official cloud: PUT to document storage with a fresh document ID.
      const docId = crypto.randomUUID();
      const ext = (filename.split('.').pop() || '').toLowerCase();
      return fetch(`${storageBase(profile)}/storage/document/v2/files/${docId}?ext=${ext}&withSync=true`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${userToken}`,
          'rM-Source':     'RoR-Web',
          'rM-Meta':       meta,
          'Content-Type':  blob.type,
        },
        body: blob,
      });
    }
    // rmfakecloud: POST to the single host.
    return apiRequest(profile, '/doc/v2/files', {
      method: 'POST',
      headers: {
        'rM-Source': 'RoR-Browser',
        'rM-Meta':   meta,
        'Content-Type': blob.type,
      },
      body: blob,
    });
  };

  let res = await attempt(profile.userToken);

  if (res.status === 401) {
    const newToken = await refreshUserToken(profile);
    res = await attempt(newToken);
  }

  if (!res.ok) throw new Error(`Upload failed: ${res.status} ${res.statusText}`);
}

// ── IN-FLIGHT GUARD ───────────────────────────────────────────────────────────
const inFlight = new Map();

// ── SEND PAGE ─────────────────────────────────────────────────────────────────
async function sendPage(tabId, postStatus) {
  if (inFlight.get(tabId)) return;
  inFlight.set(tabId, true);

  try {
    const profile = await getActiveProfile();
    if (!profile) throw new Error('No active profile — add one in Settings.');
    if (!profile.deviceToken || !profile.userToken) throw new Error('Not connected — reconnect in Settings.');

    const prefs = await getPrefs();
    const tab = await chrome.tabs.get(tabId);

    if (!tab) throw new Error('No active tab found.');
    if (tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) {
      throw new Error("Can't send internal Chrome pages.");
    }

    if (prefs.defaultBehaviour === 'pdf') {
      await chrome.scripting.executeScript({ target: { tabId }, func: () => window.print() });
      postStatus({ stage: 'success' });
      return;
    }

    postStatus({ stage: 'extracting' });

    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['libs/Readability.js'],
    });

    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: (opts) => {
        if (window.__rmSenderLoaded) return window.__rmSenderResult;
        window.__rmSenderLoaded = true;

        const doc = document.cloneNode(true);
        const reader = new Readability(doc);
        const article = reader.parse();
        if (!article) return { error: 'Could not extract article from this page.' };

        const parser = new DOMParser();
        const parsed = parser.parseFromString(
          `<!DOCTYPE html><html><body>${article.content}</body></html>`,
          'text/html'
        );

        const images = [];
        if (opts.includeImages) {
          parsed.querySelectorAll('img').forEach((img, i) => {
            try {
              const canvas = document.createElement('canvas');
              canvas.width  = img.naturalWidth  || img.width  || 100;
              canvas.height = img.naturalHeight || img.height || 100;
              const ctx = canvas.getContext('2d');
              ctx.drawImage(img, 0, 0);
              const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
              const base64  = dataUrl.split(',')[1];
              const ext = 'jpg';
              const mime = 'image/jpeg';
              img.src = `images/img${i}.${ext}`;
              img.setAttribute('src', `images/img${i}.${ext}`);
              images.push({ base64, ext, mime });
            } catch (_) {
              img.remove();
            }
          });
        } else {
          parsed.querySelectorAll('img').forEach(img => img.remove());
        }

        // Serialise to XHTML
        const serializer = new XMLSerializer();
        let bodyContent = '';
        parsed.body.childNodes.forEach(node => {
          bodyContent += serializer.serializeToString(node);
        });

        const pageUrl = opts.includePageUrl
          ? `<p class="rm-source"><a href="${location.href}">${location.href}</a></p>`
          : '';

        const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8"/>
  <title>${article.title.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</title>
  <style>
    body { font-family: Georgia, serif; font-size: 1em; line-height: 1.6; margin: 1em; }
    img  { max-width: 100%; height: auto; }
    .rm-source { font-size: 0.75em; color: #666; }
  </style>
</head>
<body>
  <h1>${article.title.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</h1>
  ${pageUrl}
  ${bodyContent}
</body>
</html>`;

        window.__rmSenderResult = { title: article.title, xhtml, images };
        return window.__rmSenderResult;
      },
      args: [{ includeImages: prefs.includeImages, includePageUrl: prefs.includePageUrl }],
    });

    if (result.result?.error) throw new Error(result.result.error);

    const { title, xhtml, images: rawImages } = result.result;

    // Convert base64 image strings back to Uint8Array
    const images = (rawImages || []).map(img => {
      const binary = atob(img.base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return { data: bytes, ext: img.ext, mime: img.mime };
    });

    postStatus({ stage: 'building' });
    const epub = buildEpub(title, xhtml, images);
    const filename = title.replace(/[<>:"/\\|?*]+/g, '_').slice(0, 100) + '.epub';

    postStatus({ stage: 'uploading' });
    await uploadFile(profile, epub, filename);

    postStatus({ stage: 'success' });

  } catch (err) {
    postStatus({ stage: 'error', message: err.message });
  } finally {
    inFlight.delete(tabId);
    // Clean up injected guard
    chrome.scripting.executeScript({
      target: { tabId },
      func: () => { delete window.__rmSenderLoaded; delete window.__rmSenderResult; },
    }).catch(() => {});
  }
}

// ── VIRTUAL PRINTER (rmCloudPrint) ────────────────────────────────────────────
if (chrome.printerProvider) {
  chrome.printerProvider.onGetPrintersRequested.addListener(cb => {
    cb([{
      id:          'com.epaper.cloudprint',
      name:        'rmCloudPrint',
      description: 'Upload to e-paper tablet via cloud',
    }]);
  });

  chrome.printerProvider.onGetCapabilityRequested.addListener((_printerId, cb) => {
    cb({
      version: '1.0',
      printer: {
        supported_content_type: [{ content_type: 'application/pdf' }],
        copies:     { default: 1, max: 1 },
        color:      { option: [{ type: 'STANDARD_COLOR', is_default: true }] },
        media_size: {
          option: [{
            name:               'CUSTOM',
            custom_display_name: 'E-Paper Device',
            width_microns:       210000,
            height_microns:      297000,
            is_default:          true,
            vendor_id:           'com.epaper',
          }],
        },
        page_orientation: {
          option: [
            { type: 'PORTRAIT', is_default: true },
            { type: 'LANDSCAPE' },
          ],
        },
        margins: {
          option: [{ type: 'STANDARD', is_default: true }],
        },
      },
    });
  });

  chrome.printerProvider.onPrintRequested.addListener(async (job, cb) => {
    try {
      const profile = await getActiveProfile();
      if (!profile || !profile.userToken) { cb('FAILED'); return; }

      // job.document is the raw PDF data (ArrayBuffer)
      const blob = new Blob([job.document], { type: 'application/pdf' });
      const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const title = activeTab?.title || job.title || 'document';
      const filename = title.replace(/[<>:"/\\|?*]+/g, '_').slice(0, 100) + '.pdf';

      await uploadFile(profile, blob, filename);
      cb('OK');
    } catch (_) {
      cb('FAILED');
    }
  });
}

// ── MESSAGE HANDLER ───────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const handle = async () => {
    switch (msg.type) {

      case 'GET_STATE': {
        const [profiles, activeProfileId, prefs] = await Promise.all([
          getProfiles(), getActiveProfileId(), getPrefs(),
        ]);
        const safeProfiles = profiles.map(p => ({
          id:         p.id,
          name:       p.name,
          serverUrl:  p.serverUrl,
          serverType: p.serverType || 'rmfakecloud',
          connected:  !!(p.deviceToken && p.userToken),
        }));
        return { ok: true, profiles: safeProfiles, activeProfileId, prefs };
      }

      case 'SEND_PAGE': {
        const { tabId } = msg;
        sendPage(tabId, status => {
          chrome.runtime.sendMessage({ type: 'SEND_STATUS', tabId, ...status }).catch(() => {});
        });
        return { ok: true };
      }

      case 'SET_ACTIVE_PROFILE': {
        await chrome.storage.local.set({ activeProfileId: msg.profileId });
        return { ok: true };
      }

      case 'ADD_PROFILE': {
        const profiles = await getProfiles();
        const serverType = msg.serverType === 'official' ? 'official' : 'rmfakecloud';
        const newProfile = {
          id:          crypto.randomUUID(),
          name:        msg.name,
          serverType,
          serverUrl:   serverType === 'official' && !msg.serverUrl ? OFFICIAL_CLOUD.tokenUrl : msg.serverUrl,
          authUrl:     msg.authUrl    || null,   // official only
          storageUrl:  msg.storageUrl || null,   // official only
          connectUrl:  msg.connectUrl || null,   // official only
          deviceToken: null,
          userToken:   null,
        };
        profiles.push(newProfile);
        await saveProfiles(profiles);
        await chrome.storage.local.set({ activeProfileId: newProfile.id });
        return { ok: true, profileId: newProfile.id };
      }

      case 'CONNECT_PROFILE': {
        // Open server connect page for pairing
        const profiles = await getProfiles();
        const p = profiles.find(x => x.id === msg.profileId);
        if (!p) return { ok: false, error: 'Profile not found.' };
        await chrome.tabs.create({ url: connectPageUrl(p) });
        return { ok: true };
      }

      case 'REGISTER_DEVICE': {
        // Exchange one-time code for device token, then user token
        const profiles = await getProfiles();
        const p = profiles.find(x => x.id === msg.profileId);
        if (!p) return { ok: false, error: 'Profile not found.' };

        const deviceId = crypto.randomUUID();
        const deviceRes = await fetch(tokenBase(p) + '/token/json/2/device/new', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code:       msg.code.trim(),
            deviceDesc: 'browser-chrome',
            deviceID:   deviceId,
          }),
        });
        if (!deviceRes.ok) return { ok: false, error: 'Invalid code — try generating a new one.' };
        const deviceToken = (await deviceRes.text()).trim();

        const userRes = await fetch(tokenBase(p) + '/token/json/2/user/new', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${deviceToken}` },
        });
        if (!userRes.ok) return { ok: false, error: 'Could not get user token.' };
        const userToken = (await userRes.text()).trim();

        await updateProfile(p.id, { deviceToken, userToken });
        return { ok: true };
      }

      case 'DISCONNECT_PROFILE': {
        const profiles = await getProfiles();
        const p = profiles.find(x => x.id === msg.profileId);
        if (p?.deviceToken) {
          // Best-effort deregister
          fetch(tokenBase(p) + '/token/json/2/device/delete', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${p.deviceToken}` },
          }).catch(() => {});
        }
        await updateProfile(msg.profileId, { deviceToken: null, userToken: null });
        return { ok: true };
      }

      case 'DELETE_PROFILE': {
        let profiles = await getProfiles();
        profiles = profiles.filter(p => p.id !== msg.profileId);
        await saveProfiles(profiles);
        const activeId = await getActiveProfileId();
        if (activeId === msg.profileId) {
          await chrome.storage.local.set({ activeProfileId: profiles[0]?.id || null });
        }
        return { ok: true };
      }

      case 'TEST_SERVER': {
        try {
          const url = tokenBase({ serverType: msg.serverType, serverUrl: msg.serverUrl, authUrl: msg.authUrl }) + '/token/json/2/user/new';
          const res = await fetch(url, { method: 'POST', headers: { 'Authorization': 'Bearer test' } });
          // 401 = server is alive and speaking the right protocol
          return { ok: res.status === 401, status: res.status };
        } catch (e) {
          return { ok: false, error: e.message };
        }
      }

      case 'PING_SERVER': {
        const p = (await chrome.storage.local.get('profiles')).profiles?.find(x => x.id === msg.profileId);
        if (!p) return { ok: false, error: 'No profile' };
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 5000);
        const t0 = Date.now();
        try {
          const res = await fetch(tokenBase(p) + '/token/json/2/user/new',
            { method: 'POST', headers: { 'Authorization': 'Bearer test' }, signal: ctl.signal, cache: 'no-store' });
          // 401 = server alive and speaking the protocol
          return res.status === 401
            ? { ok: true, ms: Date.now() - t0 }
            : { ok: false, error: `unexpected reply ${res.status}` };
        } catch (e) {
          return { ok: false, error: e.name === 'AbortError' ? 'no answer in 5 s' : 'cannot reach server' };
        } finally {
          clearTimeout(timer);
        }
      }

      case 'SAVE_PREFS': {
        await chrome.storage.sync.set(msg.prefs);
        return { ok: true };
      }

      default:
        return { ok: false, error: `Unknown message type: ${msg.type}` };
    }
  };

  handle().then(sendResponse);
  return true; // keep channel open for async response
});
