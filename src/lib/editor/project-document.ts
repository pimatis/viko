import { t } from '$lib/i18n/index.svelte';
import {
	clampBezierControlPoints,
	clampKeyframeValue,
	DEFAULT_BEZIER_POINTS,
	DEFAULT_FRAME_RATE,
	DEFAULT_TRACK_AUDIO_EFFECTS,
	FRAME_RATE,
	FRAME_RATE_OPTIONS,
	isBlendMode,
	KEYFRAME_PROPERTIES,
	reconcileClipTransitions,
	roundToFrame,
	sanitizeClipMask,
	DEFAULT_CLIP_REGION_MASK,
	MAX_REGION_MASK_BLUR,
	clampRegionMaskRect,
	DEFAULT_AUTO_REFRAME,
	clampRegionMaskUnit,
	type AutoReframeSettings,
	type Clip,
	type ClipRegionMask,
	type ClipBackgroundRemoval,
	type KeyframeProperty,
	type Track,
	type TrackAudioEffects
} from '$lib/editor/timeline';
import {
	clampCurvePoints,
	clampFinishFilters,
	clampGradeIntensity,
	clampHdrToneMap,
	clampSecondaryCorrection,
	clampSecondaryPercent,
	clampWheelHue,
	clampWheelSaturation,
	clampWheelStrength,
	DEFAULT_HDR_TONE_MAP,
	DEFAULT_SECONDARY_CORRECTION,
	IDENTITY_CURVE,
	isLutPresetId,
	registerCubeLut,
	type ColorCurvePoint,
	type ColorGrade,
	type ColorWheel,
	type CubeLutRef,
	type FinishFilters,
	type HdrToneMap,
	type SecondaryCorrection,
	type SecondaryPowerWindow
} from '$lib/grading';
import {
	clampChromaSimilarity,
	clampChromaSmoothness,
	clampChromaSpill,
	DEFAULT_CHROMA_KEY
} from '$lib/chroma';
import {
	clampTransitionDuration,
	getEffectPreset,
	isClipTransitionPreset,
	sanitizeCustomEffectSnapshot
} from '$lib/effects';
import { clampBackgroundFeather } from '$lib/background-removal/options';
import { clampDuckAmountDb } from '$lib/audio/ducking';
import { sanitizeClipAudioEnhance } from '$lib/audio/enhance';
import { sanitizeAudioCrossfade } from '$lib/audio/crossfade';
import { reconcileAudioCrossfades } from '$lib/editor/audio-crossfade';
import { normalizeLoudnessTargetLufs } from '$lib/audio/loudness';
import { normalizePeakLimiterCeilingDb } from '$lib/audio/master-limiter';
import type { MediaAsset, MediaFolder } from '$lib/editor/sidebar';
import { STICKER_PRESETS } from '$lib/editor/sidebar';
import { TEXT_PRESETS, TITLE_FONTS, type TextAnimation, type TextStyle } from '$lib/editor/text';
import { DEFAULT_SHAPE_STYLE, normalizeShapeStyle } from '$lib/editor/shapes';
import { normalizeClipVisualStyle, type ClipVisualStyle } from '$lib/editor/clip-style';
import { PLAYER_ASPECT_RATIO_PRESETS, type PlayerAspectRatioMode } from '$lib/editor/player';
import { getExportPreset } from '$lib/export';
import { isCustomExportPresetId } from '$lib/export/custom-presets';
import { normalizeTimecodeBurnInSettings } from '$lib/export/timecode';
import { normalizeStartTimecode } from '$lib/editor/start-timecode';
import { clampFramingOffset, clampFramingZoom } from '$lib/editor/framing';
import { sanitizeCaptionOffset } from '$lib/editor/caption-palettes';
import { clampBlurFillStrength } from '$lib/editor/blur-fill';
import { getCanvasBackgroundSettings } from '$lib/editor/canvas-background';
import { DEFAULT_KARAOKE_STYLE, normalizeKaraokeColor } from '$lib/editor/karaoke';
import { sanitizeTrackHidden } from '$lib/editor/track-visibility';
import { sanitizeClipColorLabel } from '$lib/editor/clip-color-label';
import { sanitizeBrandKit } from '$lib/editor/brand';
import { sanitizeComments } from '$lib/editor/comments';
import type { ProjectDocument } from '$lib/db';
import { SvelteSet } from 'svelte/reactivity';
import {
	MAX_PROJECT_ASSETS,
	MAX_PROJECT_FOLDERS,
	MAX_PROJECT_TIME,
	MAX_PROJECT_TRACKS,
	MAX_TRACK_CLIPS,
	PROJECT_FORMAT,
	PROJECT_VERSION,
	SAFE_COLOR_PATTERN
} from '$lib/editor/constants';

const allowedFonts = new Set([
	...TEXT_PRESETS.map((preset) => preset.textStyle.fontFamily),
	...TITLE_FONTS.map((font) => font.stack)
]);
const allowedTextAnimations = new Set<TextAnimation>(['lower-third-slide', 'lower-third-pop']);
const allowedStickers = new Set(STICKER_PRESETS.map((preset) => preset.sticker));
// older projects stored the glyph itself, and typed emoji are still allowed
const EMOJI_PATTERN = /^\p{Extended_Pictographic}{1,3}$/u;

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isValidAspectRatio(value: unknown): value is { width: number; height: number } {
	return (
		isRecord(value) &&
		typeof value.width === 'number' &&
		Number.isFinite(value.width) &&
		value.width > 0 &&
		typeof value.height === 'number' &&
		Number.isFinite(value.height) &&
		value.height > 0
	);
}

function sanitizeWheel(value: unknown): ColorWheel {
	if (!isRecord(value)) return { hue: 0, saturation: 0, strength: 0 };
	return {
		hue: typeof value.hue === 'number' ? clampWheelHue(value.hue) : 0,
		saturation: typeof value.saturation === 'number' ? clampWheelSaturation(value.saturation) : 0,
		strength: typeof value.strength === 'number' ? clampWheelStrength(value.strength) : 0
	};
}

function sanitizeCurve(value: unknown): ColorCurvePoint[] | null {
	if (!Array.isArray(value)) return null;
	const points: ColorCurvePoint[] = [];
	for (const point of value) {
		if (points.length >= 17) break;
		if (!isRecord(point)) continue;
		if (typeof point.x !== 'number' || typeof point.y !== 'number') continue;
		if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
		points.push({ x: point.x, y: point.y });
	}
	if (points.length < 2) return null;
	return clampCurvePoints(points);
}

function sanitizeSecondary(value: unknown): SecondaryCorrection {
	if (!isRecord(value)) return { ...DEFAULT_SECONDARY_CORRECTION };
	const windowValue = isRecord(value.window) ? value.window : {};
	const window: SecondaryPowerWindow = {
		type: windowValue.type === 'ellipse' || windowValue.type === 'rect' ? windowValue.type : 'full',
		cx: clampSecondaryPercent(typeof windowValue.cx === 'number' ? windowValue.cx : 50, 50),
		cy: clampSecondaryPercent(typeof windowValue.cy === 'number' ? windowValue.cy : 50, 50),
		width: clampSecondaryPercent(
			typeof windowValue.width === 'number' ? windowValue.width : 100,
			100
		),
		height: clampSecondaryPercent(
			typeof windowValue.height === 'number' ? windowValue.height : 100,
			100
		),
		feather: clampSecondaryPercent(
			typeof windowValue.feather === 'number' ? windowValue.feather : 20,
			20
		)
	};
	return clampSecondaryCorrection({
		enabled: value.enabled === true,
		hue: typeof value.hue === 'number' ? value.hue : DEFAULT_SECONDARY_CORRECTION.hue,
		hueRange:
			typeof value.hueRange === 'number' ? value.hueRange : DEFAULT_SECONDARY_CORRECTION.hueRange,
		satCenter:
			typeof value.satCenter === 'number'
				? value.satCenter
				: DEFAULT_SECONDARY_CORRECTION.satCenter,
		satRange:
			typeof value.satRange === 'number' ? value.satRange : DEFAULT_SECONDARY_CORRECTION.satRange,
		lumaCenter:
			typeof value.lumaCenter === 'number'
				? value.lumaCenter
				: DEFAULT_SECONDARY_CORRECTION.lumaCenter,
		lumaRange:
			typeof value.lumaRange === 'number'
				? value.lumaRange
				: DEFAULT_SECONDARY_CORRECTION.lumaRange,
		softness:
			typeof value.softness === 'number' ? value.softness : DEFAULT_SECONDARY_CORRECTION.softness,
		lumaWeight:
			typeof value.lumaWeight === 'number'
				? value.lumaWeight
				: DEFAULT_SECONDARY_CORRECTION.lumaWeight,
		hueShift:
			typeof value.hueShift === 'number' ? value.hueShift : DEFAULT_SECONDARY_CORRECTION.hueShift,
		saturation:
			typeof value.saturation === 'number'
				? value.saturation
				: DEFAULT_SECONDARY_CORRECTION.saturation,
		brightness:
			typeof value.brightness === 'number'
				? value.brightness
				: DEFAULT_SECONDARY_CORRECTION.brightness,
		contrast:
			typeof value.contrast === 'number' ? value.contrast : DEFAULT_SECONDARY_CORRECTION.contrast,
		amount: typeof value.amount === 'number' ? value.amount : DEFAULT_SECONDARY_CORRECTION.amount,
		window
	});
}

function sanitizeCubeLut(value: unknown): CubeLutRef | null {
	if (!isRecord(value)) return null;
	if (typeof value.name !== 'string' || typeof value.source !== 'string') return null;
	const name = value.name.trim().slice(0, 120);
	const source = value.source.slice(0, 400_000);
	if (!name || !source) return null;
	try {
		const lut = registerCubeLut(name, source);
		return { id: lut.id, name: lut.name, source: lut.source };
	} catch {
		return null;
	}
}

function sanitizeFinish(value: unknown): FinishFilters {
	if (!isRecord(value)) return { vignette: 0, grain: 0, sharpen: 0, denoise: 0 };
	return clampFinishFilters({
		vignette: typeof value.vignette === 'number' ? value.vignette : 0,
		grain: typeof value.grain === 'number' ? value.grain : 0,
		sharpen: typeof value.sharpen === 'number' ? value.sharpen : 0,
		denoise: typeof value.denoise === 'number' ? value.denoise : 0
	});
}

function sanitizeHdrToneMap(value: unknown): HdrToneMap {
	if (!isRecord(value)) return { ...DEFAULT_HDR_TONE_MAP };
	return clampHdrToneMap({
		enabled: value.enabled === true,
		mode: value.mode === 'pq' ? 'pq' : 'hlg'
	});
}

function sanitizeColorGrade(value: unknown): ColorGrade | undefined {
	if (!isRecord(value)) return undefined;
	const identity = [...IDENTITY_CURVE];
	const curves = isRecord(value.curves)
		? {
				master: sanitizeCurve(value.curves.master) ?? identity,
				red: sanitizeCurve(value.curves.red) ?? identity,
				green: sanitizeCurve(value.curves.green) ?? identity,
				blue: sanitizeCurve(value.curves.blue) ?? identity
			}
		: { master: identity, red: identity, green: identity, blue: identity };
	return {
		shadows: sanitizeWheel(value.shadows),
		midtones: sanitizeWheel(value.midtones),
		highlights: sanitizeWheel(value.highlights),
		master: sanitizeWheel(value.master),
		curves,
		lutId: typeof value.lutId === 'string' && isLutPresetId(value.lutId) ? value.lutId : null,
		customLut: sanitizeCubeLut(value.customLut),
		secondary: sanitizeSecondary(value.secondary),
		finish: sanitizeFinish(value.finish),
		hdrToneMap: sanitizeHdrToneMap(value.hdrToneMap),
		intensity: typeof value.intensity === 'number' ? clampGradeIntensity(value.intensity) : 100
	};
}

// regional privacy mask: geometry is normalised 0-1 and always kept inside the
// frame, so a damaged document can never place the mask off-screen
function sanitizeRegionMask(value: unknown): ClipRegionMask | undefined {
	if (!isRecord(value)) return undefined;
	const shape = value.shape === 'ellipse' ? 'ellipse' : value.shape === 'rect' ? 'rect' : null;
	const mode =
		value.mode === 'pixelate' || value.mode === 'solid' || value.mode === 'blur'
			? value.mode
			: null;
	if (!shape || !mode) return undefined;
	const base: ClipRegionMask = {
		...DEFAULT_CLIP_REGION_MASK,
		shape,
		mode,
		x: clampRegionMaskUnit(value.x, DEFAULT_CLIP_REGION_MASK.x),
		y: clampRegionMaskUnit(value.y, DEFAULT_CLIP_REGION_MASK.y),
		w: clampRegionMaskUnit(value.w, DEFAULT_CLIP_REGION_MASK.w),
		h: clampRegionMaskUnit(value.h, DEFAULT_CLIP_REGION_MASK.h),
		feather: clampRegionMaskUnit(value.feather, DEFAULT_CLIP_REGION_MASK.feather),
		invert: value.invert === true,
		follow: value.follow === true,
		blurAmount:
			typeof value.blurAmount === 'number' && Number.isFinite(value.blurAmount)
				? Math.min(MAX_REGION_MASK_BLUR, Math.max(1, value.blurAmount))
				: DEFAULT_CLIP_REGION_MASK.blurAmount,
		color:
			typeof value.color === 'string' && SAFE_COLOR_PATTERN.test(value.color)
				? value.color
				: DEFAULT_CLIP_REGION_MASK.color
	};
	return clampRegionMaskRect(base);
}

function sanitizeClipVisualStyle(value: unknown): ClipVisualStyle | undefined {
	if (!isRecord(value)) return undefined;
	return normalizeClipVisualStyle(value);
}

// offline background mask stored in the project document: only our PNG mask
// data URLs are accepted, with a size cap so damaged files cannot bloat memory
const MAX_BACKGROUND_MASK_DATA_URL = 1_500_000;

function sanitizeBackgroundRemoval(value: unknown): ClipBackgroundRemoval | undefined {
	if (!isRecord(value) || !isRecord(value.mask)) return undefined;
	const dataUrl = value.mask.dataUrl;
	if (
		typeof dataUrl !== 'string' ||
		!dataUrl.startsWith('data:image/png;base64,') ||
		dataUrl.length > MAX_BACKGROUND_MASK_DATA_URL
	) {
		return undefined;
	}
	const width = value.mask.width;
	const height = value.mask.height;
	if (
		typeof width !== 'number' ||
		!Number.isInteger(width) ||
		width < 1 ||
		width > 2048 ||
		typeof height !== 'number' ||
		!Number.isInteger(height) ||
		height < 1 ||
		height > 2048
	) {
		return undefined;
	}
	const sourceTime =
		typeof value.mask.sourceTime === 'number' &&
		Number.isFinite(value.mask.sourceTime) &&
		value.mask.sourceTime >= 0
			? roundToFrame(value.mask.sourceTime)
			: 0;
	return {
		enabled: value.enabled === true,
		feather: clampBackgroundFeather(value.feather),
		mask: { dataUrl, width, height, sourceTime }
	};
}

function sanitizeAutoReframe(value: unknown): AutoReframeSettings | undefined {
	if (!isRecord(value)) return undefined;
	return {
		enabled: value.enabled === true,
		strength:
			typeof value.strength === 'number' && Number.isFinite(value.strength)
				? clampRegionMaskUnit(value.strength, DEFAULT_AUTO_REFRAME.strength)
				: DEFAULT_AUTO_REFRAME.strength
	};
}

function sanitizeClip(value: unknown): Clip | null {
	if (!isRecord(value)) return null;
	if (typeof value.id !== 'string' || typeof value.name !== 'string') return null;
	if (typeof value.startTime !== 'number' || typeof value.duration !== 'number') return null;
	if (!Number.isFinite(value.startTime) || !Number.isFinite(value.duration)) return null;
	if (
		value.startTime < 0 ||
		value.startTime > MAX_PROJECT_TIME ||
		value.duration <= 0 ||
		value.duration > MAX_PROJECT_TIME
	) {
		return null;
	}
	const clipDuration = value.duration;
	const optionalNumber = (input: unknown, min: number, max: number): number | undefined =>
		typeof input === 'number' && Number.isFinite(input) && input >= min && input <= max
			? input
			: undefined;
	const optionalColor = (input: unknown): string | undefined =>
		typeof input === 'string' && SAFE_COLOR_PATTERN.test(input) ? input : undefined;
	const textStyle = isRecord(value.textStyle)
		? {
				fontFamily: value.textStyle.fontFamily,
				fontSize: value.textStyle.fontSize,
				fontWeight: value.textStyle.fontWeight,
				color: value.textStyle.color,
				backgroundColor: value.textStyle.backgroundColor,
				textAlign: value.textStyle.textAlign,
				textTransform: value.textStyle.textTransform,
				outlineColor:
					typeof value.textStyle.outlineColor === 'string' &&
					SAFE_COLOR_PATTERN.test(value.textStyle.outlineColor)
						? value.textStyle.outlineColor
						: undefined,
				italic: value.textStyle.italic === true,
				opacity: optionalNumber(value.textStyle.opacity, 0, 1),
				lineHeight: optionalNumber(value.textStyle.lineHeight, 0.8, 3),
				letterSpacing: optionalNumber(value.textStyle.letterSpacing, -20, 60),
				backgroundEnabled: value.textStyle.backgroundEnabled === true,
				backgroundPadding: optionalNumber(value.textStyle.backgroundPadding, 0, 80),
				backgroundRadius: optionalNumber(value.textStyle.backgroundRadius, 0, 80),
				shadowEnabled: value.textStyle.shadowEnabled === true,
				shadowColor: optionalColor(value.textStyle.shadowColor),
				shadowBlur: optionalNumber(value.textStyle.shadowBlur, 0, 60),
				shadowOffsetX: optionalNumber(value.textStyle.shadowOffsetX, -60, 60),
				shadowOffsetY: optionalNumber(value.textStyle.shadowOffsetY, -60, 60),
				outlineWidth: typeof value.textStyle.outlineWidth === 'number' &&
					value.textStyle.outlineWidth >= 0 &&
					value.textStyle.outlineWidth <= 40
						? value.textStyle.outlineWidth
						: undefined
			}
		: null;
	const validTextStyle =
		textStyle &&
		allowedFonts.has(textStyle.fontFamily as TextStyle['fontFamily']) &&
		typeof textStyle.fontSize === 'number' &&
		textStyle.fontSize >= 8 &&
		textStyle.fontSize <= 200 &&
		typeof textStyle.fontWeight === 'number' &&
		textStyle.fontWeight >= 100 &&
		textStyle.fontWeight <= 900 &&
		typeof textStyle.color === 'string' &&
		SAFE_COLOR_PATTERN.test(textStyle.color) &&
		typeof textStyle.backgroundColor === 'string' &&
		(textStyle.backgroundColor === 'transparent' ||
			SAFE_COLOR_PATTERN.test(textStyle.backgroundColor)) &&
		['left', 'center', 'right'].includes(String(textStyle.textAlign)) &&
		['none', 'uppercase'].includes(String(textStyle.textTransform));
	const effects = Array.isArray(value.effects)
		? value.effects.flatMap((effect) => {
				if (!isRecord(effect)) return [];
				if (typeof effect.id !== 'string' || typeof effect.presetId !== 'string') return [];
				const custom = sanitizeCustomEffectSnapshot(effect.custom);
				if (!getEffectPreset(effect.presetId) && !custom) return [];
				return [
					{
						id: effect.id.slice(0, 200),
						presetId: effect.presetId,
						intensity:
							typeof effect.intensity === 'number' && Number.isFinite(effect.intensity)
								? Math.min(100, Math.max(0, effect.intensity))
								: 100,
						...(custom ? { custom } : {})
					}
				];
			})
		: undefined;
	const clipTransition = isRecord(value.clipTransition)
		? {
				presetId:
					typeof value.clipTransition.presetId === 'string' ? value.clipTransition.presetId : null,
				duration:
					typeof value.clipTransition.duration === 'number' ? value.clipTransition.duration : null,
				incomingClipId:
					typeof value.clipTransition.incomingClipId === 'string'
						? value.clipTransition.incomingClipId
						: null
			}
		: null;
	const sanitizedClipTransition = (() => {
		if (!clipTransition) return undefined;
		if (clipTransition.presetId === null || !isClipTransitionPreset(clipTransition.presetId)) {
			return undefined;
		}
		if (clipTransition.duration === null || !Number.isFinite(clipTransition.duration)) {
			return undefined;
		}
		if (clipTransition.incomingClipId === null || clipTransition.incomingClipId.length === 0) {
			return undefined;
		}
		return {
			presetId: clipTransition.presetId,
			duration: clampTransitionDuration(clipTransition.duration),
			incomingClipId: clipTransition.incomingClipId.slice(0, 200)
		};
	})();
	const sequenceTracks =
		isRecord(value.sequence) && Array.isArray(value.sequence.tracks)
			? value.sequence.tracks.slice(0, MAX_PROJECT_TRACKS).flatMap((track) => {
					const sanitized = sanitizeTrack(track);
					return sanitized ? [sanitized] : [];
				})
			: [];

	return {
		id: value.id.slice(0, 200),
		name: value.name.trim().slice(0, 500) || t('untitledClip'),
		startTime: roundToFrame(value.startTime),
		duration: Math.max(1 / FRAME_RATE, roundToFrame(clipDuration)),
		assetId: typeof value.assetId === 'string' ? value.assetId.slice(0, 200) : undefined,
		sourceInstanceId:
			typeof value.sourceInstanceId === 'string'
				? value.sourceInstanceId.slice(0, 200)
				: value.id.slice(0, 200),
		sourceStart:
			typeof value.sourceStart === 'number' && value.sourceStart >= 0
				? roundToFrame(value.sourceStart)
				: undefined,
		sourceDuration:
			typeof value.sourceDuration === 'number' &&
			value.sourceDuration > 0 &&
			value.sourceDuration <= MAX_PROJECT_TIME
				? roundToFrame(value.sourceDuration)
				: undefined,
		textStyle: validTextStyle ? (textStyle as TextStyle) : undefined,
		shapeStyle: isRecord(value.shapeStyle)
			? normalizeShapeStyle(value.shapeStyle, DEFAULT_SHAPE_STYLE.kind)
			: undefined,
		textAnimation:
			typeof value.textAnimation === 'string' &&
			allowedTextAnimations.has(value.textAnimation as TextAnimation)
				? (value.textAnimation as TextAnimation)
				: undefined,
		caption: value.caption === true ? true : undefined,
		sticker:
			typeof value.sticker === 'string' &&
			(allowedStickers.has(value.sticker) || EMOJI_PATTERN.test(value.sticker))
				? value.sticker
				: undefined,
		stickerColor:
			typeof value.stickerColor === 'string' && SAFE_COLOR_PATTERN.test(value.stickerColor)
				? value.stickerColor
				: undefined,
		visualStyle: sanitizeClipVisualStyle(value.visualStyle),
		framingMode: value.framingMode === 'fill' ? 'fill' : value.framingMode === 'fit' ? 'fit' : undefined,
		framingZoom:
			typeof value.framingZoom === 'number' && Number.isFinite(value.framingZoom)
				? clampFramingZoom(value.framingZoom)
				: undefined,
		framingX:
			typeof value.framingX === 'number' && Number.isFinite(value.framingX)
				? clampFramingOffset(value.framingX)
				: undefined,
		framingY:
			typeof value.framingY === 'number' && Number.isFinite(value.framingY)
				? clampFramingOffset(value.framingY)
				: undefined,
		mask: sanitizeRegionMask(value.mask),
		autoReframe: sanitizeAutoReframe(value.autoReframe),
		visualTransform:
			isRecord(value.visualTransform) &&
			typeof value.visualTransform.x === 'number' &&
			typeof value.visualTransform.y === 'number' &&
			Number.isFinite(value.visualTransform.x) &&
			Number.isFinite(value.visualTransform.y)
				? {
						x: Math.min(150, Math.max(-50, value.visualTransform.x)),
						y: Math.min(150, Math.max(-50, value.visualTransform.y)),
						scale:
							typeof value.visualTransform.scale === 'number' &&
							Number.isFinite(value.visualTransform.scale)
								? Math.min(4, Math.max(0.1, value.visualTransform.scale))
								: 1,
						rotation:
							typeof value.visualTransform.rotation === 'number' &&
							Number.isFinite(value.visualTransform.rotation)
								? Math.min(360, Math.max(-360, value.visualTransform.rotation))
								: 0,
						flipX: value.visualTransform.flipX === true,
						flipY: value.visualTransform.flipY === true,
						blendMode: isBlendMode(value.visualTransform.blendMode)
							? value.visualTransform.blendMode
							: 'normal',
						mask: sanitizeClipMask(value.visualTransform.mask) ?? undefined
					}
				: undefined,
		effects,
		clipTransition: sanitizedClipTransition,
		speed:
			typeof value.speed === 'number' && value.speed > 0 && value.speed <= 10
				? value.speed
				: undefined,
		colorLabel: sanitizeClipColorLabel(value.colorLabel),
		volume:
			typeof value.volume === 'number' && value.volume >= 0 && value.volume <= 4
				? value.volume
				: undefined,
		audioMuted: value.audioMuted === true,
		audioFadeIn:
			typeof value.audioFadeIn === 'number' && value.audioFadeIn >= 0 && value.audioFadeIn <= 5
				? value.audioFadeIn
				: undefined,
		audioFadeOut:
			typeof value.audioFadeOut === 'number' && value.audioFadeOut >= 0 && value.audioFadeOut <= 5
				? value.audioFadeOut
				: undefined,
		audioCrossfade: sanitizeAudioCrossfade(value.audioCrossfade),
		audioEnhance: sanitizeClipAudioEnhance(value.audioEnhance),
		duckSource: value.duckSource === true ? true : undefined,
		duckAmountDb:
			typeof value.duckAmountDb === 'number' && Number.isFinite(value.duckAmountDb)
				? clampDuckAmountDb(value.duckAmountDb)
				: undefined,
		reversed: value.reversed === true ? true : undefined,
		frozen: value.frozen === true ? true : undefined,
		opacity:
			typeof value.opacity === 'number' && value.opacity >= 0 && value.opacity <= 1
				? value.opacity
				: undefined,
		colorAdjust: isRecord(value.colorAdjust)
			? {
					brightness:
						typeof value.colorAdjust.brightness === 'number' &&
						value.colorAdjust.brightness >= -100 &&
						value.colorAdjust.brightness <= 100
							? value.colorAdjust.brightness
							: 0,
					contrast:
						typeof value.colorAdjust.contrast === 'number' &&
						value.colorAdjust.contrast >= -100 &&
						value.colorAdjust.contrast <= 100
							? value.colorAdjust.contrast
							: 0,
					saturation:
						typeof value.colorAdjust.saturation === 'number' &&
						value.colorAdjust.saturation >= -100 &&
						value.colorAdjust.saturation <= 100
							? value.colorAdjust.saturation
							: 0,
					hue:
						typeof value.colorAdjust.hue === 'number' &&
						value.colorAdjust.hue >= -180 &&
						value.colorAdjust.hue <= 180
							? value.colorAdjust.hue
							: 0,
					temperature:
						typeof value.colorAdjust.temperature === 'number' &&
						value.colorAdjust.temperature >= -100 &&
						value.colorAdjust.temperature <= 100
							? value.colorAdjust.temperature
							: 0,
					tint:
						typeof value.colorAdjust.tint === 'number' &&
						value.colorAdjust.tint >= -100 &&
						value.colorAdjust.tint <= 100
							? value.colorAdjust.tint
							: 0
				}
			: undefined,
		colorGrade: sanitizeColorGrade(value.colorGrade),
		backgroundRemoval: sanitizeBackgroundRemoval(value.backgroundRemoval),
		chromaKey: isRecord(value.chromaKey)
			? {
					enabled: value.chromaKey.enabled === true,
					keyColor:
						typeof value.chromaKey.keyColor === 'string' &&
						/^#[0-9a-f]{6}$/i.test(value.chromaKey.keyColor)
							? value.chromaKey.keyColor.toLowerCase()
							: DEFAULT_CHROMA_KEY.keyColor,
					similarity: clampChromaSimilarity(
						typeof value.chromaKey.similarity === 'number'
							? value.chromaKey.similarity
							: DEFAULT_CHROMA_KEY.similarity
					),
					smoothness: clampChromaSmoothness(
						typeof value.chromaKey.smoothness === 'number'
							? value.chromaKey.smoothness
							: DEFAULT_CHROMA_KEY.smoothness
					),
					spillSuppression: clampChromaSpill(
						typeof value.chromaKey.spillSuppression === 'number'
							? value.chromaKey.spillSuppression
							: DEFAULT_CHROMA_KEY.spillSuppression
					)
				}
			: undefined,
		keyframes: Array.isArray(value.keyframes)
			? value.keyframes.flatMap((kf) => {
					if (!isRecord(kf) || typeof kf.id !== 'string') return [];
					if (typeof kf.time !== 'number' || typeof kf.value !== 'number') return [];
					if (!Number.isFinite(kf.time) || !Number.isFinite(kf.value)) return [];
					if (
						typeof kf.property !== 'string' ||
						!KEYFRAME_PROPERTIES.includes(kf.property as KeyframeProperty)
					) {
						return [];
					}
					const property = kf.property as KeyframeProperty;
					return [
						{
							id: kf.id.slice(0, 200),
							time: Math.min(clipDuration, roundToFrame(Math.max(0, kf.time))),
							property,
							value: clampKeyframeValue(property, kf.value),
							easing:
								kf.easing === 'ease-in' || kf.easing === 'ease-out'
									? kf.easing
									: kf.easing === 'ease-in-out'
										? 'ease-in-out'
										: kf.easing === 'bezier'
											? 'bezier'
											: 'linear',
							bezier:
								kf.easing === 'bezier'
									? (clampBezierControlPoints(kf.bezier) ?? DEFAULT_BEZIER_POINTS)
									: undefined
						}
					];
				})
			: undefined,
		groupId: typeof value.groupId === 'string' ? value.groupId.slice(0, 200) : undefined,
		sequence: sequenceTracks.length > 0 ? { tracks: sequenceTracks } : undefined
	};
}

function sanitizeTrack(value: unknown): Track | null {
	if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') {
		return null;
	}
	if (
		value.type !== 'video' &&
		value.type !== 'audio' &&
		value.type !== 'subtitle' &&
		value.type !== 'adjustment'
	) {
		return null;
	}
	if (!Array.isArray(value.clips)) return null;
	const clips = value.clips.slice(0, MAX_TRACK_CLIPS).flatMap((clip) => {
		const sanitized = sanitizeClip(clip);
		return sanitized ? [sanitized] : [];
	});
	const [reconciledTrack] = reconcileClipTransitions([
		{
			id: value.id.slice(0, 200),
			name: value.name.trim().slice(0, 80) || t('untitledTrack'),
			type: value.type,
			color: typeof value.color === 'string' ? value.color.slice(0, 30) : 'blue',
			clips,
			language:
				typeof value.language === 'string' && /^[a-z]{2,5}$/i.test(value.language.trim())
					? value.language.trim().toLowerCase()
					: undefined,
			muted: value.muted === true,
			solo: value.solo === true,
			hidden: sanitizeTrackHidden(value.hidden),
			...(sanitizeCaptionOffset(value.captionOffset) !== 0
				? { captionOffset: sanitizeCaptionOffset(value.captionOffset) }
				: {}),
			locked: value.locked === true,
			volume:
				typeof value.volume === 'number' && Number.isFinite(value.volume)
					? Math.min(2, Math.max(0, value.volume))
					: 1,
			pan:
				typeof value.pan === 'number' && Number.isFinite(value.pan)
					? Math.min(1, Math.max(-1, value.pan))
					: 0,
			effects: sanitizeTrackAudioEffects(value.effects)
		}
	]);
	const [audioReconciledTrack] = reconcileAudioCrossfades([reconciledTrack]);
	return audioReconciledTrack;
}

function sanitizeTrackAudioEffects(value: unknown): TrackAudioEffects {
	const defaults = DEFAULT_TRACK_AUDIO_EFFECTS;
	if (!isRecord(value)) return { ...defaults };
	const bounded = (candidate: unknown, min: number, max: number, fallback: number): number =>
		typeof candidate === 'number' && Number.isFinite(candidate)
			? Math.min(max, Math.max(min, candidate))
			: fallback;
	return {
		eqLow: bounded(value.eqLow, -12, 12, defaults.eqLow),
		eqMid: bounded(value.eqMid, -12, 12, defaults.eqMid),
		eqHigh: bounded(value.eqHigh, -12, 12, defaults.eqHigh),
		compressorThreshold: bounded(value.compressorThreshold, -60, 0, defaults.compressorThreshold),
		compressorRatio: bounded(value.compressorRatio, 1, 20, defaults.compressorRatio),
		reverbAmount: bounded(value.reverbAmount, 0, 100, defaults.reverbAmount)
	};
}

function sanitizeMediaAsset(value: unknown): MediaAsset | null {
	if (!isRecord(value)) return null;
	if (typeof value.id !== 'string' || typeof value.name !== 'string') return null;
	if (value.kind !== 'video' && value.kind !== 'audio' && value.kind !== 'image') return null;
	if (
		typeof value.src !== 'string' ||
		value.src.length > 10_000 ||
		!/^(blob:|https?:)/.test(value.src)
	) {
		return null;
	}
	return {
		id: value.id.slice(0, 200),
		name: value.name.trim().slice(0, 255) || t('untitledAsset'),
		kind: value.kind,
		src: value.src,
		mimeType: typeof value.mimeType === 'string' ? value.mimeType.slice(0, 200) : '',
		size: typeof value.size === 'number' && value.size >= 0 ? value.size : 0,
		duration: typeof value.duration === 'number' && value.duration > 0 ? value.duration : null,
		width:
			typeof value.width === 'number' &&
			Number.isInteger(value.width) &&
			value.width >= 1 &&
			value.width <= 16384
				? value.width
				: null,
		height:
			typeof value.height === 'number' &&
			Number.isInteger(value.height) &&
			value.height >= 1 &&
			value.height <= 16384
				? value.height
				: null,
		playbackSupported:
			typeof value.playbackSupported === 'boolean' ? value.playbackSupported : null,
		...(value.isProxy === true ? { isProxy: true } : {}),
		createdAt: typeof value.createdAt === 'number' ? value.createdAt : Date.now(),
		folderId: typeof value.folderId === 'string' ? value.folderId : null
	};
}

function sanitizeMediaFolder(value: unknown): MediaFolder | null {
	if (!isRecord(value)) return null;
	if (typeof value.id !== 'string' || typeof value.name !== 'string') return null;
	return {
		id: value.id.slice(0, 200),
		name: value.name.trim().slice(0, 120) || t('untitledFolder'),
		createdAt: typeof value.createdAt === 'number' ? value.createdAt : Date.now()
	};
}

// read the schema version before sanitising so callers can tell a newer file
// (made by a future release) from a corrupted one
export function readProjectFileVersion(value: unknown): number | null {
	if (!isRecord(value) || value.format !== PROJECT_FORMAT) return null;
	return typeof value.version === 'number' && Number.isFinite(value.version) ? value.version : null;
}

export function parseProjectDocument(value: unknown): ProjectDocument | null {
	if (!isRecord(value) || value.format !== PROJECT_FORMAT || value.version !== PROJECT_VERSION) {
		return null;
	}
	if (typeof value.name !== 'string' || !Array.isArray(value.tracks)) return null;
	const rawAssets = Array.isArray(value.mediaAssets) ? value.mediaAssets : [];
	const rawMarkers = Array.isArray(value.markers) ? value.markers : [];
	const rawFolders = Array.isArray(value.mediaFolders) ? value.mediaFolders : [];
	const brand = sanitizeBrandKit(value.brand);
	const mediaFolders = rawFolders.slice(0, MAX_PROJECT_FOLDERS).flatMap((folder) => {
		const sanitized = sanitizeMediaFolder(folder);
		return sanitized ? [sanitized] : [];
	});
	const folderIds = new SvelteSet(mediaFolders.map((folder) => folder.id));
	const frameRate =
		typeof value.frameRate === 'number' &&
		(FRAME_RATE_OPTIONS as readonly number[]).includes(value.frameRate)
			? value.frameRate
			: DEFAULT_FRAME_RATE;
	return {
		format: PROJECT_FORMAT,
		version: PROJECT_VERSION,
		name: value.name.trim().slice(0, 120) || t('untitledProject2'),
		tracks: value.tracks.slice(0, MAX_PROJECT_TRACKS).flatMap((track) => {
			const sanitized = sanitizeTrack(track);
			return sanitized ? [sanitized] : [];
		}),
		mediaAssets: rawAssets.slice(0, MAX_PROJECT_ASSETS).flatMap((asset) => {
			const sanitized = sanitizeMediaAsset(asset);
			if (!sanitized) return [];
			if (sanitized.folderId && !folderIds.has(sanitized.folderId)) {
				return [{ ...sanitized, folderId: null }];
			}
			return [sanitized];
		}),
		mediaFolders,
		markers: rawMarkers.slice(0, 200).flatMap((marker) => {
			if (!isRecord(marker) || typeof marker.id !== 'string' || typeof marker.time !== 'number')
				return [];
			return [
				{
					id: marker.id.slice(0, 200),
					time: Math.max(0, Math.min(MAX_PROJECT_TIME, marker.time)),
					label: typeof marker.label === 'string' ? marker.label.slice(0, 100) : '',
					color: typeof marker.color === 'string' ? marker.color.slice(0, 30) : '#ef4444'
				}
			];
		}),
		comments: sanitizeComments(value.comments),
		aspectRatio: isValidAspectRatio(value.aspectRatio)
			? { width: value.aspectRatio.width, height: value.aspectRatio.height }
			: { width: 16, height: 9 },
		aspectRatioMode:
			typeof value.aspectRatioMode === 'string' &&
			(value.aspectRatioMode === 'auto' ||
				value.aspectRatioMode === 'custom' ||
				(PLAYER_ASPECT_RATIO_PRESETS as readonly string[]).includes(value.aspectRatioMode))
				? (value.aspectRatioMode as PlayerAspectRatioMode)
				: '16:9',
		frameRate,
		exportQualityId:
			typeof value.exportQualityId === 'string' && value.exportQualityId.length <= 20
				? value.exportQualityId
				: undefined,
		exportPresetId:
			typeof value.exportPresetId === 'string' &&
			(getExportPreset(value.exportPresetId) || isCustomExportPresetId(value.exportPresetId))
				? value.exportPresetId
				: null,
		loudnessNormalizationEnabled: value.loudnessNormalizationEnabled === true,
		loudnessTargetLufs: normalizeLoudnessTargetLufs(value.loudnessTargetLufs),
		peakLimiterEnabled: value.peakLimiterEnabled !== false,
		peakLimiterCeilingDb: normalizePeakLimiterCeilingDb(value.peakLimiterCeilingDb),
		captionBurnIn: value.captionBurnIn !== false,
		captionKaraoke: value.captionKaraoke === true,
		blurFillEnabled: value.blurFillEnabled === true,
		blurFillStrength: clampBlurFillStrength(value.blurFillStrength),
		canvasBackgroundColor: getCanvasBackgroundSettings(value).color,
		canvasBackgroundGapsOnly: getCanvasBackgroundSettings(value).gapsOnly,
		captionHighlightColor: normalizeKaraokeColor(
			value.captionHighlightColor,
			DEFAULT_KARAOKE_STYLE.highlightColor
		),
		timecodeBurnIn: normalizeTimecodeBurnInSettings(value.timecodeBurnIn),
		startTimecode: normalizeStartTimecode(value.startTimecode, frameRate),
		...(brand ? { brand } : {}),
		updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : Date.now()
	};
}
