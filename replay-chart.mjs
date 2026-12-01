/** A cached two-dimensional analysis chart. The cursor is the only per-frame
 * drawing; timeline data is rebuilt only after a recording or size changes. */
export function createReplayChart(canvas, onSeek) {
  const base=document.createElement('canvas'),context=canvas.getContext('2d'),ink=base.getContext('2d');
  let primary=null,reference=null,width=0,height=0,ratio=1,lastTick=-1;
  const left=43,right=14,top=19,bottom=39;
  const colors={AIR:'#56748d',SURF:'#94cdbb',GROUND:'#cfaa75',WALL:'#ba9bcd'};
  const x=t=>left+t/Math.max(.001,primary?.duration||1)*(width-left-right);
  function rebuild(){
    const box=canvas.getBoundingClientRect();width=Math.max(240,Math.floor(box.width));height=Math.max(140,Math.floor(box.height));ratio=Math.min(devicePixelRatio||1,2);
    canvas.width=base.width=Math.ceil(width*ratio);canvas.height=base.height=Math.ceil(height*ratio);
    ink.setTransform(ratio,0,0,ratio,0,0);ink.clearRect(0,0,width,height);
    ink.font='9px system-ui';ink.fillStyle='#9cb4c1';ink.fillText('u/s',0,10);
    if(!primary){ink.fillText('Verified speed and contact history appears here.',left,65);lastTick=-1;draw(0);return;}
    const maximum=Math.max(100,primary.maxSpeed,reference?.maxSpeed||0)*1.05,plotHeight=height-top-bottom;
    const y=speed=>top+(1-speed/maximum)*plotHeight;
    for(let i=0;i<=3;i++){
      const value=maximum*i/3,py=y(value);ink.strokeStyle='#c8e2e61b';ink.lineWidth=1;ink.beginPath();ink.moveTo(left,py);ink.lineTo(width-right,py);ink.stroke();
      ink.fillStyle='#8da8b7';ink.textAlign='right';ink.fillText(String(Math.round(value)),left-8,py+3);
    }
    ink.textAlign='left';
    function trace(analysis,color){
      if(!analysis)return;ink.strokeStyle=color;ink.lineWidth=1.7;ink.beginPath();let first=true;
      const stride=Math.max(1,Math.floor(analysis.samples.length/4000));
      for(let i=0;i<analysis.samples.length;i+=stride){const s=analysis.samples[i],t=s.tick/analysis.hz;if(t>primary.duration)break;const px=x(t),py=y(s.speed);first?ink.moveTo(px,py):ink.lineTo(px,py);first=false;}
      const final=analysis.samples.at(-1);if(final.tick/analysis.hz<=primary.duration)ink.lineTo(x(final.tick/analysis.hz),y(final.speed));ink.stroke();
    }
    trace(reference,'#e0b480');trace(primary,'#b3e5d3');
    for(const contact of primary.contacts){const start=x(contact.from/primary.hz),end=x(Math.min(primary.ticks,contact.to)/primary.hz);ink.fillStyle=colors[contact.contact]||'#9689a4';ink.fillRect(start,height-bottom+10,Math.max(1,end-start),5);}
    for(const event of primary.events.filter(e=>['split','checkpoint','finish','teleport'].includes(e.type)).slice(0,200)){
      const px=x(event.time);ink.strokeStyle=event.type==='teleport'?'#b49cda66':'#b3e5d33d';ink.beginPath();ink.moveTo(px,top);ink.lineTo(px,height-bottom+16);ink.stroke();
    }
    ink.fillStyle='#8da8b7';ink.fillText('0.00 s',left,height-7);ink.textAlign='right';ink.fillText(primary.duration.toFixed(2)+' s',width-right,height-7);ink.textAlign='center';ink.fillText('AIR / SURF / GROUND CONTACT',width/2,height-7);ink.textAlign='left';lastTick=-1;draw(0);
  }
  function draw(tick){
    if(tick===lastTick)return;lastTick=tick;
    context.setTransform(1,0,0,1,0,0);context.clearRect(0,0,canvas.width,canvas.height);context.drawImage(base,0,0);context.setTransform(ratio,0,0,ratio,0,0);
    if(!primary)return;
    const px=x(tick/primary.hz);context.strokeStyle='#edf7ed';context.lineWidth=1;context.beginPath();context.moveTo(px,top-4);context.lineTo(px,height-bottom+18);context.stroke();
    context.fillStyle='#edf7ed';context.beginPath();context.moveTo(px-4,top-7);context.lineTo(px+4,top-7);context.lineTo(px,top-2);context.fill();
  }
  const seek=event=>{if(!primary)return;const rect=canvas.getBoundingClientRect(),fraction=Math.max(0,Math.min(1,(event.clientX-rect.left-left)/(width-left-right)));onSeek?.(fraction*primary.ticks);};
  let dragging=false;
  canvas.addEventListener('pointerdown',event=>{dragging=true;canvas.setPointerCapture(event.pointerId);seek(event);});
  canvas.addEventListener('pointermove',event=>{if(dragging)seek(event);});
  canvas.addEventListener('pointerup',()=>{dragging=false;});canvas.addEventListener('pointercancel',()=>{dragging=false;});
  return {setAnalyses(a,b=null){primary=a;reference=b;rebuild();},draw,resize:rebuild,dispose(){primary=reference=null;}};
}
