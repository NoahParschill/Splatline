import json,sys,re
def load(path):
    s=open(path).read()
    i=s.index('{"ccr"'); j=s.rindex('}}')+2
    return json.loads(s[i:j])['ccr']
if __name__=='__main__':
    d=load(sys.argv[1])
    print(len(d['data']), d.get('has_more'), d.get('first_id'), d.get('last_id'))
    for e in d['data']:
        k=[x for x in e if x!='created_at'][0]
        v=e[k]
        m=v.get('message') or v.get('internal_anthropic_catchall',{}).get('message')
        if not m: print(e['created_at'],k,'?'); continue
        for c in m.get('content',[]) if isinstance(m.get('content'),list) else [{'type':'text','text':m.get('content')}]:
            t=c.get('type')
            if t=='text': print(e['created_at'][:19],k,'TEXT',c['text'][:200].replace('\n',' '))
            elif t=='tool_use': print(e['created_at'][:19],k,'TOOL',c['name'],json.dumps(c['input'])[:200])
            elif t=='tool_result': print(e['created_at'][:19],k,'RES',str(c.get('content'))[:120].replace('\n',' '))
