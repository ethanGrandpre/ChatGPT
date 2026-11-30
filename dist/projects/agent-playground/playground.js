const $ = id => document.getElementById(id);
const status = $('status');
const prompt = $('prompt');
const messages = $('messages');
const frame = $('frame');
const feedback = $('feedback');

let runtime = null;
let pending = false;
let imageUrl;
let displayed;
let generation = 0;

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

function render() {
  const desktop = Boolean(runtime?.desktop);
  const running = Boolean(runtime?.running);
  status.textContent = runtime ? running ? 'Working' : desktop ? 'Desktop running' : 'Runtime ready' : 'Runtime offline';
  status.dataset.online = String(Boolean(runtime));
  $('start').disabled = !runtime || pending;
  $('start').hidden = desktop;
  $('stop').disabled = !running || pending;
  $('reset').disabled = !desktop || running || pending;
  $('send').disabled = !runtime?.model || running || pending || !prompt.value.trim();
  if (!desktop) {
    frame.hidden = true;
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = undefined;
  }
  $('placeholder').hidden = !frame.hidden;
  $('screen-title').textContent = !runtime ? 'Runtime offline' : desktop ? 'Starting Linux…' : 'Start your desktop';
  $('screen-copy').textContent = !runtime ? 'Connect the desktop runtime to use this workspace.' :
    desktop ? 'Waiting for the first frame.' : 'Watch the agent use its browser and terminal in real time.';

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
  try {
    if (!pending) {
      const version = generation;
      const next = await (await request('status')).json();
      if (version !== generation) return;
      if (!runtime) feedback.textContent = next.model ? '' : 'Configure a model on the runtime to chat.';
      runtime = next;
      render();
    }
  } catch (error) {
    if (!pending) {
      runtime = null;
      feedback.textContent = error.message;
      render();
    }
  } finally {
    setTimeout(poll, 1200);
  }
}

async function stream() {
  try {
    if (runtime?.desktop && !document.hidden) {
      const version = generation;
      const blob = await (await request('frame')).blob();
      if (version !== generation || !runtime?.desktop) return;
      const previous = imageUrl;
      imageUrl = URL.createObjectURL(blob);
      frame.src = imageUrl;
      frame.hidden = false;
      $('placeholder').hidden = true;
      if (previous) URL.revokeObjectURL(previous);
    }
  } catch {
    // X11 may be starting or the runtime may be reconnecting.
  } finally {
    setTimeout(stream, 750);
  }
}

$('start').onclick = () => update('start');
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
$('composer').addEventListener('submit', async event => {
  event.preventDefault();
  const value = prompt.value;
  if (value.trim() && await update('prompt', { prompt: value }) && prompt.value === value) {
    prompt.value = '';
    render();
  }
});
render();
poll();
stream();
