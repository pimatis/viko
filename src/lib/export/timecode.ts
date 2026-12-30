export const TIMECODE_POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
export type TimecodePosition = (typeof TIMECODE_POSITIONS)[number];

export const TIMECODE_SIZES = ['small', 'medium', 'large'] as const;
export type TimecodeSize = (typeof TIMECODE_SIZES)[number];

export type TimecodeBurnInSettings = {
	enabled: boolean;
	position: TimecodePosition;
	size: TimecodeSize;
	/** draw the dark translucent box behind the timecode text */
	background: boolean;
};

export const DEFAULT_TIMECODE_BURN_IN: TimecodeBurnInSettings = {
	enabled: false,
	position: 'bottom-right',
	size: 'medium',
	background: true
};

const FALLBACK_FRAME_RATE = 30;

const TIMECODE_SIZE_RATIOS: Record<TimecodeSize, number> = {
	small: 0.028,
	medium: 0.04,
	large: 0.055
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeTimecodeBurnInSettings(value: unknown): TimecodeBurnInSettings {
	if (!isRecord(value)) return { ...DEFAULT_TIMECODE_BURN_IN };
	const position = (TIMECODE_POSITIONS as readonly string[]).includes(value.position as string)
		? (value.position as TimecodePosition)
		: DEFAULT_TIMECODE_BURN_IN.position;
	const size = (TIMECODE_SIZES as readonly string[]).includes(value.size as string)
		? (value.size as TimecodeSize)
		: DEFAULT_TIMECODE_BURN_IN.size;
	return {
		enabled: value.enabled === true,
		position,
		size,
		background: value.background !== false
	};
}

export function normalizeExportFrameRate(frameRate: number): number {
	return Number.isFinite(frameRate) && frameRate > 0 ? Math.round(frameRate) : FALLBACK_FRAME_RATE;
}

/** Round a timeline time in seconds to the nearest whole frame index. */
export function secondsToFrame(seconds: number, frameRate: number): number {
	if (!Number.isFinite(seconds)) return 0;
	const fps = normalizeExportFrameRate(frameRate);
	return Math.max(0, Math.round(seconds * fps));
}

/** Format a zero-based frame index as HH:MM:SS:FF for the project frame rate. */
export function formatTimecode(frame: number, frameRate: number, startFrame = 0): string {
	const fps = normalizeExportFrameRate(frameRate);
	const safeStart = Number.isFinite(startFrame) ? Math.max(0, Math.round(startFrame)) : 0;
	const wholeFrames = (Number.isFinite(frame) ? Math.max(0, Math.round(frame)) : 0) + safeStart;
	const frames = wholeFrames % fps;
	const totalSeconds = Math.floor(wholeFrames / fps);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}:${pad(frames)}`;
}

/** Format a timestamp in seconds, snapped to the nearest frame boundary. */
export function formatTimecodeAtTime(seconds: number, frameRate: number, startFrame = 0): string {
	return formatTimecode(secondsToFrame(seconds, frameRate), frameRate, startFrame);
}

export function getTimecodeFontSize(frameHeight: number, size: TimecodeSize): number {
	const safeHeight = Number.isFinite(frameHeight) && frameHeight > 0 ? frameHeight : 1080;
	const ratio = TIMECODE_SIZE_RATIOS[size] ?? TIMECODE_SIZE_RATIOS.medium;
	return Math.max(10, Math.round(safeHeight * ratio));
}

export function getTimecodeMargin(frameWidth: number, frameHeight: number): number {
	const safeWidth = Number.isFinite(frameWidth) && frameWidth > 0 ? frameWidth : 1920;
	const safeHeight = Number.isFinite(frameHeight) && frameHeight > 0 ? frameHeight : 1080;
	return Math.max(4, Math.round(Math.min(safeWidth, safeHeight) * 0.03));
}

export function getTimecodeFont(fontSize: number): string {
	return `600 ${fontSize}px ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace`;
}

export type TimecodeLayout = {
	fontSize: number;
	margin: number;
	paddingX: number;
	paddingY: number;
	boxX: number;
	boxY: number;
	boxWidth: number;
	boxHeight: number;
	textX: number;
	textY: number;
};

export function getTimecodeLayout(
	frameWidth: number,
	frameHeight: number,
	settings: Pick<TimecodeBurnInSettings, 'position' | 'size'>,
	textWidth: number
): TimecodeLayout {
	const safeWidth = Number.isFinite(frameWidth) && frameWidth > 0 ? frameWidth : 1920;
	const safeHeight = Number.isFinite(frameHeight) && frameHeight > 0 ? frameHeight : 1080;
	const safeTextWidth = Number.isFinite(textWidth) && textWidth > 0 ? textWidth : 0;
	const fontSize = getTimecodeFontSize(safeHeight, settings.size);
	const margin = getTimecodeMargin(safeWidth, safeHeight);
	const paddingX = Math.max(2, Math.round(fontSize * 0.45));
	const paddingY = Math.max(2, Math.round(fontSize * 0.28));
	const boxWidth = Math.ceil(safeTextWidth + paddingX * 2);
	const boxHeight = Math.ceil(fontSize + paddingY * 2);
	const alignLeft = settings.position === 'top-left' || settings.position === 'bottom-left';
	const alignTop = settings.position === 'top-left' || settings.position === 'top-right';
	const boxX = alignLeft ? margin : safeWidth - margin - boxWidth;
	const boxY = alignTop ? margin : safeHeight - margin - boxHeight;
	return {
		fontSize,
		margin,
		paddingX,
		paddingY,
		boxX,
		boxY,
		boxWidth,
		boxHeight,
		textX: boxX + paddingX,
		textY: boxY + boxHeight / 2
	};
}

export type TimecodeOverlayOptions = {
	frameWidth: number;
	frameHeight: number;
	/** timeline time of the frame in seconds */
	time: number;
	frameRate: number;
	/** project start timecode as a frame offset; zero keeps the old output */
	startFrame?: number;
	settings: TimecodeBurnInSettings;
};

/** Draw the frame's timecode over the already composed export frame. */
export function drawTimecodeOverlay(
	ctx: CanvasRenderingContext2D,
	options: TimecodeOverlayOptions
): void {
	const { frameWidth, frameHeight, time, frameRate, startFrame = 0, settings } = options;
	const text = formatTimecodeAtTime(time, frameRate, startFrame);
	const fontSize = getTimecodeFontSize(frameHeight, settings.size);
	ctx.save();
	ctx.filter = 'none';
	ctx.globalAlpha = 1;
	ctx.shadowColor = 'transparent';
	ctx.shadowBlur = 0;
	ctx.shadowOffsetX = 0;
	ctx.shadowOffsetY = 0;
	ctx.font = getTimecodeFont(fontSize);
	if ('letterSpacing' in ctx) {
		(ctx as { letterSpacing: string }).letterSpacing = '0px';
	}
	ctx.textAlign = 'left';
	ctx.textBaseline = 'middle';
	const textWidth = ctx.measureText(text).width;
	const layout = getTimecodeLayout(frameWidth, frameHeight, settings, textWidth);
	if (settings.background) {
		ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
		const radius = Math.max(2, Math.round(fontSize * 0.18));
		if (typeof ctx.roundRect === 'function') {
			ctx.beginPath();
			ctx.roundRect(layout.boxX, layout.boxY, layout.boxWidth, layout.boxHeight, radius);
			ctx.fill();
		} else {
			ctx.fillRect(layout.boxX, layout.boxY, layout.boxWidth, layout.boxHeight);
		}
	}
	ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
	ctx.fillText(text, layout.textX, layout.textY);
	ctx.restore();
}
