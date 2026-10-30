'use strict';

let appState = null;
let connectingProfileId = null;

async function loadState() {
  const res = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
  appState = res;
  return res;
}

function renderProfiles() {
  const { profiles, activeProfileId } = appState;
  const list = document.getElementById('profile-list');
  list.innerHTML = '';

  if (!profiles.length) {
    list.innerHTML = '<div style="font-size:12px;color:var(--ink3);margin-bottom:8px">No profiles yet.</div>';
    return;
  }

  profiles.forEach(p => {
    const card = document.createElement('div');
    card.className = 'profile-card' + (p.id === activeProfileId ? ' is-active' : '');

    const avatar = document.createElement('div');
    avatar.className = 'profile-avatar';
    avatar.textContent = (p.name || '?').charAt(0).toUpperCase();

    const info = document.createElement('div');
    info.className = 'profile-info';
    info.innerHTML = `
      <div class="profile-name">${escHtml(p.name)}</div>
      <div class="profile-url">${p.serverType === 'official' ? 'Official reMarkable cloud' : escHtml(p.serverUrl)}</div>
      <div class="profile-status ${p.connected ? 'connected' : 'disconnected'}">
        ${p.connected ? '● Connected' : '○ Not connected'}
      </div>`;

    const actions = document.createElement('div');
    actions.className = 'profile-actions';

    if (!p.connected) {
      const btnConnect = document.createElement('button');
      btnConnect.className = 'btn-sm';
      btnConnect.textContent = 'Connect';
      btnConnect.addEventListener('click', () => startConnect(p.id, p.serverUrl));
      actions.appendChild(btnConnect);
    } else {
      const btnDisconnect = document.createElement('button');
      btnDisconnect.className = 'btn-sm';
      btnDisconnect.textContent = 'Disconnect';
      btnDisconnect.addEventListener('click', async () => {
        await chrome.runtime.sendMessage({ type: 'DISCONNECT_PROFILE', profileId: p.id });
        await loadState();
        renderProfiles();
      });
      actions.appendChild(btnDisconnect);
    }

    if (p.id !== activeProfileId) {
      const btnSwitch = document.createElement('button');
      btnSwitch.className = 'btn-sm';
      btnSwitch.textContent = 'Use';
      btnSwitch.addEventListener('click', async () => {
        await chrome.runtime.sendMessage({ type: 'SET_ACTIVE_PROFILE', profileId: p.id });
        await loadState();
        renderProfiles();
      });
      actions.appendChild(btnSwitch);
    }

    const btnDelete = document.createElement('button');
    btnDelete.className = 'btn-sm danger';
    btnDelete.textContent = 'Delete';
    btnDelete.addEventListener('click', async () => {
      if (!confirm(`Delete profile "${p.name}"?`)) return;
      await chrome.runtime.sendMessage({ type: 'DELETE_PROFILE', profileId: p.id });
      await loadState();
      renderProfiles();
    });
    actions.appendChild(btnDelete);

    card.appendChild(avatar);
    card.appendChild(info);
    card.appendChild(actions);
    list.appendChild(card);
  });
}

function startConnect(profileId, serverUrl) {
  connectingProfileId = profileId;
  const steps = document.getElementById('connect-steps');
  steps.classList.add('open');
  document.getElementById('code-input').value = '';
  document.getElementById('pair-status').textContent = '';
  chrome.runtime.sendMessage({ type: 'CONNECT_PROFILE', profileId });
}

async function renderPrefs() {
  const { prefs } = appState;
  document.getElementById('pref-pdf').checked    = prefs.defaultBehaviour === 'pdf';
  document.getElementById('pref-url').checked    = prefs.includePageUrl !== false;
  document.getElementById('pref-images').checked = prefs.includeImages  === true;
}

function escHtml(str) {
  return (str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

async function init() {
  await loadState();
  renderProfiles();
  await renderPrefs();
}

// Add profile
document.getElementById('btn-show-add').addEventListener('click', () => {
  document.getElementById('add-form').classList.toggle('open');
});
document.getElementById('btn-add-cancel').addEventListener('click', () => {
  document.getElementById('add-form').classList.remove('open');
  document.getElementById('inp-name').value = '';
  document.getElementById('inp-url').value  = '';
  document.getElementById('inp-url').disabled = false;
  document.getElementById('inp-url').placeholder = 'https://rm.example.com';
  document.getElementById('inp-type').value = 'rmfakecloud';
  document.getElementById('server-test').textContent = '';
});

// Server type switch: official profiles use fixed endpoints, no URL needed
document.getElementById('inp-type').addEventListener('change', (e) => {
  const official = e.target.value === 'official';
  const urlInput = document.getElementById('inp-url');
  urlInput.disabled = official;
  urlInput.placeholder = official ? 'Official reMarkable cloud (fixed endpoints)' : 'https://rm.example.com';
  if (official) urlInput.value = '';
  document.getElementById('server-test').textContent = '';
});

// Server test on URL blur
document.getElementById('inp-url').addEventListener('blur', async () => {
  const url = document.getElementById('inp-url').value.trim();
  if (!url) return;
  const testEl = document.getElementById('server-test');
  testEl.textContent = 'Testing…';
  testEl.className = 'server-test';
  const res = await chrome.runtime.sendMessage({ type: 'TEST_SERVER', serverUrl: url, serverType: document.getElementById('inp-type').value });
  if (res.ok) {
    testEl.textContent = 'Server reachable ✓';
    testEl.className = 'server-test ok';
  } else {
    testEl.textContent = `Unreachable — ${res.error || 'check the URL'}`;
    testEl.className = 'server-test fail';
  }
});

document.getElementById('btn-add-save').addEventListener('click', async () => {
  const name = document.getElementById('inp-name').value.trim();
  const url  = document.getElementById('inp-url').value.trim();
  const serverType = document.getElementById('inp-type').value;
  if (!name) { alert('Name is required.'); return; }
  if (serverType !== 'official' && !url) { alert('Server URL is required.'); return; }
  await chrome.runtime.sendMessage({ type: 'ADD_PROFILE', name, serverUrl: url, serverType });
  document.getElementById('add-form').classList.remove('open');
  document.getElementById('inp-name').value = '';
  document.getElementById('inp-url').value  = '';
  document.getElementById('server-test').textContent = '';
  await loadState();
  renderProfiles();
});

// Pair button
document.getElementById('btn-pair').addEventListener('click', async () => {
  const code = document.getElementById('code-input').value.trim();
  if (!code) { document.getElementById('pair-status').textContent = 'Enter the code first.'; return; }

  document.getElementById('pair-status').textContent = 'Pairing…';
  const res = await chrome.runtime.sendMessage({
    type: 'REGISTER_DEVICE',
    profileId: connectingProfileId,
    code,
  });

  if (res.ok) {
    document.getElementById('pair-status').textContent = 'Connected ✓';
    document.getElementById('connect-steps').classList.remove('open');
    connectingProfileId = null;
    await loadState();
    renderProfiles();
  } else {
    document.getElementById('pair-status').textContent = res.error || 'Pairing failed.';
  }
});

// Prefs
document.getElementById('pref-pdf').addEventListener('change', async (e) => {
  await chrome.runtime.sendMessage({ type: 'SAVE_PREFS', prefs: { defaultBehaviour: e.target.checked ? 'pdf' : 'epub' } });
});
document.getElementById('pref-url').addEventListener('change', async (e) => {
  await chrome.runtime.sendMessage({ type: 'SAVE_PREFS', prefs: { includePageUrl: e.target.checked } });
});
document.getElementById('pref-images').addEventListener('change', async (e) => {
  await chrome.runtime.sendMessage({ type: 'SAVE_PREFS', prefs: { includeImages: e.target.checked } });
});

// Test print
document.getElementById('btn-test-print').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('test-print.html') });
});

init();
