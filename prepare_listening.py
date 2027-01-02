"""Prepare only local PCM inputs for the listening benchmark. Run from the repository root."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import csv
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tarfile
import zipfile

RATE = 16000


def sources(folder):
    with zipfile.ZipFile(folder / 'sample-data.zip') as z:
        base = 'jukebox/sample-data/'
        metadata = json.loads(z.read(base+'metadata.json'))
        files = {row[1]: (row[0], row[2]) for row in json.loads(z.read(base+'manifest.json'))['rows']}
        vocals = [m for m in metadata if m['Audio_type']=='Vocal']
        assert len(vocals)==58
        for m in sorted(vocals, key=lambda row:row['Id']):
            assert int(m['Date'][:4]) <= 1922
            name, expected = files[m['Id']]
            content = z.read(base+'audio/'+name)
            assert hashlib.md5(content, usedforsecurity=False).hexdigest()==expected
            yield 'song',name,m['Date'][:4],name,content

    books = {}
    with tarfile.open(folder/'test-clean.tar.gz','r|gz') as tar:
        for member in tar:
            if not member.isfile() or not member.name.endswith('.flac'):
                continue
            name = Path(member.name).name
            speaker = name.split('-')[0]
            data = tar.extractfile(member).read()
            # FLAC STREAMINFO gives the sample rate and total sample count.
            info = int.from_bytes(data[18:26], 'big')
            assert data[:4]==b'fLaC' and data[4]&127==0 and info>>44==RATE
            group = books.setdefault(speaker, [])
            group.append((-(info % (1<<36)),name,data))
            group.sort()
            del group[10:]
    assert len(books)==40
    for speaker,group in sorted(books.items()):
        assert len(group)==10
        for count,name,content in group:
            assert -count>=5*RATE
            yield 'speech',name,speaker,speaker,content
    books.clear()

    with zipfile.ZipFile(folder/'ESC-50.zip') as z:
        meta = next(n for n in z.namelist() if n.endswith('/meta/esc50.csv'))
        base = meta.split('/meta/')[0]
        rows = list(csv.DictReader(io.StringIO(z.read(meta).decode())))
        assert len(rows)==2000 and len(set(r['category'] for r in rows))==50
        for r in sorted(rows,key=lambda row:(row['category'],row['filename'])):
            name = r['filename']
            yield 'sound',name,r['category'],r['src_file'],z.read(base+'/audio/'+name)


def decode(index, item, folder):
    domain, name, label, source, data = item
    raw = subprocess.run(['ffmpeg','-nostdin','-v','error','-threads','1',
        '-i','pipe:0','-map','0:a:0','-ac','1','-ar',str(RATE),'-f','f32le','pipe:1'],
        input=data,stdout=subprocess.PIPE,check=True).stdout
    assert len(raw)%4==0 and len(raw)>=5*RATE*4, name
    # Temporary files are opaque indices, never paths from the source archives.
    (folder/f'{index}.f32').write_bytes(raw)
    return dict(index=index,domain=domain,file=name,label=label,source=source,
                sha256=hashlib.sha256(data).hexdigest(),samples=len(raw)//4)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('archives',type=Path)
    p.add_argument('cache',type=Path)
    args=p.parse_args()
    args.cache.mkdir(exist_ok=True,parents=True)
    with ThreadPoolExecutor(max_workers=5) as pool:
        jobs=[]
        for i,item in enumerate(sources(args.archives)):
            jobs.append(pool.submit(decode,i,item,args.cache))
            if i>=12:
                jobs[i-12].result()
            if i%250==0:
                print('Reading source', i,flush=True)
        rows=[j.result() for j in jobs]
    assert len(rows)==2458 and len(set(r['file'] for r in rows))==len(rows)
    (args.cache/'manifest.json').write_text(json.dumps(rows))
    print(len(rows),'decoded into the local cache')
