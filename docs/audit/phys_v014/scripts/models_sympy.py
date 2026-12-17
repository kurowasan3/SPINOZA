# 解析解を記号的に検査：models.js と同じ式を書き写し、方程式と初期条件を満たすか
import sympy as sp
t = sp.symbols('t', real=True)
x0, v0, F0, W = sp.symbols('x0 v0 F0 Omega', real=True)
m, k, b, g = sp.symbols('m k b g', positive=True)
res = {}
def check(name, x, ode, ics):
    r = sp.simplify(ode(x))
    ic = [sp.simplify(c) for c in ics(x)]
    res[name] = (r == 0 and all(c == 0 for c in ic))
    print(name, '残差', r, ' 初期条件', ic)

G, w0 = sp.symbols('gamma omega0', positive=True)
# dampedHom 不足減衰：wd = sqrt(w0^2-G^2), B=(v0+G x0)/wd, x = e^{-Gt}(x0 cos + B sin)
wd = sp.sqrt(w0**2 - G**2); B = (v0 + G*x0)/wd
xu = sp.exp(-G*t)*(x0*sp.cos(wd*t) + B*sp.sin(wd*t))
vu_code = sp.exp(-G*t)*(-G*(x0*sp.cos(wd*t)+B*sp.sin(wd*t)) + (-x0*wd*sp.sin(wd*t) + B*wd*sp.cos(wd*t)))
ode = lambda x: sp.diff(x, t, 2) + 2*G*sp.diff(x, t) + w0**2*x
check('不足減衰', xu, ode, lambda x: [x.subs(t,0)-x0, sp.diff(x,t).subs(t,0)-v0])
print('  コードの速度 = dx/dt :', sp.simplify(vu_code - sp.diff(xu, t)) == 0)
# 臨界
c = v0 + G*x0
xc = sp.exp(-G*t)*(x0 + c*t); vc_code = sp.exp(-G*t)*(c - G*(x0 + c*t))
check('臨界減衰', xc, lambda x: sp.diff(x,t,2) + 2*G*sp.diff(x,t) + G**2*x, lambda x: [x.subs(t,0)-x0, sp.diff(x,t).subs(t,0)-v0])
print('  コードの速度 = dx/dt :', sp.simplify(vc_code - sp.diff(xc, t)) == 0)
# 過減衰
s = sp.sqrt(G**2 - w0**2); r1 = -G + s; r2 = -G - s
A = (v0 - r2*x0)/(r1 - r2); Bo = x0 - A
xo = A*sp.exp(r1*t) + Bo*sp.exp(r2*t)
check('過減衰', xo, ode, lambda x: [x.subs(t,0)-x0, sp.diff(x,t).subs(t,0)-v0])
# 強制振動の特解：A=f0/hypot(w0^2-W^2, 2GW), d=atan2(2GW, w0^2-W^2) → x = A cos(Wt - d)
f0 = sp.symbols('f0', positive=True)
Ad = f0/sp.sqrt((w0**2-W**2)**2 + (2*G*W)**2)
d = sp.atan2(2*G*W, w0**2 - W**2)
xp = Ad*sp.cos(W*t - d)
r = sp.diff(xp,t,2) + 2*G*sp.diff(xp,t) + w0**2*xp - f0*sp.cos(W*t)
# atan2 を cos d, sin d に展開して確かめる
cd = (w0**2-W**2)/sp.sqrt((w0**2-W**2)**2+(2*G*W)**2); sd = 2*G*W/sp.sqrt((w0**2-W**2)**2+(2*G*W)**2)
r = sp.expand_trig(r).subs({sp.cos(d): cd, sp.sin(d): sd})
print('強制振動の特解 残差', sp.simplify(sp.expand(r)))
# 抵抗なしの共鳴：x = f0/(2w0) t sin(w0 t)
xr = f0/(2*w0)*t*sp.sin(w0*t)
print('抵抗なし共鳴の特解 残差', sp.simplify(sp.diff(xr,t,2) + w0**2*xr - f0*sp.cos(w0*t)), ' x(0),v(0) =', xr.subs(t,0), sp.diff(xr,t).subs(t,0))
print('  コードの速度', sp.simplify(f0/(2*w0)*(sp.sin(w0*t) + w0*t*sp.cos(w0*t)) - sp.diff(xr,t)) == 0)
# 線形抵抗の放物運動
y0, vx0, vy0 = sp.symbols('y0 vx0 vy0', real=True)
tau = m/b; gt = g*tau; e = sp.exp(-t/tau)
X = x0 + vx0*tau*(1-e); Y = y0 + (vy0 + gt)*tau*(1-e) - gt*t
print('線形抵抗 x 残差', sp.simplify(m*sp.diff(X,t,2) + b*sp.diff(X,t)), ' y 残差', sp.simplify(m*sp.diff(Y,t,2) + b*sp.diff(Y,t) + m*g))
print('  初期', sp.simplify(X.subs(t,0)-x0), sp.simplify(Y.subs(t,0)-y0), sp.simplify(sp.diff(X,t).subs(t,0)-vx0), sp.simplify(sp.diff(Y,t).subs(t,0)-vy0))
print('  コードの速度', sp.simplify(vx0*e - sp.diff(X,t)), sp.simplify((vy0+gt)*e - gt - sp.diff(Y,t)))
# 連成振動
kc = sp.symbols('k_c', nonnegative=True)
x10, x20, v10, v20 = sp.symbols('x10 x20 v10 v20', real=True)
w1 = sp.sqrt(k/m); w2 = sp.sqrt((k+2*kc)/m)
s0=(x10+x20)/2; d0=(x10-x20)/2; sv=(v10+v20)/2; dv=(v10-v20)/2
S_ = s0*sp.cos(w1*t) + sv/w1*sp.sin(w1*t); D_ = d0*sp.cos(w2*t) + dv/w2*sp.sin(w2*t)
X1 = S_ + D_; X2 = S_ - D_
print('連成 残差1', sp.simplify(m*sp.diff(X1,t,2) + k*X1 + kc*(X1-X2)), ' 残差2', sp.simplify(m*sp.diff(X2,t,2) + k*X2 + kc*(X2-X1)))
print('  初期', [sp.simplify(q) for q in [X1.subs(t,0)-x10, X2.subs(t,0)-x20, sp.diff(X1,t).subs(t,0)-v10, sp.diff(X2,t).subs(t,0)-v20]])
# うなり：x10=1 他 0 → 質点 1 のエネルギー ∝ cos^2((w2-w1)t/2) の包絡 → 周期 2π/(w2-w1)
# ケプラー：e^2 = 1 + 2 E L^2/GM^2、a = -GM/2E
GM, E, L = sp.symbols('GM E L', real=True)
r_ = sp.symbols('r', positive=True)
# 近点・遠点 r± = a(1±e) が 有効ポテンシャル E = L^2/2r^2 - GM/r の根か
a_ = -GM/(2*E); ee = sp.sqrt(1 + 2*E*L**2/GM**2)
for rp in [a_*(1-ee), a_*(1+ee)]:
    print('ケプラー r± が転回点', sp.simplify(L**2/(2*rp**2) - GM/rp - E))
# 振り子：cos θmax = cos θ0 − ω0'^2/(2 g/L)
th0, om0, Lp, gp = sp.symbols('theta0 omega0p L g', positive=True)
cm = sp.cos(th0) - om0**2/(2*gp/Lp)
print('振り子 E(θ0,ω0) − E(θmax,0)', sp.simplify((sp.Rational(1,2)*Lp**2*om0**2 + gp*Lp*(1-sp.cos(th0))) - gp*Lp*(1-cm)))
