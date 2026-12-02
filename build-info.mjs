// Source checkouts do not claim a packaged commit. tools/build.mjs replaces this
// module in dist/ with the exact commit and checksummed package identity.
export const BUILD_INFO = Object.freeze({
  format: 'websurf-build-info', version: 1, kind: 'source',
  commit: null, contentDigest: null, sourceDirty: null, packageVersion: null,
});
