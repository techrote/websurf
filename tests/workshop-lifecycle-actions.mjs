import assert from 'node:assert/strict';

/** Real drags followed by native capture release or explicitly controlled lifecycle events. */
export async function qualifyWorkshopLifecycle(page,courses) {
  await page.selectOption('#template',String(courses.find(course=>course.id==='loom').index));
  await page.selectOption('#stage','2');await page.selectOption('#cameraMode','Top');
  if(!await page.locator('#stagePracticePanel').evaluate(panel=>panel.open))await page.locator('#stagePracticePanel summary').click();
  await page.selectOption('#practiceFace','1');
  await page.uncheck('#animate');await page.click('#save');
  const snapshot=()=>page.evaluate(()=>({document:workshopTest.document(),history:workshopTest.editorState().history,selection:workshopTest.editorState().selection}));
  const interaction=()=>page.evaluate(()=>workshopTest.interaction());
  const rendered=target=>page.evaluate(target=>target==='object'?workshopTest.objectPose(0):workshopTest.practicePreview().position,target);
  const cases=[];

  async function beginDrag(target) {
    if(target==='object'){await page.click('#objectTab');await page.selectOption('#object','0');}
    else{await page.click('#stageTab');await page.selectOption('#stage','2');}
    await page.selectOption('#tool',target==='profile'?'width':'move');await page.selectOption('#axis','x');
    await page.click('#frameSelected');await page.waitForTimeout(80);
    const before=await snapshot(),pose=await rendered(target),box=await page.locator('canvas').boundingBox();
    let point,dx=70,dy=0;
    if(target==='profile'){
      const handle=await page.evaluate(()=>workshopTest.profileHandles().find(handle=>handle.side===1));
      assert.ok(handle,'entry width handle is available');point=handle.screen;
      dx=(handle.stepScreen[0]-point[0])*box.width/2*50/handle.sample;
      dy=-(handle.stepScreen[1]-point[1])*box.height/2*50/handle.sample;
    }else point=await page.evaluate(target=>target==='object'?workshopTest.projectObject(0):workshopTest.projectStage(2),target);
    const x=box.x+(point[0]+1)*box.width/2,y=box.y+(1-point[1])*box.height/2;
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:4});
    await page.waitForFunction(()=>workshopTest.interaction().preview);
    await page.waitForFunction(({target,pose})=>JSON.stringify(target==='object'?workshopTest.objectPose(0):workshopTest.practicePreview().position)!==JSON.stringify(pose),{target,pose});
    const active=await interaction();assert.equal(active.drag.mode,'edit');assert.equal(active.drag.target,target==='object'?'object':'stage');assert.equal(active.drag.captured,true);
    assert.deepEqual(await snapshot(),before,'temporary '+target+' drag does not commit data or history');
    assert.notDeepEqual(await rendered(target),pose,'temporary '+target+' drag changes the actual rendered pose');
    return {target,before,pose,x:x+dx,y:y+dy,pointerId:active.drag.pointerId};
  }

  async function cancelled(action,label) {
    await page.waitForFunction(()=>!workshopTest.interaction().drag&&!workshopTest.interaction().preview);
    assert.deepEqual(await snapshot(),action.before,label+' preserves document, history and selection');
    assert.deepEqual(await rendered(action.target),action.pose,label+' restores rendered geometry or entry marker');
    await page.mouse.move(action.x+12,action.y+3,{steps:2});await page.mouse.up();await page.waitForTimeout(40);
    assert.deepEqual(await snapshot(),action.before,label+' cannot resume on a late move or release');
    cases.push(label);console.log('Workshop lifecycle:',label);
  }

  let action=await beginDrag('stage');
  await page.evaluate(id=>document.querySelector('canvas').releasePointerCapture(id),action.pointerId);
  await page.mouse.move(action.x+3,action.y,{steps:1});
  await cancelled(action,'native pointer capture loss');

  action=await beginDrag('profile');
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await cancelled(action,'controlled window blur during profile editing');

  action=await beginDrag('object');
  await page.evaluate(()=>{
    const descriptor=Object.getOwnPropertyDescriptor(document,'visibilityState');
    try{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});document.dispatchEvent(new Event('visibilitychange'));}
    finally{if(descriptor)Object.defineProperty(document,'visibilityState',descriptor);else delete document.visibilityState;}
  });
  await cancelled(action,'controlled hidden-page event during object editing');

  action=await beginDrag('stage');
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  await cancelled(action,'controlled pagehide before draft persistence');
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('websurf-workshop'))),action.before.document,'pagehide persists the committed course');

  action=await beginDrag('profile');await page.keyboard.press('Control+s');
  await cancelled(action,'Save shortcut during a profile preview');
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('websurf-workshop'))),action.before.document,'Save excludes the discarded profile preview');

  action=await beginDrag('stage');await page.locator('#practiceSpeed').focus();
  await cancelled(action,'native viewport focus loss to an inspector field');

  action=await beginDrag('stage');
  await page.evaluate(id=>document.querySelector('canvas').dispatchEvent(new PointerEvent('pointerup',{pointerId:id+100,buttons:0,bubbles:true})),action.pointerId);
  assert.equal((await interaction()).drag.pointerId,action.pointerId,'an unrelated pointer cannot commit or cancel the owner gesture');
  await page.mouse.up();await page.waitForFunction(()=>!workshopTest.interaction().drag);
  const committed=await snapshot();assert.notDeepEqual(committed.document,action.before.document,'ordinary release commits the movement');
  await page.click('#undo');assert.deepEqual((await snapshot()).document,action.before.document,'ordinary release remains exactly one undoable transaction');
  cases.push('pointer ownership and ordinary one-step commit');

  action=await beginDrag('stage');await page.keyboard.press('Delete');await page.mouse.up();
  assert.equal((await snapshot()).document.stages.length,action.before.document.stages.length-1,'Delete acts on the committed selection');
  assert.equal((await interaction()).preview,false,'Delete cannot leave an older preview active');
  await page.click('#undo');assert.deepEqual((await snapshot()).document,action.before.document,'one undo restores the deletion without reviving the discarded drag');
  cases.push('Delete during a drag cannot resurrect stale geometry');

  await page.selectOption('#stage','2');await page.selectOption('#tool','orbit');await page.click('#framePracticeEntry');await page.click('#save');
  const saved=await snapshot();await page.reload();await page.waitForFunction(()=>!!window.workshopTest);
  assert.deepEqual(await snapshot(),saved,'saved document, history and selection survive reload after interrupted gestures');
  assert.deepEqual(await interaction(),{drag:null,preview:false});
  assert.equal(await page.evaluate(()=>workshopTest.practicePreview().visible),true,'the restored selection has its exact entry marker');
  await page.screenshot({path:'artifacts/workshop-drag-lifecycle.png',fullPage:true});
  cases.push('clean save/reload after interruption');
  return {cases,eventBoundary:'Pointer drags, capture release, focus, keyboard, save and reload are real browser interactions. Window blur, hidden visibility and pagehide are controlled events; this does not claim native OS or BFCache acceptance.'};
}
