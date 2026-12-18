# 提案の検証：線形モデルでは 1 歩の行列 G を手法そのもので作り、||G^N||（エネルギーノルム）で増幅を見積もる
import numpy as np
def G_of(A,h,meth):
    I=np.eye(len(A)); Z=A*h
    if meth=='euler': return I+Z
    if meth=='heun': return I+Z+Z@Z/2
    if meth=='rk4': return I+Z+Z@Z/2+Z@Z@Z/6+Z@Z@Z@Z/24
def energy_norm_pow(G,N,m,k):
    S=np.diag([np.sqrt(k),np.sqrt(m)]); Si=np.linalg.inv(S)
    return np.linalg.norm(S@np.linalg.matrix_power(G,N)@Si,2)
m,k=1.,4.
for b,h,T in [(4,1.01,100),(4,1.01,20),(4,0.9,20),(0.01,0.05,20),(0,0.05,20)]:
    A=np.array([[0,1],[-k/m,-b/m]]); N=int(np.ceil(T/h-1e-9)); G=G_of(A,h,'euler')
    rho=max(abs(np.linalg.eigvals(G)))
    print(f"b={b} h={h} T={T}: rho^N={rho**N:.4g}  ||G^N||_E={energy_norm_pow(G,N,m,k):.4g}  max_n ||G^n||_E={max(energy_norm_pow(G,n,m,k) for n in range(N+1)):.4g}")
