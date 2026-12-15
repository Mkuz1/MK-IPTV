// Copies the two playback libraries from node_modules into renderer/vendor/ (the app has no bundler).
const fs = require('fs');
const path = require('path');
const out = path.join(__dirname, '..', 'renderer', 'vendor');
fs.mkdirSync(out, { recursive: true });
for (const [pkg, file] of [['hls.js', 'dist/hls.min.js'], ['mpegts.js', 'dist/mpegts.js']]) {
  const src = require.resolve(`${pkg}/package.json`).replace(/package\.json$/, file);
  fs.copyFileSync(src, path.join(out, path.basename(file)));
  console.log('vendored', pkg, '->', path.basename(file));
}
