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

/** The latest chosen document owns the editor regardless of read completion order. */
export async function qualifyWorkshopImportOrdering(page,courses,getCourse) {
  const courseA=getCourse(0),courseB=getCourse(1),cases=[];
  const snapshot=()=>page.evaluate(()=>({document:workshopTest.document(),history:workshopTest.editorState().history,status:document.querySelector('#status').textContent}));
  await page.evaluate(()=>{
    const original=File.prototype.text,pending=new Map();
    window.__restoreWorkshopReads=()=>{File.prototype.text=original;delete window.__releaseWorkshopRead;delete window.__hasWorkshopRead;delete window.__restoreWorkshopReads;};
    window.__hasWorkshopRead=name=>pending.has(name);
    window.__releaseWorkshopRead=(name,fail=false)=>{
      const request=pending.get(name);if(!request)throw Error('No delayed file read: '+name);pending.delete(name);
      if(fail){request.reject(Error('Controlled older file-read failure'));return Promise.resolve();}
      return original.call(request.file).then(request.resolve,request.reject);
    };
    File.prototype.text=function(){
      if(!this.name.startsWith('held-'))return original.call(this);
      return new Promise((resolve,reject)=>pending.set(this.name,{file:this,resolve,reject}));
    };
  });
  async function choose(name,document){
    await page.setInputFiles('#import',{name,mimeType:'application/json',buffer:Buffer.from(typeof document==='string'?document:JSON.stringify(document))});
    if(name.startsWith('held-'))await page.waitForFunction(name=>window.__hasWorkshopRead(name),name);
    else if(typeof document!=='string')await page.waitForFunction(id=>workshopTest.document().id===id,document.id);
  }
  async function release(name,fail=false){
    await page.evaluate(async({name,fail})=>{await window.__releaseWorkshopRead(name,fail);await new Promise(requestAnimationFrame);},{name,fail});
  }
  try{
    await choose('held-older-success.json',courseA);await choose('newer-success.json',courseB);
    let accepted=await snapshot();await release('held-older-success.json');
    assert.deepEqual(await snapshot(),accepted,'a late older success cannot replace the newer course or add history');
    cases.push('latest successful import wins');

    await choose('held-older-error.json',courseB);await choose('newer-before-error.json',courseA);
    accepted=await snapshot();await release('held-older-error.json',true);
    assert.deepEqual(await snapshot(),accepted,'a superseded read error cannot replace the newer course status');
    cases.push('superseded read error is ignored');

    const beforeFailure=await snapshot();
    await choose('held-before-latest-failure.json',courseB);await choose('latest-invalid.json','{"version":99}');
    await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Import rejected:'));
    const rejected=await snapshot();assert.deepEqual(rejected.document,beforeFailure.document);assert.deepEqual(rejected.history,beforeFailure.history);
    await release('held-before-latest-failure.json');
    assert.deepEqual(await snapshot(),rejected,'a failed latest import preserves the current course and still supersedes the older read');
    cases.push('failed latest import preserves the current document');

    await choose('held-before-template.json',courseA);await page.selectOption('#template',String(courses.find(course=>course.id==='loom').index));
    accepted=await snapshot();await release('held-before-template.json');
    assert.equal(accepted.document.id,'loom');assert.deepEqual(await snapshot(),accepted,'an explicit template replacement invalidates pending reads');
    cases.push('template replacement invalidates pending reads');

    await choose('held-before-generation.json',courseA);
    const generator=page.locator('#generate').locator('xpath=ancestor::details[1]');
    if(!await generator.evaluate(panel=>panel.open))await generator.locator('summary').click();
    await page.fill('#seed','latest-import-replacement');await page.click('#generate');
    accepted=await snapshot();assert.notEqual(accepted.document.id,courseA.id);await release('held-before-generation.json');
    assert.deepEqual(await snapshot(),accepted,'a generated document invalidates pending reads');
    cases.push('generated document invalidates pending reads');
    console.log('Workshop import ordering:',cases.join('; '));
    return {passed:true,cases,scope:'Real file selections; File.text() success/error completion is deliberately controlled to exercise both ordering directions.'};
  }finally{await page.evaluate(()=>window.__restoreWorkshopReads?.());}
}
