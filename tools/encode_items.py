"""Encode private/items.json into site/items.dat (gzip + base64).

This is obfuscation, not encryption: it only prevents reading the
questions by accident (on GitHub or in an editor). Decode with
decode_items.py, or in the browser with DecompressionStream('gzip').
"""
import base64
import gzip
import pathlib
import sys

root = pathlib.Path(__file__).resolve().parent.parent
src = root / "private" / "items.json"
dst = root / "site" / "items.dat"

raw = src.read_bytes()
enc = base64.b64encode(gzip.compress(raw, mtime=0)).decode("ascii")
# Wrap at 76 columns so the file reads as an opaque block.
dst.write_text("\n".join(enc[i:i + 76] for i in range(0, len(enc), 76)) + "\n")
print(f"{src.name} -> {dst.relative_to(root)} ({len(raw)} -> {dst.stat().st_size} bytes)", file=sys.stderr)
