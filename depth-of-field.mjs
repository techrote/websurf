import * as T from './vendor/three.module.js';

/** Optional, bounded depth-aware postprocess. Off is the unmodified direct renderer.
 * HDR linear color is tone mapped and converted to output color space once, in
 * the final pass. The opaque scene depth is perspective-linearized; non-depth-
 * writing effects inherit the underlying surface depth. No readback per frame.
 */
export function createDepthOfField(renderer) {
  let target=null, material=null, geometry=null, scene=null, camera=null;
  let failed='', active=false, supported=false, reason='Off';
  let counts={calls:0,triangles:0};
  const size=new T.Vector2();
  const gl=renderer.getContext();
  function available() {
    return renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float');
  }
  function release() {
    if(target){target.depthTexture?.dispose();target.dispose();}
    material?.dispose();geometry?.dispose();
    target=material=geometry=scene=camera=null;
  }
  function allocate(w,h) {
    target=new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,format:T.RGBAFormat,
      minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true,stencilBuffer:false});
    target.depthTexture=new T.DepthTexture(w,h,T.UnsignedIntType);
    target.depthTexture.minFilter=T.NearestFilter;target.depthTexture.magFilter=T.NearestFilter;
    material=new T.ShaderMaterial({
      uniforms:{colorTex:{value:target.texture},depthTex:{value:target.depthTexture},
        texel:{value:new T.Vector2(1/w,1/h)},clipNear:{value:.5},clipFar:{value:60000},
        focusDistance:{value:1800},strength:{value:.4},highQuality:{value:0}},
      depthTest:false,depthWrite:false,toneMapped:true,
      vertexShader:'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
      fragmentShader:[
        'uniform sampler2D colorTex, depthTex;',
        'uniform vec2 texel; uniform float clipNear,clipFar,focusDistance,strength,highQuality;',
        'varying vec2 vUv;',
        'float depthAt(vec2 uv){ float d=texture2D(depthTex,uv).r; return clipNear*clipFar/(clipFar-d*(clipFar-clipNear)); }',
        'void main(){',
        '  float z=depthAt(vUv); vec4 base=texture2D(colorTex,vUv);',
        '  float radius=8.0*strength*clamp(abs(z-focusDistance)/max(focusDistance,1.0),0.0,1.0);',
        '  vec3 sum=base.rgb; float total=1.0;',
        '  if(radius>0.25 && z<clipFar*0.999){',
        '    for(int i=0;i<8;i++){',
        '      if(highQuality<0.5 && i>=4) break;',
        '      float angle=float(i)*1.57079632679; if(i>=4) angle+=0.78539816339;',
        '      vec2 uv=clamp(vUv+vec2(cos(angle),sin(angle))*radius*texel,vec2(0.0),vec2(1.0));',
        '      float sampleZ=depthAt(uv);',
        '      float weight=1.0-smoothstep(0.0,max(40.0,z*0.12),abs(sampleZ-z));',
        '      sum+=texture2D(colorTex,uv).rgb*weight; total+=weight;',
        '    }',
        '  }',
        '  gl_FragColor=vec4(mix(base.rgb,sum/total,clamp(radius,0.0,1.0)),base.a);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
    geometry=new T.PlaneGeometry(2,2);scene=new T.Scene();
    const quad=new T.Mesh(geometry,material);quad.frustumCulled=false;scene.add(quad);
    camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  }
  function direct(world,view,why) {
    active=false;reason=why;renderer.setRenderTarget(null);renderer.render(world,view);
    counts={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
  }
  function render(world,view,options={}) {
    supported=Boolean(available());
    if(!options.dofEnabled||!(options.dofStrength>0))return direct(world,view,'Off');
    if(options.reducedMotion||options.inspection||options.overview)return direct(world,view,'Suspended for readability');
    if(!supported||failed||gl.isContextLost())return direct(world,view,failed||'Unsupported depth/HDR render target');
    try{
      renderer.getDrawingBufferSize(size);const w=Math.max(1,size.x),h=Math.max(1,size.y);
      let validate=false;
      if(!target){allocate(w,h);validate=true;}
      else if(target.width!==w||target.height!==h){target.setSize(w,h);validate=true;}
      const u=material.uniforms;
      u.texel.value.set(1/w,1/h);u.clipNear.value=view.near;u.clipFar.value=view.far;
      u.focusDistance.value=Math.max(100,Math.min(10000,Number(options.dofFocus)||1800));
      u.strength.value=Math.max(0,Math.min(1,Number(options.dofStrength)||0));
      u.highQuality.value=options.dofQuality==='high'?1:0;
      renderer.setRenderTarget(target);
      if(validate&&gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete HDR/depth framebuffer');
      renderer.render(world,view);
      const sceneCounts={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
      renderer.setRenderTarget(null);renderer.render(scene,camera);
      counts={calls:sceneCounts.calls+renderer.info.render.calls,triangles:sceneCounts.triangles+renderer.info.render.triangles};
      active=true;reason='Active (opaque scene depth; no offscreen MSAA)';
    }catch(error){
      renderer.setRenderTarget(null);release();failed='Fallback: '+(error?.message||'postprocess unavailable');
      direct(world,view,failed);
    }
  }
  function suspend(why) { active=false; supported=Boolean(available()); reason=why; }
  return {render,suspend,counts:()=>({...counts}),status:()=>({active,supported,reason,allocated:!!target,
    width:target?.width||0,height:target?.height||0}),dispose:release};
}
