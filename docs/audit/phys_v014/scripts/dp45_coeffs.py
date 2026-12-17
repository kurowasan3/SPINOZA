# DP45 の Butcher 表を有理数で独立に検査（行和=c、次数条件、誤差係数=b5-b4、FSAL）
from fractions import Fraction as Fr
import re, sys
src = open('../../../../js/phys/ode.js').read()
blk = src[src.index('const DP = {'):src.index('};', src.index('const DP = {'))]
def arr(name):
    m = re.search(r'\b'+name + r':\s*(\[.*?\])\s*,\s*(?://[^\n]*)?\n\s*(?:[a-z]:|$)', blk+'\n', re.S)
    s = m.group(1)
    s = re.sub(r'(-?\d+)\s*/\s*(\d+)', r'Fr(\1,\2)', s)
    return eval(s)
c = arr('c'); a = arr('a'); b = arr('b'); e = arr('e')
c = [Fr(x) for x in c]; b=[Fr(x) for x in b]; e=[Fr(x) for x in e]
a = [[Fr(x) for x in r] for r in a]
# 文献値（Dormand & Prince 1980, Hairer-Norsett-Wanner II.5 表 5.2）の 4 次の重み
b4 = [Fr(5179,57600),0,Fr(7571,16695),Fr(393,640),Fr(-92097,339200),Fr(187,2100),Fr(1,40)]
ok = True
for i,r in enumerate(a):
    if sum(r) != c[i]: print('row sum != c', i); ok=False
if a[6] != b[:6]: print('FSAL 失敗'); ok=False
for i in range(7):
    if e[i] != b[i]-Fr(b4[i]): print('e 不一致', i, e[i], b[i]-b4[i]); ok=False
# 次数条件（5 次まで、b について）
import itertools
def conds(w):
    A = a; s=7
    res = {}
    res['1'] = sum(w)-1
    res['c'] = sum(w[i]*c[i] for i in range(s))-Fr(1,2)
    res['c2']= sum(w[i]*c[i]**2 for i in range(s))-Fr(1,3)
    Ac = [sum(A[i][j]*c[j] for j in range(len(A[i]))) for i in range(s)]
    res['Ac']= sum(w[i]*Ac[i] for i in range(s))-Fr(1,6)
    res['c3']= sum(w[i]*c[i]**3 for i in range(s))-Fr(1,4)
    res['cAc']=sum(w[i]*c[i]*Ac[i] for i in range(s))-Fr(1,8)
    Ac2=[sum(A[i][j]*c[j]**2 for j in range(len(A[i]))) for i in range(s)]
    res['Ac2']=sum(w[i]*Ac2[i] for i in range(s))-Fr(1,12)
    AAc=[sum(A[i][j]*Ac[j] for j in range(len(A[i]))) for i in range(s)]
    res['AAc']=sum(w[i]*AAc[i] for i in range(s))-Fr(1,24)
    res['c4']=sum(w[i]*c[i]**4 for i in range(s))-Fr(1,5)
    return res
r5 = conds(b); r4 = conds(b4)
print('5 次の重み：次数 ≤4 の条件', all(v==0 for v in r5.values()), r5)
print('4 次の重み：次数 ≤4 の条件', all(v==0 for k,v in r4.items() if k!='c4'), {k:v for k,v in r4.items()})
print('係数の検査', 'OK' if ok else 'NG')
