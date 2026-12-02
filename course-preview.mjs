/** Small geometry-derived previews without a WebGL context or remote imagery. */
import {stageFaceGeometry, stageFrame, palettes} from './scene-compiler.mjs';
import {rampPoint} from './scene-objects.mjs';

export function coursePreview(document, {width = 480, height = 220} = {}) {
  const shapes = [], points = [], project = ([x, y, z]) => [x * .76 + z * .34, -y * .62 + z * .48 - x * .13];
  const add = (vertices, color, opacity = .65) => { const projected = vertices.map(project); points.push(...projected); shapes.push({points: projected, color, opacity}); };
  const palette = palettes[document.theme] || palettes[0];
  document.stages.forEach((stage, i) => {
    for (const side of [1, -1]) {
      const geometry = stageFaceGeometry(stage, document.theme, document.stageProperties?.[i] || {}, side), vertices = [];
      for (let k = 0; k <= 24; k++) vertices.push(rampPoint(geometry, 0, k / 24));
      for (let k = 24; k >= 0; k--) vertices.push(rampPoint(geometry, 1, k / 24));
      add(vertices, side === 1 ? palette[0] : palette[1]);
    }
  });
  for (const object of document.objects || []) {
    if (!['wall', 'floor', 'ceiling', 'finish', 'booster'].includes(object.kind)) continue;
    const yaw = (object.yaw || 0) * Math.PI / 180, {w, h, d} = object;
    add([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, z]) => [object.x + x * Math.cos(yaw) + z * Math.sin(yaw), object.y + h / 2, object.z - x * Math.sin(yaw) + z * Math.cos(yaw)]), object.motion ? 0xeab87c : object.kind === 'finish' ? 0xb7ead7 : 0x607b8a, .4);
  }
  const entry = project(stageFrame(document.stages[0], document.theme, document.stageProperties?.[0] || {}, 0).center);
  const endIndex = document.stages.findIndex(stage => !stage[7].length);
  const finish = project(stageFrame(document.stages[endIndex], document.theme, document.stageProperties?.[endIndex] || {}, 1).center);
  points.push(entry, finish);
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]), minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = Math.min((width - 52) / Math.max(1, maxX - minX), (height - 42) / Math.max(1, maxY - minY));
  const transform = p => [(p[0] - (minX + maxX) / 2) * scale + width / 2, (p[1] - (minY + maxY) / 2) * scale + height / 2];
  return {width, height, shapes: shapes.map(shape => ({...shape, points: shape.points.map(transform)})), entry: transform(entry), finish: transform(finish)};
}

export function renderCoursePreview(document, options) {
  const preview = coursePreview(document, options), ns = 'http://www.w3.org/2000/svg';
  const element = (name, attributes) => { const node = globalThis.document.createElementNS(ns, name); for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value); return node; };
  const svg = element('svg', {viewBox: `0 0 ${preview.width} ${preview.height}`, 'aria-hidden': 'true', focusable: 'false'});
  for (const shape of preview.shapes) svg.append(element('polygon', {points: shape.points.map(p => p.map(n => n.toFixed(2)).join(',')).join(' '), fill: '#' + shape.color.toString(16).padStart(6, '0'), 'fill-opacity': shape.opacity, stroke: '#c0ded8', 'stroke-opacity': .2, 'stroke-width': .6}));
  for (const [point, color, radius] of [[preview.entry, '#e8f3ea', 3], [preview.finish, '#a8e4d8', 4]]) svg.append(element('circle', {cx: point[0], cy: point[1], r: radius, fill: color, stroke: '#132731', 'stroke-width': 1.5}));
  return svg;
}
