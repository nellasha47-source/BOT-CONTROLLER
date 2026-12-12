
const $ = id => document.getElementById(id);

let sid = '';
let offset = 0;
let timer = null;
let file = null;

let healthBusy = false;
let healthRetryTimer = null;
let pollBusy = false;
let pollTimer = null;
let pollDelay = 4000;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function api(path, options = {}) {
  const response = await fetch('/api' + path, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(options.headers || {})
    }
  });

  let data = {};
  try {
    data = await response.json();
  } catch (_) {}

  if (response.status === 401) {
    loginView();
    throw new Error(data.error || 'Sign in required');
  }

  if (!response.ok || data.ok === false) {
    throw new Error(data.error || data.message || `HTTP ${response.status}`);
  }

  return data;
}

function loginView() {
  $('app').classList.add('hidden');
  $('login').classList.remove('hidden');

  if (timer) clearInterval(timer);
  if (pollTimer) clearTimeout(pollTimer);
  if (healthRetryTimer) clearTimeout(healthRetryTimer);

  timer = null;
  pollTimer = null;
  healthRetryTimer = null;
}

function showHealth(data) {
  $('conn').textContent = '● Runner connected';
  $('runnerStatus').textContent = data.ready ? 'Ready' : 'Online';
  $('runnerMeta').textContent = data.distro || 'Render Linux';
  $('pythonVersion').textContent = data.python || 'Available';
}

function appView(healthData = null) {
  $('login').classList.add('hidden');
  $('app').classList.remove('hidden');

  if (healthData) {
    showHealth(healthData);
  } else {
    health();
  }
}

async function health() {
  if (healthBusy) return;

  healthBusy = true;

  if (healthRetryTimer) {
    clearTimeout(healthRetryTimer);
    healthRetryTimer = null;
  }

  try {
    const data = await api('/health');
    showHealth(data);
  } catch (error) {
    $('conn').textContent = '● Runner unavailable';

    if (error.message.includes('429')) {
      $('runnerStatus').textContent = 'Rate Limited';
      $('runnerMeta').textContent = 'Retrying in 30 seconds...';

      healthRetryTimer = setTimeout(() => {
        healthRetryTimer = null;
        health();
      }, 30000);
    } else {
      $('runnerStatus').textContent = 'Offline';
      $('runnerMeta').textContent = error.message;
    }
  } finally {
    healthBusy = false;
  }
}

$('loginForm').onsubmit = async event => {
  event.preventDefault();
  $('loginError').textContent = '';

  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        password: $('password').value
      })
    });

    let data = {};
    try {
      data = await response.json();
    } catch (_) {}

    if (!response.ok) {
      throw new Error(data.error || `HTTP ${response.status}`);
    }

    $('password').value = '';
    appView();
  } catch (error) {
    $('loginError').textContent = error.message;
  }
};

$('logout').onclick = async () => {
  try {
    await fetch('/api/logout', { method: 'POST' });
  } finally {
    loginView();
  }
};

function go(page) {
  document.querySelectorAll('.page').forEach(element => {
    element.classList.add('hidden');
  });

  $(page).classList.remove('hidden');

  document.querySelectorAll('nav button').forEach(element => {
    element.classList.toggle(
      'active',
      element.dataset.page === page
    );
  });

  $('heading').textContent = ({
    dashboard: 'Dashboard',
    run: 'Run Bot',
    console: 'Console',
    network: 'Network Route'
  })[page] || 'Dashboard';
}

document.querySelectorAll('[data-page]').forEach(element => {
  element.onclick = () => go(element.dataset.page);
});

document.querySelectorAll('[data-goto]').forEach(element => {
  element.onclick = () => go(element.dataset.goto);
});

$('refresh').onclick = health;

$('file').onchange = () => {
  file = $('file').files[0] || null;

  if (file) {
    $('fileName').textContent = file.name;
    $('fileInfo').textContent =
      (file.size / 1024).toFixed(1) + ' KB';
  } else {
    $('fileName').textContent = 'No file selected';
    $('fileInfo').textContent = '';
  }
};

$('runRoute').onchange = () => {
  $('runProxyWrap').classList.toggle(
    'hidden',
    $('runRoute').value !== 'CUSTOM_PROXY'
  );
};

$('routeMode').onchange = () => {
  $('proxyWrap').classList.toggle(
    'hidden',
    $('routeMode').value !== 'CUSTOM_PROXY'
  );
};

function msg(id, text, className = '') {
  $(id).textContent = text;
  $(id).className = 'message ' + className;
}

async function setup() {
  msg('runMessage', 'Preparing Python runtime...');
  $('progress').classList.remove('hidden');

  try {
    await api('/setup', {
      method: 'POST',
      body: JSON.stringify({ packages: [] })
    });

    for (let attempt = 0; attempt < 60; attempt++) {
      const status = await api('/setup/status');

      $('progressBar').style.width =
        Math.round((status.progress || 0) * 100) + '%';

      msg(
        'runMessage',
        status.message || status.phase || 'Preparing...'
      );

      if (status.ready || status.phase === 'READY') {
        msg('runMessage', 'Python runtime ready.', 'ok');
        return true;
      }

      await sleep(2000);
    }

    throw new Error('Setup timed out');
  } catch (error) {
    msg('runMessage', error.message, 'bad');
    return false;
  }
}

$('setupBtn').onclick = setup;

function readFileAsBase64(selectedFile) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      resolve(String(reader.result).split(',')[1]);
    };

    reader.onerror = () => {
      reject(new Error('Could not read selected file.'));
    };

    reader.readAsDataURL(selectedFile);
  });
}

async function startBot() {
  if (!file) {
    msg('runMessage', 'Choose a .py or .zip file first.', 'bad');
    return;
  }

  if (file.size > 10 * 1024 * 1024) {
    msg('runMessage', 'File exceeds 10 MB.', 'bad');
    return;
  }

  $('startBtn').disabled = true;

  try {
    if (!await setup()) return;

    const base64 = await readFileAsBase64(file);

    sid = 'web_' + Date.now();
    offset = 0;
    pollDelay = 4000;

    $('terminal').textContent =
      'Starting ' + file.name + '...\n';

    const route = $('runRoute').value;

    const result = await api('/session/start', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: sid,
        payloadB64: base64,
        payloadFileName: file.name,
        appKeyB64: '',
        shieldKeyB64: '',
        secretKeyB64: '',
        nowEpochMs: Date.now(),
        args: $('args').value.trim().split(/\s+/).filter(Boolean),
        routeMode: route,
        proxyUrl: route === 'CUSTOM_PROXY'
          ? $('runProxy').value.trim()
          : ''
      })
    });

    if (
      !result.ok ||
      (result.status && result.status !== 'OK')
    ) {
      throw new Error(
        result.message || result.status || 'Session failed'
      );
    }

    msg(
      'runMessage',
      'Bot started. See Console for output.',
      'ok'
    );

    $('sessionStatus').textContent = 'Running';
    $('sessionMeta').textContent = file.name;
    $('stopBtn').disabled = false;
    $('stopConsole').disabled = false;

    go('console');
    pollStart();

  } catch (error) {
    msg('runMessage', error.message, 'bad');
    $('terminal').textContent +=
      '\n[ERROR] ' + error.message;

    sid = '';

  } finally {
    $('startBtn').disabled = false;
  }
}

$('startBtn').onclick = startBot;

function schedulePoll(delay) {
  if (pollTimer) clearTimeout(pollTimer);

  pollTimer = null;

  if (sid) {
    pollTimer = setTimeout(poll, delay);
  }
}

function pollStart() {
  if (pollTimer) clearTimeout(pollTimer);
  if (timer) clearInterval(timer);

  pollDelay = 4000;
  poll();
}

async function poll() {
  if (!sid || pollBusy) return;

  pollBusy = true;
  let nextDelay = pollDelay;

  try {
    const data = await api(
      '/session/logs?sessionId=' +
      encodeURIComponent(sid) +
      '&after=' + offset +
      '&waitMs=500'
    );

    if (data.lines && data.lines.length) {
      $('terminal').textContent += data.lines.join('');
      $('terminal').scrollTop =
        $('terminal').scrollHeight;
    }

    offset = data.nextOffset ?? offset;

    pollDelay = 4000;
    nextDelay = pollDelay;

    if (
      !data.running &&
      data.exitCode !== null &&
      data.exitCode !== undefined
    ) {
      $('consoleBadge').textContent =
        'EXIT ' + data.exitCode;

      $('sessionStatus').textContent = 'Stopped';
      $('sessionMeta').textContent = 'Process ended';

      $('stopBtn').disabled = true;
      $('stopConsole').disabled = true;

      sid = '';
      return;
    }

  } catch (error) {
    if (error.message.includes('429')) {
      nextDelay = Math.min(
        Math.max(pollDelay * 2, 10000),
        60000
      );

      pollDelay = nextDelay;
      $('consoleBadge').textContent = 'RATE LIMITED';

    } else {
      nextDelay = 10000;
      $('consoleBadge').textContent = 'RECONNECTING';

      $('terminal').textContent +=
        '\n[Connection] ' + error.message;
    }

  } finally {
    pollBusy = false;
  }

  schedulePoll(nextDelay);
}

async function stop() {
  if (!sid) return;

  const stoppingSession = sid;
  sid = '';

  if (pollTimer) clearTimeout(pollTimer);
  if (timer) clearInterval(timer);

  pollTimer = null;
  timer = null;

  try {
    await api('/session/stop', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: stoppingSession
      })
    });

    $('terminal').textContent +=
      '\n[System] Session stopped.\n';

    $('sessionStatus').textContent = 'Stopped';
    $('consoleBadge').textContent = 'STOPPED';

    $('stopBtn').disabled = true;
    $('stopConsole').disabled = true;

  } catch (error) {
    msg('runMessage', error.message, 'bad');

    $('terminal').textContent +=
      '\n[Stop error] ' + error.message;
  }
}

$('stopBtn').onclick = stop;
$('stopConsole').onclick = stop;

$('stdinForm').onsubmit = async event => {
  event.preventDefault();

  const input = $('stdin').value;

  if (!sid || !input.trim()) return;

  try {
    await api('/session/stdin', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: sid,
        input
      })
    });

    $('stdin').value = '';

  } catch (error) {
    $('terminal').textContent +=
      '\n[Input error] ' + error.message;
  }
};

$('clearLogs').onclick = () => {
  $('terminal').textContent = '';
};

$('applyRoute').onclick = async () => {
  if (!sid) {
    msg(
      'routeMessage',
      'Start a bot session first.',
      'bad'
    );
    return;
  }

  const mode = $('routeMode').value;

  try {
    await api('/session/route', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: sid,
        routeMode: mode,
        proxyUrl: mode === 'CUSTOM_PROXY'
          ? $('proxyUrl').value.trim()
          : ''
      })
    });

    msg('routeMessage', 'Route updated.', 'ok');

  } catch (error) {
    msg('routeMessage', error.message, 'bad');
  }
};

// Initial startup: only one health request.
(async function initializeApp() {
  try {
    const data = await api('/health');
    appView(data);

  } catch (error) {
    if (
      error.message.includes('401') ||
      error.message.includes('Sign in')
    ) {
      loginView();
      return;
    }

    $('login').classList.add('hidden');
    $('app').classList.remove('hidden');

    $('conn').textContent = '● Runner unavailable';

    $('runnerStatus').textContent =
      error.message.includes('429')
        ? 'Rate Limited'
        : 'Offline';

    $('runnerMeta').textContent = error.message;

    if (error.message.includes('429')) {
      healthRetryTimer = setTimeout(() => {
        healthRetryTimer = null;
        health();
      }, 30000);
    }
  }
})();
