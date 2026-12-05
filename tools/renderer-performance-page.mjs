/** Browser-side observational specimen. It imports the served application's
 * public renderer/course modules, with no test implementation of the renderer. */
export async function createSpecimen(spec) {
  const [{createWorldRenderer}, courses, {createSimulation}] = await Promise.all([import('/render-world.mjs'), import('/courses.mjs'), import('/simulation.mjs')]);
  const document = courses.getCourse(spec.course), compiled = courses.compileCourse(document), sim = createSimulation(compiled, {hz: 66});
  const initialState = JSON.stringify(sim.state), started = performance.now();
  const view = createWorldRenderer({backend: spec.backend, pixelRatio: 1, antialias: spec.antialias !== false});
  view.load(compiled, document); await view.ready;
  let profile = null, quality = null, landmarks = null;
  if (spec.effect !== 'off') {
    const {normaliseXenoProfile, getXenoQuality} = await import('/xenofx-profile.mjs');
    let seedProfile = spec.profile || {};
    if (spec.preset) seedProfile = (await import('/xenoscape-catalogue.mjs')).getXenoscapePreset(spec.preset);
    profile = normaliseXenoProfile({...seedProfile, enabled: true, quality: spec.quality || 'performance', adaptive: false, animationSpeed: spec.paused ? 0 : 1});
    if (!spec.preset && !spec.profile) {
      profile.sky.family = 'nebula'; profile.sky.planet = 1; profile.sky.ring = .4;
      profile.clouds.enabled = true; profile.clouds.density = .5; profile.clouds.coverage = .42;
      profile.volume.enabled = true; profile.volume.density = .3; profile.volume.emission = .6; profile.volume.source = 'cellular';
      profile.material.style = 'spectral'; profile.material.iridescence = .8;
    }
    if (spec.effect !== 'combined') {
      profile.clouds.enabled = spec.effect === 'clouds'; profile.volume.enabled = spec.effect === 'volume';
      profile.material.style = spec.effect === 'material' ? 'spectral' : 'classic';
      if (spec.effect !== 'sky') { profile.sky.family = 'gradient'; profile.sky.stars = profile.sky.planet = profile.sky.ring = 0; }
      profile.optics.bloom = spec.effect === 'optics' ? .3 : 0; profile.optics.darkBloom = spec.effect === 'optics' ? .1 : 0;
      profile.optics.fog = profile.optics.density = profile.optics.distortion = 0;
      profile.temporal.feedback = false;
    }
    quality = getXenoQuality(profile); await view.setEnvironment(profile, {quality}); await view.environmentReady;
    if (spec.landmarks) {
      const [{createXenoscapeLandmarks}, {getXenoscapeCourseVisuals}] = await Promise.all([import('/xenoscape-landmarks.mjs'), import('/xenoscape-course-visuals.mjs')]);
      landmarks = createXenoscapeLandmarks(view.scene); landmarks.load(getXenoscapeCourseVisuals(document.id)?.landmarks || []);
    }
  }
  const trace = [];
  if (spec.motion === 'traversal') {
    const {createWitnessController} = await import('/tools/witness-controller.mjs'), controller = createWitnessController(document), witness = createSimulation(compiled, {hz: 66});
    for (let tick = 0; tick < 3300 && !witness.state.done && !witness.state.falls; tick++) {
      witness.step(controller.input(witness.state)); controller.observe(witness.state);
      trace.push({position: [...witness.state.position], velocity: [...witness.state.velocity], yaw: Math.atan2(-witness.state.velocity[0], -witness.state.velocity[2]), pitch: -.12, time: witness.state.time});
    }
  }
  const setupMs = performance.now() - started; let traceLoop = -1;
  function draw(seconds) {
    let state = sim.state;
    if (trace.length) {
      const index = Math.floor(seconds * 66), loop = Math.floor(index / trace.length);
      if (loop !== traceLoop) { traceLoop = loop; view.resetHistory?.('qualification-trace-loop'); }
      state = trace[index % trace.length];
    }
    const options = {environmentTime: spec.paused ? 0 : seconds, environmentQuality: quality, fov: 90, effects: 0, reducedMotion: true, pitch: -.12};
    if (spec.motion === 'rapid') { options.yaw = Math.sin(seconds * 3.1) * 1.9; options.pitch = Math.sin(seconds * 2.3) * .55; }
    if (spec.overview) options.overview = true;
    landmarks?.update(view.camera, quality); return view.render(state, options) || {submitted: true};
  }
  const coldStart = performance.now(); draw(0);
  if (view.renderer.readyForReview) await view.renderer.readyForReview();
  const coldFrameMs = performance.now() - coldStart, initialization = view.stats();
  async function sample({acceptedFrames = 90, maxMs = 60000, scheduler = 'raf', cap = 0, startSeconds = 0, fixedClock = false}) {
    const callbacks = [], submissions = [], cpu = [], observers = [], gpu = [], resources = [], begin = performance.now();
    let accepted = 0, attempts = 0, skipped = 0, lastCallback = null, lastSubmission = null, previousDue = -Infinity, lastGpu = view.stats().backend?.gpuTiming?.latest?.sample || 0, timer = null;
    let finished = false, stopReason = '', finalTime = begin, error = null;
    function observeGPU(snapshot) {
      const timing = snapshot.backend?.gpuTiming, latest = timing?.latest;
      if (latest && latest.sample !== lastGpu) { lastGpu = latest.sample; gpu.push({...latest, observedAtMs: performance.now() - begin, measurement: latest.measurement || 'GPU timestamp intervals'}); }
    }
    await new Promise(resolve => {
      const finish = reason => { if (finished) return; finished = true; stopReason = reason; finalTime = performance.now(); clearTimeout(timer); resolve(); };
      timer = setTimeout(() => finish('deadline'), maxMs);
      function tick() {
        if (finished) return; try { const now = performance.now();
        if (lastCallback !== null) callbacks.push(now - lastCallback); lastCallback = now;
        if (!cap || now - previousDue >= 1000 / cap - .25) {
          previousDue = now; attempts++; const call = performance.now();
          // Matched specimens advance visual time by accepted submissions only.
          // A skipped submission cannot change the subsequent camera sample.
          const result = draw(startSeconds + (fixedClock ? accepted / 60 : (now - begin) / 1000)); const cost = performance.now() - call;
          if (result.submitted !== false) { accepted++; cpu.push(cost); if (lastSubmission !== null) submissions.push(now - lastSubmission); lastSubmission = now; } else skipped++;
          const observe = performance.now(), snapshot = view.stats(); observeGPU(snapshot); observers.push(performance.now() - observe);
          if (accepted % 30 === 0 && result.submitted !== false) resources.push({at: accepted, geometries: snapshot.geometries, textures: snapshot.textures, geometryBytes: snapshot.backend?.sceneGeometryBytes, textureBytes: snapshot.backend?.surfaceTextureBytes, retiredBytes: snapshot.backend?.retiredBytes, effectBytes: snapshot.environment?.effects?.plan?.estimatedBytes, bindingCache:snapshot.environment?.effects?.bindingCache,textureViewsCreated:snapshot.environment?.effects?.textureViewsCreated,quality: snapshot.environment?.effects?.plan});
          if ((snapshot.activeBackend || 'webgl') !== spec.backend) return finish('backend-changed');
          if (accepted >= acceptedFrames) return finish('complete');
        }
        if (performance.now() - begin >= maxMs) return finish('deadline');
        if (scheduler === 'timer') setTimeout(tick, 0); else requestAnimationFrame(tick);
        } catch (caught) { error = String(caught?.stack || caught); finish('error'); }
      }
      if (scheduler === 'timer') setTimeout(tick, 0); else requestAnimationFrame(tick);
    });
    if (view.renderer.readyForReview) await view.renderer.readyForReview();
    for (let i = 0; i < 30 && view.stats().backend?.gpuTiming?.pending; i++) await new Promise(resolve => setTimeout(resolve, 20));
    const final = view.stats(); observeGPU(final);
    return {stopReason, error, clock:fixedClock?'accepted-frame-60Hz':'wall-time', elapsedMs: finalTime - begin, requestedAcceptedFrames: acceptedFrames, accepted, attempts, skipped, callbackIntervalsMs: callbacks, submissionIntervalsMs: submissions, cpuSubmissionMs: cpu, observerMs: observers, gpuSamples: gpu, resources, final};
  }
  return {setupMs, coldFrameMs, initialization, profile, trace: {samples: trace.length, seconds: trace.length / 66, policy: trace.length ? 'ordinary-input witness positions; camera faces velocity' : 'fixed presentation; simulation not stepped'},
    sample, snapshot: () => view.stats(), simulationUnchanged: () => JSON.stringify(sim.state) === initialState,
    dispose() { landmarks?.dispose(); view.dispose(); }};
}
