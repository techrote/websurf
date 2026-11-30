import {rampTriangles,materials} from './scene-objects.mjs';
export function compileScene(stages,theme,objects=[]){
const out=[],rad=Math.PI/180;
const point=(s,x,y,z)=>{const a=s[3]*rad;return [s[0]+x*Math.cos(a)+z*Math.sin(a),s[1]+y,s[2]-x*Math.sin(a)+z*Math.cos(a)]};
const entry=s=>point(s,-s[5]*.2,-s[5]*.2*s[6]+40,-40);
const palettes=[[0xb6c8dc,0xa96b4f,0x48556b],[0x777d43,0x436c73,0x68665b],[0x79904e,0xb18a61,0x654535],[0xbcc4cc,0x77818a,0x535b64],[0xd3a536,0x8c4168,0x343e42],[0x6f9b54,0xb17a36,0x39443b]];
const [left,right,wall]=palettes[theme];
stages.forEach((s,i)=>{const [x,y,z,yaw,d,w,k,links]=s,a=yaw*rad,bend=theme===1?220:theme===2?-120:theme===5?160:0,bank=theme===1?80:theme===5?50:0;
const add=(kind,pos,size,color,extra={})=>out.push({kind,pos,size,color,stage:i,...extra});
for(const side of [1,-1])out.push({kind:'ramp',stage:i,color:side===1?left:right,triangles:rampTriangles({x,y,z,yaw,d,w:w*side,slope:k*side,bend,bank:bank*side})});
if(theme===3||theme===5)add('booster',point(s,0,-w*k*.4,-d*.45),[w*1.8,w*k+160,240],0xffa044,{yaw});
if(theme===1||theme===2)add('floor',point(s,w+220,-w*k-50,-d*.5),[300,40,300],wall);
for(const side of [-1,1])for(let j=1;j<=3;j++)add('wall',point(s,side*(w+100),-w*k+150,-d*j/4),[90,500,90],wall);
if(theme>=4)add('ceiling',point(s,0,400,-d/2),[Math.abs(Math.cos(a))*w*2+Math.abs(Math.sin(a))*d,30,Math.abs(Math.sin(a))*w*2+Math.abs(Math.cos(a))*d],wall);
if(links.length)links.forEach((idx,j)=>{if(stages[idx])add('teleport',point(s,links.length===1?0:(j?1:-1)*w*.5,-w*k*.45,-d+100),[links.length===1?w*2:w,w*k+200,links.length===1?180:160],0x9367de,{dest:entry(stages[idx]),arrival:stages[idx][3]});});
else add('finish',point(s,0,-w*k*.45,-d+100),[w*2,w*k+240,w*2],0x44cc88);
});
objects.forEach((o,i)=>out.push(o.kind==='ramp'?{kind:o.kind,object:i,color:materials[o.material],triangles:rampTriangles(o)}:{kind:o.kind,object:i,color:materials[o.material],pos:[o.x,o.y,o.z],size:[o.w,o.h,o.d],yaw:o.yaw,dest:[o.dx,o.dy,o.dz],arrival:o.arrival}));
return {objects:out,spawn:entry(stages[0]),yaw:stages[0][3]};
}
