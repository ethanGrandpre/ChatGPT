const element = id => document.getElementById(id);
const app = element('chat-app');
const toolsButton = element('chat-tools');
const actions = element('conversation-actions');
const status = document.querySelector('.conversation-status');
const connectionDetails = status.querySelector('.connection-info');
const liveStatus = element('live-status');
const account = element('account');
const tabs = document.querySelector('.conversation-tabs');
const inbox = document.querySelector('.inbox-list');
const phone = window.matchMedia('(max-width:650px)');

function closeTools() {
  if (app.dataset.tools === 'open') toolsButton.click();
}

function arrangeControls() {
  closeTools();
  if (phone.matches) {
    actions.append(liveStatus, connectionDetails);
    inbox.after(tabs);
  } else {
    element('setup').before(liveStatus, connectionDetails);
    account.before(tabs);
  }
}

phone.addEventListener('change', arrangeControls);
arrangeControls();

document.addEventListener('pointerdown', event => {
  if (phone.matches && !event.target.closest('#conversation-actions,#chat-tools,dialog[open]')) {
    closeTools();
  }
});
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.key !== 'Escape' || !phone.matches ||
      app.dataset.tools !== 'open' || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  closeTools();
  toolsButton.focus({preventScroll: true});
});

element('find-messages').addEventListener('click', () => {
  if (phone.matches) closeTools();
});
element('close-message-search').addEventListener('click', () => {
  if (phone.matches) toolsButton.focus({preventScroll: true});
});
