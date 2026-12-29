from pathlib import Path
import json, hashlib, tarfile, zipfile, shutil
base=Path(__file__).resolve().parent
out=base/'release'
out.mkdir(exist_ok=True)
app=base/'apps'/'tobook'
spec=json.loads((app/'app.json').read_text(encoding='utf-8'))
ver=spec['version']
name=f'tobook@{ver}.tgz'
data=(base/'dist'/name).read_bytes()
icon=(app/'icon.png').read_bytes()
def sha(blob):
    return hashlib.sha256(blob).hexdigest()
with tarfile.open(base/'dist'/name) as z:
    for m in z:
        assert m.name.split('/')[0]=='package' and '..' not in m.name and (m.isfile() or m.isdir())
    for file in ('record.js','screen.js','bmw.js','NOTICE','main.js'):
        path='app.js' if file=='main.js' else file
        assert (app/file).read_bytes() in z.extractfile('package/javascript/'+path).read()
    assert z.extractfile('package/rhmiData/variantGroups/Common/images/tobook_icon.png').read()==icon
    manifest=json.load(z.extractfile('package/manifest.json'))['proxies']
    for k,s in spec['signals'].items():
        e=manifest[k]
        assert e['instances']==s.get('_instances','1')
        assert e.get('methods',[])==s.get('_methods',[])
        assert e.get('broadcasts',[])==s.get('_broadcasts',[])
        for f,value in s.items():
            if not f.startswith('_'): assert e['attributes'][f]==value
    assert 'ServicehistoryErase' not in str(manifest)
desc=dict(id='tobook',kind='app',title=spec['title'],version=ver,description=spec['description'],
          mguHmi=['ID7'],uninstallable=True,icon='tobook.png',iconSha256=sha(icon),
          artifact=dict(name=name,url=name,size=len(data),sha256=sha(data)),
          author='custom',highest=ver,requires={})
catalog=json.dumps(dict(schema=2,components=[desc]),ensure_ascii=False,indent=2)+'\n'
prefix='mgu-repo/tobook/'
usb=out/f'TO-Book-{ver}-USB.zip'
source=out/f'TO-Book-{ver}-source.zip'
with zipfile.ZipFile(usb,'w',zipfile.ZIP_DEFLATED) as z:
    z.writestr(prefix+'catalog.json',catalog.encode('utf8'))
    z.writestr(prefix+'tobook.png',icon)
    z.writestr(prefix+name,data)
    z.write(base/'README.md','README.md')
    z.write(base/'kit/LICENSE.kit','LICENSE.kit')
with zipfile.ZipFile(usb) as z:
    assert z.testzip() is None
    d=json.loads(z.read(prefix+'catalog.json'))['components'][0]
    assert sha(z.read(prefix+d['artifact']['url']))==d['artifact']['sha256']
    assert sha(z.read(prefix+d['icon']))==d['iconSha256']
with zipfile.ZipFile(source,'w',zipfile.ZIP_DEFLATED) as z:
    for root in ['apps','kit']:
        for p in (base/root).rglob('*'):
            if p.is_file() and '__pycache__' not in p.parts and p.suffix!='.pyc':
                z.write(p,p.relative_to(base).as_posix())
    for n in ('README.md','icon.js','test.js','smoke.js','package.py'):
        z.write(base/n,n)
with zipfile.ZipFile(source) as z:
    assert z.testzip() is None
for src,dst in [(base/'README.md','TO-Book-RU.md'),(base/'dist'/f'tobook@{ver}.mgu',f'tobook@{ver}.mgu'),
                (base/'confirm.png','TO-Book-preview.png')]:
    shutil.copyfile(src,out/dst)
for p in sorted(out.iterdir()):
    print(p.name,p.stat().st_size,sha(p.read_bytes()))
