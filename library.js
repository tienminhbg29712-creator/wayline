const byId = (id) => document.getElementById(id);
const bridge = window.library;
let section = 'history';
let state;
let revision = 0;
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

function button(text, callback) {
  const node = document.createElement('button');
  node.textContent = text;
  node.addEventListener('click', callback);
  return node;
}

function renderEntries() {
  if (!state || !['history', 'bookmarks'].includes(section)) return;
  const query = byId('library-search').value.trim().toLocaleLowerCase();
  const day = section === 'history' && byId('day').value;
  const entries = state[section].filter(
    (entry) =>
      (!day || new Date(entry.time).toLocaleDateString('sv-SE') === day) &&
      (entry.title + ' ' + entry.url).toLocaleLowerCase().includes(query)
  );
  const list = byId('entries');
  list.replaceChildren();
  byId('library-empty').hidden = entries.length > 0;
  byId('library-empty').textContent = query
    ? 'Không tìm thấy trang phù hợp.'
    : section === 'history'
      ? 'Chưa có trang nào trong lịch sử.'
      : 'Chưa lưu dấu trang nào.';
  for (const entry of entries) {
    const row = document.createElement('li');
    const open = button(entry.title || entry.url, () => run('visit', entry.url));
    open.className = 'library-entry-link';
    if (entry.favicon?.startsWith('data:image/png')) {
      const img = new Image(18, 18);
      img.alt = '';
      img.src = entry.favicon;
      open.prepend(img);
    }
    const details = document.createElement('small');
    details.textContent = entry.url + ' · ' + date.format(entry.time);
    open.append(details);
    const remove = button('Xóa', () => section === 'history'
      ? run('remove-history', {url:entry.url,time:entry.time})
      : run('remove-bookmark', entry.url));
    remove.setAttribute('aria-label', 'Xóa ' + (entry.title || entry.url));
    row.append(open, remove);
    list.append(row);
  }
}

function renderDownloads() {
  if (!state) return;
  const list = byId('downloads-list');
  const empty = byId('downloads-empty');
  const items = state.downloads || [];
  const existing = new Map([...list.children].map((row) => [row.dataset.id, row]));
  for (const [id, row] of existing) if (!items.some((d) => d.id === id)) row.remove();
  if (items.length === 0) {
    empty.hidden = false;
    return;
  }
  empty.hidden = true;
  const formatBytes = (bytes) => {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(3, Math.floor(Math.log(bytes) / Math.log(k)));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };
  for (const [i, d] of items.entries()) {
    const old = existing.get(d.id);
    if (old && old.dataset.state === d.state) {
      const fill = old.querySelector('.meter i');
      if (fill && d.totalBytes) {
        const fraction = Math.min(1, d.receivedBytes / d.totalBytes);
        fill.style.transform = `scaleX(${fraction})`;
        old.querySelector('.download-progress').textContent =
          `${Math.round(fraction * 100)}% · ${formatBytes(d.receivedBytes)}/${formatBytes(d.totalBytes)}`;
      } else if (fill)
        old.querySelector('.download-progress').textContent = 'Đang tải · ' + formatBytes(d.receivedBytes);
      continue;
    }
    const row = document.createElement('div');
    row.dataset.id = d.id;
    row.dataset.state = d.state;
    row.className = 'download-item';
    const icon = document.createElement('div');
    icon.className = 'icon';
    paintIcon(icon, 'download');
    const info = document.createElement('div');
    info.className = 'info';
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = d.filename || d.url;
    const url = document.createElement('div');
    url.className = 'url';
    url.textContent = d.url;
    info.append(name, url);
    const progress = document.createElement('div');
    progress.className = 'download-progress';
    if (d.state === 'progressing' && d.totalBytes > 0) {
      const pct = Math.round((d.receivedBytes / d.totalBytes) * 100);
      progress.textContent = pct + '% · ' + formatBytes(d.receivedBytes) + '/' + formatBytes(d.totalBytes);
    } else if (d.state === 'completed') {
      progress.textContent = 'Hoàn tất · ' + formatBytes(d.totalBytes);
    } else if (d.state === 'canceled') {
      progress.textContent = 'Đã hủy';
    } else {
      progress.textContent =
        d.state === 'interrupted' ? 'Bị gián đoạn' : 'Đang tải · ' + formatBytes(d.receivedBytes);
    }
    const actions = document.createElement('div');
    actions.className = 'actions';
    if (d.state === 'progressing' || d.state === 'paused') {
      const meter = document.createElement('div');
      meter.className = 'meter';
      const fill = document.createElement('i');
      fill.style.transform = `scaleX(${d.totalBytes ? d.receivedBytes / d.totalBytes : 0})`;
      meter.append(fill);
      info.append(meter);
      const cancel = button('', () => run('download-cancel', d.id));
      paintIcon(cancel, 'close');
      cancel.title = 'Hủy tải';
      actions.append(cancel);
    }
    if (d.state === 'completed' && d.savedPath) {
      const file = button('Mở', () => run('download-open', d.id));
      const open = button('', () => run('download-open-folder', d.id));
      paintIcon(open, 'folder');
      open.title = 'Mở thư mục chứa';
      actions.append(file, open);
    }
    const remove = button('', () => run('download-remove', d.id));
    paintIcon(remove, 'close');
    remove.title = 'Xóa khỏi danh sách';
    if (!['progressing', 'paused'].includes(d.state)) actions.append(remove);
    info.append(progress);
    row.append(icon, info, actions);
    if (old) old.replaceWith(row);
    else list.insertBefore(row, list.children[i] || null);
  }
}

async function refresh(name = section) {
  if (name === 'clear-history') {
    name = 'history';
    byId('confirm').showModal();
  }
  const request = ++revision;
  section = ['history', 'bookmarks', 'downloads', 'data', 'appearance'].includes(name) ? name : 'history';
  for (const item of document.querySelectorAll('[data-section]')) {
    item.setAttribute('aria-pressed', String(item.dataset.section === section));
  }
  byId('library-list').hidden = !['history', 'bookmarks'].includes(section);
  byId('library-data').hidden = section !== 'data';
  byId('library-downloads').hidden = section !== 'downloads';
  byId('library-appearance').hidden = section !== 'appearance';
  byId('clear-history').hidden = section !== 'history';
  byId('day').hidden = section !== 'history';
  byId('save-bookmark').hidden = section !== 'bookmarks';
  try {
    const snapshot = await bridge.run('read');
    if (request !== revision) return;
    state = snapshot;
    theme(state);
    byId('save-bookmark').disabled = !state.current;
    byId('chrome-color').value = state.settings.color;
    byId('web-gap').value = state.settings.gap;
    byId('solid-chrome').checked = state.settings.solid;
    byId('home-url').value = state.settings.homeUrl || '';
    renderEntries();
    if (section === 'downloads') renderDownloads();
    if (section === 'data') {
      byId('cache-size').textContent = 'Đang đo dung lượng…';
      const bytes = await bridge.run('cache-size');
      if (request === revision) {
        byId('cache-size').textContent =
          bytes > 0
            ? new Intl.NumberFormat('vi', { maximumFractionDigits: 1 }).format(bytes / 1048576) + ' MiB đang dùng'
            : 'Bộ nhớ đệm trống';
      }
    }
  } catch {
    byId('library-status').textContent = 'Không thể đọc dữ liệu Wayline.';
  }
}

async function run(action, value, message) {
  const status = byId('library-status');
  status.textContent = '';
  try {
    if (!(await bridge.run(action, value))) throw new Error();
    if (message) status.textContent = message;
    if (action !== 'visit' && action !== 'settings' && !action.startsWith('download-')) await refresh();
  } catch {
    status.textContent = 'Không thể hoàn tất thao tác.';
  }
}

for (const item of document.querySelectorAll('[data-section]')) item.onclick = () => refresh(item.dataset.section);
byId('library-search').oninput = renderEntries;
byId('save-bookmark').onclick = () => run('bookmark', null, 'Đã lưu dấu trang.');
byId('day').onchange = renderEntries;
const confirmation = byId('confirm');
byId('clear-history').onclick = () => confirmation.showModal();
document.querySelector('.u436-no').onclick = () => confirmation.close();
document.querySelector('.u436-ok').onclick = () => {
  if (confirmation.classList.contains('is-del')) return;
  confirmation.classList.add('is-del');
  run('clear-history', null, 'Đã xóa lịch sử.');
  setTimeout(
    () => {
      confirmation.classList.remove('is-del');
      confirmation.close();
    },
    matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1250
  );
};
byId('clear-cache').onclick = () => run('clear-cache', null, 'Đã dọn bộ nhớ đệm HTTP.');
byId('clear-sites').onclick = () => {
  if (confirm('Xóa cookie và dữ liệu lưu trên máy của tất cả website trong Wayline?'))
    run('clear-sites', null, 'Đã xóa dữ liệu trang web.');
};
function saveSettings() {
  const home = byId('home-url');
  home.setCustomValidity('');
  if (home.value && !/^https?:\/\//i.test(home.value))
    home.setCustomValidity('Hãy nhập URL bắt đầu bằng http:// hoặc https://.');
  if (!home.reportValidity()) return;
  run(
    'settings',
    {
      engine: byId('engine').value,
      theme: byId('theme').value,
      bar: byId('bar').checked,
      sidebar: byId('sidebar').checked,
      color: byId('chrome-color').value,
      gap: Number(byId('web-gap').value),
      solid: byId('solid-chrome').checked,
      homeUrl: byId('home-url').value.trim()
    },
    'Đã lưu giao diện.'
  );
}
function theme({ settings, appearance }) {
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.classList.toggle('private', settings.privateMode);
  if (appearance) document.documentElement.style.setProperty('--glass-blur', appearance.glass + 'px');
  byId('theme').disabled = settings.privateMode;
  for (const id of ['theme', 'engine']) byId(id).value = settings[id];
  for (const id of ['bar', 'sidebar']) byId(id).checked = settings[id];
}
bridge.onAppearance(theme);
for (const node of document.querySelectorAll('#library-appearance input,#library-appearance select'))
  node.onchange = saveSettings;
bridge.onSection(refresh);
bridge.onDownloadsChanged(({ downloads }) => {
  if (!state) return;
  state.downloads = downloads;
  if (section === 'downloads') renderDownloads();
});
refresh(new URLSearchParams(location.search).get('section'));
