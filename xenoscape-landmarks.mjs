import * as T from './vendor/three.module.js';
import {XENOSCAPE_FORMATION_TYPES,createXenoscapeFormationGeometry} from './xenoscape-formation-geometry.mjs';
/** Bounded non-colliding decoration. Never passed to the course compiler. */
export function createXenoscapeLandmarks(scene) {
  const group = new T.Group(); group.name = 'xenoscape-visual-only'; scene.add(group);
  const geometries = new Map(), materials = new Map();
  const factories = {box: () => new T.BoxGeometry(1, 1, 1), sphere: () => new T.IcosahedronGeometry(.5, 2),
    cone: () => new T.ConeGeometry(.5, 1, 7), cylinder: () => new T.CylinderGeometry(.5, .5, 1, 12), torus: () => new T.TorusGeometry(.4, .09, 8, 24)};
  for(const type of XENOSCAPE_FORMATION_TYPES)factories[type]=()=>createXenoscapeFormationGeometry(T,type);
  function clear() { group.clear(); for (const material of materials.values()) material.dispose(); materials.clear(); }
  return {
    load(descriptors = []) {
      clear();
      for (const item of descriptors.slice(0, 160)) {
        if (!factories[item.type] || item.colliding !== false || !item.position?.every(Number.isFinite) || !item.size?.every(Number.isFinite)) continue;
        let geometry = geometries.get(item.type); if (!geometry) {geometry = factories[item.type](); geometries.set(item.type, geometry);}
        const terrain=item.type==='massif'||item.type==='fractured-basin';
        const color=new T.Color().setRGB(...item.color),key=(terrain?'geology:':'formation:')+item.color.join(',')+':'+(item.emission||0);
        let material=materials.get(key);
        if(!material){
          const params={color,emissive:color,emissiveIntensity:item.emission||0};
          material=terrain?new T.MeshLambertMaterial({...params,vertexColors:true,side:T.FrontSide}):new T.MeshStandardMaterial({...params,roughness:.65,metalness:.15});
          if(terrain)material.userData.websurfTerrain=true;
          materials.set(key,material);
        }
        const mesh = new T.Mesh(geometry, material); mesh.position.set(...item.position); mesh.scale.set(...item.size); mesh.rotation.y = (item.yaw || 0) * Math.PI / 180;
        mesh.name = item.id; mesh.userData.xenoscapeVisualOnly = true;
        if(terrain){
          mesh.userData.xenoscapeTerrain={radius:geometry.boundingSphere.radius*Math.max(...item.size),triangles:geometry.userData.triangles};
          // The scenery is opaque, nonintersecting and depth-tested. Draw
          // after ordinary opaque rideable geometry, before transparency.
          mesh.renderOrder=100;
        }
        group.add(mesh);
      }
    },
    update(camera, quality) {
      group.visible = quality?.enabled !== false;
      const limit = quality?.tier === 'competitive' ? 18000 : quality?.tier === 'performance' ? 32000 : 80000;
      for(const mesh of group.children){
        const terrain=mesh.userData.xenoscapeTerrain;
        // Large landforms must not disappear while their nearer edge is
        // visible. Keep the competitive tier free of this extra terrain.
        const reach=limit+(terrain?.radius||0);
        mesh.visible=!(terrain&&quality?.tier==='competitive')&&camera.position.distanceToSquared(mesh.position)<reach*reach;
      }
    },
    stats: () => ({landmarks: group.children.length, visibleLandmarks: group.visible ? group.children.filter(mesh => mesh.visible).length : 0, enabled:group.visible, decorativeGeometries: geometries.size,
      terrainLandmarks:group.children.filter(mesh=>mesh.userData.xenoscapeTerrain).length,
      geologicalMaterials: [...materials.values()].filter(m=>m.userData.websurfTerrain===true).length,
      visibleTerrainTriangles:group.visible?group.children.filter(mesh=>mesh.visible).reduce((sum,mesh)=>sum+(mesh.userData.xenoscapeTerrain?.triangles||0),0):0}),
    dispose() { clear(); for (const geometry of geometries.values()) geometry.dispose(); geometries.clear(); group.removeFromParent(); },
  };
}
