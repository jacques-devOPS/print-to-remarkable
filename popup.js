'use strict';

let state = null;
let activeTabId = null;

const STAGE_LABELS = {
  extracting: 'Extracting article…',
  building:   'Building ePub…',
  uploading:  'Uploading…',
  success:    'Sent.',
};

function show(viewId) {
  document.querySelectorAll('.bd').forEach(el => el.classList.remove('active'));
  const el = document.getElementById(viewId);
  if (el) el.classList.add('active');
}

function openSettings() {
  chrome.runtime.openOptionsPage();
  window.close();
}

async function pingServer(profileId) {
  const ft = document.getElementById('ft-url');
  ft.textContent = 'Checking server…';
  const r = await chrome.runtime.sendMessage({ type: 'PING_SERVER', profileId });
  ft.innerHTML = '';
  const dot = document.createElement('span');
  dot.className = `dot ${r?.ok ? 'ok' : 'off'}`;
  ft.append(dot, r?.ok ? ` Server reachable · ${r.ms} ms` : ` Server unreachable · ${r?.error || 'unknown'}`);
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTabId = tab?.id;

  const res = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
  if (!res?.ok) { show('v-no-profiles'); return; }

  state = res;
  const { profiles, activeProfileId, prefs } = res;

  if (!profiles.length) { show('v-no-profiles'); return; }

  const active = profiles.find(p => p.id === activeProfileId) || profiles[0];

  // Header subtitle
  try {
    document.getElementById('hd-sub').textContent = new URL(active.serverUrl).hostname;
    pingServer(active.id);
  } catch (_) {}

  if (!active.connected) { show('v-disconnected'); return; }

  // Profile bar
  document.getElementById('pbar-name').textContent = active.name;
  document.getElementById('pbar-dot').className = `dot ${active.connected ? 'ok' : 'off'}`;

  const chevron = document.getElementById('pbar-chevron');
  if (profiles.length < 2) {
    chevron.style.display = 'none';
    document.getElementById('profile-bar').style.cursor = 'default';
  } else {
    buildDropdown(profiles, active, activeProfileId);
  }

  // Mode toggle
  const mode = prefs.defaultBehaviour || 'epub';
  document.getElementById('mode-epub').classList.toggle('active', mode === 'epub');
  document.getElementById('mode-pdf').classList.toggle('active', mode === 'pdf');

  // Page title
  document.getElementById('page-title').textContent = tab?.title || tab?.url || '—';

  show('v-ready');
}

function buildDropdown(profiles, active, activeProfileId) {
  const dd = document.getElementById('profile-dropdown');
  dd.innerHTML = '';
  profiles.forEach(p => {
    const item = document.createElement('div');
    item.className = 'dd-item' + (p.id === activeProfileId ? ' active' : '');
    const dot = document.createElement('span');
    dot.className = `dot ${p.connected ? 'ok' : 'off'}`;
    const label = document.createElement('span');
    label.textContent = p.name;
    item.appendChild(dot);
    item.appendChild(label);
    item.addEventListener('click', async (e) => {
      e.stopPropagation();
      await chrome.runtime.sendMessage({ type: 'SET_ACTIVE_PROFILE', profileId: p.id });
      dd.classList.remove('open');
      await init();
    });
    dd.appendChild(item);
  });
}

// Close dropdown on outside click
document.addEventListener('click', (e) => {
  const bar = document.getElementById('profile-bar');
  if (!bar?.contains(e.target)) {
    document.getElementById('profile-dropdown')?.classList.remove('open');
  }
});

// Mode buttons
document.getElementById('mode-epub').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'SAVE_PREFS', prefs: { defaultBehaviour: 'epub' } });
  document.getElementById('mode-epub').classList.add('active');
  document.getElementById('mode-pdf').classList.remove('active');
});
document.getElementById('mode-pdf').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'SAVE_PREFS', prefs: { defaultBehaviour: 'pdf' } });
  document.getElementById('mode-pdf').classList.add('active');
  document.getElementById('mode-epub').classList.remove('active');
});

// Profile bar toggle
document.getElementById('profile-bar').addEventListener('click', (e) => {
  const dd = document.getElementById('profile-dropdown');
  if (dd?.children.length > 0) dd.classList.toggle('open');
});

// Settings buttons
document.getElementById('btn-open-settings').addEventListener('click', openSettings);
document.getElementById('btn-settings').addEventListener('click', openSettings);
document.getElementById('btn-go-settings-np').addEventListener('click', openSettings);
document.getElementById('btn-go-settings-dc').addEventListener('click', openSettings);
document.getElementById('btn-err-settings').addEventListener('click', openSettings);

// Send
document.getElementById('btn-send').addEventListener('click', async () => {
  if (!activeTabId) return;
  show('v-sending');
  document.getElementById('send-stage-label').textContent = 'Preparing…';
  await chrome.runtime.sendMessage({ type: 'SEND_PAGE', tabId: activeTabId });
});

// Retry
document.getElementById('btn-retry').addEventListener('click', async () => {
  if (!activeTabId) return;
  show('v-sending');
  document.getElementById('send-stage-label').textContent = 'Preparing…';
  await chrome.runtime.sendMessage({ type: 'SEND_PAGE', tabId: activeTabId });
});

// Status messages from background
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type !== 'SEND_STATUS' || msg.tabId !== activeTabId) return;

  if (msg.stage === 'success') {
    show('v-success');
    setTimeout(() => window.close(), 1800);
    return;
  }
  if (msg.stage === 'error') {
    document.getElementById('err-msg').textContent = msg.message || 'Unknown error.';
    show('v-error');
    return;
  }
  const label = STAGE_LABELS[msg.stage] || 'Working…';
  document.getElementById('send-stage-label').textContent = label;
});

init();
