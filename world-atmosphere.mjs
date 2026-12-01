import * as T from './vendor/three.module.js';
import {getWorldTheme,makeDistantLandmarks} from './world-presentation.mjs';

/** At most two visual draws: an unanimated sky and distant scenery.
 * They never participate in world bounds, collision, replay or camera control. */
export function createWorldAtmosphere(scene){
  const uniforms={zenith:{value:new T.Color()},horizon:{value:new T.Color()},nadir:{value:new T.Color()},sun:{value:new T.Color()},
    inverseProjection:{value:new T.Matrix4()},rotation:{value:new T.Matrix3()},sunDirection:{value:new T.Vector3(-.65,.23,-.7).normalize()}};
  const skyGeometry=new T.PlaneGeometry(2,2),skyMaterial=new T.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,fog:false,
    vertexShader:`varying vec3 direction;uniform mat4 inverseProjection;uniform mat3 rotation;
      void main(){direction=rotation*(inverseProjection*vec4(position.xy,1.0,1.0)).xyz;gl_Position=vec4(position.xy,1.0,1.0);}`,
    fragmentShader:`varying vec3 direction;
      uniform vec3 zenith;uniform vec3 horizon;uniform vec3 nadir;uniform vec3 sun;uniform vec3 sunDirection;
      void main(){
        vec3 ray=normalize(direction);
        vec3 sky=ray.y>=0.0?mix(horizon,zenith,smoothstep(0.0,.82,ray.y)):mix(horizon,nadir,smoothstep(0.0,.55,-ray.y));
        float glow=pow(max(0.0,dot(ray,sunDirection)),42.0)*.035;
        sky+=sun*glow;gl_FragColor=vec4(sky,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky=new T.Mesh(skyGeometry,skyMaterial);sky.frustumCulled=false;sky.renderOrder=-10000;sky.userData.decorative=true;scene.add(sky);
  sky.onBeforeRender=(_renderer,_scene,camera)=>{uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);uniforms.rotation.value.setFromMatrix4(camera.matrixWorld);};
  const scenery=new T.Group();scenery.userData.decorative=true;scene.add(scenery);
  const sceneryMaterial=new T.MeshLambertMaterial({color:0x3e5364,fog:true});
  let sceneryGeometry=null,triangleCount=0,landmarkCount=0,themeName='',legacyCourse=false,enabled=true;
  function load(bounds,themeIndex,{legacy=false,environment}={}){
    scenery.clear();sceneryGeometry?.dispose();sceneryGeometry=null;triangleCount=0;landmarkCount=0;
    const theme=getWorldTheme(themeIndex,environment);themeName=theme.name;
    for(const key of ['zenith','horizon','nadir','sun'])uniforms[key].value.setHex(theme[key]);
    legacyCourse=legacy;setEnabled(enabled);sceneryMaterial.color.setHex(theme.landmark).multiplyScalar(.23);
    const descriptors=makeDistantLandmarks(bounds,themeIndex,{legacy,environment}),positions=[];
    for(const item of descriptors){
      let source;
      if(item.shape==='ring')source=new T.TorusGeometry(item.size[0],item.size[2],3,24,item.arc||Math.PI*2);
      else if(item.shape==='pillar')source=new T.CylinderGeometry(item.size[0]*(item.taper??1)*.5,item.size[0]*.5,item.size[1],item.sides||6,1,false);
      else source=new T.BoxGeometry(...item.size);
      const geometry=source.index?source.toNonIndexed():source;if(geometry!==source)source.dispose();
      geometry.rotateY(item.yaw||0);geometry.translate(...item.position);
      for(const n of geometry.getAttribute('position').array)positions.push(n);geometry.dispose();
    }
    if(positions.length){sceneryGeometry=new T.BufferGeometry();sceneryGeometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));sceneryGeometry.computeVertexNormals();sceneryGeometry.computeBoundingSphere();scenery.add(new T.Mesh(sceneryGeometry,sceneryMaterial));triangleCount=positions.length/9;landmarkCount=descriptors.length;}
    return stats();
  }
  function setEnabled(value){enabled=Boolean(value);sky.visible=enabled&&!legacyCourse;scenery.visible=enabled&&!legacyCourse;}
  function stats(){return {theme:themeName,landmarks:landmarkCount,visibleLandmarks:scenery.visible?landmarkCount:0,sceneryTriangles:triangleCount,sceneryAttributeBytes:sceneryGeometry?Object.values(sceneryGeometry.attributes).reduce((sum,a)=>sum+a.array.byteLength,0):0,atmosphereDraws:sky.visible?1+(landmarkCount?1:0):0};}
  function dispose(){scene.remove(sky,scenery);sceneryGeometry?.dispose();skyGeometry.dispose();skyMaterial.dispose();sceneryMaterial.dispose();}
  return {load,stats,dispose,setEnabled,sky,scenery};
}
