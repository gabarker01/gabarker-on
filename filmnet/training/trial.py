import sys,json,time,numpy as np,scipy.sparse as sp,torch
from common import *
from models import squeeze,skipgram,write_corpus
from net import train
from meanings import known_vectors
d=load_hidden(); K=sp.load_npz(DATA/"all_kinds_train.npz")
attrs=sp.hstack([d["tags"][:,:d["n_tags"]]>0,d["facts"]>0]).tocsr().astype(np.float32)
df=np.asarray(attrs.sum(0)).ravel(); attrs=attrs[:,(df>=5)&(df<=400)]          # words that say something
likes=np.load(DATA/"split.npz")["likes"]; top=np.argsort(-likes,kind="stable")[:10000]
def mix(v,which="val",n=1500):
    """Of the ten answers to film + film, the share with something in common with both."""
    r=np.random.default_rng(SEED+(which!="val")); u=unit(v)[top]; A=attrs[top]; ok=np.flatnonzero(np.asarray(A.sum(1)).ravel()>=3)
    p=r.choice(ok,(n,2)); s=(u[p[:,0]]+u[p[:,1]])@u.T; s[np.arange(n),p[:,0]]=s[np.arange(n),p[:,1]]=-9
    t=np.argpartition(-s,10,1)[:,:10]; q=np.arange(n)[:,None]
    a=(A[p[:,0]]@A.T).toarray()>0; b=(A[p[:,1]]@A.T).toarray()>0
    return float((a[q,t]&b[q,t]).mean())
def score(v): return {**{k:round(hidden_recall(v,d,k,"val"),4) for k in("tag","fact","word")},"mix":round(mix(v),4)}
