const { dialog, nativeImage } = require('electron');
const { writeFile } = require('node:fs/promises');

async function capture(window, contents) {
  // Native capturePage may return a stale frame for rounded WebContentsViews on Windows.
  const client = contents.debugger;
  const owned = !client.isAttached();
  let png;
  try {
    if (owned) client.attach();
    const result = await client.sendCommand('Page.captureScreenshot', { format: 'png', fromSurface: true });
    png = Buffer.from(result.data, 'base64');
  } catch {
    png = (await contents.capturePage()).toPNG();
  } finally {
    if (owned && !contents.isDestroyed() && client.isAttached()) client.detach();
  }
  if (!png.length || window.isDestroyed()) return false;
  const { filePath } = await dialog.showSaveDialog(window, {
    defaultPath: 'Wayline.png',
    filters: [{ name: 'PNG', extensions: ['png'] }]
  });
  if (!filePath) return false;
  await writeFile(filePath, png);
  return true;
}

async function favicon(session, icons, page) {
  const origin = new URL(page).origin;
  const url = icons.find((i) => new URL(i).origin === origin) || icons.find((i) => i.startsWith('https://'));
  if (!url) return;
  try {
    const res = await session.fetch(url, {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok || Number(res.headers.get('content-length')) > 524288) return;
    const chunks = [];
    let size = 0;
    for await (const chunk of res.body) {
      if ((size += chunk.length) > 524288) return;
      chunks.push(chunk);
    }
    const image = nativeImage.createFromBuffer(Buffer.concat(chunks));
    if (!image.isEmpty()) return image.resize({ width: 32, height: 32 }).toDataURL();
  } catch {
    /* Sites without a usable icon get the local globe. */
  }
}
module.exports = { capture, favicon };
