import assert from 'node:assert/strict';
import {getCourse} from '../courses.mjs';
import {newObject} from '../scene-objects.mjs';

const close=(a,b,label)=>assert.ok(Math.abs(a-b)<.001,label+': '+a+' / '+b);

export async function qualifyWorkshopPicking(page,courses) {
  await page.selectOption('#template',String(courses.find(course=>course.id==='counterweight').index));
  await page.selectOption('#stage','0');await page.selectOption('#cameraMode','Top');await page.click('#frameSelected');
  await page.click('#objectTab');await page.selectOption('#object','0');
  await page.locator('#anchorPanel').evaluate(panel=>panel.open=true);
  await page.fill('#anchorHeight','250');await page.fill('#anchorYaw','15');
  const document=()=>page.evaluate(()=>workshopTest.document()),state=()=>page.evaluate(()=>workshopTest.attachmentPick());
  async function pointerAtSurface(stage,side,t,across){
    const box=await page.locator('canvas').boundingBox(),p=await page.evaluate(args=>workshopTest.projectSurface(...args),[stage,side,t,across]);
    const point={x:box.x+(p[0]+1)*box.width/2,y:box.y+(1-p[1])*box.height/2};await page.mouse.move(point.x,point.y);return point;
  }
  const before=await document();await page.click('#anchorPick');await page.waitForTimeout(80);
  const point=await pointerAtSurface(0,1,.6,.55);await page.waitForFunction(()=>workshopTest.attachmentPick().valid);
  const preview=await state();assert.equal(preview.anchor.stage,0);assert.equal(preview.anchor.side,1);close(preview.anchor.t,.6,'picked longitudinal coordinate');close(preview.anchor.across,.55,'picked cross-section coordinate');
  assert.equal(preview.anchor.height,250);assert.equal(preview.anchor.yawOffset,15);assert.deepEqual(await document(),before,'hover preview leaves document and history unchanged');
  const pose=await page.evaluate(async()=>{const pick=workshopTest.attachmentPick(),{sampleMotion}=await import('./simulation.mjs'),object=workshopTest.document().objects[0];return sampleMotion({pos:pick.position,pivot:pick.position,motion:object.motion},0);});
  preview.ghostPosition.forEach((value,i)=>close(value,preview.position[i]+pose.offset[i],'preview follows authored motion phase'));
  await page.screenshot({path:'artifacts/workshop-surface-pick.png',fullPage:true});
  await page.mouse.click(point.x,point.y);assert.equal((await state()).active,false);
  const placed=await document();assert.equal(placed.objects[0].anchor.stage,0);assert.deepEqual(placed.objects[0].motion,before.objects[0].motion,'placement preserves motion descriptor');
  assert.match(await page.locator('#status').textContent(),/Height, yaw offset and motion are preserved/);
  await page.click('#undo');assert.deepEqual(await document(),before,'one undo restores the complete pre-pick document');
  await page.click('#redo');assert.deepEqual(await document(),placed,'one redo restores the picked placement');

  await page.click('#anchorPick');await pointerAtSurface(0,-1,.4,.45);await page.waitForFunction(()=>workshopTest.attachmentPick().valid);
  await page.keyboard.press('Escape');assert.equal((await state()).active,false);assert.deepEqual(await document(),placed,'Escape discards the preview');
  await page.click('#anchorPick');await page.selectOption('#cameraMode','Front');assert.equal((await state()).active,false);assert.deepEqual(await document(),placed,'camera navigation cancels cleanly');
  await page.selectOption('#cameraMode','Top');await page.click('#anchorPick');await page.selectOption('#tool','move');assert.equal((await state()).active,false);assert.deepEqual(await document(),placed,'tool navigation cancels cleanly');
  await page.selectOption('#tool','orbit');await page.waitForTimeout(80);

  const box=await page.locator('canvas').boundingBox(),objectPoint=await page.evaluate(()=>workshopTest.projectObject(0));
  const ox=box.x+(objectPoint[0]+1)*box.width/2,oy=box.y+(1-objectPoint[1])*box.height/2;
  await page.click('#anchorPick');await page.mouse.move(ox,oy);await page.mouse.click(ox,oy);
  assert.equal((await state()).active,true);assert.equal((await state()).valid,false);assert.deepEqual(await document(),placed,'foreground object blocks the stage behind it');
  assert.match(await page.locator('#status').textContent(),/stage face/);await page.keyboard.press('Escape');
  await page.check('#cut');await page.click('#anchorPick');await page.mouse.move(ox,oy);await page.waitForFunction(()=>workshopTest.attachmentPick().valid);
  assert.equal((await state()).anchor.stage,0,'hidden wall is excluded from the picking ray');await page.keyboard.press('Escape');await page.uncheck('#cut');

  // Shared regions use depth-tested mesh correspondence, even when the editor's
  // previous parent field refers to the lower stage at exactly the same X/Z.
  const shared=getCourse('loom');shared.id='pick-shared-region';shared.name='Picking shared-region specimen';shared.stages=shared.stages.slice(0,2);shared.stageProperties=shared.stageProperties.slice(0,2);
  shared.stages[1]=structuredClone(shared.stages[0]);shared.stages[1][1]+=750;shared.stages[0][7]=[1];shared.stages[1][7]=[];shared.stageProperties[1]=structuredClone(shared.stageProperties[0]);
  shared.objects=[{...newObject('booster'),id:'pick-target',x:2500,y:4000,z:0}];delete shared.spawn;delete shared.yaw;
  await page.setInputFiles('#import',{name:'shared-region.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(shared))});
  await page.waitForFunction(()=>document.querySelector('#courseName').value==='Picking shared-region specimen');
  await page.selectOption('#cameraMode','Top');await page.click('#frameSelected');await page.click('#objectTab');await page.selectOption('#object','0');
  await page.locator('#anchorPanel').evaluate(panel=>panel.open=true);await page.click('#anchorPick');
  const sharedPoint=await pointerAtSurface(0,1,.5,.45);await page.waitForFunction(()=>workshopTest.attachmentPick().valid);
  assert.equal((await state()).anchor.stage,1,'upper visible stage wins over a coincident lower stage');await page.mouse.click(sharedPoint.x,sharedPoint.y);
  assert.equal((await document()).objects[0].anchor.stage,1);
  console.log('Surface picking: actual pointer placement, phase-correct ghost, one-step history, cancellation, occlusion and shared-region face identity validated');
}
