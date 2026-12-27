const setup = `
 const B=lab.engine.renderer.backend, pool=()=>B.timestampQueryPool;
 window.passes=async(n=14,show=true)=>{ lab.held=true; await new Promise(r=>setTimeout(r,60)); const frames=[], was=B.initTimestampQuery;
  for(let f=0;f<n+4;f++){ const T=lab.engine.timer, list=[], waits=[]; T.begin();
   B.initTimestampQuery=function(ctx,d){ const p=pool(), t=p?p.beginTimer():null; was.call(this,ctx,d); if(!t) return; const tex=ctx.textures&&ctx.textures[0], name=((tex&&tex.name)||(ctx.depthTexture?'depth':'compute')).replace('Unreal Bloom / ','b-')+' '+(ctx.width||''); waits.push(p.endTimer(t).then(t=>{ if(t.begin!=null) list.push([name,Number(t.begin)/1e6,Number(t.finish)/1e6]); })); };
   const c0=performance.now(); lab.step(1/60); const cpu=performance.now()-c0; B.initTimestampQuery=was; await T.end(); await Promise.all(waits); await new Promise(r=>requestAnimationFrame(r)); if(f>=4) frames.push([list.sort((a,b)=>a[2]-b[2]),cpu]); }
  lab.held=false; const busy=frames.map(([l])=>{ const s=[...l].sort((a,b)=>a[1]-b[1]); let t=0,e=-1; for(const [,x,y] of s){ if(y>e){ t+=y-Math.max(x,e); e=y; } } return t; }).sort((a,b)=>a-b);
  const mid=frames[frames.length>>1][0], z=Math.min(...mid.map(x=>x[1])); return 'busy '+busy[busy.length>>1].toFixed(2)+(show?' | '+mid.map(([k,x,y])=>k+' '+(x-z).toFixed(1)+'-'+(y-z).toFixed(1)).join(' | '):''); }`;
export default [
  [null, `look([-57.4,1.75,212.2],[-58.4,0.95,200],42); ${setup}`, { wait: 700 }],
  [null, `return JSON.stringify(await cost())`, { wait: 10 }],
  [null, `return await passes()`, { wait: 10 }],
];
