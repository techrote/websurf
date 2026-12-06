// Frozen XenoField e6bdf5e741a69976be81066329cecda4cd6e20f6 original shader.
// Third-party notices: vendor/XENOFIELD-THIRD-PARTY-NOTICES.md

struct Params{p:array<vec4f,80>};
@group(0) @binding(0) var<uniform> k:Params;
@group(0) @binding(1) var outCache:texture_storage_3d<rgba16float,write>;

fn pcg1(v0:u32)->u32{var v=v0*747796405u+2891336453u;v=((v>>((v>>28u)+4u))^v)*277803737u;return (v>>22u)^v;}
fn h4i(p:vec4i)->u32{var h=pcg1(bitcast<u32>(p.x)+0x9e3779b9u);h=pcg1(h^bitcast<u32>(p.y));h=pcg1(h^bitcast<u32>(p.z));h=pcg1(h^bitcast<u32>(p.w));return h;}
fn hf(h:u32)->f32{return f32(h&0x00ffffffu)/16777215.0;}
fn hv4(p:vec4i)->vec4f{let h=h4i(p);return vec4f(hf(pcg1(h)),hf(pcg1(h^0x68bc21ebu)),hf(pcg1(h^0x02e5be93u)),hf(pcg1(h^0xa511e9b3u)));}
fn fade4(t:vec4f)->vec4f{return t*t*t*(t*(t*6.0-15.0)+10.0);}
fn valueNoise4(p:vec4f)->f32{let b=vec4i(floor(p));let f=fade4(fract(p));var sum=0.0;for(var w=0;w<2;w++){for(var z=0;z<2;z++){for(var y=0;y<2;y++){for(var x=0;x<2;x++){let o=vec4i(x,y,z,w);let q=vec4f(f32(x),f32(y),f32(z),f32(w));let wt=mix(vec4f(1.0)-f,f,q);sum+=hf(h4i(b+o))*wt.x*wt.y*wt.z*wt.w;}}}}return sum;}
fn noise4Fbm(p:vec4f,detail:f32,roughness:f32,lacunarity:f32)->f32{var amp=1.0;var scale=1.0;var total=0.0;var norm=0.0;let whole=i32(clamp(floor(detail),0.0,15.0));for(var i=0;i<16;i++){if(i>whole){break;}total+=valueNoise4(p*scale)*amp;norm+=amp;amp*=roughness;scale*=lacunarity;}let rem=clamp(detail-floor(detail),0.0,1.0);if(rem>0.0&&whole<15){total+=valueNoise4(p*scale)*amp*rem;norm+=amp*rem;}return total/max(norm,1e-5);}
fn voronoi4(p:vec4f)->f32{let cell=vec4i(floor(p));let local=fract(p);var best=1e9;for(var w:i32=-1;w<=1;w=w+1){for(var z:i32=-1;z<=1;z=z+1){for(var y:i32=-1;y<=1;y=y+1){for(var x:i32=-1;x<=1;x=x+1){let o=vec4i(x,y,z,w);let point=vec4f(o)+hv4(cell+o);best=min(best,length(point-local));}}}}return best;}
fn voronoiFbm4(p:vec4f,detail:f32,roughness:f32,lacunarity:f32)->f32{var amp=1.0;var scale=1.0;var total=0.0;var norm=0.0;let whole=i32(clamp(floor(detail),0.0,15.0));for(var i=0;i<16;i++){if(i>whole){break;}total+=voronoi4(p*scale)*amp;norm+=amp;amp*=roughness;scale*=lacunarity;}let rem=clamp(detail-floor(detail),0.0,1.0);if(rem>0.0&&whole<15){total+=voronoi4(p*scale)*amp*rem;norm+=amp*rem;}return total/max(norm*1.5,1e-5);}
fn mapRange(v:f32,a:f32,b:f32,c:f32,d:f32)->f32{if(abs(b-a)<1e-5){return c;}let t=(v-a)/(b-a);return clamp(mix(c,d,t),min(c,d),max(c,d));}

fn cloudDensity(pos:vec3f)->f32{
 let time=k.p[67].x;let densityParam=k.p[61].x;let factorMacro=k.p[61].y;let scale=k.p[61].z;let altitude=k.p[61].w;let detail=k.p[62].x;let cloudHeight=max(.001,k.p[62].w);
 let lowAltDensity=.2;let factorDetail=1.0;let factorShaper=1.0;
 let objPos=vec3f(pos.x,pos.z,pos.y);let zNorm=pos.y/cloudHeight;let Z=1.0-clamp(zNorm,0.0,1.0);
 let altRamp=mapRange(Z,0.0,altitude/5.0,1.0-lowAltDensity,1.0);
 let stage1Noise=noise4Fbm(vec4f(objPos/max(.001,scale),time)*2.0,0.0,0.5,2.0);
 let altitudeMask=clamp(altRamp*stage1Noise,0.0,1.0);
 let v1=voronoiFbm4(vec4f(objPos/max(.001,scale),time)*5.0,detail,.5,3.0);
 let v1mapped=mapRange(v1,0.0,.75,factorMacro*-.4,factorMacro);
 let stage2=clamp(altitudeMask+clamp(v1mapped*.5,0.0,1.0),0.0,1.0);
 let v2=voronoiFbm4(vec4f(objPos/max(.001,scale),time)*2.0,detail*5.0,.75,2.5);
 let v2mapped=mapRange(v2,0.0,1.0,factorDetail*-.25,factorDetail);
 let stage3=clamp(stage2+v2mapped,0.0,1.0);
 let cutoff=mapRange(Z,altitude*scale,0.0,0.0,1.0);
 let shaped=clamp(stage3-cutoff,0.0,1.0);let finalShaped=clamp(shaped-(1.0-factorShaper),0.0,1.0);
 let falloff=mapRange(Z,0.0,altitude,0.0,1.0);
 return finalShaped*falloff*densityParam*5.0;
}
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid:vec3u){let dims=textureDimensions(outCache);if(any(gid>=dims)){return;}let uvw=(vec3f(gid)+.5)/vec3f(dims);let h=max(.001,k.p[62].w);let pos=vec3f((uvw.x-.5)*9.0,uvw.y*h,(uvw.z-.5)*9.0);let d=cloudDensity(pos);textureStore(outCache,vec3i(gid),vec4f(d,0.0,0.0,1.0));}
