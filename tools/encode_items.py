"""Build site/data.js from private/items.json.

- Computes a fixed, seeded presentation order that respects the spacing
  rules (no two items of the same dimension in a row, infrequency items
  spread out, consistency pairs far apart).
- Writes the whole bundle as gzip + base64 into site/data.js, loaded by the
  app as `window.NM_DATA`. This is obfuscation, not encryption: it only
  prevents reading the questions by accident.

Usage: python3 tools/encode_items.py
"""
import base64
import gzip
import json
import pathlib
import random
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "private" / "items.json"
DST = ROOT / "site" / "data.js"

PAIR_MIN_GAP = 25
TRAP_MIN_GAP = 5


def order_main(items, pairs, rng):
    """Order the daily-life part (Q). Returns a list of ids or None."""
    traps = [i for i in items if i.get("trap")]
    others = [i for i in items if not i.get("trap")]
    rng.shuffle(others)
    seq, pool, prev = [], others[:], None
    while pool:
        choices = [i for i in pool if i["dim"] != prev]
        if not choices:
            return None
        pick = rng.choice(choices)
        pool.remove(pick)
        seq.append(pick)
        prev = pick["dim"]
    # Spread traps evenly, with jitter, never at the very start or end.
    n = len(seq) + len(traps)
    step = n / (len(traps) + 1)
    rng.shuffle(traps)
    for k, trap in enumerate(traps, start=1):
        pos = int(round(k * step + rng.uniform(-step / 4, step / 4)))
        seq.insert(max(3, min(pos, len(seq) - 2)), trap)
    ids = [i["id"] for i in seq]
    dims = [i["dim"] for i in seq]
    if any(a == b for a, b in zip(dims, dims[1:])):
        return None
    trap_pos = [k for k, i in enumerate(seq) if i.get("trap")]
    if any(b - a < TRAP_MIN_GAP for a, b in zip(trap_pos, trap_pos[1:])):
        return None
    pos = {iid: k for k, iid in enumerate(ids)}
    for pair in pairs.values():
        if pair["a"] in pos and pair["b"] in pos and abs(pos[pair["a"]] - pos[pair["b"]]) < PAIR_MIN_GAP:
            return None
    return ids


def order_childhood(items, rng):
    traps = [i for i in items if i.get("trap")]
    last = [i for i in items if i.get("traces")]
    groups = {}
    for i in items:
        if not i.get("trap") and not i.get("traces"):
            groups.setdefault(i["dim"], []).append(i)
    for g in groups.values():
        rng.shuffle(g)
    # Round-robin interleave of EA / EH / EX.
    seq = []
    while any(groups.values()):
        for key in sorted(groups, key=lambda k: -len(groups[k])):
            if groups[key]:
                seq.append(groups[key].pop())
    third = len(seq) // 3
    seq.insert(third, traps[0])
    seq.insert(2 * third + 1, traps[1])
    return [i["id"] for i in seq + last]


def main():
    data = json.loads(SRC.read_text())
    items = data["items"]
    q_items = [i for i in items if i["part"] == "Q"]
    for seed in range(1, 5000):
        rng = random.Random(seed)
        q_order = order_main(q_items, data["pairs"], rng)
        if q_order:
            break
    else:
        sys.exit("no valid order found")
    rng = random.Random(seed)
    e_order = order_childhood([i for i in items if i["part"] == "E"], rng)
    data["order"] = {
        "seed": seed,
        "Q": q_order,
        "E": e_order,
        "R": [i["id"] for i in items if i["part"] == "R"],
        "S": [i["id"] for i in items if i["part"] == "S"],
    }
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    enc = base64.b64encode(gzip.compress(raw, mtime=0)).decode("ascii")
    lines = "\n".join('  "' + enc[i:i + 76] + '" +' for i in range(0, len(enc), 76)).rstrip(" +")
    DST.write_text(
        "// Encoded question bank. Spoiler: please don't decode it before taking the test.\n"
        "window.NM_DATA =\n" + lines + ";\n"
    )
    print(f"seed {seed}; {len(q_order)} + {len(e_order)} items ordered; wrote {DST.relative_to(ROOT)}", file=sys.stderr)


if __name__ == "__main__":
    main()
