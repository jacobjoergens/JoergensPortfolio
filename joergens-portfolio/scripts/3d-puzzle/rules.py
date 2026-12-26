"""What both searches share: which blocks may touch, where they may go, and how they meet."""
import itertools,numpy as np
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
def suits(cell,block):
    """May this kind of block go in this part of the animal, and its bonus or penalty there.

    One step apart in ears-head-body-feet, either way, counts against the block (a body
    block in a foot, a foot block in the body). Further apart is never allowed.
    """
    d=np.abs(cell-block)
    return d<=1,np.where(d==0,1.,-.5)
