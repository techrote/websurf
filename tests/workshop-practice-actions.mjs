import assert from 'node:assert/strict';

/** Exercise the actual edit → section practice → full draft return path. */
export async function qualifyWorkshopPractice(page,courses) {
  const template=courses.find(course=>course.id==='counterweight');
  const origin=new URL(page.url()).origin;
  await page.selectOption('#template',String(template.index));
  await page.selectOption('#stage','2');
  await page.selectOption('#cameraMode','Top');await page.click('#frameSelected');
  await page.locator('#stagePracticePanel summary').click();
  await page.selectOption('#practiceFace','-1');await page.fill('#practiceSpeed','3000');
  await page.click('#save');
  const before=await page.evaluate(()=>workshopTest.document());
  const originalX=before.stages[2][0];
  await page.fill('#f0',String(originalX+40));
  await page.click('#practiceSelected');
  assert.equal(new URL(page.url()).pathname,'/workshop.html','invalid practice settings cannot navigate');
  assert.match(await page.locator('#status').textContent(),/0.*2000/);
  assert.deepEqual(await page.evaluate(()=>workshopTest.document()),before,'invalid speed leaves pending geometry uncommitted');

  await page.fill('#practiceSpeed','900');
  const storedBefore=await page.evaluate(()=>localStorage.getItem('websurf-workshop'));
  await page.evaluate(()=>{
    window.practiceOriginalSetItem=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){if(key==='websurf-workshop')throw Error('Practice storage blocked');return window.practiceOriginalSetItem.call(this,key,value);};
  });
  try {
    await page.click('#practiceSelected');
    assert.equal(new URL(page.url()).pathname,'/workshop.html','a failed draft save cannot enter practice with stale geometry');
    assert.match(await page.locator('#status').textContent(),/Practice storage blocked/);
    assert.equal(await page.evaluate(()=>localStorage.getItem('websurf-workshop')),storedBefore,'failed save preserves the previous durable draft');
  } finally {
    await page.evaluate(()=>{Storage.prototype.setItem=window.practiceOriginalSetItem;delete window.practiceOriginalSetItem;});
  }
  const expected=await page.evaluate(()=>workshopTest.document());
  assert.equal(expected.stages[2][0],originalX+40,'the pending edit remains available after the failed save');
  const pbBefore=await page.evaluate(()=>localStorage.getItem('websurf-runs-v2'));
  await page.click('#save');await page.locator('#stagePracticePanel').scrollIntoViewIfNeeded();
  await page.screenshot({path:'artifacts/workshop-practice.png',fullPage:true});
  await page.click('#practiceSelected');
  await page.waitForURL(url=>url.pathname==='/index.html'&&url.searchParams.has('practiceStage'));
  const url=new URL(page.url());
  assert.equal(url.searchParams.get('workshop'),'1');
  assert.equal(url.searchParams.get('practiceStage'),'2');
  assert.equal(url.searchParams.get('practiceSide'),'-1');
  assert.equal(url.searchParams.get('practiceSpeed'),'900');
  await page.waitForFunction(()=>window.__websurfRendered?.calls>0&&document.querySelector('#caption-name').textContent.includes('Stage 3'));
  assert.match(await page.locator('#course-caption .eyebrow').textContent(),/PRACTICE.*ASSISTED/);
  assert.equal(await page.locator('#time').textContent(),'0.000');
  assert.equal(await page.evaluate(()=>document.pointerLockElement===null),true,'practice handoff waits for an explicit play gesture');
  assert.equal(await page.locator('#menu').isVisible(),true);
  assert.equal(await page.locator('#practice-stage').inputValue(),'2');
  assert.equal(await page.locator('#practice-face').inputValue(),'-1');
  assert.equal(Number(await page.locator('#practice-speed').inputValue()),900);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('websurf-workshop'))),expected,'practice never overwrites the full draft');
  await page.waitForTimeout(120);
  assert.equal(await page.locator('#time').textContent(),'0.000','the idle practice launch does not advance simulation');
  assert.equal(await page.evaluate(()=>localStorage.getItem('websurf-runs-v2')),pbBefore,'opening practice does not alter PBs');
  await page.click('#edit-course');
  await page.waitForURL('**/workshop.html');await page.waitForFunction(()=>document.querySelector('#stage')?.options.length>0);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('websurf-workshop'))),expected,'Edit this course from practice retains the complete original draft');
  assert.equal(await page.locator('#stage').inputValue(),'2');
  assert.equal(await page.locator('#cameraMode').inputValue(),'Top');
  assert.equal(await page.locator('#practiceFace').inputValue(),'-1');
  assert.equal(Number(await page.locator('#practiceSpeed').inputValue()),900);
  assert.equal(await page.locator('#stagePracticePanel').evaluate(panel=>panel.open),true);
  assert.equal(Number(await page.locator('#f0').inputValue()),originalX+40);
  await page.click('#practiceSelected');
  await page.waitForURL(url=>url.pathname==='/index.html'&&url.searchParams.has('practiceStage'));
  await page.waitForFunction(()=>window.__websurfRendered?.calls>0&&document.querySelector('#caption-name').textContent.includes('Stage 3'));
  if(!await page.locator('#practice-options').evaluate(panel=>panel.open))await page.locator('#practice-options summary').click();
  await page.click('#return-course');
  assert.equal(await page.locator('#caption-name').textContent(),expected.name);
  assert.equal(await page.locator('#time').textContent(),'0.000');
  assert.doesNotMatch(await page.locator('#course-caption .eyebrow').textContent(),/PRACTICE/);
  assert.equal(new URL(page.url()).searchParams.has('practiceStage'),false,'returning to the full course clears the one-shot practice query');
  await page.click('#workshop-link');
  await page.waitForURL('**/workshop.html');await page.waitForFunction(()=>document.querySelector('#stage')?.options.length>0);
  await page.click('#undo');assert.equal(Number(await page.locator('#f0').inputValue()),originalX,'the pre-practice edit remains one undo operation');

  await page.goto(origin+'/workshop.html?test=1');await page.waitForFunction(()=>!!window.workshopTest);
  const durable=await page.evaluate(()=>localStorage.getItem('websurf-workshop'));
  const invalidQueries=[
    ['empty stage','practiceStage=&practiceSide=1&practiceSpeed=900'],
    ['missing face','practiceStage=2&practiceSpeed=900'],
    ['duplicate speed','practiceStage=2&practiceSide=1&practiceSpeed=900&practiceSpeed=800'],
    ['nonfinite speed','practiceStage=2&practiceSide=1&practiceSpeed=NaN'],
    ['missing stage reference','practiceStage=999&practiceSide=1&practiceSpeed=900'],
    ['speed outside bounds','practiceStage=2&practiceSide=1&practiceSpeed=2001'],
    ['invalid face','practiceStage=2&practiceSide=0&practiceSpeed=900'],
  ];
  for(const [label,query] of invalidQueries) {
    await page.goto(origin+'/index.html?workshop=1&'+query);
    await page.waitForFunction(()=>window.__websurfRendered?.calls>0&&document.querySelector('#notice').textContent.includes('Section practice unavailable'));
    assert.equal(await page.locator('#caption-name').textContent(),expected.name,label+' falls back to the full course');
    assert.equal(await page.locator('#time').textContent(),'0.000',label+' remains idle');
    assert.equal(await page.evaluate(()=>localStorage.getItem('websurf-workshop')),durable,label+' preserves the original durable draft');
    assert.equal(await page.evaluate(()=>localStorage.getItem('websurf-runs-v2')),pbBefore,label+' preserves PB storage');
    assert.ok(['practiceStage','practiceSide','practiceSpeed'].every(key=>!new URL(page.url()).searchParams.has(key)),label+' clears the rejected one-shot request');
  }
  await page.goto(origin+'/workshop.html?test=1');await page.waitForFunction(()=>!!window.workshopTest);
  assert.equal(await page.locator('#stage').inputValue(),'2','rejected requests preserve the saved editor selection');
  assert.equal(Number(await page.locator('#f0').inputValue()),originalX,'rejected requests preserve the full source geometry');
  console.log('Selected-stage practice: validated handoff, idle assisted entry, durable original draft, both edit returns, restored history and seven malformed-query fallbacks');
}
