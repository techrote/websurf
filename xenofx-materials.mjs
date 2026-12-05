/** Noixtur channel selection, contrast/tint, blend operators and pseudo-Fresnel
 * adapted from XenoField e6bdf5e741a69976be81066329cecda4cd6e20f6 shaders.js.
 * World triplanar projection, finite-distance LOD and rideability guard are
 * WebSurf additions. There is no spectral FFT or physical thin-film claim.
 */
export const WGSL_NOIXTUR_FUNCTIONS = /*wgsl*/`
@group(3) @binding(1) var xenoDetail:texture_2d<f32>;
@group(3) @binding(2) var xenoDetailSampler:sampler;
@group(3) @binding(3) var xenoSkyA:texture_2d<f32>;
@group(3) @binding(4) var xenoSkyB:texture_2d<f32>;
@group(3) @binding(5) var xenoSkySampler:sampler;
fn noixturChannel(p:vec4f)->f32 {
 let mode=i32(round(xp.p[32].w));var n=p.r;
 if(mode==1){n=p.g;}else if(mode==2){n=p.b;}else if(mode==3){n=sat(p.a*.52+p.g*.28+p.b*.20);}
 return sat((n-.5)*max(xp.p[31].z,.01)+.5);
}
fn noixturSample(uv0:vec2f,lod:f32)->f32 {
 let drift=xp.p[0].w*xp.p[31].w*.025;
 let uv=uv0*max(xp.p[31].y,.001)*7.0+vec2f(drift,-drift*.71);
 return noixturChannel(textureSampleLevel(xenoDetail,xenoDetailSampler,uv*.61,lod));
}
fn noixturWorld(world:vec3f,normal:vec3f,lod:f32)->f32 {
 var p=world/max(1.0,xp.p[27].z)+xp.p[23].www*.013;
 // The donor's periodic atlas is decorrelated by a continuous coarse warp.
 p+=sin(p.yzx*3.1+p.zxy*1.7)*.16;
 var weights=pow(abs(normal)+vec3f(.0001),vec3f(4.0));weights/=max(.00001,weights.x+weights.y+weights.z);
 // The owned 128x128 atlas has exactly eight mip levels. At level 7
 // every projection reads the same 1x1 texel. Keep the old weighted sum
 // and arithmetic order, but use one channel decode and texture sample.
 let first=noixturSample(p.yz,lod);
 if(lod>=7.0){return first*weights.x+first*weights.y+first*weights.z;}
 return first*weights.x+noixturSample(p.xz,lod)*weights.y+noixturSample(p.xy,lod)*weights.z;
}
fn xenoSoftComponent(b:f32,s:f32)->f32 {
 if(s<=.5){return b-(1.0-2.0*s)*b*(1.0-b);}var d=sqrt(max(b,0.0));
 if(b<=.25){d=((16.0*b-12.0)*b+4.0)*b;}return b+(2.0*s-1.0)*(d-b);
}
fn noixturBlend(base:vec3f,n:f32)->vec3f {
 let tint=mix(vec3f(n),xp.p[32].rgb*n,.72);let mode=i32(round(xp.p[34].y));
 let b=clamp(base,vec3f(0.0),vec3f(1.0));let s=clamp(tint,vec3f(0.0),vec3f(1.0));var mixed=base*tint;
 if(mode==1){mixed=select(2.0*b*s,1.0-2.0*(1.0-b)*(1.0-s),b>vec3f(.5));}
 if(mode==2){mixed=vec3f(xenoSoftComponent(b.x,s.x),xenoSoftComponent(b.y,s.y),xenoSoftComponent(b.z,s.z));}
 if(mode==3){mixed=1.0-(1.0-b)*(1.0-s);}
 if(mode==4){mixed=select(2.0*b*s,1.0-2.0*(1.0-b)*(1.0-s),s>vec3f(.5));}
 if(mode==5){mixed=abs(base-tint);}
 if(mode==6){mixed=min(vec3f(1.0),b/max(vec3f(1e-5),1.0-s));}
 if(mode==7){mixed=max(vec3f(0.0),1.0-(1.0-b)/max(s,vec3f(1e-5)));}
 return mix(base,mixed,sat(xp.p[31].x));
}
fn xenoFresnel(nov:f32)->f32 {
 let q=1.0-sat(nov);let q2=q*q;let q5=q2*q2*q;
 return sat(mix(xp.p[33].x,xp.p[33].y,mix(q2,q5,xp.p[33].z)));
}
fn xenoEnvironment(direction:vec3f)->vec3f {
 if(xp.p[30].w<.5){return mix(xp.p[6].rgb,xp.p[5].rgb,sat(direction.y));}
 let uv=vec2f(atan2(direction.z,direction.x)*.159154943+.5,acos(clamp(direction.y,-1.0,1.0))*.318309886);
 let lod=xp.p[34].x*xp.p[35].x;
 let blend=xp.p[34].w;let index=xp.p[30].z;
 if(blend==0.0||blend==1.0){
  let useB=(index>.5)==(blend==1.0);
  if(useB){return textureSampleLevel(xenoSkyB,xenoSkySampler,uv,lod).rgb;}
  return textureSampleLevel(xenoSkyA,xenoSkySampler,uv,lod).rgb;
 }
 let a=textureSampleLevel(xenoSkyA,xenoSkySampler,uv,lod).rgb;let b=textureSampleLevel(xenoSkyB,xenoSkySampler,uv,lod).rgb;
 let current=mix(a,b,xp.p[30].z);let previous=mix(b,a,xp.p[30].z);
 return mix(previous,current,xp.p[34].w);
}
`;

export const WGSL_MATERIAL_FUNCTIONS = WGSL_NOIXTUR_FUNCTIONS + /*wgsl*/`
// Donor MESH_SURFACE reliefAt, finite differences and oblique mapping 11.
// Reflection only; no displacement or collision normal changes.
fn xenoReliefAt(uv:vec2f,lod:f32)->f32 {
 return dot(textureSampleLevel(xenoDetail,xenoDetailSampler,uv,lod).rgb*2.0-1.0,vec3f(.55,.30,.15));
}
fn xenoReliefNormal(p:vec3f,normal:vec3f,lod:f32,detail:f32,rideable:f32)->vec3f {
 let a=vec3f(.754,.569,.326);let b=vec3f(-.438,.812,.389);
 let uv=vec2f(dot(p,a),dot(p,b))*.43;
 let r=xenoReliefAt(uv,lod);
 let rx=xenoReliefAt(uv+vec2f(.004,0.0),lod)-r;
 let ry=xenoReliefAt(uv+vec2f(0.0,.004),lod)-r;
 let g=a*rx+b*ry;let tangent=g-normal*dot(g,normal);
 let perturb=tangent*(8.0*detail*select(1.0,.2,rideable>.5));
 return normalize(normal+perturb/max(1.0,length(perturb)*4.0));
}
fn xenoMaterial(base:vec3f,world:vec3f,normal:vec3f,view:vec3f,rideable:f32)->vec3f {
 let style=i32(round(xp.p[22].x));if(style==0||xp.p[4].w<=0.0){return base;}
 let scale=max(.01,xp.p[22].y)/max(1.0,xp.p[27].z);let p=world*scale+xp.p[23].www*.013;
 let distance=length(xp.p[0].xyz-world);let detail=clamp(xp.p[22].z,0.0,xp.p[28].z)*(1.0-smoothstep(xp.p[27].z*6.0,xp.p[27].z*35.0,distance));
 let lod=clamp(log2(max(1.0,distance/max(1.0,xp.p[27].z*.15))),0.0,7.0);
 var a=.5+.5*sin(p.x*.73+p.y*.19+sin(p.z*.37));var b=.5;var n=a;
 if(xp.p[34].z>.5){n=mix(a,noixturWorld(world,normal,lod),.65+detail*.3);if(style==3||style==4||style==8){b=textureSampleLevel(xenoDetail,xenoDetailSampler,p.xz*.61,lod).a;}}else{a=perlin(p);b=perlin(p*3.17+vec3f(7.1,3.2,1.9));n=sat((mix(a,b,detail*.18)-.5)*xp.p[23].z+.5);}
 // These are uniform material-style decisions. Fallback Perlin still
 // calculates both noise fields because the base channel uses both.
 var veins=0.0;if(style==3||style==4){veins=pow(1.0-abs(b*2.0-1.0),12.0)*xp.p[23].y;}
 let facing=abs(dot(normalize(normal),normalize(view)));
 var spectral=vec3f(0.0);
 if(style==2||style==4||style==9||xp.p[22].w>0.0){spectral=.5+.5*cos(vec3f(0.0,2.094,4.188)+(n*5.0+facing*4.0+xp.p[0].w*.03));}
 var c=base*(.6+n*.8);
 if(style==2){c=mix(c,spectral*(.4+n),xp.p[22].w*.7);}
 if(style==3){c+=xp.p[20].rgb*veins*xp.p[23].x*2.0;}
 if(style==4){c=base*(.18+n*.3)+spectral*veins*xp.p[23].x;}
 if(style==5){c=mix(base,vec3f(.83,.86,.88),.45)*(.72+n*.4);}
 if(style==6){let q=fract(world*scale*.7);let grid=1.0-smoothstep(.015,.04,min(q.x,min(q.y,q.z)));c=base*(.35+n*.4)+xp.p[20].rgb*grid*xp.p[23].x;}
 if(style==7){let layer=.5+.5*sin(p.y*24.0+n*3.0+sin(p.x*.8+p.z*.65)*1.5);let bed=smoothstep(.2,.8,layer);c=base*(.48+.95*bed)*mix(vec3f(1.0),xp.p[32].rgb*1.7,.38);}
 if(style==8){let fracture=pow(max(0.0,1.0-abs(b*2.0-1.0)),8.0);c=base*(.28+n*.65)+xp.p[20].rgb*fracture*xp.p[23].x*(.5+xp.p[23].y);}
 if(style==9){let facets=.5+.5*cos(dot(p,vec3f(3.0,5.0,7.0))+n*4.0);let band=smoothstep(.2,.8,facets);c=mix(base*(.35+n*.5),spectral*(.35+band*.8),sat(xp.p[22].w*.65));}
 if(xp.p[34].z>.5&&xp.p[31].x>0.0){c=noixturBlend(c,n);}
 if(xp.p[33].w>0.0){
  var reflectionNormal=normalize(normal);var reflectionFacing=facing;
  if(style>=7&&xp.p[34].z>.5&&detail>.001){
   reflectionNormal=xenoReliefNormal(p,reflectionNormal,lod,detail,rideable);
   reflectionFacing=abs(dot(reflectionNormal,normalize(view)));
  }
  let reflection=xenoEnvironment(reflect(-normalize(view),reflectionNormal));
  c=mix(c,reflection*xp.p[33].w,xenoFresnel(reflectionFacing)*sat(xp.p[33].w));
 }
 c+=spectral*pow(1.0-facing,3.0)*xp.p[22].w*.2;
 let strength=clamp(xp.p[4].w*select(.75,.35,rideable>.5),0.0,select(1.0,.35,rideable>.5));
 return mix(base,max(c,vec3f(0.0)),strength);
}
`;

export const GLSL_NOIXTUR_FUNCTIONS = /*glsl*/`
uniform sampler2D xenoDetail;uniform sampler2D xenoSkyA;uniform sampler2D xenoSkyB;
float noixturChannel(vec4 p){int mode=int(floor(xp[32].w+.5));float n=p.r;if(mode==1)n=p.g;else if(mode==2)n=p.b;else if(mode==3)n=clamp(p.a*.52+p.g*.28+p.b*.20,0.0,1.0);return clamp((n-.5)*max(xp[31].z,.01)+.5,0.0,1.0);}
float noixturSample(vec2 uv0,float lod){float drift=xp[0].w*xp[31].w*.025;vec2 uv=uv0*max(xp[31].y,.001)*7.0+vec2(drift,-drift*.71);return noixturChannel(textureLod(xenoDetail,uv*.61,lod));}
float noixturWorld(vec3 world,vec3 normal,float lod){vec3 p=world/max(1.0,xp[27].z)+xp[23].www*.013;p+=sin(p.yzx*3.1+p.zxy*1.7)*.16;vec3 weights=pow(abs(normal)+vec3(.0001),vec3(4.0));weights/=max(.00001,weights.x+weights.y+weights.z);float first=noixturSample(p.yz,lod);if(lod>=7.0)return first*weights.x+first*weights.y+first*weights.z;return first*weights.x+noixturSample(p.xz,lod)*weights.y+noixturSample(p.xy,lod)*weights.z;}
float xenoSoftComponent(float b,float s){if(s<=.5)return b-(1.0-2.0*s)*b*(1.0-b);float d=sqrt(max(b,0.0));if(b<=.25)d=((16.0*b-12.0)*b+4.0)*b;return b+(2.0*s-1.0)*(d-b);}
vec3 noixturBlend(vec3 base,float n){vec3 tint=mix(vec3(n),xp[32].rgb*n,.72);int mode=int(floor(xp[34].y+.5));vec3 b=clamp(base,0.0,1.0),s=clamp(tint,0.0,1.0),mixed=base*tint;if(mode==1)mixed=mix(2.0*b*s,1.0-2.0*(1.0-b)*(1.0-s),step(vec3(.500001),b));if(mode==2)mixed=vec3(xenoSoftComponent(b.x,s.x),xenoSoftComponent(b.y,s.y),xenoSoftComponent(b.z,s.z));if(mode==3)mixed=1.0-(1.0-b)*(1.0-s);if(mode==4)mixed=mix(2.0*b*s,1.0-2.0*(1.0-b)*(1.0-s),step(vec3(.500001),s));if(mode==5)mixed=abs(base-tint);if(mode==6)mixed=min(vec3(1.0),b/max(vec3(1e-5),1.0-s));if(mode==7)mixed=max(vec3(0.0),1.0-(1.0-b)/max(s,vec3(1e-5)));return mix(base,mixed,clamp(xp[31].x,0.0,1.0));}
float xenoFresnel(float nov){float q=1.0-clamp(nov,0.0,1.0),q2=q*q,q5=q2*q2*q;return clamp(mix(xp[33].x,xp[33].y,mix(q2,q5,xp[33].z)),0.0,1.0);}
vec3 xenoEnvironment(vec3 direction){if(xp[30].w<.5)return mix(xp[6].rgb,xp[5].rgb,clamp(direction.y,0.0,1.0));vec2 uv=vec2(atan(direction.z,direction.x)*.159154943+.5,1.0-acos(clamp(direction.y,-1.0,1.0))*.318309886);float lod=xp[34].x*xp[35].x,blend=xp[34].w,index=xp[30].z;if(blend==0.0||blend==1.0){if((index>.5)==(blend==1.0))return textureLod(xenoSkyB,uv,lod).rgb;return textureLod(xenoSkyA,uv,lod).rgb;}vec3 a=textureLod(xenoSkyA,uv,lod).rgb,b=textureLod(xenoSkyB,uv,lod).rgb;return mix(mix(b,a,xp[30].z),mix(a,b,xp[30].z),xp[34].w);}
`;

export const GLSL_MATERIAL_FUNCTIONS = GLSL_NOIXTUR_FUNCTIONS + /*glsl*/`
float xenoReliefAt(vec2 uv,float lod){return dot(textureLod(xenoDetail,uv,lod).rgb*2.0-1.0,vec3(.55,.30,.15));}
vec3 xenoReliefNormal(vec3 p,vec3 normal,float lod,float detail,float rideable){
 vec3 a=vec3(.754,.569,.326),b=vec3(-.438,.812,.389);vec2 uv=vec2(dot(p,a),dot(p,b))*.43;
 float r=xenoReliefAt(uv,lod),rx=xenoReliefAt(uv+vec2(.004,0),lod)-r,ry=xenoReliefAt(uv+vec2(0,.004),lod)-r;
 vec3 g=a*rx+b*ry,tangent=g-normal*dot(g,normal),perturb=tangent*(8.0*detail*(rideable>.5?.2:1.0));
 return normalize(normal+perturb/max(1.0,length(perturb)*4.0));
}
vec3 xenoMaterial(vec3 base,vec3 world,vec3 normal,vec3 view,float rideable){
 int style=int(floor(xp[22].x+.5));if(style==0||xp[4].w<=0.0)return base;
 float scale=max(.01,xp[22].y)/max(1.0,xp[27].z);vec3 p=world*scale+xp[23].www*.013;
 float distance=length(xp[0].xyz-world),detail=clamp(xp[22].z,0.0,xp[28].z)*(1.0-smoothstep(xp[27].z*6.0,xp[27].z*35.0,distance));
 float lod=clamp(log2(max(1.0,distance/max(1.0,xp[27].z*.15))),0.0,7.0),a=.5+.5*sin(p.x*.73+p.y*.19+sin(p.z*.37)),b=.5,n=a;
 if(xp[34].z>.5){n=mix(a,noixturWorld(world,normal,lod),.65+detail*.3);if(style==3||style==4||style==8)b=textureLod(xenoDetail,p.xz*.61,lod).a;}else{a=xenoPerlin(p);b=xenoPerlin(p*3.17+vec3(7.1,3.2,1.9));n=clamp((mix(a,b,detail*.18)-.5)*xp[23].z+.5,0.0,1.0);}
 float veins=0.0;if(style==3||style==4)veins=pow(1.0-abs(b*2.0-1.0),12.0)*xp[23].y;
 float facing=abs(dot(normalize(normal),normalize(view)));
 vec3 spectral=vec3(0.0);if(style==2||style==4||style==9||xp[22].w>0.0)spectral=.5+.5*cos(vec3(0.0,2.094,4.188)+(n*5.0+facing*4.0+xp[0].w*.03));
 vec3 c=base*(.6+n*.8);
 if(style==2)c=mix(c,spectral*(.4+n),xp[22].w*.7);if(style==3)c+=xp[20].rgb*veins*xp[23].x*2.0;if(style==4)c=base*(.18+n*.3)+spectral*veins*xp[23].x;if(style==5)c=mix(base,vec3(.83,.86,.88),.45)*(.72+n*.4);
 if(style==6){vec3 q=fract(world*scale*.7);float grid=1.0-smoothstep(.015,.04,min(q.x,min(q.y,q.z)));c=base*(.35+n*.4)+xp[20].rgb*grid*xp[23].x;}
 if(style==7){float layer=.5+.5*sin(p.y*24.0+n*3.0+sin(p.x*.8+p.z*.65)*1.5),bed=smoothstep(.2,.8,layer);c=base*(.48+.95*bed)*mix(vec3(1.0),xp[32].rgb*1.7,.38);}
 if(style==8){float fracture=pow(max(0.0,1.0-abs(b*2.0-1.0)),8.0);c=base*(.28+n*.65)+xp[20].rgb*fracture*xp[23].x*(.5+xp[23].y);}
 if(style==9){float facets=.5+.5*cos(dot(p,vec3(3.0,5.0,7.0))+n*4.0),band=smoothstep(.2,.8,facets);c=mix(base*(.35+n*.5),spectral*(.35+band*.8),clamp(xp[22].w*.65,0.0,1.0));}
 if(xp[34].z>.5&&xp[31].x>0.0)c=noixturBlend(c,n);
 if(xp[33].w>0.0){vec3 reflectionNormal=normalize(normal);float reflectionFacing=facing;
 if(style>=7&&xp[34].z>.5&&detail>.001){reflectionNormal=xenoReliefNormal(p,reflectionNormal,lod,detail,rideable);reflectionFacing=abs(dot(reflectionNormal,normalize(view)));}
 vec3 reflection=xenoEnvironment(reflect(-normalize(view),reflectionNormal));c=mix(c,reflection*xp[33].w,xenoFresnel(reflectionFacing)*clamp(xp[33].w,0.0,1.0));}
 c+=spectral*pow(1.0-facing,3.0)*xp[22].w*.2;float strength=clamp(xp[4].w*(rideable>.5?.35:.75),0.0,rideable>.5?.35:1.0);return mix(base,max(c,vec3(0.0)),strength);
}
`;
