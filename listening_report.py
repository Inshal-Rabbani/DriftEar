"""Audit and aggregate the two raw CSVs with no third-party packages or audio."""
import argparse
from collections import Counter, defaultdict
import csv
import hashlib
from pathlib import Path

DOMAINS = ('song', 'speech', 'sound')
EDITS = ('switch', 'dip', 'mute')
ISSUES = {'jukebox-134611_1.mp3', 'jukebox-15222_1.mp3'}
MODES = ('event', 'marker')


def load(folder):
    def read(name):
        with (folder/name).open(newline='') as f:
            return list(csv.DictReader(f))
    meta = read('listening_sources.csv')
    assert len(meta)==len(set(x['file'] for x in meta))==2458
    assert Counter(x['domain'] for x in meta)=={'song':58,'speech':400,'sound':2000}
    assert set(Counter(x['label'] for x in meta if x['domain']=='speech').values())=={10}
    assert set(Counter(x['label'] for x in meta if x['domain']=='sound').values())=={40}
    items = {r['file']:r for r in meta}
    trials = read('listening_trials.csv')
    blocks=defaultdict(dict)
    for r in trials:
        n=int(r['seconds'])
        name=r['file']
        kind=r['condition']
        a=items[name]
        assert r['domain']==a['domain'] and int(a['samples'])>=16000*n
        assert (n,float(r['at_s']),int(r['reference'])) in [(5,3.5,3),(10,6.5,4)]
        if kind=='switch':
            b=items[r['donor']]
            assert a['domain']==b['domain'] and a['source']!=b['source']
            assert int(b['samples'])>=16000*n
            if a['domain']=='sound': assert a['label']!=b['label']
        else:
            assert not r['donor']
        key=(n,name)
        assert kind not in blocks[key]
        for field in ('marker_onsets','event_onsets'):
            if field=='event_onsets' and r[field]=='unavailable': continue
            times=parse(r[field])
            assert times==sorted(set(times)) and all(0<=t<n for t in times)
        blocks[key][kind]=r
    assert set(k for n,k in blocks if n==5)==set(items)
    for (n,k),block in blocks.items():
        assert set(block)==set(EDITS)|{'control'}
        assert len(set(r['event_onsets']=='unavailable' for r in block.values()))==1
        if n==5:
            donor=block['switch']['donor']
            valid=min(int(items[i]['samples']) for i in (k,donor))>=160000
            assert ((10,k) in blocks)==valid
            if valid: assert blocks[10,k]['switch']['donor']==donor
    return meta,blocks


def parse(s):
    return [] if not s else [float(x) for x in s.split('|')]


def hit(r,mode,window):
    times=r[mode+'_onsets']
    if times=='unavailable': return None
    return any(window=='any' or abs(t-float(r['at_s']))<=float(window)+1e-9 for t in parse(times))


def counts(batch,mode,window):
    ok=[b for b in batch if b['control'][mode+'_onsets']!='unavailable']
    n=len(ok)
    false=sum(hit(b['control'],mode,window) for b in ok)
    edit_hits={k:sum(hit(b[k],mode,window) for b in ok) for k in EDITS}
    total=sum(edit_hits.values())
    # All three edits receive equal weight. Each control contributes only once.
    tp_only=sum(hit(b[k],mode,window) and not hit(b['control'],mode,window) for b in ok for k in EDITS)
    return dict(pairs=len(batch),usable=n,unavailable=len(batch)-n,
                **{k+'_hits':v for k,v in edit_hits.items()}, hits=total, missed=3*n-total,
                control_flags=false, control_clear=n-false, new_hits=tp_only,
                recall=total/(3*n),control_rate=false/n,
                balanced=(total+3*(n-false))/(6*n),
                failures_counted_wrong=(total+3*(n-false))/(6*len(batch)))


def aggregate(blocks):
    for duration in (5,10):
        for g in (*DOMAINS,'pooled'):
            batch=[v for (n,k),v in blocks.items() if n==duration and (g=='pooled' or v['control']['domain']==g)]
            if not batch: continue
            for mode in MODES:
                for w in ('0.30','0.15','0.50','any'):
                    yield dict(seconds=duration,domain=g,detector=mode,tolerance=w,**counts(batch,mode,w))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('directory',nargs='?',type=Path,default=Path('.'))
    p.add_argument('--check',action='store_true',help='compare with the committed aggregate file')
    args=p.parse_args()
    folder=args.directory
    meta,blocks=load(folder)
    stats=list(aggregate(blocks))
    path=folder/'listening_metrics.csv'
    lines=[','.join(stats[0])]
    for row in stats:
        lines.append(','.join(f'{x:.8f}' if isinstance(x,float) else str(x) for x in row.values()))
    text='\n'.join(lines)+'\n'
    if args.check:
        assert path.read_text()==text
        for file,digest in [('engine.mjs','3889a1fbf3a715e3f57b7e7b8c43a48ddc292048ec8b6146fe2071f29275fa17'),
                            ('track.mjs','7801726bfd2f643dbe0d1131fc00c1b8abe6c88baa8e72cd51f3ba860818cec0')]:
            assert hashlib.sha256(Path(__file__).with_name(file).read_bytes()).hexdigest()==digest
    else: path.write_text(text)
    for s in stats:
        if s['tolerance']=='0.30':
            print(s['seconds'],s['domain'],s['detector'],s['usable'],'of',s['pairs'],
                  'balanced %.2f%%, recall %.2f%%, control %.2f%%'%(100*s['balanced'],100*s['recall'],100*s['control_rate']))
    # Pair each attempted edit with the corresponding unedited window.
    edits=[(b['control'],b[k]) for (n,_),b in blocks.items() if n==5
           and b['control']['event_onsets']!='unavailable' for k in EDITS]
    for label,check in [('changed',lambda r:r['changed_samples']=='1'),
                        ('initial difference at least -50 dBFS',lambda r:float(r['initial_delta_dbfs'])>=-50)]:
        matched=[(a,b) for a,b in edits if check(b)]
        hits=sum(hit(b,'event','0.30') for a,b in matched)
        flags=sum(hit(a,'event','0.30') for a,b in matched)
        print(label,len(matched),hits,flags,'balanced %.2f%%'%(50*(1+(hits-flags)/len(matched))))
    for a,b in edits:
        if b['changed_samples']=='0':
            assert all(a[k]==b[k] for k in ['event_onsets','marker_onsets'])
    for mode in MODES:
        group=[s for s in stats if s['seconds']==5 and s['detector']==mode and s['domain']!='pooled' and s['tolerance']=='0.30']
        print('Macro',mode,*[f'{k} {sum(s[k] for s in group)*100/3:.2f}%' for k in ['balanced','recall','control_rate','failures_counted_wrong']])
        clean=[b for (n,name),b in blocks.items() if n==5 and b['control']['domain']=='song'
               and not {name,b['switch']['donor']}&ISSUES]
        print('Without warned MP3s (including donors)',mode,len(clean),counts(clean,mode,'0.30')['balanced'])


if __name__=='__main__':
    main()
