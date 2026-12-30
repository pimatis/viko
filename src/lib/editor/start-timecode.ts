import { formatTimecode, normalizeExportFrameRate, secondsToFrame } from '../export/timecode';

// Pure helpers for the project's start timecode. Project timecode readouts and
// the timecode burn-in overlay add this offset to the zero-based timeline frame.
export const DEFAULT_START_TIMECODE = '00:00:00:00';

const TIMECODE_PATTERN = /^(\d+):(\d{2}):(\d{2}):(\d{2})$/;

/** Parse HH:MM:SS:FF into a frame offset; invalid input resolves to zero. */
export function parseStartTimecodeFrames(value: unknown, frameRate = 30): number {
	if (typeof value !== 'string') return 0;
	const match = TIMECODE_PATTERN.exec(value.trim());
	if (!match) return 0;
	const fps = normalizeExportFrameRate(frameRate);
	const hours = Number(match[1]);
	const minutes = Number(match[2]);
	const seconds = Number(match[3]);
	const frames = Number(match[4]);
	if (![hours, minutes, seconds, frames].every(Number.isSafeInteger)) return 0;
	if (minutes >= 60 || seconds >= 60 || frames >= fps) return 0;
	return ((hours * 60 + minutes) * 60 + seconds) * fps + frames;
}

/** Normalize any input into a valid HH:MM:SS:FF start timecode for the frame rate. */
export function normalizeStartTimecode(value: unknown, frameRate = 30): string {
	const fps = normalizeExportFrameRate(frameRate);
	return formatTimecode(parseStartTimecodeFrames(value, fps), fps);
}

/** Add a zero-based timeline frame index to the parsed start offset. */
export function addStartTimecodeFrame(
	frame: number,
	frameRate: number,
	startTimecode: unknown
): number {
	const fps = normalizeExportFrameRate(frameRate);
	const startFrame = parseStartTimecodeFrames(startTimecode, fps);
	const safeFrame = Number.isFinite(frame) ? Math.max(0, Math.round(frame)) : 0;
	return startFrame + safeFrame;
}

/** Format a timeline frame as project timecode starting at startTimecode. */
export function formatProjectTimecodeFrame(
	frame: number,
	frameRate: number,
	startTimecode: unknown
): string {
	const fps = normalizeExportFrameRate(frameRate);
	return formatTimecode(addStartTimecodeFrame(frame, fps, startTimecode), fps);
}

/** Format a timeline time in seconds as project timecode starting at startTimecode. */
export function formatProjectTimecodeAtTime(
	seconds: number,
	frameRate: number,
	startTimecode: unknown
): string {
	const fps = normalizeExportFrameRate(frameRate);
	return formatProjectTimecodeFrame(secondsToFrame(seconds, fps), fps, startTimecode);
}
