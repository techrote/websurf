import assert from 'node:assert/strict';

/** A real file-input import completes after the user starts a different edit. */
export async function qualifyWorkshopImportRace(page,courses,getCourse) {
  await page.selectOption('#template',String(courses.find(course=>course.id==='loom').index));
  await page.selectOption('#stage','2');await page.selectOption('#cameraMode','Top');
  await page.selectOption('#tool','move');await page.selectOption('#axis','x');await page.click('#frameSelected');
  const before=await page.evaluate(()=>workshopTest.document()),incoming=getCourse(0);
  await page.evaluate(()=>{
    const original=File.prototype.text;
    window.__releaseWorkshopImport=null;
    window.__restoreWorkshopFileText=()=>{File.prototype.text=original;delete window.__releaseWorkshopImport;delete window.__restoreWorkshopFileText;};
    File.prototype.text=function(){
      if(this.name!=='delayed-course.json')return original.call(this);
      return new Promise((resolve,reject)=>{window.__releaseWorkshopImport=()=>original.call(this).then(resolve,reject);});
    };
  });
  try{
    await page.setInputFiles('#import',{name:'delayed-course.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(incoming))});
    await page.waitForFunction(()=>typeof window.__releaseWorkshopImport==='function');
    const box=await page.locator('canvas').boundingBox(),point=await page.evaluate(()=>workshopTest.projectStage(2));
    const x=box.x+(point[0]+1)*box.width/2,y=box.y+(1-point[1])*box.height/2;
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+70,y,{steps:4});
    await page.waitForFunction(()=>workshopTest.interaction().preview);
    assert.deepEqual(await page.evaluate(()=>workshopTest.document()),before,'the delayed import has not changed the source while reading');
    await page.evaluate(()=>window.__releaseWorkshopImport());
    await page.waitForFunction(id=>workshopTest.document().id===id,incoming.id);
    assert.deepEqual(await page.evaluate(()=>workshopTest.interaction()),{drag:null,preview:false},'document replacement ends the old edit gesture');
    assert.deepEqual(await page.evaluate(()=>workshopTest.document()),incoming,'the newly imported course is the actual document');
    assert.deepEqual(await page.evaluate(()=>workshopTest.stats().selectedStages),[0],'the imported course selects its own first stage');
    assert.deepEqual(await page.evaluate(()=>workshopTest.stats().selectedObjects),[],'the imported course cannot inherit stale object selection');
    assert.equal(await page.evaluate(()=>workshopTest.practicePreview().visible),false,'the previous course entry marker does not survive replacement');
    await page.mouse.move(x+90,y+5,{steps:2});await page.mouse.up();
    assert.deepEqual(await page.evaluate(()=>workshopTest.document()),incoming,'late pointer events cannot restore the old course preview');
    await page.click('#save');await page.reload();await page.waitForFunction(()=>!!window.workshopTest);
    assert.deepEqual(await page.evaluate(()=>workshopTest.document()),incoming,'only the incoming course is saved and restored');
    await page.click('#undo');assert.deepEqual(await page.evaluate(()=>workshopTest.document()),before,'one undo restores the pre-import course, without the discarded movement');
    console.log('Workshop delayed import: document replacement cancels a newer temporary drag, late events cannot revive it, and import remains one undo step.');
    return {passed:true,scope:'The File input and spatial drag are real interactions. File.text() is deliberately held until a drag preview exists, then released.'};
  }finally{
    await page.mouse.up();
    await page.evaluate(()=>window.__restoreWorkshopFileText?.());
  }
}
