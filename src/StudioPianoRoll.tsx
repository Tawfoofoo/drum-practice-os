import {useRef,useState} from 'react';
import {drumName,type DrumNote} from './midi';
type Item={n:DrumNote;i:number};
type Props={items:Item[];pitches:number[];start:number;span:number;step:number;selected:number;onSelect:(i:number)=>void;onMove:(i:number,tick:number,pitch:number)=>void;onAdd:(tick:number,pitch:number)=>void;onDelete?:(i:number)=>void};
export default function StudioPianoRoll({items,pitches,start,span,step,selected,onSelect,onMove,onAdd,onDelete}:Props){
 const lanes=[...new Set([...pitches,...items.map(x=>x.n.pitch)])].reverse();
 const [zoom,setZoom]=useState(1);
 const [draw,setDraw]=useState(false);
 const drag=useRef<{i:number;x:number;y:number;tick:number;row:number;width:number}|null>(null);
 const [preview,setPreview]=useState<{i:number;tick:number;row:number}|null>(null);
 const width=640*zoom,rowH=32;
 const snap=(t:number)=>Math.round(start+Math.max(0,Math.min(span-1,Math.round((t-start)/step)*step)));
 return <div style={{background:'#292E36',color:'#FAF9F5',borderRadius:8,padding:8}}>
 <div className="studio-tools"><button aria-pressed={!draw} onClick={()=>setDraw(false)}>Select / Move</button><button aria-pressed={draw} onClick={()=>setDraw(true)}>Draw +</button><button onClick={()=>setZoom(z=>Math.max(1,z-.5))}>Zoom −</button><button onClick={()=>setZoom(z=>Math.min(4,z+.5))}>Zoom +</button></div>
 <div style={{overflow:'auto',maxHeight:440}}><div style={{display:'flex',minWidth:width+112}}>
 <div style={{width:112,flexShrink:0,position:'sticky',left:0,zIndex:2,background:'#292E36'}}>{lanes.map(p=><div key={p} style={{height:rowH,boxSizing:'border-box',padding:'6px 4px',fontSize:12,borderBottom:'1px solid #454B54'}}>{drumName(p)}</div>)}</div>
 <div style={{position:'relative',width,height:lanes.length*rowH,flexShrink:0}} onPointerDown={e=>{if(!draw||e.target!==e.currentTarget)return;const b=e.currentTarget.getBoundingClientRect();const row=Math.floor((e.clientY-b.top)/rowH);if(lanes[row]!==undefined)onAdd(snap(start+(e.clientX-b.left)/b.width*span),lanes[row]);}}>
 {lanes.map((p,i)=><div key={p} style={{position:'absolute',top:i*rowH,left:0,right:0,height:rowH,background:i%2?'#242931':'#303640',borderBottom:'1px solid #454B54',pointerEvents:'none'}}/>)}
 {Array.from({length:Math.min(256,Math.ceil(span/step))},(_,i)=><div key={i} style={{position:'absolute',left:i*step/span*100+'%',top:0,bottom:0,borderLeft:'1px solid #505862',pointerEvents:'none'}}/>)}
 {items.map(({n,i})=>{const row=preview?.i===i?preview.row:lanes.indexOf(n.pitch);const tick=preview?.i===i?preview.tick:n.tick;return <button key={i} aria-label={drumName(n.pitch)+' velocity '+n.velocity} aria-pressed={selected===i} style={{position:'absolute',left:(tick-start)/span*100+'%',top:row*rowH+3,width:Math.max(1,Math.min(n.duration,span-(tick-start))/span*100)+'%',minWidth:12,minHeight:0,height:26,padding:0,border:0,borderRadius:4,background:selected===i?'#FFAA66':'#B6E4CC',opacity:.55+.45*n.velocity/127,touchAction:'none',zIndex:selected===i?1:0}} onPointerDown={e=>{if(!e.isPrimary)return;e.stopPropagation();if(draw){onDelete?.(i);return;}onSelect(i);e.currentTarget.setPointerCapture(e.pointerId);drag.current={i,x:e.clientX,y:e.clientY,tick:n.tick,row:lanes.indexOf(n.pitch),width:e.currentTarget.parentElement!.getBoundingClientRect().width};}} onPointerMove={e=>{const d=drag.current;if(!d||d.i!==i)return;setPreview({i,tick:snap(d.tick+(e.clientX-d.x)/d.width*span),row:Math.max(0,Math.min(lanes.length-1,d.row+Math.round((e.clientY-d.y)/rowH)))});}} onPointerUp={e=>{const d=drag.current;drag.current=null;setPreview(null);if(d&&d.i===i&&Math.hypot(e.clientX-d.x,e.clientY-d.y)>4)onMove(i,snap(d.tick+(e.clientX-d.x)/d.width*span),lanes[Math.max(0,Math.min(lanes.length-1,d.row+Math.round((e.clientY-d.y)/rowH)))]);}} onPointerCancel={()=>{drag.current=null;setPreview(null);}} onClick={()=>{if(!draw)onSelect(i);}}/>;})}
 </div></div></div></div>;
}
