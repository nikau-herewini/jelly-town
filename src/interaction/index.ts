// Public P05 walk interface. Coordinates are world centimetres; angles are degrees.
export { WALK, createWalkScene, startWalk, eyePosition, lookDirection, lookWalk, stepWalk, suspendWalk, gazeDoor } from './walk.ts';
export type { WalkPoint, WalkEntry, WalkBox, WalkDoor, WalkScene, WalkPose, WalkState, WalkInput } from './types.ts';
