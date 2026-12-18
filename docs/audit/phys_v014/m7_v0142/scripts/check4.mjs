import { stepGain, stabilityCheck, runModel } from '../../../../../js/phys/workbench.js';
import { modelById, defaults } from '../../../../../js/phys/models.js';
import { solve } from '../../../../../js/phys/ode.js';
const log=console.log;
const run=(id,o={})=>{const M=modelById[id];const params={...defaults(M),...(o.params||{})};return runModel(M,{params,init:o.init||M.init.slice(),tEnd:o.tEnd??M.tEnd,method:o.method||'rk4',h:o.h??M.h,rtol:1e-6});};
// (a) critical damping: predicted vs actual amplitude growth (state norm in energy metric)
for (const [b,h,T] of [[4,1.01,20],[4,1.01,60],[4.01,1.01,60],[3.99,1.0,60],[4,0.9,20]]) {
  const r=run('damped',{method:'euler',params:{b},h,tEnd:T}); const E=r.sol?.y?r.energy.E:null;
  const st=r.stability; const pred=st?.worst?.growth;
  log(`a damped b=${b} euler h=${h} T=${T}: status=${r.status} verdict=${st.verdict} pred amp growth=${pred?.toPrecision(4)} actual amp growth sqrt(Emax/E0)=${E?Math.sqrt(Math.max(...E)/E[0]).toPrecision(4):'-'}`);}
// (b) events: drag-linear landing time vs N
{ const M=modelById['drag-linear'],p={...defaults(M),m:0.1,b:10}; const ref=solve(M.rhs(p),0,M.init,5,{method:'dp45',rtol:1e-10,atol:1e-13,event:M.eventFor(p)});
  log('b drag-linear m=0.1 b=10 landing t =',ref.event?.t, 'steps to landing at h=0.021:',Math.ceil(ref.event.t/0.021),' 1.1^steps=',Math.pow(1.1,Math.ceil(ref.event.t/0.021)).toPrecision(4));
  const s=solve(M.rhs(p),0,M.init,5,{method:'euler',h:0.021,event:M.eventFor(p)}); log('  actual euler h=0.021 run (bypassing check): status',s.status,'t_end',s.t.at(-1).toFixed(3),'max|v|',Math.max(...s.y.map(y=>Math.hypot(y[2],y[3]))).toPrecision(4));}
// (c) pendulum near-inverted verlet: actual nonlinear behaviour
{ const M=modelById.pendulum,p=defaults(M); for (const [init,h] of [[[3.1,0],0.65],[[2,0],0.65],[[0.1,0],0.65],[[2,0],0.7]]) { const s=solve(M.rhs(p),0,init,20,{method:'verlet',h,accel:M.accel(p),n:1});
  log(`c pendulum verlet init=${init} h=${h} (ω0h=${(h*Math.sqrt(9.8)).toFixed(3)}): ok=${s.ok} max|ω|=${Math.max(...s.y.map(y=>Math.abs(y[1]))).toPrecision(4)} final θ=${s.y.at(-1)[0].toPrecision(4)} verdict=${stabilityCheck(M,p,{method:'verlet',h,tEnd:20}).verdict}`);} }
// (d) kepler / drag-quadratic euler: do energy warnings catch?
for (const [id,o] of [['kepler',{method:'euler',h:0.001}],['kepler',{method:'euler',h:0.01}],['drag-quadratic',{method:'euler',h:0.01}],['drag-quadratic',{method:'euler',h:0.05,params:{c:2,m:0.1}}]]) { const r=run(id,o); log('d',id,JSON.stringify(o),r.status,r.warnings.map(w=>w.kind).join(','), r.energy?.driftMax?.toPrecision?.(3)); }
// (e) N counting with partial last step: threshold edge
{ const M=modelById.sho,p=defaults(M); // verlet gain at wh=2.2 is 2.428; find tEnd with N such that g^N just above 1e3 but actual (last partial step) below
  const h=1.1, g=stepGain('verlet',[0,2.2]); const N=Math.ceil(Math.log(1e3)/Math.log(g)); const T=(N-1)*h+1e-6;
  const st=stabilityCheck(M,p,{method:'verlet',h,tEnd:T}); log(`e verlet h=${h} N=${N} tEnd=${T}: predicted growth ${st.worst.growth.toPrecision(5)} verdict ${st.verdict}; actual growth ≈ g^(N-1)=${Math.pow(g,N-1).toPrecision(5)} (last step length 1e-6)`);}
// (f) sho euler h large: message recommends RK4/verlet which are also unstable at that h
{ const r=run('sho',{method:'euler',h:1.5}); log('f sho euler h=1.5:',r.status, r.message.slice(-80)); log('   rk4 same h:',run('sho',{method:'rk4',h:1.5}).status,' verlet same h:',run('sho',{method:'verlet',h:1.5}).status);
  const v=run('sho',{method:'verlet',h:1.5}); log('   verlet msg tail:', v.message.slice(-60)); }
// (g) driven: underlying homogeneous predicted ratio vs actual displayed amplitude ratio
{ const r=run('driven',{method:'euler',params:{b:0,'Ω':1.5},h:0.01,tEnd:60}); const ref=run('driven',{method:'rk4',params:{b:0,'Ω':1.5},h:0.001,tEnd:60});
  const amp=(r)=>Math.max(...r.sol.y.map(y=>Math.abs(y[0]))); log('g driven b=0 Ω=1.5 euler h=0.01: predicted',r.stability.worst.growth.toPrecision(4),'× ; actual max|x| ratio euler/exact =',(amp(r)/amp(ref)).toPrecision(4), ' warnings:',r.warnings.map(w=>w.kind).join(','));}
