import assert from 'node:assert/strict';

const near=(actual,expected,label)=>actual.forEach((value,i)=>assert.ok(Math.abs(value-expected[i])<1e-8,label+' axis '+i));

/** Exact entry visualization through real framing, face and geometry controls. */
export async function qualifyWorkshopEntryPreview(page,courses) {
  await page.selectOption('#template',String(courses.find(course=>course.id==='loom').index));
  await page.selectOption('#stage','2');await page.selectOption('#cameraMode','Top');await page.selectOption('#tool','orbit');
  await page.locator('#stagePracticePanel summary').click();
  await page.waitForFunction(()=>workshopTest.practicePreview().visible);
  const snapshot=()=>page.evaluate(()=>({document:workshopTest.document(),history:workshopTest.editorState().history}));
  const preview=()=>page.evaluate(()=>workshopTest.practicePreview());
  async function matchesPractice(side) {
    const actual=await preview();assert.equal(actual.visible,true);
    const expected=await page.evaluate(async side=>{
      const {makeStagePractice}=await import('./stage-practice.mjs');
      const course=makeStagePractice(workshopTest.document(),{stage:2,side,speed:900});
      const angle=course.yaw*Math.PI/180;
      return {position:course.spawn,yaw:course.yaw,facing:[-Math.sin(angle),0,-Math.cos(angle)]};
    },side);
    assert.deepEqual(actual.position,expected.position);assert.equal(actual.yaw,expected.yaw);
    near(actual.worldPosition,expected.position,'rendered entry');near(actual.worldFacing,expected.facing,'rendered facing');
    near(actual.worldFootpoint,actual.footpoint,'rendered footpoint');
    return actual;
  }
  const baseline=await snapshot(),left=await matchesPractice(1);
  await page.locator('#practiceFace').focus();await page.keyboard.press('ArrowDown');
  assert.equal(await page.locator('#practiceFace').inputValue(),'-1','native keyboard selection chooses the other entry face');
  const right=await matchesPractice(-1);
  assert.notDeepEqual(left.position,right.position,'changing face moves the entry across the actual stage');
  const initialSpeed=Number(await page.locator('#practiceSpeed').inputValue());
  await page.locator('#practiceSpeed').focus();await page.keyboard.press('ArrowUp');await page.keyboard.press('r');
  assert.equal(Number(await page.locator('#practiceSpeed').inputValue()),initialSpeed+10);
  assert.equal(await page.locator('#tool').inputValue(),'orbit','typing in a practice field cannot switch the spatial tool');
  await page.locator('#framePracticeEntry').focus();await page.keyboard.press('Enter');await page.waitForTimeout(100);
  let framed=await preview();assert.ok(Math.abs(framed.screen[0])<1e-7&&Math.abs(framed.screen[1])<1e-7,'Frame entry centers the exact practice position');
  assert.deepEqual(await snapshot(),baseline,'face choice and framing do not change geometry or undo history');

  await page.selectOption('#tool','move');await page.selectOption('#axis','x');await page.click('#frameSelected');await page.waitForTimeout(100);
  async function dragStage(cancel) {
    const box=await page.locator('canvas').boundingBox(),point=await page.evaluate(()=>workshopTest.projectStage(2));
    const x=box.x+(point[0]+1)*box.width/2,y=box.y+(1-point[1])*box.height/2;
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+70,y,{steps:4});
    const during=await preview();assert.notDeepEqual(during.position,right.position,'entry follows the actual spatial transform preview');
    assert.deepEqual((await snapshot()).document,baseline.document,'drag preview remains uncommitted');
    if(cancel)await page.keyboard.press('Escape');
    await page.mouse.up();await page.waitForTimeout(60);
  }
  await dragStage(true);assert.deepEqual(await snapshot(),baseline,'cancelled movement leaves document and history untouched');await matchesPractice(-1);
  await dragStage(false);
  const translated=await snapshot(),delta=translated.document.stages[2][0]-baseline.document.stages[2][0];assert.notEqual(delta,0);
  const moved=await matchesPractice(-1);near(moved.position,right.position.map((value,i)=>value+(i===0?delta:0)),'committed entry translation');
  await page.click('#undo');assert.deepEqual((await snapshot()).document,baseline.document,'one undo restores the entire stage movement');await matchesPractice(-1);

  await page.selectOption('#tool','width');await page.click('#frameSelected');await page.waitForTimeout(100);
  const box=await page.locator('canvas').boundingBox(),handle=await page.evaluate(()=>workshopTest.profileHandles().find(handle=>handle.side===1));
  assert.ok(handle,'actual entry-width handle exists');
  const x=box.x+(handle.screen[0]+1)*box.width/2,y=box.y+(1-handle.screen[1])*box.height/2;
  const dx=(handle.stepScreen[0]-handle.screen[0])*box.width/2*50/handle.sample,dy=-(handle.stepScreen[1]-handle.screen[1])*box.height/2*50/handle.sample;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:4});await page.mouse.up();
  assert.equal((await snapshot()).document.stages[2][5],baseline.document.stages[2][5]+50,'direct profile drag edits the entry width');
  const widened=await matchesPractice(-1);assert.notDeepEqual(widened.position,right.position,'entry follows the changed cross section');
  await page.click('#undo');assert.deepEqual((await snapshot()).document,baseline.document);await matchesPractice(-1);

  await page.selectOption('#tool','orbit');await page.selectOption('#cameraMode','Orbit');await page.click('#framePracticeEntry');await page.waitForTimeout(100);
  framed=await preview();assert.ok(Math.abs(framed.screen[0])<1e-7&&Math.abs(framed.screen[1])<1e-7,'entry framing also centers a perspective view');
  const afterEdits=await snapshot(),geometryIds=framed.geometryIds;
  await page.screenshot({path:'artifacts/workshop-entry-preview.png',fullPage:true});
  await page.setViewportSize({width:980,height:720});await page.locator('#stagePracticePanel').scrollIntoViewIfNeeded();
  await page.click('#framePracticeEntry');await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'compact entry controls do not introduce horizontal overflow');
  for(const id of ['practiceSelected','framePracticeEntry']){
    const bounds=await page.locator('#'+id).boundingBox(),panel=await page.locator('.inspector').boundingBox();
    assert.ok(bounds.x>=panel.x&&bounds.x+bounds.width<=panel.x+panel.width,'compact '+id+' label stays inside the inspector');
  }
  await page.screenshot({path:'artifacts/workshop-entry-preview-compact.png',fullPage:true});
  await page.setViewportSize({width:1280,height:800});await page.waitForTimeout(100);
  await page.click('#objectTab');assert.equal((await preview()).visible,false,'object authoring hides the unrelated practice marker');
  await page.click('#stageTab');await matchesPractice(-1);
  await page.locator('#stagePracticePanel summary').focus();await page.keyboard.press('Space');await page.waitForTimeout(60);assert.equal((await preview()).visible,false);
  await page.keyboard.press('Space');await page.waitForTimeout(60);await matchesPractice(-1);
  assert.deepEqual((await preview()).geometryIds,geometryIds,'toggling and reframing reuse the bounded marker geometry');
  assert.deepEqual(await snapshot(),afterEdits,'preview visibility and camera controls add no editing transactions');
  console.log('Practice entry preview: exact pose, keyboard controls, Top/Orbit framing, real transform/profile drags, cancel/undo, compact labels and bounded geometry reuse');
}
