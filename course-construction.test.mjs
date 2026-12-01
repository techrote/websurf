import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {connectedCourses} from './connected-courses.mjs';
import {makePhysicalLine,recoveryShelf,surfacePlacement} from './course-construction.mjs';
import {generateCourse,mutateCourse,seededRandom} from './course-generator.mjs';
import {validateDocument,diagnoseCourse,analyzePhysicalConnections} from './map-schema.mjs';
import {compileCourse,getCourse} from './courses.mjs';
import {stageFrame,stageGeometry} from './scene-compiler.mjs';
import {rampPoint} from './scene-objects.mjs';

const close=(a,b,message)=>assert.ok(Math.abs(a-b)<1e-7,message+`: ${a} / ${b}`);
const triangles=document=>compileCourse(document).objects.filter(object=>object.triangles).map(object=>object.triangles);

for(const document of connectedCourses) {
  const check=diagnoseCourse(document),compiled=compileCourse(document);
  assert.equal(check.valid,true,document.id+': '+check.errors.join(', '));
  assert.equal(compiled.objects.some(object=>object.kind==='teleport'),false,document.id+' uses physical routing');
  assert.ok(check.stats.physicalLinks>=document.stages.length-1);
  assert.deepEqual(compiled,compileCourse(JSON.parse(JSON.stringify(document))),document.id+' ordinary schema roundtrip');
  for(const route of document.design.routes) {
    assert.equal(route.stages[0],0);assert.equal(document.stages[route.stages.at(-1)][7].length,0);
    route.stages.slice(1).forEach((stage,index)=>assert.ok(document.stages[route.stages[index]][7].includes(stage)));
  }
  for(const connection of check.connections.filter(connection=>connection.joined)) {
    close(connection.edgeMismatch,0,document.id+' physical seam');
    close(connection.pitchDelta,0,document.id+' downhill grade');
  }
}
assert.equal(diagnoseCourse(connectedCourses[0]).stats.joinedSeams,4);
assert.equal(diagnoseCourse(connectedCourses[1]).stats.joinedSeams,4);
assert.equal(connectedCourses[1].stageProperties.slice(0,4).reduce((sum,p)=>sum+p.curve,0),440,'atrium passes through shared horizontal space');
assert.equal(diagnoseCourse(connectedCourses[3]).stats.moving,5,'moving face and four machines');

const line=makePhysicalLine([
  {length:1600,width:500,slope:1.3,shape:'helix',curve:35,drop:300,endWidth:300,endSlope:1.7,bankStart:0,bankEnd:80,entryGrade:.1,exitGrade:.25},
  {length:1700,shape:'ribbon',drop:400,endWidth:650,endSlope:1.1,bankEnd:-40,exitGrade:.15},
],{origin:[300,2500,-700],yaw:70,theme:0});
const lineDocument={version:2,id:'line-helper',name:'Construction helper',theme:0,mode:'standard',...line,objects:[]};
assert.equal(analyzePhysicalConnections(lineDocument)[0].joined,true);
const placement=surfacePlacement(line.stages[1],line.stageProperties[1],0,{t:.4,across:0,above:95});
const centre=stageFrame(line.stages[1],0,line.stageProperties[1],.4).center;
placement.position.forEach((value,index)=>close(value,centre[index]+(index===1?95:0),'surface placement follows grade'));
const shelf=recoveryShelf(line,0,{stage:1,t:.5,side:'right',width:500,length:700}),edge=stageFrame(line.stages[1],0,line.stageProperties[1],.5).right;
close(shelf.y+shelf.h/2,edge[1]-20,'recovery shelf is just below actual tapered edge');
assert.throws(()=>makePhysicalLine([{length:1800,width:600,slope:1.4,shape:'helix',curve:300}]),/inner radius/);

let generationCases=0;
// Captured from the three qualified revision-2 main descents before making the
// crest-skip link an opt-in LAB experiment. Standard revision 3 keeps their line.
for(const [seed,technical,expected] of [
  ['river-1',false,'1af0a307a416d2146ce0092af93031b1ae278b064af1dc541e16c74b9990cf55'],
  ['glass-flow',false,'ed2f0ef1f747fb298d66329ff6562a06185246c671250666c02629508fb19fbc'],
  ['relay-42',true,'5583a8bdd4f5ac30d7c1ef0be3066ce6610530c37f8d36980d3f7fd669dea9d0'],
]) {
  const compiled=compileCourse(generateCourse(seed,{technical}));
  assert.equal(createHash('sha256').update(JSON.stringify({objects:compiled.objects,spawn:compiled.spawn,yaw:compiled.yaw})).digest('hex'),expected,seed+' qualified main geometry remains exact');
}
for(let count=3;count<=8;count++) for(const technical of [false,true]) for(const branch of [false,true]) for(let seed=0;seed<12;seed++) {
  const d=generateCourse('construction-'+seed,{count,technical,branch}),connections=analyzePhysicalConnections(d);
  validateDocument(d);generationCases++;
  assert.equal(d.stages.length,count);assert.equal(d.generator.version,3);
  assert.equal(d.mode,branch&&count>=5?'lab':'standard');
  assert.deepEqual(d,generateCourse('construction-'+seed,{count,technical,branch}),'seed and options are deterministic');
  assert.deepEqual(compileCourse(d),compileCourse(JSON.parse(JSON.stringify(d))),'all generated information survives JSON');
  assert.equal(compileCourse(d).objects.some(object=>object.kind==='teleport'),false,'physical generator has no portals');
  for(const connection of connections) {
    const deliberateSkip=connection.from===1&&connection.to===3&&branch&&count>=5;
    const deliberateTransfer=technical&&count<5&&connection.to>1&&connection.to%3===2;
    assert.equal(connection.joined,!(deliberateSkip||deliberateTransfer),'only specified transfers are open');
  }
  if(branch&&count>=5) {
    assert.deepEqual(d.stages[1][7],[2,3]);
    const shortcut=d.design.routes[1].stages;assert.equal(shortcut.includes(2),false);assert.equal(shortcut.at(-1),count-1);
    assert.match(d.description,/do not prove human/);
    assert.equal(d.generator.branchDisposition,'lab-unqualified');
    const ordinary=generateCourse('construction-'+seed,{count,technical});
    assert.equal(ordinary.mode,'standard');assert.equal(ordinary.design.routes.length,1);assert.deepEqual(ordinary.stages[1][7],[2]);
    assert.deepEqual(compileCourse(ordinary).objects,compileCourse(d).objects,'research topology does not change the main-line geometry or trigger volumes');
  }
}

for(const document of [...connectedCourses,lineDocument]) for(let seed=0;seed<12;seed++) {
  const mutated=mutateCourse(document,seed,.5),before=analyzePhysicalConnections(document),after=analyzePhysicalConnections(mutated);
  validateDocument(mutated);assert.deepEqual(mutated,mutateCourse(document,seed,.5));
  assert.deepEqual(mutated.objects,document.objects,'profile mutation leaves authored machinery exactly placed');
  assert.equal(mutated.mutation.preservedPhysicalSeams,before.filter(connection=>connection.joined).length);
  for(const [index,stage] of document.stages.entries()) {
    assert.deepEqual(mutated.stages[index].slice(0,5),stage.slice(0,5),'physical centreline transform and length are fixed');
    assert.deepEqual(mutated.stages[index][7],stage[7],'route choice is retained');
    for(const t of [0,.2,.5,.8,1]) {
      const a=rampPoint(stageGeometry(stage,document.theme,document.stageProperties[index]),0,t),b=rampPoint(stageGeometry(mutated.stages[index],mutated.theme,mutated.stageProperties[index]),0,t);
      a.forEach((value,axis)=>close(value,b[axis],'centreline path unchanged'));
    }
  }
  for(const connection of before.filter(connection=>connection.joined)) assert.equal(after.find(c=>c.from===connection.from&&c.to===connection.to).joined,true,'existing seams remain joined');
}

for(const document of [getCourse('training-ridge'),getCourse('glass-river'),...connectedCourses]) {
  const zero=mutateCourse(document,'zero',0);
  assert.deepEqual(triangles(zero),triangles(document),'zero strength preserves every collision triangle');
  assert.deepEqual(compileCourse(zero).spawn,compileCourse(document).spawn,'zero strength keeps reference spawn');
}
const smallRadius=makePhysicalLine([{length:420,width:80,slope:1.5,shape:'helix',curve:280,drop:70,segments:70}],{theme:0});
validateDocument(mutateCourse({version:2,theme:0,mode:'standard',...smallRadius,objects:[]},'tight',.5));
assert.notEqual(generateCourse('🌊').id,generateCourse('🌋').id,'full UTF-16 seeds keep identities distinct');
assert.notEqual(seededRandom('🌊')(),seededRandom('🌋')(),'low surrogate participates in random seed');
assert.throws(()=>generateCourse('x'.repeat(129)),/128/);
assert.throws(()=>mutateCourse(lineDocument,'x'.repeat(129)),/128/);
console.log(`Construction PASS: four original connected specimens, ${generationCases} deterministic physical grammars, seam-preserving profile mutation, tight-radius and zero-strength boundaries.`);
