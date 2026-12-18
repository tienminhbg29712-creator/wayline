const browser = window.wayline;
const tabList = document.querySelector('#tabs');
const address = document.querySelector('#address');
const form = document.querySelector('#address-form');
const reload = document.querySelector('#reload');
const back = document.querySelector('#back');
const forward = document.querySelector('#forward');
const maximize = document.querySelector('#maximize');
const progress = document.querySelector('#progress');
const pageError = document.querySelector('#page-error');
const errorMessage = document.querySelector('#error-message');
const accountTrigger = document.querySelector('#account-trigger');
const tabElements = new Map();
let state;
let editing = false;
let suggestions = [],
  selectedRow = -1,
  dragging,
  barKey;
const $ = (id) => document.getElementById(id);
function setIcon(node, favicon) {
  if (node.dataset.src === (favicon || 'globe')) return;
  node.dataset.src = favicon || 'globe';
  if (!favicon?.startsWith('data:image/png')) return paintIcon(node, 'globe');
  const img = new Image();
  img.alt = '';
  img.src = favicon;
  node.replaceChildren(img);
}

function makeTab(id) {
  const item = document.createElement('div');
  item.className = 'tab';
  item.draggable = true;
  item.ondragstart = (e) => {
    dragging = id;
    e.dataTransfer.setData('text/plain', String(id));
  };
  item.ondragover = (e) => {
    if (dragging) {
      e.preventDefault();
      item.classList.add('drop');
    }
  };
  item.ondragleave = () => item.classList.remove('drop');
  item.ondragend = () => {
    dragging = null;
  };
  item.ondrop = (e) => {
    e.preventDefault();
    item.classList.remove('drop');
    if (dragging) browser.action('tab', { action: 'move', id: dragging, target: id });
  };
  item.oncontextmenu = (e) => {
    e.preventDefault();
    browser.action('context', { id, x: e.clientX, y: e.clientY });
  };
  const select = document.createElement('button');
  select.className = 'tab-select';
  select.type = 'button';
  select.setAttribute('role', 'tab');
  select.addEventListener('click', () => browser.action('select-tab', id));
  const marker = document.createElement('span');
  marker.className = 'tab-marker';
  marker.setAttribute('aria-hidden', 'true');
  const title = document.createElement('span');
  title.className = 'tab-title';
  select.append(marker, title);
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'tab-close';
  paintIcon(close, 'close');
  close.addEventListener('click', () => browser.action('close-tab', id));
  const sound = document.createElement('button');
  sound.className = 'tab-close sound';
  sound.onclick = () => browser.action('tab', { id, action: 'mute' });
  item.append(select, sound, close);
  tabList.append(item);
  const elements = { item, select, title, close, marker, sound };
  tabElements.set(id, elements);
  return elements;
}

function refresh(next) {
  if (!next) return;
  document.documentElement.dataset.chromeColor = next.chromeSettings.color;
  document.documentElement.classList.toggle('solid-chrome', next.chromeSettings.solid);
  document.documentElement.style.setProperty('--web-gap', next.chromeSettings.gap - 1 + 'px');
  const switched = state?.activeId !== next.activeId;
  if (switched) {
    editing = false;
    address.setCustomValidity('');
  }
  state = next;
  $('rail').hidden = !next.chromeSettings.sidebar;
  $('star').setAttribute('aria-pressed', String(next.starred));
  $('star').disabled = !next.showWebFrame;
  document.querySelector('[data-action=copy]').disabled = !next.showWebFrame;
  $('zoom').hidden = next.zoom === 100 || !next.showWebFrame;
  $('zoom').textContent = next.zoom + '%';
  paintIcon($('security'), next.secure ? 'lock' : next.url.startsWith('http:') ? 'warn' : 'search');
  $('security').title = next.secure
    ? 'Kết nối HTTPS'
    : next.url.startsWith('http:')
      ? 'HTTP · Không mã hóa'
      : 'Tìm kiếm';
  const bar = $('bookmarks');
  bar.hidden = !next.chromeSettings.bar;
  const key = JSON.stringify(next.bookmarks);
  if (key !== barKey) {
    barKey = key;
    bar.replaceChildren();
    for (const b of next.bookmarks) {
      const btn = document.createElement('button');
      const icon = document.createElement('span');
      setIcon(icon, b.favicon);
      btn.append(icon, b.title || b.url);
      btn.title = b.url;
      btn.onclick = () => browser.action('navigate', b.url);
      bar.append(btn);
    }
    if (!bar.children.length) bar.textContent = 'Bấm ngôi sao để thêm dấu trang';
  }
  const ids = new Set(next.tabs.map((tab) => tab.id));
  for (const [id, elements] of tabElements) {
    if (!ids.has(id)) {
      const item = elements.item;
      item.inert = true;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) item.remove();
      else {
        const animation = item.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(4px) scale(.95)' }], {
          duration: 180,
          easing: 'cubic-bezier(.22, 1, .36, 1)',
          fill: 'forwards'
        });
        animation.finished.then(
          () => item.remove(),
          () => item.remove()
        );
      }
      tabElements.delete(id);
    }
  }
  let previous = null;
  for (const tab of next.tabs) {
    const { item, select, title, close, marker, sound } = tabElements.get(tab.id) || makeTab(tab.id);
    const expected = previous ? previous.nextElementSibling : tabList.firstElementChild;
    if (expected !== item) tabList.insertBefore(item, expected);
    previous = item;
    setIcon(marker, tab.favicon);
    item.classList.toggle('pinned', tab.pinned);
    item.classList.toggle('busy', tab.busy);
    sound.hidden = !tab.muted && !tab.audible;
    sound.title = tab.muted ? 'Bật tiếng' : 'Tắt tiếng';
    if (!sound.hidden) paintIcon(sound, tab.muted ? 'mute' : 'sound');
    const selected = tab.id === next.activeId;
    item.classList.toggle('active', selected);
    select.setAttribute('aria-selected', String(selected));
    select.tabIndex = selected ? 0 : -1;
    select.title = tab.title;
    title.textContent = tab.title;
    close.title = `Đóng ${tab.title}`;
    close.setAttribute('aria-label', close.title);
    if (switched && selected) item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  if (!editing && address.value !== next.url) address.value = next.url;
  back.disabled = !next.canGoBack;
  forward.disabled = !next.canGoForward;
  if (reload.dataset.loading !== String(next.loading)) {
    paintIcon(reload, next.loading ? 'close' : 'reload');
    reload.dataset.loading = String(next.loading);
  }
  reload.title = next.loading ? 'Dừng tải' : 'Tải lại (Ctrl+R)';
  reload.setAttribute('aria-label', reload.title);
  progress.classList.toggle('running', next.loading);
  progress.setAttribute('aria-hidden', String(!next.loading));
  maximize.classList.toggle('restored-icon', next.maximized);
  maximize.title = next.maximized ? 'Thu gọn cửa sổ' : 'Phóng to';
  maximize.setAttribute('aria-label', maximize.title);
  pageError.hidden = !next.error;
  document.querySelector('#web-frame').hidden = !next.showWebFrame;
  errorMessage.textContent = next.error;
}

document.querySelectorAll('[data-action]').forEach((button) => {
  button.addEventListener('click', () => browser.action(button.dataset.action));
});
document.querySelector('#add-tab').addEventListener('click', () => browser.action('new-tab'));
reload.addEventListener('click', () => browser.action(state?.loading ? 'stop' : 'reload'));

address.addEventListener('input', () => {
  editing = true;
  address.setCustomValidity('');
  selectedRow = -1;
  suggestions = [];
  const value = address.value;
  browser.action('suggest', value).then((rows) => {
    if (editing && address.value === value) suggestions = rows;
  });
});
address.addEventListener('blur', () => {
  editing = false;
  suggestions = [];
  address.setCustomValidity('');
  if (state) address.value = state.url;
});
address.addEventListener('keydown', (event) => {
  if (suggestions.length && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.preventDefault();
    selectedRow = (selectedRow + (event.key === 'ArrowDown' ? 1 : selectedRow < 0 ? 0 : -1) + suggestions.length) % suggestions.length;
    browser.action('highlight', selectedRow);
    address.value = suggestions[selectedRow].url;
  }
  if (event.key === 'Escape' && state) {
    browser.action('hide');
    suggestions = [];
    editing = false;
    address.setCustomValidity('');
    address.value = state.url;
    address.select();
  }
});
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!address.value.trim()) return;
  if (await browser.action('navigate', address.value)) {
    editing = false;
    address.blur();
  } else {
    address.setCustomValidity('Hãy nhập địa chỉ HTTP, HTTPS hoặc một từ khóa.');
    address.reportValidity();
  }
});

tabList.addEventListener('keydown', async (event) => {
  if (!state || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  const index = state.tabs.findIndex((tab) => tab.id === state.activeId);
  const direction = event.key === 'ArrowRight' ? 1 : -1;
  const target = state.tabs[(index + direction + state.tabs.length) % state.tabs.length].id;
  await browser.action('select-tab', target);
  tabElements.get(target)?.select.focus();
});

for (const node of [tabList, $('bookmarks')])
  node.onwheel = (e) => {
    if (e.deltaY) {
      e.preventDefault();
      node.scrollLeft += e.deltaY;
    }
  };
document.addEventListener('pointerdown', (e) => {
  if (!form.contains(e.target)) {
    suggestions = [];
    browser.action('hide');
  }
});

browser.onState(refresh);
browser.onFocusAddress(() => {
  address.focus();
  address.select();
});
browser.state().then(refresh);

function renderAccount(state) {
  if (!state) return;
  const profile = state.profile;
  const initials = accountTrigger.querySelector('.avatar-initials');
  accountTrigger.setAttribute('aria-expanded', String(state.open));
  accountTrigger.setAttribute('aria-label', profile ? 'Tài khoản của ' + profile.name : 'Tài khoản');
  accountTrigger.title = profile ? profile.name + ' · Mock Account' : 'Tài khoản';
  accountTrigger.querySelector('svg').toggleAttribute('hidden', Boolean(profile));
  initials.hidden = !profile;
  if (profile) {
    accountTrigger.dataset.color = profile.color;
    initials.textContent = profile.name
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => Array.from(word)[0])
      .join('')
      .toUpperCase();
  } else {
    delete accountTrigger.dataset.color;
    initials.textContent = '';
  }
}

accountTrigger.addEventListener('click', () => browser.action('account'));
accountTrigger.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown' && accountTrigger.getAttribute('aria-expanded') === 'false') {
    event.preventDefault();
    browser.action('account');
  }
});
document.addEventListener('pointerdown', (event) => {
  if (accountTrigger.getAttribute('aria-expanded') === 'true' && !accountTrigger.contains(event.target)) {
    browser.action('dismiss-account');
  }
});
browser.onAccount(renderAccount);
browser.onFocusAccount(() => accountTrigger.focus({ preventScroll: true }));
browser.account().then(renderAccount);
