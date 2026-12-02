import test from 'node:test';
import assert from 'node:assert/strict';
import {WORLD_THEMES,CANYON_ENVIRONMENTS,getWorldTheme,makeDistantLandmarks,signalGlyph,signalGateCorners,signalLabelPresentation} from './world-presentation.mjs';
const bounds={min:[-2000,-3200,-15000],max:[2400,4000,100]};
test('theme scenery is deterministic, bounded, finite and outside the route bounds',()=>{
  assert.equal(WORLD_THEMES.length,6);assert.equal(getWorldTheme(99),WORLD_THEMES[0]);
  for(let theme=0;theme<6;theme++){
    const pieces=makeDistantLandmarks(bounds,theme);assert.ok(pieces.length>0&&pieces.length<=24);
    assert.deepEqual(pieces,makeDistantLandmarks(bounds,theme));
    for(const item of pieces){assert.ok([...item.position,...item.size,item.yaw].every(Number.isFinite));assert.ok(item.size.every(n=>n>0));assert.ok(item.position[0]<bounds.min[0]||item.position[0]>bounds.max[0]);}
  }
  assert.deepEqual(makeDistantLandmarks(bounds,3,{legacy:true}),[],'original reference courses retain their sparse backdrop');
  assert.throws(()=>makeDistantLandmarks({min:[NaN,0,0],max:[1,1,1]}),/Finite/);
});
test('glass scenery uses pointed vertical forms without flat recovery-like shelves',()=>{
  for(const piece of makeDistantLandmarks(bounds,1)){
    assert.equal(piece.shape,'pillar');assert.equal(piece.taper,0);assert.ok(piece.size[1]>piece.size[0]*3);
  }
});
test('gate labels stay bounded and fade before crossing the near plane or viewport edge',()=>{
  for(const viewportWidth of [390,960,1440])for(const depth of [61,80,200,1000,10000]){
    const p=signalLabelPresentation({depth,viewportWidth,viewportHeight:900});
    assert.ok(p.pixelWidth<=220);assert.ok(p.pixelWidth<=viewportWidth*.24);assert.ok(p.pixelHeight<=42);assert.ok(p.opacity>=0&&p.opacity<=1);
  }
  assert.equal(signalLabelPresentation({depth:50,viewportWidth:1440,viewportHeight:900}).visible,false);
  assert.equal(signalLabelPresentation({depth:400,ndcY:.98,viewportWidth:1440,viewportHeight:900}).visible,false);
  assert.equal(signalLabelPresentation({depth:400,ndcX:1,viewportWidth:1440,viewportHeight:900}).visible,false);
  assert.equal(signalLabelPresentation({depth:1200,viewportWidth:1440,viewportHeight:900}).visible,true);
  assert.equal(signalLabelPresentation({depth:NaN,viewportWidth:1440,viewportHeight:900}).visible,false);
});
test('signal glyphs use bounded distinct shapes and follow the rendered box yaw',()=>{
  const signatures=new Set();
  for(const kind of ['teleport','finish','checkpoint','split','booster','gravity','void']){
    const object={kind,pos:[100,200,-300],size:[600,400,150],yaw:0},base=signalGlyph(object),rotated=signalGlyph({...object,yaw:90});
    assert.ok(base.length>0&&base.length%6===0&&base.length<=144);assert.ok(base.every(Number.isFinite));signatures.add(JSON.stringify(base));
    for(let i=0;i<base.length;i+=3){assert.ok(Math.abs(rotated[i]-(100+(base[i+2]+300)))<1e-9);assert.ok(Math.abs(rotated[i+2]-(-300-(base[i]-100)))<1e-9);}
    const local=signalGlyph(object,object.pos);for(let i=0;i<local.length;i++)assert.ok(Math.abs(local[i]-(base[i]-object.pos[i%3]))<1e-9);
  }
  assert.equal(signatures.size,7);assert.deepEqual(signalGlyph({kind:'wall',pos:[0,0,0],size:[10,10,10]}),[]);
});

test('checkpoint and split cues preserve entrance bounds without full-height or depth lines',()=>{
  for(const kind of ['checkpoint','split'])for(const yaw of [0,37,90,-135]){
    const object={kind,pos:[140,280,-360],size:[1200,700,90],yaw},original=structuredClone(object),pivot=[30,60,-90];
    const segments=signalGateCorners(object,pivot),angle=yaw*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle),local=[];
    assert.equal(segments.length,48);assert.ok(segments.every(Number.isFinite));
    for(let i=0;i<segments.length;i+=3){
      const x=segments[i]+pivot[0]-object.pos[0],y=segments[i+1]+pivot[1]-object.pos[1],z=segments[i+2]+pivot[2]-object.pos[2];
      local.push([x*c-z*s,y,x*s+z*c]);
    }
    let length=0;
    for(let i=0;i<local.length;i+=2){
      const a=local[i],b=local[i+1],span=Math.hypot(...a.map((n,j)=>n-b[j]));length+=span;
      assert.ok(span>0&&span<=80.000001,'a nearby corner cannot form a tall screen-spanning cage edge');
      for(const p of [a,b]){assert.ok(Math.abs(p[2]-45.7)<1e-9);assert.ok(Math.abs(p[0])<=600.000001);assert.ok(Math.abs(p[1])<=350.000001);}
      assert.ok(Math.abs(Math.abs(a[0])-600)<1e-9);assert.ok(Math.abs(Math.abs(a[1])-350)<1e-9);
    }
    assert.ok(length<(1200+700+90)*4*.25,'the extent cue occupies a small fraction of the old cage');
    const glyph=signalGlyph(object),glyphY=[];for(let i=1;i<glyph.length;i+=3){glyphY.push(glyph[i]);assert.ok(glyph[i]>object.pos[1]&&glyph[i]<object.pos[1]+350,'the shape remains above the buried center of a broad ramp gate');}
    assert.ok(Math.max(...glyphY)-Math.min(...glyphY)<60,'a readable glyph remains small even on enormous envelopes');
    assert.deepEqual(object,original,'presentation never changes authored trigger position, size or orientation');
  }
  assert.deepEqual(signalGateCorners({kind:'finish',pos:[0,0,0],size:[100,100,100]}),[],'finish retains its full distinct treatment');
  assert.deepEqual(signalGateCorners({kind:'split',pos:[0,0,0],size:[100,-1,100]}),[]);
});

test('canyon skies and mesa silhouettes are bounded, deterministic and outside physical X bounds',()=>{
  for(const [environment,theme] of Object.entries(CANYON_ENVIRONMENTS)){
    assert.equal(getWorldTheme(0,environment),theme);
    const rows=makeDistantLandmarks(bounds,0,{environment});
    assert.equal(rows.length,18);assert.deepEqual(rows,makeDistantLandmarks(bounds,0,{environment}));
    for(const item of rows){assert.equal(item.shape,'pillar');assert.ok([...item.position,...item.size,item.yaw].every(Number.isFinite));assert.ok(item.position[0]+item.size[0]/2<bounds.min[0]||item.position[0]-item.size[0]/2>bounds.max[0]);}
  }
  assert.equal(getWorldTheme(2,'unknown'),WORLD_THEMES[2]);
});
