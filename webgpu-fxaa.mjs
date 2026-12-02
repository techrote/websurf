/** WGSL adaptation of Three.js r170 examples/jsm/shaders/FXAAShader.js.
 * MIT: Copyright 2010-2024 Three.js authors; see vendor/THREE-LICENSE.txt.
 * FXAA algorithm NVIDIA; C# implementation Jasper Flick; GLSL port Dave Hoskins.
 * Retains six-step edge search and subpixel blend. Explicit-LOD samples keep
 * data-dependent edge searches valid under WGSL derivative-uniformity rules.
 */
export const FXAA_WGSL = /*wgsl*/`
@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var linearSampler: sampler;
struct Output { @builtin(position) position: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) index:u32)->Output {
 let uv=vec2f(f32((index<<1u)&2u),f32(index&2u));var o:Output;
 o.position=vec4f(uv*2.0-1.0,0.0,1.0);o.uv=vec2f(uv.x,1.0-uv.y);return o;
}
fn color(uv:vec2f)->vec4f{return textureSampleLevel(source,linearSampler,uv,0.0);}
fn luminance(uv:vec2f)->f32{return dot(color(uv).rgb,vec3f(.3,.59,.11));}
struct Luminance {m:f32,n:f32,e:f32,s:f32,w:f32,ne:f32,nw:f32,se:f32,sw:f32,highest:f32,lowest:f32,contrast:f32};
fn neighborhood(uv:vec2f,px:vec2f)->Luminance {
 var l:Luminance;l.m=luminance(uv);l.n=luminance(uv+px*vec2f(0,1));l.e=luminance(uv+px*vec2f(1,0));l.s=luminance(uv+px*vec2f(0,-1));l.w=luminance(uv+px*vec2f(-1,0));
 l.ne=luminance(uv+px*vec2f(1,1));l.nw=luminance(uv+px*vec2f(-1,1));l.se=luminance(uv+px*vec2f(1,-1));l.sw=luminance(uv+px*vec2f(-1,-1));
 l.highest=max(max(max(max(l.n,l.e),l.s),l.w),l.m);l.lowest=min(min(min(min(l.n,l.e),l.s),l.w),l.m);l.contrast=l.highest-l.lowest;return l;
}
struct Edge {horizontal:bool,pixelStep:f32,opposite:f32,gradient:f32};
fn findEdge(l:Luminance,px:vec2f)->Edge {
 var e:Edge;let horizontal=abs(l.n+l.s-2.0*l.m)*2.0+abs(l.ne+l.se-2.0*l.e)+abs(l.nw+l.sw-2.0*l.w);
 let vertical=abs(l.e+l.w-2.0*l.m)*2.0+abs(l.ne+l.nw-2.0*l.n)+abs(l.se+l.sw-2.0*l.s);e.horizontal=horizontal>=vertical;
 let positive=select(l.e,l.n,e.horizontal);let negative=select(l.w,l.s,e.horizontal);let pg=abs(positive-l.m);let ng=abs(negative-l.m);e.pixelStep=select(px.x,px.y,e.horizontal);
 if(pg<ng){e.pixelStep=-e.pixelStep;e.opposite=negative;e.gradient=ng;}else{e.opposite=positive;e.gradient=pg;}return e;
}
fn edgeBlend(l:Luminance,e:Edge,uv:vec2f,px:vec2f)->f32 {
 var edgeUV=uv;var step:vec2f;if(e.horizontal){edgeUV.y+=e.pixelStep*.5;step=vec2f(px.x,0);}else{edgeUV.x+=e.pixelStep*.5;step=vec2f(0,px.y);}
 let edgeLum=(l.m+e.opposite)*.5;let threshold=e.gradient*.25;let steps=array<f32,6>(1.0,1.5,2.0,2.0,2.0,4.0);
 var puv=edgeUV+step*steps[0];var pd=luminance(puv)-edgeLum;var pe=abs(pd)>=threshold;
 for(var i=1;i<6;i++){if(pe){break;}puv+=step*steps[i];pd=luminance(puv)-edgeLum;pe=abs(pd)>=threshold;}if(!pe){puv+=step*8.0;}
 var nuv=edgeUV-step*steps[0];var nd=luminance(nuv)-edgeLum;var ne=abs(nd)>=threshold;
 for(var i=1;i<6;i++){if(ne){break;}nuv-=step*steps[i];nd=luminance(nuv)-edgeLum;ne=abs(nd)>=threshold;}if(!ne){nuv-=step*8.0;}
 let positive=select(puv.y-uv.y,puv.x-uv.x,e.horizontal);let negative=select(uv.y-nuv.y,uv.x-nuv.x,e.horizontal);
 let shortest=min(positive,negative);let sign=select(nd>=0.0,pd>=0.0,positive<=negative);if(sign==(l.m-edgeLum>=0.0)){return 0.0;}
 return .5-shortest/max(1e-8,positive+negative);
}
@fragment fn fs(input:Output)->@location(0) vec4f {
 let px=1.0/vec2f(textureDimensions(source));let l=neighborhood(input.uv,px);if(l.contrast<max(.0312,.063*l.highest)){return color(input.uv);}
 var blend=(2.0*(l.n+l.e+l.s+l.w)+l.ne+l.nw+l.se+l.sw)/12.0;blend=clamp(abs(blend-l.m)/max(l.contrast,1e-8),0.0,1.0);blend=smoothstep(0.0,1.0,blend);blend*=blend;
 let edge=findEdge(l,px);blend=max(blend,edgeBlend(l,edge,input.uv,px));var uv=input.uv;if(edge.horizontal){uv.y+=edge.pixelStep*blend;}else{uv.x+=edge.pixelStep*blend;}return color(uv);
}
`;
