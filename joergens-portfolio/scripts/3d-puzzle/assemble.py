"""Step 2: rebuild every animal from the blocks of every other one with a beam search.

Blocks are added one at a time next to blocks already placed. Neighbours must be
allowed to connect (ears-head-body-feet, or the same part), and a new block must touch
one that is already there: their surfaces have to meet on the shared cube face, since a
sliver can sit in the next cell without reaching it. Blocks are scored by how well their
shape and body part suit the cell, and by how firmly they are attached.
"""
import os
HERE=os.path.dirname(os.path.abspath(__file__))
import pickle,itertools,numpy as np,time
from multiprocessing import Pool
E,H,B,F=0,1,2,3
OK=np.eye(4,dtype=bool)
for a,b in((E,H),(H,B),(B,F)): OK[a,b]=OK[b,a]=True
R=[]
for p in itertools.permutations(range(3)):
    for s in itertools.product((1,-1),repeat=3):
        M=np.zeros((3,3),int)
        for i in range(3):M[i,p[i]]=s[i]
        if round(np.linalg.det(M))==1:R.append(M)
R.sort(key=lambda M:-np.trace(M))
K=5;g=np.array(list(itertools.product(range(K),repeat=3)))-2
IDX=[((g@M)+2)@np.array([25,5,1]) for M in R]   # rotated[i]=occ[M^T g_i]
TOUCH=.06   # smallest contact, as a share of a cube face
FIRM=.3     # contact that counts as fully attached
N6=np.array([[0,0,-1],[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1]])
def rotated_faces(P):
    """Face samples of every block in every rotation: (block, rotation, N6 direction, sample)."""
    n=P[0]['faces'].shape[-1];u=(np.arange(n)+.5)/n-.5
    src=np.array([p['faces'] for p in P]);out=np.zeros((len(P),24,6,n*n),np.float32)
    for k,d in enumerate(N6):
        ax=np.abs(d).argmax();pts=np.zeros((n,n,3));o=[a for a in range(3) if a!=ax]
        pts[...,o[0]]=u[:,None];pts[...,o[1]]=u[None];pts=pts.reshape(-1,3)
        for r,M in enumerate(R):
            q=pts@M;ld=d@M;la=np.abs(ld).argmax();lo=[a for a in range(3) if a!=la]
            ij=np.floor((q[:,lo]+.5)*n).astype(int)
            out[:,r,k]=src[:,la,int(ld[la]>0)][:,ij[:,0],ij[:,1]]
    return out
def solve(job):
    S,src,tgt,sn,tn,W,LB=job
    P=[p for p in src]; use=[i for i,p in enumerate(P) if p['occ'].mean()>.1]
    T=[p for p in tgt if p['occ'].mean()>.12]
    # thin legs can cross the grid diagonally: add the sliver cells that link them up
    import scipy.ndimage as nd
    G=np.zeros(np.max([p['cell'] for p in tgt],0)+3,bool)
    for p in T:G[tuple(p['cell']+1)]=True
    inT={tuple(p['cell']) for p in T}
    while True:
        L,n=nd.label(G)
        if n==1:break
        best=None
        for p in tgt:
            c=tuple(p['cell'])
            if c in inT:continue
            k={L[tuple(np.add(c,d)+1)] for d in N6}-{0}
            if len(k)>1 and (best is None or p['vol']>best['vol']):best=p
        if best is None:break
        T.append(best);inT.add(tuple(best['cell']));G[tuple(best['cell']+1)]=True
    # fewer blocks than cells: give up the emptiest cells, as long as the shape stays connected
    from scipy.ndimage import label as cc
    G=np.zeros(np.max([p['cell'] for p in T],0)+1,bool)
    for p in T:G[tuple(p['cell'])]=True
    for p in sorted(T,key=lambda p:p['occ'].mean()):
        if len(T)<=len(use):break
        c=tuple(p['cell'])
        if c[2]<=3:continue
        G[c]=False
        if cc(G)[1]>1:G[c]=True
        else:T=[q for q in T if q is not p]
    po=np.array([P[i]['occ'].ravel() for i in use]);to=np.array([p['occ'].ravel() for p in T]).astype(np.float32)
    pl=np.array([P[i]['label'] for i in use]);tl=np.array([p['label'] for p in T])
    inter=np.stack([to@po[:,ix].astype(np.float32).T for ix in IDX],-1)     # cell,piece,rot
    un=to.sum(1)[:,None,None]+po.sum(1)[None,:,None]-inter
    iou=inter/un; q=iou.max(-1); w=to.mean(1)
    val=q+LB*(tl[:,None]==pl[None])
    cells=np.array([p['cell'] for p in T]);ix={tuple(c):i for i,c in enumerate(cells)}
    nbd=[[(k,ix[tuple(c+d)]) for k,d in enumerate(N6) if tuple(c+d) in ix] for c in cells]; nb=[[x for _,x in r] for r in nbd]
    RF=rotated_faces([P[i] for i in use]);opp=[int(np.where((N6==-d).all(1))[0][0]) for d in N6];cache={}
    def contact(k,p,r):   # share of the face where each block, in each rotation, meets block p (rotation r) lying in direction k
        if (k,p,r) not in cache: cache[k,p,r]=(RF[:,:,k]@RF[p,r,opp[k]])/RF.shape[-1]
        return cache[k,p,r]
    fit=iou+LB*(tl[:,None]==pl[None])[:,:,None]
    # rough prices from a relaxed assignment (auction), so perfect cubes are not wasted on edges
    from scipy.optimize import linear_sum_assignment
    n=max(val.shape);C=np.zeros((n,n));C[:val.shape[0],:val.shape[1]]=val*(.4+w[:,None])
    r,c=linear_sum_assignment(-C);ub=np.zeros(val.shape,bool)
    for a,b in zip(r,c):
        if a<val.shape[0] and b<val.shape[1]:ub[a,b]=True
    z=cells[:,2];seed=np.lexsort((cells[:,0],z))[0]
    # state: score, filled{cell:piece}, usedmask, frontier, blocked
    beams=[(0.,{},np.zeros(len(use),bool),{seed},frozenset(),[])]
    done=[]
    while beams:
        cand=[]
        for bi,(sc,fl,us,fr,bl,_) in enumerate(beams):
            if not fr: done.append(beams[bi]);continue
            order=sorted(fr,key=lambda c:(z[c]-.35*sum(n in fl for n in nb[c]),-w[c]))[:3]
            any_=False
            for c in order:
                ok=~us;touch=None
                for k,n in nbd[c]:
                    if n in fl:
                        ok=ok&OK[pl[fl[n][0]]][pl];t=contact(k,*fl[n]);touch=t if touch is None else touch+t
                if not ok.any(): continue
                v=(fit[c]+.5*ub[c][:,None])*(.4+w[c])
                if touch is not None:
                    best=np.max([contact(k,*fl[n]) for k,n in nbd[c] if n in fl],0)
                    v=np.where(best>=TOUCH,v+.25*np.minimum(1,touch/FIRM),-1)
                r=v.argmax(1);v=np.where(ok,v.max(1),-1)
                for p in np.argpartition(-v,min(4,len(v)-1))[:4]:
                    if v[p]>0: cand.append((sc+v[p],bi,c,p,int(r[p])));any_=True
            if not any_: # nothing may connect here: leave these cells open
                b=beams[bi];cand.extend((sc,bi,c,-1,0) for c in order[:1])
        cand.sort(key=lambda t:-t[0]);new=[];seen=set()
        for s,bi,c,p,r in cand:
            sc,fl,us,fr,bl,sq=beams[bi]
            f2=dict(fl);u2=us;fr2=set(fr);fr2.discard(c);b2=bl
            if p>=0:
                f2[c]=(p,r);u2=us.copy();u2[p]=True
                fr2|={n for n in nb[c] if n not in f2};b2=bl-set(nb[c]);sq=sq+[(c,p,r)]
            else:b2=bl|{c}
            k=(frozenset(f2.items()),b2,)
            if k in seen: continue
            seen.add(k);new.append((s,f2,u2,fr2,b2,sq))
            if len(new)==W:break
        beams=new
    best=max(done,key=lambda b:b[0]);sq=best[5]
    ov=sum(inter[c,p,r] for c,p,r in sq);vt=sum(p['occ'].sum() for p in tgt);ex=sum(po[p].sum() for c,p,r in sq)-ov
    steps=[[int(use[p]),*map(int,cells[c]),int(r)] for c,p,r in sq]
    return sn,tn,steps,dict(cells=len(T),placed=len(sq),avail=len(use),score=round(float(ov/(vt+ex)),3),label=round(float(np.mean([tl[c]==pl[p] for c,p,r in sq])),2))
if __name__=='__main__':
    S,out=pickle.load(open(f'{HERE}/blocks.pkl','rb'));W=32;LB=.35
    jobs=[(S,out[a]['pieces'],out[b]['pieces'],a,b,W,LB) for a in out for b in out if a!=b]
    t=time.time()
    with Pool(4) as p: r=p.map(solve,jobs,1)
    for a,b,s,m in r: print(a,'->',b,m)
    print(round(time.time()-t),'s');pickle.dump(r,open(f'{HERE}/assemblies.pkl','wb'))
