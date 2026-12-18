import { stepGain, stabilityCheck, runModel } from '../../../../../js/phys/workbench.js';
import { modelById, defaults } from '../../../../../js/phys/models.js';
const log=console.log;
const run=(id,o={})=>{const M=modelById[id];const params={...defaults(M),...(o.params||{})};return runModel(M,{params,init:o.init||M.init.slice(),tEnd:o.tEnd??M.tEnd,method:o.method||'rk4',h:o.h??M.h,rtol:1e-6});};
for (const T of [100,150]) { const r=run('damped',{method:'euler',params:{b:4},h:1.01,tEnd:T}); const E=r.energy.E;
  log(`critical b=4 euler h=1.01 T=${T}: status=${r.status} verdict=${r.stability.verdict} predicted=${r.stability.worst.growth.toPrecision(4)} actual amp=${Math.sqrt(Math.max(...E)/E[0]).toPrecision(4)} warns=${r.warnings.map(w=>w.kind)}`); log('  msg:',r.warnings[0].msg.slice(0,140)); }
const v=run('sho',{method:'verlet',h:1,init:[0,1],tEnd:3000}); log(`verlet ωh=2 T=3000: status=${v.status} verdict=${v.stability.verdict} actual amp=${Math.sqrt(Math.max(...v.energy.E)/v.energy.E[0]).toPrecision(4)} warns=${v.warnings.map(w=>w.kind)}`);
// floating: ωh computed as sqrt(k/m)*h slightly below 2 -> gain 1
const v2=run('sho',{method:'verlet',h:0.2,params:{k:100,m:1},init:[0,1],tEnd:600}); log(`verlet k=100 h=0.2 (ωh=${Math.sqrt(100)*0.2}) verdict=${v2.stability.verdict} amp=${Math.sqrt(Math.max(...v2.energy.E)/v2.energy.E[0]).toPrecision(4)}`);
for (const m of ['euler','heun','rk4']) log('gain at z=0:',m,stepGain(m,[0,0]),stepGain(m,[-0,0]));
// RK4 on imaginary axis just inside boundary: tiny decay, fine. Heun on damped near axis
log('heun near imag axis z=-0.001+0.1i',stepGain('heun',[-0.001,0.1]), ' |e^z|',Math.exp(-0.001));
