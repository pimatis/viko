import { SAFE_COLOR_PATTERN } from './constants';

// Visual clip decoration: border, corner radius and drop shadow for media
// layers. Sizes are stored in pixels relative to a 1080px short edge, so the
// preview canvas and the export canvas scale them by the same ratio and match
// at any output resolution. All values are neutral by default.

export type ClipBorderStyle = {
	enabled: boolean;
	width: number;
	color: string;
};

export type ClipShadowStyle = {
	enabled: boolean;
	color: string;
	blur: number;
	offsetX: number;
	offsetY: number;
	opacity: number;
};

export type ClipVisualStyle = {
	border: ClipBorderStyle;
	cornerRadius: number;
	shadow: ClipShadowStyle;
};

export const MAX_CLIP_BORDER_WIDTH = 100;
export const MAX_CLIP_CORNER_RADIUS = 100;
export const MAX_CLIP_SHADOW_BLUR = 100;
export const MAX_CLIP_SHADOW_OFFSET = 100;
export const CLIP_STYLE_REFERENCE_SHORT_EDGE = 1080;

export const DEFAULT_CLIP_VISUAL_STYLE: ClipVisualStyle = {
	border: { enabled: false, width: 6, color: '#ffffff' },
	cornerRadius: 0,
	shadow: {
		enabled: false,
		color: '#000000',
		blur: 24,
		offsetX: 10,
		offsetY: 12,
		opacity: 0.5
	}
};

function bounded(value: unknown, min: number, max: number, fallback: number): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
	return Math.min(max, Math.max(min, value));
}

function safeColor(value: unknown, fallback: string): string {
	if (typeof value !== 'string' || !SAFE_COLOR_PATTERN.test(value)) return fallback;
	return value.toLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeClipVisualStyle(value: unknown): ClipVisualStyle {
	const input = isRecord(value) ? value : {};
	const border = isRecord(input.border) ? input.border : {};
	const shadow = isRecord(input.shadow) ? input.shadow : {};
	return {
		border: {
			enabled: border.enabled === true,
			width: bounded(
				border.width,
				0,
				MAX_CLIP_BORDER_WIDTH,
				DEFAULT_CLIP_VISUAL_STYLE.border.width
			),
			color: safeColor(border.color, DEFAULT_CLIP_VISUAL_STYLE.border.color)
		},
		cornerRadius: bounded(input.cornerRadius, 0, MAX_CLIP_CORNER_RADIUS, 0),
		shadow: {
			enabled: shadow.enabled === true,
			color: safeColor(shadow.color, DEFAULT_CLIP_VISUAL_STYLE.shadow.color),
			blur: bounded(shadow.blur, 0, MAX_CLIP_SHADOW_BLUR, DEFAULT_CLIP_VISUAL_STYLE.shadow.blur),
			offsetX: bounded(
				shadow.offsetX,
				-MAX_CLIP_SHADOW_OFFSET,
				MAX_CLIP_SHADOW_OFFSET,
				DEFAULT_CLIP_VISUAL_STYLE.shadow.offsetX
			),
			offsetY: bounded(
				shadow.offsetY,
				-MAX_CLIP_SHADOW_OFFSET,
				MAX_CLIP_SHADOW_OFFSET,
				DEFAULT_CLIP_VISUAL_STYLE.shadow.offsetY
			),
			opacity: bounded(shadow.opacity, 0, 1, DEFAULT_CLIP_VISUAL_STYLE.shadow.opacity)
		}
	};
}

export function cloneClipVisualStyle(style: ClipVisualStyle): ClipVisualStyle {
	return {
		border: { ...style.border },
		cornerRadius: style.cornerRadius,
		shadow: { ...style.shadow }
	};
}

export function isClipVisualStyleActive(style: ClipVisualStyle | undefined | null): boolean {
	if (!style) return false;
	return style.border.enabled || style.shadow.enabled || style.cornerRadius > 0;
}

type ClipStyleMetrics = {
	radius: number;
	borderEnabled: boolean;
	borderWidth: number;
	borderColor: string;
	shadowEnabled: boolean;
	shadowColor: string;
	shadowBlur: number;
	shadowOffsetX: number;
	shadowOffsetY: number;
	shadowOpacity: number;
};

// resolve stored 1080p-reference pixels to the target canvas dimensions
export function getClipStyleMetrics(
	style: ClipVisualStyle,
	width: number,
	height: number
): ClipStyleMetrics {
	const unit = Math.min(width, height) / CLIP_STYLE_REFERENCE_SHORT_EDGE;
	const maxRadius = Math.min(width, height) / 2;
	return {
		radius: Math.min(maxRadius, Math.max(0, style.cornerRadius) * unit),
		borderEnabled: style.border.enabled,
		borderWidth: Math.max(0, style.border.width) * unit,
		borderColor: style.border.color,
		shadowEnabled: style.shadow.enabled,
		shadowColor: style.shadow.color,
		shadowBlur: Math.max(0, style.shadow.blur) * unit,
		shadowOffsetX: style.shadow.offsetX * unit,
		shadowOffsetY: style.shadow.offsetY * unit,
		shadowOpacity: Math.min(1, Math.max(0, style.shadow.opacity))
	};
}

function roundedRectPath(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	width: number,
	height: number,
	radius: number
) {
	const r = Math.max(0, Math.min(radius, width / 2, height / 2));
	ctx.beginPath();
	if (r <= 0) {
		ctx.rect(x, y, width, height);
		return;
	}
	ctx.moveTo(x + r, y);
	ctx.lineTo(x + width - r, y);
	ctx.arcTo(x + width, y, x + width, y + r, r);
	ctx.lineTo(x + width, y + height - r);
	ctx.arcTo(x + width, y + height, x + width - r, y + height, r);
	ctx.lineTo(x + r, y + height);
	ctx.arcTo(x, y + height, x, y + height - r, r);
	ctx.lineTo(x, y + r);
	ctx.arcTo(x, y, x + r, y, r);
	ctx.closePath();
}

function colorWithOpacity(hex: string, opacity: number): string {
	const match = hex.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i);
	const alpha = Math.min(1, Math.max(0, opacity));
	if (!match) return `rgba(0, 0, 0, ${alpha})`;
	const red = parseInt(match[1], 16);
	const green = parseInt(match[2], 16);
	const blue = parseInt(match[3], 16);
	return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

// CSS values for the preview layer box, using the same scaled metrics as the
// canvas exporter so border width, radius and shadow line up in both.
export function getClipStyleCss(
	style: ClipVisualStyle,
	width: number,
	height: number
): { borderRadius?: string; boxShadow?: string; border?: string } {
	if (!isClipVisualStyleActive(style)) return {};
	const metrics = getClipStyleMetrics(style, width, height);
	const shadows: string[] = [];
	if (metrics.shadowEnabled && metrics.shadowOpacity > 0) {
		shadows.push(
			`${metrics.shadowOffsetX}px ${metrics.shadowOffsetY}px ${metrics.shadowBlur}px ${colorWithOpacity(
				metrics.shadowColor,
				metrics.shadowOpacity
			)}`
		);
	}
	return {
		borderRadius: metrics.radius > 0 ? `${metrics.radius}px` : undefined,
		boxShadow: shadows.length > 0 ? shadows.join(', ') : undefined,
		border:
			metrics.borderEnabled && metrics.borderWidth > 0
				? `${metrics.borderWidth}px solid ${metrics.borderColor}`
				: undefined
	};
}

// composite already-rendered clip content (media, framing, region mask, chroma
// key and grading applied) with its corner radius, drop shadow and border. The
// result is built on one transparent canvas and drawn in one call so layer
// opacity, blend mode and CSS filters apply uniformly to content and style.
export function drawStyledClipContent(
	targetCtx: CanvasRenderingContext2D,
	contentCanvas: HTMLCanvasElement,
	width: number,
	height: number,
	style: ClipVisualStyle
) {
	const metrics = getClipStyleMetrics(style, width, height);
	// pad the styled canvas when a shadow is on, so the shadow can extend past
	// the layer frame into the surrounding output frame (and survive transforms)
	const bleed =
		metrics.shadowEnabled && metrics.shadowOpacity > 0
			? Math.ceil(
					Math.max(Math.abs(metrics.shadowOffsetX), Math.abs(metrics.shadowOffsetY)) +
						metrics.shadowBlur * 2 +
						metrics.borderWidth +
						2
				)
			: 0;
	const styled = document.createElement('canvas');
	styled.width = width + bleed * 2;
	styled.height = height + bleed * 2;
	const ctx = styled.getContext('2d');
	if (!ctx) {
		targetCtx.drawImage(contentCanvas, 0, 0);
		return;
	}

	if (metrics.shadowEnabled && metrics.shadowOpacity > 0) {
		const shadowCanvas = document.createElement('canvas');
		shadowCanvas.width = styled.width;
		shadowCanvas.height = styled.height;
		const shadowCtx = shadowCanvas.getContext('2d');
		if (shadowCtx) {
			shadowCtx.save();
			shadowCtx.fillStyle = '#000000';
			shadowCtx.shadowColor = colorWithOpacity(metrics.shadowColor, metrics.shadowOpacity);
			shadowCtx.shadowBlur = metrics.shadowBlur;
			shadowCtx.shadowOffsetX = metrics.shadowOffsetX;
			shadowCtx.shadowOffsetY = metrics.shadowOffsetY;
			roundedRectPath(shadowCtx, bleed, bleed, width, height, metrics.radius);
			shadowCtx.fill();
			shadowCtx.restore();
			// remove the source shape, leaving only the shadow behind the layer
			shadowCtx.globalCompositeOperation = 'destination-out';
			roundedRectPath(shadowCtx, bleed, bleed, width, height, metrics.radius);
			shadowCtx.fillStyle = '#000000';
			shadowCtx.fill();
			ctx.drawImage(shadowCanvas, 0, 0);
		}
	}

	ctx.save();
	roundedRectPath(ctx, bleed, bleed, width, height, metrics.radius);
	ctx.clip();
	ctx.drawImage(contentCanvas, bleed, bleed);
	ctx.restore();

	if (metrics.borderEnabled && metrics.borderWidth > 0) {
		const borderWidth = Math.min(metrics.borderWidth, Math.min(width, height) / 2);
		const inset = borderWidth / 2;
		const radius = Math.max(0, metrics.radius - inset);
		ctx.save();
		ctx.strokeStyle = metrics.borderColor;
		ctx.lineWidth = borderWidth;
		roundedRectPath(
			ctx,
			bleed + inset,
			bleed + inset,
			Math.max(0, width - borderWidth),
			Math.max(0, height - borderWidth),
			radius
		);
		ctx.stroke();
		ctx.restore();
	}

	targetCtx.drawImage(styled, -bleed, -bleed);
}
