// Lucian UX/UI Prompt #046 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#046
// Lucian UX/UI Prompt #038 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#038
const api = window.wayline;
const $ = (s) => document.querySelector(s);
const menu = $('#menu'),
  palette = $('#palette'),
  find = $('#find');
const query = $('.u046-in'),
  list = $('#results'),
  hl = $('.u046-hl');
const search = $('#find input'),
  count = $('.find-count');
let mode,
  state,
  index,
  revision = 0;
const commands = [
  ['Tab mới', 'new-tab', 'plus', 'Ctrl T'],
  ['Cửa sổ ẩn danh', 'private', 'lock', 'Ctrl ⇧ N'],
  ['Chế độ sáng / tối', 'theme', 'settings'],
  ['Thanh bên', 'sidebar', 'side'],
  ['Thanh dấu trang', 'bar', 'star', 'Ctrl ⇧ B'],
  ['Dấu trang', 'bookmarks', 'star', 'Ctrl D'],
  ['Lịch sử', 'history', 'reset', 'Ctrl H'],
  ['Xóa lịch sử', 'clear-history', 'reset'],
  ['Tải xuống', 'downloads', 'download', 'Ctrl J'],
  ['Cài đặt', 'appearance', 'settings'],
  ['Tìm trong trang', 'find', 'search', 'Ctrl F'],
  ['Sao chép liên kết', 'copy', 'copy'],
  ['Chụp màn hình', 'capture', 'image'],
  ['Công cụ nhà phát triển', 'devtools', 'code', 'F12']
];
const aliases = {
  'new-tab': 'new tab',
  private: 'incognito private',
  theme: 'dark mode light mode',
  'clear-history': 'clear history',
  appearance: 'settings'
};
api.onAppearance(({ settings, appearance }) => {
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.classList.toggle('private', settings.privateMode);
  root.style.setProperty('--glass-blur', appearance.glass + 'px');
});
function mark(i) {
  const n = list.children.length;
  index = i;
  hl.hidden = !n || i < 0;
  if (!n || i < 0) return query.removeAttribute('aria-activedescendant');
  index = i % n;
  const option = list.children[index];
  for (const row of list.children) row.setAttribute('aria-selected', String(row === option));
  query.setAttribute('aria-activedescendant', option.id);
  hl.style.transform = `translateY(${option.offsetTop + 6}px)`;
  option.scrollIntoView({ block: 'nearest' });
}
async function render(rows) {
  const token = ++revision;
  const q = query.value.trim().toLowerCase();
  const data = [];
  if (mode === 'palette') {
    for (const [title, action, icon, hint] of commands) {
      if (action === 'theme' && state.chromeSettings.privateMode) continue;
      if (`${title} ${action} ${aliases[action] || ''}`.toLowerCase().includes(q))
        data.push({ title, icon, hint, action });
    }
    for (const tab of state.tabs)
      if (tab.title.toLowerCase().includes(q)) {
        data.push({ title: tab.title, action: 'select-tab', value: tab.id, hint: 'Tab', icon: 'globe' });
      }
    rows = await api.action('matches', q);
    if (token !== revision) return;
  }
  for (const row of rows)
    data.push({
      title: `${row.title} · ${row.url}`,
      hint: row.kind,
      action: 'navigate',
      value: row.url,
      icon: row.kind === 'Dấu trang' ? 'star' : 'reset'
    });
  list.replaceChildren();
  data.forEach(({ title, action, icon, hint, value }, i) => {
    const row = document.createElement('li');
    row.id = `op-${i}`;
    row.className = 'u046-op';
    row.setAttribute('role', 'option');
    row.style.setProperty('--i', Math.min(i, 7));
    const symbol = document.createElement('span');
    symbol.className = 'u046-ic';
    paintIcon(symbol, icon);
    const text = document.createElement('span');
    const pos = title.toLowerCase().indexOf(q);
    if (q && pos >= 0) {
      const hit = document.createElement('mark');
      hit.textContent = title.slice(pos, pos + q.length);
      text.append(title.slice(0, pos), hit, title.slice(pos + q.length));
    } else text.textContent = title;
    row.append(symbol, text);
    if (hint) {
      const k = document.createElement('kbd');
      k.textContent = hint;
      row.append(k);
    }
    row.onpointermove = () => {
      if (index !== i) mark(i);
    };
    row.onclick = () => api.action(action, value);
    list.append(row);
  });
  mark(mode === 'palette' ? 0 : -1);
}
query.oninput = () => render();
query.onkeydown = (e) => {
  if (e.isComposing) return;
  if (e.key === 'Enter') list.children[index]?.click();
  if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
    e.preventDefault();
    mark(index + (e.key === 'ArrowUp' ? list.children.length - 1 : 1));
  }
};
api.onHighlight(mark);
function context({ x, y, id }) {
  const tab = state.tabs.find((t) => t.id === id);
  if (!tab) return api.action('hide');
  menu.replaceChildren();
  for (const [action, title] of [
    ['reload-tab', 'Tải lại'],
    ['duplicate', 'Nhân đôi'],
    ['pin', tab.pinned ? 'Bỏ ghim' : 'Ghim tab'],
    ['mute', tab.muted ? 'Bật tiếng' : 'Tắt tiếng'],
    ['others', 'Đóng các tab khác'],
    ['right', 'Đóng tab bên phải'],
    ['close', 'Đóng tab']
  ]) {
    const btn = document.createElement('button');
    btn.textContent = title;
    btn.setAttribute('role', 'menuitem');
    btn.onclick = () => (action === 'close' ? api.action('close-tab', id) : api.action('tab', { id, action }));
    menu.append(btn);
  }
  menu.style.left = Math.min(x, innerWidth - 210) + 'px';
  menu.style.top = Math.min(y, innerHeight - menu.offsetHeight - 10) + 'px';
  menu.style.transformOrigin = x > innerWidth - 210 ? 'right top' : 'left top';
  menu.classList.add('is-open');
  menu.firstChild.focus();
}
menu.onkeydown = (e) => {
  if (e.key === 'ArrowDown') (e.target.nextElementSibling || menu.firstChild).focus();
  if (e.key === 'ArrowUp') (e.target.previousElementSibling || menu.lastChild).focus();
};
const match = (action) => api.findInPage(search.value, action);
search.oninput = () => {
  count.textContent = '';
  match('start');
};
search.onkeydown = (e) => {
  if (e.key === 'Enter' && !e.isComposing) match(e.shiftKey ? 'previous' : 'next');
};
$('#find [data-icon=up]').onclick = () => match('previous');
$('#find [data-icon=down]').onclick = () => match('next');
$('#find [data-icon=close]').onclick = () => api.action('hide');
api.onFoundInPage((r) => {
  count.textContent = r.matches ? `${r.activeMatchOrdinal}/${r.matches}` : '0/0';
});
document.onpointerdown = (e) => {
  if (!e.target.closest('#menu,#palette,#find')) api.action('hide');
};
api.onLayer((data) => {
  revision++;
  ({ mode, state } = data);
  document.body.className = mode;
  menu.classList.remove('is-open');
  menu.hidden = mode !== 'menu';
  find.hidden = mode !== 'find';
  palette.hidden = !['suggest', 'palette'].includes(mode);
  if (mode === 'menu') context(data);
  if (mode === 'find') {
    count.textContent = search.value = '';
    search.focus();
  }
  if (!palette.hidden) {
    query.value = '';
    if (mode === 'palette') query.focus();
    render(data.rows);
  }
});
