const $ = id => document.getElementById(id);
const status = $('status');
const prompt = $('prompt');
const provider = $('provider');
const messages = $('messages');
const frame = $('frame');
const feedback = $('feedback');
const feedStatus = $('feed-status');

let runtime = null;
let pending = false;
let imageUrl;
let displayed;
let generation = 0;
let chosenProvider;
let autoStartAttempted = false;
let starting = false;

function canSend() {
  return Boolean(runtime?.providers ? runtime.providers[provider.value] : runtime?.model);
}

async function request(path, data) {
  const options = { cache: 'no-store', signal: AbortSignal.timeout(24000) };
  if (data) Object.assign(options, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const response = await fetch('/_agent/' + path, options);
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw Error(result.error || 'Desktop runtime is unavailable.');
  }
  return response;
}

function describeFeed(text) {
  if (feedStatus.textContent !== text) feedStatus.textContent = text;
}

function render() {
  const desktop = Boolean(runtime?.desktop);
  const running = Boolean(runtime?.running);
  const stopping = Boolean(runtime?.stopping);
  status.textContent = runtime ? stopping ? 'Stopping task' : running ? 'Working' : starting ? 'Starting desktop' : desktop ? 'Desktop running' : 'Runtime ready' : 'Runtime offline';
  status.dataset.online = String(Boolean(runtime));
  $('start').disabled = !runtime || pending;
  $('start').hidden = desktop;
  $('stop').disabled = !running || stopping || pending;
  $('reset').disabled = !desktop || running || pending;
  const openai = provider.options[1];
  openai.textContent = runtime?.providers?.openai === false
    ? 'Cloud · OpenAI API (key required)' : 'Cloud · OpenAI API (billed)';
  const connected = Boolean(runtime?.providers?.openai);
  $('api-state').textContent = !runtime ? 'Runtime offline' : connected ? 'Connected for this runtime session' : 'Not connected';
  $('api-state').dataset.online = String(connected);
  $('api-key').disabled = !runtime || pending;
  $('api-submit').disabled = !runtime || pending;
  $('api-disconnect').hidden = !connected;
  $('api-disconnect').disabled = pending;
  const defaultProvider = runtime?.defaultProvider;
  provider.value = chosenProvider ?? (runtime?.providers?.[defaultProvider] ? defaultProvider : 'ollama');
  $('send').disabled = running || pending || !prompt.value.trim();
  $('runtime-setup').hidden = Boolean(runtime);
  if (!desktop) {
    frame.hidden = true;
    describeFeed('Linux · 1024 × 640');
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = undefined;
  }
  $('placeholder').hidden = !frame.hidden;
  $('screen-title').textContent = !runtime ? 'Runtime offline' : (desktop || starting) ? 'Starting Linux…' : 'Start your desktop';
  $('screen-copy').textContent = !runtime ? 'Connect the desktop runtime to use this workspace.' :
    (desktop || starting) ? 'Waiting for the first frame.' : 'Watch the agent use its browser and terminal in real time.';

  const entries = runtime?.messages || [];
  const snapshot = JSON.stringify(entries);
  if (displayed === snapshot) return;
  displayed = snapshot;
  messages.querySelectorAll('[data-entry]').forEach(node => node.remove());
  $('example').hidden = entries.length > 0;
  messages.firstElementChild.hidden = entries.length > 0;
  for (const entry of entries) {
    const article = document.createElement('article');
    article.dataset.entry = '';
    article.classList.add('message', entry.role);
    const author = document.createElement('strong');
    author.textContent = { user: 'You', assistant: 'Agent', activity: 'Desktop activity' }[entry.role];
    const copy = document.createElement('p');
    copy.textContent = entry.text;
    article.append(author, copy);
    messages.append(article);
  }
  messages.scrollTop = messages.scrollHeight;
}

async function update(path, data = {}) {
  if (pending) return;
  pending = true;
  generation++;
  render();
  try {
    runtime = await (await request(path, data)).json();
    feedback.textContent = runtime.model ? '' : 'Configure a model on the runtime to chat.';
    return true;
  } catch (error) {
    feedback.textContent = error.message;
    return false;
  } finally {
    pending = false;
    render();
  }
}

async function poll() {
  const version = generation;
  try {
    if (!pending) {
      const next = await (await request('status')).json();
      if (version !== generation) return;
      if (!runtime) feedback.textContent = next.model ? '' : 'Configure a model on the runtime to chat.';
      runtime = next;
      render();
      if (!autoStartAttempted) {
        autoStartAttempted = true;
        if (!next.desktop && !next.running) await startDesktop();
      }
    }
  } catch (error) {
    if (!pending && version === generation) {
      runtime = null;
      feedback.textContent = error.message;
      render();
    }
  } finally {
    setTimeout(poll, 1200);
  }
}

async function stream() {
  const version = generation;
  try {
    if (runtime?.desktop && !document.hidden) {
      const blob = await (await request('frame')).blob();
      if (version !== generation || !runtime?.desktop) return;
      const previous = imageUrl;
      imageUrl = URL.createObjectURL(blob);
      frame.src = imageUrl;
      frame.hidden = false;
      $('placeholder').hidden = true;
      describeFeed('Live · Linux · 1024 × 640');
      if (previous) URL.revokeObjectURL(previous);
    }
  } catch {
    if (version === generation && runtime?.desktop && imageUrl) {
      describeFeed('Reconnecting · Showing last frame');
    }
  } finally {
    setTimeout(stream, 750);
  }
}

async function startDesktop() {
  starting = true;
  try {
    await update('start');
  } finally {
    starting = false;
    render();
  }
}

$('start').onclick = startDesktop;
$('stop').onclick = () => update('stop');
$('reset').onclick = () => {
  if (confirm('Reset the desktop and clear this session’s chat and files?')) update('reset');
};
$('example').onclick = () => {
  prompt.value = 'Open https://example.com in the browser, then use the terminal to create a file named hello.txt containing the page title.';
  prompt.focus();
  render();
};
prompt.addEventListener('input', render);
provider.addEventListener('change', () => {
  chosenProvider = provider.value;
  render();
});
$('api-submit').addEventListener('click', async () => {
  const key = $('api-key');
  if (!key.value.trim() || pending) return;
  if (await update('connect', { apiKey: key.value.trim() })) {
    key.value = '';
    chosenProvider = 'openai';
    feedback.textContent = 'OpenAI connected. Send a task to verify the key and model access.';
    render();
  }
});
$('api-key').addEventListener('keydown', event => {
  if (event.key === 'Enter') { event.preventDefault(); $('api-submit').click(); }
});
$('api-disconnect').addEventListener('click', async () => {
  if (pending || !confirm('Disconnect the API key from this runtime session?')) return;
  if (await update('disconnect')) {
    chosenProvider = runtime?.providers?.ollama ? 'ollama' : undefined;
    feedback.textContent = 'OpenAI disconnected.';
    render();
  }
});
$('composer').addEventListener('submit', async event => {
  event.preventDefault();
  const value = prompt.value;
  if (runtime?.running || pending || !value.trim()) return;
  if (!runtime) {
    feedback.textContent = 'Desktop runtime is offline. Connect it to send this task.';
    return;
  }
  if (!canSend()) {
    feedback.textContent = provider.value === 'openai'
      ? 'Set OPENAI_API_KEY on the runtime host, or choose Local · Ollama.'
      : 'This runtime has no model configured. Check the runtime setup.';
    return;
  }
  const data = { prompt: value };
  if (runtime.providers) data.provider = provider.value;
  if (await update('prompt', data) && prompt.value === value) {
    prompt.value = '';
    render();
  }
});
render();
poll();
stream();
