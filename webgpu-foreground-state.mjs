/** Native foreground specialization and pass-local command coherence.
 * This module never sorts, merges or drops draws. The caller owns ordering,
 * pipeline layouts and the per-draw dynamic object uniform offset. */
export function eligibleOpaqueDraw(draw,depthTest,depthWrite){
 const m=draw.material;
 return draw.object.isMesh===true && draw.topology==='triangle-list' &&
  depthTest===true && depthWrite===true && m.transparent===false &&
  m.opacity===1 && !draw.texture && !m.map &&
  !(m.alphaTest>0) && !m.alphaHash && !m.alphaToCoverage;
}
export function createForegroundEncoder(pass,objectGroup){
 let pipeline=null,texture=null,vertex=null,index=null;
 const counts={pipelineBinds:0,textureBinds:0,vertexBinds:0,indexBinds:0,objectBinds:0,draws:0,indexedDraws:0};
 return {
  draw(nextPipeline,nextTexture,entry,offset,count,start){
   if(nextPipeline!==pipeline){pass.setPipeline(nextPipeline);pipeline=nextPipeline;counts.pipelineBinds++;}
   // All foreground pipelines have the identical explicit pipeline layout.
   // Group 1 changes on every draw, even when its buffer identity is the same.
   pass.setBindGroup(1,objectGroup,[offset]);counts.objectBinds++;
   if(nextTexture!==texture){pass.setBindGroup(2,nextTexture);texture=nextTexture;counts.textureBinds++;}
   if(entry.vertexBuffer!==vertex){pass.setVertexBuffer(0,entry.vertexBuffer);vertex=entry.vertexBuffer;counts.vertexBinds++;}
   if(entry.indexBuffer){
    if(entry.indexBuffer!==index){pass.setIndexBuffer(entry.indexBuffer,'uint32');index=entry.indexBuffer;counts.indexBinds++;}
    pass.drawIndexed(count,1,start);counts.indexedDraws++;
   }else pass.draw(count,1,start);
   counts.draws++;
  },
  counts
 };
}
