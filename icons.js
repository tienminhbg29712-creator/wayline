const iconPaths = {
  lock:'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  warn:'<path d="M12 3 2 20h20L12 3Zm0 6v5m0 3v.2"/>',
  star:'<path d="m12 3 2.9 5.8 6.5 1-4.7 4.6 1.1 6.4-5.8-3-5.8 3 1.1-6.4-4.7-4.6 6.5-1Z"/>',
  side:'<rect x="3" y="4" width="18" height="16" rx="4"/><path d="M9 4v16"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  command:'<path d="M9 9V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3Z"/>',
  sound:'<path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m3-11q6 7 0 14"/>',
  mute:'<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  folder:'<path d="M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  copy:'<rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5V3H3v12h2"/>',
  edit:'<path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4"/>',
  up:'<path d="m5 15 7-7 7 7"/>',
  down:'<path d="m5 9 7 7 7-7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  back: '<path d="m13 5-7 7 7 7M6 12h14"/>',
  forward: '<path d="m11 5 7 7-7 7M18 12H4"/>',
  reload: '<path d="M20 7v5h-5M4.8 15a7.5 7.5 0 1 0 1.3-7.8L4 10"/>',
  home: '<path d="m3 10 9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m16 16 4 4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m9.7 3-.5 2.2-2 .9-2-.9-2 3.4 1.6 1.5v2.3l-1.6 1.5 2 3.4 2-.8 2 .9.5 2.2h4.6l.5-2.2 2-.9 2 .8 2-3.4-1.6-1.5v-2.3l1.6-1.5-2-3.4-2 .9-2-.9-.5-2.2z" transform="translate(0 1)"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9" r="1.3"/><path d="m4 17 5-5 3 3 3-3 5 5"/>',
  reset: '<path d="M4 11V5m0 6h6M4.6 10a7.5 7.5 0 1 1 .6 6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14.5 14.5 0 0 1 0 18 14.5 14.5 0 0 1 0-18Z"/>',
  play: '<rect x="3" y="5" width="18" height="14" rx="4"/><path d="m10 9 5 3-5 3z" fill="currentColor" stroke="none"/>',
  code: '<path d="m8 6-5 6 5 6m8-12 5 6-5 6M14 4l-4 16"/>',
  book: '<path d="M12 6a8 8 0 0 0-9-2v15a8 8 0 0 1 9 2 8 8 0 0 1 9-2V4a8 8 0 0 0-9 2Zm0 0v15"/>'
};

function paintIcon(element, name) {
  const path = iconPaths[name];
  if (!path || !Object.hasOwn(iconPaths, name)) return;
  element.innerHTML = '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>';
}

document.querySelectorAll('[data-icon]').forEach(element => paintIcon(element, element.dataset.icon));
