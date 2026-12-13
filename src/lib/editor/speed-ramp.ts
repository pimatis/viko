import {
  getClipSourceOffset,
  roundToFrame,
  type BezierControlPoints,
  type Clip,
  type Keyframe
} from './timeline';

export type SpeedRampPoint = {
  id: string;
  time: number;
  speed: number;
};

export const MIN_RAMP_SPEED = 0.25;
export const MAX_RAMP_SPEED = 4;

export function clampRampSpeed(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_RAMP_SPEED, Math.max(MIN_RAMP_SPEED, value));
}

export function getClipSpeedRamp(clip: Clip): SpeedRampPoint[] {
  return (clip.keyframes ?? [])
    .filter((keyframe) => keyframe.property === 'speed')
    .sort((left, right) => left.time - right.time)
    .map((keyframe) => ({
      id: keyframe.id,
      time: keyframe.time,
      speed: keyframe.value
    }));
}

// Build the speed keyframe list from ramp points. Other keyframes keep their
// relative place, so position/scale animation follows the retimed clip.
function buildSpeedKeyframes(
  points: SpeedRampPoint[],
  other: Keyframe[],
  scale: number,
  timeLimit: number
): Keyframe[] {
  const scaled = other
    .map((keyframe) => ({
      ...keyframe,
      time: roundToFrame(keyframe.time * scale)
    }))
    .filter((keyframe) => keyframe.time <= timeLimit);
  // ramp point times are timeline seconds the user typed, so they stay put when
  // the speed changes the clip length; only animation keyframes are rescaled
  const speedKeyframes = points.map((point) => ({
    id: point.id,
    time: Math.min(timeLimit, roundToFrame(point.time)),
    property: 'speed' as const,
    value: clampRampSpeed(point.speed),
    easing: 'linear' as const,
    bezier: undefined as BezierControlPoints | undefined
  }));
  return [...scaled, ...speedKeyframes].sort(
    (left, right) => left.time - right.time || left.property.localeCompare(right.property)
  );
}

// Retime a clip from its speed ramp. The source window stays the same; the new
// timeline duration is the source window divided by the average ramp speed.
// Keyframe times are scaled with the duration so animation keeps its shape.
export function deriveSpeedRampClip(clip: Clip, points: SpeedRampPoint[]): Clip {
  const sourceWindow = getClipSourceOffset(clip, clip.duration);
  const baseSpeed = clip.speed ?? 1;
  const otherKeyframes = (clip.keyframes ?? []).filter(
    (keyframe) => keyframe.property !== 'speed'
  );
  const sorted = points
    .map((point) => ({ ...point, speed: clampRampSpeed(point.speed) }))
    .sort((left, right) => left.time - right.time);

  if (sorted.length === 0) {
    const duration = Math.max(1 / 30, sourceWindow / Math.max(MIN_RAMP_SPEED, baseSpeed));
    const scale = duration / Math.max(1 / 30, clip.duration);
    return {
      ...clip,
      duration: roundToFrame(duration),
      keyframes: buildSpeedKeyframes([], otherKeyframes, scale, duration)
    };
  }

  const temporary: Clip = {
    ...clip,
    keyframes: buildSpeedKeyframes(sorted, otherKeyframes, 1, clip.duration)
  };
  const averageSpeed = Math.max(
    MIN_RAMP_SPEED,
    getClipSourceOffset(temporary, clip.duration) / Math.max(1 / 30, clip.duration)
  );
  const nextDuration = Math.max(1 / 30, sourceWindow / averageSpeed);
  const scale = nextDuration / Math.max(1 / 30, clip.duration);
  const roundedDuration = roundToFrame(nextDuration);
  return {
    ...clip,
    duration: roundedDuration,
    keyframes: buildSpeedKeyframes(sorted, otherKeyframes, scale, roundedDuration)
  };
}
