import type { MessageKey } from '$lib/i18n/en';
import {
	DEFAULT_SHAPE_STYLE,
	getShapeGeometry,
	normalizeShapeStyle,
	type ShapeStyle
} from './shapes';
import { DEFAULT_TITLE_TEXT_STYLE, TITLE_DEFAULT_DURATION, type TextStyle } from './text';
import type { Clip } from './timeline';

// Ready-made lower thirds: each preset builds one editable title clip and one
// background shape clip, both sitting in the lower third of the frame. The
// geometry helper below is the single source for where the shape box and text
// anchor land, and the same numbers drive preview + export.
export type LowerThirdPresetId = 'bar' | 'minimal' | 'accent';

export const LOWER_THIRD_DEFAULT_TITLE = 'Name / Title';
export const LOWER_THIRD_DEFAULT_DURATION = TITLE_DEFAULT_DURATION;
export const LOWER_THIRD_BOTTOM_THIRD_START = 2 / 3;

export type LowerThirdPosition = {
	// center of the preset in frame percent, matching visualTransform x/y
	x: number;
	y: number;
};

export type LowerThirdPreset = {
	id: LowerThirdPresetId;
	labelKey: MessageKey;
	shapeStyle: ShapeStyle;
	textStyle: TextStyle;
	position: LowerThirdPosition;
};

type LowerThirdPresetDefinition = Omit<LowerThirdPreset, 'textStyle'> & {
	textStyle: Partial<TextStyle>;
};

const PRESET_DEFINITIONS: LowerThirdPresetDefinition[] = [
	{
		id: 'bar',
		labelKey: 'lowerThirdBar',
		position: { x: 50, y: 80 },
		shapeStyle: {
			...DEFAULT_SHAPE_STYLE,
			kind: 'rectangle',
			fill: '#111827',
			strokeColor: '#ffffff',
			strokeWidth: 0,
			radius: 14,
			opacity: 0.88,
			widthRatio: 0.6,
			heightRatio: 0.14
		},
		textStyle: {
			fontFamily: 'Inter Variable',
			fontSize: 38,
			fontWeight: 600,
			color: '#ffffff',
			letterSpacing: 0.4,
			lineHeight: 1.15
		}
	},
	{
		id: 'minimal',
		labelKey: 'lowerThirdMinimal',
		position: { x: 50, y: 82 },
		shapeStyle: {
			...DEFAULT_SHAPE_STYLE,
			kind: 'rectangle',
			fill: '#f8fafc',
			strokeColor: '#111827',
			strokeWidth: 0,
			radius: 8,
			opacity: 0.94,
			widthRatio: 0.38,
			heightRatio: 0.11
		},
		textStyle: {
			fontFamily: 'Montserrat Variable',
			fontSize: 32,
			fontWeight: 600,
			color: '#111827',
			letterSpacing: 1,
			lineHeight: 1.15
		}
	},
	{
		id: 'accent',
		labelKey: 'lowerThirdAccent',
		position: { x: 50, y: 80 },
		shapeStyle: {
			...DEFAULT_SHAPE_STYLE,
			kind: 'rectangle',
			fill: '#2563eb',
			strokeColor: '#ffffff',
			strokeWidth: 0,
			radius: 48,
			opacity: 0.97,
			widthRatio: 0.56,
			heightRatio: 0.13
		},
		textStyle: {
			fontFamily: 'Space Grotesk',
			fontSize: 34,
			fontWeight: 700,
			color: '#ffffff',
			textTransform: 'uppercase',
			letterSpacing: 1.2,
			lineHeight: 1.15
		}
	}
];

export const LOWER_THIRD_PRESETS: readonly LowerThirdPreset[] = PRESET_DEFINITIONS.map(
	(preset) => ({
		id: preset.id,
		labelKey: preset.labelKey,
		position: { ...preset.position },
		shapeStyle: normalizeShapeStyle(preset.shapeStyle),
		textStyle: {
			...DEFAULT_TITLE_TEXT_STYLE,
			...preset.textStyle,
			backgroundColor: 'transparent',
			textAlign: 'center',
			backgroundEnabled: false,
			shadowEnabled: false
		}
	})
);

export function getLowerThirdPreset(presetId: LowerThirdPresetId): LowerThirdPreset | null {
	return LOWER_THIRD_PRESETS.find((preset) => preset.id === presetId) ?? null;
}

export type LowerThirdGeometry = {
	shape: {
		left: number;
		top: number;
		width: number;
		height: number;
		radius: number;
		centerX: number;
		centerY: number;
	};
	text: {
		centerX: number;
		centerY: number;
	};
	bottomThirdTop: number;
	insideLowerThird: boolean;
};

// resolve the shape box and the text anchor for a preset on any output frame.
// preview and export both read visualTransform x/y percentages, so the box
// center sits at that percentage and the text is centered on the same point.
export function getLowerThirdGeometry(
	presetId: LowerThirdPresetId,
	canvasWidth: number,
	canvasHeight: number
): LowerThirdGeometry | null {
	const preset = getLowerThirdPreset(presetId);
	if (!preset) return null;
	if (
		!Number.isFinite(canvasWidth) ||
		!Number.isFinite(canvasHeight) ||
		canvasWidth <= 0 ||
		canvasHeight <= 0
	) {
		return null;
	}
	const box = getShapeGeometry(preset.shapeStyle, canvasWidth, canvasHeight);
	const centerX = (preset.position.x / 100) * canvasWidth;
	const centerY = (preset.position.y / 100) * canvasHeight;
	const left = centerX - box.width / 2;
	const top = centerY - box.height / 2;
	const bottomThirdTop = canvasHeight * LOWER_THIRD_BOTTOM_THIRD_START;
	return {
		shape: {
			left,
			top,
			width: box.width,
			height: box.height,
			radius: box.radius,
			centerX,
			centerY
		},
		text: { centerX, centerY },
		bottomThirdTop,
		insideLowerThird:
			top >= bottomThirdTop && top + box.height <= canvasHeight && centerY >= bottomThirdTop
	};
}

export type LowerThirdClipIds = {
	shapeId: string;
	textId: string;
};

export type LowerThirdClipOptions = {
	ids: LowerThirdClipIds;
	startTime: number;
	duration?: number;
	shapeName: string;
};

// build the editable pair of clips for one preset. pure: the caller owns the
// ids and timing so the whole pair fits into one insert request / undo step.
export function buildLowerThirdClips(
	presetId: LowerThirdPresetId,
	options: LowerThirdClipOptions
): Clip[] | null {
	const preset = getLowerThirdPreset(presetId);
	if (!preset) return null;
	const { ids, shapeName } = options;
	if (!ids?.shapeId || !ids?.textId) return null;
	const startTime =
		Number.isFinite(options.startTime) && options.startTime > 0 ? options.startTime : 0;
	const duration =
		Number.isFinite(options.duration) && (options.duration ?? 0) > 0
			? (options.duration as number)
			: LOWER_THIRD_DEFAULT_DURATION;
	const visualTransform = {
		x: preset.position.x,
		y: preset.position.y,
		scale: 1,
		rotation: 0,
		flipX: false,
		flipY: false,
		blendMode: 'normal' as const
	};
	const shapeClip: Clip = {
		id: ids.shapeId,
		name: shapeName.trim() || 'Lower third background',
		startTime,
		duration,
		sourceInstanceId: ids.shapeId,
		shapeStyle: { ...preset.shapeStyle },
		visualTransform: { ...visualTransform }
	};
	const textClip: Clip = {
		id: ids.textId,
		name: LOWER_THIRD_DEFAULT_TITLE,
		startTime,
		duration,
		sourceInstanceId: ids.textId,
		textStyle: { ...preset.textStyle },
		visualTransform: { ...visualTransform }
	};
	// background first, title second; the caller places them so the title
	// draws above its background in both preview and export
	return [shapeClip, textClip];
}
