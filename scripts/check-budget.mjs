import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const ENTRY_GZIP_BUDGET_KB = 250;
const STAGE_IMAGE_BUDGET_KB = 150;
const THUMB_IMAGE_BUDGET_KB = 30;
const STRICT = process.argv.includes('--strict');

function kb(bytes) {
  return (bytes / 1024).toFixed(1);
}

function gzipSize(buf) {
  return zlib.gzipSync(buf, { level: 9 }).length;
}

function listFiles(dir, extFilter) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFiles(full, extFilter));
    } else if (!extFilter || extFilter(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

let hasHardFail = false;
let hasWarn = false;

console.log('=== Bundle & Asset Budget Check ===');

const distAssets = path.join(ROOT, 'dist', 'assets');
if (!fs.existsSync(distAssets)) {
  console.log('[WARN] dist/assets not found — run `npm run build` first.');
  hasWarn = true;
} else {
  const jsFiles = listFiles(distAssets, (n) => n.endsWith('.js')).sort();
  const cssFiles = listFiles(distAssets, (n) => n.endsWith('.css')).sort();

  for (const file of jsFiles) {
    const name = path.basename(file);
    const buf = fs.readFileSync(file);
    const gz = gzipSize(buf);
    const isEntry = /^index-.*\.js$/.test(name);
    const tag = isEntry
      ? gz / 1024 > ENTRY_GZIP_BUDGET_KB
        ? '[WARN]'
        : '[OK]'
      : '[INFO]';
    if (isEntry && gz / 1024 > ENTRY_GZIP_BUDGET_KB) {
      hasWarn = true;
    }
    console.log(
      `${tag} JS  ${name}: ${kb(buf.length)} KB raw / ${kb(gz)} KB gzip${
        isEntry ? ` (budget <= ${ENTRY_GZIP_BUDGET_KB} KB gz)` : ''
      }`
    );
  }

  for (const file of cssFiles) {
    const name = path.basename(file);
    const buf = fs.readFileSync(file);
    const gz = gzipSize(buf);
    console.log(`[INFO] CSS ${name}: ${kb(buf.length)} KB raw / ${kb(gz)} KB gzip`);
  }
}

const imagesRoot = path.join(ROOT, 'src', 'assets', 'images');
if (!fs.existsSync(imagesRoot)) {
  console.log('[WARN] src/assets/images not found.');
  hasWarn = true;
} else {
  const allImages = listFiles(imagesRoot, (n) => /\.(webp|jpe?g|png)$/i.test(n));
  const legacyJpg = allImages.filter((f) => /\.jpe?g$/i.test(f));
  const thumbs = allImages.filter((f) => f.includes(`${path.sep}thumbs${path.sep}`));
  const stage = allImages.filter((f) => !f.includes(`${path.sep}thumbs${path.sep}`));

  const summarize = (label, files, maxKb) => {
    let totalBytes = 0;
    let maxBytes = 0;
    let maxFile = '';
    const over = [];
    for (const f of files) {
      const sz = fs.statSync(f).size;
      totalBytes += sz;
      if (sz > maxBytes) {
        maxBytes = sz;
        maxFile = path.relative(ROOT, f);
      }
      if (sz / 1024 > maxKb) {
        over.push(`${path.relative(ROOT, f)} (${kb(sz)} KB)`);
      }
    }
    const status = over.length > 0 ? '[FAIL]' : '[OK]';
    if (over.length > 0) hasHardFail = true;
    console.log(
      `${status} IMG ${label}: ${files.length} files, total ${kb(totalBytes)} KB, max ${kb(maxBytes)} KB (${maxFile || 'none'}, budget <= ${maxKb} KB)`
    );
    for (const item of over) {
      console.log(`       over budget: ${item}`);
    }
  };

  summarize('stage', stage, STAGE_IMAGE_BUDGET_KB);
  summarize('thumbs', thumbs, THUMB_IMAGE_BUDGET_KB);
  console.log(
    `${legacyJpg.length === 0 ? '[OK]' : '[FAIL]'} IMG legacy jpg count: ${legacyJpg.length}`
  );
  if (legacyJpg.length > 0) hasHardFail = true;
}

if (hasHardFail || (STRICT && hasWarn)) {
  console.log('Budget result: FAIL');
  process.exit(1);
}
if (hasWarn) {
  console.log('Budget result: WARN (entry JS gzip exceeds target — tracked as partial)');
} else {
  console.log('Budget result: PASS');
}
