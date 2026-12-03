"""Fetch the pinned engine binary and source; never execute downloaded code here."""
import hashlib, json, pathlib, urllib.request, tarfile, subprocess


def download(url, target, expected=None):
    with urllib.request.urlopen(url, timeout=60) as response:
        data = response.read()
    digest = hashlib.sha256(data).hexdigest()
    if expected and digest != expected:
        raise SystemExit('Pinned engine checksum mismatch')
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return digest


def main():
    pin = json.loads(pathlib.Path('config/android-engine-diagnostic.json').read_text())
    output = pathlib.Path('engine-diagnostic-source')
    output.mkdir(exist_ok=True)
    extractor = pin['extractor']
    download('https://jitpack.io/com/github/libre-tube/NewPipeExtractor/894ae97/NewPipeExtractor-894ae97.jar',
             pathlib.Path('artifacts/vyde/modules/vyde-media/diagnostic-libs/extractor.jar'), extractor['sha256'])
    # Include complete pinned upstream trees, including license/build inputs.
    for name in ('extractor', 'libretube'):
        entry = pin[name]
        download(entry['repository'].replace('https://github.com/', 'https://codeload.github.com/') + '/tar.gz/' + entry['revision'], output / (name + '-source.tar.gz'))
    # Rhino is MPL-2.0; carry the exact dependency source alongside the prototype.
    for name in ('rhino', 'rhino-engine'):
        download(f'https://repo.maven.apache.org/maven2/org/mozilla/{name}/1.8.1/{name}-1.8.1-sources.jar', output / (name + '-sources.jar'))
    subprocess.run(['git', 'archive', '--format=tar.gz', '--output=' + str(output / 'vyde-source.tar.gz'), 'HEAD'], check=True)
    (output / 'engine-provenance.json').write_text(json.dumps(pin, indent=2) + '\n')
    print('Verified pinned engine binary; prepared matching application/upstream source archives.')


if __name__ == '__main__':
    main()
