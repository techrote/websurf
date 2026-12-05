/** Adapted XenoField V4.4b shaders. See TRANSPLANTATION.md and notices.
 * One 48×vec4 block is shared by WebGL and the native WebGPU FX owner.
 * Shader inputs are presentation-only; no physics state or RNG is imported.
 */
export const XENO_UNIFORM_FLOATS = 192;
export const XENO_UNIFORM_BYTES = XENO_UNIFORM_FLOATS * 4;
export const XENO_FIELDS = Object.freeze(['perlin','billow','ridge','voronoi','cellular','hash']);
export const XENO_SKIES = Object.freeze(['gradient','nebula','bands','aurora','corona','stars']);
import {XENO_MATERIALS,XENO_MATERIAL_BLENDS} from './xenofx-profile.mjs';
export {XENO_MATERIALS};
export const XENO_UNIFORM_LAYOUT = Object.freeze({
  cameraTime:0, rightAspect:1, upTan:2, forwardFar:3, resolutionNearIntensity:4,
  zenithFamily:5, horizonStars:6, nadirPlanetSize:7, sunRing:8, sunDirectionPlanet:9,
  cloudShape:10, cloudLighting:11, cloudPositionSteps:12, cloudSizeLightSteps:13,
  cloudBlendWindSmoothEnabled:14, volumePositionEnabled:15, volumeSizeSteps:16,
  volumeDensityShape:17, volumeSourcesWarp:18, volumeOptics:19, volumeColorBlend:20,
  skyWave:21, material:22, materialDetailsSeed:23, optics:24, effects:25,
  history:26, cacheTime:27, quality:28, skyShape:29, cloudDepth:30,
  noixtur:31, noixturTintPattern:32, fresnel:33, materialSampling:34, materialSky:35, rayResolution:36,
});
const f = (x,d=0) => Number.isFinite(Number(x)) ? Number(x) : d;
const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
const rgb = (v,d) => Array.isArray(v) ? v.map((x,i)=>clamp(f(x,d[i]),0,8)) : d;
const vec = (v,d) => Array.isArray(v) ? v.map((x,i)=>f(x,d[i])) : d;
const SKY_WAVES = [[.3,.4,.25,.2],[.61,.47,.38,.29],[1.8,.08,.13,.24],[.13,.91,.35,.73],[.85,.85,1.7,.46],[.3,.4,.25,.2]];

export function packXenoParams(profile = {}, frame = {}, plan = {}, state = {}, target = new Float32Array(XENO_UNIFORM_FLOATS)) {
  target.fill(0);
  const put = (slot,values) => target.set(values.map(x=>f(x)),slot*4);
  const camera = frame.camera || {}, matrix = camera.matrixWorld?.elements;
  const position = matrix ? [matrix[12],matrix[13],matrix[14]] : vec(frame.position,[0,0,0]);
  const right = matrix ? [matrix[0],matrix[1],matrix[2]] : vec(frame.right,[1,0,0]);
  const up = matrix ? [matrix[4],matrix[5],matrix[6]] : vec(frame.up,[0,1,0]);
  const forward = matrix ? [-matrix[8],-matrix[9],-matrix[10]] : vec(frame.forward,[0,0,-1]);
  const sky=profile.sky||{},cloud=profile.clouds||{},volume=profile.volume||{},material=profile.material||{},optics=profile.optics||{},temporal=profile.temporal||{};
  // The host's independent environmental clock already applies animationSpeed.
  const worldScale=Math.max(1,f(profile.worldScale,1000)),time=f(frame.time);
  const skyFamily=Math.max(0,XENO_SKIES.indexOf(sky.family));
  const width=Math.max(1,f(frame.width,plan.width||1)),height=Math.max(1,f(frame.height,plan.height||1));
  put(0,[...position,time]);put(1,[...right,f(camera.aspect,width/height)]);put(2,[...up,Math.tan(f(camera.fov,90)*Math.PI/360)]);
  put(3,[...forward,f(camera.far,60000)]);put(4,[width,height,f(camera.near,.5),plan.enabled===false?0:clamp(f(profile.intensity,1),0,4)]);
  put(5,[...rgb(sky.zenith,[.025,.07,.14]),skyFamily]);put(6,[...rgb(sky.horizon,[.35,.24,.52]),f(sky.stars,.3)]);
  put(7,[...rgb(sky.nadir,[.012,.025,.05]),f(sky.planetSize,.22)]);put(8,[...rgb(sky.sun,[1,.7,.4]),f(sky.ring)]);
  const sun=vec(sky.sunDirection,[-.4,.5,-.7]),len=Math.hypot(...sun)||1;put(9,[...sun.map(x=>x/len),f(sky.planet)]);
  put(10,[f(cloud.density,1),f(cloud.coverage,.7),Math.max(.01,f(cloud.scale,4)),f(cloud.altitude,.5)]);
  put(11,[Math.min(2,f(cloud.detail,.2)),f(cloud.shadowDark,4),f(cloud.sunIntensity,3),Math.max(.001,f(cloud.height,5))]);
  put(12,[...vec(cloud.position,[0,worldScale*4,-worldScale*5]),plan.cloudSteps||0]);
  put(13,[...vec(cloud.size,[worldScale*15,worldScale*8,worldScale*20]).map(x=>Math.max(1,x)),plan.lightSteps??1]);
  put(14,[f(state.cloudBlend,1),f(cloud.windSpeed,.15),f(cloud.cacheSmooth,.95),plan.cloudEdge?1:0]);
  put(15,[...vec(volume.position,[0,0,-worldScale*5]),plan.volumeEdge?1:0]);
  put(16,[...vec(volume.size,[worldScale*20,worldScale*12,worldScale*20]).map(x=>Math.max(1,x)),plan.volumeSteps||0]);
  put(17,[f(volume.density,.6),f(volume.threshold,.5),Math.max(.001,f(volume.softness,.15)),Math.max(.05,f(volume.power,1))]);
  put(18,[Math.max(0,XENO_FIELDS.indexOf(volume.source)),Math.max(0,XENO_FIELDS.indexOf(volume.secondary||'ridge')),f(volume.mix,.35),f(volume.warp,.4)]);
  put(19,[f(volume.emission,.5),Math.max(.001,f(volume.absorption,1)),f(volume.quantization),volume.repeat?1:0]);
  put(20,[...rgb(volume.color,[.4,.3,.8]),f(state.volumeBlend,1)]);put(21,SKY_WAVES[skyFamily]);
  put(22,[Math.max(0,XENO_MATERIALS.indexOf(material.style)),Math.max(.001,f(material.scale,1)),f(material.detail,1),f(material.iridescence,.3)]);
  put(23,[f(material.emission,.2),f(material.veins,.4),f(material.contrast,1),((f(profile.seed,1)>>>0)%65521)]);
  put(24,[f(optics.bloom,.2),f(optics.darkBloom),f(optics.exposure,1),f(optics.fog,.25)]);
  put(25,[f(optics.density,.5),f(optics.distortion),f(temporal.feedback),f(temporal.persistence,.8)]);
  put(26,[f(temporal.decay,.94),f(temporal.warp),state.historyValid?1:0,clamp(f(frame.delta,1/60),0,.1)]);
  put(27,[time*f(cloud.windSpeed,.15),time,worldScale,volume.invert?1:0]);
  put(28,[plan.cloudEdge||0,plan.volumeEdge||0,plan.materialDetail||0,({depth:1,volume:2}[profile.debugView]??f(frame.debug))]);
  put(29,[skyFamily===1?1.8:skyFamily===4?2.7:.6,skyFamily===1?2.4:1.6,1,0]);
  put(30,[Math.max(0,f(cloud.depthSoftness,.15))*worldScale,f(state.skyBlend,1),f(state.materialSkyIndex),state.skyReady?1:0]);
  put(31,[f(material.amount,.35),Math.max(.001,f(material.scale,1)),f(material.contrast,1),f(material.drift)]);
  put(32,[...rgb(material.tint,[.75,.85,1]),Math.max(0,['perlin','billow','ridge','weave'].indexOf(material.pattern))]);
  put(33,[.04,.96,.65,f(material.reflection,.25)]);
  put(34,[f(material.roughness,.55),Math.max(0,XENO_MATERIAL_BLENDS.indexOf(material.blend)),state.atlasReady?1:0,f(state.materialSkyBlend,1)]);
  put(35,[Math.max(0,(plan.skyMipCount||1)-1),0,clamp(f(cloud.edgeFade,.08),0,.25),clamp(f(volume.edgeFade,.08),0,.25)]);
  put(36,[Math.max(1,plan.rayWidth||1),Math.max(1,plan.rayHeight||1),0,0]);
  return target;
}

export const WGSL_PARAMS = /*wgsl*/`
struct XenoParams { p:array<vec4f,48> };
@group(0) @binding(0) var<uniform> xp:XenoParams;
fn sat(x:f32)->f32{return clamp(x,0.0,1.0);}
struct XenoQuad { @builtin(position) position:vec4f, @location(0) uv:vec2f };
@vertex fn quad(@builtin(vertex_index) i:u32)->XenoQuad {
 let p=vec2f(f32((i<<1u)&2u),f32(i&2u));var o:XenoQuad;
 o.position=vec4f(p*2.0-1.0,0.0,1.0);o.uv=vec2f(p.x,1.0-p.y);return o;
}
fn cameraRay(uv:vec2f)->vec3f {let p=uv*2.0-1.0;return normalize(xp.p[3].xyz+xp.p[1].xyz*p.x*xp.p[1].w*xp.p[2].w-xp.p[2].xyz*p.y*xp.p[2].w);}
fn metricDepth(d:f32,rd:vec3f)->f32 {let n=xp.p[4].z;let f=xp.p[3].w;return n*f/max(1e-6,f-sat(d)*(f-n))/max(.00001,dot(rd,xp.p[3].xyz));}
fn boxHit(ro:vec3f,rd:vec3f,c:vec3f,size:vec3f)->vec2f {
 let inv=sign(rd+vec3f(1e-8))/max(abs(rd),vec3f(1e-7));let a=(c-size*.5-ro)*inv;let b=(c+size*.5-ro)*inv;
 let lo=min(a,b);let hi=max(a,b);return vec2f(max(0.0,max(lo.x,max(lo.y,lo.z))),min(hi.x,min(hi.y,hi.z)));
}
fn ign(p:vec2f)->f32{return fract(52.9829189*fract(dot(p,vec2f(.06711056,.00583715))));}
`;

/** Generalized XenoVolume hash/gradient/cellular code retained from volume-shaders.js. */
export const WGSL_FIELD_NOISE = /*wgsl*/`
fn hash(p:vec3f)->f32{return fract(sin(dot(p,vec3f(127.1,311.7,74.7)))*43758.5453);}
fn grad(p:vec3f)->vec3f{return normalize(vec3f(hash(p),hash(p+19.7),hash(p-31.3))*2.0-1.0+vec3f(.0001));}
fn perlin(p:vec3f)->f32{let cell=floor(p);let f=fract(p);let u=f*f*f*(f*(f*6.0-15.0)+10.0);var v=0.0;for(var z=0;z<2;z++){for(var y=0;y<2;y++){for(var x=0;x<2;x++){let o=vec3f(f32(x),f32(y),f32(z));let w=mix(1.0-u,u,o);v+=dot(grad(cell+o),f-o)*w.x*w.y*w.z;}}}return sat(.5+v*.85);}
fn cellular(p:vec3f)->vec2f{let c=floor(p);let f=fract(p);var d1=4.0;var d2=4.0;for(var z=-1;z<=1;z++){for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let o=vec3f(f32(x),f32(y),f32(z));let q=c+o;let j=vec3f(hash(q),hash(q+13.1),hash(q-21.7));let d=length(o+j-f);if(d<d1){d2=d1;d1=d;}else{d2=min(d2,d);}}}}return vec2f(d1,d2-d1);}
fn field(code:f32,p:vec3f)->f32 {let c=i32(round(code));if(c==5){return hash(floor(p));}if(c==3||c==4){let v=cellular(p);return select(sat(1.0-v.x),sat(v.y*2.5),c==4);}let v=perlin(p);if(c==1){return abs(v*2.0-1.0);}if(c==2){return 1.0-abs(v*2.0-1.0);}return v;}
`;

/** SkySynth's sphere-mapped four-wave plasma, adapted to named palettes and planets. */
export const WGSL_SKY_FUNCTIONS = /*wgsl*/`
fn planarField(x:f32,y:f32,t:f32)->f32 {let w=xp.p[21];return (sin(x*w.y+t)+sin(y*w.x-t*1.2)+sin((x+y)*w.w+t*.6)+sin(length(vec2f(x-18.0,y-12.0))*w.z-t))*.25;}
fn sphereField(rd:vec3f,t:f32)->f32 {let warp=xp.p[29].x*sin(rd.z*4.0+t*.17);return planarField(18.0+18.0*rd.x+warp*3.0,12.0+12.0*rd.y+warp*2.0,t+rd.z*.35);}
fn skyRadiance(rd:vec3f)->vec3f {
 let kind=i32(round(xp.p[5].w));let t=xp.p[0].w*.17;let wave=.5+.5*tanh(sphereField(rd,t)*xp.p[29].y);
 let horizon=xp.p[6].rgb;let zenith=xp.p[5].rgb;let nadir=xp.p[7].rgb;
 var c=mix(horizon,zenith,smoothstep(-.03,.82,rd.y));if(rd.y<0.0){c=mix(horizon,nadir,smoothstep(0.0,.65,-rd.y));}
 if(kind==1){c=mix(c,mix(zenith,horizon,wave)*(.3+wave*wave*.7)*2.5,.8);}
 if(kind==2){let bands=.5+.5*sin(rd.y*55.0+sphereField(rd,t)*6.0);c=mix(zenith,horizon,bands)*(.7+wave*.5);}
 if(kind==3){let veil=pow(max(0.0,sin(rd.x*17.0+rd.z*11.0+wave*9.0+t)),3.0)*smoothstep(-.2,.3,rd.y);c+=mix(xp.p[8].rgb,horizon,wave)*veil*.75;}
 let sunDot=max(0.0,dot(rd,xp.p[9].xyz));c+=xp.p[8].rgb*(pow(sunDot,260.0)*5.0+pow(sunDot,9.0)*.2);
 if(kind==4){let corona=pow(sunDot,3.0)*(1.0+pow(wave,3.0)*6.0);c+=xp.p[8].rgb*corona;}
 let starCell=floor(rd*1200.0);let starHash=hash(starCell+xp.p[23].www);let star=pow(max(0.0,(starHash-.997)/.003),3.0)*xp.p[6].w;
 c+=vec3f(star)*select(.8,1.5,kind==5)*smoothstep(-.1,.3,rd.y);
 let pd=normalize(vec3f(.42,.27,-.87));let sep=length(rd-pd);let radius=max(.015,xp.p[7].w);let planet=(1.0-smoothstep(radius-.003,radius,sep))*xp.p[9].w;
 let disc=clamp(sep/radius,0.0,1.0);let shade=.08+.92*sqrt(max(0.0,1.0-disc*disc));let stripes=.8+.2*sin((rd.y-pd.y)*140.0+wave*3.0);
 c=mix(c,mix(nadir,horizon,shade)*stripes,planet);
 let delta=rd-pd;let ringR=length(vec2f(delta.x,delta.y*3.7+delta.z*.3));let ring=(1.0-smoothstep(radius*1.6,radius*1.65,ringR))*smoothstep(radius*1.08,radius*1.13,ringR)*xp.p[8].w;
 c=mix(c,horizon*(.8+.4*sin(ringR*700.0)),ring*.7);
 return clamp(c,vec3f(0.0),vec3f(100.0));
}
`;

export const SKY_CACHE_WGSL = WGSL_PARAMS + WGSL_FIELD_NOISE + WGSL_SKY_FUNCTIONS + /*wgsl*/`
@fragment fn main(v:XenoQuad)->@location(0) vec4f {let lon=(v.uv.x-.5)*6.283185307;let lat=v.uv.y*3.141592654;let rd=vec3f(sin(lat)*cos(lon),cos(lat),sin(lat)*sin(lon));return vec4f(skyRadiance(rd),1.0);}
`;

export const VOLUME_DENSITY_WGSL = WGSL_PARAMS + WGSL_FIELD_NOISE + /*wgsl*/`
@group(0) @binding(1) var densitySampler:sampler;
@group(0) @binding(2) var previous:texture_3d<f32>;
@group(0) @binding(3) var outputCache:texture_storage_3d<rgba16float,write>;
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid:vec3u) {
 let dims=textureDimensions(outputCache);if(any(gid>=dims)){return;}let uv=(vec3f(gid)+.5)/vec3f(dims);
 var p=(uv-.5)*9.0+xp.p[23].www*.013+xp.p[27].y*.04*vec3f(.31,.19,-.23);
 if(xp.p[19].z>=2.0){p=floor(p*xp.p[19].z/9.0)*9.0/xp.p[19].z;}
 p+=sin(p.yzx*1.73+p.zxy*.83)*xp.p[18].w;
 let a=field(xp.p[18].x,p);let b=field(xp.p[18].y,p*1.37+3.1);var v=mix(a,b,xp.p[18].z);
 if(xp.p[27].w>.5){v=1.0-v;}v=smoothstep(xp.p[17].y-xp.p[17].z,xp.p[17].y+xp.p[17].z,v);v=pow(max(v,0.0),xp.p[17].w);
 let structure=sat(abs(a-b)*2.0);let light=textureSampleLevel(previous,densitySampler,uv,0.0).g;let emission=sat(structure*.75+v*v*.5);
 textureStore(outputCache,vec3i(gid),vec4f(sat(v),light,structure,emission));
}
`;

export const VOLUME_LIGHT_WGSL = WGSL_PARAMS + /*wgsl*/`
@group(0) @binding(1) var densitySampler:sampler;
@group(0) @binding(2) var density:texture_3d<f32>;
@group(0) @binding(3) var outputCache:texture_storage_3d<rgba16float,write>;
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid:vec3u) {
 let dims=textureDimensions(outputCache);if(any(gid>=dims)){return;}let uv=(vec3f(gid)+.5)/vec3f(dims);let px=1.0/vec3f(dims);let c=textureSampleLevel(density,densitySampler,uv,0.0);let ld=xp.p[9].xyz;
 let g=vec3f(textureSampleLevel(density,densitySampler,uv+vec3f(px.x,0,0),0.0).r-textureSampleLevel(density,densitySampler,uv-vec3f(px.x,0,0),0.0).r,textureSampleLevel(density,densitySampler,uv+vec3f(0,px.y,0),0.0).r-textureSampleLevel(density,densitySampler,uv-vec3f(0,px.y,0),0.0).r,textureSampleLevel(density,densitySampler,uv+vec3f(0,0,px.z),0.0).r-textureSampleLevel(density,densitySampler,uv-vec3f(0,0,px.z),0.0).r);
 var optical=0.0;for(var i=1;i<=4;i++){let q=uv+ld*px*f32(i)*3.0;if(any(q<vec3f(0.0))||any(q>vec3f(1.0))){break;}optical+=textureSampleLevel(density,densitySampler,q,0.0).r*.25;}
 let light=(.3+.7*max(0.0,dot(normalize(-g+vec3f(.0001)),ld)))*exp(-optical*2.0);
 textureStore(outputCache,vec3i(gid),vec4f(c.r,light,c.b,c.a));
}
`;

/** Depth-clipped world volumes, source-style cloud lighting and cached volume light. */
export const VOLUME_RAY_WGSL = WGSL_PARAMS + /*wgsl*/`
@group(0) @binding(1) var linearSampler:sampler;
@group(0) @binding(2) var sceneDepth:texture_depth_2d;
@group(0) @binding(3) var cloudA:texture_3d<f32>;
@group(0) @binding(4) var cloudB:texture_3d<f32>;
@group(0) @binding(5) var volumeA:texture_3d<f32>;
@group(0) @binding(6) var volumeB:texture_3d<f32>;
fn boxFade(uv:vec3f,width:f32)->f32 {if(width<=0.0){return 1.0;}let e=min(uv,1.0-uv);return smoothstep(0.0,width,min(e.x,min(e.y,e.z)));}
fn cloudAt(uv:vec3f)->f32 {if(any(uv<vec3f(0.0))||any(uv>vec3f(1.0))){return 0.0;}let blend=xp.p[14].x;let fade=boxFade(uv,xp.p[35].z);if(fade==0.0){return 0.0;}if(blend==0.0){return textureSampleLevel(cloudA,linearSampler,uv,0.0).r*fade;}if(blend==1.0){return textureSampleLevel(cloudB,linearSampler,uv,0.0).r*fade;}return mix(textureSampleLevel(cloudA,linearSampler,uv,0.0).r,textureSampleLevel(cloudB,linearSampler,uv,0.0).r,blend)*fade;}
fn volumeAt(uv0:vec3f)->vec4f {var uv=uv0;if(xp.p[19].w>.5){uv=fract(uv);}else if(any(uv<vec3f(0.0))||any(uv>vec3f(1.0))){return vec4f(0.0);}let blend=xp.p[20].w;let fade=vec4f(select(boxFade(uv,xp.p[35].w),1.0,xp.p[19].w>.5),1.0,1.0,1.0);if(blend==0.0){return textureSampleLevel(volumeA,linearSampler,uv,0.0)*fade;}if(blend==1.0){return textureSampleLevel(volumeB,linearSampler,uv,0.0)*fade;}return mix(textureSampleLevel(volumeA,linearSampler,uv,0.0),textureSampleLevel(volumeB,linearSampler,uv,0.0),blend)*fade;}
fn cloudLight(uv:vec3f)->f32 {let count=i32(xp.p[13].w);let step=xp.p[9].xyz*.15/vec3f(9.0,xp.p[11].w,9.0);var shadow=0.0;for(var i=1;i<=8;i++){if(i>count){break;}shadow+=cloudAt(uv+step*f32(i))*.15;}return exp(-min(80.0,shadow*xp.p[11].y));}
fn hg(c:f32,g:f32)->f32 {let g2=g*g;return (1.0-g2)/(12.56636*pow(max(1e-4,1.0+g2-2.0*g*c),1.5));}
struct RayOut { @location(0) radiance:vec4f, @location(1) depth:vec2f };
@fragment fn main(v:XenoQuad)->RayOut {
 var out:RayOut;out.radiance=vec4f(0.0);
 let ro=xp.p[0].xyz;let rd=cameraRay(v.uv);let dims=vec2i(textureDimensions(sceneDepth));let dep=textureLoad(sceneDepth,clamp(vec2i(v.uv*vec2f(dims)),vec2i(0),dims-1),0);
 let sceneD=metricDepth(dep,rd);
 // Publish the exact low-resolution sample-centre scene distance consumed by
 // the four-tap full-resolution bilateral reconstruction. Use the same
 // pixel-centre formula as the compositor, including its nearest depth lookup.
 // Keep the original interpolated ray UV for radiance and weighted depth.
 let q=(floor(v.position.xy)+.5)/xp.p[36].xy;
 let qDepth=textureLoad(sceneDepth,clamp(vec2i(q*vec2f(dims)),vec2i(0),dims-1),0);
 out.depth=vec2f(xp.p[3].w,metricDepth(qDepth,cameraRay(q)));
 let hasCloud=xp.p[14].w>.5;let hasVolume=xp.p[15].w>.5;
 var cs=vec2f(1e20,-1e20);var vs=cs;
 if(hasCloud){cs=boxHit(ro,rd,xp.p[12].xyz,xp.p[13].xyz);}
 if(hasVolume){vs=boxHit(ro,rd,xp.p[15].xyz,xp.p[16].xyz);if(xp.p[19].w>.5){vs=vec2f(0.0,min(sceneD,xp.p[3].w*.7));}}
 cs.y=min(cs.y,sceneD);vs.y=min(vs.y,sceneD);if(cs.y<=cs.x){cs=vec2f(1e20,-1e20);}if(vs.y<=vs.x){vs=vec2f(1e20,-1e20);}
 let start=max(0.0,min(cs.x,vs.x));let finish=min(sceneD,max(cs.y,vs.y));if(finish<=start){return out;}
 var gapStart=finish;var gapLength=0.0;if(cs.y>cs.x&&vs.y>vs.x){if(cs.x<vs.x){gapStart=cs.y;gapLength=max(0.0,vs.x-cs.y);}else{gapStart=vs.y;gapLength=max(0.0,cs.x-vs.y);}}
 let count=max(1,i32(max(xp.p[12].w,xp.p[16].w)));let stepWorld=(finish-start-gapLength)/f32(count);
 let cloudScale=length(rd*vec3f(9.0/xp.p[13].x,xp.p[11].w/xp.p[13].y,9.0/xp.p[13].z));
 let volumeScale=length(rd*vec3f(9.0)/xp.p[16].xyz);let jitter=ign(v.position.xy+vec2f(xp.p[23].w));
 let phase=mix(1.0,hg(dot(rd,xp.p[9].xyz),.45),.6);var trans=1.0;var color=vec3f(0.0);var depthSum=0.0;
 for(var i=0;i<96;i++){
  if(i>=count||trans<.01){break;}var t=start+(f32(i)+jitter)*stepWorld;if(t>=gapStart){t+=gapLength;}let world=ro+rd*t;
  var cd=0.0;var sigmaC=0.0;var lc=vec3f(0.0);var vc=vec4f(0.0);var sigmaV=0.0;var lv=vec3f(0.0);
  if(hasCloud&&t>=cs.x&&t<=cs.y){let uv=(world-xp.p[12].xyz)/xp.p[13].xyz+.5;cd=cloudAt(uv);cd*=sat((sceneD-t)/max(1.0,xp.p[30].x));sigmaC=cd*cloudScale;if(cd>.01){lc=xp.p[8].rgb*cloudLight(uv)*phase*(1.0-exp(-cd))*xp.p[11].z+vec3f(.13,.15,.21);}}
  if(hasVolume&&t>=vs.x&&t<=vs.y){let uv=(world-xp.p[15].xyz)/xp.p[16].xyz+.5;vc=volumeAt(uv);sigmaV=vc.r*xp.p[17].x*volumeScale*xp.p[19].y;lv=xp.p[20].rgb*(.18+vc.g*.8+vc.a*xp.p[19].x*2.0);}
  let sigma=(sigmaC+sigmaV)*xp.p[4].w;if(sigma<.0000001){continue;}let alpha=1.0-exp(-min(40.0,sigma*stepWorld));let weight=trans*alpha;
  let lit=(lc*sigmaC+lv*sigmaV)/max(.0000001,sigmaC+sigmaV);color+=weight*lit;depthSum+=weight*t;trans*=1.0-alpha;
 }
 let opacity=1.0-trans;out.radiance=vec4f(min(color,vec3f(60000.0)),sat(opacity));if(opacity>.0001){out.depth.x=depthSum/opacity;}return out;
}
`;

export const COMPOSITE_WGSL = WGSL_PARAMS + /*wgsl*/`
@group(0) @binding(1) var linearSampler:sampler;
@group(0) @binding(2) var sceneColor:texture_2d<f32>;
@group(0) @binding(3) var sceneDepth:texture_depth_2d;
@group(0) @binding(4) var skyTexture:texture_2d<f32>;
@group(0) @binding(5) var volumeTexture:texture_2d<f32>;
@group(0) @binding(6) var volumeDepth:texture_2d<f32>;
@group(0) @binding(7) var skyPrevious:texture_2d<f32>;
fn sceneDepthAt(uv:vec2f)->f32 {let dims=vec2i(textureDimensions(sceneDepth));return textureLoad(sceneDepth,clamp(vec2i(uv*vec2f(dims)),vec2i(0),dims-1),0);}
fn skyAt(rd:vec3f)->vec3f {let uv=vec2f(atan2(rd.z,rd.x)*.159154943+.5,acos(clamp(rd.y,-1.0,1.0))*.318309886);let blend=xp.p[30].y;if(blend==0.0){return textureSampleLevel(skyPrevious,linearSampler,uv,0.0).rgb;}if(blend==1.0){return textureSampleLevel(skyTexture,linearSampler,uv,0.0).rgb;}return mix(textureSampleLevel(skyPrevious,linearSampler,uv,0.0).rgb,textureSampleLevel(skyTexture,linearSampler,uv,0.0).rgb,blend);}
fn guardedSkyUV(uv:vec2f,offset:vec2f)->vec2f {let q=clamp(uv+offset,vec2f(0.0),vec2f(1.0));return select(uv,q,sceneDepthAt(q)>=1.0);}
fn volumeUpsample(uv:vec2f,d:f32)->vec4f {
 let dims=vec2i(textureDimensions(volumeTexture));let p=uv*vec2f(dims)-.5;let base=vec2i(floor(p));let f=fract(p);var col=vec4f(0.0);var sum=0.0;
 for(var y=0;y<2;y++){for(var x=0;x<2;x++){
  let spatial=select(1.0-f.x,f.x,x==1)*select(1.0-f.y,f.y,y==1);if(spatial==0.0){continue;}
  let pixel=clamp(base+vec2i(x,y),vec2i(0),dims-1);
  let depths=textureLoad(volumeDepth,pixel,0).rg;
  if(depths.x>d+max(1.0,xp.p[30].x)){continue;}
  let edge=exp(-min(30.0,abs(depths.y-d)/max(1.0,d)*40.0));let w=spatial*edge;
  col+=textureLoad(volumeTexture,pixel,0)*w;sum+=w;
 }}
 return col/max(.00001,sum);
}
@fragment fn main(v:XenoQuad)->@location(0) vec4f {
 let rd=cameraRay(v.uv);let dep=sceneDepthAt(v.uv);let d=metricDepth(dep,rd);
 let hasRay=xp.p[14].w>.5||xp.p[15].w>.5;
 if(xp.p[28].w>.5&&xp.p[28].w<1.5){return vec4f(vec3f(clamp(log2(1.0+d)/log2(1.0+xp.p[3].w),0.0,60000.0)),1.0);}
 if(xp.p[28].w>1.5&&xp.p[28].w<2.5){if(!hasRay){return vec4f(0.0,0.0,0.0,1.0);}return vec4f(clamp(volumeUpsample(v.uv,d).rgb,vec3f(0.0),vec3f(60000.0)),1.0);}
 var c=vec3f(0.0);
 if(dep>=1.0){
  if(xp.p[25].y>0.0){let offset=sin(v.uv.yx*17.0+xp.p[0].w*.1)*xp.p[25].y*xp.p[4].w;c=vec3f(skyAt(cameraRay(guardedSkyUV(v.uv,offset*1.15))).r,skyAt(cameraRay(guardedSkyUV(v.uv,offset))).g,skyAt(cameraRay(guardedSkyUV(v.uv,offset*.85))).b);}
  else{c=skyAt(rd);}
 }else{
  c=textureSampleLevel(sceneColor,linearSampler,v.uv,0.0).rgb;
  let fog=sat(1.0-exp(-d*xp.p[24].w*xp.p[25].x*.00002));if(fog>0.0){c=mix(c,skyAt(rd),fog);}
 }
 if(hasRay){let vol=volumeUpsample(v.uv,d);c=c*(1.0-vol.a)+vol.rgb;}
 return vec4f(clamp(c,vec3f(0.0),vec3f(60000.0)),1.0);
}
`;

/** Positive and multiplicative dark bloom retain donor mask / normalized blur semantics. */
export const BLOOM_MASK_WGSL = WGSL_PARAMS + /*wgsl*/`
@group(0) @binding(1) var linearSampler:sampler;
@group(0) @binding(2) var source:texture_2d<f32>;
@fragment fn main(v:XenoQuad)->@location(0) vec4f {let c=textureSampleLevel(source,linearSampler,v.uv,0.0).rgb;let lum=dot(c,vec3f(.2126,.7152,.0722));return vec4f(max(vec3f(0.0),c-.75),1.0-smoothstep(.02,.24,lum));}
`;
export function bloomBlurWGSL(vertical=false) {return WGSL_PARAMS + /*wgsl*/`
@group(0) @binding(1) var linearSampler:sampler;@group(0) @binding(2) var source:texture_2d<f32>;
@fragment fn main(v:XenoQuad)->@location(0) vec4f {let dims=vec2f(textureDimensions(source));let step=vec2f(${vertical?'0.0,1.0':'1.0,0.0'})/dims;var c=textureSampleLevel(source,linearSampler,v.uv,0.0);c+=(textureSampleLevel(source,linearSampler,v.uv+step*1.339243631234,0.0)+textureSampleLevel(source,linearSampler,v.uv-step*1.339243631234,0.0))*1.211849693424;c+=(textureSampleLevel(source,linearSampler,v.uv+step*3.174285321179,0.0)+textureSampleLevel(source,linearSampler,v.uv-step*3.174285321179,0.0))*0.163900784021;return c/3.751500954890;}
`;}

export const DISPLAY_WGSL = WGSL_PARAMS + /*wgsl*/`
@group(0) @binding(1) var linearSampler:sampler;
@group(0) @binding(2) var source:texture_2d<f32>;
@group(0) @binding(3) var bloom:texture_2d<f32>;
fn aces(x:vec3f)->vec3f{return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),vec3f(0.0),vec3f(1.0));}
fn srgb(c:vec3f)->vec3f{return mix(c*12.92,1.055*pow(max(c,vec3f(0.0)),vec3f(1.0/2.4))-.055,step(vec3f(.0031308),c));}
@fragment fn main(v:XenoQuad)->@location(0) vec4f {var c=textureSampleLevel(source,linearSampler,v.uv,0.0).rgb;let spread=textureSampleLevel(bloom,linearSampler,v.uv,0.0);c=(c+spread.rgb*xp.p[24].x)*exp(-spread.a*xp.p[24].y*2.0);return vec4f(srgb(aces(c*xp.p[24].z)),1.0);}
`;

/** Destructive artistic history: never consumed by the density, light or sky caches.
 * Previous alpha records sky visibility; current and prior foreground are rejected.
 */
export const FEEDBACK_WGSL = WGSL_PARAMS + /*wgsl*/`
@group(0) @binding(1) var linearSampler:sampler;
@group(0) @binding(2) var source:texture_2d<f32>;
@group(0) @binding(3) var previous:texture_2d<f32>;
@group(0) @binding(4) var sceneDepth:texture_depth_2d;
@fragment fn main(v:XenoQuad)->@location(0) vec4f {
 let cur=textureSampleLevel(source,linearSampler,v.uv,0.0).rgb;let dims=vec2i(textureDimensions(sceneDepth));let dep=textureLoad(sceneDepth,clamp(vec2i(v.uv*vec2f(dims)),vec2i(0),dims-1),0);
 if(dep<1.0){return vec4f(cur,0.0);}let dt=xp.p[26].w;let oldUV=v.uv+sin(v.uv.yx*17.0+xp.p[0].w)*xp.p[26].y*dt;
 var valid=xp.p[26].z;if(any(oldUV<vec2f(0.0))||any(oldUV>vec2f(1.0))){valid=0.0;}
 let old=textureSampleLevel(previous,linearSampler,clamp(oldUV,vec2f(0.0),vec2f(1.0)),0.0);
 let decay=pow(max(.001,xp.p[26].x),dt*60.0);let weight=sat(xp.p[25].w)*old.a*valid;
 // Screen-like radiance mixing is bounded. Surf faces never consume this history.
 let echo=max(cur,old.rgb*decay);return vec4f(min(mix(cur,echo,weight),vec3f(60000.0)),1.0);
}
`;

export { WGSL_MATERIAL_FUNCTIONS } from './xenofx-materials.mjs';

/** Dedicated cloud graph retained from procedural-cloud-shaders.js, including 4D PCG/Voronoi. */
export const WGSL_CLOUD_NOISE = /*wgsl*/`
fn pcg1(v0:u32)->u32{var v=v0*747796405u+2891336453u;v=((v>>((v>>28u)+4u))^v)*277803737u;return (v>>22u)^v;}
fn h4i(p:vec4i)->u32{var h=pcg1(bitcast<u32>(p.x)+0x9e3779b9u);h=pcg1(h^bitcast<u32>(p.y));h=pcg1(h^bitcast<u32>(p.z));h=pcg1(h^bitcast<u32>(p.w));return h;}
fn hf(h:u32)->f32{return f32(h&0x00ffffffu)/16777215.0;}
fn hv4(p:vec4i)->vec4f{let h=h4i(p);return vec4f(hf(pcg1(h)),hf(pcg1(h^0x68bc21ebu)),hf(pcg1(h^0x02e5be93u)),hf(pcg1(h^0xa511e9b3u)));}
fn fade4(t:vec4f)->vec4f{return t*t*t*(t*(t*6.0-15.0)+10.0);}
fn valueNoise4(p:vec4f)->f32{let b=vec4i(floor(p));let f=fade4(fract(p));var sum=0.0;for(var w=0;w<2;w++){for(var z=0;z<2;z++){for(var y=0;y<2;y++){for(var x=0;x<2;x++){let o=vec4i(x,y,z,w);let q=vec4f(f32(x),f32(y),f32(z),f32(w));let wt=mix(vec4f(1.0)-f,f,q);sum+=hf(h4i(b+o))*wt.x*wt.y*wt.z*wt.w;}}}}return sum;}
fn noise4Fbm(p:vec4f,detail:f32,roughness:f32,lacunarity:f32)->f32{var amp=1.0;var scale=1.0;var total=0.0;var norm=0.0;let whole=i32(clamp(floor(detail),0.0,15.0));for(var i=0;i<16;i++){if(i>whole){break;}total+=valueNoise4(p*scale)*amp;norm+=amp;amp*=roughness;scale*=lacunarity;}let rem=clamp(detail-floor(detail),0.0,1.0);if(rem>0.0&&whole<15){total+=valueNoise4(p*scale)*amp*rem;norm+=amp*rem;}return total/max(norm,1e-5);}
// Each feature point is inside its own closed unit cell. The squared
// distance to that cell is a lower bound on its feature-point distance.
// Seed with the centre cell, then prune whole slabs using conservative
// bounds. Surviving points retain the original PCG and length arithmetic.
fn voronoi4(p:vec4f)->f32 {
 let cell=vec4i(floor(p));let local=fract(p);
 let neg=local*local;let pos=(1.0-local)*(1.0-local);
 let lower=array<vec4f,3>(neg,vec4f(0.0),pos);
 var best=length(hv4(cell)-local);
 for(var w:i32=0;w<3;w=w+1){
  let bw=lower[w].w;if(bw>best*best+1e-5){continue;}
  for(var z:i32=0;z<3;z=z+1){
   let bz=bw+lower[z].z;if(bz>best*best+1e-5){continue;}
   for(var y:i32=0;y<3;y=y+1){
    let by=bz+lower[y].y;if(by>best*best+1e-5){continue;}
    for(var x:i32=0;x<3;x=x+1){
     if(x==1&&y==1&&z==1&&w==1){continue;}
     if(by+lower[x].x>best*best+1e-5){continue;}
     let o=vec4i(x-1,y-1,z-1,w-1);let point=vec4f(o)+hv4(cell+o);
     best=min(best,length(point-local));
    }
   }
  }
 }
 return best;
}
fn voronoiFbm4(p:vec4f,detail:f32,roughness:f32,lacunarity:f32)->f32{var amp=1.0;var scale=1.0;var total=0.0;var norm=0.0;let whole=i32(clamp(floor(detail),0.0,15.0));for(var i=0;i<16;i++){if(i>whole){break;}total+=voronoi4(p*scale)*amp;norm+=amp;amp*=roughness;scale*=lacunarity;}let rem=clamp(detail-floor(detail),0.0,1.0);if(rem>0.0&&whole<15){total+=voronoi4(p*scale)*amp*rem;norm+=amp*rem;}return total/max(norm*1.5,1e-5);}
fn mapRange(v:f32,a:f32,b:f32,c:f32,d:f32)->f32{if(abs(b-a)<1e-5){return c;}let t=(v-a)/(b-a);return clamp(mix(c,d,t),min(c,d),max(c,d));}
`;

export const CLOUD_DENSITY_WGSL = WGSL_PARAMS + WGSL_CLOUD_NOISE + /*wgsl*/`
@group(0) @binding(1) var outCache:texture_storage_3d<rgba16float,write>;
fn cloudDensity(pos:vec3f)->f32{
 let time=xp.p[27].x;let densityParam=xp.p[10].x;let factorMacro=xp.p[10].y;let scale=xp.p[10].z;let altitude=xp.p[10].w;let detail=xp.p[11].x;let cloudHeight=max(.001,xp.p[11].w);
 let lowAltDensity=.2;let factorDetail=1.0;let factorShaper=1.0;
 let objPos=vec3f(pos.x,pos.z,pos.y);let zNorm=pos.y/cloudHeight;let Z=1.0-clamp(zNorm,0.0,1.0);
 // The original stage3 and finalShaped are clamped to [0,1].
 // These cases are exactly zero for every possible finite noise value.
 let cutoff=mapRange(Z,altitude*scale,0.0,0.0,1.0);
 let falloff=mapRange(Z,0.0,altitude,0.0,1.0);
 if(densityParam<=0.0||cutoff>=1.0||falloff<=0.0){return 0.0;}
 let altRamp=mapRange(Z,0.0,altitude/5.0,1.0-lowAltDensity,1.0);
 let stage1Noise=noise4Fbm(vec4f(objPos/max(.001,scale),time)*2.0,0.0,0.5,2.0);
 let altitudeMask=clamp(altRamp*stage1Noise,0.0,1.0);
 let v1=voronoiFbm4(vec4f(objPos/max(.001,scale),time)*5.0,detail,.5,3.0);
 let v1mapped=mapRange(v1,0.0,.75,factorMacro*-.4,factorMacro);
 let stage2=clamp(altitudeMask+clamp(v1mapped*.5,0.0,1.0),0.0,1.0);
 let v2=voronoiFbm4(vec4f(objPos/max(.001,scale),time)*2.0,detail*5.0,.75,2.5);
 let v2mapped=mapRange(v2,0.0,1.0,factorDetail*-.25,factorDetail);
 let stage3=clamp(stage2+v2mapped,0.0,1.0);
 let shaped=clamp(stage3-cutoff,0.0,1.0);let finalShaped=clamp(shaped-(1.0-factorShaper),0.0,1.0);
 return finalShaped*falloff*densityParam*5.0;
}
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid:vec3u){let dims=textureDimensions(outCache);if(any(gid>=dims)){return;}let uvw=(vec3f(gid)+.5)/vec3f(dims);let h=max(.001,xp.p[11].w);let pos=vec3f((uvw.x-.5)*9.0,uvw.y*h,(uvw.z-.5)*9.0);let d=cloudDensity(pos+vec3f(xp.p[23].w*.013,0.0,xp.p[23].w*.017));textureStore(outCache,vec3i(gid),vec4f(d,0.0,0.0,1.0));}
`;

/** Low-frequency radiance mip generation; foreground reflections reuse SkySynth. */
export const SKY_MIP_WGSL = WGSL_PARAMS + /*wgsl*/`
@group(0) @binding(1) var linearSampler:sampler;
@group(0) @binding(2) var source:texture_2d<f32>;
@fragment fn main(v:XenoQuad)->@location(0) vec4f {
 // Sky cache dimensions are powers of two; each destination texel
 // lies at the centre of its 2x2 source footprint. Linear filtering
 // implements the same box average in one tap, also for the 2x1 tail.
 return textureSampleLevel(source,linearSampler,v.uv,0.0);
}
`;
