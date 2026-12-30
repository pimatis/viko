// Pure geometry for snapping a visual layer inside the canvas to one of nine
// anchors (3x3 grid). Positions are returned in the same frame-percentage
// centre coordinates as VisualTransform.x/y and layouts.ts (50,50 = centred).
//
// The layer box is the full frame, scaled around its centre and rotated about
// that same centre (see Player.svelte getTransformStyle and export
// drawClipOnCanvas). Its visible media rectangle at scale 1 is `content`
// (frame fractions), so letterboxed media aligns by its visible edge, matching
// layouts.ts corner PIP presets.
//
// With rotation, the target is the axis-aligned bounding box of the rotated
// visible rectangle, converted to frame fractions using the project aspect
// ratio. This means a 16:9 frame rotated 90deg in a 16:9 project matches the
// 9:16-sized box it actually occupies.
//
// Invalid or non-positive scales fall back to 1 so the layer remains safe to
// position instead of collapsing to a point.

import type { Clip } from './timeline';
import type { LayoutAspect, LayoutContentRect } from './layouts';

export type AlignHorizontal = 'left' | 'center' | 'right';
export type AlignVertical = 'top' | 'middle' | 'bottom';

export type CanvasAlignAnchor =
	| 'top-left'
	| 'top'
	| 'top-right'
	| 'left'
	| 'center'
	| 'right'
	| 'bottom-left'
	| 'bottom'
	| 'bottom-right';

/** anchors in visual 3x3 grid order: top row, middle row, bottom row */
export const CANVAS_ALIGN_ANCHORS: CanvasAlignAnchor[] = [
	'top-left',
	'top',
	'top-right',
	'left',
	'center',
	'right',
	'bottom-left',
	'bottom',
	'bottom-right'
];

const ANCHOR_PARTS: Record<
	CanvasAlignAnchor,
	{ horizontal: AlignHorizontal; vertical: AlignVertical }
> = {
	'top-left': { horizontal: 'left', vertical: 'top' },
	top: { horizontal: 'center', vertical: 'top' },
	'top-right': { horizontal: 'right', vertical: 'top' },
	left: { horizontal: 'left', vertical: 'middle' },
	center: { horizontal: 'center', vertical: 'middle' },
	right: { horizontal: 'right', vertical: 'middle' },
	'bottom-left': { horizontal: 'left', vertical: 'bottom' },
	bottom: { horizontal: 'center', vertical: 'bottom' },
	'bottom-right': { horizontal: 'right', vertical: 'bottom' }
};

const FULL_FRAME_CONTENT: LayoutContentRect = { x: 0, y: 0, width: 1, height: 1 };

export type CanvasAlignOptions = {
	scale: number;
	rotation?: number;
	/** project aspect ratio; converts the rotated box to frame fractions */
	aspect?: LayoutAspect;
	/** visible media rectangle at scale 1 as frame fractions */
	content?: LayoutContentRect;
};

export type CanvasAlignPosition = { x: number; y: number };

function safePositive(value: number, fallback: number): number {
	return Number.isFinite(value) && value > 0 ? value : fallback;
}

function safeAspect(aspect: LayoutAspect | undefined): LayoutAspect {
	if (!aspect) return { width: 16, height: 9 };
	return {
		width: safePositive(aspect.width, 16),
		height: safePositive(aspect.height, 9)
	};
}

function normalizeContent(content: LayoutContentRect | undefined): LayoutContentRect {
	if (!content) return FULL_FRAME_CONTENT;
	return {
		x: Number.isFinite(content.x) ? content.x : 0,
		y: Number.isFinite(content.y) ? content.y : 0,
		width: safePositive(content.width, 1),
		height: safePositive(content.height, 1)
	};
}

function roundValue(value: number): number {
	return Math.round(value * 10000) / 10000;
}

export function getAnchorParts(anchor: CanvasAlignAnchor): {
	horizontal: AlignHorizontal;
	vertical: AlignVertical;
} {
	return ANCHOR_PARTS[anchor];
}

/**
 * Position (frame-percentage centre X/Y, matching VisualTransform.x/y) that
 * snaps the layer's visible box to the requested canvas anchor.
 */
export function alignLayerToAnchor(
	anchor: CanvasAlignAnchor,
	options: CanvasAlignOptions
): CanvasAlignPosition {
	const { horizontal, vertical } = ANCHOR_PARTS[anchor];
	const scale = safePositive(options.scale, 1);
	const rotation = Number.isFinite(options.rotation) ? (options.rotation ?? 0) : 0;
	const aspect = safeAspect(options.aspect);
	const content = normalizeContent(options.content);
	const aspectRatio = aspect.width / aspect.height;

	const radians = (rotation * Math.PI) / 180;
	const cos = Math.cos(radians);
	const sin = Math.sin(radians);
	const absCos = Math.abs(cos);
	const absSin = Math.abs(sin);

	// half extents of the rotated visible rectangle in frame fractions
	const halfWidth =
		scale * ((content.width / 2) * absCos + (content.height / 2 / aspectRatio) * absSin);
	const halfHeight =
		scale * ((content.width / 2) * aspectRatio * absSin + (content.height / 2) * absCos);

	// visible rectangle centre relative to the layer centre, after scale+rotation
	const offsetX =
		scale *
		(cos * (content.x + content.width / 2 - 0.5) -
			(sin * (content.y + content.height / 2 - 0.5)) / aspectRatio);
	const offsetY =
		scale *
		(sin * (content.x + content.width / 2 - 0.5) * aspectRatio +
			cos * (content.y + content.height / 2 - 0.5));

	const centerX =
		horizontal === 'left'
			? halfWidth - offsetX
			: horizontal === 'right'
				? 1 - halfWidth - offsetX
				: 0.5 - offsetX;
	const centerY =
		vertical === 'top'
			? halfHeight - offsetY
			: vertical === 'bottom'
				? 1 - halfHeight - offsetY
				: 0.5 - offsetY;

	return { x: roundValue(centerX * 100), y: roundValue(centerY * 100) };
}

/**
 * Writes an aligned base position onto a clip while leaving any existing
 * keyframes untouched. The keyframed animation keeps playing, but its base
 * value (used outside keyframed spans) now matches the alignment.
 */
export function applyCanvasAlignToClip(clip: Clip, position: CanvasAlignPosition): Clip {
	const current = clip.visualTransform;
	const currentX = Number.isFinite(current?.x) ? (current?.x ?? 50) : 50;
	const currentY = Number.isFinite(current?.y) ? (current?.y ?? 50) : 50;
	const x = Number.isFinite(position.x) ? Math.min(150, Math.max(-50, position.x)) : 50;
	const y = Number.isFinite(position.y) ? Math.min(150, Math.max(-50, position.y)) : 50;
	if (x === currentX && y === currentY) return clip;
	const base = {
		x: 50,
		y: 50,
		scale: 1,
		rotation: 0,
		flipX: false,
		flipY: false,
		blendMode: 'normal' as const,
		...(current ?? {})
	};
	return {
		...clip,
		visualTransform: { ...base, x, y }
	};
}
