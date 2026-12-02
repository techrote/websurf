# Pinned rendering dependency

`three.module.js` is the unchanged minified Three.js 0.170.0 ES module from the npm
`three@0.170.0` package. Its MIT licence is retained in `THREE-LICENSE.txt`.
The package tarball SHA-1 reported by npm is
`6087f97aab79e9e9312f9c89fcef6808642dfbb7`.

Rendering uses this local file. There is no CDN fallback, service worker or
runtime dependency download. The static build records SHA-256 hashes for all
runtime files in `build-manifest.json`.

`webgpu-fxaa.mjs` adapts the same pinned Three.js r170 `FXAAShader.js` to WGSL.
`webgl-fxaa.mjs` retains its GLSL algorithm with explicit GLSL3 input/output declarations.
The source credits NVIDIA's FXAA algorithm, Jasper Flick's C# implementation,
and Dave Hoskins's GLSL port. The Three.js MIT licence above also covers this adaptation.
