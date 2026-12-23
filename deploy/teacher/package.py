"""Create a local-only teacher ZIP from two prebuilt checkouts. Uses Go and Docker Buildx."""
from pathlib import Path
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

HERE = Path(__file__).resolve().parent
GAME, TALK, OUTPUT = [Path(arg).resolve() for arg in sys.argv[1:]]
if OUTPUT.exists():
    raise SystemExit(f'Output already exists: {OUTPUT}')
tag = 'pixel-workshop:20261223-'
arches = ('arm64', 'amd64')


def notices():
    goroot = Path(subprocess.check_output(['go', 'env', 'GOROOT'], text=True).strip())
    yield 'Go\n' + (goroot / 'LICENSE').read_text()
    packages = json.loads((GAME / 'package-lock.json').read_text())['packages']
    for name, data in sorted(packages.items()):
        if not name or data.get('dev'):
            continue
        folder = GAME / name
        meta = json.loads((folder / 'package.json').read_text())
        author = meta.get('author', '')
        title = f"{meta['name']} {meta['version']} · {meta.get('license', '')}\n{author}"
        docs = [f for f in sorted(folder.iterdir()) if f.is_file()
                and f.name.lower().startswith(('license', 'licence', 'notice', 'copying'))]
        if not docs and meta.get('license') == 'MIT':
            title += '\n' + (GAME / 'node_modules/three/LICENSE').read_text().split('\n\n', 2)[2]
        yield '\n'.join([title] + [f.read_text() for f in docs])


def sites(root):
    seen = {}
    for origin, dest in [(GAME / 'dist', 'home/play'), (TALK / 'talk/dist', 'talk'), (TALK / 'dist', 'talk/game')]:
        if not (origin / 'index.html').is_file():
            raise SystemExit(f'Missing production build: {origin}')
        for file in sorted(origin.rglob('*')):
            if file.is_dir():
                continue
            if file.is_symlink() or file.suffix not in {'.svg','.jpg','.png','.woff','.woff2','.js','.css','.html','.wasm'}:
                raise SystemExit(f'Unexpected asset: {file}')
            target = root / dest / file.relative_to(origin)
            target.parent.mkdir(parents=True, exist_ok=True)
            h = hashlib.sha256(file.read_bytes()).digest()
            if h in seen:
                os.link(seen[h], target)
            else:
                shutil.copyfile(file, target)
                seen[h] = target
    shutil.copyfile(HERE / 'index.html', root / 'home/index.html')


with tempfile.TemporaryDirectory() as tmp:
    work = Path(tmp)
    image = work / 'image'
    (image / 'bin').mkdir(parents=True)
    sites(image / 'sites')
    shutil.copyfile(HERE / 'Dockerfile', image / 'Dockerfile')
    bundle = work / 'Pixel-Workshop'
    shutil.copytree(HERE / 'files', bundle)
    for path in bundle.glob('*.cmd'):
        path.write_bytes(path.read_text().replace('\n', '\r\n').encode('ascii'))
    (bundle / 'THIRD-PARTY.txt').write_text('\n\n--------------\n\n'.join(notices()))
    for arch in arches:
        subprocess.run(['go', 'build', '-trimpath', '-ldflags=-s -w', '-o', image / 'bin' / ('server-' + arch),
                        HERE / 'server.go'], env=dict(os.environ, CGO_ENABLED='0', GOOS='linux', GOARCH=arch), check=True)
    for arch in arches:
        subprocess.run(['docker', 'buildx', 'build', '--no-cache', '--network=none', '--provenance=false',
                        '--platform', 'linux/' + arch, '--load', '--tag', tag + arch, image], check=True)
    tar = bundle / 'pixel-workshop.tar'
    subprocess.run(['docker', 'save', '-o', tar, *(tag + arch for arch in arches)], check=True)
    tar.chmod(0o644)
    checks = ''.join(f'{hashlib.sha256(f.read_bytes()).hexdigest()}  {f.name}\n' for f in sorted(bundle.iterdir()))
    (bundle / 'SHA256SUMS.txt').write_text(checks)
    with zipfile.ZipFile(OUTPUT, 'x', compression=zipfile.ZIP_DEFLATED) as archive:
        for file in sorted(bundle.iterdir()):
            archive.write(file, file.relative_to(work))
