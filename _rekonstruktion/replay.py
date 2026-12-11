# Chronological replay of the old session into a real directory (Write/Edit/Read + file-modifying shell cmds).
import json,glob,re,os,sys,subprocess,collections,shutil
from parse import load
R=os.path.abspath(sys.argv[1]); SCR=os.path.abspath('replay-scratch')
for d in (R,SCR):
    shutil.rmtree(d,ignore_errors=True); os.makedirs(d)
ROOT_RE=re.compile(r'^(?:[A-Za-z]:|/c)?[\\/]+Users[\\/]+Noah[\\/]+paintball-claude(?:[\\/]+(.*))?$',re.I)
def rel(p):
    m=ROOT_RE.match(p or '')
    return (m.group(1) or '').replace('\\','/') if m else None
def tr(cmd):
    for a in ['C:/Users/Noah/paintball-claude','C:\\Users\\Noah\\paintball-claude','/c/Users/Noah/paintball-claude','$env:USERPROFILE\\paintball-claude','~/paintball-claude','C:\\\\Users\\\\Noah\\\\paintball-claude']:
        cmd=cmd.replace(a,R)
    cmd=re.sub(r'C:[/\\]+Users[/\\]+Noah[/\\]+AppData[/\\]+Local[/\\]+Temp[/\\]+claude[/\\]+s[/\\]+196899153592[/\\]+scratchpad',SCR,cmd)
    cmd=cmd.replace('/c/Users/Noah/AppData/Local/Temp/claude/s/196899153592/scratchpad',SCR)
    return cmd
events=[]
for f in sorted(glob.glob('ev/p*.txt'),reverse=True): events+=load(f)['data']
os.symlink(os.path.abspath('nm/node_modules'),os.path.join(R,'node_modules'))
NEU=os.path.join(SCR,'paintball-neu'); os.makedirs(NEU,exist_ok=True)
uses={}; stats=collections.Counter(); drift=[]; fails=[]
def path(p): return os.path.join(R,p)
def cur(p):
    try: return open(path(p),encoding='utf-8').read()
    except Exception: return None
def put(p,s):
    os.makedirs(os.path.dirname(path(p)) or R,exist_ok=True); open(path(p),'w',encoding='utf-8',newline='').write(s)
def sync(p,truth,t,why):
    c=cur(p)
    if c is not None and c!=truth: drift.append((t,p,why))
    if c!=truth: put(p,truth)
MOD=re.compile(r"sed -i|open\([^)]*,\s*['\"][wa]|write_text|\.write\(|\bmv |\bcp |\brm |cat >|tee |perl -pi")
env=dict(os.environ,PATH=os.path.abspath('shim')+':'+os.environ['PATH'],HOME=SCR)
for e in events:
    k=[x for x in e if x!='created_at'][0]; v=e[k]
    inner=v.get('internal_anthropic_catchall',v)
    m=v.get('message') or inner.get('message') or {}
    cs=m.get('content') if isinstance(m.get('content'),list) else []
    for c in cs:
        if c.get('type')=='tool_use': uses[c['id']]=c
    tur=inner.get('tool_use_result')
    for c in cs:
        if c.get('type')!='tool_result' or c['tool_use_id'] not in uses: continue
        u=uses[c['tool_use_id']]; n=u['name']; inp=u['input']; t=e['created_at']
        if c.get('is_error') and n not in ('Bash','PowerShell'): continue
        if n=='PowerShell':
            cmd=inp.get('command','')
            if 'paintball-claude' in cmd and "Replace('node --test test/node/'" in cmd:
                q=path('package.json'); t0=open(q).read(); open(q,'w').write(t0.replace('node --test test/node/','node --test '+chr(92)+'"test/node/*.test.mjs'+chr(92)+'"')); stats['ps']+=1
            if 'animation.test.mjs' in cmd and '// rest pose' in cmd:
                q=path('test/node/animation.test.mjs'); t0=open(q).read()
                open(q,'w').write(t0.replace("    action.play();\n    mixer.update(0);\n    const a = snapshot(c.bones);","    const a = snapshot(c.bones); // rest pose\n    action.play();")); stats['ps']+=1
            if 'Copy-Item' in cmd and 'SPEC.md' in cmd and 'paintball-claude' in cmd and os.path.exists(os.path.join(NEU,'SPEC.md')):
                shutil.copy(os.path.join(NEU,'SPEC.md'),path('SPEC.md')); stats['ps']+=1
            continue
        if n=='Bash':
            cmd=inp.get('command','')
            if re.search(r'npm install ws@8 --save',cmd) and os.path.exists(path('package.json')):
                pj=open(path('package.json')).read()
                if '"ws"' not in pj:
                    pj=pj.replace('"three": "^0.187.0"\n','"three": "^0.187.0",\n    "ws": "^8.23.1"\n'); open(path('package.json'),'w').write(pj); stats['npm-ws']+=1
            if not MOD.search(cmd): continue
            if 'paintball-claude' not in cmd and not re.match(r'\s*(python|sed|cat >|cp|mv|rm|perl)',cmd): 
                # relies on default cwd; still run (cwd = project)
                pass
            try:
                r=subprocess.run(['bash','-c',tr(cmd)],cwd=R,env=env,capture_output=True,text=True,timeout=60)
                stats['bash-ok' if r.returncode==0 else 'bash-fail']+=1
                if r.returncode!=0: fails.append((t,tr(cmd)[:300],r.stderr[-300:]+' ##OUT '+r.stdout[-300:]))
            except subprocess.TimeoutExpired:
                stats['bash-timeout']+=1; fails.append((t,cmd[:200],'timeout'))
            continue
        if not isinstance(tur,dict): continue
        fp=inp.get('file_path') or tur.get('filePath') or ''
        p=rel(fp)
        if not p:
            q=None
            if re.search(r'scratchpad[\\/]',fp): q=os.path.join(SCR,re.split(r'scratchpad[\\/]',fp)[-1].replace('\\','/'))
            if re.search(r'paintball-neu[\\/]SPEC.md',fp): q=os.path.join(NEU,'SPEC.md')
            if q and n=='Write': os.makedirs(os.path.dirname(q),exist_ok=True); open(q,'w').write(inp['content'])
            if q and n=='Edit' and tur.get('originalFile') is not None:
                o=tur['originalFile']; a,b=inp['old_string'],inp['new_string']
                open(q,'w').write(o.replace(a,b) if inp.get('replace_all') else o.replace(a,b,1))
            continue
        if n=='Write':
            put(p,inp['content']); stats['write']+=1
        elif n=='Edit':
            o=tur.get('originalFile')
            if o is not None: sync(p,o,t,'edit-orig')
            s=cur(p)
            if s is None: stats['edit-nobase']+=1; continue
            a,b=inp['old_string'],inp['new_string']
            if a not in s: stats['edit-miss']+=1; drift.append((t,p,'edit-miss')); continue
            put(p,s.replace(a,b) if inp.get('replace_all') else s.replace(a,b,1)); stats['edit']+=1
        elif n=='Read':
            fi=tur.get('file') or {}
            cont=fi.get('content')
            if cont is None or tur.get('type') not in (None,'text'): continue
            st=fi.get('startLine',1); nl=fi.get('numLines'); tl=fi.get('totalLines')
            if st==1 and nl==tl: sync(p,cont,t,'read-full'); stats['read-full']+=1
            else:
                s=cur(p)
                if s is None: stats['read-part-nobase']+=1; continue
                L=s.split('\n'); part=cont.split('\n')
                if len(L)!=tl or L[st-1:st-1+len(part)]!=part: drift.append((t,p,'read-part-mismatch'))
                stats['read-part']+=1
json.dump({'stats':stats,'drift':drift,'fails':fails},open('replay-report.json','w'),indent=1)
print(stats); print('drift',len(drift),'fails',len(fails))
