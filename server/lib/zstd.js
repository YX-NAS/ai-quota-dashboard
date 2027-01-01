'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const zlib = require('node:zlib');

const MAX_DECOMP_BYTES = 256 * 1024 * 1024;
const ZSTD_BINS = ['zstd', '/opt/homebrew/bin/zstd', '/usr/local/bin/zstd', '/usr/bin/zstd'];
const FRAME_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);

function decompress(file) {
  // 系统 zstd 支持多帧流。Node 的同步解码器可能只读第一帧，
  // 检测到多个帧标记时保守返回失败，避免把部分内容当成完整记录。
  for (const bin of ZSTD_BINS) {
    try {
      return execFileSync(bin, ['-dc', '--quiet', '--', file], {
        encoding: 'utf8', maxBuffer: MAX_DECOMP_BYTES, stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch { /* 尝试下一处安装路径 */ }
  }
  if (typeof zlib.zstdDecompressSync !== 'function') return null;
  try {
    const data = fs.readFileSync(file);
    const firstFrame = data.indexOf(FRAME_MAGIC);
    if (firstFrame !== 0 || data.indexOf(FRAME_MAGIC, FRAME_MAGIC.length) !== -1) return null;
    return zlib.zstdDecompressSync(data, { maxOutputLength: MAX_DECOMP_BYTES }).toString('utf8');
  } catch { return null; }
}

module.exports = { decompress };
