// QR Code encoder adapted from Project Nayuki's QR Code generator library (MIT License).
// https://www.nayuki.io/page/qr-code-generator-library

export type QrCodeMatrix = {
  version: number;
  mask: number;
  size: number;
  modules: boolean[][];
};

const MAX_VERSION = 10;
const ECC_CODEWORDS_PER_BLOCK_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const NUM_ERROR_CORRECTION_BLOCKS_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

function getBit(value: number, index: number): boolean {
  return ((value >>> index) & 1) !== 0;
}

function appendBits(value: number, length: number, buffer: number[]): void {
  if (length < 0 || length > 31 || value >>> length !== 0) throw new RangeError('Value out of range');
  for (let index = length - 1; index >= 0; index -= 1) buffer.push((value >>> index) & 1);
}

function utf8Bytes(text: string): number[] {
  const bytes: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    let codePoint = text.charCodeAt(index);
    if (codePoint >= 0xd800 && codePoint <= 0xdbff && index + 1 < text.length) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        codePoint = 0x10000 + ((codePoint - 0xd800) << 10) + (next - 0xdc00);
        index += 1;
      }
    }
    if (codePoint < 0x80) bytes.push(codePoint);
    else if (codePoint < 0x800) bytes.push(0xc0 | (codePoint >>> 6), 0x80 | (codePoint & 0x3f));
    else if (codePoint < 0x10000) bytes.push(0xe0 | (codePoint >>> 12), 0x80 | ((codePoint >>> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
    else bytes.push(0xf0 | (codePoint >>> 18), 0x80 | ((codePoint >>> 12) & 0x3f), 0x80 | ((codePoint >>> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
  }
  return bytes;
}

function numRawDataModules(version: number): number {
  let result = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const numAlign = Math.floor(version / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (version >= 7) result -= 36;
  }
  return result;
}

function numDataCodewords(version: number): number {
  return Math.floor(numRawDataModules(version) / 8)
    - ECC_CODEWORDS_PER_BLOCK_M[version] * NUM_ERROR_CORRECTION_BLOCKS_M[version];
}

function reedSolomonMultiply(left: number, right: number): number {
  let result = 0;
  for (let index = 7; index >= 0; index -= 1) {
    result = (result << 1) ^ ((result >>> 7) * 0x11d);
    result ^= ((right >>> index) & 1) * left;
  }
  return result;
}

function reedSolomonDivisor(degree: number): number[] {
  const result = new Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let index = 0; index < degree; index += 1) {
    for (let position = 0; position < result.length; position += 1) {
      result[position] = reedSolomonMultiply(result[position], root);
      if (position + 1 < result.length) result[position] ^= result[position + 1];
    }
    root = reedSolomonMultiply(root, 0x02);
  }
  return result;
}

function reedSolomonRemainder(data: readonly number[], divisor: readonly number[]): number[] {
  const result = divisor.map(() => 0);
  for (const byte of data) {
    const factor = byte ^ result.shift()!;
    result.push(0);
    for (let index = 0; index < divisor.length; index += 1) {
      result[index] ^= reedSolomonMultiply(divisor[index], factor);
    }
  }
  return result;
}

function addEccAndInterleave(version: number, data: readonly number[]): number[] {
  const numBlocks = NUM_ERROR_CORRECTION_BLOCKS_M[version];
  const blockEccLength = ECC_CODEWORDS_PER_BLOCK_M[version];
  const rawCodewords = Math.floor(numRawDataModules(version) / 8);
  const numShortBlocks = numBlocks - (rawCodewords % numBlocks);
  const shortBlockLength = Math.floor(rawCodewords / numBlocks);
  const divisor = reedSolomonDivisor(blockEccLength);
  const blocks: number[][] = [];
  let cursor = 0;
  for (let blockIndex = 0; blockIndex < numBlocks; blockIndex += 1) {
    const dataLength = shortBlockLength - blockEccLength + (blockIndex < numShortBlocks ? 0 : 1);
    const blockData = data.slice(cursor, cursor + dataLength);
    cursor += blockData.length;
    const ecc = reedSolomonRemainder(blockData, divisor);
    const block = [...blockData, ...ecc];
    if (blockIndex < numShortBlocks) block.splice(dataLength, 0, 0);
    blocks.push(block);
  }
  const result: number[] = [];
  for (let position = 0; position < blocks[0].length; position += 1) {
    for (let blockIndex = 0; blockIndex < numBlocks; blockIndex += 1) {
      if (position !== shortBlockLength - blockEccLength || blockIndex >= numShortBlocks) {
        result.push(blocks[blockIndex][position]);
      }
    }
  }
  return result;
}

function buildDataCodewords(version: number, text: string): number[] {
  const bytes = utf8Bytes(text);
  const capacityBits = numDataCodewords(version) * 8;
  const countBits = version <= 9 ? 8 : 16;
  const bits: number[] = [];
  appendBits(0x4, 4, bits);
  appendBits(bytes.length, countBits, bits);
  for (const byte of bytes) appendBits(byte, 8, bits);
  for (let index = 0; index < 4 && bits.length < capacityBits; index += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const data: number[] = [];
  for (let index = 0; index < bits.length; index += 8) {
    let byte = 0;
    for (let offset = 0; offset < 8; offset += 1) byte = (byte << 1) | bits[index + offset];
    data.push(byte);
  }
  for (let pad = 0xec; data.length < numDataCodewords(version); pad ^= 0xec ^ 0x11) data.push(pad);
  return data;
}

function alignmentPatternPositions(version: number, size: number): number[] {
  if (version === 1) return [];
  const numAlign = Math.floor(version / 7) + 2;
  const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (numAlign * 2 - 2)) * 2;
  const result = [6];
  for (let position = size - 7; result.length < numAlign; position -= step) result.splice(1, 0, position);
  return result;
}

function drawFinderPattern(modules: boolean[][], isFunction: boolean[][], size: number, centerX: number, centerY: number): void {
  for (let dy = -4; dy <= 4; dy += 1) {
    for (let dx = -4; dx <= 4; dx += 1) {
      const x = centerX + dx;
      const y = centerY + dy;
      if (x < 0 || x >= size || y < 0 || y >= size) continue;
      const distance = Math.max(Math.abs(dx), Math.abs(dy));
      modules[y][x] = distance !== 2 && distance !== 4;
      isFunction[y][x] = true;
    }
  }
}

function drawAlignmentPattern(modules: boolean[][], isFunction: boolean[][], centerX: number, centerY: number): void {
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const x = centerX + dx;
      const y = centerY + dy;
      modules[y][x] = Math.max(Math.abs(dx), Math.abs(dy)) !== 1;
      isFunction[y][x] = true;
    }
  }
}

function drawFormatBits(modules: boolean[][], isFunction: boolean[][], size: number, mask: number): void {
  const data = mask;
  let remainder = data;
  for (let index = 0; index < 10; index += 1) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
  const bits = ((data << 10) | remainder) ^ 0x5412;
  for (let index = 0; index <= 5; index += 1) {
    modules[index][8] = getBit(bits, index);
    isFunction[index][8] = true;
  }
  modules[7][8] = getBit(bits, 6); isFunction[7][8] = true;
  modules[8][8] = getBit(bits, 7); isFunction[8][8] = true;
  modules[8][7] = getBit(bits, 8); isFunction[8][7] = true;
  for (let index = 9; index < 15; index += 1) {
    modules[8][14 - index] = getBit(bits, index);
    isFunction[8][14 - index] = true;
  }
  for (let index = 0; index < 8; index += 1) {
    modules[8][size - 1 - index] = getBit(bits, index);
    isFunction[8][size - 1 - index] = true;
  }
  for (let index = 8; index < 15; index += 1) {
    modules[size - 15 + index][8] = getBit(bits, index);
    isFunction[size - 15 + index][8] = true;
  }
  modules[size - 8][8] = true;
  isFunction[size - 8][8] = true;
}

function drawVersion(modules: boolean[][], isFunction: boolean[][], size: number, version: number): void {
  if (version < 7) return;
  let remainder = version;
  for (let index = 0; index < 12; index += 1) remainder = (remainder << 1) ^ ((remainder >>> 11) * 0x1f25);
  const bits = (version << 12) | remainder;
  for (let index = 0; index < 18; index += 1) {
    const dark = getBit(bits, index);
    const a = size - 11 + (index % 3);
    const b = Math.floor(index / 3);
    modules[b][a] = dark; isFunction[b][a] = true;
    modules[a][b] = dark; isFunction[a][b] = true;
  }
}

function drawFunctionPatterns(modules: boolean[][], isFunction: boolean[][], version: number, size: number): void {
  for (let index = 0; index < size; index += 1) {
    modules[index][6] = index % 2 === 0; isFunction[index][6] = true;
    modules[6][index] = index % 2 === 0; isFunction[6][index] = true;
  }
  drawFinderPattern(modules, isFunction, size, 3, 3);
  drawFinderPattern(modules, isFunction, size, size - 4, 3);
  drawFinderPattern(modules, isFunction, size, 3, size - 4);
  const positions = alignmentPatternPositions(version, size);
  for (let row = 0; row < positions.length; row += 1) {
    for (let column = 0; column < positions.length; column += 1) {
      if ((row === 0 && column === 0)
        || (row === 0 && column === positions.length - 1)
        || (row === positions.length - 1 && column === 0)) continue;
      drawAlignmentPattern(modules, isFunction, positions[column], positions[row]);
    }
  }
  drawFormatBits(modules, isFunction, size, 0);
  drawVersion(modules, isFunction, size, version);
}

function drawCodewords(modules: boolean[][], isFunction: boolean[][], size: number, codewords: readonly number[]): void {
  let bitIndex = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vertical = 0; vertical < size; vertical += 1) {
      for (let offset = 0; offset < 2; offset += 1) {
        const x = right - offset;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vertical : vertical;
        if (!isFunction[y][x] && bitIndex < codewords.length * 8) {
          modules[y][x] = getBit(codewords[bitIndex >>> 3], 7 - (bitIndex & 7));
          bitIndex += 1;
        }
      }
    }
  }
}

function applyMask(modules: boolean[][], isFunction: boolean[][], size: number, mask: number): void {
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (isFunction[y][x]) continue;
      let invert = false;
      if (mask === 0) invert = (x + y) % 2 === 0;
      else if (mask === 1) invert = y % 2 === 0;
      else if (mask === 2) invert = x % 3 === 0;
      else if (mask === 3) invert = (x + y) % 3 === 0;
      else if (mask === 4) invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
      else if (mask === 5) invert = (x * y) % 2 + (x * y) % 3 === 0;
      else if (mask === 6) invert = ((x * y) % 2 + (x * y) % 3) % 2 === 0;
      else invert = ((x + y) % 2 + (x * y) % 3) % 2 === 0;
      if (invert) modules[y][x] = !modules[y][x];
    }
  }
}

function finderPenaltyAddHistory(runLength: number, history: number[], size: number): void {
  if (history[0] === 0) runLength += size;
  history.pop();
  history.unshift(runLength);
}

function finderPenaltyCountPatterns(history: readonly number[]): number {
  const n = history[1];
  const core = n > 0 && history[2] === n && history[3] === n * 3 && history[4] === n && history[5] === n;
  return (core && history[0] >= n * 4 && history[6] >= n ? 1 : 0)
    + (core && history[6] >= n * 4 && history[0] >= n ? 1 : 0);
}

function finderPenaltyTerminateAndCount(currentRunColor: boolean, currentRunLength: number,
  history: number[], size: number): number {
  if (currentRunColor) {
    finderPenaltyAddHistory(currentRunLength, history, size);
    currentRunLength = 0;
  }
  currentRunLength += size;
  finderPenaltyAddHistory(currentRunLength, history, size);
  return finderPenaltyCountPatterns(history);
}

function penaltyScore(modules: boolean[][], size: number): number {
  let result = 0;
  for (let y = 0; y < size; y += 1) {
    let runColor = false;
    let runLength = 0;
    const history = [0, 0, 0, 0, 0, 0, 0];
    for (let x = 0; x < size; x += 1) {
      if (modules[y][x] === runColor) {
        runLength += 1;
        if (runLength === 5) result += 3;
        else if (runLength > 5) result += 1;
      } else {
        finderPenaltyAddHistory(runLength, history, size);
        if (!runColor) result += finderPenaltyCountPatterns(history) * 40;
        runColor = modules[y][x];
        runLength = 1;
      }
    }
    result += finderPenaltyTerminateAndCount(runColor, runLength, history, size) * 40;
  }
  for (let x = 0; x < size; x += 1) {
    let runColor = false;
    let runLength = 0;
    const history = [0, 0, 0, 0, 0, 0, 0];
    for (let y = 0; y < size; y += 1) {
      if (modules[y][x] === runColor) {
        runLength += 1;
        if (runLength === 5) result += 3;
        else if (runLength > 5) result += 1;
      } else {
        finderPenaltyAddHistory(runLength, history, size);
        if (!runColor) result += finderPenaltyCountPatterns(history) * 40;
        runColor = modules[y][x];
        runLength = 1;
      }
    }
    result += finderPenaltyTerminateAndCount(runColor, runLength, history, size) * 40;
  }
  for (let y = 0; y < size - 1; y += 1) {
    for (let x = 0; x < size - 1; x += 1) {
      const color = modules[y][x];
      if (color === modules[y][x + 1] && color === modules[y + 1][x] && color === modules[y + 1][x + 1]) result += 3;
    }
  }
  let dark = 0;
  for (const row of modules) for (const module of row) if (module) dark += 1;
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  return result + k * 10;
}

export function encodeQrCode(text: string): QrCodeMatrix {
  const bytes = utf8Bytes(text);
  let version = 1;
  for (; version <= MAX_VERSION; version += 1) {
    const countBits = version <= 9 ? 8 : 16;
    if (bytes.length >= 1 << countBits) continue;
    if (4 + countBits + bytes.length * 8 <= numDataCodewords(version) * 8) break;
  }
  if (version > MAX_VERSION) throw new RangeError('二维码内容过长');
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const isFunction = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  drawFunctionPatterns(modules, isFunction, version, size);
  const data = buildDataCodewords(version, text);
  const codewords = addEccAndInterleave(version, data);
  drawCodewords(modules, isFunction, size, codewords);
  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask += 1) {
    applyMask(modules, isFunction, size, mask);
    drawFormatBits(modules, isFunction, size, mask);
    const penalty = penaltyScore(modules, size);
    if (penalty < bestPenalty) {
      bestMask = mask;
      bestPenalty = penalty;
    }
    applyMask(modules, isFunction, size, mask);
  }
  applyMask(modules, isFunction, size, bestMask);
  drawFormatBits(modules, isFunction, size, bestMask);
  return { version, mask: bestMask, size, modules };
}
