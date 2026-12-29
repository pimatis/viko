import { roundToFrame, type BezierControlPoints, type Clip, type Keyframe } from './timeline';
import {
  clampRampSpeed,
  MAX_PLAYBACK_SPEED,
  MAX_RAMP_SPEED,
  MIN_PLAYBACK_SPEED,
  MIN_RAMP_SPEED
} from './speed-range';

export {
  clampRampSpeed,
  MAX_PLAYBACK_SPEED,
  MAX_RAMP_SPEED,
  MIN_PLAYBACK_SPEED,
  MIN_RAMP_SPEED
} from './speed-range';

// a speed curve point: `at` is the position across the clip (0..1), `speed` is
// the multiplier at that position. Positions are normalized so the curve keeps
// its shape when the clip length changes.
export type SpeedCurvePoint = {
  at: number;
  speed: number;
};

// kept for callers that still speak in clip seconds
export type SpeedRampPoint = {
  id: string;
  time: number;
  speed: number;
};

export function clampCurvePoint(point: SpeedCurvePoint): SpeedCurvePoint {
  return {
    at: Math.min(1, Math.max(0, Number.isFinite(point.at) ? point.at : 0)),
    speed: clampRampSpeed(point.speed)
  };
}

// Cubic Hermite tangents with the Fritsch-Carlson limiter: the result never
// overshoots the control points, so a ramp from 1x to 4x cannot dip below 1x
// and the graph matches the speed the player actually uses.
export function buildMonotoneTangents(
  points: readonly SpeedCurvePoint[]
): number[] {
  const count = points.length;
  const tangents = new Array<number>(count).fill(0);
  if (count < 2) return tangents;
  const slopes = new Array<number>(count - 1);
  for (let index = 0; index < count - 1; index += 1) {
    const span = points[index + 1].at - points[index].at;
    slopes[index] = span > 1e-6 ? (points[index + 1].speed - points[index].speed) / span : 0;
  }
  tangents[0] = slopes[0];
  tangents[count - 1] = slopes[count - 2];
  for (let index = 1; index < count - 1; index += 1) {
    const left = slopes[index - 1];
    const right = slopes[index];
    tangents[index] = left * right <= 0 ? 0 : (left + right) / 2;
  }
  for (let index = 0; index < count - 1; index += 1) {
    const slope = slopes[index];
    if (Math.abs(slope) < 1e-9) {
      tangents[index] = 0;
      tangents[index + 1] = 0;
      continue;
    }
    const leftRatio = tangents[index] / slope;
    const rightRatio = tangents[index + 1] / slope;
    const magnitude = Math.hypot(leftRatio, rightRatio);
    if (magnitude > 3) {
      const scale = 3 / magnitude;
      tangents[index] = scale * leftRatio * slope;
      tangents[index + 1] = scale * rightRatio * slope;
    }
  }
  return tangents;
}

// speed at a normalized clip position. Before the first point and after the
// last the curve holds the end value, so a single point is a constant speed.
export function evaluateSpeedCurve(points: readonly SpeedCurvePoint[], at: number): number {
  const count = points.length;
  if (count === 0) return 1;
  if (count === 1) return clampRampSpeed(points[0].speed);
  const position = Math.min(1, Math.max(0, at));
  if (position <= points[0].at) return clampRampSpeed(points[0].speed);
  if (position >= points[count - 1].at) return clampRampSpeed(points[count - 1].speed);
  let index = 0;
  while (index < count - 2 && position > points[index + 1].at) index += 1;
  const start = points[index];
  const end = points[index + 1];
  const span = end.at - start.at;
  if (span <= 1e-6) return clampRampSpeed(end.speed);
  const tangents = buildMonotoneTangents(points);
  const u = (position - start.at) / span;
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  return clampRampSpeed(
    h00 * start.speed +
      h10 * span * tangents[index] +
      h01 * end.speed +
      h11 * span * tangents[index + 1]
  );
}

// a flat curve: one point at 1x covers the whole clip
export function constantSpeedCurve(speed: number): SpeedCurvePoint[] {
  return [{ at: 1, speed: clampRampSpeed(speed) }];
}

// area under the curve over 0..1, i.e. the average speed multiplier
export function integrateSpeedCurve(points: readonly SpeedCurvePoint[]): number {
  if (points.length === 0) return 1;
  if (points.length === 1) return clampRampSpeed(points[0].speed);
  const STEPS = 240;
  let sum = 0;
  for (let step = 0; step < STEPS; step += 1) {
    const a = step / STEPS;
    const b = (step + 1) / STEPS;
    sum += ((evaluateSpeedCurve(points, a) + evaluateSpeedCurve(points, b)) / 2) * (b - a);
  }
  return Math.max(MIN_RAMP_SPEED, sum);
}

function getCurveKeyframes(clip: Clip): Keyframe[] {
  return (clip.keyframes ?? [])
    .filter((keyframe) => keyframe.property === 'speed')
    .sort((left, right) => left.time - right.time);
}

// the stored keyframes carry timeline seconds; callers want curve positions
export function getClipSpeedCurve(clip: Clip): SpeedCurvePoint[] {
  const keyframes = getCurveKeyframes(clip);
  if (keyframes.length === 0) return flatSpeedCurve(clip.speed ?? 1);
  const duration = Math.max(1e-6, clip.duration);
  return keyframes.map((keyframe) => ({
    at: Math.min(1, Math.max(0, keyframe.time / duration)),
    speed: clampRampSpeed(keyframe.value)
  }));
}

function rescaleNonSpeedKeyframes(clip: Clip, nextDuration: number): Keyframe[] {
  const scale = nextDuration / Math.max(1 / 30, clip.duration);
  const keyframes: Keyframe[] = [];
  for (const keyframe of clip.keyframes ?? []) {
    if (keyframe.property === 'speed') continue;
    const time = roundToFrame(keyframe.time * scale);
    if (time > nextDuration + 1e-6) continue;
    keyframes.push({ ...keyframe, time: Math.min(nextDuration, time) });
  }
  return keyframes;
}

// The clip's source window stays the same. The new timeline duration is the
// source window divided by the average curve speed, so the integral of the
// curve over the new duration equals the source window. Keyframe positions are
// normalized, so the curve keeps its shape and animation keyframes are rescaled
// with the duration.
//
// The source window is the unrounded curve integral times the current duration,
// not getClipSourceOffset (whose curve times are frame-rounded and drift). That
// keeps the window invariant under repeated edits, so a drag updates the
// duration from the original length instead of compounding it.
export function applySpeedCurve(clip: Clip, points: SpeedCurvePoint[]): Clip {
  const sourceWindow =
    integrateSpeedCurve(getClipSpeedCurve(clip)) * Math.max(1 / 30, clip.duration);
  const sorted = points.map(clampCurvePoint).sort((left, right) => left.at - right.at);
  const curve = sorted.length > 0 ? sorted : constantSpeedCurve(clip.speed ?? 1);
  const averageSpeed = integrateSpeedCurve(curve);
    // not frame-rounded: a rounded length would change the window on the next
  // edit, and a drag applies a new curve for every pointer step
  const nextDuration = Math.max(1 / 30, sourceWindow / Math.max(MIN_RAMP_SPEED, averageSpeed));
  const keyframes = rescaleNonSpeedKeyframes(clip, nextDuration);
  for (const point of curve) {
    // not frame-rounded: the stored value must reproduce the curve exactly, or
    // a source window recomputed from it drifts
    const time = Math.min(nextDuration, Math.max(0, point.at * nextDuration));
    keyframes.push({
      id: `speed-${Math.round(point.at * 1000)}-${Math.round(point.speed * 1000)}`,
      time,
      property: 'speed',
      value: point.speed,
      easing: 'linear',
      bezier: undefined as BezierControlPoints | undefined
    });
  }
  keyframes.sort(
    (left, right) => left.time - right.time || left.property.localeCompare(right.property)
  );
  return { ...clip, speed: curve[curve.length - 1].speed, duration: nextDuration, keyframes };
}

export function hasSpeedCurve(clip: Clip): boolean {
  return (clip.keyframes ?? []).some((keyframe) => keyframe.property === 'speed');
}

// Set one constant speed across the clip: drop any speed curve and keep the
// source window, so duration follows source duration divided by speed.
export function applyConstantSpeed(clip: Clip, speed: number): Clip {
  const clamped = clampRampSpeed(speed);
  if (!hasSpeedCurve(clip) && Math.abs((clip.speed ?? 1) - clamped) < 1e-9) return clip;
  const sourceWindow =
    integrateSpeedCurve(getClipSpeedCurve(clip)) * Math.max(1 / 30, clip.duration);
  const nextDuration = Math.max(1 / 30, sourceWindow / clamped);
  const keyframes = rescaleNonSpeedKeyframes(clip, nextDuration);
  keyframes.sort(
    (left, right) => left.time - right.time || left.property.localeCompare(right.property)
  );
  const { keyframes: _previousKeyframes, ...rest } = clip;
  return {
    ...rest,
    speed: clamped,
    duration: nextDuration,
    ...(keyframes.length > 0 ? { keyframes } : {})
  };
}

export function sameSpeedCurve(
  left: readonly SpeedCurvePoint[],
  right: readonly SpeedCurvePoint[]
): boolean {
  if (left.length !== right.length) return false;
  return left.every(
    (point, index) =>
      Math.abs(point.at - right[index].at) < 1e-6 &&
      Math.abs(point.speed - right[index].speed) < 1e-6
  );
}

// a flat curve for the single speed control: 0.25x..8x in one point
export function flatSpeedCurve(speed: number): SpeedCurvePoint[] {
  return [
    { at: 0, speed: clampRampSpeed(speed) },
    { at: 1, speed: clampRampSpeed(speed) }
  ];
}

export function getClipSpeedRamp(clip: Clip): SpeedRampPoint[] {
  const keyframes = getCurveKeyframes(clip);
  const duration = Math.max(1e-6, clip.duration);
  return keyframes.map((keyframe) => ({
    id: keyframe.id,
    time: keyframe.time,
    speed: clampRampSpeed(keyframe.value)
  }));
}
