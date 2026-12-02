/** Bounded spectator lines derived only from an already verified trace row. */
export const CONTACT_OVERLAY_LIMITS=Object.freeze({contacts:12,segments:32,lines:192});
const valid=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const colors={path:[.34,.48,.55],normal:[.30,.80,.62],incoming:[.93,.42,.35],outgoing:[.30,.57,.94],body:[.65,.42,.85]};
export function contactOverlayLines(row){
  const positions=[],color=[];let contacts=0,segments=0;
  const line=(a,b,tint)=>{if(!valid(a)||!valid(b)||positions.length/6>=CONTACT_OVERLAY_LIMITS.lines)return;positions.push(...a,...b);color.push(...tint,...tint);};
  const arrow=(from,to,tint)=>{
    const delta=to.map((n,i)=>n-from[i]),length=Math.hypot(...delta);if(length<.000001)return;
    line(from,to,tint);const direction=delta.map(n=>n/length),reference=Math.abs(direction[1])>.9?[1,0,0]:[0,1,0];
    let side=[direction[1]*reference[2]-direction[2]*reference[1],direction[2]*reference[0]-direction[0]*reference[2],direction[0]*reference[1]-direction[1]*reference[0]];
    const sideLength=Math.hypot(...side),head=Math.min(9,length*.22);side=side.map(n=>n/sideLength);
    for(const sign of [-1,1])line(to,to.map((n,i)=>n-direction[i]*head+side[i]*head*.45*sign),tint);
  };
  for(const segment of (Array.isArray(row?.segments)?row.segments:[]).slice(0,CONTACT_OVERLAY_LIMITS.segments)){
    if(!valid(segment?.a)||!valid(segment?.b))continue;line(segment.a,segment.b,colors.path);segments++;
  }
  for(const contact of (Array.isArray(row?.contacts)?row.contacts:[]).slice(0,CONTACT_OVERLAY_LIMITS.contacts)){
    if(!valid(contact?.position)||!valid(contact?.normal))continue;
    const p=contact.position,nLength=Math.hypot(...contact.normal);if(nLength<.000001)continue;
    arrow(p,p.map((n,i)=>n+contact.normal[i]/nLength*65),colors.normal);contacts++;
    for(const [field,tint,incoming] of [['incoming',colors.incoming,true],['outgoing',colors.outgoing,false],['bodyVelocity',colors.body,false]]){
      const vector=contact[field];if(!valid(vector))continue;
      const magnitude=Math.hypot(...vector),factor=magnitude?Math.min(.07,95/magnitude):0;
      const end=p.map((n,i)=>n+vector[i]*factor*(incoming?-1:1));
      incoming?arrow(end,p,tint):arrow(p,end,tint);
    }
  }
  return {positions,color,contacts,segments,omittedContacts:Math.max(0,(row?.contacts?.length||0)-contacts),omittedSegments:Math.max(0,(row?.segments?.length||0)-segments)};
}
