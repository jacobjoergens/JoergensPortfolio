"""Improves a finished assembly: fills the cells the beam search left open and swaps blocks.

A leftover block goes into an open cell if it may. If none may, a placed block that fits
is moved there and a leftover takes its old place, or failing that a block from deep
inside, where an open cell can't be seen. Every change keeps the same rules as the beam
search, and all blocks stay connected through real contact.
"""
import numpy as np
from rules import IDX,N6,OK,TOUCH,FIRM,suits,rotated_faces
SEEN=9.   # extra value of filling a cell that can be seen
OPP=[int(np.where((N6==-d).all(1))[0][0]) for d in N6]
def merged(pieces,least,keep):
    """One entry per grid cell: cells can hold several separate bits."""
    out={}
    for p in pieces:out.setdefault(tuple(int(v) for v in p['cell']),[]).append(p)
    r=[]
    for c,ps in out.items():
        occ=np.any([p['occ'] for p in ps],0)
        if occ.mean()>=least or c in keep:r.append((c,occ,max(ps,key=lambda p:p['vol'])['label']))
    return r
class State:
    def __init__(s,src,tgt,steps,LB):
        T=merged(tgt,.04,{tuple(x[1:4]) for x in steps});s.cells=[c for c,_,_ in T];s.ix={c:i for i,c in enumerate(s.cells)}
        s.nb=[[(k,s.ix[n]) for k,d in enumerate(N6) if (n:=tuple(int(v) for v in np.add(c,d))) in s.ix] for c in s.cells]
        s.pl=np.array([p['label'] for p in src]);tl=np.array([l for _,_,l in T])
        to=np.array([o.ravel() for _,o,_ in T]).astype(np.float32);po=np.array([p['occ'].ravel() for p in src]);size=np.maximum(1,po.sum(1))
        s.inter=np.stack([to@po[:,i].astype(np.float32).T for i in IDX],-1)
        un=to.sum(1)[:,None,None]+size[None,:,None]-s.inter
        allowed,bonus=suits(tl[:,None],s.pl[None])
        s.w=to.mean(1);s.tl=tl
        s.unary=(s.inter/un+LB*bonus[:,:,None]+.4)*(.3+s.w[:,None,None])
        s.inside=np.array([len(n)==6 for n in s.nb])
        s.show=~s.inside&((s.w>.12)|((s.w>.05)&(s.tl==3)))   # slivers only count at the feet, where the tips are missed
        s.unary+=np.where(s.show,SEEN,0)[:,None,None]
        s.unary[~allowed]=-np.inf;s.unary[:,po.sum(1)<2]=-np.inf
        s.RF=rotated_faces(src);s.at={};s.free=np.ones(len(src),bool);s.ct={};s.log=[]
    def options(s,c,ps):
        """Value of putting each block of ps, in each rotation, in cell c."""
        v=s.unary[c,ps].copy();best=np.zeros_like(v)
        for k,n in s.nb[c]:
            if n not in s.at:continue
            q,r=s.at[n];t=s.RF[ps][:,:,k]@s.RF[q,r,OPP[k]]/s.RF.shape[-1]
            v+=.15*np.minimum(1,t/FIRM);best=np.maximum(best,t);v[~OK[s.pl[q]][s.pl[ps]]]=-np.inf
        v[best<TOUCH]=-np.inf
        return v
    def put(s,c,p,r):
        s.log.append((c,None));s.at[c]=(p,r);s.free[p]=False
        for k,n in s.nb[c]:
            if n in s.at:
                q,u=s.at[n];s.ct[c,n]=s.ct[n,c]=float(s.RF[p,r,k]@s.RF[q,u,OPP[k]])/s.RF.shape[-1]
    def take(s,c):
        p,r=s.at.pop(c);s.free[p]=True;s.log.append((c,(p,r)))
        for _,n in s.nb[c]:s.ct.pop((c,n),0);s.ct.pop((n,c),0)
        return p
    def undo(s):
        log=s.log;s.log=[]
        for c,old in reversed(log):
            if old is None:s.take(c)
            else:s.put(c,*old)
        s.log=[]
    def total(s,cs):
        """Value of these cells and of their contacts."""
        v=0;seen=set()
        for c in cs:
            if c in s.at:v+=s.unary[(c,*s.at[c])]
            for _,n in s.nb[c]:
                if (c,n) in s.ct and (n,c) not in seen:seen.add((c,n));v+=.15*min(1,s.ct[c,n]/FIRM)
        return v
    def connected(s):
        a=next(iter(s.at));seen={a};todo=[a]
        while todo:
            c=todo.pop()
            for _,n in s.nb[c]:
                if n not in seen and s.ct.get((c,n),0)>=TOUCH:seen.add(n);todo.append(n)
        return len(seen)==len(s.at)
    def best(s,c,ps):
        if len(ps)==0:return None
        v=s.options(c,ps);i=int(v.argmax());v=v.flat[i]
        return (int(ps[i//24]),i%24) if np.isfinite(v) else None
    def attempt(s,cs,change,extra=()):
        cs=dict.fromkeys([*cs,*extra])
        before=s.total(cs);s.log=[]
        if change() and s.total(cs)>before+1e-6 and s.connected():s.log=[];return True
        s.undo();return False
    def fill(s,c):
        def direct():
            o=s.best(c,np.flatnonzero(s.free))
            if o:s.put(c,*o)
            return bool(o)
        if s.attempt([c],direct):return True
        cs=[d for d in s.at];ps=np.array([s.at[d][0] for d in cs]);v=s.options(c,ps)
        for i in np.argsort(-v.max(1))[:40]:
            if not np.isfinite(v[i].max()):break
            d=cs[i]
            def shift():
                p=s.take(d);o=s.best(c,np.array([p]))
                if not o:return False
                s.put(c,*o);o=s.best(d,np.flatnonzero(s.free))
                if o:s.put(d,*o)
                return bool(o) or bool(s.inside[d])
            if s.attempt([c,d],shift):return True
        if not s.show[c]:return False
        deep=[d for d in s.at if s.inside[d]]
        for i in np.argsort(-v.max(1))[:25]:
            d=cs[i]
            if not np.isfinite(v[i].max()) or s.inside[d]:continue
            w=s.options(d,np.array([s.at[e][0] for e in deep])).max(1)
            for j in np.argsort(-w)[:6]:
                e=deep[j]
                def chain():
                    p=s.take(d);o=s.best(c,np.array([p]))
                    if not o:return False
                    s.put(c,*o);q=s.take(e);o=s.best(d,np.array([q]))
                    if not o:return False
                    s.put(d,*o);o=s.best(e,np.flatnonzero(s.free))
                    if o:s.put(e,*o)
                    return True
                if np.isfinite(w[j]) and s.attempt([c,d,e],chain):return True
        # the block next to the gap may not reach its edge: change that one too
        home={s.at[e][0]:e for e in deep}
        pool=lambda:np.concatenate([np.flatnonzero(s.free),[p for p,e in home.items() if s.at.get(e,(-1,))[0]==p]]).astype(int)
        for _,n in s.nb[c]:
            if n not in s.at or s.inside[n]:continue
            s.log=[];s.take(n);ps=pool();v=s.options(n,ps);s.undo()
            for i in np.argsort(-v,None)[:150]:
                if not np.isfinite(v.flat[i]):break
                p,r=int(ps[i//24]),int(i%24)
                k=next(k for k,m in s.nb[n] if m==c)
                if s.RF[p,r,k].mean()<TOUCH:continue
                def both():
                    s.take(n)
                    if not s.free[p]:s.take(home[p])
                    s.put(n,p,r);o=s.best(c,pool())
                    if not o:return False
                    if not s.free[o[0]]:s.take(home[o[0]])
                    s.put(c,*o);return True
                if s.attempt([c,n],both,deep):return True
        return False
    def replace(s,c):
        def f():
            p=s.take(c);o=s.best(c,np.flatnonzero(s.free))
            if o:s.put(c,*o)
            return bool(o)
        return s.attempt([c],f)
    def swap(s,a,b):
        def f():
            p=s.take(a);q=s.take(b);o=s.best(a,np.array([q]))
            if not o:return False
            s.put(a,*o);o=s.best(b,np.array([p]))
            if o:s.put(b,*o)
            return bool(o)
        return s.attempt([a,b],f)
def refine(src,tgt,steps,LB,tries=5):
    """Runs the search again, with other random swaps, while gaps are left."""
    best=None
    for seed in range(1,tries+1):
        r=search(src,tgt,steps,LB,seed)
        if best is None or (r[1]['gaps'],-r[1]['score'])<(best[1]['gaps'],-best[1]['score']):best=r
        if not best[1]['gaps']:break
    return best
def search(src,tgt,steps,LB,seed,rounds=5,swaps=9000):
    s=State(src,tgt,steps,LB);rng=np.random.default_rng(seed)
    for p,x,y,z,r in steps:s.put(s.ix[x,y,z],p,r)
    for k in range(rounds):
        while True:
            open_=sorted((c for c in range(len(s.cells)) if c not in s.at),key=lambda c:-s.w[c])
            if not sum([s.fill(c) for c in open_ if any(n in s.at for _,n in s.nb[c])]):break
        for c in list(s.at):s.replace(c)
        if k==rounds-1:break
        for _ in range(swaps):
            a,b=rng.choice(len(s.cells),2,replace=False)
            if a in s.at and b in s.at:s.swap(int(a),int(b))
    # building order: from the lowest block up, each one touching an earlier one
    z=lambda c:s.cells[c][2];first=min(s.at,key=lambda c:(z(c),s.cells[c][0]));done={first};order=[first]
    while len(order)<len(s.at):
        nx={n for c in done for _,n in s.nb[c] if n not in done and s.ct.get((c,n),0)>=TOUCH}
        c=min(nx,key=lambda c:(z(c)-.35*sum(n in done for _,n in s.nb[c]),-s.w[c]));done.add(c);order.append(c)
    out=[[int(s.at[c][0]),*s.cells[c],int(s.at[c][1])] for c in order]
    ov=sum(s.inter[(c,*s.at[c])] for c in order);vt=sum(p['occ'].sum() for p in tgt);ex=sum(src[s.at[c][0]]['occ'].sum() for c in order)-ov
    lab=np.zeros((4,4),int)
    for c in order:lab[s.tl[c],s.pl[s.at[c][0]]]+=1
    gaps=[c for c in range(len(s.cells)) if c not in s.at]
    return out,dict(cells=len(s.cells),placed=len(order),avail=len(src),score=round(float(ov/(vt+ex)),3),gaps=int(s.show[gaps].sum()),hollow=int(s.inside[gaps].sum()),regions=lab.tolist())
