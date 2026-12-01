import test from 'node:test';
import assert from 'node:assert/strict';
import {WORLD_THEMES,getWorldTheme,makeDistantLandmarks,signalGlyph,signalLabelPresentation} from './world-presentation.mjs';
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
