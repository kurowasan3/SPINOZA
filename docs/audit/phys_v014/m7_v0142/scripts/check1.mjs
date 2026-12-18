import { stepGain, stabilityCheck, runModel } from '../../../../../js/phys/workbench.js';
import { modelById, defaults, customModel } from '../../../../../js/phys/models.js';
import { solve } from '../../../../../js/phys/ode.js';
const log = console.log;
// --- 1. |R(z)| vs independent implementation (one RK step on y'=λy in complex arithmetic)
const C = { add:(a,b)=>[a[0]+b[0],a[1]+b[1]], mul:(a,b)=>[a[0]*b[0]-a[1]*b[1],a[0]*b[1]+a[1]*b[0]], sc:(s,a)=>[s*a[0],s*a[1]] };
const step = { euler:(z)=>C.add([1,0],z),
  heun:(z)=>{const k1=z,k2=C.mul(z,C.add([1,0],k1));return C.add([1,0],C.sc(.5,C.add(k1,k2)));},
  rk4:(z)=>{const one=[1,0],k1=z,k2=C.mul(z,C.add(one,C.sc(.5,k1))),k3=C.mul(z,C.add(one,C.sc(.5,k2))),k4=C.mul(z,C.add(one,k3));
    return C.add(one,C.sc(1/6,C.add(C.add(k1,C.sc(2,k2)),C.add(C.sc(2,k3),k4))));} };
let maxrel = {};
for (const m of ['euler','heun','rk4']) { maxrel[m]=0;
  for (let i=0;i<200000;i++){ const r=Math.exp((Math.random()*2-1)*7*Math.LN10)*(Math.random()<.1?1:1), th=Math.random()*2*Math.PI;
    const z=[r*Math.cos(th), r*Math.sin(th)]; const a=stepGain(m,z), R=step[m](z), b=Math.hypot(R[0],R[1]);
    const e=Math.abs(a-b)/b; if(e>maxrel[m]) maxrel[m]=e; } }
log('1 |R| max rel diff vs independent RK step (|z| in 1e-7..1e7):', maxrel);
// verlet: gain vs largest |eig| of the numerically formed one-step matrix (power-free: closed form 2x2)
let vmax=0; for (let X=0; X<50; X+=0.001){ const w=1,h=X; const M=[[1-X*X/2,h],[h**3/4-h,1-X*X/2]];
  const tr=M[0][0]+M[1][1], det=M[0][0]*M[1][1]-M[0][1]*M[1][0], d=tr*tr/4-det; const mu = d>=0? Math.max(Math.abs(tr/2+Math.sqrt(d)),Math.abs(tr/2-Math.sqrt(d))) : Math.sqrt(det);
  const g=stepGain('verlet',[0,X]); vmax=Math.max(vmax,Math.abs(g-mu)/mu);} log('1 verlet gain vs eig(M) max rel diff', vmax);
// verlet at wh=2 exactly, and near 2 : actual amplitude growth
for (const X of [1.9, 1.99, 1.999, 2, 2.0000001]) { const w=2,h=X/w, N=200; const s=solve((t,[x,v])=>[v,-w*w*x],0,[1,0],N*h,{method:'verlet',h,accel:(t,[x])=>[-w*w*x],n:1});
  const E=s.y.map(([x,v])=>0.5*v*v+0.5*w*w*x*x); log(`1 verlet wh=${X}: gain=${stepGain('verlet',[0,X])}, E_end/E0=${(E.at(-1)/E[0]).toPrecision(5)}, maxE/E0=${(Math.max(...E)/E[0]).toPrecision(5)}, pred max 1/(1-(wh/2)^2)=${(1/(1-(X/2)**2)).toPrecision(5)}`); }
