import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';

// Hosted event ordering evidence, never a physical-mouse feel measurement.
const port=4196,server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});
let browser;
try {
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Input audit server did not start')),10000);server.stdout.once('data',()=>{clearTimeout(timer);resolve();});server.once('exit',code=>{clearTimeout(timer);reject(Error('Input audit server exited '+code));});});
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage','--disable-gpu','--disable-webgl']});
  const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/render-world.mjs',route=>route.fulfill({contentType:'application/javascript',body:`
    export function createWorldRenderer({container}) {
      const canvas=document.createElement('canvas');canvas.id='surf-canvas';canvas.tabIndex=0;canvas.style.cssText='display:block;width:100%;height:100%';container.prepend(canvas);
      let position=[0,0,0];const stats=()=>({calls:0,triangles:0,camera:[...position],width:innerWidth,height:innerHeight});
      return {canvas,camera:{position:{toArray:()=>[...position]}},load(){},render(state){position=[...state.position];},resize(){},setPixelRatio(){},stats,dispose(){canvas.remove();}};
    }
  `}));
  await page.addInitScript(()=>{
    window.captureAudit=[];
    for(const type of ['mousemove','mousedown','mouseup','click','pointerlockchange'])document.addEventListener(type,event=>{
      if(window.captureAudit.length>=120)return;
      window.captureAudit.push({type,at:performance.now(),stamp:event.timeStamp,trusted:event.isTrusted,x:event.clientX,y:event.clientY,screenX:event.screenX,screenY:event.screenY,dx:event.movementX,dy:event.movementY,locked:Boolean(document.pointerLockElement),riding:document.body?.classList.contains('riding'),target:event.target?.id||event.target?.tagName});
    },true);
  });
  const trials=[];
  for(const method of ['locator-click','keyboard-enter','prepositioned-click']){
    await page.goto('http://127.0.0.1:'+port+'/index.html?course=training-ridge&test=1');
    await page.waitForFunction(()=>Boolean(window.websurfTest));
    const initial=await page.evaluate(()=>websurfTest.state()),box=await page.locator('#play').boundingBox();assert.ok(box);
    if(method==='prepositioned-click'){await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.waitForTimeout(100);}
    await page.evaluate(()=>{window.captureAudit=[];});
    if(method==='keyboard-enter'){await page.locator('#play').focus();await page.keyboard.press('Enter');}
    else if(method==='prepositioned-click'){await page.mouse.down();await page.mouse.up();}
    else await page.click('#play');
    await page.waitForFunction(()=>document.pointerLockElement?.id==='surf-canvas'&&document.body.classList.contains('riding'));
    await page.waitForFunction(()=>websurfTest.state().tick>=5);
    const captured=await page.evaluate(()=>({events:structuredClone(window.captureAudit),state:websurfTest.state(),frames:websurfTest.replay().frames}));
    assert.equal(captured.state.yaw,initial.yaw,method+' keeps yaw during capture');
    assert.equal(captured.state.pitch,initial.pitch,method+' keeps pitch during capture');
    // Synthetic post-acknowledgement delta tests application handling only;
    // Playwright absolute mouse.move causes paired recenter events under lock.
    const inputTick=await page.evaluate(()=>{document.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,movementX:8,movementY:4}));return websurfTest.state().tick;});
    await page.waitForFunction(tick=>websurfTest.state().tick>tick,inputTick);
    const moved=await page.evaluate(()=>({events:structuredClone(window.captureAudit),state:websurfTest.state()}));
    assert.ok(Math.abs(moved.state.yaw-(initial.yaw-.016))<1e-12,method+' preserves explicit relative yaw: '+moved.state.yaw);
    assert.ok(Math.abs(moved.state.pitch-(initial.pitch-.008))<1e-12,method+' preserves explicit relative pitch');
    trials.push({method,button:box,initial:{yaw:initial.yaw,pitch:initial.pitch},captured:{yaw:captured.state.yaw,pitch:captured.state.pitch,tick:captured.state.tick,frames:captured.frames,events:captured.events},moved:{yaw:moved.state.yaw,pitch:moved.state.pitch,events:moved.events.slice(captured.events.length)}});
    await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.pointerLockElement);
  }
  const evidence={browser:browser.version(),viewport:{width:1280,height:720},scope:'Hosted Chromium actual game input with a canvas-only renderer stub and GPU/WebGL disabled. No renderer, physical-mouse or owner-device acceptance claim.',trials,errors};assert.deepEqual(errors,[]);
  if(process.env.WEBSURF_INPUT_EVIDENCE){await mkdir(process.env.WEBSURF_INPUT_EVIDENCE,{recursive:true});await writeFile(process.env.WEBSURF_INPUT_EVIDENCE+'/after-capture.json',JSON.stringify(evidence,null,2)+'\n');}
  console.log(JSON.stringify({...evidence,trials:trials.map(t=>({method:t.method,initial:t.initial,captured:{yaw:t.captured.yaw,pitch:t.captured.pitch},postAcknowledgement:{yaw:t.moved.yaw,pitch:t.moved.pitch}}))},null,2));console.log('Pointer capture regression PASS');
}finally{await browser?.close();server.kill();}
