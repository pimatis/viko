import type { MessageKey } from '$lib/i18n/en';
// overlay shape item: a shape clip sits on a title track next to text overlays.
// position, scale and rotation come from the clip's visualTransform; the style
// below holds the shape-specific look. sizes are baseline px at a 500px-high
// frame, so the preview and the export canvas resolve the same numbers.

export type ShapeKind = 'rectangle' | 'ellipse' | 'line' | 'arrow';

export const SHAPE_KINDS: { kind: ShapeKind; label: MessageKey }[] = [
	{ kind: 'rectangle', label: 'rectangle' },
	{ kind: 'ellipse', label: 'ellipse' },
	{ kind: 'line', label: 'line' },
	{ kind: 'arrow', label: 'arrow' }
];

export type ShapeStyle = {
	kind: ShapeKind;
	// hex color or 'transparent' (no fill)
	fill: string;
	strokeColor: string;
	strokeWidth: number;
	radius: number;
	opacity: number;
	thickness: number;
	// optional size overrides as fractions of the output frame; the defaults
	// below keep every existing shape unchanged too
	widthRatio?: number;
	heightRatio?: number;
};

export const DEFAULT_SHAPE_STYLE: ShapeStyle = {
	kind: 'rectangle',
	fill: '#3b82f6',
	strokeColor: '#ffffff',
	strokeWidth: 0,
	radius: 16,
	opacity: 1,
	thickness: 10
};

export function createShapeStyle(kind: ShapeKind): ShapeStyle {
	if (kind === 'line' || kind === 'arrow') {
		return {
			...DEFAULT_SHAPE_STYLE,
			kind,
			fill: 'transparent',
			strokeColor: '#ffffff',
			strokeWidth: 0,
			thickness: 10
		};
	}
	if (kind === 'ellipse') {
		return { ...DEFAULT_SHAPE_STYLE, kind, fill: '#f59e0b', radius: 0 };
	}
	return { ...DEFAULT_SHAPE_STYLE, kind };
}

export function getShapeLabel(kind: ShapeKind): string {
	return SHAPE_KINDS.find((item) => item.kind === kind)?.label ?? 'Shape';
}

export function isShapeKind(value: unknown): value is ShapeKind {
	return value === 'rectangle' || value === 'ellipse' || value === 'line' || value === 'arrow';
}

export function clampShapeNumber(value: number, min: number, max: number): number {
	if (!Number.isFinite(value)) return min;
	return Math.min(max, Math.max(min, value));
}

export function normalizeShapeStyle(value: unknown, fallbackKind: ShapeKind = 'rectangle'): ShapeStyle {
	const input = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
	const kind = isShapeKind(input.kind) ? input.kind : fallbackKind;
	const color = (raw: unknown, fallback: string) =>
		typeof raw === 'string' && /^#[0-9a-f]{6}$/i.test(raw) ? raw.toLowerCase() : fallback;
	const fill =
		input.fill === 'transparent'
			? 'transparent'
			: typeof input.fill === 'string' && /^#[0-9a-f]{6}$/i.test(input.fill)
				? input.fill.toLowerCase()
				: DEFAULT_SHAPE_STYLE.fill;
	const num = (raw: unknown, min: number, max: number, fallback: number) =>
		typeof raw === 'number' && Number.isFinite(raw) ? clampShapeNumber(raw, min, max) : fallback;
	const optionalRatio = (raw: unknown) =>
		typeof raw === 'number' && Number.isFinite(raw) ? clampShapeNumber(raw, 0.02, 3) : undefined;
	const widthRatio = optionalRatio(input.widthRatio);
	const heightRatio = optionalRatio(input.heightRatio);
	return {
		kind,
		fill,
		strokeColor: color(input.strokeColor, DEFAULT_SHAPE_STYLE.strokeColor),
		strokeWidth: num(input.strokeWidth, 0, 40, DEFAULT_SHAPE_STYLE.strokeWidth),
		radius: num(input.radius, 0, 200, DEFAULT_SHAPE_STYLE.radius),
		opacity: num(input.opacity, 0, 1, DEFAULT_SHAPE_STYLE.opacity),
		thickness: num(input.thickness, 1, 80, DEFAULT_SHAPE_STYLE.thickness),
		...(widthRatio !== undefined ? { widthRatio } : {}),
		...(heightRatio !== undefined ? { heightRatio } : {})
	};
}

export type ShapeGeometry = {
	width: number;
	height: number;
	radius: number;
	strokeWidth: number;
	thickness: number;
	arrowHead: number;
};

// box dimensions in frame pixels, centered on the frame. the same numbers drive
// the preview SVG and the export canvas.
export function getShapeGeometry(
	style: ShapeStyle,
	canvasWidth: number,
	canvasHeight: number
): ShapeGeometry {
	const unit = canvasHeight / 500;
	const width = canvasWidth * (style.widthRatio ?? 0.36);
	const thickness = Math.max(1, style.thickness * unit);
	if (style.kind === 'line' || style.kind === 'arrow') {
		return {
			width,
			height: thickness,
			radius: 0,
			strokeWidth: 0,
			thickness,
			arrowHead: Math.min(width * 0.3, Math.max(thickness * 3, 18 * unit))
		};
	}
	const height = canvasHeight * (style.heightRatio ?? 0.24);
	return {
		width,
		height,
		radius: Math.min(style.radius * unit, Math.min(width, height) / 2),
		strokeWidth: Math.max(0, style.strokeWidth * unit),
		thickness,
		arrowHead: 0
	};
}
