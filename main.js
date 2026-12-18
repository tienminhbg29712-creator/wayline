const {
  app,
  BrowserWindow,
  WebContentsView,
  nativeTheme,
  session,
  dialog,
  shell,
  clipboard
} = require('electron');
const { capture, favicon } = require('./scripts/page-media');
const { randomUUID } = require('node:crypto');
const { recordDownload } = require('./scripts/downloads');
const { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const OVERLAY_FILE = path.join(__dirname, 'overlay.html');
const HOME = 'about:blank';
const SHELL_FILE = path.join(__dirname, 'index.html');
const HOME_FILE = path.join(__dirname, 'newtab.html');
const ACCOUNT_FILE = path.join(__dirname, 'account.html');
const LIBRARY_FILE = path.join(__dirname, 'library.html');
const ISOLATED = { contextIsolation: true, nodeIntegration: false, sandbox: true };
const AVATAR_COLORS = new Set(['iris', 'mint', 'rose', 'blue', 'amber']);
const MAX_PROFILE_WALLPAPER = 550 * 1024;

app.setName('Wayline');
const profile = app.commandLine.getSwitchValue('user-data-dir') || path.join(app.getPath('appData'), 'Wayline');
mkdirSync(profile, { recursive: true });
app.setPath('userData', path.resolve(profile));
app.setAppUserModelId('com.wayline.browser');

async function launch(privateMode = false) {
  const PARTITION = privateMode ? `private-${randomUUID()}` : 'persist:wayline-web';
  const internal = privateMode ? { ...ISOLATED, partition: `ui-${PARTITION}` } : ISOLATED;
  const browsing = session.fromPartition(PARTITION);
  // Bind handlers to the internal WebContents of this window only.
  const bindings = [];
  const ipcMain = {
    handle: (...args) => bindings.push(['handle', args]),
    on: (...args) => bindings.push(['on', args])
  };
  function bind(contents) {
    for (const [method, args] of bindings) contents.ipc[method](...args);
  }
  let overlay,
    layer = '',
    findRequest,
    overlayPoint;
  const closed = [];
  let window;
  let homeView;
  let accountView;
  let displayedView;
  let accountMode = 'closed';
  let accountHeight = 264;
  let mockAccount = null;
  let wallpaperRequest = 0;
  const accountWrites = new Map();
  let tabs = [];
  let activeId;
  let nextId = 1;
  let downloads = [];
  const downloadItems = new Map();

  const appearanceFile = path.join(profile, 'appearance.json');
  const wallpaperFile = path.join(profile, 'wallpaper.jpg');
  const libraryFile = path.join(profile, 'browser-library.json');
  let library = { history: [], bookmarks: [], settings: readLibrarySettings() };
  let pinnedTabs = [];
  let libraryWindow;
  let libraryTimer;
  if (!privateMode)
    try {
      const saved = JSON.parse(readFileSync(libraryFile, 'utf8'));
      if (Array.isArray(saved.pinnedTabs))
        pinnedTabs = saved.pinnedTabs.filter((t) => t?.url === HOME || webAddress(t?.url));
      downloads = (saved.downloads || []).filter((d) => d && typeof d.id === 'string').slice(0, 100);
      for (const key of ['history', 'bookmarks']) {
        if (Array.isArray(saved[key]))
          library[key] = saved[key].filter(
            (item) => webAddress(item?.url) && typeof item.title === 'string' && Number.isFinite(item.time)
          );
      }
      library.settings = readLibrarySettings(saved.settings);
    } catch {}

  function readLibrarySettings(value) {
    return {
      gap: [8, 9, 10].includes(value?.gap) ? value.gap : 9,
      engine: ['Google', 'Bing', 'DuckDuckGo'].includes(value?.engine) ? value.engine : 'Google',
      theme: !privateMode && value?.theme === 'light' ? 'light' : 'dark',
      sidebar: value?.sidebar === true,
      bar: value?.bar === true,
      privateMode,
      color: ['blue', 'violet', 'mint', 'amber'].includes(value?.color) ? value.color : 'blue',
      solid: value?.solid === true,
      homeUrl:
        typeof value?.homeUrl === 'string' && value.homeUrl.length <= 2048 ? webAddress(value.homeUrl) || '' : ''
    };
  }

  function saveLibrary() {
    if (privateMode) return;
    writeFileSync(
      libraryFile + '.tmp',
      JSON.stringify({ ...library, pinnedTabs, downloads: downloads.filter((d) => !downloadItems.has(d.id)) })
    );
    renameSync(libraryFile + '.tmp', libraryFile);
    clearTimeout(libraryTimer);
    libraryTimer = undefined;
  }

  function queueLibrarySave() {
    if (privateMode) return;
    clearTimeout(libraryTimer);
    libraryTimer = setTimeout(() => {
      try {
        saveLibrary();
      } catch (error) {
        console.warn('Wayline history:', error.message);
      }
    }, 300);
  }

  function broadcastDownloads() {
    const payload = { downloads };
    const contents = libraryWindow?.webContents;
    if (contents && !contents.isDestroyed()) contents.send('wayline:downloads-changed', payload);
  }

  function flush() {
    if (libraryTimer) {
      try {
        saveLibrary();
      } catch (error) {
        console.warn('Wayline history:', error.message);
      }
    }
    if (appearanceTimer) saveAppearance();
  }
  const appearanceDefaults = { blur: 0, dim: 28, opacity: 44, glass: 28, radius: 20 };
  let appearance = { ...appearanceDefaults };
  let wallpaper = null;
  let appearanceTimer;

  function readAppearance(value = {}) {
    const limits = { blur: [0, 32], dim: [0, 75], opacity: [15, 90], glass: [8, 44], radius: [18, 20] };
    return Object.fromEntries(
      Object.entries(limits).map(([name, [min, max]]) => {
        const number = value?.[name];
        return [
          name,
          Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : appearanceDefaults[name]
        ];
      })
    );
  }

  if (!privateMode) {
    try {
      appearance = readAppearance(JSON.parse(readFileSync(appearanceFile, 'utf8')));
    } catch {}
    try {
      wallpaper = `data:image/jpeg;base64,${readFileSync(wallpaperFile).toString('base64')}`;
    } catch {}
  }

  function saveAppearance() {
    if (privateMode) return;
    clearTimeout(appearanceTimer);
    appearanceTimer = undefined;
    try {
      writeFileSync(`${appearanceFile}.tmp`, JSON.stringify(appearance));
      renameSync(`${appearanceFile}.tmp`, appearanceFile);
    } catch (error) {
      console.warn('Wayline could not save appearance:', error.message);
    }
  }

  function appearanceState(includeWallpaper = false) {
    const value = {
      appearance: mockAccount?.appearance ?? appearance,
      profileId: mockAccount?.id ?? null,
      settings: library.settings
    };
    if (includeWallpaper) value.wallpaper = mockAccount ? mockAccount.wallpaper : wallpaper;
    return value;
  }

  function publishAppearance(includeWallpaper = false) {
    const payload = appearanceState(includeWallpaper);
    for (const contents of [
      window?.webContents,
      homeView?.webContents,
      accountView?.webContents,
      overlay?.webContents,
      libraryWindow?.webContents
    ]) {
      if (contents && !contents.isDestroyed()) contents.send('wayline:appearance-changed', payload);
    }
    layout();
  }

  function accountState() {
    return {
      profile: mockAccount && { id: mockAccount.id, name: mockAccount.name, color: mockAccount.color },
      open: accountMode === 'panel'
    };
  }

  function publishAccount() {
    const state = accountState();
    for (const contents of [window?.webContents, homeView?.webContents]) {
      if (contents && !contents.isDestroyed()) contents.send('wayline:account-changed', state);
    }
  }

  function sendAccount(channel, value) {
    const contents = accountView?.webContents;
    if (contents && !contents.isDestroyed()) contents.send(channel, value);
  }

  function showAccount(mode) {
    if (!accountView || !window || window.isDestroyed()) return;
    const wasOpen = accountMode === 'panel';
    if (mode !== accountMode) accountHeight = mode === 'toast' ? 88 : 264;
    accountMode = mode;
    if (mode === 'closed') window.contentView.removeChildView(accountView);
    else window.contentView.addChildView(accountView);
    layout();
    if (mode === 'panel') accountView.webContents.focus();
    if (wasOpen !== (mode === 'panel')) publishAccount();
  }

  function dismissAccount(_event, mouse) {
    if (accountMode === 'panel' && (!mouse || mouse.type === 'mouseDown')) {
      sendAccount('wayline:account-dismiss');
    }
  }

  function writeProfileWallpaper(change) {
    return new Promise((resolve) => {
      const request = ++wallpaperRequest;
      const timer = setTimeout(() => {
        accountWrites.delete(request);
        resolve(false);
      }, 3000);
      accountWrites.set(request, (saved) => {
        clearTimeout(timer);
        accountWrites.delete(request);
        resolve(saved);
      });
      sendAccount('wayline:account-save-theme', { ...change, request });
    });
  }

  function bookmarks() {
    return mockAccount?.bookmarks ?? library.bookmarks;
  }
  async function setBookmarks(next) {
    const owner = mockAccount;
    if (owner) {
      if (!(await writeProfileWallpaper({ id: owner.id, bookmarks: next })) || owner !== mockAccount) return false;
      owner.bookmarks = next;
    } else {
      library.bookmarks = next;
      saveLibrary();
    }
    update();
    libraryWindow?.webContents.send('wayline:library-section', 'bookmarks');
    return true;
  }
  function notify(message) {
    if (accountMode === 'panel') return;
    showAccount('toast');
    sendAccount('wayline:notify', message);
  }
  async function bookmark(toggle) {
    const tab = activeTab();
    if (!webAddress(tab?.url) || tab.error) return false;
    const list = bookmarks().filter((b) => b.url !== tab.url);
    const remove = toggle && list.length !== bookmarks().length;
    if (!remove) list.unshift({ url: tab.url, title: tab.title, favicon: tab.favicon, time: Date.now() });
    const ok = await setBookmarks(list);
    notify(!ok ? 'Không thể lưu dấu trang' : remove ? 'Đã bỏ dấu trang' : 'Đã lưu dấu trang');
    return ok;
  }
  function settings(changes) {
    library.settings = readLibrarySettings({ ...library.settings, ...changes });
    queueLibrarySave();
    publishAppearance();
    update();
  }

  function webAddress(value) {
    try {
      const url = new URL(value);
      if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) {
        return url.href;
      }
    } catch {
      // Text that is not a URL can still be a search query.
    }
    return null;
  }

  function destination(input) {
    if (typeof input !== 'string' || input.length > 4096) return null;
    const value = input.trim();
    if (!value) return null;
    if (value === HOME) return HOME;
    if (/^https?:/i.test(value)) return webAddress(value);

    if (!/\s/.test(value)) {
      const authority = value.split(/[/?#]/, 1)[0];
      const isHost = /^(?:localhost|\[[\da-f:]+\]|[\p{L}\d-]+(?:\.[\p{L}\d-]+)+)\.?(:\d+)?$/iu.test(authority);
      if (isHost) return webAddress(`https://${value}`);
      if (/^[a-z][a-z\d+.-]*:/i.test(value)) return null;
    }

    const search = new URL(
      {
        Google: 'https://www.google.com/search',
        DuckDuckGo: 'https://duckduckgo.com/',
        Bing: 'https://www.bing.com/search'
      }[library.settings.engine]
    );
    search.searchParams.set('q', value);
    return search.href;
  }

  function activeTab() {
    return tabs.find((tab) => tab.id === activeId);
  }

  function snapshot() {
    const tab = activeTab();
    const contents = tab?.view?.webContents;
    const history = contents?.navigationHistory;
    const address = tab?.pending || tab?.url || HOME;
    return {
      tabs: tabs.map(({ id, title, pinned, muted, audible, favicon, pending, view }) => ({
        id,
        title,
        pinned,
        muted,
        audible,
        favicon,
        busy: Boolean(pending || view?.webContents.isLoading())
      })),
      bookmarks: library.settings.bar ? bookmarks() : [],
      starred: bookmarks().some((b) => b.url === tab?.url),
      secure: !tab?.pending && !tab?.error && tab?.url.startsWith('https:'),
      zoom: Math.round((contents?.getZoomFactor() || 1) * 100),
      activeId,
      url: address === HOME ? '' : address,
      canGoBack: Boolean(history?.canGoBack()),
      canGoForward: Boolean(history?.canGoForward()),
      loading: Boolean(tab?.pending || contents?.isLoading()),
      maximized: Boolean(window?.isMaximized()),
      showWebFrame: Boolean(displayedView && displayedView !== homeView),
      chromeSettings: library.settings,
      error: tab?.error || ''
    };
  }

  function chromeHeight() {
    return 110 + (library.settings.bar ? 34 : 0);
  }
  function layout() {
    if (!window || window.isDestroyed()) return;
    const { width, height } = window.getContentBounds();
    const topEdge = chromeHeight();
    const side = library.settings.sidebar ? 54 : 0;
    if (displayedView === homeView) {
      homeView?.setBounds({ x: side, y: topEdge, width: width - side, height: Math.max(0, height - topEdge) });
    } else if (displayedView) {
      const y = topEdge;
      displayedView.setBorderRadius(appearanceState().appearance.radius);
      displayedView.setBounds({
        x: side + library.settings.gap,
        y,
        width: Math.max(0, width - side - library.settings.gap * 2),
        height: Math.max(0, height - y - library.settings.gap)
      });
    }
    if (accountView && accountMode !== 'closed') {
      const top = 98;
      const overlayWidth = Math.min(368, width - 8);
      const overlayHeight = Math.max(0, Math.min(accountHeight, height - top - 8));
      accountView.setBounds({
        x: width - overlayWidth - 4,
        y: accountMode === 'toast' ? height - overlayHeight - 8 : top,
        width: overlayWidth,
        height: overlayHeight
      });
    }
    if (layer) {
      const w = Math.min(width - 16, layer === 'find' ? 420 : 680);
      overlay.setBounds(
        layer === 'find'
          ? { x: width - w - 8, y: topEdge, width: w, height: 68 }
          : layer === 'suggest'
            ? {
                x: Math.round((width - w) / 2),
                y: 94,
                width: w,
                height: Math.min(height - 94, 24 + overlayPoint.count * 46)
              }
            : { x: 0, y: 0, width, height }
      );
    }
  }

  function hideLayer(focus = false) {
    if (!layer) return;
    if (layer === 'find' && displayedView && !displayedView.webContents.isDestroyed()) {
      displayedView.webContents.stopFindInPage('clearSelection');
      findRequest = null;
    }
    window.contentView.removeChildView(overlay);
    layer = '';
    if (focus) displayedView?.webContents.focus();
  }
  function showLayer(mode, data = {}) {
    if (mode === 'find' && (!displayedView || displayedView === homeView)) return;
    dismissAccount();
    if (layer !== mode) hideLayer();
    layer = mode;
    overlayPoint = data;
    window.contentView.addChildView(overlay);
    layout();
    overlay.webContents.send('wayline:layer', { mode, ...data, state: snapshot() });
    if (mode !== 'suggest') overlay.webContents.focus();
  }
  function matches(query) {
    const q = query.trim().toLowerCase();
    const seen = new Set();
    const rows = [];
    for (const [kind, entries] of [
      ['Dấu trang', bookmarks()],
      ['Lịch sử', library.history]
    ]) {
      for (const { title, url } of entries) {
        if (seen.has(url) || !`${title} ${url}`.toLowerCase().includes(q)) continue;
        seen.add(url);
        rows.push({ title, url, kind });
        if (rows.length === 12) return rows;
      }
    }
    return rows;
  }

  function update() {
    if (!window || window.isDestroyed()) return;
    const pins = tabs.filter((t) => t.pinned).map((t) => ({ url: t.url, muted: t.muted }));
    if (tabs.length && JSON.stringify(pins) !== JSON.stringify(pinnedTabs)) {
      pinnedTabs = pins;
      queueLibrarySave();
    }
    const tab = activeTab();
    const view = !tab || tab.error ? null : tab.url === HOME ? homeView : tab.view;
    if (view !== displayedView) {
      hideLayer();
      if (displayedView) window.contentView.removeChildView(displayedView);
      displayedView = view;
      if (displayedView) window.contentView.addChildView(displayedView);
      if (accountMode !== 'closed') window.contentView.addChildView(accountView);
    }
    layout();
    window.setTitle(tab?.title ? `${tab.title} · Wayline` : 'Wayline');
    window.webContents.send('wayline:state-changed', snapshot());
  }

  function focusAddress() {
    hideLayer();
    dismissAccount();
    window.webContents.focus();
    window.webContents.send('wayline:focus-address');
  }

  function shortcut(event, input) {
    if (input.type !== 'keyDown' || input.alt) return;
    const key = input.key.toLowerCase();
    const control = (input.control || input.meta) && !input.shift;
    let command;
    if (control && key === 't') command = () => openTab();
    if (control && key === 'w') command = () => closeTab(activeId);
    if (control && key === 'l') command = focusAddress;
    if (control && key === 'h') command = () => openLibrary('history');
    if (control && key === 'd') command = () => openLibrary('bookmarks');
    if ((control && key === 'r') || (key === 'f5' && !input.control && !input.meta)) command = reload;
    const shift = input.control && input.shift;
    if (control && key === 'f') command = () => showLayer('find');
    if (control && key === 'k') command = () => (layer === 'palette' ? hideLayer(true) : showLayer('palette'));
    if (control && key === 'j') command = () => openLibrary('downloads');
    if (shift && key === 't')
      command = () => {
        if (closed.length) openTabFrom(closed.pop());
      };
    if (shift && key === 'b') command = () => settings({ bar: !library.settings.bar });
    if (shift && key === 'n') command = () => launch(true);
    if ((shift && key === 'i') || key === 'f12') command = devtools;
    if (input.control && key === 'tab')
      command = () =>
        switchTab(tabs[(tabs.indexOf(activeTab()) + (input.shift ? -1 : 1) + tabs.length) % tabs.length].id);
    if (control && /^[1-9]$/.test(key))
      command = () => switchTab((key === '9' ? tabs.at(-1) : tabs[Number(key) - 1])?.id);
    if (input.control && ['+', '=', '-', '0'].includes(key)) command = () => zoom(key);
    if (key === 'escape' && layer && layer !== 'suggest') command = () => hideLayer(true);
    if (command) {
      event.preventDefault();
      if (!input.isAutoRepeat) command();
    }
  }

  function devtools() {
    if (displayedView && displayedView !== homeView) displayedView.webContents.toggleDevTools();
  }
  function zoom(key) {
    const contents = activeTab()?.view?.webContents;
    if (!contents || displayedView === homeView) return;
    const factor = contents.getZoomFactor();
    contents.setZoomFactor(key === '0' ? 1 : Math.min(3, Math.max(0.3, factor + (key === '-' ? -0.1 : 0.1))));
    update();
  }

  function protectLocal(contents) {
    bind(contents);
    contents.on('will-frame-navigate', (event) => event.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('before-input-event', shortcut);
  }

  function makePage(tab) {
    const view = new WebContentsView({ webPreferences: { ...ISOLATED, partition: PARTITION } });
    view.setBorderRadius(appearanceState().appearance.radius);
    const { webContents: contents } = view;
    const attached = () => tabs.includes(tab);

    contents.on('before-input-event', shortcut);
    contents.on('before-mouse-event', dismissAccount);
    contents.on('before-mouse-event', (_, mouse) => {
      if (mouse.type === 'mouseDown' && layer === 'suggest') hideLayer();
    });
    contents.on('audio-state-changed', ({ audible }) => {
      if (attached()) {
        tab.audible = audible ?? contents.isCurrentlyAudible();
        update();
      }
    });
    contents.on('page-favicon-updated', async (_, icons) => {
      const page = tab.url;
      const icon = await favicon(
        browsing,
        icons.filter((i) => webAddress(i)),
        page
      );
      if (!icon || !attached() || tab.url !== page) return;
      tab.favicon = icon;
      const entry = library.history.find((h) => h.url === page);
      if (entry) {
        entry.favicon = icon;
        queueLibrarySave();
      }
      update();
    });
    const blockUnsupported = (event) => {
      if (event.isMainFrame && event.url !== HOME && !webAddress(event.url)) event.preventDefault();
    };
    contents.on('will-frame-navigate', blockUnsupported);
    contents.on('will-redirect', blockUnsupported);
    contents.setWindowOpenHandler(({ url }) => {
      const address = url === HOME ? HOME : webAddress(url);
      if (address)
        setImmediate(() => {
          if (attached() && window && !window.isDestroyed()) openTab(address);
        });
      return { action: 'deny' };
    });

    function starting({ url, isMainFrame, isSameDocument }) {
      if (!attached() || !isMainFrame || isSameDocument || (url !== HOME && !webAddress(url))) return;
      tab.pending = url;
      tab.error = '';
      update();
    }

    function committed(url) {
      if (!attached() || (url !== HOME && !webAddress(url))) return;
      if (tab.id === activeId) hideLayer();
      if (new URL(tab.url).origin !== new URL(url).origin) tab.favicon = '';
      tab.url = url;
      tab.pending = '';
      tab.error = '';
      tab.title = url === HOME ? 'Tab mới' : contents.getTitle() || new URL(url).hostname;
      if (!privateMode && webAddress(url)) {
        const today = new Date().setHours(0, 0, 0, 0);
        library.history = [
          { url, title: tab.title, favicon: tab.favicon, time: Date.now() },
          ...library.history.filter((item) => item.url !== url || item.time < today)
        ].slice(0, 5000);
        queueLibrarySave();
      }
      update();
    }

    contents.on('did-start-navigation', starting);
    contents.on('did-redirect-navigation', starting);
    contents.on('did-navigate', (_event, url) => committed(url));
    contents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (isMainFrame) committed(url);
    });
    contents.on('page-title-updated', (_event, title) => {
      if (attached() && tab.url !== HOME && !tab.error) {
        tab.title = title || new URL(tab.url).hostname;
        const entry = library.history.find((item) => item.url === tab.url);
        if (entry) {
          entry.title = tab.title;
          queueLibrarySave();
        }
        update();
      }
    });
    contents.on('did-start-loading', () => {
      if (attached()) update();
    });
    contents.on('did-stop-loading', () => {
      if (!attached()) return;
      tab.pending = '';
      update();
    });
    contents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
      if (!attached() || !isMainFrame || code === -3 || !webAddress(url)) return;
      if (tab.pending && tab.pending !== url) return;
      tab.pending = '';
      tab.url = url;
      tab.title = new URL(url).hostname;
      tab.error = description;
      update();
    });
    contents.on('found-in-page', (_event, result) => {
      if (attached() && tab.id === activeId && layer === 'find' && result.requestId === findRequest) {
        overlay.webContents.send('wayline:found-in-page', result);
      }
    });
    contents.on('render-process-gone', () => {
      if (!attached()) return;
      tab.url = tab.pending || tab.url;
      tab.pending = '';
      tab.error = 'Tiến trình hiển thị của tab đã dừng.';
      update();
    });
    return view;
  }

  function navigate(tab, address) {
    if (!tab || !address || (address === HOME && !tab.view)) return;
    if (!tab.view) tab.view = makePage(tab);
    tab.view.webContents.setAudioMuted(Boolean(tab.muted));
    tab.pending = address;
    tab.error = '';
    update();
    // Navigation errors are rendered by the main-frame did-fail-load handler.
    void tab.view.webContents.loadURL(address).catch(() => {});
  }

  function openTabFrom({ url, pinned, muted, index }) {
    openTab(url, { pinned, muted, index });
  }
  function openTab(address = HOME, { pinned = false, muted = false, index = tabs.length } = {}) {
    hideLayer();
    const tab = { id: nextId++, title: 'Tab mới', url: HOME, pending: '', error: '', view: null, pinned, muted };
    const edge = tabs.filter((t) => t.pinned).length;
    tabs.splice(pinned ? Math.min(edge, index) : Math.max(edge, index), 0, tab);
    activeId = tab.id;
    update();
    if (address === HOME) focusAddress();
    else navigate(tab, address);
  }

  function switchTab(id) {
    if (!tabs.some((tab) => tab.id === id)) return;
    hideLayer();
    activeId = id;
    update();
    displayedView?.webContents.focus();
  }

  function closeTab(id) {
    const index = tabs.findIndex((tab) => tab.id === id);
    if (index < 0) return;
    const [tab] = tabs.splice(index, 1);
    closed.push({ url: tab.pending || tab.url, pinned: tab.pinned, muted: tab.muted, index });
    if (closed.length > 30) closed.shift();
    if (!tabs.length) openTab();
    else if (id === activeId) switchTab(tabs[Math.min(index, tabs.length - 1)].id);
    else update();
    const contents = tab.view?.webContents;
    if (contents && !contents.isDestroyed()) contents.close();
  }

  function reload(tab = activeTab()) {
    if (tab?.error || tab?.pending) navigate(tab, tab.pending || tab.url);
    else if (tab?.url === HOME) homeView.webContents.reload();
    else tab?.view?.webContents.reload();
  }

  function traverseHistory(backward) {
    const history = activeTab()?.view?.webContents.navigationHistory;
    if (backward && history?.canGoBack()) history.goBack();
    if (!backward && history?.canGoForward()) history.goForward();
  }

  function trusted(event, contents, file, allowQuery = false) {
    const frameUrl = event.senderFrame?.url;
    return (
      contents &&
      !contents.isDestroyed() &&
      event.sender === contents &&
      event.senderFrame === contents.mainFrame &&
      (allowQuery ? frameUrl?.split('?')[0] : frameUrl) === pathToFileURL(file).href
    );
  }

  ipcMain.handle('wayline:appearance', (event) => {
    if (trusted(event, window?.webContents, SHELL_FILE) || trusted(event, homeView?.webContents, HOME_FILE)) {
      return appearanceState(true);
    }
    return null;
  });

  ipcMain.handle('wayline:appearance-update', (event, settings, profileId = null) => {
    if (!trusted(event, homeView?.webContents, HOME_FILE) || profileId !== (mockAccount?.id ?? null)) return false;
    if (mockAccount) {
      mockAccount.appearance = readAppearance(settings);
      sendAccount('wayline:account-save-theme', { id: profileId, appearance: mockAccount.appearance });
      publishAppearance();
      return true;
    }
    appearance = readAppearance(settings);
    publishAppearance();
    clearTimeout(appearanceTimer);
    appearanceTimer = setTimeout(saveAppearance, 180);
    return true;
  });

  ipcMain.handle('wayline:wallpaper-update', async (event, bytes, profileId = null) => {
    if (!trusted(event, homeView?.webContents, HOME_FILE) || profileId !== (mockAccount?.id ?? null)) return false;
    try {
      if (bytes !== null) {
        const limit = mockAccount ? MAX_PROFILE_WALLPAPER : 8 * 1024 * 1024;
        if (
          !(bytes instanceof Uint8Array) ||
          bytes.length < 4 ||
          bytes.length > limit ||
          bytes[0] !== 255 ||
          bytes[1] !== 216 ||
          bytes.at(-2) !== 255 ||
          bytes.at(-1) !== 217
        )
          return false;
      }
      if (mockAccount) {
        const change = {
          id: profileId,
          wallpaper: bytes === null ? null : 'data:image/jpeg;base64,' + Buffer.from(bytes).toString('base64')
        };
        if (bytes === null) change.appearance = { ...appearanceDefaults };
        if (!(await writeProfileWallpaper(change)) || mockAccount?.id !== profileId) return false;
        mockAccount.wallpaper = change.wallpaper;
        if (change.appearance) mockAccount.appearance = change.appearance;
        publishAppearance(true);
        return true;
      }
      if (privateMode) {
        wallpaper = bytes ? 'data:image/jpeg;base64,' + Buffer.from(bytes).toString('base64') : null;
        if (!bytes) appearance = { ...appearanceDefaults };
      } else if (bytes === null) {
        rmSync(wallpaperFile, { force: true });
        wallpaper = null;
        appearance = { ...appearanceDefaults };
        saveAppearance();
      } else {
        const image = Buffer.from(bytes);
        writeFileSync(`${wallpaperFile}.tmp`, image);
        renameSync(`${wallpaperFile}.tmp`, wallpaperFile);
        wallpaper = `data:image/jpeg;base64,${image.toString('base64')}`;
      }
      publishAppearance(true);
      return true;
    } catch (error) {
      console.warn('Wayline could not save wallpaper:', error.message);
      return false;
    }
  });

  ipcMain.handle('wayline:account-state', (event) => {
    if (trusted(event, window?.webContents, SHELL_FILE) || trusted(event, homeView?.webContents, HOME_FILE))
      return accountState();
    return null;
  });

  ipcMain.handle('wayline:account-sync', (event, profile) => {
    if (!trusted(event, accountView?.webContents, ACCOUNT_FILE)) return false;
    if (profile === null) mockAccount = null;
    else {
      if (
        typeof profile?.id !== 'string' ||
        !/^[a-z0-9][a-z0-9.+_-]{0,62}@gmail\.com$/.test(profile.id) ||
        typeof profile.name !== 'string' ||
        !profile.name.trim() ||
        profile.name.length > 64 ||
        !AVATAR_COLORS.has(profile.color)
      )
        return false;
      const photo =
        typeof profile.wallpaper === 'string' &&
        profile.wallpaper.length <= Math.ceil(MAX_PROFILE_WALLPAPER / 3) * 4 + 23 &&
        /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+={0,2}$/.test(profile.wallpaper)
          ? profile.wallpaper
          : null;
      mockAccount = {
        id: profile.id,
        name: profile.name.trim(),
        color: profile.color,
        appearance: readAppearance(profile.appearance),
        wallpaper: photo
      };
      mockAccount.bookmarks = Array.isArray(profile.bookmarks)
        ? profile.bookmarks.filter(
            (b) => webAddress(b?.url) && typeof b.title === 'string' && Number.isFinite(b.time)
          )
        : [];
    }
    publishAppearance(true);
    publishAccount();
    update();
    libraryWindow?.webContents.send('wayline:library-section', 'bookmarks');
    return true;
  });

  ipcMain.on('wayline:account-theme-saved', (event, request, saved) => {
    if (trusted(event, accountView?.webContents, ACCOUNT_FILE)) accountWrites.get(request)?.(saved === true);
  });

  ipcMain.on('wayline:account-size', (event, height) => {
    if (!trusted(event, accountView?.webContents, ACCOUNT_FILE) || !Number.isFinite(height)) return;
    const next = Math.min(530, Math.max(72, Math.ceil(height)));
    if (next === accountHeight) return;
    accountHeight = next;
    layout();
  });

  ipcMain.on('wayline:account-present', (event, mode, fromMode, returnFocus) => {
    if (
      !trusted(event, accountView?.webContents, ACCOUNT_FILE) ||
      fromMode !== accountMode ||
      !['toast', 'closed'].includes(mode)
    )
      return;
    if (returnFocus === true && accountMode === 'panel' && window && !window.isDestroyed()) {
      window.webContents.focus();
      window.webContents.send('wayline:focus-account');
    } else if (mode === 'closed' && accountMode === 'toast' && accountView.webContents.isFocused()) {
      window?.webContents.focus();
    }
    showAccount(mode);
  });

  ipcMain.on('wayline:account-settings', (event) => {
    if (!trusted(event, accountView?.webContents, ACCOUNT_FILE) || !mockAccount) return;
    showAccount('closed');
    if (displayedView !== homeView) openTab();
    homeView.webContents.focus();
    homeView.webContents.send('wayline:open-wallpaper-settings');
  });

  ipcMain.handle('wayline:state', (event) =>
    trusted(event, window?.webContents, SHELL_FILE) ? snapshot() : null
  );

  async function openLibrary(section = 'history') {
    hideLayer();
    if (libraryWindow && !libraryWindow.isDestroyed()) {
      libraryWindow.focus();
      libraryWindow.webContents.send('wayline:library-section', section);
      return;
    }
    const popup = new BrowserWindow({
      parent: window,
      width: 720,
      height: 650,
      minWidth: 400,
      minHeight: 360,
      title: 'Thư viện Wayline',
      autoHideMenuBar: true,
      show: false,
      backgroundColor: '#101521',
      webPreferences: { ...internal, preload: path.join(__dirname, 'library-preload.js') }
    });
    libraryWindow = popup;
    bind(popup.webContents);
    popup.setMenu(null);
    popup.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    popup.webContents.on('will-frame-navigate', (event) => event.preventDefault());
    popup.on('closed', () => {
      libraryWindow = undefined;
    });
    try {
      await popup.loadFile(LIBRARY_FILE, { query: { section } });
      if (!popup.isDestroyed()) popup.show();
    } catch {
      if (!popup.isDestroyed()) popup.close();
    }
  }

  ipcMain.handle('wayline:library', async (event, action, value) => {
    if (!trusted(event, libraryWindow?.webContents, LIBRARY_FILE, true)) return null;
    const tab = activeTab();
    if (action === 'read')
      return {
        ...library,
        appearance: appearanceState().appearance,
        bookmarks: bookmarks(),
        current: tab && webAddress(tab.url) ? { url: tab.url, title: tab.title } : null,
        downloads
      };
    if (action === 'cache-size') return browsing.getCacheSize();
    if (action === 'clear-cache') {
      await browsing.clearCache();
      return true;
    }
    if (action === 'download-open') {
      const d = downloads.find((item) => item.id === value && item.state === 'completed');
      if (!d?.savedPath || !path.isAbsolute(d.savedPath)) return false;
      return !(await shell.openPath(d.savedPath));
    }
    if (action === 'download-cancel') {
      const item = downloadItems.get(value);
      if (item) {
        item.cancel();
        return true;
      }
      return false;
    }
    if (action === 'download-open-folder') {
      const download = downloads.find((d) => d.id === value);
      if (download?.state === 'completed' && download.savedPath) {
        void shell.showItemInFolder(download.savedPath);
        return true;
      }
      return false;
    }
    if (action === 'download-remove') {
      if (downloadItems.has(value)) return false;
      downloads = downloads.filter((d) => d.id !== value);
      downloadItems.delete(value);
      broadcastDownloads();
      queueLibrarySave();
      return true;
    }
    if (action === 'clear-sites') await browsing.clearStorageData();
    else if (action === 'visit' && webAddress(value)) {
      openTab(webAddress(value));
      libraryWindow?.close();
    } else {
      if (action === 'clear-history') {
        library.history = [];
        closed.length = 0;
      } else if (action === 'remove-history')
        library.history = library.history.filter((item) => item.url !== value?.url || item.time !== value?.time);
      else if (action === 'remove-bookmark') return setBookmarks(bookmarks().filter((item) => item.url !== value));
      else if (action === 'bookmark') return bookmark(false);
      else if (action === 'settings') {
        if (value.homeUrl && !webAddress(value.homeUrl)) return false;
        settings(value);
        return true;
      } else return false;
      saveLibrary();
    }
    return true;
  });

  function tabAction({ action, id, target }) {
    const tab = tabs.find((t) => t.id === id);
    if (!tab) return false;
    const index = tabs.indexOf(tab);
    switch (action) {
      case 'duplicate':
        openTabFrom({ ...tab, url: tab.pending || tab.url, index: index + 1 });
        break;
      case 'pin':
        tabs.splice(index, 1);
        tab.pinned = !tab.pinned;
        tabs.splice(tabs.filter((t) => t.pinned).length, 0, tab);
        break;
      case 'move': {
        const to = tabs.findIndex((t) => t.id === target && t.pinned === tab.pinned);
        if (to >= 0) tabs.splice(to, 0, ...tabs.splice(index, 1));
        break;
      }
      case 'mute':
        tab.muted = !tab.muted;
        tab.view?.webContents.setAudioMuted(tab.muted);
        break;
      case 'reload-tab':
        reload(tab);
        break;
      case 'others':
      case 'right':
        tabs
          .filter((t, i) => t !== tab && (action === 'others' || i > index))
          .reverse()
          .forEach((t) => closeTab(t.id));
        break;
      default:
        return false;
    }
    update();
    return true;
  }

  ipcMain.handle('wayline:action', async (event, action, value) => {
    const fromOverlay = trusted(event, overlay?.webContents, OVERLAY_FILE);
    if (!fromOverlay && !trusted(event, window?.webContents, SHELL_FILE)) return false;
    if (fromOverlay && action !== 'matches') hideLayer(true);
    switch (action) {
      case 'hide':
        hideLayer();
        break;
      case 'matches':
        return matches(String(value).slice(0, 4096));
      case 'suggest': {
        const rows = matches(String(value)).slice(0, 6);
        if (rows.length && value) showLayer('suggest', { rows, count: rows.length });
        else hideLayer();
        return rows;
      }
      case 'highlight':
        overlay.webContents.send('wayline:highlight', value);
        break;
      case 'context':
        showLayer('menu', value);
        break;
      case 'palette':
        showLayer('palette');
        break;
      case 'find':
        showLayer('find');
        break;
      case 'private':
        await launch(true);
        break;
      case 'theme':
        settings({ theme: library.settings.theme === 'dark' ? 'light' : 'dark' });
        break;
      case 'sidebar':
        settings({ sidebar: !library.settings.sidebar });
        break;
      case 'bar':
        settings({ bar: !library.settings.bar });
        break;
      case 'star':
        return bookmark(true);
      case 'copy':
        if (webAddress(activeTab()?.url)) {
          clipboard.writeText(activeTab().url);
          notify('Đã sao chép liên kết');
        }
        break;
      case 'reset-zoom':
        zoom('0');
        break;
      case 'devtools':
        devtools();
        break;
      case 'capture': {
        if (!displayedView) return false;
        try {
          if (await capture(window, displayedView.webContents)) notify('Đã lưu ảnh chụp');
        } catch {
          if (window) notify('Không thể lưu ảnh chụp');
        }
        break;
      }
      case 'history':
      case 'bookmarks':
      case 'downloads':
      case 'appearance':
      case 'clear-history':
        void openLibrary(action);
        break;
      case 'tab':
        return tabAction(value);
      case 'library':
        void openLibrary();
        break;
      case 'account':
        if (accountMode === 'panel') dismissAccount();
        else {
          showAccount('panel');
          sendAccount('wayline:account-open');
        }
        break;
      case 'dismiss-account':
        dismissAccount();
        break;
      case 'new-tab':
        openTab();
        break;
      case 'select-tab':
        switchTab(value);
        break;
      case 'close-tab':
        closeTab(value);
        break;
      case 'navigate': {
        hideLayer();
        const route = /^wayline:\/\/(history|bookmarks|downloads|settings)\/?$/i.exec(value);
        if (route) {
          const section = route[1].toLowerCase();
          void openLibrary(section === 'settings' ? 'appearance' : section);
          break;
        }
        const address = destination(value);
        if (!address) return false;
        navigate(activeTab(), address);
        break;
      }
      case 'home': {
        const address = library.settings.homeUrl || HOME;
        navigate(activeTab(), address);
        break;
      }
      case 'back':
        traverseHistory(true);
        break;
      case 'forward':
        traverseHistory(false);
        break;
      case 'reload':
        reload();
        break;
      case 'stop': {
        const tab = activeTab();
        if (tab?.view) {
          tab.pending = '';
          tab.view.webContents.stop();
          update();
        }
        break;
      }
      case 'minimize':
        window.minimize();
        break;
      case 'maximize':
        window.isMaximized() ? window.unmaximize() : window.maximize();
        break;
      case 'close-window':
        window.close();
        break;
      default:
        return false;
    }
    return true;
  });

  ipcMain.handle('wayline:home-submit', (event, value) => {
    if (displayedView !== homeView || !trusted(event, homeView?.webContents, HOME_FILE)) return false;
    const address = destination(value);
    if (!address) return false;
    navigate(activeTab(), address);
    return true;
  });

  ipcMain.handle('wayline:customize', (event, key) => {
    if (!trusted(event, homeView?.webContents, HOME_FILE)) return;
    if (key === 'theme') settings({ theme: library.settings.theme === 'dark' ? 'light' : 'dark' });
    if (key === 'bar') settings({ bar: !library.settings.bar });
  });
  ipcMain.handle('wayline:find-in-page', (event, { text, action }) => {
    if (
      !trusted(event, overlay?.webContents, OVERLAY_FILE) ||
      layer !== 'find' ||
      typeof text !== 'string' ||
      text.length > 4096
    )
      return false;
    const tab = activeTab();
    if (!tab?.view) return false;
    if (action === 'stop' || !text) {
      findRequest = null;
      tab.view.webContents.stopFindInPage('clearSelection');
      return true;
    }
    findRequest = tab.view.webContents.findInPage(text, {
      forward: action !== 'previous',
      findNext: action === 'start'
    });
    return true;
  });

  async function createWindow() {
    const restore = pinnedTabs;
    window = new BrowserWindow({
      width: 1240,
      height: 820,
      minWidth: 560,
      minHeight: 420,
      show: false,
      frame: false,
      backgroundColor: '#101421',
      title: 'Wayline',
      webPreferences: { ...internal, preload: path.join(__dirname, 'preload.js') }
    });
    window.setMenu(null);
    protectLocal(window.webContents);
    window.on('resize', layout);
    window.on('maximize', update);
    window.on('unmaximize', update);
    window.on('closed', () => {
      flush();
      browsing.removeListener('will-download', onDownload);
      overlay.webContents.close();
      for (const item of downloadItems.values()) item.cancel();
      if (privateMode) {
        void browsing.clearStorageData();
        void browsing.clearCache();
        void session.fromPartition(internal.partition).clearStorageData();
      }
      const oldTabs = tabs;
      tabs = [];
      activeId = undefined;
      window = undefined;
      displayedView = undefined;
      for (const tab of oldTabs) {
        const contents = tab.view?.webContents;
        if (contents && !contents.isDestroyed()) contents.close();
      }
      if (!homeView?.webContents.isDestroyed()) homeView?.webContents.close();
      homeView = undefined;
      if (accountView && !accountView.webContents.isDestroyed()) accountView.webContents.close();
      accountView = undefined;
      accountMode = 'closed';
      mockAccount = null;
      for (const complete of accountWrites.values()) complete(false);
    });

    overlay = new WebContentsView({
      webPreferences: { ...internal, preload: path.join(__dirname, 'preload.js') }
    });
    overlay.setBackgroundColor('#00000000');
    protectLocal(overlay.webContents);
    homeView = new WebContentsView({
      webPreferences: { ...internal, preload: path.join(__dirname, 'home-preload.js') }
    });
    homeView.setBackgroundColor('#101421');
    protectLocal(homeView.webContents);
    homeView.webContents.on('before-mouse-event', dismissAccount);
    homeView.webContents.on('before-mouse-event', (_, mouse) => {
      if (mouse.type === 'mouseDown' && layer === 'suggest') hideLayer();
    });
    accountView = new WebContentsView({
      webPreferences: { ...internal, preload: path.join(__dirname, 'account-preload.js') }
    });
    accountView.setBackgroundColor('#00000000');
    protectLocal(accountView.webContents);
    await Promise.all([
      window.loadFile(SHELL_FILE),
      homeView.webContents.loadFile(HOME_FILE),
      accountView.webContents.loadFile(ACCOUNT_FILE),
      overlay.webContents.loadFile(OVERLAY_FILE)
    ]);
    publishAppearance(true);
    for (const pin of restore) openTab(pin.url, { pinned: true, muted: pin.muted === true });
    openTab();
    window.show();
  }

  function onDownload(event, item) {
    const defaultPath = path.join(app.getPath('downloads'), path.basename(item.getFilename() || 'download'));
    const result = dialog.showSaveDialogSync(window, {
      defaultPath,
      title: 'Lưu tệp'
    });
    if (!result) {
      event.preventDefault();
      return;
    }
    item.setSavePath(result);

    const download = recordDownload(item, result, webAddress(item.getURL()), broadcastDownloads, () => {
      downloadItems.delete(download.id);
      downloads = downloads.filter((d, i) => i < 100 || downloadItems.has(d.id));
      queueLibrarySave();
      if (download.state === 'completed' && window) notify('Đã tải ' + download.filename);
      broadcastDownloads();
    });
    downloads.unshift(download);
    downloadItems.set(download.id, item);
    broadcastDownloads();
  }
  browsing.setPermissionCheckHandler(() => false);
  browsing.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  browsing.on('will-download', onDownload);
  await createWindow();
}
app
  .whenReady()
  .then(async () => {
    nativeTheme.themeSource = 'dark';
    await launch();
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) void launch();
    });
  })
  .catch((error) => {
    console.error('Wayline could not start:', error);
    app.exit(1);
  });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
