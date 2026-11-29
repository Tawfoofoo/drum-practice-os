// Timing-only onset matching. All times are milliseconds.
export type TimingHit={expected:number;actual:number;error:number;grade:'Perfect'|'Good'|'Early'|'Late'|'Poor'};
export function matchTiming(expected:number[],actual:number[],latency=0){
 const targets=[...new Set(expected)].sort((a,b)=>a-b);
 const hits=actual.map(t=>t-latency).sort((a,b)=>a-b);
 const matched:TimingHit[]=[];let i=0,j=0,missed=0,extra=0;
 while(i<targets.length&&j<hits.length){
  const error=hits[j]-targets[i];
  if(error < -120){extra++;j++;continue;}
  if(error > 120){missed++;i++;continue;}
  if(i+1<targets.length&&Math.abs(hits[j]-targets[i+1])<Math.abs(error)){missed++;i++;continue;}
  if(j+1<hits.length&&Math.abs(hits[j+1]-targets[i])<Math.abs(error)){extra++;j++;continue;}
  const a=Math.abs(error);
  matched.push({expected:targets[i++],actual:hits[j++],error,grade:a<=20?'Perfect':a<=40?'Good':a<=80?(error<0?'Early':'Late'):'Poor'});
 }
 missed+=targets.length-i;extra+=hits.length-j;
 const accuracy=targets.length?Math.round(100*matched.reduce((s,h)=>s+Math.max(0,1-Math.abs(h.error)/120),0)/Math.max(1,targets.length+extra)):0;
 return {matched,missed,extra,accuracy,averageError:matched.length?matched.reduce((s,h)=>s+Math.abs(h.error),0)/matched.length:null};
}
