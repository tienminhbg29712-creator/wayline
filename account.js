// Lucian UX/UI Prompt #401 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#401
// Lucian UX/UI Prompt #408 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#408
// Lucian UX/UI Prompt #436 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#436
const bridge = window.mockAccount;
const storageKey = 'wayline.mock-accounts.v1';
const colors = ['iris', 'mint', 'rose', 'blue', 'amber'];
const gmail = /^[a-z0-9][a-z0-9.+_-]{0,62}@gmail\.com$/;
const samples = [
  { id: 'minhanh.wayline.demo@gmail.com', name: 'Minh Anh', color: 'iris' },
  { id: 'tuankhai.wayline.demo@gmail.com', name: 'Tuấn Khải', color: 'mint' }
];
const themeDefaults = { blur: 0, dim: 28, opacity: 44 };
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const timeFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const select = id => document.getElementById(id);
const panels = {
  login: select('login-sheet'),
  menu: select('account-menu'),
  chooser: select('chooser-sheet'),
  profile: select('profile-sheet'),
  confirm: select('confirm-sheet')
};
const stack = select('account-stack');
const feedback = select('account-feedback');
const google = panels.login.querySelector('.u401-b');
const googleLabels = [...google.querySelectorAll('.u401-lb span')];
const googleLive = panels.login.querySelector('.u401-live');
const menuItems = [...panels.menu.querySelectorAll('.u408-it')];
const choiceList = select('account-choices');
const profileForm = select('profile-form');
const profileName = select('mock-name');
const profileEmail = select('mock-email');
const profileColor = select('mock-color');
const profileStatus = select('account-submit-status');
const submitProfile = select('save-profile');
const confirmNo = panels.confirm.querySelector('.u436-no');
const confirmYes = panels.confirm.querySelector('.u436-ok');
const confirmLive = panels.confirm.querySelector('.u436-live');
const toastPane = select('account-toasts');

let page = null;
let viewToken = 0;
let connecting = false;
let committing = false;
let closing = false;
let formMode = 'create';
let confirmation = null;

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function loadSession() {
  const raw = readJson(storageKey, {});
  const profiles = raw?.profiles && typeof raw.profiles === 'object'
    ? Object.fromEntries(Object.entries(raw.profiles).filter(([id, person]) =>
      gmail.test(id) && person?.id === id && typeof person.name === 'string' &&
      person.name.trim() && person.name.length <= 64 && colors.includes(person.color)))
    : {};
  const history = Array.isArray(raw?.history)
    ? raw.history.filter(item => Object.hasOwn(profiles, item?.id) && Number.isFinite(item?.at)).slice(0, 20)
    : [];
  return { profiles, history, active: Object.hasOwn(profiles, raw?.active) ? raw.active : null };
}

let session = loadSession();
function updateSession(next) {
  localStorage.setItem(storageKey, JSON.stringify(next));
  session = next;
}

const themeKey = id => 'wayline.mock-theme:' + id;
const wallpaperKey = id => 'wayline.mock-wallpaper:' + id;
const currentProfile = () => session.active ? session.profiles[session.active] : null;
const mostRecent = id => session.history.find(item => item.id === id);
function syncProfile() {
  const profile = currentProfile();
  return bridge.sync(profile ? {
    ...profile,
    bookmarks: readJson('wayline.bookmarks:' + profile.id, []),
    appearance: readJson(themeKey(profile.id), themeDefaults),
    wallpaper: localStorage.getItem(wallpaperKey(profile.id))
  } : null);
}

bridge.onSaveTheme(change => {
  if (!Object.hasOwn(session.profiles, change.id)) return false;
  try {
    if (change.bookmarks) localStorage.setItem('wayline.bookmarks:' + change.id, JSON.stringify(change.bookmarks));
    if (change.appearance) localStorage.setItem(themeKey(change.id), JSON.stringify(change.appearance));
    if (change.wallpaper === null) localStorage.removeItem(wallpaperKey(change.id));
    else if (change.wallpaper !== undefined) localStorage.setItem(wallpaperKey(change.id), change.wallpaper);
    return true;
  } catch {
    return false;
  }
});

function showFeedback(message = '') {
  feedback.textContent = message;
  feedback.hidden = !message;
}

function sizePanel() {
  if (!page) return;
  const contents = panels[page];
  bridge.size(contents.getBoundingClientRect().height + (feedback.hidden ? 0 : feedback.offsetHeight) + 33);
}

const observer = new ResizeObserver(sizePanel);
Object.values(panels).forEach(panel => observer.observe(panel));
observer.observe(feedback);
window.addEventListener('resize', sizePanel);

function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase();
}

function paintAvatar(element, name, color) {
  element.dataset.color = color;
  element.textContent = initials(name);
}

function go(next, focus) {
  page = next;
  viewToken++;
  closing = false;
  toastPane.hidden = true;
  stack.hidden = false;
  showFeedback();
  for (const [key, panel] of Object.entries(panels)) {
    panel.hidden = key !== next;
    panel.classList.remove('closing');
  }
  panels.menu.classList.remove('is-open');
  if (next === 'menu') {
    // Commit the folded state before opening, even when the native view was detached.
    void panels.menu.offsetWidth;
    panels.menu.classList.add('is-open');
    (focus || menuItems[0]).focus({ preventScroll: true });
  } else {
    focus?.focus({ preventScroll: true });
  }
  sizePanel();
}

function hidePanel() {
  page = null;
  viewToken++;
  closing = false;
  stack.hidden = true;
}

function dismiss(returnFocus = false) {
  if (!page || closing || committing) return;
  closing = true;
  const token = ++viewToken;
  connecting = false;
  if (page === 'menu') panels.menu.classList.remove('is-open');
  else if (page === 'confirm') panels.confirm.classList.add('is-gone');
  else panels[page].classList.add('closing');
  setTimeout(() => {
    if (token !== viewToken) return;
    hidePanel();
    bridge.present('closed', 'panel', returnFocus);
  }, reduced.matches ? 0 : page === 'menu' ? 280 : page === 'confirm' ? 320 : 170);
}

const addToast = createAccountToasts(toastPane, (height, count) => {
  if (page || toastPane.hidden) return;
  if (count) bridge.size(height);
  else {
    toastPane.hidden = true;
    bridge.present('closed', 'toast');
  }
});

function toast(message, undo) {
  hidePanel();
  toastPane.hidden = false;
  bridge.present('toast', 'panel', true);
  addToast(message, undo);
}

function setGoogleState(state) {
  google.classList.toggle('is-busy', state === 1);
  google.classList.toggle('is-ok', state === 2);
  google.setAttribute('aria-busy', String(state === 1));
  google.setAttribute('aria-disabled', String(state !== 0));
  googleLabels.forEach((label, index) => label.setAttribute('aria-hidden', String(index !== state)));
  google.setAttribute('aria-label', googleLabels[state].textContent);
  googleLive.textContent = state ? googleLabels[state].textContent : '';
  const activeWidth = googleLabels[state].offsetWidth;
  if (activeWidth) google.querySelector('.u401-lb').style.width = activeWidth + 'px';
}

function showLogin() {
  connecting = false;
  go('login', google);
  setGoogleState(0);
}

function showMenu(focus) {
  const profile = currentProfile();
  if (!profile) return showLogin();
  select('menu-name').textContent = profile.name;
  select('menu-email').textContent = profile.id;
  paintAvatar(panels.menu.querySelector('.account-menu-avatar'), profile.name, profile.color);
  const latest = mostRecent(profile.id);
  select('last-login').textContent = latest ? 'Đăng nhập gần nhất · ' + timeFormat.format(latest.at) : '';
  go('menu', focus);
}

function showChooser() {
  const known = Object.values(session.profiles).sort((a, b) => (mostRecent(b.id)?.at || 0) - (mostRecent(a.id)?.at || 0));
  const people = [...known, ...samples.filter(sample => !Object.hasOwn(session.profiles, sample.id))];
  choiceList.replaceChildren();
  for (const profile of people) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'choice';
    const avatar = document.createElement('span');
    avatar.className = 'mock-avatar choice-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    paintAvatar(avatar, profile.name, profile.color);
    const identity = document.createElement('span');
    identity.className = 'choice-identity';
    const name = document.createElement('b');
    const email = document.createElement('span');
    name.textContent = profile.name;
    email.textContent = profile.id;
    identity.append(name, email);
    button.append(avatar, identity);
    if (profile.id === session.active) {
      button.setAttribute('aria-current', 'true');
      const badge = document.createElement('span');
      badge.className = 'choice-current';
      badge.textContent = 'Đang dùng';
      button.append(badge);
    }
    button.addEventListener('click', () => profile.id === session.active ? showMenu() : signIn(profile));
    choiceList.append(button);
  }
  go('chooser', choiceList.firstElementChild);
}

function showProfile(mode) {
  formMode = mode;
  const profile = mode === 'edit' ? currentProfile() : null;
  select('profile-title').textContent = profile ? 'Quản lý hồ sơ' : 'Tạo hồ sơ mẫu';
  profileName.value = profile?.name ?? '';
  profileEmail.value = profile?.id ?? '';
  profileEmail.readOnly = Boolean(profile);
  profileEmail.setCustomValidity('');
  profileColor.value = profile?.color ?? 'iris';
  profileStatus.textContent = '';
  submitProfile.textContent = profile ? 'Lưu hồ sơ' : 'Đăng nhập mẫu';
  select('manage-actions').hidden = !profile;
  previewAvatar();
  go('profile', profileName);
}

function previewAvatar() {
  paintAvatar(panels.profile.querySelector('.avatar-preview'), profileName.value.trim() || 'Wayline', profileColor.value);
}

function undoTo(previous, expected) {
  return async () => {
    if (session.active !== expected || !Object.hasOwn(session.profiles, previous)) return false;
    try {
      updateSession({ ...session, active: previous });
      return await syncProfile();
    } catch {
      return false;
    }
  };
}

async function signIn(profile) {
  if (committing) return;
  const previous = session.active;
  committing = true;
  try {
    updateSession({
      profiles: { ...session.profiles, [profile.id]: profile },
      history: [{ id: profile.id, at: Date.now() }, ...session.history].slice(0, 20),
      active: profile.id
    });
    await syncProfile();
    go('login', google);
    setGoogleState(2);
    const token = viewToken;
    setTimeout(() => {
      committing = false;
      if (token !== viewToken) return;
      const message = previous ? 'Đã chuyển sang ' + profile.name : 'Chào mừng, ' + profile.name;
      toast(message, previous ? undoTo(previous, profile.id) : undefined);
    }, reduced.matches ? 100 : 580);
  } catch {
    committing = false;
    showFeedback('Không thể lưu tài khoản mẫu trên máy.');
  }
}

function showConfirmation(kind) {
  const profile = currentProfile();
  if (!profile) return;
  confirmation = kind;
  const deleting = kind === 'delete';
  select('confirm-title').textContent = deleting ? 'Xóa hồ sơ trên máy?' : 'Đăng xuất khỏi Wayline?';
  select('confirm-text').textContent = deleting
    ? 'Hồ sơ, dấu trang, ảnh nền và lịch sử đăng nhập của ' + profile.name + ' sẽ bị xóa khỏi thiết bị này.'
    : 'Phiên của ' + profile.name + ' sẽ kết thúc. Bạn vẫn có thể chọn lại hồ sơ này cùng ảnh nền đã lưu.';
  confirmYes.textContent = deleting ? 'Xóa hồ sơ' : 'Đăng xuất';
  confirmLive.textContent = '';
  panels.confirm.classList.remove('is-del', 'is-gone');
  [confirmYes, confirmNo].forEach(button => button.removeAttribute('aria-disabled'));
  go('confirm', confirmNo);
}

function cancelConfirmation() {
  if (committing || closing) return;
  closing = true;
  const token = ++viewToken;
  panels.confirm.classList.add('is-gone');
  setTimeout(() => {
    if (token !== viewToken) return;
    if (confirmation === 'delete') showProfile('edit');
    else showMenu(menuItems.at(-1));
  }, reduced.matches ? 0 : 320);
}

confirmYes.addEventListener('click', async () => {
  if (committing || closing) return;
  const profile = currentProfile();
  if (!profile) return;
  const deleting = confirmation === 'delete';
  committing = true;
  [confirmYes, confirmNo].forEach(button => button.setAttribute('aria-disabled', 'true'));
  try {
    if (deleting) {
      const profiles = { ...session.profiles };
      delete profiles[profile.id];
      updateSession({ profiles, history: session.history.filter(item => item.id !== profile.id), active: null });
      localStorage.removeItem(themeKey(profile.id));
      localStorage.removeItem('wayline.bookmarks:' + profile.id);
      localStorage.removeItem(wallpaperKey(profile.id));
    } else {
      updateSession({ ...session, active: null });
    }
    await syncProfile();
    if (deleting) panels.confirm.classList.add('is-del');
    const message = deleting ? 'Đã xóa hồ sơ mẫu' : 'Đã đăng xuất';
    const token = viewToken;
    setTimeout(() => {
      if (token !== viewToken) { committing = false; return; }
      confirmLive.textContent = message;
      panels.confirm.classList.add('is-gone');
      setTimeout(() => {
        committing = false;
        if (token === viewToken) toast(message, deleting ? undefined : undoTo(profile.id, null));
      }, reduced.matches ? 0 : 320);
    }, reduced.matches ? 0 : deleting ? 1350 : 180);
  } catch {
    committing = false;
    [confirmYes, confirmNo].forEach(button => button.removeAttribute('aria-disabled'));
    showFeedback('Không thể cập nhật hồ sơ trên máy.');
  }
});

google.addEventListener('click', () => {
  if (connecting || committing || closing) return;
  connecting = true;
  setGoogleState(1);
  const token = viewToken;
  setTimeout(() => {
    connecting = false;
    if (token !== viewToken) return;
    showChooser();
  }, 1200);
});

profileName.addEventListener('input', previewAvatar);
profileColor.addEventListener('change', previewAvatar);
profileEmail.addEventListener('input', () => profileEmail.setCustomValidity(''));
profileForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (committing || closing) return;
  const name = profileName.value.trim();
  const id = profileEmail.value.trim().toLowerCase();
  if (!name || !gmail.test(id)) {
    profileStatus.textContent = 'Hãy nhập tên hiển thị và địa chỉ @gmail.com hợp lệ.';
    return;
  }
  const profile = { id, name, color: profileColor.value };
  if (formMode !== 'edit') return signIn(profile);
  const previous = currentProfile();
  if (id !== previous?.id) return;
  committing = true;
  submitProfile.disabled = true;
  try {
    updateSession({ ...session, profiles: { ...session.profiles, [id]: profile } });
    await syncProfile();
    toast('Đã lưu hồ sơ mẫu', async () => {
      if (session.active !== id || currentProfile() !== profile) return false;
      try {
        updateSession({ ...session, profiles: { ...session.profiles, [id]: previous } });
        return await syncProfile();
      } catch { return false; }
    });
  } catch {
    profileStatus.textContent = 'Không thể lưu hồ sơ này.';
  } finally {
    committing = false;
    submitProfile.disabled = false;
  }
});

function openWallpaperSettings() {
  if (committing || closing) return;
  hidePanel();
  bridge.wallpaperSettings();
}

for (const item of menuItems) item.addEventListener('click', () => {
  if (closing || committing) return;
  switch (item.dataset.menu) {
    case 'switch': showChooser(); break;
    case 'manage': showProfile('edit'); break;
    case 'wallpaper': openWallpaperSettings(); break;
    case 'signout': showConfirmation('signout'); break;
  }
});
select('add-mock-account').addEventListener('click', () => showProfile('create'));
select('profile-back').addEventListener('click', () => formMode === 'edit' ? showMenu(menuItems[1]) : showChooser());
select('profile-wallpaper').addEventListener('click', openWallpaperSettings);
select('delete-profile').addEventListener('click', () => showConfirmation('delete'));
confirmNo.addEventListener('click', cancelConfirmation);
document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => dismiss(true)));
document.addEventListener('pointerdown', event => {
  if (page && !stack.contains(event.target)) dismiss();
});
document.addEventListener('keydown', event => {
  if (!page) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    if (page === 'confirm') cancelConfirmation();
    else if (page === 'chooser' && currentProfile()) showMenu(menuItems[0]);
    else dismiss(true);
    return;
  }
  if (page === 'menu') {
    const index = menuItems.indexOf(document.activeElement);
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    const next = [(index + 1) % menuItems.length, index < 0 ? menuItems.length - 1 : (index + menuItems.length - 1) % menuItems.length, 0, menuItems.length - 1][keys.indexOf(event.key)];
    if (next !== undefined) {
      event.preventDefault();
      menuItems[next].focus();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      dismiss(true);
    }
    return;
  }
  if (event.key === 'Tab') {
    const enabled = [...panels[page].querySelectorAll('button:not(:disabled), input, select')].filter(node => node.getClientRects().length);
    if (!enabled.length) return;
    if (event.shiftKey && (document.activeElement === enabled[0] || !enabled.includes(document.activeElement))) {
      event.preventDefault();
      enabled.at(-1).focus();
    } else if (!event.shiftKey && document.activeElement === enabled.at(-1)) {
      event.preventDefault();
      enabled[0].focus();
    }
  }
});

bridge.onNotify(message => {
  toastPane.hidden = false;
  addToast(message);
});
bridge.onAppearance(({settings,appearance}) => {
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.style.setProperty('--glass-blur', appearance.glass + 'px');
});
bridge.onOpen(() => currentProfile() ? showMenu() : showLogin());
bridge.onDismiss(() => dismiss());
void syncProfile();

