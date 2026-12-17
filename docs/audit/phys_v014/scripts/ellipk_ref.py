# K(k)（k は母数）の参照値：mpmath.ellipk は m = k² を取る
import mpmath as mp
mp.mp.dps = 30
js = {0:1.570796326794897, 0.5:1.685750354812596, 0.9:2.280549138422770, 0.99:3.356600523361192, 0.999999:7.947479773542437, 1-1e-12:14.85524238979352}
for k,v in js.items():
    r = mp.ellipk(mp.mpf(k)**2)
    print(k, mp.nstr(r, 17), '相対差', mp.nstr(abs(r - v)/r, 3))
