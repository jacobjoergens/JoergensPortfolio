"""Step 1: cut every animal along a grid into blocks labelled ears, head, body or feet.

Each mesh must be closed, face -x and have +z up. All are scaled to one volume,
so their block counts come out similar.
"""
import itertools,os,pickle,time
import numpy as np,trimesh
import scipy.ndimage as nd
HERE=os.path.dirname(os.path.abspath(__file__))
NAMES=['bunny','dachshund','cow','fox']
S=10.   # grid cell size
K=5     # samples per cell edge
FS=12   # samples per edge of a cube face, for contact between blocks
def norm(t):
    t=t.copy()
    t.apply_scale((250000/t.volume)**(1/3));b=t.bounds
    t.apply_translation([-(b[0][0]+b[1][0])/2,-(b[0][1]+b[1][1])/2,-b[0][2]]);return t
def animals():
    return {n:norm(trimesh.load(f'{HERE}/animals/{n}.obj',force='mesh')) for n in NAMES}
E,H,B,F=0,1,2,3
# Regions that belong to each body part, placed by eye (body is everything else).
def label(n,p):
    x,y,z=p.T;L=np.full(len(p),B)
    if n=='bunny':
        L[(x<-12)&(z>50)]=H; L[(z>86)|((z>72)&(y>8)&(x>-16))]=E; L[(z<13)&((x<-6)|(x>6))]=F
    if n=='dachshund':
        L[(z>76)&(x<-34)]=H; L[(np.abs(y)>16)&(z>78)&(z<114)&(x>-66)&(x<-34)]=E; L[(z<29)&((x<-14)|((x>55)&(x<87)))]=F
    if n=='cow':
        L[(z>60)&(x<-9)]=H; L[((np.abs(y)>21)&(z>88))|(z>110)]=E; L[(z<24)&((x<2)|(x>22))]=F
    if n=='fox':
        L[(z>76)&(x<-74)]=H; L[(z>104)&(x<-76)&(np.abs(y)>4)]=E; L[(z<50)&(x<47)]=F
    return L
def faces(v,f):
    """Which parts of the six cube faces the block covers, as FxF samples (axis, side, i, j)."""
    u=(np.arange(FS)+.5)/FS-.5;g=np.stack(np.meshgrid(u,u,indexing='ij'),-1).reshape(-1,2)
    out=np.zeros((3,2,FS*FS),bool)
    for ax in range(3):
        for side in (0,1):
            T=v[f];T=T[(np.abs(T[:,:,ax]-(side-.5))<1e-5).all(1)][:,:,[a for a in range(3) if a!=ax]]
            for a,b,c in T:
                d=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
                if abs(d)<1e-10: continue
                q=g-a;s=(q[:,0]*(c[1]-a[1])-q[:,1]*(c[0]-a[0]))/d;t=((b[0]-a[0])*q[:,1]-(b[1]-a[1])*q[:,0])/d
                out[ax,side]|=(s>=0)&(t>=0)&(s+t<=1)
    return out.reshape(3,2,FS,FS)
if __name__=='__main__':
    out={}
    for n,t in animals().items():
        a=time.time()
        assert t.is_watertight,n
        # grid offset: the one that leaves the fewest nearly empty cells
        h=S/K; best=None
        lo=t.bounds[0];ext=t.extents
        N0=np.ceil(ext/h).astype(int)+2*K
        ax=[lo[i]-K*h+(np.arange(N0[i])+.5)*h for i in range(3)]
        P=np.stack(np.meshgrid(*ax,indexing='ij'),-1).reshape(-1,3)
        occ=t.contains(P).reshape(N0)
        for o in itertools.product(range(K),repeat=3):
            sub=occ[o[0]:,o[1]:,o[2]:];m=np.array(sub.shape)//K
            c=sub[:m[0]*K,:m[1]*K,:m[2]*K].reshape(m[0],K,m[1],K,m[2],K).sum((1,3,5))/K**3
            if c.sum()*K**3<occ.sum()-.5: continue
            bad=((c>0)*(c*(1-c))).sum()+ .5*((c>0)&(c<.2)).sum()
            bad+=4*(nd.label(c>.12)[1]-1)
            if best is None or bad<best[0]: best=(bad,o,c)
        bad,o,c=best;org=lo-K*h+np.array(o)*h
        lab=label(n,P).reshape(N0)
        ps=[]
        for i in np.argwhere(np.ones(c.shape,bool)):
            lo_=org+i*S
            bx=trimesh.creation.box(bounds=[lo_,lo_+S]);
            if (lo_>t.bounds[1]).any() or (lo_+S<t.bounds[0]).any(): continue
            x=trimesh.boolean.intersection([t,bx],engine='manifold')
            if len(x.faces)==0 or x.volume<.004*S**3: continue
            sl=tuple(slice(o[d]+i[d]*K,o[d]+i[d]*K+K) for d in range(3))
            pts=P.reshape(*N0,3)[sl].reshape(-1,3);full=occ[sl]
            # a cell can hold separate bits (two ears, say): each one is its own block
            parts=trimesh.graph.connected_components(x.face_adjacency,nodes=np.arange(len(x.faces)),min_len=1)
            for fs in parts:
                y=x.submesh([fs],append=True) if len(parts)>1 else x
                if y.volume<.004*S**3: continue
                oc=full if len(parts)==1 else full&y.contains(pts).reshape(K,K,K)
                l=np.bincount(lab[sl][oc] if oc.any() else label(n,y.center_mass[None]),minlength=4).argmax()
                v=(y.vertices-lo_-S/2)/S
                ps.append(dict(cell=i,label=int(l),occ=oc,vol=y.volume/S**3,v=v,f=y.faces,faces=faces(v,y.faces)))
        mn=np.min([p['cell'] for p in ps],0)
        for p in ps:p['cell']=p['cell']-mn
        org=org+mn*S
        out[n]=dict(pieces=ps,mesh=t,origin=org)
        print(n,'pieces',len(ps),'usable',sum(p['vol']>.12 for p in ps),'full',sum(p['vol']>.98 for p in ps),'labels EHBF',np.bincount([p['label'] for p in ps if p['vol']>.12],minlength=4),'vol',round(sum(p['vol'] for p in ps)*S**3),'tris',sum(len(p['f']) for p in ps),round(time.time()-a,1),'s',flush=True)
    pickle.dump((S,out),open(f'{HERE}/blocks.pkl','wb'))
