import * as T from '/vendor/three.module.js';

// Browser fixture for input and persistence tests. Public CPU scene objects
// satisfy the presentation contract without creating a graphics context.
// This is deliberately not evidence of rendered output or GPU performance.
export function createWorldRenderer({container}) {
  const canvas = document.createElement('canvas');
  canvas.id = 'surf-canvas'; canvas.tabIndex = 0;
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  container.prepend(canvas);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  const stats = () => ({calls:0, drawCalls:0, triangles:0, geometries:0, textures:0,
    camera:camera.position.toArray(), width:innerWidth, height:innerHeight,
    requestedBackend:'stub', activeBackend:'stub', environment:{enabled:false, effects:null}});
  return {
    canvas, scene, camera, ready:Promise.resolve(), environmentReady:Promise.resolve(),
    load() {}, render(state) { camera.position.fromArray(state.position); return {submitted:true}; },
    resize() {}, setPixelRatio() {}, setEnvironment() {}, resetHistory() {},
    async setBackend() { return stats(); }, stats,
    dispose() { scene.clear(); canvas.remove(); },
  };
}
