const { randomUUID } = require('node:crypto');
const path = require('node:path');

function recordDownload(item, filename, url, changed, done) {
  const entry = {
    id: randomUUID(),
    url: url || '',
    filename: path.basename(filename),
    totalBytes: item.getTotalBytes(),
    receivedBytes: 0,
    state: 'progressing',
    time: Date.now(),
    savedPath: ''
  };
  item.on('updated', () => {
    entry.receivedBytes = item.getReceivedBytes();
    entry.totalBytes = item.getTotalBytes();
    entry.state = item.isPaused() ? 'paused' : 'progressing';
    changed();
  });
  item.once('done', (_, state) => {
    entry.receivedBytes = item.getReceivedBytes();
    entry.totalBytes = item.getTotalBytes() || entry.receivedBytes;
    entry.state = state === 'cancelled' ? 'canceled' : state;
    if (state === 'completed') entry.savedPath = item.getSavePath();
    done();
  });
  return entry;
}
module.exports = { recordDownload };
