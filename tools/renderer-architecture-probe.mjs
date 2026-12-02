import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {rendererEvidenceSource} from './renderer-evidence.mjs';
const port=4277,server=spawn(process.execPath,['tools/serve.mjs'],{cwd:process.cwd(),env:{...process.env,HOST:'127.0.0.1',PORT:String(port)},stdio:['ignore','pipe','pipe']});
const threePath=process.env.WEBSURF_THREE_WEBGPU_PROBE;
let browser;
try{
  await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('exit',()=>reject(Error('Probe server exited')));});
  browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader']});
  const page=await browser.newPage({viewport:{width:640,height:360}}),logs=[];page.on('console',message=>logs.push({type:message.type(),text:message.text()}));
  await page.route('**/renderer-probe.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><body style="margin:0"></body>'}));
  let alternativeSource=null;
  if(threePath){alternativeSource=await readFile(threePath,'utf8');await page.route('**/research-three-webgpu.mjs',route=>route.fulfill({contentType:'text/javascript',body:alternativeSource}));}
  await page.goto(`http://127.0.0.1:${port}/renderer-probe.html`);
  const results=await page.evaluate(async({threeAvailable})=>{
    const T=await import('/vendor/three.module.js'),{createWorldRenderer}=await import('/render-world.mjs'),{compileCourse}=await import('/courses.mjs'),{createSimulation}=await import('/simulation.mjs');
    const compiled=compileCourse('training-ridge'),sim=createSimulation(compiled),identity=JSON.stringify(sim.state),view=createWorldRenderer({pixelRatio:1});view.load(compiled);view.render(sim.state);
    const observations={threeRevision:T.REVISION,default:{active:view.stats().activeBackend,calls:view.stats().calls,triangles:view.stats().triangles}};
    if(threeAvailable){
      const W=await import('/research-three-webgpu.mjs');const renderer=new W.WebGPURenderer({antialias:false});renderer.setSize(640,360);await renderer.init();
      const scene=new W.Scene(),camera=new W.PerspectiveCamera(60,640/360,.1,100);camera.position.set(0,1,5);camera.lookAt(0,0,0);let onBeforeCompileCalls=0;
      const material=new W.MeshStandardMaterial({color:0x60a0c0});material.onBeforeCompile=()=>onBeforeCompileCalls++;scene.add(new W.Mesh(new W.BoxGeometry(),material));scene.add(new W.AmbientLight(0xffffff,1));
      let basic='pass',customShader='pass',acceptedScene='pass';try{await renderer.compileAsync(scene,camera);renderer.render(scene,camera);}catch(error){basic=error.message;}
      scene.add(new W.Mesh(new W.PlaneGeometry(2,2),new W.ShaderMaterial({vertexShader:'void main(){gl_Position=vec4(position,1.0);}',fragmentShader:'void main(){gl_FragColor=vec4(1.0,0.0,1.0,1.0);}'})));
      try{await renderer.compileAsync(scene,camera);renderer.render(scene,camera);}catch(error){customShader=error.message;}
      const migrated=new W.Scene(),migratedCamera=new W.PerspectiveCamera();migratedCamera.copy(view.camera);
      migrated.background=new W.Color(view.scene.background.getHex());migrated.fog=new W.FogExp2(view.scene.fog.color.getHex(),view.scene.fog.density);
      migrated.add(new W.HemisphereLight(0xdfeeff,0x455666,2.2));const sun=new W.DirectionalLight(0xffeedb,2.1);sun.position.set(-1,3,2);migrated.add(sun);
      let copiedObjects=0,omittedCustomMaterials=0;
      view.scene.updateMatrixWorld();view.scene.traverseVisible(object=>{
        if(!(object.isMesh||object.isLine||object.isSprite))return;
        const source=Array.isArray(object.material)?object.material[0]:object.material;
        if(source?.isShaderMaterial){omittedCustomMaterials++;return;}if(!source)return;
        const material=object.isSprite?new W.SpriteMaterial():object.isLine?new W.LineBasicMaterial():source.isMeshBasicMaterial?new W.MeshBasicMaterial():new W.MeshStandardMaterial();
        material.color.copy(source.color);material.transparent=source.transparent;material.opacity=source.opacity;material.depthWrite=source.depthWrite;material.depthTest=source.depthTest;material.side=source.side;
        if(source.map){material.map=new W.CanvasTexture(source.map.image);material.map.colorSpace=source.map.colorSpace;material.map.wrapS=source.map.wrapS;material.map.wrapT=source.map.wrapT;}
        let copy;if(object.isSprite)copy=new W.Sprite(material);else{const geometry=new W.BufferGeometry();for(const[name,attribute]of Object.entries(object.geometry.attributes))geometry.setAttribute(name,new W.BufferAttribute(attribute.array.slice(),attribute.itemSize,attribute.normalized));if(object.geometry.index)geometry.setIndex(new W.BufferAttribute(object.geometry.index.array.slice(),1));copy=object.isLineSegments?new W.LineSegments(geometry,material):object.isLine?new W.Line(geometry,material):new W.Mesh(geometry,material);}
        copy.matrixAutoUpdate=false;copy.matrix.copy(object.matrixWorld);migrated.add(copy);copiedObjects++;
      });
      const migrationRenderer=new W.WebGPURenderer({antialias:false});migrationRenderer.setSize(640,360);await migrationRenderer.init();
      let publicMigration='pass',migrationCompile='pass';try{migrationRenderer.render(migrated,migratedCamera);}catch(error){publicMigration=error.stack;}
      try{await migrationRenderer.compileAsync(migrated,migratedCamera);}catch(error){migrationCompile=error.stack;}
      let migrationDisposal='pass';try{migrationRenderer.dispose();}catch(error){migrationDisposal=error.message;}
      const foreignContainer=document.createElement('div');foreignContainer.style.cssText='width:640px;height:360px';document.body.append(foreignContainer);const foreignView=createWorldRenderer({container:foreignContainer,pixelRatio:1});foreignView.load(compiled);foreignView.render(sim.state);
      try{await renderer.compileAsync(foreignView.scene,foreignView.camera);renderer.render(foreignView.scene,foreignView.camera);}catch(error){acceptedScene=error.message;}
      let disposal='pass',foreignDisposal='pass';try{renderer.dispose();}catch(error){disposal=error.message;}try{foreignView.dispose();}catch(error){foreignDisposal=error.message;}foreignContainer.remove();
      observations.threeWebGPU={revision:W.REVISION,basic,customShaderCompletedWithoutThrow:customShader==='pass',customShaderException:customShader==='pass'?null:customShader,publicDataMigration:{render:publicMigration,compileAsync:migrationCompile,copiedObjects,omittedCustomMaterials,disposal:migrationDisposal},acceptedSceneCrossBuild:acceptedScene,crossBuildCaveat:'WebSurf core and Three WebGPU core are separate constructors. Explicit standard-material reconstruction is tested separately; no full TSL/effect migration is claimed.',onBeforeCompileCalls,backend:renderer.backend.isWebGPUBackend?'webgpu':'webgl',disposal,foreignDisposal};
    }else observations.threeWebGPU={status:'not-run',reason:'Set WEBSURF_THREE_WEBGPU_PROBE to the locally extracted pinned r170 build'};
    const selected=await view.setBackend('webgpu');view.render(sim.state);await view.renderer.readyForReview?.();observations.nativeSceneAdapter={active:selected.activeBackend,reason:selected.backendReason,stats:view.stats(),simulationStateUnchanged:identity===JSON.stringify(sim.state),visibleCanvases:document.querySelectorAll('canvas').length};
    await view.setBackend('webgl');view.render(sim.state);observations.returnToWebGL={active:view.stats().activeBackend,calls:view.stats().calls,visibleCanvases:document.querySelectorAll('canvas').length};try{view.dispose();observations.dispose='pass';}catch(error){observations.dispose=error.message;}return observations;
  },{threeAvailable:Boolean(alternativeSource)});
  if(results.threeWebGPU)results.threeWebGPU.shaderMaterialUnsupportedDiagnostic=logs.some(item=>item.text.includes('Material \"ShaderMaterial\" is not compatible'));
  const evidence={source:await rendererEvidenceSource('tools/renderer-architecture-probe.mjs'),scope:'Hosted Linux Chromium/SwiftShader architecture experiments; not owner hardware performance',browser:browser.version(),alternativeBuildSha256:alternativeSource?createHash('sha256').update(alternativeSource).digest('hex'):null,results,logs};
  await mkdir('docs/evidence/xenoscape',{recursive:true});await writeFile('docs/evidence/xenoscape/renderer-architecture.json',JSON.stringify(evidence,null,2)+'\n');console.log(JSON.stringify(evidence,null,2));
}finally{await browser?.close();server.kill();}
