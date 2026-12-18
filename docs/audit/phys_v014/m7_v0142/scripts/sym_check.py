import sympy as sp
z=sp.symbols('z'); h,w,lam=sp.symbols('h omega lambda',positive=True)
# 1) RK stability functions from the actual Butcher schemes applied to y'=λy (independent derivation)
def euler(y,z): return y+z*y
def heun(y,z):
    k1=z*y; k2=z*(y+k1); return y+(k1+k2)/2
def rk4(y,z):
    k1=z*y;k2=z*(y+k1/2);k3=z*(y+k2/2);k4=z*(y+k3); return y+(k1+2*k2+2*k3+k4)/6
for n,f in [('euler',euler),('heun',heun),('rk4',rk4)]:
    print(n, sp.expand(f(1,z)))
# 2) velocity Verlet one-step matrix for x''=-w^2 x
x,v=sp.symbols('x v')
a=-w**2*x; x1=x+h*v+h**2/2*a; a1=-w**2*x1; v1=v+h/2*(a+a1)
Mv=sp.Matrix([[sp.diff(x1,x),sp.diff(x1,v)],[sp.diff(v1,x),sp.diff(v1,v)]])
print('verlet M=',sp.simplify(Mv)); print('trace',sp.simplify(Mv.trace()),'det',sp.simplify(Mv.det()))
X=sp.symbols('X',positive=True)
M2=Mv.subs({w:X/h})
print('eig', [sp.simplify(e) for e in M2.eigenvals()])
M_at2=sp.simplify(M2.subs(X,2)); print('at wh=2:',M_at2, 'M+I=',M_at2+sp.eye(2), ' (nonzero => Jordan block, linear growth)')
# modified invariant
Q=sp.Matrix([[sp.symbols('q11'),sp.symbols('q12')],[sp.symbols('q12'),sp.symbols('q22')]])
sol=sp.solve(list((Mv.T*Q*Mv-Q)),[sp.symbols('q11'),sp.symbols('q12')],dict=True); print('invariant Q (q22 free):',sol)
# 3) eigenvalues of each model's linearized 1st-order system
m,k,b,g,L,kc=sp.symbols('m k b g L k_c',positive=True)
A_sho=sp.Matrix([[0,1],[-k/m,0]])
A_d=sp.Matrix([[0,1],[-k/m,-b/m]])
A_p=sp.Matrix([[0,1],[-g/L,0]])  # jacobian at theta=0
th=sp.symbols('theta'); A_p_th=sp.Matrix([[0,1],[-g/L*sp.cos(th),0]])
A_c=sp.Matrix([[0,0,1,0],[0,0,0,1],[-(k+kc)/m,kc/m,0,0],[kc/m,-(k+kc)/m,0,0]])
A_dl=sp.Matrix([[0,0,1,0],[0,0,0,1],[0,0,-b/m,0],[0,0,0,-b/m]])
for n,A in [('sho',A_sho),('damped/driven',A_d),('pendulum@0',A_p),('pendulum@theta',A_p_th),('coupled',A_c),('drag-linear',A_dl)]:
    print(n, A.eigenvals())
print('drag-linear b=0 jordan:', A_dl.subs(b,0).jordan_form()[1])
print('damped critical jordan:', A_d.subs(b,2*sp.sqrt(k*m)).jordan_form()[1])
