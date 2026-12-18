import { stepGain, stabilityCheck, runModel } from '../../../../../js/phys/workbench.js';
import { modelById, defaults, customModel } from '../../../../../js/phys/models.js';
import { solve } from '../../../../../js/phys/ode.js';
const log=console.log;
const run=(id,o={})=>{const M=typeof id==='string'?modelById[id]:id;const params={...defaults(M),...(o.params||{})};return runModel(M,{params,init:o.init||M.init.slice(),tEnd:o.tEnd??M.tEnd,method:o.method||'rk4',h:o.h??M.h,rtol:1e-6});};
const show=(label,r)=>{log('--',label,'status',r.status,'verdict',r.stability?.verdict,'gain',r.stability?.worst?.gain,'growth',r.stability?.worst?.growth);for(const w of r.warnings)log('   ['+w.kind+'] '+w.msg); if(r.status!=='ok'&&r.status!=='event')log('   message: '+r.message);};
const amp=(r,n=1)=>Math.max(...r.sol.y.map(y=>Math.abs(y[0])));
// A. tiny h Euler: warning with "約 1 倍"
show('sho euler h=1e-4 tEnd=1', run('sho',{method:'euler',h:1e-4,tEnd:1}));
show('sho heun h=1e-3', run('sho',{method:'heun',h:1e-3}));
show('sho heun h=5e-4', run('sho',{method:'heun',h:5e-4}));
show('sho euler h=1e-7 tEnd=0.01', run('sho',{method:'euler',h:1e-7,tEnd:0.01}));
// finite-time growth vs h (Euler, sho, T=20)
for (const h of [0.05,0.01,0.001,1e-4]) { const st=stabilityCheck(modelById.sho,defaults(modelById.sho),{method:'euler',h,tEnd:20}); log(`A euler sho T=20 h=${h}: growth ${st.worst.growth.toPrecision(5)} (exp(w^2 h T/2)=${Math.exp(4*h*20/2).toPrecision(5)})`); }
// B. driven
const d0=run('driven',{method:'euler'}); show('driven default euler',d0);
const dr=run('driven',{method:'rk4',h:0.001}); log('   amp euler',amp(d0).toFixed(4),' amp rk4 ref',amp(dr).toFixed(4));
const res=run('driven',{method:'euler',params:{b:0,'Ω':2},tEnd:60,h:0.005}); show('driven resonance b=0 Ω=ω0 euler h=0.005',res);
const resr=run('driven',{method:'rk4',params:{b:0,'Ω':2},tEnd:60,h:0.005}); log('   amp euler',amp(res).toFixed(3),' amp rk4 (≈exact, physical linear growth)',amp(resr).toFixed(3));
// C. drag-linear
show('drag-linear b=0 euler h=0.01', run('drag-linear',{method:'euler',params:{b:0}}));
show('drag-linear b=0 heun h=0.01', run('drag-linear',{method:'heun',params:{b:0}}));
show('drag-linear m=0.1 b=10 euler h=0.019 (βh=1.9)', run('drag-linear',{method:'euler',params:{m:0.1,b:10},h:0.019}));
const r1=run('drag-linear',{method:'euler',params:{m:0.1,b:10},h:0.019}); if(r1.sol) log('   vx sign flips first 6:', r1.sol.y.slice(0,6).map(y=>y[2].toFixed(3)).join(' '));
show('drag-linear m=0.1 b=10 euler h=0.0201 (βh=2.01, lands early?)', run('drag-linear',{method:'euler',params:{m:0.1,b:10},h:0.0201}));
show('drag-linear m=0.1 b=10 euler h=0.021 ', run('drag-linear',{method:'euler',params:{m:0.1,b:10},h:0.021}));
// D. custom linear model, euler
const c=customModel({accel:'-k*x',params:'k = 4 [1/s^2]'});
show('custom -k x euler h=0.05', runModel(c,{params:{k:4},init:[1,0],tEnd:20,method:'euler',h:0.05}));
const cr=runModel(c,{params:{k:4},init:[1,0],tEnd:100,method:'euler',h:0.05}); show('custom -k x euler tEnd=100',cr); if(cr.sol) log('   max|x| =',amp(cr).toExponential(3),' (exact 1)');
const cs=customModel({accel:'-k*x - b*v',params:'k = 4 [1/s^2]\nb = 200 [1/s]'});
show('custom stiff -kx-bv b=200 rk4 h=0.05', runModel(cs,{params:{k:4,b:200},init:[1,0],tEnd:20,method:'rk4',h:0.05}));
// E. pendulum
show('pendulum default (θ0=2) rk4 h=0.9 (ω0h=2.82)', run('pendulum',{method:'rk4',h:0.9}));
show('pendulum default rk4 h=0.92 (ω0h=2.88>2√2)', run('pendulum',{method:'rk4',h:0.92}));
show('pendulum θ0=3.1 verlet h=0.65 (ω0h=2.03)', run('pendulum',{method:'verlet',h:0.65,init:[3.1,0]}));
show('pendulum rotating θ0=0,ω0=7 euler h=0.02', run('pendulum',{method:'euler',h:0.02,init:[0,7]}));
show('pendulum default verlet h=0.6 (ω0h=1.88)', run('pendulum',{method:'verlet',h:0.6}));
// F. coupled
show('coupled k_c=50 verlet h=0.2 (ω2h≈2.04)', run('coupled',{method:'verlet',params:{k_c:50},h:0.2}));
show('coupled rk4 h=0.4 kc=50', run('coupled',{method:'rk4',params:{k_c:50},h:0.4}));
// G. damped critical & overdamped
show('damped critical b=4 euler h=0.5', run('damped',{method:'euler',params:{b:4},h:0.5}));
show('damped critical b=4 euler h=1.01', run('damped',{method:'euler',params:{b:4},h:1.01}));
show('damped b=0 euler', run('damped',{method:'euler',params:{b:0}}));
