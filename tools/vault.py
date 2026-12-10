"""Pack or unpack the private/ folder (questions, scoring notes, reviews).

    python3 tools/vault.py pack     # private/ -> vault/private.dat
    python3 tools/vault.py unpack   # vault/private.dat -> private/

The archive is tar + gzip + base64: obfuscation, NOT encryption. It only
prevents reading the questions by accident. private/ itself is git-ignored.
"""
import base64
import io
import pathlib
import sys
import tarfile

root = pathlib.Path(__file__).resolve().parent.parent
private = root / "private"
vault = root / "vault" / "private.dat"


def pack() -> None:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for path in sorted(private.rglob("*")):
            if path.is_file():
                info = tar.gettarinfo(str(path), arcname=str(path.relative_to(root)))
                info.mtime = 0
                info.uid = info.gid = 0
                info.uname = info.gname = ""
                with path.open("rb") as fh:
                    tar.addfile(info, fh)
    enc = base64.b64encode(buf.getvalue()).decode("ascii")
    vault.parent.mkdir(exist_ok=True)
    vault.write_text("\n".join(enc[i:i + 76] for i in range(0, len(enc), 76)) + "\n")
    print(f"packed -> {vault.relative_to(root)}", file=sys.stderr)


def unpack() -> None:
    data = base64.b64decode("".join(vault.read_text().split()))
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        for member in tar.getmembers():
            if not member.name.startswith("private/") or ".." in member.name:
                raise SystemExit(f"refusing unexpected path: {member.name}")
        tar.extractall(root, filter="data")
    print("unpacked -> private/", file=sys.stderr)


if __name__ == "__main__":
    {"pack": pack, "unpack": unpack}.get(sys.argv[1] if len(sys.argv) > 1 else "", lambda: sys.exit(__doc__))()
