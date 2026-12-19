#!/usr/bin/env python3
"""Measure packaged APK bytes and ensure every offline page/sound survived R8."""
import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('apk', type=Path)
parser.add_argument('--baseline', type=Path)
args = parser.parse_args()
manifest = json.loads((ROOT / 'src/data/mushaf-manifest.json').read_text())
with zipfile.ZipFile(args.apk) as apk:
    groups = defaultdict(int)
    hashes = set()
    abis = set()
    pages, catalogues = [], []
    for item in apk.infolist():
        name = item.filename
        if name.startswith('lib/'):
            abis.add(name.split('/')[1])
            category = 'native libraries'
        elif name.endswith('.zst'):
            category = 'offline Quran pages'
            pages.append(item)
        elif name.endswith('.db'):
            category = 'offline city catalogue'
            catalogues.append(item)
        elif name.endswith('.dex'):
            category = 'Android code'
        elif name.endswith('index.android.bundle'):
            category = 'JavaScript bundle'
        elif name.endswith('.ogg'):
            category = 'Adhan recordings'
        else:
            category = 'other'
        groups[category] += item.compress_size
        if name.startswith('res/'):
            hashes.add(hashlib.sha256(apk.read(item)).hexdigest())
            if name.endswith('.wav'):
                raise SystemExit('Android APK unexpectedly includes iOS WAV excerpts')
    with tempfile.TemporaryDirectory() as work:
        directory = Path(work) / 'pages'
        directory.mkdir()
        for i, item in enumerate(pages):
            (directory / str(i)).write_bytes(apk.read(item))
        restored = json.loads(subprocess.check_output([
            'node', '--experimental-strip-types', ROOT / 'scripts/verify-packed-pages.mjs', directory
        ]))
        if len(restored) != len(manifest['sourceSvgSha256']) + 2:
            raise SystemExit('Wrong number of offline pages')
        for name, expected in manifest['sourceSvgSha256'].items():
            if expected not in restored:
                raise SystemExit(f'Missing or altered offline Quran page: {name}')
        if len(catalogues) != 1:
            raise SystemExit('Expected one offline city catalogue')
        database = Path(work) / 'cities.db'
        database.write_bytes(apk.read(catalogues[0]))
        source, = (ROOT / 'assets/cities').glob('cities-*.db')
        with sqlite3.connect(database) as db:
            db.execute('ATTACH DATABASE ? AS original', (str(source),))
            db.execute('PRAGMA query_only=ON')
            count = db.execute('SELECT count(*) FROM main.cities').fetchone()[0]
            if count != db.execute('SELECT count(*) FROM original.cities').fetchone()[0] or db.execute(
                'SELECT * FROM original.cities EXCEPT SELECT * FROM main.cities LIMIT 1'
            ).fetchone():
                raise SystemExit('Missing or altered city data')
        db.close()
    dua_pages = [ROOT / f'assets/mushaf/pages/{page}.svg.zst' for page in (605, 606)]
    for page in dua_pages:
        if hashlib.sha256(page.read_bytes()).hexdigest() not in hashes:
            raise SystemExit(f'Missing or altered closing dua sheet: {page.name}')
    sounds = next(plugin[1]['sounds'] for plugin in json.loads((ROOT / 'app.json').read_text())['expo']['plugins'] if isinstance(plugin, list) and plugin[0] == './plugins/withPlatformNotificationSounds.cjs')
    android_sounds = [ROOT / sound for sound in sounds if sound.endswith('.ogg')]
    for sound in android_sounds:
        if hashlib.sha256(sound.read_bytes()).hexdigest() not in hashes:
            raise SystemExit(f'Missing or altered Adhan recording: {sound.name}')
    if not abis or not abis.issubset({'arm64-v8a', 'x86_64'}):
        raise SystemExit(f'Unexpected or missing Android architectures: {sorted(abis)}')
    for abi in abis:
        if f'lib/{abi}/libislamic_core.so' not in apk.namelist():
            raise SystemExit(f'Missing Rust calculation library for {abi}')
size = args.apk.stat().st_size
report = {'apk': str(args.apk), 'bytes': size, 'MiB': round(size / 1024**2, 2),
          'architectures': sorted(abis), 'packagedBytes': dict(groups),
          'verifiedOfflinePages': len(manifest['bundledZstdSha256']), 'verifiedDuaPages': len(dua_pages),
          'verifiedCities': count, 'verifiedNotificationSounds': len(android_sounds)}
if args.baseline:
    baseline = args.baseline.stat().st_size
    report.update(baselineBytes=baseline, savedBytes=baseline-size, reductionPercent=round((baseline-size) / baseline * 100, 1))
print(json.dumps(report, indent=2))
