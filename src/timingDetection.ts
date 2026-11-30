// Timing-only onset matching. All times are milliseconds.
export type TimingHit={expected:number;actual:number;error:number;grade:'Perfect'|'Good'|'Early'|'Late'|'Poor'};
export function matchTiming(expected:number[],actual:number[],latency=0){
 const targets=[...new Set(expected)].sort((a,b)=>a-b);
 const hits=actual.map(t=>t-latency).sort((a,b)=>a-b);
 const n=targets.length,m=hits.length,w=m+1;
 // Ordered, one-to-one alignment. Penalize missing and extra hits separately.
 // Local spacing limits prevent matching across several fast notes.
 const cost=new Float64Array((n+1)*w);
 const trace=new Uint8Array((n+1)*w);
 for(let i=1;i<=n;i++){cost[i*w]=i*0.5;trace[i*w]=1;}
 for(let j=1;j<=m;j++){cost[j]=j*0.5;trace[j]=2;}
 for(let i=1;i<=n;i++){
  const spacing=Math.min(i>1?targets[i-1]-targets[i-2]:Infinity,i<n?targets[i]-targets[i-1]:Infinity);
  const limit=Math.min(120,spacing*0.75);
  for(let j=1;j<=m;j++){
   const k=i*w+j,a=Math.abs(hits[j-1]-targets[i-1]);
   let best=cost[k-w]+0.5,op=1;
   const extraCost=cost[k-1]+0.5;
   if(extraCost<best){best=extraCost;op=2;}
   const pair=cost[k-w-1]+a/120;
   if(a<=limit&&pair<best){best=pair;op=3;}
   cost[k]=best;trace[k]=op;
  }
 }
 const matched:TimingHit[]=[];let i=n,j=m,missed=0,extra=0;
 while(i||j){
  const op=trace[i*w+j];
  if(op===3){
   const expected=targets[--i],actual=hits[--j],error=actual-expected,a=Math.abs(error);
   matched.push({expected,actual,error,grade:a<=20?'Perfect':a<=40?'Good':a<=80?(error<0?'Early':'Late'):'Poor'});
  }else if(op===1){i--;missed++;}else{j--;extra++;}
 }
 matched.reverse();
 const accuracy=targets.length?Math.round(100*matched.reduce((s,h)=>s+Math.max(0,1-Math.abs(h.error)/120),0)/Math.max(1,targets.length+extra)):0;
 return {matched,missed,extra,accuracy,averageError:matched.length?matched.reduce((s,h)=>s+Math.abs(h.error),0)/matched.length:null};
}
