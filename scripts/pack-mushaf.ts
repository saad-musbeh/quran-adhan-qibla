import zlib from 'node:zlib';
import { decodeMushafPage, PAGE_MAGIC, PATH_COMMAND } from '../src/domain/mushaf-compression.ts';

// A path often repeats with tiny differences. Find similar runs within this
// page only. Quantization is used for lookup only, never for the saved values.
function encode(tokens: number[], template: string): Buffer {
  const last = new Int32Array(1 << 18);
  const matches: number[] = [], differences: number[] = [], literals: number[] = [], wide: number[] = [];
  let end = 0;
  for (let i = 0; i < tokens.length; i++) {
    const key = (Math.imul((tokens[i] + 16) >> 5, 43139) ^ Math.imul((tokens[i + 1] + 16) >> 5, 113)
      ^ Math.imul((tokens[i + 2] + 16) >> 5, 9789) ^ ((tokens[i + 3] + 16) >> 5)) & (last.length - 1);
    const from = last[key] - 1;
    last[key] = i + 1;
    if (i < end) continue;
    let length = 0;
    while (from >= 0 && from + length < i && i + length < tokens.length &&
      Math.abs(tokens[i + length] - tokens[from + length]) <= 3) length++;
    if (length >= 6) {
      matches.push(i, from, length);
      for (let j = 0; j < length; j++) differences.push(tokens[i + j] - tokens[from + j]);
      end = i + length;
    } else if (tokens[i] <= -32768 || tokens[i] > 32767) {
      literals.push(-32768);
      wide.push(tokens[i]);
    } else literals.push(tokens[i]);
  }
  const header = [PAGE_MAGIC, tokens.length, matches.length / 3, wide.length, literals.length];
  const words = Buffer.alloc(4 * (header.length + matches.length + wide.length) + 2 * literals.length);
  let offset = 0;
  for (const part of [header, matches, wide]) for (const n of part) offset = words.writeInt32LE(n, offset);
  for (const n of literals) offset = words.writeInt16LE(n, offset);
  return Buffer.concat([words, Buffer.from(differences), Buffer.from(template)]);
}

export function packMushafPage(original: Buffer): Buffer {
  // Early Node 22 builds lack Zstandard encoding. Keep their pinned frames.
  if (!zlib.zstdCompressSync) return original;
  const svg = decodeMushafPage(original);
  const tokens: number[] = [];
  const template = svg.replace(/ d="(m[^"]{5000,})"/g, (_, path: string) => {
    for (const [token] of path.matchAll(/[a-z]|-?\d+(?:\.\d+)?(?:e-\d+)?/g)) {
      tokens.push(isNaN(+token) ? PATH_COMMAND + token.charCodeAt(0) : Math.round(+token * 1000));
    }
    tokens.push(PATH_COMMAND);
    return ' d="\0"';
  });
  if (!tokens.length) return original;
  const result = zlib.zstdCompressSync(encode(tokens, template), { params: { [zlib.constants.ZSTD_c_compressionLevel]: 16 } });
  // Non-canonical paths keep their original frame, as do pages that grew.
  return result.length < original.length && decodeMushafPage(result) === svg ? result : original;
}
