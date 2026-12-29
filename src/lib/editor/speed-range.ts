// Speed range shared by the speed curve editor, presets and playback. Kept in
// a pure module so preset tests can import it without the timeline runtime.
export const MIN_RAMP_SPEED = 0.1;
export const MAX_RAMP_SPEED = 8;

// HTMLMediaElement and the export seek path only accept rates in this range, so
// the runtime speed profile is the curve clamped to it. The curve itself keeps
// the wider 0.1x-8x range the editor shows.
export const MIN_PLAYBACK_SPEED = 0.1;
export const MAX_PLAYBACK_SPEED = 4;

export function clampRampSpeed(value: number): number {
	if (!Number.isFinite(value)) return 1;
	return Math.min(MAX_RAMP_SPEED, Math.max(MIN_RAMP_SPEED, value));
}
