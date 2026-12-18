"""Import a reviewed Rust patch engine revision into this independent checkout."""
from pathlib import Path
import hashlib
import json
import subprocess
import argparse

root = Path(__file__).resolve().parents[2]
source = root.parent / "redchats-engine"
pin = Path(__file__).with_name("revision.json")
crate = Path("crates/apply-patch")


def git(repo, *args):
    return subprocess.check_output(["git", "-C", repo, *args])


def exported():
    paths = [crate / "Cargo.toml", *(root / crate / "src").rglob("*.rs")]
    return {p.relative_to(root) if p.is_absolute() else p for p in paths}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def update():
    revision = git(source, "rev-parse", "HEAD").decode().strip()
    names = git(source, "ls-tree", "-r", "--name-only", revision, crate / "src", crate / "Cargo.toml")
    files = {Path(p): git(source, "show", f"{revision}:{p}") for p in names.decode().splitlines()}
    if crate / "src/lib.rs" not in files or crate / "Cargo.toml" not in files:
        raise SystemExit("Incomplete patch engine")
    if git(root, "status", "--porcelain", "--", crate / "src", crate / "Cargo.toml", pin):
        raise SystemExit("Commit or reconcile pending changes before importing the engine")
    if exported() - files.keys():
        raise SystemExit("Reconcile retired source files explicitly")
    for path, content in files.items():
        target = root / path
        if target.is_symlink() or target.resolve() != target:
            raise SystemExit(f"Unsafe destination {path}")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)
    record = {"commit": revision, "files": {p.as_posix(): digest(data) for p, data in files.items()}}
    pin.write_text(json.dumps(record, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--update", action="store_true")
    if parser.parse_args().update:
        update()
    else:
        saved = json.loads(pin.read_text())
        current = {p.as_posix(): digest((root / p).read_bytes()) for p in exported()}
        if saved["files"] != current:
            raise SystemExit("Desktop patch engine differs from pinned source")
        print(saved["commit"])
