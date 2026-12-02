/** Readable movement observations. This model cannot write simulation or run state. */
const contacts={AIR:{label:'AIR',glyph:'↓'},SURF:{label:'ON RAMP',glyph:'∠'},GROUND:{label:'GROUNDED',glyph:'━'},WALL:{label:'WALL CONTACT',glyph:'┃'}};
const names={checkpoint:'Checkpoint',split:'Split',teleport:'Portal transfer',boost:'Boost',bounce:'Bounce',fall:'Fall · assisted',recover:'Recovery · assisted',respawn:'Respawn · assisted',finish:'Finish',invalid:'Invalid run','collision-budget':'Movement limit hit'};
const priorities={boost:20,bounce:25,split:30,checkpoint:40,teleport:50,fall:70,recover:75,respawn:75,finish:90,invalid:100,'collision-budget':100};
const speedOf=state=>{const v=state?.velocity;return Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)?Math.hypot(v[0],v[2]):0;};
export class MovementFeedback {
  constructor({hz=66,windowSeconds=.2,holdSeconds=1.2}={}){
    if(![66,100].includes(hz))throw Error('Movement feedback needs a supported tick rate');
    this.hz=hz;this.windowSeconds=Math.max(.1,Math.min(.5,Number(windowSeconds)||.2));this.holdSeconds=Math.max(.4,Math.min(3,Number(holdSeconds)||1.2));this.reset();
  }
  reset(state={}){
    if([66,100].includes(state.hz))this.hz=state.hz;
    this.samples=[];this.lastTick=-1;this.lastContact='AIR';this.lastEvent=null;this.current={speed:0,delta:0,deltaSeconds:0,trend:'steady',contact:'AIR',contactLabel:'AIR',contactGlyph:'↓',surfaceLabel:'',event:null,contactChanged:false};
    if(Number.isInteger(state.tick))this.update(state);return this.snapshot();
  }
  update(state={}){
    if(!Number.isInteger(state.tick)||state.tick<0)return this.snapshot();
    if(state.tick<this.lastTick||[66,100].includes(state.hz)&&state.hz!==this.hz)return this.reset(state);
    if(state.tick===this.lastTick)return this.snapshot();
    const speed=speedOf(state),tick=state.tick,windowTicks=Math.round(this.windowSeconds*this.hz);
    this.samples.push({tick,speed});while(this.samples.length>1&&this.samples[1].tick<=tick-windowTicks)this.samples.shift();
    // A caller may skip display ticks. The bounded history remains honest about
    // its actual elapsed interval rather than inventing unseen intermediate data.
    while(this.samples.length>Math.ceil(this.hz*this.windowSeconds)+2)this.samples.shift();
    const first=this.samples[0],delta=speed-first.speed,deltaSeconds=(tick-first.tick)/this.hz;
    const contact=Object.hasOwn(contacts,state.contact)?state.contact:'AIR',description=contacts[contact];let glyph=description.glyph;
    if(contact==='SURF'&&Array.isArray(state.normal)&&state.normal.length===3){const yaw=Number.isFinite(state.yaw)?state.yaw:0,lean=state.normal[0]*Math.cos(yaw)-state.normal[2]*Math.sin(yaw);if(Math.abs(lean)>.05)glyph=lean>0?'╲':'╱';}
    let chosen=null;
    for(const event of Array.isArray(state.events)?state.events:[])if(Object.hasOwn(priorities,event.type)&&(!chosen||priorities[event.type]>priorities[chosen.type]))chosen=event;
    if(chosen){const authored=['split','checkpoint'].includes(chosen.type)&&chosen.label&&chosen.label!==chosen.id?' · '+String(chosen.label).slice(0,60):'';this.lastEvent={type:chosen.type,label:names[chosen.type]+authored,tick,until:tick+Math.round(this.holdSeconds*this.hz)};}
    if(this.lastEvent&&tick>this.lastEvent.until)this.lastEvent=null;
    const threshold=Math.max(6,speed*.008),trend=deltaSeconds<.1||Math.abs(delta)<threshold?'steady':delta>0?'gaining':'losing';
    this.current={speed,delta,deltaSeconds,trend,contact,contactLabel:description.label,contactGlyph:glyph,
      surfaceLabel:contact!=='AIR'&&typeof state.surface==='string'&&state.surface!=='surf'?state.surface.toUpperCase().slice(0,20):'',
      event:this.lastEvent?{type:this.lastEvent.type,label:this.lastEvent.label,tick:this.lastEvent.tick}:null,
      contactChanged:this.lastTick>=0&&contact!==this.lastContact};
    this.lastTick=tick;this.lastContact=contact;return this.snapshot();
  }
  snapshot(){return {...this.current,event:this.current.event?{...this.current.event}:null};}
}
export const createMovementFeedback=options=>new MovementFeedback(options);
