import test from 'node:test';
import assert from 'node:assert/strict';
import {contactOverlayLines,CONTACT_OVERLAY_LIMITS} from './contact-overlay.mjs';
const contact={position:[10,20,30],normal:[0,1,0],incoming:[10,-500,20],outgoing:[10,0,20],bodyVelocity:[0,10,0]};
test('contact arrows and paths are copied from the recorded row without changing it',()=>{
  const row={contacts:[contact],segments:[{a:[0,10,0],b:[10,20,30]}]},before=structuredClone(row),lines=contactOverlayLines(row);
  assert.deepEqual(row,before);assert.equal(lines.contacts,1);assert.equal(lines.segments,1);assert.equal(lines.positions.length,lines.color.length);
  assert.deepEqual(lines.positions.slice(0,6),[0,10,0,10,20,30]);assert.deepEqual(lines.positions.slice(6,12),[10,20,30,10,85,30]);
  assert.ok(lines.positions.every(Number.isFinite));assert.equal(lines.omittedContacts,0);
});
test('overlay budgets and malformed rows remain finite and cheap',()=>{
  const row={contacts:Array.from({length:500},()=>contact),segments:Array.from({length:500},()=>({a:[0,0,0],b:[1,1,1]}))};
  const result=contactOverlayLines(row);assert.equal(result.contacts,CONTACT_OVERLAY_LIMITS.contacts);assert.equal(result.segments,CONTACT_OVERLAY_LIMITS.segments);
  assert.ok(result.positions.length<=CONTACT_OVERLAY_LIMITS.lines*6);assert.equal(result.omittedContacts,488);assert.equal(result.omittedSegments,468);
  assert.deepEqual(contactOverlayLines(null).positions,[]);
  assert.deepEqual(contactOverlayLines({contacts:[null,{position:[0,0,0],normal:[0,0,0]},{position:[NaN,0,0],normal:[1,0,0]}],segments:[{}]}).positions,[]);
});
