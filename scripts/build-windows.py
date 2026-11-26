"""Build a portable Windows x64 ZIP with Node.js and the locked dependencies."""

import argparse
import hashlib
import json
from pathlib import Path
import shutil
import tempfile
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile


ROOT = Path(__file__).resolve().parents[1]
NODE_VERSION = "24.22.3"
NODE_DIRECTORY = f"node-v{NODE_VERSION}-win-x64"
NODE_URL = f"https://nodejs.org/dist/v{NODE_VERSION}/{NODE_DIRECTORY}.zip"
NODE_SHA256 = "e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f"
DIST = ROOT / "dist"
PROJECT_FILES = (
    "course-helper.mjs", "start-windows.cmd", "package.json", "package-lock.json",
    "README.md", "LICENSE", "scripts/build-windows.py",
)
PACKAGES = ("playwright", "playwright-core")


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def installed_packages():
    lock = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))["packages"]
    for name in PACKAGES:
        folder = ROOT / "node_modules" / name
        expected = lock[f"node_modules/{name}"]["version"]
        manifest = folder / "package.json"
        if not manifest.is_file() or json.loads(manifest.read_text(encoding="utf-8"))["version"] != expected:
            raise SystemExit(f"Install the locked dependencies first with npm ci ({name} {expected}).")
        yield folder


def write_archive(node_archive, destination, packages):
    if sha256(node_archive) != NODE_SHA256:
        raise SystemExit("The Node.js archive SHA-256 does not match the official Windows x64 release.")
    prefix = destination.stem
    with ZipFile(node_archive) as upstream, ZipFile(destination, "w", ZIP_DEFLATED, compresslevel=6) as output:
        for filename in PROJECT_FILES:
            archive_name = f"{prefix}/{filename}"
            source = ROOT / filename
            if filename.endswith(".cmd"):
                output.writestr(archive_name, source.read_text(encoding="ascii").replace("\n", "\r\n"))
            else:
                output.write(source, archive_name)
        for filename in ("node.exe", "LICENSE"):
            with upstream.open(f"{NODE_DIRECTORY}/{filename}") as infile:
                with output.open(f"{prefix}/runtime/{filename}", "w") as outfile:
                    shutil.copyfileobj(infile, outfile)
        for folder in packages:
            for file in sorted(folder.rglob("*")):
                if file.is_symlink():
                    raise SystemExit(f"Unexpected symlink in the installed package: {file}")
                if file.is_file():
                    output.write(file, f"{prefix}/{file.relative_to(ROOT).as_posix()}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--node-archive", type=Path, help="Reuse the official Node.js ZIP from disk")
    args = parser.parse_args()
    packages = tuple(installed_packages())
    version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    name = f"auto-college-mental-health-v{version}-windows-x64.zip"
    DIST.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=DIST) as build:
        work = Path(build)
        upstream = args.node_archive
        if upstream is None:
            upstream = work / "node.zip"
            with urlopen(NODE_URL, timeout=60) as response, upstream.open("wb") as binary:
                shutil.copyfileobj(response, binary)
        archive = work / name
        write_archive(upstream, archive, packages)
        digest = sha256(archive)
        archive.replace(DIST / name)
        (DIST / f"{name}.sha256").write_text(f"{digest}  {name}\n", encoding="ascii")
    print(DIST / name)


if __name__ == "__main__":
    main()
