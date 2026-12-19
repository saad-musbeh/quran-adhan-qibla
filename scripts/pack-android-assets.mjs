import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { packMushafPage } from './pack-mushaf.ts';
import { decodeMushafPage } from '../src/domain/mushaf-compression.ts';

const assets = new URL('../assets/', import.meta.url);
const packed = new URL('packed/', assets);
const manifest = JSON.parse(readFileSync(new URL('../src/data/mushaf-manifest.json', import.meta.url)));
const sha256 = data => createHash('sha256').update(data).digest('hex');
mkdirSync(new URL('mushaf/pages/', packed), { recursive: true });
let total = 0, changed = 0;
for (const [name, hash] of Object.entries(manifest.bundledZstdSha256)) {
  const path = 'mushaf/pages/' + name;
  const original = readFileSync(new URL(path, assets));
  assert.equal(sha256(original), hash, name);
  const result = packMushafPage(original);
  assert.equal(sha256(decodeMushafPage(result)), manifest.sourceSvgSha256[name.slice(0, -4)], name);
  writeFileSync(new URL(path, packed), result);
  total += result.length;
  if (result !== original) changed++;
}
console.log(`Packed ${changed} of 604 pages, ${total} bytes. All original SVG checksums verified.`);

const catalogue = readFileSync(new URL('../src/data/city-database-asset.ts', import.meta.url), 'utf8');
const name = catalogue.match(/cities-[a-f0-9]+\.db/)[0];
mkdirSync(new URL('cities/', packed), { recursive: true });
const destination = new URL('cities/' + name, packed);
copyFileSync(new URL('cities/' + name, assets), destination);
const db = new DatabaseSync(destination);
try {
  db.exec('DROP INDEX cities_country; DROP INDEX cities_coordinates; VACUUM;');
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
} finally { db.close(); }
