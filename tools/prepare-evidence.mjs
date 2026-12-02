import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Keep this allowlist aligned with the writers in each qualification job.
// Never remove an evidence directory: it also contains authored documentation.
const generatedOutputs = {
  movement: [
    'docs/evidence/kinematic-matrix-v4.json',
    'docs/evidence/kinematic-matrix-v4.csv',
    'docs/evidence/kinematic-budget-reproduction-v4.json',
    'docs/evidence/locale-identity-audit.json',
    'docs/evidence/terminal-broadphase-differential.json',
    'docs/evidence/course-movement-witnesses.json',
    'docs/evidence/movement-stress.json',
    'docs/evidence/movement-v2-v4-comparison.json',
    'docs/evidence/movement-v3-v4-comparison.json',
    'docs/evidence/trigger-order-v4.json',
    'docs/evidence/springwell-relay.json',
    'docs/evidence/spillway-witness.json',
    'docs/evidence/generated-course-witnesses.json',
  ],
  chromium: [
    ...['qualification.json', 'locale-ghost-rejection.png', 'locale-theatre-rejection.png', 'legacy-identity-retained.png', 'incomplete.json', 'incomplete.png'].map(file => `docs/evidence/runtime-identity-browser/${file}`),
    ...['qualification.json', 'game-long-finish.png', 'theatre-long-replay.png', 'collection-long-pb.png', 'ghost-import-controls-compact.png', 'incomplete.json', 'incomplete.png'].map(file => `docs/evidence/duration-display/${file}`),
    ...['qualification.json', 'finish-verified.png', 'finish-cancelled.png', 'ghost-import-compact.png', 'incomplete.json', 'failure.png'].map(file => `docs/evidence/game-verification/${file}`),
    'docs/evidence/course-demonstrations/chromium.json',
    ...['qualification.json', 'example-desktop.png', 'example-compact.png', 'incomplete.json'].map(file => `docs/evidence/replay-examples/${file}`),
    ...['qualification.json', 'race-target-ready.png', 'race-target-compact.png', 'race-example-ready.png', 'race-example-input-capture.png', 'incomplete.json', 'failure.png'].map(file => `docs/evidence/replay-race/${file}`),
    'docs/evidence/attempt-library/qualification.json',
    'docs/evidence/course-collection/chromium.json',
    'docs/evidence/course-collection/chromium-desktop.png',
    'docs/evidence/course-collection/chromium-compact.png',
    'docs/evidence/renderer-presentation/qualification.json',
    'docs/evidence/renderer-presentation/glass-river.png',
    'docs/evidence/renderer-presentation/glass-river-practice.png',
    'docs/evidence/renderer-presentation/helix.png',
    'docs/evidence/renderer-presentation/foundry-ii.png',
    'docs/evidence/renderer-presentation/cathedral.png',
    'docs/evidence/renderer-presentation/incomplete.json',
    ...['loom-line', 'counterweight-line', 'spiral-atrium-line', 'spiral-atrium-overview'].map(name => `docs/evidence/renderer-presentation/${name}.png`),
    'docs/evidence/replay-theatre/qualification.json',
    'docs/evidence/replay-theatre/theatre-desktop.png',
    'docs/evidence/replay-theatre/theatre-compact.png',
    'docs/evidence/replay-theatre/theatre-contacts.png',
    'docs/evidence/replay-theatre/theatre-contacts-compact.png',
    'docs/evidence/replay-theatre/failure.png',
    'docs/evidence/input-capture-audit/after-capture.json',
    'artifacts/application-browser.json',
    'artifacts/game-training.png',
    'artifacts/game-glass-river.png',
    'artifacts/game-foundry.png',
    'artifacts/game-riding.png',
    'artifacts/game-compact.png',
    'artifacts/game-finish.png',
    'artifacts/game-replay-handoff.png',
    'artifacts/game-stage-practice.png',
    'artifacts/workshop-browser.json',
    'artifacts/workshop-lifecycle-browser.json',
    'artifacts/workshop-drag-lifecycle.png',
    'artifacts/workshop-foundry.png',
    'artifacts/workshop-compact.png',
    'artifacts/workshop-profile-handles.png',
    'artifacts/workshop-anchors.png',
    'artifacts/workshop-surface-pick.png',
    'artifacts/workshop-practice.png',
    'artifacts/workshop-entry-preview.png',
    'artifacts/workshop-entry-preview-compact.png',
    'artifacts/spillway-browser.json',
    ...['overview', 'channel-entry', 'channel-line', 'finish', 'workshop'].map(view => `artifacts/spillway/${view}.png`),
    'artifacts/connected-courses-browser.json',
    ...['loom', 'spiral-atrium', 'braid-junction', 'counterweight', 'springwell', 'meridian'].flatMap(id =>
      ['overview', 'line', 'workshop'].map(view => `artifacts/connected-courses/${id}-${view}.png`)),
    'artifacts/evaluator.png',
    'artifacts/evaluator-browser.json',
    'artifacts/product-runtime/product-runtime.json',
    'artifacts/product-runtime/product-runtime-failure.png',
    'docs/evidence/renderer-surf-renaissance-001/renderer-qualification.json',
    'docs/evidence/renderer-surf-renaissance-001/training-ridge.png',
    'docs/evidence/renderer-surf-renaissance-001/glass-river.png',
    'docs/evidence/renderer-surf-renaissance-001/helix.png',
    'docs/evidence/renderer-surf-renaissance-001/foundry-ii.png',
    'docs/evidence/browser-performance/qualification.json',
  ],
  numerical: [
    'docs/evidence/terminal-broadphase-browser.json',
    'docs/evidence/course-demonstrations/firefox.json',
    'docs/evidence/attempt-library-firefox/qualification.json',
    'docs/evidence/course-collection/firefox.json',
    'docs/evidence/course-collection/firefox-desktop.png',
    'docs/evidence/course-collection/firefox-compact.png',
    'docs/evidence/laboratory-inspector-chromium.png',
    'docs/evidence/laboratory-sweep-chromium.png',
    'docs/evidence/cross-engine-replay.json',
    'docs/evidence/laboratory-browser.json',
    'docs/evidence/laboratory-chromium.png',
  ],
};

const lane = process.argv[2];
if (process.argv.length !== 3 || !Object.hasOwn(generatedOutputs, lane)) {
  throw new Error('Usage: node tools/prepare-evidence.mjs movement|chromium|numerical');
}

const root = fileURLToPath(new URL('../', import.meta.url));
const contextPath = `artifacts/${lane}-context.json`;
// Remove a previous context first so a failed preparation cannot masquerade as
// a fresh job. The workflow uploads only after this step completes successfully.
await rm(path.join(root, contextPath), { force: true });
for (const relativePath of generatedOutputs[lane]) {
  await rm(path.join(root, relativePath), { force: true });
}

const git = revision => execFileSync('git', ['rev-parse', '--verify', revision], {
  cwd: root,
  encoding: 'utf8',
}).trim();
const gitCommit = git('HEAD');
const gitTree = git('HEAD^{tree}');
const qualificationCommit = process.env.QUALIFICATION_COMMIT || null;
if (qualificationCommit && qualificationCommit !== gitCommit) {
  throw new Error(`QUALIFICATION_COMMIT ${qualificationCommit} does not match checkout ${gitCommit}`);
}

const context = {
  format: 'websurf-qualification-context',
  version: 1,
  lane,
  gitCommit,
  gitTree,
  QUALIFICATION_COMMIT: qualificationCommit,
  preparedAt: new Date().toISOString(),
  githubJob: process.env.GITHUB_JOB || null,
  githubRunId: process.env.GITHUB_RUN_ID || null,
  githubRunAttempt: process.env.GITHUB_RUN_ATTEMPT || null,
  outputsToRegenerate: generatedOutputs[lane],
  note: 'These generated reports and screenshots were cleared before dependency setup and tests. Any present output must be regenerated in this job. A missing output means its producer did not complete; this context is preparation provenance, not a passing test result or owner acceptance.',
};
await mkdir(path.join(root, 'artifacts'), { recursive: true });
await writeFile(path.join(root, contextPath), JSON.stringify(context, null, 2) + '\n');
console.log(`Prepared ${lane} evidence for commit ${gitCommit}, tree ${gitTree}; context: ${contextPath}`);
