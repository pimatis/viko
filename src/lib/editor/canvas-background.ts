// flat canvas background colour for the project frame: fills the base layer
// behind clips, and can be limited to timeline gaps so an active clip keeps
// black bars and transparent areas black.

export type CanvasBackgroundSettings = {
	color: string;
	gapsOnly: boolean;
};

export const CANVAS_BACKGROUND_DEFAULT_COLOR = '#000000';
const CANVAS_BACKGROUND_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

export const DEFAULT_CANVAS_BACKGROUND_SETTINGS: CanvasBackgroundSettings = {
	color: CANVAS_BACKGROUND_DEFAULT_COLOR,
	gapsOnly: false
};

/** accept only opaque 6-digit hex colours, normalised to lowercase */
export function normalizeCanvasBackgroundColor(value: unknown): string {
	if (typeof value !== 'string' || !CANVAS_BACKGROUND_COLOR_PATTERN.test(value)) {
		return CANVAS_BACKGROUND_DEFAULT_COLOR;
	}
	return value.toLowerCase();
}

/** resolve stored project fields, defaulting older projects to black */
export function getCanvasBackgroundSettings(
	source?:
		| { canvasBackgroundColor?: unknown; canvasBackgroundGapsOnly?: unknown }
		| null
): CanvasBackgroundSettings {
	return {
		color: normalizeCanvasBackgroundColor(source?.canvasBackgroundColor),
		gapsOnly: source?.canvasBackgroundGapsOnly === true
	};
}

/** colour used to fill the frame base; gaps-only keeps black under an active clip */
export function resolveCanvasBackgroundColor(
	settings: CanvasBackgroundSettings | null | undefined,
	hasActiveVisualClip: boolean
): string {
	const color = normalizeCanvasBackgroundColor(settings?.color);
	if (settings?.gapsOnly === true && hasActiveVisualClip) {
		return CANVAS_BACKGROUND_DEFAULT_COLOR;
	}
	return color;
}
