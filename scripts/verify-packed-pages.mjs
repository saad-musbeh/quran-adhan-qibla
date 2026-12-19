// R8 renames the resources. Identify each page by the original decoded SVG.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { decodeMushafPage } from '../src/domain/mushaf-compression.ts';

const dir = process.argv[2];
const hashes = readdirSync(dir).map(name => {
  const source = decodeMushafPage(readFileSync(join(dir, name)));
  return createHash('sha256').update(source).digest('hex');
});
console.log(JSON.stringify(hashes));
