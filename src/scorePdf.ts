export async function scorePdf(pages:string[],widthMm:number,heightMm:number):Promise<Blob>{
 if(!pages.length)throw Error('No score pages');
 const encoder=new TextEncoder();
 const chunks:BlobPart[]=[];const offsets:number[]=[0];let length=0;
 function add(value:string|ArrayBuffer){const data=typeof value==='string'?encoder.encode(value):value;chunks.push(data);length+=data.byteLength;}
 function object(id:number,body:string){offsets[id]=length;add(id+' 0 obj\n'+body+'\nendobj\n');}
 function stream(id:number,dict:string,data:ArrayBuffer){offsets[id]=length;add(id+' 0 obj\n<< '+dict+' /Length '+data.byteLength+' >>\nstream\n');add(data);add('\nendstream\nendobj\n');}
 const w=widthMm*72/25.4,h=heightMm*72/25.4;
 add('%PDF-1.4\n');
 object(1,'<< /Type /Catalog /Pages 2 0 R >>');
 object(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
 for(let i=0;i<pages.length;i++){
  const url=URL.createObjectURL(new Blob([pages[i]],{type:'image/svg+xml;charset=utf-8'}));
  const canvas=document.createElement('canvas');
  try{
   const image=new Image();image.src=url;await image.decode();
   // High-resolution PDF raster fallback; SVG and browser Print retain vector artwork.
   const dpi=Math.min(400,6000*25.4/Math.max(widthMm,heightMm));
   canvas.width=Math.round(widthMm*dpi/25.4);canvas.height=Math.round(heightMm*dpi/25.4);
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
   ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const jpeg=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PDF page encoding failed')),'image/jpeg',1));
   const id=3+i*3;
   object(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Im0 '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>');
   stream(id+1,'/Type /XObject /Subtype /Image /Width '+canvas.width+' /Height '+canvas.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',await jpeg.arrayBuffer());
   const commands=encoder.encode('q '+w+' 0 0 '+h+' 0 0 cm /Im0 Do Q\n');
   stream(id+2,'',commands.buffer);
  }finally{URL.revokeObjectURL(url);canvas.width=0;canvas.height=0;}
 }
 const xref=length;add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 for(let i=1;i<offsets.length;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 return new Blob(chunks,{type:'application/pdf'});
}
