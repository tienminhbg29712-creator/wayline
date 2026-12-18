const clock = document.querySelector('#clock');
const date = document.querySelector('#date');
const greeting = document.querySelector('#greeting');
const form = document.querySelector('#home-search');
const input = document.querySelector('#home-query');
const shortcutList = document.querySelector('#shortcuts');
const addItem = document.querySelector('#add-item');
const shortcutDialog = document.querySelector('#shortcut-dialog');
const shortcutForm = document.querySelector('#shortcut-form');
const shortcutName = document.querySelector('#shortcut-name');
const shortcutUrl = document.querySelector('#shortcut-url');
const settings = document.querySelector('#settings');
const openSettings = document.querySelector('#open-settings');
const upload = document.querySelector('#wallpaper-file');
const status = document.querySelector('#wallpaper-status');
const chooseWallpaper = document.querySelector('#choose-wallpaper');
const resetWallpaper = document.querySelector('#reset-wallpaper');
const sliders = ['blur', 'dim', 'opacity', 'glass', 'radius'].map((name) => document.getElementById(name));
let edited;
const storageKey = 'wayline.shortcuts';
const defaultShortcuts = [
  { title: 'Google', url: 'https://www.google.com/', icon: 'globe', color: 'mint' },
  { title: 'YouTube', url: 'https://www.youtube.com/', icon: 'play', color: 'rose' },
  { title: 'GitHub', url: 'https://github.com/', icon: 'code', color: 'iris' },
  { title: 'Wikipedia', url: 'https://vi.wikipedia.org/', icon: 'book', color: 'blue' }
];
const timeFormatter = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dateFormatter = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' });
let greetingName = '';

function greetAccount(state) {
  greetingName = state?.profile?.name || '';
  updateClock();
}

function updateClock() {
  const now = new Date();
  const hour = now.getHours();
  clock.dateTime = now.toISOString();
  clock.textContent = timeFormatter.format(now);
  date.textContent = dateFormatter.format(now);
  const salutation = hour < 12 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  greeting.textContent = greetingName ? salutation + ', ' + greetingName : salutation;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!input.value.trim()) return;
  if (await window.waylineHome.open(input.value)) input.value = '';
  else {
    input.setCustomValidity('Hãy nhập địa chỉ HTTP, HTTPS hoặc một từ khóa.');
    input.reportValidity();
  }
});
input.addEventListener('input', () => input.setCustomValidity(''));
function shortcutAddress(value) {
  const text = value.trim();
  if (!text || /\s/.test(text)) return null;
  const urlText = /^https?:\/\//i.test(text) ? text : 'https://' + text;
  if (!/^https?:\/\//i.test(text) && /^[a-z][\w+.-]*:(?!\d+(?:[/?#]|$))/i.test(text)) return null;
  try {
    const url = new URL(urlText);
    return url.username || url.password ? null : url.href;
  } catch {
    return null;
  }
}

function loadShortcuts() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === null) return defaultShortcuts;
    const entries = JSON.parse(saved);
    if (Array.isArray(entries))
      return entries.filter(
        (item) =>
          typeof item?.title === 'string' && typeof item.url === 'string' && shortcutAddress(item.url) === item.url
      );
  } catch {}
  return defaultShortcuts;
}

let shortcuts = loadShortcuts();

function storeShortcuts(next) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
    shortcuts = next;
    return true;
  } catch {
    return false;
  }
}

function closePanel(dialog) {
  if (!dialog.open || dialog.classList.contains('leaving')) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return dialog.close();
  dialog.classList.add('leaving');
  setTimeout(() => {
    dialog.close();
    dialog.classList.remove('leaving');
  }, 170);
}

for (const dialog of [settings, shortcutDialog]) {
  dialog
    .querySelectorAll('[data-dismiss]')
    .forEach((button) => button.addEventListener('click', () => closePanel(dialog)));
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    closePanel(dialog);
  });
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      closePanel(dialog);
  });
}

function addShortcutCard(shortcut, animate = false) {
  const card = document.createElement('div');
  card.className = animate ? 'shortcut-item entering' : 'shortcut-item';
  const launch = document.createElement('button');
  launch.type = 'button';
  launch.className = 'shortcut';
  launch.title = shortcut.title;
  launch.addEventListener('click', () => window.waylineHome.open(shortcut.url));
  const icon = document.createElement('span');
  icon.className =
    'site-icon ' + (['mint', 'rose', 'iris', 'blue'].includes(shortcut.color) ? shortcut.color : 'blue');
  icon.setAttribute('aria-hidden', 'true');
  if (shortcut.icon) paintIcon(icon, shortcut.icon);
  else icon.textContent = Array.from(shortcut.title)[0]?.toLocaleUpperCase('vi') || '↗';
  const label = document.createElement('span');
  label.textContent = shortcut.title;
  launch.append(icon, label);
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'remove-shortcut';
  remove.title = 'Xóa ' + shortcut.title;
  remove.setAttribute('aria-label', remove.title);
  paintIcon(remove, 'close');
  remove.addEventListener('click', () => {
    if (!storeShortcuts(shortcuts.filter((item) => item !== shortcut))) return;
    const nextFocus = card.nextElementSibling?.querySelector('button') || addItem.querySelector('button');
    nextFocus.focus({ preventScroll: true });
    card.inert = true;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) card.remove();
    else {
      card.classList.add('leaving');
      setTimeout(() => card.remove(), 170);
    }
  });
  const edit = document.createElement('button');
  edit.className = 'remove-shortcut edit';
  edit.title = 'Sửa ' + shortcut.title;
  edit.setAttribute('aria-label', edit.title);
  paintIcon(edit, 'edit');
  edit.onclick = () => editShortcut(shortcut);
  card.append(launch, remove, edit);
  shortcutList.insertBefore(card, addItem);
}

shortcuts.forEach((shortcut) => addShortcutCard(shortcut));
document.querySelector('#add-shortcut').onclick = () => editShortcut(null);
function editShortcut(shortcut) {
  if (shortcutDialog.open) return;
  shortcutForm.reset();
  edited = shortcut;
  shortcutName.value = shortcut?.title || '';
  shortcutUrl.value = shortcut?.url || '';
  document.querySelector('#shortcut-title').textContent = shortcut ? 'Sửa lối tắt' : 'Thêm lối tắt';
  shortcutForm.querySelector('[type=submit]').textContent = shortcut ? 'Lưu' : 'Thêm lối tắt';
  shortcutName.setCustomValidity('');
  shortcutUrl.setCustomValidity('');
  shortcutDialog.showModal();
}
shortcutForm.addEventListener('input', (event) => event.target.setCustomValidity(''));
shortcutForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const title = shortcutName.value.trim();
  const url = shortcutAddress(shortcutUrl.value);
  if (!title) {
    shortcutName.setCustomValidity('Hãy nhập tên cho lối tắt.');
    return shortcutName.reportValidity();
  }
  if (!url || shortcuts.some((shortcut) => shortcut !== edited && shortcut.url === url)) {
    shortcutUrl.setCustomValidity(
      url ? 'Địa chỉ này đã có trong lối tắt.' : 'Hãy nhập địa chỉ HTTP hoặc HTTPS hợp lệ.'
    );
    return shortcutUrl.reportValidity();
  }
  const item = { title, url };
  if (storeShortcuts(edited ? shortcuts.map((s) => (s === edited ? item : s)) : [...shortcuts, item])) {
    shortcutList.replaceChildren(addItem);
    shortcuts.forEach((s) => addShortcutCard(s, s === item));
    closePanel(shortcutDialog);
  } else {
    shortcutUrl.setCustomValidity('Không thể lưu lối tắt.');
    shortcutUrl.reportValidity();
  }
});

function displaySliders() {
  for (const range of sliders) {
    const amount = range.id === 'opacity' ? 100 - currentAppearance.opacity : currentAppearance[range.id];
    range.value = amount;
    document.getElementById(range.id + '-value').textContent =
      amount + (['dim', 'opacity'].includes(range.id) ? '%' : ' px');
    const fraction = (amount - Number(range.min)) / (Number(range.max) - Number(range.min));
    range.style.setProperty('--range-fill', fraction * 100 + '%');
  }
}

document.addEventListener('appearance-changed', displaySliders);
displaySliders();
let appearanceFrame;
for (const range of sliders) {
  range.addEventListener('input', () => {
    const amount = Number(range.value);
    const value = range.id === 'opacity' ? 100 - amount : amount;
    const profileId = appearanceProfileId;
    const next = { ...currentAppearance, [range.id]: value };
    showAppearance({ appearance: next });
    if (appearanceFrame !== undefined) cancelAnimationFrame(appearanceFrame);
    appearanceFrame = requestAnimationFrame(() => {
      appearanceFrame = undefined;
      window.waylineHome.updateAppearance(next, profileId);
    });
  });
}

function showWallpaperSettings() {
  if (!settings.open) settings.showModal();
}
openSettings.addEventListener('click', showWallpaperSettings);
window.waylineHome.onWallpaperSettings(showWallpaperSettings);
chooseWallpaper.addEventListener('click', () => upload.click());

function wallpaperStatus(message = '') {
  status.textContent = message;
  status.hidden = !message;
}

function lockWallpaperControls(busy) {
  chooseWallpaper.disabled = busy;
  resetWallpaper.disabled = busy;
}

async function prepareWallpaper(file, profileId) {
  if (file.size > 32 * 1024 * 1024) throw new Error('Hãy chọn ảnh nhỏ hơn 32 MB.');
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const jpg = header[0] === 255 && header[1] === 216;
  const png = header[0] === 137 && header[1] === 80 && header[2] === 78 && header[3] === 71;
  const webp =
    String.fromCharCode(...header.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...header.slice(8, 12)) === 'WEBP';
  if (!jpg && !png && !webp) throw new Error('Hãy chọn ảnh JPG, PNG hoặc WebP hợp lệ.');
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, (profileId ? 1440 : 2560) / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#101521';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const encode = (quality) => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    let blob = await encode(profileId ? 0.82 : 0.9);
    if (profileId && blob?.size > 550 * 1024) blob = await encode(0.65);
    if (!blob) throw new Error('Không thể đọc ảnh đã chọn.');
    if (profileId && blob.size > 550 * 1024) throw new Error('Ảnh nền quá lớn cho hồ sơ. Hãy chọn ảnh nhẹ hơn.');
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    image.close();
  }
}

upload.addEventListener('change', async () => {
  const file = upload.files[0];
  upload.value = '';
  if (!file) return;
  lockWallpaperControls(true);
  wallpaperStatus('Đang lưu ảnh nền…');
  const profileId = appearanceProfileId;
  try {
    if (!(await window.waylineHome.updateWallpaper(await prepareWallpaper(file, profileId), profileId)))
      throw new Error('Không thể lưu ảnh nền.');
    wallpaperStatus('Đã lưu ảnh nền.');
  } catch (error) {
    wallpaperStatus(error instanceof DOMException ? 'Không thể đọc ảnh đã chọn.' : error.message);
  } finally {
    lockWallpaperControls(false);
  }
});

resetWallpaper.addEventListener('click', async () => {
  if (appearanceFrame !== undefined) cancelAnimationFrame(appearanceFrame);
  appearanceFrame = undefined;
  lockWallpaperControls(true);
  try {
    wallpaperStatus(
      (await window.waylineHome.updateWallpaper(null, appearanceProfileId))
        ? 'Đã khôi phục nền mặc định.'
        : 'Không thể khôi phục nền mặc định.'
    );
  } catch {
    wallpaperStatus('Không thể khôi phục nền mặc định.');
  } finally {
    lockWallpaperControls(false);
  }
});

window.waylineHome.onAccount(greetAccount);
document.querySelector('#show-bar').onchange = () => window.waylineHome.customize('bar');
document.querySelector('#light').onchange = () => window.waylineHome.customize('theme');
for (const [name, base, a, b] of [
  ['Cực quang', '#08172f', '#28dbbc', '#514dc7'],
  ['Hoàng hôn', '#361d50', '#ffb884', '#cf497c'],
  ['Sương lam', '#132749', '#9edfff', '#436ac1']
]) {
  const button = document.createElement('button');
  button.title = name;
  button.setAttribute('aria-label', name);
  const canvas = document.createElement('canvas');
  function draw(w, h) {
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.scale(w, h);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 1, 1);
    for (const [x, y, c] of [
      [0.92, 0.2, b],
      [0.1, 0.9, a],
      [0.3, -0.35, a],
      [0.8, 1.32, b]
    ]) {
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, 0.82);
      gradient.addColorStop(0, c);
      gradient.addColorStop(1, c + '00');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 1, 1);
    }
  }
  draw(160, 90);
  button.append(canvas);
  button.onclick = () => {
    const id = appearanceProfileId;
    draw(1920, 1080);
    canvas.toBlob(
      async (blob) => {
        draw(160, 90);
        const saved =
          blob && (await window.waylineHome.updateWallpaper(new Uint8Array(await blob.arrayBuffer()), id));
        wallpaperStatus(saved ? 'Đã lưu nền ' + name : 'Không thể lưu ảnh nền.');
      },
      'image/jpeg',
      0.9
    );
  };
  document.querySelector('#presets').append(button);
}
window.waylineHome.account().then(greetAccount);
updateClock();
setInterval(updateClock, 15000);
