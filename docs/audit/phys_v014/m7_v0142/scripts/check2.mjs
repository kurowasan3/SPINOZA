import { stepGain, stabilityCheck, runModel } from '../../../../../js/phys/workbench.js';
import { modelById, defaults, customModel } from '../../../../../js/phys/models.js';
import { solve } from '../../../../../js/phys/ode.js';
const log=console.log;
const run=(id,o={})=>{const M=typeof id==='string'?modelById[id]:id;const params={...defaults(M),...(o.params||{})};return runModel(M,{params,init:o.init||M.init.slice(),tEnd:o.tEnd??M.tEnd,method:o.method||'rk4',h:o.h??M.h,rtol:1e-6});};
const brief=(r)=>({status:r.status, verdict:r.stability?.verdict, gain:r.stability?.worst?.gain, growth:r.stability?.worst?.growth, warn:r.warnings.map(w=>w.kind).join(','), msg:(r.message||'').slice(0,0)});
// verlet wh=2 exactly from v0
for (const X of [1.99,2]) for (const init of [[0,1],[1,0]]) { const r=run('sho',{method:'verlet',h:X/2,init,tEnd:200});
  const E=r.energy?.E; log('2 verlet wh='+X,'init',init,brief(r), E? 'Emax/E0='+(Math.max(...E)/E[0]).toPrecision(4):''); }
// verlet: predicted growth vs actual (amplitude via energy invariant ratio)
for (const X of [2.2,2.5,3]) { const w=2,h=X/w,N=15; const s=solve((t,[x,v])=>[v,-w*w*x],0,[1,0.3],N*h,{method:'verlet',h,accel:(t,[x])=>[-w*w*x],n:1});
  const g=stepGain('verlet',[0,X]); const Ar=Math.hypot(...s.y.at(-1))/Math.hypot(...s.y.at(-2)); log(`3 verlet wh=${X}: gain=${g.toPrecision(6)}, last-step amplitude ratio=${Ar.toPrecision(6)}`);}
// RK4 / heun / euler pure imag & damped: compare measured per-step ratio in long run to gain
for (const [meth,p,h] of [['rk4',{b:0},1.45],['rk4',{b:0},1.0],['euler',{b:0.01},0.05],['heun',{b:0.01},0.3],['rk4',{b:0.5},1.5],['euler',{b:0.4},0.05],['euler',{b:20,m:0.1},0.11],['heun',{b:20,m:0.1},0.15],['rk4',{b:20,m:0.1},0.05]]) {
  const M=modelById.damped, P={...defaults(M),...p}, N=400; const st=stabilityCheck(M,P,{method:meth,h,tEnd:N*h});
  const s=solve(M.rhs(P),0,[1,0.37],N*h,{method:meth,h}); const nrm=(y)=>Math.hypot(...y);
  const meas=Math.pow(nrm(s.y.at(-1))/nrm(s.y.at(-101)),1/100);
  log(`3 damped ${JSON.stringify(p)} ${meth} h=${h}: verdict=${st.verdict} pred max gain=${Math.max(...st.modes.map(m=>m.gain)).toPrecision(6)} measured per-step=${meas.toPrecision(6)}`);}
