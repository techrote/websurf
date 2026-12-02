/** Versioned, bounded user-facing movement parameters. Stock simulations retain
 * their historical options and replay keys; only non-stock profiles are embedded. */
export const PROFILE_BOUNDS = Object.freeze({
  gravity: Object.freeze([100,2400,800]),
  airAcceleration: Object.freeze([0,500,150]),
  airSpeedCap: Object.freeze([0,300,30]),
  groundAcceleration: Object.freeze([0,80,10]),
  groundFrictionScale: Object.freeze([0,4,1]),
  jumpImpulse: Object.freeze([0,1000,270])
});
export const CLASSIC_MOVEMENT = Object.freeze(Object.fromEntries(Object.entries(PROFILE_BOUNDS).map(([key,range])=>[key,range[2]])));

export function normaliseMovementProfile(value) {
  return Object.fromEntries(Object.entries(PROFILE_BOUNDS).map(([key,[low,high,stock]])=>{
    const n=value?.[key];
    return [key,Number.isFinite(n)?Math.max(low,Math.min(high,n)):stock];
  }));
}
export function isClassicMovement(value) {
  return Object.keys(CLASSIC_MOVEMENT).every(key=>value?.[key]===CLASSIC_MOVEMENT[key]);
}
/** Imported profiles are exact, not forgiving preference input. */
export function validateMovementProfile(value) {
  if (!value || typeof value!=='object' || Array.isArray(value) ||
      ![null,Object.prototype].includes(Object.getPrototypeOf(value)) ||
      Object.keys(value).length!==Object.keys(PROFILE_BOUNDS).length) throw Error('Invalid movement profile');
  for(const [key,[low,high]] of Object.entries(PROFILE_BOUNDS)) {
    if(!Object.hasOwn(value,key)||!Number.isFinite(value[key])||value[key]<low||value[key]>high)
      throw Error('Invalid movement profile parameter: '+key);
  }
  return Object.freeze(Object.fromEntries(Object.keys(PROFILE_BOUNDS).map(k=>[k,value[k]])));
}
export function gameSimulationOptions(compiled,hz,profile=CLASSIC_MOVEMENT) {
  const checked=validateMovementProfile(profile);
  const stock={hz,launch:compiled.launch,gravity:checked.gravity,killY:compiled.killY};
  return isClassicMovement(checked)?stock:{...stock,movementProfile:checked};
}
