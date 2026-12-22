#!/usr/bin/env python3
"""Create a bounded-memory CFDIFF01 patch from two signed APKs.

Usage: python3 scripts/create-android-delta.py old.apk new.apk output.cfdelta
Keep the output only when it is smaller than the full APK.
"""
import argparse
import hashlib
import json
import mmap
import os
import struct
import zlib
from pathlib import Path

BLOCK = 16384
MOD = 65521


def digest(path):
    result = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(65536), b''):
            result.update(chunk)
    return result.hexdigest()


def create(old_path, new_path, output_path):
    if min(old_path.stat().st_size, new_path.stat().st_size) < BLOCK:
        raise ValueError('APK 太小')
    if output_path.resolve() in (old_path.resolve(), new_path.resolve()):
        raise ValueError('输出文件不能覆盖输入文件')
    with old_path.open('rb') as a, new_path.open('rb') as b, \
            mmap.mmap(a.fileno(), 0, access=mmap.ACCESS_READ) as old, \
            mmap.mmap(b.fileno(), 0, access=mmap.ACCESS_READ) as new, output_path.open('wb') as out:
        blocks = {}
        for pos in range(0, len(old) - BLOCK + 1, BLOCK):
            blocks.setdefault(zlib.adler32(old[pos:pos + BLOCK]), []).append(pos)
        out.write(b'CFDIFF01')
        literal = 0
        pos = 0
        checksum = zlib.adler32(new[:BLOCK])
        while pos + BLOCK <= len(new):
            match = next((p for p in blocks.get(checksum, ()) if old[p:p + BLOCK] == new[pos:pos + BLOCK]), None)
            if match is not None:
                while literal < pos:
                    length = min(pos - literal, 1024 * 1024)
                    out.write(b'\x01' + struct.pack('>I', length) + new[literal:literal + length])
                    literal += length
                out.write(b'\x00' + struct.pack('>QI', match, BLOCK))
                pos += BLOCK
                literal = pos
                if pos + BLOCK <= len(new): checksum = zlib.adler32(new[pos:pos + BLOCK])
            else:
                if pos + BLOCK < len(new):
                    x, y = new[pos], new[pos + BLOCK]
                    s1 = ((checksum & 0xffff) - x + y) % MOD
                    s2 = ((checksum >> 16) - BLOCK * x + s1 - 1) % MOD
                    checksum = (s2 << 16) | s1
                pos += 1
        while literal < len(new):
            length = min(len(new) - literal, 1024 * 1024)
            out.write(b'\x01' + struct.pack('>I', length) + new[literal:literal + length])
            literal += length
        out.write(b'\xff')
    return {'base_sha256': digest(old_path), 'sha256': digest(output_path), 'size_bytes': output_path.stat().st_size,
            'target_sha256': digest(new_path), 'target_size_bytes': new_path.stat().st_size}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('old', type=Path); parser.add_argument('new', type=Path); parser.add_argument('output', type=Path)
    args = parser.parse_args()
    meta = create(args.old, args.new, args.output)
    if meta['size_bytes'] >= meta['target_size_bytes']:
        os.unlink(args.output)
        raise SystemExit('差量包不小于完整包，已删除；请使用完整包更新')
    print(json.dumps(meta, ensure_ascii=False, indent=2))
