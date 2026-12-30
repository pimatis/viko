// Pure helpers for showing several caption palettes (subtitle tracks with
// caption clips) at once. The first visible palette stays at its own position
// as the primary caption; every further visible palette stacks above it, and
// each palette can add its own vertical offset in percentage points. Kept free
// of Svelte/runtime imports so the preview and export can share the numbers and
// the helper can be exercised directly in unit tests.

export const CAPTION_OFFSET_MIN = -50;
export const CAPTION_OFFSET_MAX = 50;
export const DEFAULT_CAPTION_FONT_SIZE = 40;
export const DEFAULT_CAPTION_OFFSET = 0;

export type CaptionPaletteClip = {
	caption?: boolean;
	textStyle?: { fontSize?: number } | null;
};

export type CaptionPaletteTrack = {
	id: string;
	name?: string;
	type: string;
	muted?: boolean;
	hidden?: boolean;
	captionOffset?: number;
	clips: ReadonlyArray<CaptionPaletteClip>;
};

/** Clamp and round a per-palette vertical offset to 0.1 percentage points. */
export function sanitizeCaptionOffset(value: unknown): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_CAPTION_OFFSET;
	const clamped = Math.min(CAPTION_OFFSET_MAX, Math.max(CAPTION_OFFSET_MIN, value));
	return Math.round(clamped * 10) / 10;
}

/** A caption palette is a subtitle track that holds at least one caption clip. */
export function hasCaptionClips(track: CaptionPaletteTrack): boolean {
	return track.type === 'subtitle' && track.clips.some((clip) => clip.caption === true);
}

/** Palette visibility used by preview, export and the caption editor. */
export function isCaptionPaletteVisible(track: CaptionPaletteTrack): boolean {
	return hasCaptionClips(track) && track.muted !== true && track.hidden !== true;
}

/**
 * Vertical step between stacked palettes in percentage points of frame height.
 * Two lines of the export caption font plus a small gap, clamped to a readable
 * range so tiny presets still separate and large presets never swallow the frame.
 */
export function getCaptionStackStep(fontSize: number | undefined): number {
	const size =
		typeof fontSize === 'number' && Number.isFinite(fontSize) && fontSize > 0
			? fontSize
			: DEFAULT_CAPTION_FONT_SIZE;
	const step = Math.min(24, Math.max(6, size * 0.2));
	return Math.round(step * 10) / 10;
}

function paletteFontSize(track: CaptionPaletteTrack): number {
	const clip = track.clips.find((candidate) => candidate.caption && candidate.textStyle);
	return clip?.textStyle?.fontSize ?? DEFAULT_CAPTION_FONT_SIZE;
}

/**
 * Resolve the vertical offset (percentage points) for every visible caption
 * palette. A single visible palette gets only its manual offset, which keeps
 * the existing single-caption default at zero. Further palettes move upward by
 * the height of the palette below them.
 */
export function resolveCaptionPaletteOffsets(
	tracks: ReadonlyArray<CaptionPaletteTrack>
): Map<string, number> {
	const visible = tracks.filter((track) => isCaptionPaletteVisible(track));
	const offsets = new Map<string, number>();
	let stackOffset = 0;
	let previousFontSize = visible[0] ? paletteFontSize(visible[0]) : DEFAULT_CAPTION_FONT_SIZE;
	for (let index = 0; index < visible.length; index += 1) {
		const track = visible[index];
		if (index > 0) {
			stackOffset -= getCaptionStackStep(previousFontSize);
			previousFontSize = paletteFontSize(track);
		}
		offsets.set(
			track.id,
			Math.round((stackOffset + sanitizeCaptionOffset(track.captionOffset)) * 10) / 10
		);
	}
	return offsets;
}

/** Apply a palette offset to a clip's base Y and keep it inside the frame. */
export function applyCaptionOffset(baseY: number, offset: number): number {
	const safeBase = Number.isFinite(baseY) ? baseY : 50;
	const safeOffset = Number.isFinite(offset) ? offset : 0;
	return Math.min(100, Math.max(0, safeBase + safeOffset));
}

/** Effective Y delta for export, matching applyCaptionOffset on the preview. */
export function getCaptionOffsetDelta(baseY: number, offset: number): number {
	const safeBase = Number.isFinite(baseY) ? baseY : 50;
	return applyCaptionOffset(safeBase, offset) - safeBase;
}
