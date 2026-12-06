/** Frozen donor detailAtlas and mip packing, e6bdf5e741a69976be81066329cecda4cd6e20f6. */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function downsample(data,w,h){const nw=Math.max(1,w>>1),nh=Math.max(1,h>>1),out=new Float32Array(nw*nh*4);for(let y=0;y<nh;y++)for(let x=0;x<nw;x++){const x0=Math.floor(x*w/nw),x1=Math.max(x0+1,Math.floor((x+1)*w/nw)),y0=Math.floor(y*h/nh),y1=Math.max(y0+1,Math.floor((y+1)*h/nh));for(let yy=y0;yy<y1;yy++)for(let xx=x0;xx<x1;xx++)for(let c=0;c<4;c++)out[(y*nw+x)*4+c]+=data[(yy*w+xx)*4+c]/((x1-x0)*(y1-y0));}return {data:out,width:nw,height:nh};}
const f32=new Float32Array(1),u32=new Uint32Array(f32.buffer);
export function halfFloat(value){
 f32[0]=Math.max(-65504,Math.min(65504,Number.isFinite(value)?value:0));const x=u32[0],sign=(x>>>16)&0x8000,e=((x>>>23)&255)-127+15,m=x&0x7FFFFF;
 if(e<=0){if(e<-10)return sign;return sign|(((m|0x800000)>>(1-e))+0x1000>>13);}
 if(e>=31)return sign|0x7BFF;return sign|((e<<10)+(m+0x1000>>13));
}
export function mipChain(data,width,height){const levels=[];while(true){const half=new Uint16Array(data.length);for(let i=0;i<data.length;i++)half[i]=halfFloat(data[i]);levels.push({data:half,width,height});if(width===1&&height===1)break;({data,width,height}=downsample(data,width,height));}return levels;}

function noise(x,y,period,seed){
 const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,s=t=>t*t*t*(t*(t*6-15)+10);
 const gradient=(a,b,dx,dy)=>{a=(a%period+period)%period;b=(b%period+period)%period;const q=Math.sin(a*127.1+b*311.7+seed*7.13)*43758.5453;const angle=(q-Math.floor(q))*Math.PI*2;return Math.cos(angle)*dx+Math.sin(angle)*dy;};
 const a=gradient(ix,iy,fx,fy),b=gradient(ix+1,iy,fx-1,fy),c=gradient(ix,iy+1,fx,fy-1),d=gradient(ix+1,iy+1,fx-1,fy-1);return (a+(b-a)*s(fx))*(1-s(fy))+(c+(d-c)*s(fx))*s(fy);
}
export function detailAtlas(size=128){const data=new Float32Array(size*size*4);for(let y=0;y<size;y++)for(let x=0;x<size;x++){let v=0,amp=.6,period=8;for(let o=0;o<4;o++){v+=noise(x/size*period,y/size*period,period,19+o*17)*amp;amp*=.5;period*=2;}const i=(y*size+x)*4;data[i]=clamp(.5+v,0,1);data[i+1]=clamp(Math.abs(v)*3.8,0,1);data[i+2]=clamp(1-Math.abs(v)*3.3,0,1);data[i+3]=clamp(.5+noise(x/size*16,y/size*16,16,73),0,1);}return mipChain(data,size,size);}
