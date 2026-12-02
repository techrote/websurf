/** A practice start is an ordinary course variant, so input replays reconstruct it. */
import {normalizeDocument} from './map-schema.mjs';
import {stageEntryPose} from './scene-compiler.mjs';
import {hashData} from './replay.mjs';

export function makeStagePractice(source, {stage = 0, side = 1, speed = source?.launch ?? 650} = {}) {
  const course = normalizeDocument(source);
  if (!Number.isInteger(stage) || stage < 0 || stage >= course.stages.length) throw Error('Choose an existing stage to practice.');
  if (![1, -1].includes(side)) throw Error('Choose the left or right surf face.');
  if (!Number.isFinite(speed) || speed < 0 || speed > 2000) throw Error('Practice speed must be between 0 and 2000 u/s.');
  const pose = stageEntryPose(course.stages[stage], course.theme, course.stageProperties[stage], {side});
  const sourceName = source.name || 'Workshop course', sourceHash = hashData(source);
  course.id = 'practice-' + hashData({sourceHash, stage, side, speed});
  course.name = sourceName.slice(0, 62) + ' / Stage ' + (stage + 1);
  course.description = 'Section practice from stage ' + (stage + 1) + ', ' + (side === 1 ? 'left' : 'right') + ' face, at ' + Math.round(speed) + ' u/s. This attempt is assisted and cannot set a clean PB.';
  course.challenge = 'Study the entry. Repeat the transfer. Return to the full course for a clean run.';
  course.spawn = pose.position; course.yaw = pose.yaw; course.launch = speed;
  course.runPolicy = 'practice'; course.practice = {version: 1, sourceId: source.id || '', sourceName, sourceHash, stage, side, speed};
  return normalizeDocument(course);
}

export function cleanRunsAllowed(document) { return document.mode !== 'lab' && document.runPolicy !== 'practice'; }
