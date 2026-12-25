"""Step 3: check the assemblies and write the files the page loads."""
import pickle,json,numpy as np,os
from assemble import HERE, R,OK
S,out=pickle.load(open(f'{HERE}/blocks.pkl','rb'));res=pickle.load(open(f'{HERE}/assemblies.pkl','rb'))
D=os.path.join(HERE,'../../public/models/3d-puzzle');os.makedirs(D,exist_ok=True)
Q=20000
man=dict(quant=Q,labels=['Ears','Head','Body','Feet'],rotations=[[int(v) for v in M.ravel()] for M in R],animals={},assemblies={})
for n,a in out.items():
    vs=[];ix=[];ps=[]
    for p in a['pieces']:
        v=np.round(p['v']*Q).astype(int);f=p['f']
        ps.append([p['label'],*map(int,p['cell']),len(v),len(f)]);vs.append(v);ix.append(f)
    m=a['mesh'];mv=(m.vertices-a['origin']-S/2)/S          # in cells, cell centres on integers
    V=np.vstack(vs).astype('<i2');I=np.vstack(ix).astype('<u2')
    G=np.round(mv*1000).astype('<i2');GI=m.faces.astype('<u2')
    b=V.tobytes()+I.tobytes()+G.tobytes()+GI.tobytes();open(f'{D}/{n}.bin','wb').write(b)
    man['animals'][n]=dict(pieces=ps,verts=len(V),tris=len(I),ghostVerts=len(G),ghostTris=len(GI),min=[round(float(x),2) for x in mv.min(0)],max=[round(float(x),2) for x in mv.max(0)])
for s,t,steps,m in res:
    lab=[p['label'] for p in out[s]['pieces']];at={tuple(x[1:4]):lab[x[0]] for x in steps}
    assert len({x[0] for x in steps})==len(steps)==len(at)
    seen=set()
    for x in steps:                      # connected as built, and every neighbour allowed
        c=x[1:4];nb=[tuple(np.add(c,d)) for d in ((1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1))]
        assert not seen or any(k in seen for k in nb); seen.add(tuple(c))
        assert all(OK[at[tuple(c)],at[k]] for k in nb if k in at)
    man['assemblies'][f'{s}-{t}']=dict(match=m['score'],steps=steps);print(s,t,m)
json.dump(man,open(f'{D}/puzzle.json','w'),separators=(',',':'))
