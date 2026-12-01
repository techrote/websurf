import {SIMULATION_LIMITS} from './simulation.mjs';

/** Gate speed belongs to the crossing instant, which may precede a collision
 * later in the same tick. Missing/invalid observations use the caller's state. */
export const MAX_GATE_SPEED=Math.hypot(SIMULATION_LIMITS.maxSpeed,SIMULATION_LIMITS.maxSpeed);
export function gateObservationSpeed(event,fallback=0){
  const value=event?.speed;
  return Number.isFinite(value)&&value>=0&&value<=MAX_GATE_SPEED?value:Number.isFinite(fallback)&&fallback>=0?fallback:0;
}

/** A bounded speed trace that preserves short peaks and losses. Five-Hz buckets
 * retain their first, minimum, maximum and last tick in chronological order.
 * These are observations only; they never smooth or modify simulation velocity. */
export const SPEED_TRACE_LIMIT = 18001;
export class SpeedTrace {
  constructor(hz){
    if(![66,100].includes(hz))throw Error('Speed trace needs a supported tick rate');
    this.hz=hz;this.bucketTicks=Math.ceil(hz/5);this.maxTicks=hz*900;
    this.points=[];this.bucket=null;this.lastTick=-1;this.maxSpeed=0;this.peakTick=0;
  }
  add(tick,speed){
    if(!Number.isInteger(tick)||tick<0||tick>this.maxTicks||tick<=this.lastTick||!Number.isFinite(speed)||speed<0)return false;
    this.lastTick=tick;
    if(speed>this.maxSpeed){this.maxSpeed=speed;this.peakTick=tick;}
    const index=Math.floor(tick/this.bucketTicks),point={tick,speed};
    if(this.bucket&&this.bucket.index!==index)this.flush();
    if(!this.bucket)this.bucket={index,first:point,last:point,min:point,max:point};
    else{this.bucket.last=point;if(speed<this.bucket.min.speed)this.bucket.min=point;if(speed>this.bucket.max.speed)this.bucket.max=point;}
    return true;
  }
  pending(){
    if(!this.bucket)return [];
    const unique=new Map([this.bucket.first,this.bucket.min,this.bucket.max,this.bucket.last].map(point=>[point.tick,point]));
    return [...unique.values()].sort((a,b)=>a.tick-b.tick).map(point=>[point.tick/this.hz,point.speed]);
  }
  flush(){
    for(const point of this.pending())if(this.points.length<SPEED_TRACE_LIMIT)this.points.push(point);
    this.bucket=null;return this.points;
  }
  snapshot(){return [...this.points.map(point=>[...point]),...this.pending()];}
  finish(){this.flush();return this.points;}
}
