import {
	FRAME_RATE,
	getClipSourceOffset,
	trimClipKeyframesEnd,
	type Clip,
	type Track
} from './timeline';
import { formatTimecodeAtTime } from '../export/timecode';

// Pure parsing and planning for the "Start & duration" dialog. Start time and
// duration can be typed as seconds or as HH:MM:SS:FF timecode, are rounded to
// the nearest project frame, and are validated against the one-frame minimum
// and the clip's remaining source window. Locked tracks never change.

export const TIMING_FORMATS = ['seconds', 'timecode'] as const;
export type TimingFormat = (typeof TIMING_FORMATS)[number];

export type ClipTimingInput = {
	start: string;
	duration: string;
	format: TimingFormat;
};

export type ClipTimingError =
	'not-found' | 'locked' | 'invalid-start' | 'invalid-duration' | 'min-duration' | 'source-limit';

export type ClipTimingResult =
	| {
			ok: true;
			changed: boolean;
			tracks: Track[];
			startTime: number;
			duration: number;
	  }
	| { ok: false; error: ClipTimingError };

const EPSILON = 1e-6;

function normalizeFrameRate(frameRate: number): number {
	return Number.isFinite(frameRate) && frameRate > 0 ? frameRate : FRAME_RATE;
}

function roundAtFrame(seconds: number, frameRate: number): number {
	return Math.round(Math.max(0, seconds) * frameRate) / frameRate;
}

/** Parse seconds ("2", "1.25", "1,25") or HH:MM:SS:FF timecode. Returns null when invalid. */
export function parseTimingInput(
	raw: string,
	format: TimingFormat,
	frameRate = FRAME_RATE
): number | null {
	const text = String(raw ?? '').trim();
	if (!text) return null;
	const fps = normalizeFrameRate(frameRate);

	if (format === 'seconds') {
		if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text)) return null;
		const value = Number(text.replace(',', '.'));
		return Number.isFinite(value) && value >= 0 ? value : null;
	}

	const match = /^(\d+):(\d{2}):(\d{2}):(\d{2})$/.exec(text);
	if (!match) return null;
	const hours = Number(match[1]);
	const minutes = Number(match[2]);
	const seconds = Number(match[3]);
	const frames = Number(match[4]);
	if (minutes >= 60 || seconds >= 60) return null;
	if (frames >= Math.max(1, Math.round(fps))) return null;
	return hours * 3600 + minutes * 60 + seconds + frames / fps;
}

/** Format seconds for an input of the chosen format, snapped to a whole frame. */
export function formatTimingInput(
	seconds: number,
	format: TimingFormat,
	frameRate = FRAME_RATE
): string {
	const fps = normalizeFrameRate(frameRate);
	const snapped = roundAtFrame(Number.isFinite(seconds) ? seconds : 0, fps);
	if (format === 'timecode') return formatTimecodeAtTime(snapped, fps);
	return String(Number(snapped.toFixed(4)));
}

// source bytes the clip may consume at its maximum length, or null when the
// clip has no source bound (text/shape/generated clips, frozen holds, or
// media without a known source duration)
function getMaxSourceOffset(clip: Clip): number | null {
	if (!clip.assetId || clip.frozen === true) return null;
	if (typeof clip.sourceDuration !== 'number' || !Number.isFinite(clip.sourceDuration)) {
		return null;
	}
	const sourceStart = Math.max(0, clip.sourceStart ?? 0);
	if (clip.reversed === true) {
		const currentTop = sourceStart + getClipSourceOffset(clip, clip.duration);
		return Math.max(0, currentTop);
	}
	return Math.max(0, clip.sourceDuration - sourceStart);
}

export function planClipTiming(
	tracks: Track[],
	clipId: string,
	input: ClipTimingInput,
	frameRate = FRAME_RATE
): ClipTimingResult {
	const track = tracks.find((candidate) => candidate.clips.some((clip) => clip.id === clipId));
	const clip = track?.clips.find((candidate) => candidate.id === clipId);
	if (!track || !clip) return { ok: false, error: 'not-found' };
	if (track.locked) return { ok: false, error: 'locked' };

	const fps = normalizeFrameRate(frameRate);
	const rawStart = parseTimingInput(input.start, input.format, fps);
	if (rawStart === null) return { ok: false, error: 'invalid-start' };
	const rawDuration = parseTimingInput(input.duration, input.format, fps);
	if (rawDuration === null) return { ok: false, error: 'invalid-duration' };

	// The dialog prefills frame-rounded values. When a clip itself is not
	// frame-aligned (imported media durations often are not), an untouched
	// prefilled field keeps the existing value so opening the dialog cannot
	// push the duration past its own source window. Newly typed values round.
	const startText = String(input.start ?? '').trim();
	const durationText = String(input.duration ?? '').trim();
	const startTime =
		startText === formatTimingInput(clip.startTime, input.format, fps)
			? clip.startTime
			: roundAtFrame(rawStart, fps);
	const duration =
		durationText === formatTimingInput(clip.duration, input.format, fps)
			? clip.duration
			: roundAtFrame(rawDuration, fps);
	const minimumDuration = 1 / fps;
	if (duration < minimumDuration - EPSILON) return { ok: false, error: 'min-duration' };

	const sourceLimited = clip.frozen !== true;
	const oldConsumed = sourceLimited ? getClipSourceOffset(clip, clip.duration) : 0;
	const newConsumed = sourceLimited ? getClipSourceOffset({ ...clip, duration }, duration) : 0;
	const maxSourceOffset = getMaxSourceOffset(clip);
	if (maxSourceOffset !== null && newConsumed > maxSourceOffset + EPSILON) {
		return { ok: false, error: 'source-limit' };
	}

	if (
		Math.abs(startTime - clip.startTime) <= EPSILON &&
		Math.abs(duration - clip.duration) <= EPSILON
	) {
		return { ok: true, changed: false, tracks, startTime, duration };
	}

	const durationChanged = Math.abs(duration - clip.duration) > EPSILON;
	const reversed = clip.reversed === true && clip.frozen !== true;
	const nextClip: Clip = {
		...clip,
		startTime,
		duration,
		keyframes: durationChanged
			? trimClipKeyframesEnd(clip, duration, `${clip.id}-timing-end-${Math.round(duration * fps)}`)
			: clip.keyframes,
		sourceStart:
			durationChanged && reversed
				? roundAtFrame((clip.sourceStart ?? 0) + oldConsumed - newConsumed, fps)
				: clip.sourceStart
	};

	const nextTracks = tracks.map((candidate) =>
		candidate.id === track.id
			? {
					...candidate,
					clips: candidate.clips.map((item) => (item.id === clip.id ? nextClip : item))
				}
			: candidate
	);
	return { ok: true, changed: true, tracks: nextTracks, startTime, duration };
}
