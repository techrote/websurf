/** Explicit GLSL ES 3 port of XenoField-derived WGSL kernels. */
export const XENO_VERTEX_GLSL = `precision highp float;in vec3 position;out vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.0,1.0);}`;
export const GLSL_PARAMS = `precision highp float;precision highp int;precision highp sampler3D;uniform vec4 xp[48];in vec2 vUv;
float sat(float x){return clamp(x,0.0,1.0);}
vec3 cameraRay(vec2 uv){vec2 p=uv*2.0-1.0;return normalize(xp[3].xyz+xp[1].xyz*p.x*xp[1].w*xp[2].w+xp[2].xyz*p.y*xp[2].w);}
float metricDepth(float d,vec3 rd){float n=xp[4].z,f=xp[3].w;return n*f/max(1e-6,f-sat(d)*(f-n))/max(.00001,dot(rd,xp[3].xyz));}
vec2 boxHit(vec3 ro,vec3 rd,vec3 c,vec3 size){vec3 inv=sign(rd+vec3(1e-8))/max(abs(rd),vec3(1e-7));vec3 a=(c-size*.5-ro)*inv,b=(c+size*.5-ro)*inv;vec3 lo=min(a,b),hi=max(a,b);return vec2(max(0.0,max(lo.x,max(lo.y,lo.z))),min(hi.x,min(hi.y,hi.z)));}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
`;
export const GLSL_FIELD_NOISE = `
float xenoHash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
vec3 xenoGrad(vec3 p){return normalize(vec3(xenoHash(p),xenoHash(p+19.7),xenoHash(p-31.3))*2.0-1.0+vec3(.0001));}
float xenoPerlin(vec3 p){vec3 cell=floor(p),f=fract(p),u=f*f*f*(f*(f*6.0-15.0)+10.0);float v=0.0;for(int z=0;z<2;z++){for(int y=0;y<2;y++){for(int x=0;x<2;x++){vec3 o=vec3(float(x),float(y),float(z)),w=mix(1.0-u,u,o);v+=dot(xenoGrad(cell+o),f-o)*w.x*w.y*w.z;}}}return clamp(.5+v*.85,0.0,1.0);}
vec2 xenoCellular(vec3 p){vec3 c=floor(p),f=fract(p);float d1=4.0,d2=4.0;for(int z=-1;z<=1;z++){for(int y=-1;y<=1;y++){for(int x=-1;x<=1;x++){vec3 o=vec3(float(x),float(y),float(z)),q=c+o,j=vec3(xenoHash(q),xenoHash(q+13.1),xenoHash(q-21.7));float d=length(o+j-f);if(d<d1){d2=d1;d1=d;}else{d2=min(d2,d);}}}}return vec2(d1,d2-d1);}
float xenoField(float code,vec3 p){int c=int(round(code));if(c==5)return xenoHash(floor(p));if(c==3||c==4){vec2 v=xenoCellular(p);return c==4?clamp(v.y*2.5,0.0,1.0):clamp(1.0-v.x,0.0,1.0);}float v=xenoPerlin(p);if(c==1)return abs(v*2.0-1.0);if(c==2)return 1.0-abs(v*2.0-1.0);return v;}
`;
export const GLSL_CLOUD_NOISE = `
uint pcg1(uint v){v=v*747796405u+2891336453u;v=((v>>((v>>28u)+4u))^v)*277803737u;return (v>>22u)^v;}
uint h4i(ivec4 p){uint h=pcg1(uint(p.x)+0x9e3779b9u);h=pcg1(h^uint(p.y));h=pcg1(h^uint(p.z));h=pcg1(h^uint(p.w));return h;}
float hf(uint h){return float(h&0x00ffffffu)/16777215.0;}
vec4 hv4(ivec4 p){uint h=h4i(p);return vec4(hf(pcg1(h)),hf(pcg1(h^0x68bc21ebu)),hf(pcg1(h^0x02e5be93u)),hf(pcg1(h^0xa511e9b3u)));}
vec4 fade4(vec4 t){return t*t*t*(t*(t*6.0-15.0)+10.0);}
float valueNoise4(vec4 p){ivec4 b=ivec4(floor(p));vec4 f=fade4(fract(p));float sum=0.0;for(int w=0;w<2;w++){for(int z=0;z<2;z++){for(int y=0;y<2;y++){for(int x=0;x<2;x++){ivec4 o=ivec4(x,y,z,w);vec4 q=vec4(float(x),float(y),float(z),float(w)),wt=mix(vec4(1.0)-f,f,q);sum+=hf(h4i(b+o))*wt.x*wt.y*wt.z*wt.w;}}}}return sum;}
float noise4Fbm(vec4 p,float detail,float roughness,float lacunarity){float amp=1.0,scale=1.0,total=0.0,norm=0.0;int whole=int(clamp(floor(detail),0.0,15.0));for(int i=0;i<16;i++){if(i>whole)break;total+=valueNoise4(p*scale)*amp;norm+=amp;amp*=roughness;scale*=lacunarity;}float rem=clamp(detail-floor(detail),0.0,1.0);if(rem>0.0&&whole<15){total+=valueNoise4(p*scale)*amp*rem;norm+=amp*rem;}return total/max(norm,1e-5);}
// Same conservative unit-cell bound as the WGSL implementation.
float voronoi4(vec4 p){
 ivec4 cell=ivec4(floor(p));vec4 local=fract(p),neg=local*local,pos=(1.0-local)*(1.0-local);
 vec4 lower[3];lower[0]=neg;lower[1]=vec4(0.0);lower[2]=pos;
 float best=length(hv4(cell)-local);
 for(int w=0;w<3;w++){
  float bw=lower[w].w;if(bw>best*best+1e-5)continue;
  for(int z=0;z<3;z++){
   float bz=bw+lower[z].z;if(bz>best*best+1e-5)continue;
   for(int y=0;y<3;y++){
    float by=bz+lower[y].y;if(by>best*best+1e-5)continue;
    for(int x=0;x<3;x++){
     if(x==1&&y==1&&z==1&&w==1)continue;
     if(by+lower[x].x>best*best+1e-5)continue;
     ivec4 o=ivec4(x-1,y-1,z-1,w-1);vec4 point=vec4(o)+hv4(cell+o);
     best=min(best,length(point-local));
    }
   }
  }
 }
 return best;
}
float voronoiFbm4(vec4 p,float detail,float roughness,float lacunarity){float amp=1.0,scale=1.0,total=0.0,norm=0.0;int whole=int(clamp(floor(detail),0.0,15.0));for(int i=0;i<16;i++){if(i>whole)break;total+=voronoi4(p*scale)*amp;norm+=amp;amp*=roughness;scale*=lacunarity;}float rem=clamp(detail-floor(detail),0.0,1.0);if(rem>0.0&&whole<15){total+=voronoi4(p*scale)*amp*rem;norm+=amp*rem;}return total/max(norm*1.5,1e-5);}
float mapRange(float v,float a,float b,float c,float d){if(abs(b-a)<1e-5)return c;float t=(v-a)/(b-a);return clamp(mix(c,d,t),min(c,d),max(c,d));}
`;

export const CLOUD_CACHE_GLSL = GLSL_PARAMS + GLSL_CLOUD_NOISE + `
uniform float layer;uniform float cacheEdge;out vec4 outColor;
float cloudDensity(vec3 pos){
 float time=xp[27].x,densityParam=xp[10].x,factorMacro=xp[10].y,scale=xp[10].z,altitude=xp[10].w,detail=xp[11].x,cloudHeight=max(.001,xp[11].w);
 vec3 objPos=vec3(pos.x,pos.z,pos.y);float Z=1.0-clamp(pos.y/cloudHeight,0.0,1.0);
 float cutoff=mapRange(Z,altitude*scale,0.0,0.0,1.0),falloff=mapRange(Z,0.0,altitude,0.0,1.0);
 if(densityParam<=0.0||cutoff>=1.0||falloff<=0.0)return 0.0;
 float altRamp=mapRange(Z,0.0,altitude/5.0,.8,1.0);float stage1Noise=noise4Fbm(vec4(objPos/max(.001,scale),time)*2.0,0.0,.5,2.0);float altitudeMask=clamp(altRamp*stage1Noise,0.0,1.0);
 float v1=voronoiFbm4(vec4(objPos/max(.001,scale),time)*5.0,detail,.5,3.0);float v1mapped=mapRange(v1,0.0,.75,factorMacro*-.4,factorMacro);float stage2=clamp(altitudeMask+clamp(v1mapped*.5,0.0,1.0),0.0,1.0);
 float v2=voronoiFbm4(vec4(objPos/max(.001,scale),time)*2.0,detail*5.0,.75,2.5);float v2mapped=mapRange(v2,0.0,1.0,-.25,1.0);float stage3=clamp(stage2+v2mapped,0.0,1.0);
 float shaped=clamp(stage3-cutoff,0.0,1.0);return shaped*falloff*densityParam*5.0;
}
void main(){vec3 uvw=vec3(vUv,(layer+.5)/cacheEdge);float h=max(.001,xp[11].w);vec3 pos=vec3((uvw.x-.5)*9.0,uvw.y*h,(uvw.z-.5)*9.0);outColor=vec4(cloudDensity(pos+vec3(xp[23].w*.013,0.0,xp[23].w*.017)),0.0,0.0,1.0);}
`;

export const VOLUME_CACHE_GLSL = GLSL_PARAMS + GLSL_FIELD_NOISE + `
uniform float layer;uniform float cacheEdge;uniform sampler3D previous;out vec4 outColor;
void main(){vec3 uv=vec3(vUv,(layer+.5)/cacheEdge),p=(uv-.5)*9.0+xp[23].www*.013+xp[27].y*.04*vec3(.31,.19,-.23);if(xp[19].z>=2.0)p=floor(p*xp[19].z/9.0)*9.0/xp[19].z;p+=sin(p.yzx*1.73+p.zxy*.83)*xp[18].w;
float a=xenoField(xp[18].x,p),b=xenoField(xp[18].y,p*1.37+3.1),v=mix(a,b,xp[18].z);if(xp[27].w>.5)v=1.0-v;v=smoothstep(xp[17].y-xp[17].z,xp[17].y+xp[17].z,v);v=pow(max(v,0.0),xp[17].w);float structure=sat(abs(a-b)*2.0),light=textureLod(previous,uv,0.0).g,emission=sat(structure*.75+v*v*.5);outColor=vec4(sat(v),light,structure,emission);}
`;
export const VOLUME_LIGHT_GLSL = GLSL_PARAMS + `
uniform float layer;uniform float cacheEdge;uniform sampler3D previous;out vec4 outColor;
void main(){vec3 uv=vec3(vUv,(layer+.5)/cacheEdge),px=vec3(1.0/cacheEdge),ld=xp[9].xyz;vec4 c=textureLod(previous,uv,0.0);
vec3 g=vec3(textureLod(previous,uv+vec3(px.x,0,0),0.0).r-textureLod(previous,uv-vec3(px.x,0,0),0.0).r,textureLod(previous,uv+vec3(0,px.y,0),0.0).r-textureLod(previous,uv-vec3(0,px.y,0),0.0).r,textureLod(previous,uv+vec3(0,0,px.z),0.0).r-textureLod(previous,uv-vec3(0,0,px.z),0.0).r);float optical=0.0;for(int i=1;i<=4;i++){vec3 q=uv+ld*px*float(i)*3.0;if(any(lessThan(q,vec3(0.0)))||any(greaterThan(q,vec3(1.0))))break;optical+=textureLod(previous,q,0.0).r*.25;}float light=(.3+.7*max(0.0,dot(normalize(-g+vec3(.0001)),ld)))*exp(-optical*2.0);outColor=vec4(c.r,light,c.b,c.a);}
`;
export const CACHE_COPY_GLSL = GLSL_PARAMS + `uniform sampler3D previous;uniform float layer;uniform float cacheEdge;out vec4 outColor;void main(){outColor=textureLod(previous,vec3(vUv,(layer+.5)/cacheEdge),0.0);}`;

export const SKY_CACHE_GLSL = GLSL_PARAMS + GLSL_FIELD_NOISE + `
out vec4 outColor;
float planarField(float x,float y,float t){vec4 w=xp[21];return (sin(x*w.y+t)+sin(y*w.x-t*1.2)+sin((x+y)*w.w+t*.6)+sin(length(vec2(x-18.0,y-12.0))*w.z-t))*.25;}
float sphereField(vec3 rd,float t){float warp=xp[29].x*sin(rd.z*4.0+t*.17);return planarField(18.0+18.0*rd.x+warp*3.0,12.0+12.0*rd.y+warp*2.0,t+rd.z*.35);}
vec3 skyRadiance(vec3 rd){int kind=int(round(xp[5].w));float t=xp[0].w*.17,wave=.5+.5*tanh(sphereField(rd,t)*xp[29].y);vec3 horizon=xp[6].rgb,zenith=xp[5].rgb,nadir=xp[7].rgb,c=mix(horizon,zenith,smoothstep(-.03,.82,rd.y));if(rd.y<0.0)c=mix(horizon,nadir,smoothstep(0.0,.65,-rd.y));
if(kind==1)c=mix(c,mix(zenith,horizon,wave)*(.3+wave*wave*.7)*2.5,.8);if(kind==2){float bands=.5+.5*sin(rd.y*55.0+sphereField(rd,t)*6.0);c=mix(zenith,horizon,bands)*(.7+wave*.5);}if(kind==3){float veil=pow(max(0.0,sin(rd.x*17.0+rd.z*11.0+wave*9.0+t)),3.0)*smoothstep(-.2,.3,rd.y);c+=mix(xp[8].rgb,horizon,wave)*veil*.75;}
float sunDot=max(0.0,dot(rd,xp[9].xyz));c+=xp[8].rgb*(pow(sunDot,260.0)*5.0+pow(sunDot,9.0)*.2);if(kind==4)c+=xp[8].rgb*pow(sunDot,3.0)*(1.0+pow(wave,3.0)*6.0);
float starHash=xenoHash(floor(rd*1200.0)+xp[23].www),star=pow(max(0.0,(starHash-.997)/.003),3.0)*xp[6].w;c+=vec3(star)*(kind==5?1.5:.8)*smoothstep(-.1,.3,rd.y);
vec3 pd=normalize(vec3(.42,.27,-.87));float sep=length(rd-pd),radius=max(.015,xp[7].w),planet=(1.0-smoothstep(radius-.003,radius,sep))*xp[9].w,disc=clamp(sep/radius,0.0,1.0),shade=.08+.92*sqrt(max(0.0,1.0-disc*disc)),stripes=.8+.2*sin((rd.y-pd.y)*140.0+wave*3.0);c=mix(c,mix(nadir,horizon,shade)*stripes,planet);
vec3 delta=rd-pd;float ringR=length(vec2(delta.x,delta.y*3.7+delta.z*.3)),ring=(1.0-smoothstep(radius*1.6,radius*1.65,ringR))*smoothstep(radius*1.08,radius*1.13,ringR)*xp[8].w;c=mix(c,horizon*(.8+.4*sin(ringR*700.0)),ring*.7);return clamp(c,vec3(0.0),vec3(100.0));}
void main(){float lon=(vUv.x-.5)*6.283185307,lat=(1.0-vUv.y)*3.141592654;vec3 rd=vec3(sin(lat)*cos(lon),cos(lat),sin(lat)*sin(lon));outColor=vec4(skyRadiance(rd),1.0);}
`;

export const VOLUME_RAY_GLSL = GLSL_PARAMS + `
uniform sampler2D sceneDepth;uniform sampler3D cloudA;uniform sampler3D cloudB;uniform sampler3D volumeA;uniform sampler3D volumeB;
layout(location=0) out vec4 outColor;layout(location=1) out vec4 outDepth;
float boxFade(vec3 uv,float width){if(width<=0.0)return 1.0;vec3 e=min(uv,1.0-uv);return smoothstep(0.0,width,min(e.x,min(e.y,e.z)));}
float cloudAt(vec3 uv){if(any(lessThan(uv,vec3(0.0)))||any(greaterThan(uv,vec3(1.0))))return 0.0;float blend=xp[14].x,fade=boxFade(uv,xp[35].z);if(fade==0.0)return 0.0;if(blend==0.0)return textureLod(cloudA,uv,0.0).r*fade;if(blend==1.0)return textureLod(cloudB,uv,0.0).r*fade;return mix(textureLod(cloudA,uv,0.0).r,textureLod(cloudB,uv,0.0).r,blend)*fade;}
vec4 volumeAt(vec3 uv){if(xp[19].w>.5)uv=fract(uv);else if(any(lessThan(uv,vec3(0.0)))||any(greaterThan(uv,vec3(1.0))))return vec4(0.0);float blend=xp[20].w;vec4 fade=vec4(xp[19].w>.5?1.0:boxFade(uv,xp[35].w),1.0,1.0,1.0);if(blend==0.0)return textureLod(volumeA,uv,0.0)*fade;if(blend==1.0)return textureLod(volumeB,uv,0.0)*fade;return mix(textureLod(volumeA,uv,0.0),textureLod(volumeB,uv,0.0),blend)*fade;}
float cloudLight(vec3 uv){int count=int(xp[13].w);vec3 step=xp[9].xyz*.15/vec3(9.0,xp[11].w,9.0);float shadow=0.0;for(int i=1;i<=8;i++){if(i>count)break;shadow+=cloudAt(uv+step*float(i))*.15;}return exp(-min(80.0,shadow*xp[11].y));}
float hg(float c,float g){float g2=g*g;return (1.0-g2)/(12.56636*pow(max(1e-4,1.0+g2-2.0*g*c),1.5));}
void main(){outColor=vec4(0.0);outDepth=vec4(xp[3].w,0,0,1);vec3 ro=xp[0].xyz,rd=cameraRay(vUv);float dep=texture(sceneDepth,vUv).r,sceneD=metricDepth(dep,rd);
vec2 q=(floor(gl_FragCoord.xy)+.5)/xp[36].xy;outDepth.g=metricDepth(texture(sceneDepth,q).r,cameraRay(q));
bool hasCloud=xp[14].w>.5,hasVolume=xp[15].w>.5;
vec2 cs=vec2(1e20,-1e20),vs=cs;if(hasCloud)cs=boxHit(ro,rd,xp[12].xyz,xp[13].xyz);if(hasVolume){vs=boxHit(ro,rd,xp[15].xyz,xp[16].xyz);if(xp[19].w>.5)vs=vec2(0.0,min(sceneD,xp[3].w*.7));}cs.y=min(cs.y,sceneD);vs.y=min(vs.y,sceneD);if(cs.y<=cs.x)cs=vec2(1e20,-1e20);if(vs.y<=vs.x)vs=vec2(1e20,-1e20);
float start=max(0.0,min(cs.x,vs.x)),finish=min(sceneD,max(cs.y,vs.y));if(finish<=start)return;float gapStart=finish,gapLength=0.0;if(cs.y>cs.x&&vs.y>vs.x){if(cs.x<vs.x){gapStart=cs.y;gapLength=max(0.0,vs.x-cs.y);}else{gapStart=vs.y;gapLength=max(0.0,cs.x-vs.y);}}int count=max(1,int(max(xp[12].w,xp[16].w)));float stepWorld=(finish-start-gapLength)/float(count),cloudScale=length(rd*vec3(9.0/xp[13].x,xp[11].w/xp[13].y,9.0/xp[13].z)),volumeScale=length(rd*vec3(9.0)/xp[16].xyz),jitter=ign(gl_FragCoord.xy+vec2(xp[23].w)),phase=mix(1.0,hg(dot(rd,xp[9].xyz),.45),.6),trans=1.0,depthSum=0.0;vec3 color=vec3(0.0);
for(int i=0;i<96;i++){if(i>=count||trans<.01)break;float t=start+(float(i)+jitter)*stepWorld;if(t>=gapStart)t+=gapLength;vec3 world=ro+rd*t;float cd=0.0,sigmaC=0.0,sigmaV=0.0;vec3 lc=vec3(0.0),lv=vec3(0.0);vec4 vc=vec4(0.0);
if(hasCloud&&t>=cs.x&&t<=cs.y){vec3 uv=(world-xp[12].xyz)/xp[13].xyz+.5;cd=cloudAt(uv)*sat((sceneD-t)/max(1.0,xp[30].x));sigmaC=cd*cloudScale;if(cd>.01)lc=xp[8].rgb*cloudLight(uv)*phase*(1.0-exp(-cd))*xp[11].z+vec3(.13,.15,.21);}
if(hasVolume&&t>=vs.x&&t<=vs.y){vec3 uv=(world-xp[15].xyz)/xp[16].xyz+.5;vc=volumeAt(uv);sigmaV=vc.r*xp[17].x*volumeScale*xp[19].y;lv=xp[20].rgb*(.18+vc.g*.8+vc.a*xp[19].x*2.0);}
float sigma=(sigmaC+sigmaV)*xp[4].w;if(sigma<.0000001)continue;float alpha=1.0-exp(-min(40.0,sigma*stepWorld)),weight=trans*alpha;vec3 lit=(lc*sigmaC+lv*sigmaV)/max(.0000001,sigmaC+sigmaV);color+=weight*lit;depthSum+=weight*t;trans*=1.0-alpha;}
float opacity=1.0-trans;outColor=vec4(min(color,vec3(60000.0)),sat(opacity));if(opacity>.0001)outDepth.r=depthSum/opacity;}
`;

export const COMPOSITE_GLSL = GLSL_PARAMS + `
uniform sampler2D sceneColor;uniform sampler2D sceneDepth;uniform sampler2D skyTexture;uniform sampler2D skyPrevious;uniform sampler2D volumeTexture;uniform sampler2D volumeDepth;out vec4 outColor;
vec3 skyAt(vec3 rd){vec2 uv=vec2(atan(rd.z,rd.x)*.159154943+.5,1.0-acos(clamp(rd.y,-1.0,1.0))*.318309886);float blend=xp[30].y;if(blend==0.0)return texture(skyPrevious,uv).rgb;if(blend==1.0)return texture(skyTexture,uv).rgb;return mix(texture(skyPrevious,uv).rgb,texture(skyTexture,uv).rgb,blend);}
vec2 guardedSkyUV(vec2 uv,vec2 offset){vec2 q=clamp(uv+offset,vec2(0.0),vec2(1.0));return texture(sceneDepth,q).r>=1.0?q:uv;}
vec4 volumeUpsample(vec2 uv,float d){
 ivec2 dims=textureSize(volumeTexture,0);vec2 p=uv*vec2(dims)-.5;ivec2 base=ivec2(floor(p));vec2 f=fract(p);vec4 col=vec4(0.0);float sum=0.0;
 for(int y=0;y<2;y++){for(int x=0;x<2;x++){
  float spatial=(x==1?f.x:1.0-f.x)*(y==1?f.y:1.0-f.y);if(spatial==0.0)continue;
  ivec2 pixel=clamp(base+ivec2(x,y),ivec2(0),dims-1);vec2 depths=texelFetch(volumeDepth,pixel,0).rg;
  if(depths.x>d+max(1.0,xp[30].x))continue;
  float edge=exp(-min(30.0,abs(depths.y-d)/max(1.0,d)*40.0)),w=spatial*edge;col+=texelFetch(volumeTexture,pixel,0)*w;sum+=w;
 }}
 return col/max(.00001,sum);
}
void main(){
 vec3 rd=cameraRay(vUv);float dep=texture(sceneDepth,vUv).r,d=metricDepth(dep,rd);bool hasRay=xp[14].w>.5||xp[15].w>.5;
 if(xp[28].w>.5&&xp[28].w<1.5){outColor=vec4(vec3(clamp(log2(1.0+d)/log2(1.0+xp[3].w),0.0,60000.0)),1.0);return;}
 if(xp[28].w>1.5&&xp[28].w<2.5){outColor=vec4(hasRay?clamp(volumeUpsample(vUv,d).rgb,vec3(0.0),vec3(60000.0)):vec3(0.0),1.0);return;}
 vec3 c=vec3(0.0);
 if(dep>=1.0){if(xp[25].y>0.0){vec2 offset=sin(vUv.yx*17.0+xp[0].w*.1)*xp[25].y*xp[4].w;c=vec3(skyAt(cameraRay(guardedSkyUV(vUv,offset*1.15))).r,skyAt(cameraRay(guardedSkyUV(vUv,offset))).g,skyAt(cameraRay(guardedSkyUV(vUv,offset*.85))).b);}else c=skyAt(rd);}
 else{c=texture(sceneColor,vUv).rgb;float fog=sat(1.0-exp(-d*xp[24].w*xp[25].x*.00002));if(fog>0.0)c=mix(c,skyAt(rd),fog);}
 if(hasRay){vec4 vol=volumeUpsample(vUv,d);c=c*(1.0-vol.a)+vol.rgb;}
 outColor=vec4(clamp(c,vec3(0.0),vec3(60000.0)),1.0);
}
`;
export const BLOOM_MASK_GLSL = GLSL_PARAMS + `uniform sampler2D source;out vec4 outColor;void main(){vec3 c=texture(source,vUv).rgb;float lum=dot(c,vec3(.2126,.7152,.0722));outColor=vec4(max(vec3(0.0),c-.75),1.0-smoothstep(.02,.24,lum));}`;
export function bloomBlurGLSL(vertical=false){return GLSL_PARAMS+`uniform sampler2D source;out vec4 outColor;void main(){vec2 dims=vec2(textureSize(source,0)),step=vec2(${vertical?'0.0,1.0':'1.0,0.0'})/dims;vec4 c=texture(source,vUv);c+=(texture(source,vUv+step*1.339243631234)+texture(source,vUv-step*1.339243631234))*1.211849693424;c+=(texture(source,vUv+step*3.174285321179)+texture(source,vUv-step*3.174285321179))*0.163900784021;outColor=c/3.751500954890;}`;}
export const DISPLAY_GLSL = GLSL_PARAMS + `uniform sampler2D source;uniform sampler2D bloom;out vec4 outColor;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),vec3(0.0),vec3(1.0));}vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(0.0)),vec3(1.0/2.4))-.055,step(vec3(.0031308),c));}
void main(){vec3 c=texture(source,vUv).rgb;vec4 spread=texture(bloom,vUv);c=(c+spread.rgb*xp[24].x)*exp(-spread.a*xp[24].y*2.0);outColor=vec4(srgb(aces(c*xp[24].z)),1.0);}`;

export const FEEDBACK_GLSL = GLSL_PARAMS + `uniform sampler2D source;uniform sampler2D previous;uniform sampler2D sceneDepth;out vec4 outColor;
void main(){vec3 cur=texture(source,vUv).rgb;float dep=texture(sceneDepth,vUv).r;if(dep<1.0){outColor=vec4(cur,0.0);return;}float dt=xp[26].w;vec2 oldUV=vUv+sin(vUv.yx*17.0+xp[0].w)*xp[26].y*dt;float valid=xp[26].z;if(any(lessThan(oldUV,vec2(0.0)))||any(greaterThan(oldUV,vec2(1.0))))valid=0.0;vec4 old=texture(previous,clamp(oldUV,vec2(0.0),vec2(1.0)));float decay=pow(max(.001,xp[26].x),dt*60.0),weight=sat(xp[25].w)*old.a*valid;vec3 echo=max(cur,old.rgb*decay);outColor=vec4(min(mix(cur,echo,weight),vec3(60000.0)),1.0);}`;

export { GLSL_MATERIAL_FUNCTIONS } from './xenofx-materials.mjs';
