export function accelerate(v,w,cap,budget){const dot=v.reduce((s,x,i)=>s+x*w[i],0);const add=Math.max(0,Math.min(cap-dot,budget));return v.map((x,i)=>x+w[i]*add);}
export function clip(v,n){const dot=Math.min(0,v.reduce((s,x,i)=>s+x*n[i],0));return v.map((x,i)=>x-dot*n[i]);}
export function optimalAngle(speed,cap,budget){if(speed<=0||budget<=0)return 0;return Math.acos(Math.max(-1,Math.min(1,(cap-Math.min(cap,budget))/speed)));}
