const appearanceBridge = window.waylineHome || window.wayline;
const wallpaperImage = document.querySelector('.wallpaper-photo');
const defaultWallpaper = wallpaperImage.getAttribute('src');
let currentAppearance = { blur: 0, dim: 28, opacity: 44, glass: 28, radius: 20 };
let appearanceProfileId = null;

function showAppearance({ appearance, wallpaper, profileId, settings } = {}) {
  if (settings) {
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.dataset.chromeColor = settings.color;
    root.classList.toggle('private', settings.privateMode);
    root.style.setProperty('--chrome-height', settings.bar ? '144px' : '110px');
    root.style.setProperty('--side', settings.sidebar ? '54px' : '0px');
    const query = document.querySelector('#home-query');
    if (query) {
      query.placeholder = `Tìm kiếm trên ${settings.engine} hoặc nhập URL`;
      query.setAttribute('aria-label', query.placeholder);
      document.querySelector('#show-bar').checked = settings.bar;
      document.querySelector('#light').checked = settings.theme === 'light';
      document.querySelector('#light').disabled = settings.privateMode;
    }
  }
  if (profileId !== undefined) appearanceProfileId = profileId;
  if (appearance) {
    currentAppearance = appearance;
    const style = document.documentElement.style;
    style.setProperty('--glass-blur', appearance.glass + 'px');
    style.setProperty('--radius', appearance.radius + 'px');
    style.setProperty('--wallpaper-blur', appearance.blur + 'px');
    style.setProperty('--wallpaper-dim', appearance.dim / 100);
    style.setProperty('--glass-opacity', appearance.opacity / 100);
    document.dispatchEvent(new Event('appearance-changed'));
  }
  if (wallpaper !== undefined) wallpaperImage.src = wallpaper || defaultWallpaper;
}

appearanceBridge.onAppearance(showAppearance);
appearanceBridge.appearance().then((value) => {
  if (value) showAppearance(value);
});
