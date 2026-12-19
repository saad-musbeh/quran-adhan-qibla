import { decompress } from 'fzstd';
import { strFromU8 } from 'fflate';

// QPG1 wraps just the long SVG paths. Each page remains independently readable.
// Commands and path boundaries are outside the range of scaled coordinates.
export const PATH_COMMAND = 10_000_000;
export const PAGE_MAGIC = 0x31475051;

/** Lossless, per-page decoding; the renderer receives the pinned original SVG. */
export function decodeMushafPage(packed: Uint8Array): string {
  const bytes = decompress(packed);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (bytes.length < 4 || view.getUint32(0, true) !== PAGE_MAGIC) return strFromU8(bytes);

  const count = view.getUint32(4, true);
  const matches = view.getUint32(8, true);
  const wide = view.getUint32(12, true);
  const literals = view.getUint32(16, true);
  if (count > 500_000 || matches > count || wide > literals || literals > count)
    throw new Error('Invalid page header');

  // Separate streams let Zstandard compress small coordinate differences together.
  const tokens = new Int32Array(count);
  let match = 20;
  let overflow = match + matches * 12;
  let literal = overflow + wide * 4;
  let delta = literal + literals * 2;
  let cursor = 0;
  for (let i = 0; i <= matches; i++) {
    const start = i === matches ? count : view.getUint32(match, true);
    if (start < cursor || start > count) throw new Error('Invalid page offset');
    while (cursor < start) {
      const value = view.getInt16(literal, true);
      literal += 2;
      if (value === -32768) {
        tokens[cursor++] = view.getInt32(overflow, true);
        overflow += 4;
      } else tokens[cursor++] = value;
    }
    if (i === matches) break;
    let from = view.getUint32(match + 4, true);
    const length = view.getUint32(match + 8, true);
    if (from + length > start || start + length > count) throw new Error('Invalid page reference');
    for (let j = 0; j < length; j++) tokens[cursor++] = tokens[from++] + view.getInt8(delta++);
    match += 12;
  }

  if (overflow !== 20 + matches * 12 + wide * 4 || literal !== overflow + literals * 2 ||
      delta !== literal + count - literals) throw new Error('Invalid page streams');

  // Write ASCII directly so a dense page doesn't allocate 100,000 strings.
  // One token needs at most a space, sign, four digits, point and three digits.
  const svg = new Uint8Array(bytes.length - delta + count * 10);
  let out = 0;
  cursor = 0;
  for (let i = delta; i < bytes.length; i++) {
    if (bytes[i] !== 0) {
      svg[out++] = bytes[i];
      continue;
    }
    let previousNumber = false, exponent = false;
    while (cursor < count && tokens[cursor] !== PATH_COMMAND) {
      const value = tokens[cursor++];
      if (value > PATH_COMMAND) {
        svg[out++] = value - PATH_COMMAND;
        previousNumber = exponent = false;
        continue;
      }
      if (previousNumber && (value >= 0 || exponent)) svg[out++] = 32; // space
      if (value < 0) svg[out++] = 45;
      const n = Math.abs(value);
      previousNumber = true;
      exponent = n > 0 && n < 10;
      if (exponent) {
        svg[out++] = 48 + n;
        svg[out++] = 101; svg[out++] = 45; svg[out++] = 51; // e-3
        continue;
      }
      if (n >= 1000000) svg[out++] = 48 + Math.floor(n / 1000000);
      if (n >= 100000) svg[out++] = 48 + Math.floor(n / 100000) % 10;
      if (n >= 10000) svg[out++] = 48 + Math.floor(n / 10000) % 10;
      svg[out++] = 48 + Math.floor(n / 1000) % 10;
      if (n % 1000) {
        svg[out++] = 46;
        svg[out++] = 48 + Math.floor(n / 100) % 10;
        if (n % 100) svg[out++] = 48 + Math.floor(n / 10) % 10;
        if (n % 10) svg[out++] = 48 + n % 10;
      }
    }
    if (tokens[cursor++] !== PATH_COMMAND) throw new Error('Missing page path boundary');
  }
  if (cursor !== count) throw new Error('Unexpected page path');
  return strFromU8(svg.subarray(0, out));
}
