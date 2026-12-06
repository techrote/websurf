import { WGSL_FIELD_NOISE, WGSL_MATERIAL_FUNCTIONS } from './xenofx-shaders.mjs';

/** Native WebGPU foreground and neutral presentation shaders. No simulation code. */
export const WORLD_SHADER = /* wgsl */ `
struct XenoParams { p: array<vec4f, 48> };
@group(3) @binding(0) var<uniform> xp: XenoParams;
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
` + WGSL_FIELD_NOISE + WGSL_MATERIAL_FUNCTIONS + /* wgsl */ `
struct Frame {
  viewProjection: mat4x4<f32>, inverseViewProjection: mat4x4<f32>,
  cameraTime: vec4<f32>, viewport: vec4<f32>, fog: vec4<f32>, sun: vec4<f32>,
};
struct Object {
  model: mat4x4<f32>, normalMatrix: mat4x4<f32>,
  color: vec4<f32>, parameters: vec4<f32>, emission: vec4<f32>,
};
@group(0) @binding(0) var<uniform> frame: Frame;
@group(1) @binding(0) var<uniform> object: Object;
@group(2) @binding(0) var colorMap: texture_2d<f32>;
@group(2) @binding(1) var colorSampler: sampler;
struct Vertex {
  @location(0) position: vec3<f32>, @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>, @location(3) color: vec3<f32>,
};
struct Fragment {
  @builtin(position) position: vec4<f32>, @location(0) world: vec3<f32>,
  @location(1) normal: vec3<f32>, @location(2) uv: vec2<f32>, @location(3) color: vec3<f32>,
};
@vertex fn vs(input: Vertex) -> Fragment {
  var output: Fragment;
  let world = object.model * vec4<f32>(input.position, 1.0);
  var clip = frame.viewProjection * world;
  clip.z = (clip.z + clip.w) * 0.5;
  output.position = clip; output.world = world.xyz;
  output.normal = (object.normalMatrix * vec4<f32>(input.normal, 0.0)).xyz;
  output.uv = input.uv; output.color = input.color;
  return output;
}
fn shadeForeground(input: Fragment, front: bool, mapped: vec4<f32>) -> vec4<f32> {
  var color = object.color.rgb * mapped.rgb * input.color;
  let alpha = object.color.a * mapped.a;
  if (object.parameters.x > 0.5) {
    let normal = normalize(input.normal + vec3<f32>(0.0000001));
    color = xenoMaterial(color, input.world, normal, frame.cameraTime.xyz - input.world, object.parameters.y);
    let light = max(dot(normal, normalize(vec3<f32>(-1.0, 3.0, 2.0))), 0.0);
    let rim = max(dot(normal, normalize(vec3<f32>(1.0, 0.4, -1.0))), 0.0);
    let hemi = mix(vec3<f32>(0.20, 0.26, 0.32), vec3<f32>(0.78, 0.86, 0.94), normal.y * 0.5 + 0.5);
    color *= hemi * 1.08 + light * vec3<f32>(1.12, 1.04, 0.94) + rim * vec3<f32>(0.17, 0.24, 0.30);
  }
  color += object.emission.rgb * object.emission.a;
  if (object.parameters.y > 0.5 && !front) { color = mix(vec3<f32>(0.012, 0.024, 0.038), color, 0.24); }
  let distance = length(input.world - frame.cameraTime.xyz);
  let fog = 1.0 - exp(-frame.fog.w * frame.fog.w * distance * distance);
  color = mix(color, frame.fog.rgb, fog * object.parameters.z);
  return vec4<f32>(color, alpha);
}
@fragment fn fs(input: Fragment, @builtin(front_facing) front: bool) -> @location(0) vec4<f32> {
  let texel=textureSample(colorMap,colorSampler,input.uv);
  let mapped=mix(vec4<f32>(1.0),texel,object.parameters.w);
  if(object.color.a*mapped.a<0.008){discard;}
  return shadeForeground(input,front,mapped);
}
// Explicitly opaque, untextured, depth-writing triangles only. No discarded
// fragment or unnecessary base-map sample; the entire material/lighting/fog
// calculation is shared with the general path, including backface treatment.
@fragment fn fsOpaque(input: Fragment, @builtin(front_facing) front: bool) -> @location(0) vec4<f32> {
  return shadeForeground(input,front,vec4<f32>(1.0));
}
// Closed opaque terrain: no texture/atlas reads, discard, Fresnel, spectral
// work or XenoFX material call. The actual scene depth and atmospheric
// composition remain shared with the ordinary foreground.
@fragment fn fsTerrain(input: Fragment) -> @location(0) vec4<f32> {
  let n=normalize(input.normal+vec3<f32>(0.0000001));
  let light=max(dot(n,normalize(vec3<f32>(-1.0,3.0,2.0))),0.0);
  let rim=max(dot(n,normalize(vec3<f32>(1.0,0.4,-1.0))),0.0);
  let hemi=mix(vec3<f32>(0.20,0.26,0.32),vec3<f32>(0.78,0.86,0.94),n.y*.5+.5);
  var color=object.color.rgb*input.color*(hemi*1.08+light*vec3<f32>(1.12,1.04,.94)+rim*vec3<f32>(.17,.24,.30));
  color+=object.emission.rgb*object.emission.a;
  let distance=length(input.world-frame.cameraTime.xyz);
  let fog=1.0-exp(-frame.fog.w*frame.fog.w*distance*distance);
  color=mix(color,frame.fog.rgb,fog*object.parameters.z);
  return vec4<f32>(color,object.color.a);
}
`;

export const SKY_SHADER = /* wgsl */ `
struct Frame {
  viewProjection: mat4x4<f32>, inverseViewProjection: mat4x4<f32>,
  cameraTime: vec4<f32>, viewport: vec4<f32>, fog: vec4<f32>, sun: vec4<f32>,
};
@group(0) @binding(0) var<uniform> frame: Frame;
struct Output { @builtin(position) position: vec4<f32>, @location(0) uv: vec2<f32> };
@vertex fn vs(@builtin(vertex_index) index: u32) -> Output {
  let uv = vec2<f32>(f32((index << 1u) & 2u), f32(index & 2u));
  var output: Output; output.position = vec4<f32>(uv * 2.0 - 1.0, 1.0, 1.0); output.uv = uv;
  return output;
}
@fragment fn fs(input: Output) -> @location(0) vec4<f32> {
  let position = frame.inverseViewProjection * vec4<f32>(input.uv * 2.0 - 1.0, 1.0, 1.0);
  let ray = normalize(position.xyz / position.w - frame.cameraTime.xyz);
  let horizon = frame.fog.rgb * 1.5 + vec3<f32>(0.025, 0.04, 0.055);
  let zenith = frame.fog.rgb * 0.4; let nadir = frame.fog.rgb * 0.68;
  var color = mix(horizon, zenith, smoothstep(0.0, 0.82, max(ray.y, 0.0)));
  color = mix(color, nadir, smoothstep(0.0, 0.55, max(-ray.y, 0.0)));
  color += vec3<f32>(0.14, 0.13, 0.11) * pow(max(dot(ray, normalize(vec3<f32>(-0.65, 0.23, -0.7))), 0.0), 42.0);
  return vec4<f32>(color, 1.0);
}
`;

export const PRESENT_SHADER = /* wgsl */ `
@group(0) @binding(0) var sceneColor: texture_2d<f32>;
struct Output { @builtin(position) position: vec4<f32>, @location(0) uv: vec2<f32> };
@vertex fn vs(@builtin(vertex_index) index: u32) -> Output {
  let uv = vec2<f32>(f32((index << 1u) & 2u), f32(index & 2u));
  var output: Output;
  output.position = vec4<f32>(uv * 2.0 - 1.0, 0.0, 1.0); output.uv = vec2<f32>(uv.x, 1.0 - uv.y);
  return output;
}
fn aces(value: vec3<f32>) -> vec3<f32> {
  let v = value * 1.28;
  return clamp((v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
}
fn srgb(value: vec3<f32>) -> vec3<f32> {
  return mix(value * 12.92, 1.055 * pow(max(value, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.4)) - 0.055, step(vec3<f32>(0.0031308), value));
}
@fragment fn fs(input: Output) -> @location(0) vec4<f32> {
  let pixel = clamp(vec2<i32>(input.uv * vec2<f32>(textureDimensions(sceneColor))), vec2<i32>(0), vec2<i32>(textureDimensions(sceneColor)) - 1);
  return vec4<f32>(srgb(aces(textureLoad(sceneColor, pixel, 0).rgb)), 1.0);
}
`;
