// Fails CI when the production bundle would not work in the browser.
//
// Jest runs in Node, where `process` exists, so env-handling bugs pass every
// unit test and only surface as a blank page in the browser. This checks the
// built output directly:
//
//   1. No `process.env` reference survives in shipped JS/HTML. Anything the
//      `define` block in vite.config.mts doesn't inline would be left as a
//      live reference and crash on load.
//   2. The production environment was selected: the relative service URLs
//      from environment.prod.js are present, and no dev `localhost` service
//      URL from environment.js is. If NODE_ENV were not inlined as
//      "production", the bundle would call localhost from every visitor's
//      browser (the old password-reset bug).
//   3. If REACT_APP_AGORA_APP_ID is set, its value was inlined.
//
// Usage (after `npm run build`, with the same env the build used):
//   node scripts/verify-build-env.mjs

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const BUILD_DIR = 'build';
const PROD_SERVICE_URLS = ['/middleware', '/stockfishserver', '/chessserver'];
// The minifier may quote a string with ", ' or a backtick.
const asStringLiteral = (value) => new RegExp(`["'\`]${value}["'\`]`);
const DEV_URL_PATTERN = /https?:\/\/localhost:\d+/;

const listFiles = (dir) =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });

// Sourcemaps embed the original source, which legitimately says process.env.
const shipped = listFiles(BUILD_DIR).filter((file) => /\.(js|html)$/.test(file));
const contents = shipped.map((file) => ({ file, text: readFileSync(file, 'utf8') }));

const errors = [];

for (const { file, text } of contents) {
  if (text.includes('process.env')) {
    errors.push(`${file} still references process.env`);
  }
  const devUrl = text.match(DEV_URL_PATTERN);
  if (devUrl) {
    errors.push(`${file} contains the dev URL ${devUrl[0]}`);
  }
}

const bundle = contents.map(({ text }) => text).join('\n');
for (const url of PROD_SERVICE_URLS) {
  if (!asStringLiteral(url).test(bundle)) {
    errors.push(`production service URL ${url} is missing from the bundle`);
  }
}

const agoraAppId = process.env.REACT_APP_AGORA_APP_ID;
if (agoraAppId && !bundle.includes(agoraAppId)) {
  errors.push('REACT_APP_AGORA_APP_ID is set but was not inlined into the bundle');
}

if (shipped.length === 0) {
  errors.push(`no .js/.html files found in ${BUILD_DIR}/; did the build run?`);
}

if (errors.length > 0) {
  console.error('Build env verification failed:');
  errors.forEach((error) => console.error(`  - ${error}`));
  process.exit(1);
}

console.log(`Build env verified across ${shipped.length} files.`);
