/** Adapt an existing Workshop WebGL owner; no extra canvas or GPU context. */
export function createXenoPreview({renderer, scene, camera: getCamera}) {
  let effects = null, profile = null, quality = null, generation = 0, error = '', disposed = false, ready = Promise.resolve();
  function resetHistory(reason) { effects?.invalidate?.(reason); }
  return {
    setEnvironment(next, options = {}) {
      profile = next; quality = options.quality; const epoch = ++generation; error = '';
      if (!profile?.enabled || profile.intensity === 0 || profile.quality === 'classic') { effects?.dispose(); effects = null; return ready = Promise.resolve(); }
      if (effects) { effects.setProfile(profile, {quality}); if (!options.continuous) resetHistory('profile-change'); return ready = Promise.resolve(); }
      return ready = import('./xenofx-webgl.mjs').then(({createWebGLXenoEffects}) => {
        if (disposed || epoch !== generation) return;
        effects = createWebGLXenoEffects({renderer, scene, camera: getCamera()}); effects.setProfile(profile, {quality});
      }).catch(problem => { if (epoch === generation) { error = problem.message; effects?.dispose(); effects = null; } });
    },
    resetHistory,
    render(time, nextQuality) {
      const camera = getCamera();
      try {
        if (effects && !camera.isOrthographicCamera) effects.render(scene, camera, {time, quality: nextQuality || quality});
        else renderer.render(scene, camera);
      } catch (problem) { error = problem.message; effects?.dispose(); effects = null; renderer.render(scene, camera); }
    },
    stats: () => ({activeBackend: 'webgl', requestedBackend: 'webgl', backendReason: getCamera().isOrthographicCamera && profile?.enabled ? 'Atmospheric preview uses Orbit view; orthographic editing shows clear geometry.' : '',
      environment: {id: profile?.id || 'classic', enabled: !!profile?.enabled, error, effects: effects?.stats?.() || null}, backend: {gpuTiming: {available: false, reason: 'WebGL GPU timestamps not exposed'}}}),
    get environmentReady() { return ready; },
    dispose() { disposed = true; generation++; effects?.dispose(); effects = null; },
  };
}
