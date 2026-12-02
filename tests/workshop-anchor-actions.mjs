import assert from 'node:assert/strict';

/** Real inspector, pointer and persistence interactions in the existing browser. */
export async function qualifyWorkshopAnchors(page,courses) {
  const template=courses.find(course=>course.id==='counterweight');
  await page.selectOption('#template',String(template.index));
  await page.click('#objectTab');await page.selectOption('#object','0');
  await page.locator('#anchorPanel summary').click();
  await page.selectOption('#anchorStage','1');await page.selectOption('#anchorSide','-1');
  for(const [id,value] of [['anchorT','.6'],['anchorAcross','.8'],['anchorHeight','250'],['anchorYaw','15']])await page.fill('#'+id,value);
  await page.click('#anchorApply');
  const document=()=>page.evaluate(()=>workshopTest.document());
  const compiledObject=()=>page.evaluate(async()=>{const d=workshopTest.document(),{compileScene}=await import('./scene-compiler.mjs');return compileScene(d.stages,d.theme,d.objects,d).objects.find(object=>object.id==='object:counterweight-slide');});
  assert.deepEqual((await document()).objects[0].anchor,{stage:1,t:.6,side:-1,across:.8,height:250,yawOffset:15});
  for(const key of ['x','y','z','yaw'])assert.equal(await page.locator('#o-'+key).evaluate(input=>input.readOnly),true,'attached world coordinate is visibly read-only');
  const firstPose=await compiledObject();
  for(const [index,key] of ['x','y','z'].entries())assert.equal(Number(await page.locator('#o-'+key).inputValue()),firstPose.pos[index]);
  await page.fill('#anchorT','.64');await page.keyboard.press('Control+s');
  assert.equal((await document()).objects[0].anchor.t,.64,'Ctrl+S applies a focused attachment field');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('websurf-workshop')).objects[0].anchor.t),.64);
  const afterSave=await document();await page.keyboard.press('Control+s');assert.match(await page.locator('#status').textContent(),/Saved locally/);assert.deepEqual(await document(),afterSave,'repeated Save uses refreshed resolved fields and makes no extra edit');

  await page.click('#stageTab');await page.selectOption('#stage','1');
  const parent=(await document()).stages[1];
  await page.fill('#f1',String(parent[1]+180));await page.fill('#f3',String(parent[3]+15));await page.click('#apply');
  const moved=await compiledObject();assert.notDeepEqual(moved.pos,firstPose.pos,'parent edits move attached machinery');assert.deepEqual(moved.motion,firstPose.motion,'world motion axes remain explicit');
  await page.click('#objectTab');await page.selectOption('#object','0');await page.selectOption('#cameraMode','Orbit');await page.click('#frameSelected');
  await page.selectOption('#tool','move');assert.match(await page.locator('#status').textContent(),/Detach before/);
  await page.waitForTimeout(120);
  const beforeDrag=await document(),box=await page.locator('canvas').boundingBox(),projected=await page.evaluate(()=>workshopTest.projectObject(0));
  const x=box.x+(projected[0]+1)*box.width/2,y=box.y+(1-projected[1])*box.height/2;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+50,y+12,{steps:4});await page.mouse.up();
  assert.deepEqual(await document(),beforeDrag,'world drag cannot silently edit an attached object');assert.match(await page.locator('#status').textContent(),/Detach before/);
  await page.evaluate(()=>document.querySelector('#o-x').value=Number(document.querySelector('#o-x').value)+25);await page.click('#objectApply');
  assert.match(await page.locator('#status').textContent(),/Detach/);assert.deepEqual(await document(),beforeDrag,'world field changes are rejected instead of ignored');
  await page.selectOption('#object','0');
  await page.selectOption('#tool','orbit');await page.click('#anchorApply');await page.locator('#anchorPanel').scrollIntoViewIfNeeded();
  await page.mouse.move(x,y);await page.mouse.wheel(0,650);await page.waitForTimeout(120);
  await page.screenshot({path:'artifacts/workshop-anchors.png',fullPage:true});
  const beforeDetach=await compiledObject();await page.click('#anchorDetach');
  assert.equal((await document()).objects[0].anchor,undefined);assert.deepEqual(await compiledObject(),beforeDetach,'detach keeps the exact collider and motion');
  assert.equal(await page.locator('#o-x').evaluate(input=>input.readOnly),false);await page.click('#undo');assert.ok((await document()).objects[0].anchor);

  await page.click('#copySelection');assert.match(await page.locator('#status').textContent(),/object-only copies are detached/);
  const count=(await document()).objects.length;await page.click('#pasteSelection');
  assert.equal((await document()).objects.length,count+1);assert.equal((await document()).objects.at(-1).anchor,undefined);assert.ok((await document()).objects[0].anchor);
  assert.match(await page.locator('#status').textContent(),/independent world placement/);await page.click('#undo');
  await page.click('#stageTab');await page.selectOption('#stage','1');await page.click('#copySelection');
  assert.match(await page.locator('#status').textContent(),/attachment\(s\) travel with their copied stages/);
  const stageCount=(await document()).stages.length;await page.click('#pasteSelection');
  assert.equal((await document()).stages.length,stageCount+1);assert.equal((await document()).objects.at(-1).anchor.stage,stageCount);await page.click('#undo');
  await page.selectOption('#stage','1');const beforeDelete=await compiledObject();await page.click('#remove');
  assert.equal((await document()).objects[0].anchor,undefined);assert.deepEqual(await compiledObject(),beforeDelete,'deleting the parent detaches without moving its machinery');
  assert.match(await page.locator('#status').textContent(),/detached at their current world poses/);await page.click('#undo');

  const beforeInvalid=await document(),invalid=structuredClone(beforeInvalid);invalid.objects[0].anchor.stage=63;
  await page.setInputFiles('#import',{name:'invalid-anchor.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(invalid))});
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Import rejected'));
  assert.match(await page.locator('#status').textContent(),/missing stage/);assert.deepEqual(await document(),beforeInvalid,'invalid attachment import is atomic');
  await page.click('#objectTab');await page.selectOption('#object','0');await page.click('#save');
  const saved=await document();await page.reload();await page.waitForFunction(()=>!!window.workshopTest);assert.deepEqual(await document(),saved);
  assert.equal(await page.locator('#o-x').evaluate(input=>input.readOnly),true,'reload restores attached inspector state');
  await page.click('#play');await page.waitForURL('**/index.html?workshop=1');
  await page.waitForFunction(()=>window.__websurfRendered?.calls>0&&window.__websurfRendered?.triangles>0);
  assert.equal(await page.locator('#course').inputValue(),'custom');
  await page.click('#workshop-link');await page.waitForURL('**/workshop.html');
  await page.waitForFunction(()=>document.querySelector('#object')?.options.length>0);
  assert.equal(await page.locator('#o-x').evaluate(input=>input.readOnly),true,'game return preserves attachment controls');
  assert.equal(await page.locator('#anchorStage').inputValue(),'1');assert.equal(Number(await page.locator('#anchorT').inputValue()),.64);
  await page.goto('http://127.0.0.1:4185/workshop.html?test=1');await page.waitForFunction(()=>!!window.workshopTest);assert.deepEqual(await document(),saved,'play return preserves the entire editable document');
  assert.equal(await page.locator('#generateBranch').isChecked(),false,'research alternate is opt-in');
  await page.getByText('Generation & mutation',{exact:true}).click();await page.fill('#seed','river-1');await page.fill('#generateCount','6');await page.click('#generate');
  assert.equal((await document()).mode,'standard');assert.equal((await document()).generator.version,3);assert.equal((await document()).design.routes.length,1);
  await page.check('#generateBranch');await page.click('#generate');assert.equal((await document()).mode,'lab');assert.match(await page.locator('#status').textContent(),/not qualified across supported rates/);
  await page.fill('#generateCount','4');await page.click('#generate');assert.equal((await document()).mode,'standard','a short line without a generated skip stays standard');await page.uncheck('#generateBranch');
  console.log('Stage attachments: inspector, blocked world drag, copy remapping, delete/detach, invalid import and play-return validated');
}
