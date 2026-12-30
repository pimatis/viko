export const RULER_DISPLAY_MODES = ['timecode', 'seconds', 'frames'] as const;

export type RulerDisplayMode = (typeof RULER_DISPLAY_MODES)[number];

export const DEFAULT_RULER_DISPLAY_MODE: RulerDisplayMode = 'timecode';

export const RULER_DISPLAY_MODE_STORAGE_KEY = 'viko:timeline-ruler-mode';

export type RulerStep = {
	/** Interval between labelled ruler marks, in whole frames. */
	majorFrames: number;
	/** Interval between unlabelled ruler ticks, in whole frames. */
	minorFrames: number;
	majorSeconds: number;
	minorSeconds: number;
};

const FALLBACK_FRAME_RATE = 30;

// Keep enough room between major labels so their text never overlaps. The
// timecode readout is fixed-width; seconds and frame numbers are shorter.
const MIN_LABEL_SPACING_PX: Record<RulerDisplayMode, number> = {
	timecode: 92,
	seconds: 46,
	frames: 52
};

// Nice second intervals that can land exactly on a frame boundary for the
// project frame rates (24, 25, 30, 50, 60).
const SECOND_STEPS = [
	0.1, 0.2, 0.25, 0.4, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600, 1200, 1800, 3600
];

// Frame-count intervals for frame mode, independent of the project frame rate.
const FRAME_STEPS = [
	1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 24, 25, 30, 40, 50, 60, 100, 120, 150, 200, 240, 250, 300,
	400, 500, 600, 800, 1000, 1200, 1500, 2000, 2400, 3000, 3600, 4000, 5000, 6000, 10000, 12000,
	18000, 24000, 36000
];

export function isRulerDisplayMode(value: unknown): value is RulerDisplayMode {
	return typeof value === 'string' && (RULER_DISPLAY_MODES as readonly string[]).includes(value);
}

export function nextRulerDisplayMode(mode: RulerDisplayMode): RulerDisplayMode {
	const index = RULER_DISPLAY_MODES.indexOf(mode);
	return RULER_DISPLAY_MODES[(index + 1) % RULER_DISPLAY_MODES.length];
}

export function normalizeFrameRate(frameRate: number): number {
	return Number.isFinite(frameRate) && frameRate > 0 ? frameRate : FALLBACK_FRAME_RATE;
}

function toFrameIndex(frame: number): number {
	return Number.isFinite(frame) ? Math.max(0, Math.round(frame)) : 0;
}

/** Format a frame index as HH:MM:SS:FF for the project frame rate. */
export function formatRulerTimecode(frame: number, frameRate: number, startFrame = 0): string {
	const nominal = Math.max(1, Math.round(normalizeFrameRate(frameRate)));
	const safeStart = Number.isFinite(startFrame) ? Math.max(0, Math.round(startFrame)) : 0;
	const wholeFrames = toFrameIndex(frame) + safeStart;
	const frames = wholeFrames % nominal;
	const totalSeconds = Math.floor(wholeFrames / nominal);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

/** Format a frame index as a frame-snapped second value such as 1.25s. */
export function formatRulerSeconds(frame: number, frameRate: number): string {
	const seconds = toFrameIndex(frame) / normalizeFrameRate(frameRate);
	const rounded = Math.round(seconds * 1000) / 1000;
	return `${rounded}s`;
}

/** Format a frame index as its whole frame number. */
export function formatRulerFrames(frame: number): string {
	return String(toFrameIndex(frame));
}

export function formatRulerLabel(
	frame: number,
	mode: RulerDisplayMode,
	frameRate: number,
	startFrame = 0
): string {
	if (mode === 'timecode') return formatRulerTimecode(frame, frameRate, startFrame);
	if (mode === 'seconds') return formatRulerSeconds(frame, frameRate);
	return formatRulerFrames(frame);
}

function buildSecondStepFrames(frameRate: number): number[] {
	const integerFrameRate = Math.abs(frameRate - Math.round(frameRate)) < 1e-6;
	const frames = new Set<number>();
	for (const seconds of SECOND_STEPS) {
		const candidate = Math.round(seconds * frameRate);
		if (candidate < 1) continue;
		// Skip fractions that do not land on a frame boundary, so labels stay
		// frame-aligned and tidy (for example no 0.5s at 25 fps).
		if (integerFrameRate && Math.abs(candidate / frameRate - seconds) > 1e-6) continue;
		frames.add(candidate);
	}
	return [...frames].sort((left, right) => left - right);
}

function chooseMinorFrames(majorFrames: number): number {
	for (const divisions of [4, 5, 2]) {
		if (majorFrames % divisions === 0) return majorFrames / divisions;
	}
	return majorFrames;
}

/**
 * Pick frame-aligned major and minor ruler intervals for the current zoom and
 * display mode. Labels stay at least a readable width apart at any zoom.
 */
export function getRulerStep(
	pixelsPerSecond: number,
	mode: RulerDisplayMode,
	frameRate: number
): RulerStep {
	const fps = normalizeFrameRate(frameRate);
	const pps = Number.isFinite(pixelsPerSecond) && pixelsPerSecond > 0 ? pixelsPerSecond : 1;
	const candidates = mode === 'frames' ? FRAME_STEPS : buildSecondStepFrames(fps);
	const minSpacing = MIN_LABEL_SPACING_PX[mode];
	const majorFrames =
		candidates.find((frames) => (frames / fps) * pps >= minSpacing) ??
		candidates[candidates.length - 1] ??
		Math.max(1, Math.round(fps));
	const minorFrames = chooseMinorFrames(majorFrames);
	return {
		majorFrames,
		minorFrames,
		majorSeconds: majorFrames / fps,
		minorSeconds: minorFrames / fps
	};
}
