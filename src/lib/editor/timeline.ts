import type { ClipEffect, ClipTransition } from '$lib/effects';
import { cloneColorGradeOrNull, type ColorGrade } from '$lib/grading';
import { DEFAULT_CHROMA_KEY } from '$lib/chroma';
import type { TextAnimation, TextStyle } from './text';
import type { ShapeStyle } from './shapes';
import { cloneClipVisualStyle, type ClipVisualStyle } from './clip-style';
import type { ClipColorLabel, ClipColorOptionId } from './clip-color-label';
import { clampFramingOffset } from './framing';
import { t } from '$lib/i18n/index.svelte';
import type { ClipAudioEnhance } from '$lib/audio/enhance';
import { sanitizeAudioCrossfade, type AudioCrossfade } from '$lib/audio/crossfade';
import type { HistoryLabel } from './undo-history';
import {
	clampTrackAudioEffects,
	DEFAULT_TRACK_AUDIO_EFFECTS,
	isNeutralTrackEffects,
	type TrackAudioEffects
} from './track-effects';

export type TrackType = 'video' | 'audio' | 'subtitle' | 'adjustment';

// CSS mix-blend-mode keywords supported by the layer compositor
export type BlendMode =
	| 'normal'
	| 'multiply'
	| 'screen'
	| 'overlay'
	| 'darken'
	| 'lighten'
	| 'color-dodge'
	| 'color-burn'
	| 'hard-light'
	| 'soft-light'
	| 'difference'
	| 'exclusion';

export const BLEND_MODES: BlendMode[] = [
	'normal',
	'multiply',
	'screen',
	'overlay',
	'darken',
	'lighten',
	'color-dodge',
	'color-burn',
	'hard-light',
	'soft-light',
	'difference',
	'exclusion'
];

export function isBlendMode(value: unknown): value is BlendMode {
	return typeof value === 'string' && (BLEND_MODES as string[]).includes(value);
}

// layer masking: a shape that clips the layer's visible area. All coordinates
// are percentages (0-100) relative to the layer bounds. Polygon points must
// contain at least 3 entries and are clamped to the mask coordinate space.
export type MaskPoint = { x: number; y: number };

export type ClipMask =
	| { type: 'rect'; x: number; y: number; width: number; height: number }
	| { type: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
	| { type: 'polygon'; points: MaskPoint[] };

export const MAX_MASK_POINTS = 32;

export function clampMaskCoord(value: number): number {
	if (!Number.isFinite(value)) return 0;
	return Math.min(100, Math.max(0, value));
}

export function isClipMask(value: unknown): value is ClipMask {
	if (typeof value !== 'object' || value === null) return false;
	const record = value as Record<string, unknown>;
	if (record.type === 'rect') {
		return (
			typeof record.x === 'number' &&
			typeof record.y === 'number' &&
			typeof record.width === 'number' &&
			typeof record.height === 'number'
		);
	}
	if (record.type === 'ellipse') {
		return (
			typeof record.cx === 'number' &&
			typeof record.cy === 'number' &&
			typeof record.rx === 'number' &&
			typeof record.ry === 'number'
		);
	}
	if (record.type === 'polygon') {
		return Array.isArray(record.points) && record.points.length >= 3;
	}
	return false;
}

// rebuild a mask from untrusted project data; returns null when invalid
export function sanitizeClipMask(value: unknown): ClipMask | null {
	if (typeof value !== 'object' || value === null) return null;
	const record = value as Record<string, unknown>;
	if (record.type === 'rect') {
		const x = clampMaskCoord(typeof record.x === 'number' ? record.x : 0);
		const y = clampMaskCoord(typeof record.y === 'number' ? record.y : 0);
		const width = clampMaskCoord(typeof record.width === 'number' ? record.width : 100);
		const height = clampMaskCoord(typeof record.height === 'number' ? record.height : 100);
		return { type: 'rect', x, y, width, height };
	}
	if (record.type === 'ellipse') {
		return {
			type: 'ellipse',
			cx: clampMaskCoord(typeof record.cx === 'number' ? record.cx : 50),
			cy: clampMaskCoord(typeof record.cy === 'number' ? record.cy : 50),
			rx: clampMaskCoord(typeof record.rx === 'number' ? record.rx : 50),
			ry: clampMaskCoord(typeof record.ry === 'number' ? record.ry : 50)
		};
	}
	if (record.type === 'polygon' && Array.isArray(record.points)) {
		const points = record.points.slice(0, MAX_MASK_POINTS).flatMap((point) => {
			if (typeof point !== 'object' || point === null) return [];
			const maskPoint = point as Record<string, unknown>;
			if (typeof maskPoint.x !== 'number' || typeof maskPoint.y !== 'number') return [];
			return [
				{
					x: clampMaskCoord(maskPoint.x),
					y: clampMaskCoord(maskPoint.y)
				}
			];
		});
		if (points.length < 3) return null;
		return { type: 'polygon', points };
	}
	return null;
}

export type VisualTransform = {
	x: number;
	y: number;
	scale: number;
	// rotation in degrees; animation is driven by the 'rotation' keyframe slot
	rotation: number;
	// mirror the layer content horizontally / vertically around its center
	flipX: boolean;
	flipY: boolean;
	blendMode: BlendMode;
	// undefined means the layer is fully visible (no mask)
	mask?: ClipMask;
};

export type ClipVisualState = {
	transform: VisualTransform;
	opacity: number;
	volume: number;
	audioFadeIn: number;
	audioFadeOut: number;
	colorAdjust: ColorAdjust;
	// framing offset in percent of the output frame, resolved from the
	// framingX/framingY keyframes (auto reframe writes those keyframes)
	framingX: number;
	framingY: number;
	// the region mask with its geometry resolved from the maskX/maskY keyframes
	// (mask follow writes them); undefined when the clip has no mask
	mask?: ClipRegionMask;
};

export const MIN_VISUAL_SCALE = 0.1;
export const MAX_VISUAL_SCALE = 4;
export const MIN_VISUAL_ROTATION = -360;
export const MAX_VISUAL_ROTATION = 360;

export type ColorAdjust = {
	// temperature is a warm/cool shift in -100..100 that maps to a sepia +
	// hue-rotate pair, so the css preview and the canvas export stay identical, and
	// the values are recorded in clip state so they survive save, reload and undo
	temperature: number;
	// tint shifts green (negative) or magenta (positive) in -100..100, paired with
	// temperature for white balance; it uses the same css filter path as temperature
	tint: number;
	brightness: number;
	contrast: number;
	saturation: number;
	hue: number;
};

export type ChromaKey = {
	enabled: boolean;
	keyColor: string;
	similarity: number;
	smoothness: number;
	spillSuppression: number;
};

export type ChromaKeyState = ChromaKey & {
	spill: number;
};

export type BackgroundRemovalMask = {
	/** PNG data URL: white RGB with the foreground matte in the alpha channel */
	dataUrl: string;
	width: number;
	height: number;
	/** source media time the mask was generated from, in seconds */
	sourceTime: number;
};

export type ClipBackgroundRemoval = {
	enabled: boolean;
	/** edge feather strength 0-100, rendered from the stored mask */
	feather: number;
	mask: BackgroundRemovalMask;
};

// mask follow writes the mask top-left corner into the maskX/maskY keyframe slots
export const MASK_KEYFRAME_PROPERTIES = ['maskX', 'maskY'] as const;
export type MaskKeyframeProperty = (typeof MASK_KEYFRAME_PROPERTIES)[number];

// regional privacy mask drawn over the clip: a rect or ellipse with blur,
// pixelate or solid fill. geometry is normalised to the output frame (0-1).
export type ClipRegionMaskShape = 'rect' | 'ellipse';
export type ClipRegionMaskMode = 'blur' | 'pixelate' | 'solid';

export type ClipRegionMask = {
	/** follow writes maskX/maskY keyframes so the box tracks the subject */
	follow: boolean;
	shape: ClipRegionMaskShape;
	/** left edge, 0-1 of the frame width */
	x: number;
	/** top edge, 0-1 of the frame height */
	y: number;
	/** width, 0-1 of the frame width */
	w: number;
	/** height, 0-1 of the frame height */
	h: number;
	/** soft edge width, 0-1 of the frame size */
	feather: number;
	/** hide everything outside the region instead of inside it */
	invert: boolean;
	mode: ClipRegionMaskMode;
	/** blur radius for 'blur', block size for 'pixelate', both in output pixels */
	blurAmount: number;
	color: string;
};

export const DEFAULT_CLIP_REGION_MASK: ClipRegionMask = {
	follow: false,
	shape: 'rect',
	x: 0.5,
	y: 0.42,
	w: 0.3,
	h: 0.24,
	feather: 0.06,
	invert: false,
	mode: 'blur',
	blurAmount: 18,
	color: '#000000'
};

export const MIN_REGION_MASK_SIZE = 0.02;
// mask follow keyframes describe the mask top-left corner as a 0-1 fraction of
// the output frame; the value is clamped so the box always stays inside it
export const MAX_MASK_OFFSET = 1;
export const MAX_REGION_MASK_BLUR = 80;

export function clampRegionMaskUnit(value: unknown, fallback: number): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
	return Math.min(1, Math.max(0, value));
}

// keeps the region inside the frame: x/w and y/h are clamped so the box always
// overlaps the visible area and keeps a usable minimum size
export function clampRegionMaskRect(mask: ClipRegionMask): ClipRegionMask {
	const width = Math.min(1, Math.max(MIN_REGION_MASK_SIZE, clampRegionMaskUnit(mask.w, 0.3)));
	const height = Math.min(1, Math.max(MIN_REGION_MASK_SIZE, clampRegionMaskUnit(mask.h, 0.24)));
	return {
		...mask,
		w: width,
		h: height,
		x: Math.min(1 - width, Math.max(0, clampRegionMaskUnit(mask.x, 0.5))),
		y: Math.min(1 - height, Math.max(0, clampRegionMaskUnit(mask.y, 0.42)))
	};
}

// optional per-clip auto reframe: analysis fills framingX/framingY keyframes
// from the tracked subject, strength scales how far the framing follows it
export type AutoReframeSettings = {
	enabled: boolean;
	/** 0-1, how strongly the crop window follows the subject */
	strength: number;
};

export const DEFAULT_AUTO_REFRAME: AutoReframeSettings = { enabled: false, strength: 0.75 };

// framingX/framingY are percentages of the output frame size, driven by the
// pan sliders and by auto reframe analysis
export const KEYFRAME_PROPERTIES = [
	'x',
	'y',
	'scale',
	'rotation',
	'opacity',
	'volume',
	'audioFadeIn',
	'audioFadeOut',
	'brightness',
	'contrast',
	'saturation',
	'hue',
	'spill',
	'framingX',
	'framingY',
	'maskX',
	'maskY',
	'speed'
] as const;
export type KeyframeProperty = (typeof KEYFRAME_PROPERTIES)[number];

// easing applied between two keyframes; 'bezier' uses a cubic-bezier curve
export type KeyframeEasing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'bezier';

export const KEYFRAME_EASINGS: KeyframeEasing[] = [
	'linear',
	'ease-in',
	'ease-out',
	'ease-in-out',
	'bezier'
];

export function isKeyframeEasing(value: unknown): value is KeyframeEasing {
	return typeof value === 'string' && (KEYFRAME_EASINGS as string[]).includes(value);
}

// cubic-bezier control points (x1, y1, x2, y2), each clamped to 0..1
// used only when easing is 'bezier'
export type BezierControlPoints = [number, number, number, number];

export function clampBezierControlPoints(points: unknown): BezierControlPoints | undefined {
	if (!Array.isArray(points) || points.length !== 4) return undefined;
	if (!points.every((point) => typeof point === 'number' && Number.isFinite(point))) {
		return undefined;
	}
	return points.map((point) => Math.min(1, Math.max(0, point))) as BezierControlPoints;
}

export const DEFAULT_BEZIER_POINTS: BezierControlPoints = [0.42, 0, 0.58, 1];

export type Keyframe = {
	id: string;
	time: number;
	property: KeyframeProperty;
	value: number;
	easing: KeyframeEasing;
	bezier?: BezierControlPoints;
};

export type KeyframeValue = Pick<Keyframe, 'property' | 'value'> & {
	id: string;
	easing?: KeyframeEasing;
	bezier?: BezierControlPoints;
};

export type Marker = {
	id: string;
	time: number;
	label: string;
	color: string;
};

export type SequenceClipTrack = Pick<
	Track,
	'name' | 'type' | 'color' | 'muted' | 'locked' | 'volume' | 'pan' | 'hidden' | 'captionOffset'
> & {
	id: string;
	clips: Clip[];
};

export type Clip = {
	id: string;
	name: string;
	startTime: number;
	duration: number;
	assetId?: string;
	sourceInstanceId?: string;
	sourceStart?: number;
	sourceDuration?: number;
	textStyle?: TextStyle;
	textAnimation?: TextAnimation;
	// overlay shape: a rectangle, ellipse, line or arrow drawn over the picture
	shapeStyle?: ShapeStyle;
	caption?: boolean;
	sticker?: string;
	stickerColor?: string;
	// border, corner radius and drop shadow for media layers
	visualStyle?: ClipVisualStyle;
	visualTransform?: VisualTransform;
	// how the media is fitted into the output frame, plus simple pan/zoom
	framingMode?: 'fit' | 'fill';
	framingZoom?: number;
	framingX?: number;
	framingY?: number;
	autoReframe?: AutoReframeSettings;
	// regional blur/pixelate/solid privacy mask, fixed for the whole clip
	mask?: ClipRegionMask;
	effects?: ClipEffect[];
	clipTransition?: ClipTransition;
	speed?: number;
	// reversed plays the clip's source window backwards; frozen pins the source
	// to a single frame (sourceStart) so the clip holds that frame for its duration
	reversed?: boolean;
	frozen?: boolean;
	volume?: number;
	// timeline grouping label; never affects preview or export rendering
	colorLabel?: ClipColorLabel;
	// silences this clip's audio without removing it (per-clip mute)
	audioMuted?: boolean;
	audioFadeIn?: number;
	audioFadeOut?: number;
	// equal-power crossfade into this clip from the previous clip on the track
	audioCrossfade?: AudioCrossfade;
	// offline noise reduction and voice isolation applied to the clip's audio
	audioEnhance?: ClipAudioEnhance;
	duckSource?: boolean;
	duckAmountDb?: number;
	opacity?: number;
	colorAdjust?: ColorAdjust;
	colorGrade?: ColorGrade;
	chromaKey?: ChromaKey;
	backgroundRemoval?: ClipBackgroundRemoval;
	keyframes?: Keyframe[];
	groupId?: string;
	sequence?: {
		tracks: SequenceClipTrack[];
	};
};

export type ClipVisualUpdateRequest = {
	id: string;
	clipId: string;
	transform?: VisualTransform;
	color?: string;
	mask?: ClipRegionMask;
	clipTime?: number;
};

export type TimelineCommand =
	| 'undo'
	| 'redo'
	| 'history'
	| 'split'
	| 'split-all-at-playhead'
	| 'split-at-markers'
	| 'add-markers'
	| 'add-silence-markers'
	| 'add-black-frame-markers'
	| 'marker-add'
	| 'marker-rename'
	| 'marker-delete'
	| 'split-at-times'
	| 'trim-start'
	| 'trim-end'
	| 'ripple-trim-previous'
	| 'ripple-trim-next'
	| 'delete'
	| 'ripple-delete'
	| 'duplicate'
	| 'detach-audio'
	| 'copy'
	| 'paste'
	| 'marker'
	| 'keyframe'
	| 'fit-timeline'
	| 'zoom-to-selection'
	| 'select-same-color-label'
	| 'align-start'
	| 'align-end'
	| 'join-clips'
	| 'close-gaps'
	| 'insert-gap'
	| 'edit-timing'
	| 'replace-media'
	| 'distribute'
	| 'equalize-durations'
	| 'move-track-up'
	| 'move-track-down'
	| 'toggle-track-visibility'
	| 'reveal-clip'
	| 'slip-back-frame'
	| 'slip-back-second'
	| 'slip-forward-frame'
	| 'slip-forward-second'
	| 'roll-back-frame'
	| 'roll-back-second'
	| 'roll-forward-frame'
	| 'roll-forward-second'
	| 'jump-previous-cut'
	| 'jump-next-cut'
	| 'sync-clips';

export type TimelineCommandMarker = {
	time: number;
	label: string;
};

export type ClipSyncPlacement = {
	clipId: string;
	startTime: number;
};

export type TimelineCommandRequest = {
	id: string;
	command: TimelineCommand;
	times?: number[];
	markers?: TimelineCommandMarker[];
	historyLabel?: HistoryLabel;
	clipSyncPlacements?: ClipSyncPlacement[];
	clipSyncSkipped?: number;
	clipId?: string;
	markerId?: string;
	markerLabel?: string;
};

export type ClipPropertyChangeRequest = {
	id: string;
	clipId: string;
	updater: (clip: Clip) => Clip;
	historyLabel?: HistoryLabel;
};

export type ClipPropertyBatchRequest = {
	id: string;
	clipIds: string[];
	updater: (clip: Clip) => Clip;
	historyLabel?: HistoryLabel;
	historyCoalesceKey?: string;
};

export type ClipSpeedPresetRequest = {
	id: string;
	clipIds: string[];
	speed: number;
};

export type ClipSpeedRampRequest = {
	id: string;
	clipIds: string[];
	points: { at: number; speed: number }[];
};

export type AudioCrossfadeRequest = {
	id: string;
	clipIds: string[];
	action: 'apply' | 'remove';
	duration?: number;
};

export type ClipColorLabelRequest = {
	id: string;
	clipIds: string[];
	colorLabel: ClipColorOptionId;
};

export type TrackCutRequest = {
	id: string;
	// absolute timeline times; several ranges are applied in one undo step
	ranges: { start: number; end: number }[];
};

export type SilenceCutRequest = {
	id: string;
	// only this clip's track is rippled; every range is relative to it
	clipId: string;
	ranges: { start: number; end: number }[];
};

export type ClipSplitRequest = {
	id: string;
	// absolute timeline cut times per clip; all applied in one undo step
	splits: { clipId: string; times: number[] }[];
};

export type ClipInsertRequest = {
	id: string;
	clips: Clip[];
	targetTrackId?: string;
	trackType: TrackType;
	createTrack?: boolean;
	trackName?: string;
	// where to insert a newly created track; defaults to appending at the end
	trackIndex?: number;
	// optional id/language for a track created by this request
	trackId?: string;
	trackLanguage?: string;
	// undo label for the whole insert; defaults to the generic add-clip label
	historyLabel?: HistoryLabel;
	// tracks muted in the same undo step, e.g. the original caption track
	muteTrackIds?: string[];
	// optional linked partner (video + audio) inserted atomically in the same
	// commit; both sides share a sourceInstanceId so they stay in lockstep
	linkedClips?: {
		clips: Clip[];
		trackType: TrackType;
		targetTrackId?: string;
		createTrack?: boolean;
		trackName?: string;
		trackIndex?: number;
	};
};

export {
	clampTrackAudioEffects,
	DEFAULT_TRACK_AUDIO_EFFECTS,
	isNeutralTrackEffects,
	type TrackAudioEffects
};

export type Track = {
	id: string;
	name: string;
	type: TrackType;
	color: string;
	clips: Clip[];
	// caption language metadata used by the translation feature
	language?: string;
	muted: boolean;
	// solo is independent of mute: when any track is soloed, only soloed audio
	// tracks are heard (mute still wins on the soloed track)
	solo?: boolean;
	// hides this visual track's clips from preview and export; audio and editing
	// stay untouched. Absent/false means visible (old projects default visible).
	hidden?: boolean;
	// extra vertical offset in percentage points for a caption palette, applied
	// on top of the automatic multi-palette stack. Absent/0 preserves position.
	captionOffset?: number;
	locked: boolean;
	// mixer settings: volume 0..2 (1 = unity), pan -1..1 (0 = center)
	volume: number;
	pan: number;
	// optional EQ / compressor / reverb chain from the Audio Mixer panel
	effects?: TrackAudioEffects;
};

// clip / track volume is stored as a linear gain (1 = unity). The inspector
// works in dB because that is what an editor expects to type.
export const VOLUME_DB_MIN = -60;
export const VOLUME_DB_MAX = 12;
export const VOLUME_GAIN_MIN = 0;
export const VOLUME_GAIN_MAX = 4;

/** linear gain -> dB, clamped; -60 dB or less reports as -Infinity-free minimum */
export function gainToDb(gain: number): number {
	if (!Number.isFinite(gain) || gain <= 0) return VOLUME_DB_MIN;
	const db = 20 * Math.log10(gain);
	return Math.min(VOLUME_DB_MAX, Math.max(VOLUME_DB_MIN, db));
}

/** dB -> linear gain, clamped to the editable range */
export function dbToGain(db: number): number {
	if (!Number.isFinite(db)) return 1;
	if (db <= VOLUME_DB_MIN) return 0;
	const gain = 10 ** (db / 20);
	return Math.min(VOLUME_GAIN_MAX, Math.max(VOLUME_GAIN_MIN, gain));
}

/** round a dB value for display and for storing typed values */
export function roundDb(db: number, step = 0.1): number {
	return Math.round(db / step) * step;
}

/** true when this track is heard: solo gating plus its own mute */
export function isTrackAudible(track: Track, anySolo: boolean): boolean {
	if (track.muted) return false;
	if (anySolo && track.type === 'audio') return track.solo === true;
	return true;
}

export const DEFAULT_FRAME_RATE = 30;

// project frame rate. Kept as a live module binding so every consumer (frame
// rounding, timecode, nudge, export muxing, playback stepping) reads the
// current project value without threading it through every call site. Set via
// setProjectFrameRate when a project loads or its settings change.
export let FRAME_RATE = DEFAULT_FRAME_RATE;

export const FRAME_RATE_OPTIONS = [24, 25, 30, 50, 60] as const;
export type FrameRateOption = (typeof FRAME_RATE_OPTIONS)[number];

export function setProjectFrameRate(fps: number): void {
	const safe = Number.isFinite(fps) && fps > 0 ? fps : DEFAULT_FRAME_RATE;
	if (safe === FRAME_RATE) return;
	FRAME_RATE = safe;
}

export function roundToFrame(time: number): number {
	return Math.round(Math.max(0, time) * FRAME_RATE) / FRAME_RATE;
}

// generate snap points at every grid interval mark on the ruler
function generateGridSnapPoints(gridInterval: number | undefined, duration: number): number[] {
	if (!gridInterval || gridInterval <= 0) return [];
	const points: number[] = [];
	for (let t = 0; t <= duration + 0.001; t += gridInterval) {
		points.push(roundToFrame(t));
	}
	return points;
}

export function cloneClipMask(mask: ClipMask): ClipMask {
	if (mask.type === 'polygon') {
		return { ...mask, points: mask.points.map((point) => ({ ...point })) };
	}
	return { ...mask };
}

// CSS clip-path value that clips a layer to the mask shape. Coordinates are
// layer-relative percentages, so the same mask renders identically on Player
// and on the export canvas.
export function getClipMaskStyle(mask: ClipMask): string {
	if (mask.type === 'rect') {
		const right = 100 - mask.x - mask.width;
		const bottom = 100 - mask.y - mask.height;
		return `inset(${mask.y}% ${right}% ${bottom}% ${mask.x}%)`;
	}
	if (mask.type === 'ellipse') {
		return `ellipse(${mask.rx}% ${mask.ry}% at ${mask.cx}% ${mask.cy}%)`;
	}
	if (mask.points.length < 3) return 'none';
	return `polygon(${mask.points.map((point) => `${point.x}% ${point.y}%`).join(', ')})`;
}

export function cloneTracks(tracks: Track[]): Track[] {
	return tracks.map((track) => ({
		...track,
		// rebuild as plain value so snapshots stay structured-cloneable
		effects: track.effects ? { ...track.effects } : undefined,
		clips: track.clips.map((clip) => ({
			...clip,
			// sequence nests full clip trees of proxies; JSON round-trip is the only
			// reliable way to strip every nested proxy for structured clone
			sequence: clip.sequence ? JSON.parse(JSON.stringify(clip.sequence)) : undefined,
			textStyle: clip.textStyle ? { ...clip.textStyle } : undefined,
			shapeStyle: clip.shapeStyle ? { ...clip.shapeStyle } : undefined,
			visualStyle: clip.visualStyle ? cloneClipVisualStyle(clip.visualStyle) : undefined,
			visualTransform: clip.visualTransform
				? {
						...clip.visualTransform,
						mask: clip.visualTransform.mask ? cloneClipMask(clip.visualTransform.mask) : undefined
					}
				: undefined,
			effects: clip.effects?.map((effect) => ({
				...effect,
				custom: effect.custom
					? { name: effect.custom.name, params: { ...effect.custom.params } }
					: undefined
			})),
			clipTransition: clip.clipTransition ? { ...clip.clipTransition } : undefined,
			audioCrossfade: clip.audioCrossfade
				? sanitizeAudioCrossfade(clip.audioCrossfade)
				: undefined,
			audioEnhance: clip.audioEnhance ? { ...clip.audioEnhance } : undefined,
			colorAdjust: clip.colorAdjust ? { ...clip.colorAdjust } : undefined,
			colorGrade: cloneColorGradeOrNull(clip.colorGrade),
			chromaKey: clip.chromaKey ? { ...clip.chromaKey } : undefined,
			backgroundRemoval: clip.backgroundRemoval
				? {
						...clip.backgroundRemoval,
						mask: { ...clip.backgroundRemoval.mask }
					}
				: undefined,
			mask: clip.mask ? { ...clip.mask } : undefined,
			autoReframe: clip.autoReframe ? { ...clip.autoReframe } : undefined,
			keyframes: clip.keyframes?.map((kf) => ({
				...kf,
				bezier: kf.bezier ? ([...kf.bezier] as BezierControlPoints) : undefined
			}))
		}))
	}));
}

// move one track by one slot without touching its clips or settings. the
// timeline lists tracks top-to-bottom, so moving up means a smaller index.
// returns the original array when the track cannot move.
export function moveTrack(tracks: Track[], trackId: string, direction: -1 | 1): Track[] {
	const index = tracks.findIndex((track) => track.id === trackId);
	if (index === -1) return tracks;
	const targetIndex = index + direction;
	if (targetIndex < 0 || targetIndex >= tracks.length) return tracks;
	const nextTracks = [...tracks];
	const [track] = nextTracks.splice(index, 1);
	nextTracks.splice(targetIndex, 0, track);
	return nextTracks;
}

// the timeline shows the first track at the top, while the compositor and
// export paint bottom-to-top so the top row ends up over the lower rows
export function orderTracksForRender(tracks: Track[]): Track[] {
	return [...tracks].reverse();
}

export function reconcileClipTransitions(tracks: Track[]): Track[] {
	let changed = false;
	const nextTracks = tracks.map((track) => {
		const clipsById = new Map(track.clips.map((clip) => [clip.id, clip]));
		const clips = track.clips.map((clip) => {
			const transition = clip.clipTransition;
			if (!transition) return clip;
			const incoming = clipsById.get(transition.incomingClipId);
			const overlap = incoming ? clip.startTime + clip.duration - incoming.startTime : 0;
			if (incoming && overlap > 0 && Math.abs(overlap - transition.duration) <= 1 / FRAME_RATE) {
				return clip;
			}
			changed = true;
			const { clipTransition: _removed, ...rest } = clip;
			return rest;
		});
		return changed ? { ...track, clips } : track;
	});
	return changed ? nextTracks : tracks;
}

// writes x/y/scale/rotation onto a clip without touching flips, masks or
// unrelated keyframes; animated properties get a keyframe at clipTime instead
// of a silent base-value change, so layouts stay compatible with keyframes
export function applyClipTransformValues(
	clip: Clip,
	values: Pick<VisualTransform, 'x' | 'y' | 'scale' | 'rotation'>,
	clipTime: number | undefined,
	idPrefix: string
): Clip {
	let nextClip = clip;
	const currentTransform = getClipVisualTransform(clip, clipTime ?? 0);
	for (const property of ['x', 'y', 'scale', 'rotation'] as const) {
		const value = clampKeyframeValue(property, values[property]);
		if (Math.abs(value - currentTransform[property]) < 0.0001) continue;
		if (clipTime !== undefined && hasKeyframesForProperty(nextClip, property)) {
			nextClip = upsertClipKeyframe(nextClip, property, value, clipTime, `${idPrefix}-${property}`);
			continue;
		}
		nextClip = {
			...nextClip,
			visualTransform: {
				...DEFAULT_VISUAL_TRANSFORM,
				...nextClip.visualTransform,
				[property]: value
			}
		};
	}
	return nextClip;
}

export function updateClipVisual(
	tracks: Track[],
	clipId: string,
	update: ClipVisualUpdateRequest
): Track[] {
	const safeColor = update.color?.match(/^#[0-9a-f]{6}$/i)?.[0];
	let changed = false;
	const nextTracks = tracks.map((track) => {
		if (track.locked) return track;
		const clipIndex = track.clips.findIndex((clip) => clip.id === clipId);
		if (clipIndex < 0) return track;
		const clip = track.clips[clipIndex];
		let nextClip = clip;
		if (update.transform) {
			const clipTime = Math.min(clip.duration, Math.max(0, update.clipTime ?? 0));
			const transform: VisualTransform = {
				x: clampKeyframeValue('x', update.transform.x),
				y: clampKeyframeValue('y', update.transform.y),
				scale: clampKeyframeValue('scale', update.transform.scale),
				rotation: clampKeyframeValue('rotation', update.transform.rotation),
				flipX: update.transform.flipX === true,
				flipY: update.transform.flipY === true,
				blendMode: update.transform.blendMode ?? DEFAULT_VISUAL_TRANSFORM.blendMode,
				mask: update.transform.mask
			};

			nextClip = applyClipTransformValues(
				clip,
				transform,
				update.clipTime !== undefined ? clipTime : undefined,
				update.id
			);
			if (
				transform.flipX !== (nextClip.visualTransform?.flipX ?? false) ||
				transform.flipY !== (nextClip.visualTransform?.flipY ?? false)
			) {
				nextClip = {
					...nextClip,
					visualTransform: {
						...DEFAULT_VISUAL_TRANSFORM,
						...nextClip.visualTransform,
						flipX: transform.flipX,
						flipY: transform.flipY
					}
				};
			}
		}
		const textStyle =
			safeColor && nextClip.textStyle
				? { ...nextClip.textStyle, color: safeColor }
				: nextClip.textStyle;
		const stickerColor = safeColor && nextClip.sticker ? safeColor : nextClip.stickerColor;
		let mask: ClipRegionMask | undefined = update.mask
			? clampRegionMaskRect(update.mask)
			: nextClip.mask;
		// a manual placement wins over mask follow, so drop the tracked keyframes
		if (update.mask && mask && nextClip.keyframes?.some((kf) => MASK_KEYFRAME_PROPERTIES.includes(kf.property as MaskKeyframeProperty))) {
			nextClip = {
				...nextClip,
				keyframes: nextClip.keyframes.filter(
					(kf) => !MASK_KEYFRAME_PROPERTIES.includes(kf.property as MaskKeyframeProperty)
				)
			};
			mask = { ...mask, follow: false };
		}
		if (!update.transform && !safeColor && !update.mask) return track;
		if (
			nextClip === clip &&
			textStyle === clip.textStyle &&
			stickerColor === clip.stickerColor &&
			mask === clip.mask
		) {
			return track;
		}
		changed = true;
		const clips = [...track.clips];
		clips[clipIndex] = { ...nextClip, textStyle, stickerColor, mask };
		return { ...track, clips };
	});
	return changed ? nextTracks : tracks;
}

export function clampClipStart(startTime: number, clipDuration: number, duration: number): number {
	const latestStart = Math.max(0, duration - clipDuration);
	const clampedTime = Math.min(Math.max(0, startTime), latestStart);
	return roundToFrame(clampedTime);
}

export function snapClipStart(
	tracks: Track[],
	clipId: string,
	targetTrackId: string,
	startTime: number,
	playheadTime: number,
	duration: number,
	snapThreshold: number,
	gridInterval?: number
): number {
	const clip = tracks.flatMap((track) => track.clips).find((candidate) => candidate.id === clipId);
	const targetTrack = tracks.find((track) => track.id === targetTrackId);
	if (!clip || !targetTrack) return clampClipStart(startTime, clip?.duration ?? 0, duration);

	const clampedStart = clampClipStart(startTime, clip.duration, duration);
	const snapPoints = [
		0,
		playheadTime,
		duration,
		...targetTrack.clips
			.filter((candidate) => candidate.id !== clipId)
			.flatMap((candidate) => [candidate.startTime, candidate.startTime + candidate.duration]),
		...generateGridSnapPoints(gridInterval, duration)
	];
	let snappedStart = clampedStart;
	let closestDistance = snapThreshold;

	for (const snapPoint of snapPoints) {
		const startDistance = Math.abs(snapPoint - clampedStart);
		if (startDistance <= closestDistance) {
			closestDistance = startDistance;
			snappedStart = snapPoint;
		}

		const endAlignedStart = snapPoint - clip.duration;
		const endDistance = Math.abs(endAlignedStart - clampedStart);
		if (endDistance > closestDistance) continue;
		closestDistance = endDistance;
		snappedStart = endAlignedStart;
	}

	return clampClipStart(snappedStart, clip.duration, duration);
}

export function snapClipEdge(
	tracks: Track[],
	clipId: string,
	edgeTime: number,
	playheadTime: number,
	duration: number,
	snapThreshold: number,
	gridInterval?: number
): number {
	const snapPoints = [
		0,
		playheadTime,
		duration,
		...tracks.flatMap((track) =>
			track.clips
				.filter((clip) => clip.id !== clipId)
				.flatMap((clip) => [clip.startTime, clip.startTime + clip.duration])
		),
		...generateGridSnapPoints(gridInterval, duration)
	];
	let snappedTime = Math.min(duration, Math.max(0, edgeTime));
	let closestDistance = snapThreshold;
	for (const snapPoint of snapPoints) {
		const distance = Math.abs(snapPoint - edgeTime);
		if (distance > closestDistance) continue;
		closestDistance = distance;
		snappedTime = snapPoint;
	}
	return roundToFrame(snappedTime);
}

export function resizeClip(
	tracks: Track[],
	clipId: string,
	edge: 'start' | 'end',
	edgeTime: number,
	timelineDuration: number
): Track[] {
	const minimumDuration = 1 / FRAME_RATE;
	let changed = false;
	const nextTracks = tracks.map((track) => {
		if (track.locked) return track;
		return {
			...track,
			clips: track.clips.map((clip) => {
				if (clip.id !== clipId) return clip;
				const clipEnd = clip.startTime + clip.duration;
				const frozen = clip.frozen === true;
				const reversed = clip.reversed === true;
				if (edge === 'start') {
					const sourceStart = clip.sourceStart ?? 0;
					// frozen clips hold a single frame: the source start is fixed and the
					// hold can extend freely through available timeline space. reversed
					// clips extend at their window top, so the bound mirrors the source end
					const trimLimit =
						clip.assetId && !frozen
							? reversed
								? getClipSourceLimitDuration(
										clip,
										Math.max(0, (clip.sourceDuration ?? 0) - sourceStart)
									)
								: getClipSourceLimitDuration(clip, Math.max(0, sourceStart))
							: 0;
					const earliestStart = clip.assetId ? Math.max(0, clip.startTime - trimLimit) : 0;
					const nextStart = roundToFrame(
						Math.min(clipEnd - minimumDuration, Math.max(earliestStart, edgeTime))
					);
					if (nextStart === clip.startTime) return clip;
					const trimmedDuration = nextStart - clip.startTime;
					changed = true;
					return {
						...clip,
						startTime: nextStart,
						duration: roundToFrame(clipEnd - nextStart),
						keyframes: trimClipKeyframesStart(
							clip,
							trimmedDuration,
							`${clip.id}-trim-start-${frameIndex(trimmedDuration)}`
						),
						sourceStart: clip.assetId
							? roundToFrame(
									trimmedDuration >= 0
										? frozen || reversed
											? sourceStart
											: sourceStart + getClipSourceOffset(clip, trimmedDuration)
										: frozen || reversed
											? sourceStart
											: sourceStart - getClipSourceOffset(clip, -trimmedDuration)
								)
							: clip.sourceStart
					};
				}

				// frozen holds consume no source time, so the end edge may extend through
				// timeline space; reversed clips extend at their window bottom, so the
				// available source is bounded by the source time before sourceStart
				const availableSourceDuration =
					!frozen && clip.sourceDuration
						? Math.max(
								minimumDuration,
								reversed
									? getClipSourceLimitDuration(
											clip,
											Math.max(
												0,
												(clip.sourceStart ?? 0) + getClipSourceOffset(clip, clip.duration)
											)
										)
									: getClipSourceLimitDuration(
											clip,
											Math.max(0, (clip.sourceDuration ?? 0) - (clip.sourceStart ?? 0))
										)
							)
						: timelineDuration - clip.startTime;
				const latestEnd = Math.min(timelineDuration, clip.startTime + availableSourceDuration);
				const nextEnd = roundToFrame(
					Math.max(clip.startTime + minimumDuration, Math.min(latestEnd, edgeTime))
				);
				if (nextEnd === clipEnd) return clip;
				changed = true;
				const nextDuration = roundToFrame(nextEnd - clip.startTime);
				return {
					...clip,
					duration: nextDuration,
					keyframes: trimClipKeyframesEnd(
						clip,
						nextDuration,
						`${clip.id}-trim-end-${frameIndex(nextDuration)}`
					),
					sourceStart:
						frozen || !reversed
							? clip.sourceStart
							: roundToFrame(getClipSourceTime(clip, nextDuration))
				};
			})
		};
	});
	return changed ? nextTracks : tracks;
}

export function moveClip(
	tracks: Track[],
	clipId: string,
	targetTrackId: string,
	startTime: number,
	duration: number
): Track[] {
	const sourceTrack = tracks.find((track) => track.clips.some((clip) => clip.id === clipId));
	const targetTrack = tracks.find((track) => track.id === targetTrackId);
	const clip = sourceTrack?.clips.find((candidate) => candidate.id === clipId);

	if (!sourceTrack || !targetTrack || !clip) return tracks;
	if (sourceTrack.locked || targetTrack.locked) return tracks;

	const movedClip = {
		...clip,
		startTime: clampClipStart(startTime, clip.duration, duration)
	};

	return tracks.map((track) => {
		if (sourceTrack.id === targetTrack.id && track.id === sourceTrack.id) {
			return {
				...track,
				clips: track.clips
					.map((candidate) => (candidate.id === clipId ? movedClip : candidate))
					.sort((left, right) => left.startTime - right.startTime)
			};
		}

		if (track.id === sourceTrack.id) {
			return { ...track, clips: track.clips.filter((candidate) => candidate.id !== clipId) };
		}

		if (track.id === targetTrack.id) {
			return {
				...track,
				clips: [...track.clips, movedClip].sort((left, right) => left.startTime - right.startTime)
			};
		}

		return track;
	});
}

// Slip: shift the clip's source window without moving it on the timeline.
// dragDelta is in timeline seconds (positive = later source). Frozen clips hold
// a single frame, so slipping them moves which frame is held.
export function slipClip(tracks: Track[], clipId: string, dragDelta: number): Track[] {
	const sourceTrack = tracks.find((track) => track.clips.some((clip) => clip.id === clipId));
	const clip = sourceTrack?.clips.find((candidate) => candidate.id === clipId);
	if (!sourceTrack || !clip || sourceTrack.locked || !clip.assetId) return tracks;

	const sourceStart = clip.sourceStart ?? 0;
	const frozen = clip.frozen === true;
	// source window the clip consumes; frozen clips hold a single frame
	const windowSourceSize = frozen ? 1 / FRAME_RATE : getClipSourceOffset(clip, clip.duration);
	const sourceLimit = clip.sourceDuration ?? Number.POSITIVE_INFINITY;
	if (windowSourceSize > sourceLimit) return tracks;
	const maxSourceStart = Math.max(0, sourceLimit - windowSourceSize);
	// speed-aware source delta (signed: getClipSourceOffset clamps negatives)
	const deltaSource =
		dragDelta >= 0 ? getClipSourceOffset(clip, dragDelta) : -getClipSourceOffset(clip, -dragDelta);
	if (deltaSource === 0) return tracks;
	const nextSourceStart = roundToFrame(
		Math.min(maxSourceStart, Math.max(0, sourceStart + deltaSource))
	);
	if (nextSourceStart === sourceStart) return tracks;
	let changed = false;
	const nextTracks = tracks.map((track) => {
		if (track.id !== sourceTrack.id) return track;
		return {
			...track,
			clips: track.clips.map((candidate) => {
				if (candidate.id !== clipId) return candidate;
				changed = true;
				return { ...candidate, sourceStart: nextSourceStart };
			})
		};
	});
	return changed ? nextTracks : tracks;
}

// Rolling: drag the shared boundary between two adjacent clips. The boundary
// moves by dragDelta while the combined duration of the pair stays constant.
// Falls back to a plain edge trim when the dragged edge has no adjacent neighbor.
export function rollingTrim(
	tracks: Track[],
	clipId: string,
	edge: 'start' | 'end',
	dragDelta: number,
	timelineDuration: number
): Track[] {
	const sourceTrack = tracks.find((track) => track.clips.some((clip) => clip.id === clipId));
	const clip = sourceTrack?.clips.find((candidate) => candidate.id === clipId);
	if (!sourceTrack || !clip || sourceTrack.locked || dragDelta === 0) return tracks;

	const sortedClips = sourceTrack.clips.slice().sort((a, b) => a.startTime - b.startTime);
	const index = sortedClips.findIndex((candidate) => candidate.id === clipId);
	if (index === -1) return tracks;
	const isEndEdge = edge === 'end';
	const boundary = isEndEdge ? clip.startTime + clip.duration : clip.startTime;
	// the boundary sits between left (ends at boundary) and right (starts at it)
	const left = isEndEdge ? sortedClips[index] : sortedClips[index - 1];
	const right = isEndEdge ? sortedClips[index + 1] : sortedClips[index];
	if (!left || !right || left.startTime + left.duration !== right.startTime) {
		// no adjacent neighbor to roll against: treat as a plain edge trim
		return resizeClip(tracks, clipId, edge, boundary + dragDelta, timelineDuration);
	}

	const minimumDuration = 1 / FRAME_RATE;
	// left may extend right into its remaining source
	const leftAvailableSource =
		!left.frozen && left.sourceDuration
			? getClipSourceLimitDuration(
					left,
					Math.max(0, (left.sourceDuration ?? 0) - (left.sourceStart ?? 0))
				)
			: timelineDuration - left.startTime;
	const leftGrowRight =
		Math.min(timelineDuration, left.startTime + leftAvailableSource) -
		(left.startTime + left.duration);
	const leftShrink = left.duration - minimumDuration;
	// right may extend left into source before its sourceStart
	const rightTrimLimit =
		right.assetId && !right.frozen
			? getClipSourceLimitDuration(right, Math.max(0, right.sourceStart ?? 0))
			: 0;
	const rightExtendLeft = Math.min(rightTrimLimit, right.startTime);
	const rightShrink = right.duration - minimumDuration;

	const maxRight = Math.min(leftGrowRight, rightShrink);
	const maxLeft = Math.min(leftShrink, rightExtendLeft);
	const d = Math.min(maxRight, Math.max(-maxLeft, dragDelta));
	if (d === 0) return tracks;
	const nextBoundary = roundToFrame(boundary + d);
	const nextLeftDuration = roundToFrame(nextBoundary - left.startTime);
	const nextRightDuration = roundToFrame(right.startTime + right.duration - nextBoundary);
	const trimmed = nextBoundary - right.startTime;

	let changed = false;
	const nextTracks = tracks.map((track) => {
		if (track.id !== sourceTrack.id) return track;
		return {
			...track,
			clips: track.clips.map((candidate) => {
				if (candidate.id === left.id) {
					changed = true;
					return {
						...candidate,
						duration: nextLeftDuration,
						keyframes: trimClipKeyframesEnd(
							candidate,
							nextLeftDuration,
							`${candidate.id}-rolling-end-${frameIndex(nextLeftDuration)}`
						),
						sourceStart:
							candidate.frozen === true || candidate.reversed !== true
								? candidate.sourceStart
								: roundToFrame(getClipSourceTime(candidate, nextLeftDuration))
					};
				}
				if (candidate.id === right.id) {
					changed = true;
					return {
						...candidate,
						startTime: nextBoundary,
						duration: nextRightDuration,
						keyframes: trimClipKeyframesStart(
							candidate,
							trimmed,
							`${candidate.id}-rolling-start-${frameIndex(trimmed)}`
						),
						sourceStart:
							candidate.assetId && candidate.frozen !== true && candidate.reversed !== true
								? roundToFrame(
										trimmed >= 0
											? (candidate.sourceStart ?? 0) + getClipSourceOffset(candidate, trimmed)
											: (candidate.sourceStart ?? 0) - getClipSourceOffset(candidate, -trimmed)
									)
								: candidate.sourceStart
					};
				}
				return candidate;
			})
		};
	});
	return changed ? nextTracks : tracks;
}

// Slide: move a clip along the timeline while its neighbors trim to compensate.
// The clip's own source window stays fixed; the neighbors' outer boundaries stay
// put and the clip slides inside them.
export function slideClip(
	tracks: Track[],
	clipId: string,
	dragDelta: number,
	timelineDuration: number
): Track[] {
	const sourceTrack = tracks.find((track) => track.clips.some((clip) => clip.id === clipId));
	const clip = sourceTrack?.clips.find((candidate) => candidate.id === clipId);
	if (!sourceTrack || !clip || sourceTrack.locked || dragDelta === 0) return tracks;

	const sortedClips = sourceTrack.clips.slice().sort((a, b) => a.startTime - b.startTime);
	const index = sortedClips.findIndex((candidate) => candidate.id === clipId);
	if (index === -1) return tracks;
	const left = sortedClips[index - 1];
	const right = sortedClips[index + 1];
	if (!left && !right) return tracks;

	const minimumDuration = 1 / FRAME_RATE;
	// moving right: left neighbor grows, right neighbor shrinks
	const leftGrow = left
		? Math.min(
				timelineDuration,
				left.startTime +
					(!left.frozen && left.sourceDuration
						? getClipSourceLimitDuration(
								left,
								Math.max(0, (left.sourceDuration ?? 0) - (left.sourceStart ?? 0))
							)
						: timelineDuration - left.startTime)
			) -
			(left.startTime + left.duration)
		: Number.POSITIVE_INFINITY;
	const rightShrink = right
		? right.duration - minimumDuration
		: timelineDuration - (clip.startTime + clip.duration);
	// moving left: left neighbor shrinks, right neighbor grows into source
	const leftShrink = left ? left.duration - minimumDuration : clip.startTime;
	const rightGrow = right
		? Math.min(
				right.assetId && !right.frozen
					? getClipSourceLimitDuration(right, Math.max(0, right.sourceStart ?? 0))
					: 0,
				right.startTime
			)
		: Number.POSITIVE_INFINITY;

	const maxRight = Math.min(leftGrow, rightShrink);
	const maxLeft = Math.min(leftShrink, rightGrow);
	const d = Math.min(maxRight, Math.max(-maxLeft, dragDelta));
	if (d === 0) return tracks;
	const nextClipStart = roundToFrame(clip.startTime + d);
	const nextRightStart = roundToFrame(clip.startTime + clip.duration + d);

	let changed = false;
	const nextTracks = tracks.map((track) => {
		if (track.id !== sourceTrack.id) return track;
		return {
			...track,
			clips: track.clips.map((candidate) => {
				if (candidate.id === clipId) {
					changed = true;
					return { ...candidate, startTime: nextClipStart };
				}
				if (left && candidate.id === left.id) {
					changed = true;
					const nextLeftDuration = roundToFrame(nextClipStart - left.startTime);
					return {
						...candidate,
						duration: nextLeftDuration,
						keyframes: trimClipKeyframesEnd(
							candidate,
							nextLeftDuration,
							`${candidate.id}-slide-end-${frameIndex(nextLeftDuration)}`
						),
						sourceStart:
							candidate.frozen === true || candidate.reversed !== true
								? candidate.sourceStart
								: roundToFrame(getClipSourceTime(candidate, nextLeftDuration))
					};
				}
				if (right && candidate.id === right.id) {
					changed = true;
					const trimmed = nextRightStart - right.startTime;
					return {
						...candidate,
						startTime: nextRightStart,
						duration: roundToFrame(right.startTime + right.duration - nextRightStart),
						keyframes: trimClipKeyframesStart(
							candidate,
							trimmed,
							`${candidate.id}-slide-start-${frameIndex(trimmed)}`
						),
						sourceStart:
							candidate.assetId && candidate.frozen !== true && candidate.reversed !== true
								? roundToFrame(
										trimmed >= 0
											? (candidate.sourceStart ?? 0) + getClipSourceOffset(candidate, trimmed)
											: (candidate.sourceStart ?? 0) - getClipSourceOffset(candidate, -trimmed)
									)
								: candidate.sourceStart
					};
				}
				return candidate;
			})
		};
	});
	return changed ? nextTracks : tracks;
}

export function rippleDeleteClips(tracks: Track[], clipIds: string[]): Track[] {
	const selectedIds = new Set(clipIds);
	let changed = false;
	const nextTracks = tracks.map((track) => {
		if (track.locked) return track;
		const remainingClips = track.clips.filter((clip) => !selectedIds.has(clip.id));
		if (remainingClips.length === track.clips.length) return track;
		changed = true;
		const deletedGaps: { start: number; end: number }[] = [];
		for (const clip of track.clips) {
			if (!selectedIds.has(clip.id)) continue;
			deletedGaps.push({ start: clip.startTime, end: clip.startTime + clip.duration });
		}
		const sortedRemaining = remainingClips
			.map((clip) => ({ ...clip }))
			.sort((a, b) => a.startTime - b.startTime);
		for (const clip of sortedRemaining) {
			let shiftAmount = 0;
			for (const gap of deletedGaps) {
				if (gap.end <= clip.startTime) {
					shiftAmount += gap.end - gap.start;
				}
			}
			if (shiftAmount > 0) {
				clip.startTime = roundToFrame(Math.max(0, clip.startTime - shiftAmount));
			}
		}
		return { ...track, clips: sortedRemaining };
	});
	return changed ? nextTracks : tracks;
}

// text-based editing: remove a time range from one clip and pull everything
// that follows it on the same track back, so no gap is left behind
export function cutClipRange(
	tracks: Track[],
	clipId: string,
	rangeStart: number,
	rangeEnd: number,
	createId: (prefix: string) => string
): { tracks: Track[]; removedDuration: number } | null {
	const track = tracks.find((item) => item.clips.some((clip) => clip.id === clipId));
	const clip = track?.clips.find((item) => item.id === clipId);
	if (!track || !clip || track.locked) return null;
	const start = clampClipTimeToFrame(Math.max(0, rangeStart), clip.duration);
	const end = clampClipTimeToFrame(Math.max(start, rangeEnd), clip.duration);
	const removedDuration = roundToFrame(end - start);
	if (removedDuration < 1 / FRAME_RATE) return null;

	const clipEnd = clip.startTime + clip.duration;
	const tailDuration = roundToFrame(clip.duration - end);
	const segments: Clip[] = [];
	if (start >= 1 / FRAME_RATE) {
		segments.push({
			...clip,
			id: createId('clip'),
			duration: start,
			keyframes: trimClipKeyframesEnd(clip, clip.duration - start, createId('keyframe'))
		});
	}
	if (tailDuration >= 1 / FRAME_RATE) {
		segments.push({
			...clip,
			id: createId('clip'),
			startTime: roundToFrame(clip.startTime + start),
			duration: tailDuration,
			sourceStart:
				clip.assetId && clip.frozen !== true && clip.reversed !== true
					? roundToFrame(getClipSourceTime(clip, end))
					: clip.sourceStart,
			keyframes: trimClipKeyframesStart(clip, end, createId('keyframe'))
		});
	}

	// only the video track that holds the clip is rippled; other tracks keep
	// their layout so multi-track audio is not moved behind the user's back
	const nextTracks = tracks.map((candidate) => {
		if (candidate.id !== track.id) return candidate;
		const clips = candidate.clips
			.flatMap((item) => (item.id === clipId ? segments : [item]))
			.map((item) =>
				item.startTime >= clipEnd - 1 / FRAME_RATE
					? { ...item, startTime: roundToFrame(Math.max(0, item.startTime - removedDuration)) }
					: item
			);
		return { ...candidate, clips };
	});
	return { tracks: nextTracks, removedDuration };
}

export function rippleInsertClips(
	tracks: Track[],
	targetTrackId: string,
	insertTime: number,
	insertDuration: number
): Track[] {
	let changed = false;
	const nextTracks = tracks.map((track) => {
		if (track.id !== targetTrackId || track.locked) return track;
		const shiftedClips = track.clips.map((clip) => {
			if (clip.startTime < insertTime) return clip;
			changed = true;
			return { ...clip, startTime: roundToFrame(clip.startTime + insertDuration) };
		});
		return { ...track, clips: shiftedClips };
	});
	return changed ? nextTracks : tracks;
}

// frame delta for one keyboard nudge press: one frame, or one second with Shift
export function nudgeStepFrames(direction: -1 | 1, bySecond: boolean): number {
	return direction * (bySecond ? FRAME_RATE : 1);
}

// Clamp a keyboard nudge to the largest shared delta every movable clip can
// take without starting before 0, ending past the timeline, or overlapping a
// neighbor on the same track. The whole selection stops together so relative
// positions stay intact; locked tracks never move and do not constrain others.
export function resolveNudgeDeltaFrames(
	tracks: Track[],
	clipIds: string[],
	requestedDeltaFrames: number,
	timelineDuration: number
): number {
	if (clipIds.length === 0) return 0;
	const requested = Math.round(requestedDeltaFrames);
	if (requested === 0) return 0;

	const selectedIds = new Set(clipIds);
	const frameAt = (time: number) => Math.round(time * FRAME_RATE);
	const durationFrames = frameAt(timelineDuration);
	let minDelta = Number.NEGATIVE_INFINITY;
	let maxDelta = Number.POSITIVE_INFINITY;
	let hasMovableClip = false;

	for (const track of tracks) {
		if (track.locked) continue;
		const movingClips = track.clips.filter((clip) => selectedIds.has(clip.id));
		if (movingClips.length === 0) continue;
		hasMovableClip = true;
		const stationaryClips = track.clips.filter((clip) => !selectedIds.has(clip.id));
		for (const clip of movingClips) {
			const startFrame = frameAt(clip.startTime);
			const endFrame = frameAt(clip.startTime + clip.duration);
			minDelta = Math.max(minDelta, -startFrame);
			maxDelta = Math.min(maxDelta, durationFrames - endFrame);
			for (const neighbor of stationaryClips) {
				const neighborStart = frameAt(neighbor.startTime);
				const neighborEnd = frameAt(neighbor.startTime + neighbor.duration);
				if (neighborEnd <= startFrame) {
					minDelta = Math.max(minDelta, neighborEnd - startFrame);
				} else if (neighborStart >= endFrame) {
					maxDelta = Math.min(maxDelta, neighborStart - endFrame);
				}
			}
		}
	}

	if (!hasMovableClip || minDelta > maxDelta) return 0;
	return Math.max(minDelta, Math.min(maxDelta, requested));
}

export function nudgeClips(
	tracks: Track[],
	clipIds: string[],
	deltaFrames: number,
	timelineDuration: number
): Track[] {
	if (clipIds.length === 0 || deltaFrames === 0) return tracks;
	const delta = resolveNudgeDeltaFrames(tracks, clipIds, deltaFrames, timelineDuration);
	if (delta === 0) return tracks;
	const selectedIds = new Set(clipIds);
	let changed = false;
	const nextTracks = tracks.map((track) => {
		if (track.locked) return track;
		return {
			...track,
			clips: track.clips.map((clip) => {
				if (!selectedIds.has(clip.id)) return clip;
				changed = true;
				const startFrame = Math.round(clip.startTime * FRAME_RATE) + delta;
				return { ...clip, startTime: roundToFrame(startFrame / FRAME_RATE) };
			})
		};
	});
	return changed ? nextTracks : tracks;
}

// point-move helper used while dragging linked partners and groups; each clip
// keeps the old independent timeline clamp so drag behavior stays unchanged
function shiftClipsByFrames(
	tracks: Track[],
	clipIds: string[],
	deltaFrames: number,
	timelineDuration: number
): Track[] {
	if (clipIds.length === 0 || deltaFrames === 0) return tracks;
	const deltaSeconds = deltaFrames / FRAME_RATE;
	const selectedIds = new Set(clipIds);
	let changed = false;
	const nextTracks = tracks.map((track) => {
		if (track.locked) return track;
		return {
			...track,
			clips: track.clips.map((clip) => {
				if (!selectedIds.has(clip.id)) return clip;
				const newStart = clampClipStart(
					clip.startTime + deltaSeconds,
					clip.duration,
					timelineDuration
				);
				if (newStart === clip.startTime) return clip;
				changed = true;
				return { ...clip, startTime: newStart };
			})
		};
	});
	return changed ? nextTracks : tracks;
}

// ----- linked A/V clips -----
// clips that share a sourceInstanceId form a linked set (a video clip and the
// audio clip created alongside it). linking is used to keep matching video and
// audio pieces in lockstep for selection, moves, razors and deletes.
// only clips on a different track count as linked: same-track pieces that were
// cut out of one insert share the instance id but are not an A/V pair.
export function getLinkedClipIds(tracks: Track[], clipId: string): string[] {
	const clipTrackIndex = tracks.findIndex((track) =>
		track.clips.some((candidate) => candidate.id === clipId)
	);
	const clip = tracks[clipTrackIndex]?.clips.find((candidate) => candidate.id === clipId);
	if (clipTrackIndex < 0 || !clip?.sourceInstanceId) return [];
	const linkedIds: string[] = [];
	for (let index = 0; index < tracks.length; index += 1) {
		if (index === clipTrackIndex) continue;
		for (const candidate of tracks[index].clips) {
			if (candidate.sourceInstanceId === clip.sourceInstanceId) linkedIds.push(candidate.id);
		}
	}
	return linkedIds;
}

export function hasLinkedClip(tracks: Track[], clipId: string): boolean {
	return getLinkedClipIds(tracks, clipId).length > 0;
}

export function expandLinkedSelection(tracks: Track[], clipIds: string[]): string[] {
	const expanded = new Set<string>();
	for (const clipId of clipIds) {
		expanded.add(clipId);
		for (const linkedId of getLinkedClipIds(tracks, clipId)) expanded.add(linkedId);
	}
	return [...expanded];
}

// move a clip (and its group, if any) and nudge every linked partner by the
// same delta so video and audio stay in lockstep when either side is dragged
export function moveLinkedClips(
	tracks: Track[],
	clipId: string,
	targetTrackId: string,
	startTime: number,
	timelineDuration: number
): Track[] {
	const sourceTrack = tracks.find((track) => track.clips.some((clip) => clip.id === clipId));
	const clip = sourceTrack?.clips.find((candidate) => candidate.id === clipId);
	if (!clip) return tracks;
	const deltaFrames = Math.round((startTime - clip.startTime) * FRAME_RATE);
	const base = clip.groupId
		? moveGroupedClips(tracks, clipId, deltaFrames / FRAME_RATE, timelineDuration)
		: moveClip(tracks, clipId, targetTrackId, startTime, timelineDuration);
	const linkedIds = getLinkedClipIds(tracks, clipId);
	if (linkedIds.length === 0 || deltaFrames === 0) return base;
	return shiftClipsByFrames(base, linkedIds, deltaFrames, timelineDuration);
}

export function updateClipProperty(
	tracks: Track[],
	clipId: string,
	updater: (clip: Clip) => Clip
): Track[] {
	let changed = false;
	const nextTracks = tracks.map((track) => {
		if (track.locked) return track;
		const clipIndex = track.clips.findIndex((clip) => clip.id === clipId);
		if (clipIndex < 0) return track;
		const nextClip = updater(track.clips[clipIndex]);
		if (nextClip === track.clips[clipIndex]) return track;
		changed = true;
		const clips = [...track.clips];
		clips[clipIndex] = nextClip;
		return { ...track, clips };
	});
	return changed ? nextTracks : tracks;
}

export function groupClips(tracks: Track[], clipIds: string[], groupId: string): Track[] {
	if (clipIds.length < 2) return tracks;
	const selectedIds = new Set(clipIds);
	let changed = false;
	const nextTracks = tracks.map((track) => {
		if (track.locked) return track;
		return {
			...track,
			clips: track.clips.map((clip) => {
				if (!selectedIds.has(clip.id) || clip.groupId === groupId) return clip;
				changed = true;
				return { ...clip, groupId };
			})
		};
	});
	return changed ? nextTracks : tracks;
}

export function ungroupClips(tracks: Track[], clipIds: string[]): Track[] {
	const selectedIds = new Set(clipIds);
	let changed = false;
	const nextTracks = tracks.map((track) => {
		if (track.locked) return track;
		return {
			...track,
			clips: track.clips.map((clip) => {
				if (!selectedIds.has(clip.id) || !clip.groupId) return clip;
				changed = true;
				const { groupId: _groupId, ...rest } = clip;
				return rest;
			})
		};
	});
	return changed ? nextTracks : tracks;
}

export function moveGroupedClips(
	tracks: Track[],
	clipId: string,
	deltaStartTime: number,
	timelineDuration: number
): Track[] {
	const sourceTrack = tracks.find((track) => track.clips.some((clip) => clip.id === clipId));
	const clip = sourceTrack?.clips.find((candidate) => candidate.id === clipId);
	if (!clip || !clip.groupId) return tracks;

	const groupClipIds = tracks
		.flatMap((track) => track.clips)
		.filter((candidate) => candidate.groupId === clip.groupId)
		.map((candidate) => candidate.id);

	return shiftClipsByFrames(
		tracks,
		groupClipIds,
		Math.round(deltaStartTime * FRAME_RATE),
		timelineDuration
	);
}

export function wrapClipsInSequence(
	tracks: Track[],
	clipIds: string[],
	sequenceId: string
): Track[] {
	const selectedIds = new Set(clipIds);
	const selectedClips = tracks
		.flatMap((track) => track.clips.map((clip) => ({ track, clip })))
		.filter(({ track, clip }) => !track.locked && selectedIds.has(clip.id));
	if (selectedClips.length < 2) return tracks;

	const startTime = Math.min(...selectedClips.map(({ clip }) => clip.startTime));
	const endTime = Math.max(...selectedClips.map(({ clip }) => clip.startTime + clip.duration));
	const sequenceTrackIds = new Map<string, string>();
	const sequenceTracks: SequenceClipTrack[] = [];

	for (const track of tracks) {
		const clips = track.clips
			.filter((clip) => selectedIds.has(clip.id))
			.map((clip) => ({ ...clip, startTime: roundToFrame(clip.startTime - startTime) }));
		if (clips.length === 0 || track.locked) continue;
		const id = `${sequenceId}-${track.id}`;
		sequenceTrackIds.set(track.id, id);
		sequenceTracks.push({
			id,
			name: track.name,
			type: track.type,
			color: track.color,
			muted: track.muted,
			hidden: track.hidden,
			captionOffset: track.captionOffset,
			locked: track.locked,
			volume: track.volume,
			pan: track.pan,
			clips
		});
	}

	const firstTrackId = selectedClips[0].track.id;
	let inserted = false;
	let changed = false;
	const nextTracks = tracks.map((track) => {
		if (track.locked) return track;
		const remaining = track.clips.filter((clip) => !selectedIds.has(clip.id));
		if (remaining.length !== track.clips.length) changed = true;
		if (track.id !== firstTrackId || inserted) return { ...track, clips: remaining };
		inserted = true;
		return {
			...track,
			clips: [
				...remaining,
				{
					id: sequenceId,
					name: t('nestedSequence'),
					startTime,
					duration: roundToFrame(endTime - startTime),
					sourceInstanceId: sequenceId,
					sequence: { tracks: sequenceTracks }
				}
			].sort((left, right) => left.startTime - right.startTime)
		};
	});
	return changed && sequenceTracks.length > 0 ? nextTracks : tracks;
}

export function unwrapSequenceClip(tracks: Track[], sequenceClipId: string): Track[] {
	const sourceTrack = tracks.find((track) =>
		track.clips.some((clip) => clip.id === sequenceClipId)
	);
	const sequenceClip = sourceTrack?.clips.find((clip) => clip.id === sequenceClipId);
	if (!sourceTrack || sourceTrack.locked || !sequenceClip?.sequence) return tracks;

	const clips = sequenceClip.sequence.tracks.flatMap((track) =>
		track.clips.map((clip) => ({
			...clip,
			id: `${clip.id}-unwrapped-${Date.now()}`,
			startTime: roundToFrame(sequenceClip.startTime + clip.startTime)
		}))
	);

	return tracks.map((track) =>
		track.id === sourceTrack.id
			? {
					...track,
					clips: [...track.clips.filter((clip) => clip.id !== sequenceClipId), ...clips].sort(
						(left, right) => left.startTime - right.startTime
					)
				}
			: track
	);
}

function interpolateKeyframes(
	keyframes: Keyframe[],
	clipTime: number,
	property: KeyframeProperty
): number | null {
	let previous: Keyframe | null = null;
	let next: Keyframe | null = null;

	for (const keyframe of keyframes) {
		if (keyframe.property !== property) continue;
		if (keyframe.time <= clipTime && (!previous || keyframe.time > previous.time)) {
			previous = keyframe;
		}
		if (keyframe.time >= clipTime && (!next || keyframe.time < next.time)) {
			next = keyframe;
		}
	}

	if (!previous) return next?.value ?? null;
	if (!next || previous.time === next.time) return previous.value;

	const progress = (clipTime - previous.time) / (next.time - previous.time);
	const easedProgress = applyEasing(progress, previous.easing, previous.bezier);
	return previous.value + (next.value - previous.value) * easedProgress;
}

export function clampKeyframeValue(property: KeyframeProperty, value: number): number {
	if (!Number.isFinite(value)) {
		if (property === 'scale' || property === 'volume' || property === 'speed') return 1;
		if (property === 'opacity') return 100;
		if (property === 'x' || property === 'y') return 50;
			if (property === 'framingX' || property === 'framingY') return 0;
		if (property === 'maskX' || property === 'maskY') return 0;
		if (property === 'rotation') return 0;
		return 0;
	}
	if (property === 'scale') return Math.min(MAX_VISUAL_SCALE, Math.max(MIN_VISUAL_SCALE, value));
	if (property === 'rotation') {
		return Math.min(MAX_VISUAL_ROTATION, Math.max(MIN_VISUAL_ROTATION, value));
	}
	if (property === 'opacity') return Math.min(100, Math.max(0, value));
	if (property === 'volume') return Math.min(4, Math.max(0, value));
	if (property === 'speed') return Math.min(MAX_CLIP_SPEED, Math.max(MIN_CLIP_SPEED, value));
	if (property === 'audioFadeIn' || property === 'audioFadeOut') {
		return Math.min(5, Math.max(0, value));
	}
	if (property === 'framingX' || property === 'framingY') {
		return clampFramingOffset(value);
	}
	if (property === 'maskX' || property === 'maskY') {
		return Math.min(MAX_MASK_OFFSET, Math.max(0, value));
	}
	if (property === 'hue') return Math.min(180, Math.max(-180, value));
	if (property === 'spill') return Math.min(100, Math.max(0, value));
	if (property === 'brightness' || property === 'contrast' || property === 'saturation') {
		return Math.min(100, Math.max(-100, value));
	}
	return Math.min(150, Math.max(-50, value));
}

export function hasKeyframesForProperty(clip: Clip, property: KeyframeProperty): boolean {
	return clip.keyframes?.some((keyframe) => keyframe.property === property) ?? false;
}

export function getClipKeyframeTimes(clip: Clip): number[] {
	const frames = new Set<number>();
	for (const keyframe of clip.keyframes ?? []) {
		frames.add(frameIndex(keyframe.time));
	}
	return [...frames].sort((left, right) => left - right).map((frame) => frame / FRAME_RATE);
}

export function removeClipKeyframesAtTime(clip: Clip, time: number): Clip {
	const targetFrame = frameIndex(time);
	const keyframes = clip.keyframes?.filter((keyframe) => frameIndex(keyframe.time) !== targetFrame);
	if (keyframes?.length === clip.keyframes?.length) return clip;
	return { ...clip, keyframes: keyframes?.length ? keyframes : undefined };
}

export function getClipKeyframeValue(
	clip: Clip,
	clipTime: number,
	property: KeyframeProperty
): number {
	if (property === 'opacity') return getClipVisualState(clip, clipTime).opacity * 100;
	const state = getClipVisualState(clip, clipTime);
	if (property === 'x' || property === 'y' || property === 'scale' || property === 'rotation') {
		return state.transform[property];
	}
	if (property === 'volume') return state.volume;
	if (property === 'audioFadeIn') return state.audioFadeIn;
	if (property === 'audioFadeOut') return state.audioFadeOut;
	if (property === 'framingX') return state.framingX;
	if (property === 'framingY') return state.framingY;
	if (property === 'maskX') return state.mask?.x ?? 0;
	if (property === 'maskY') return state.mask?.y ?? 0;
	if (property === 'spill') return getClipChromaKeyState(clip, clipTime).spill;
	if (property === 'speed') return getClipSpeedAt(clip, clipTime);
	return state.colorAdjust[property];
}

export function getClipChromaKeyState(clip: Clip, clipTime: number): ChromaKeyState {
	const config = clip.chromaKey;
	if (!config) {
		return { ...DEFAULT_CHROMA_KEY, spill: DEFAULT_CHROMA_KEY.spillSuppression };
	}
	const keyframes = getClipKeyframeIndex(clip);
	const spill = resolveKeyframeSeries(keyframes.spill, clipTime) ?? config.spillSuppression;
	return { ...config, spill: clampKeyframeValue('spill', spill) };
}

// Fritsch-Carlson monotone tangents over (time, speed) samples: the speed curve
// never overshoots its keyframes, so a 1x -> 4x -> 1x ramp stays in that range.
function buildSpeedTangents(times: number[], speeds: number[]): number[] {
	const count = times.length;
	const tangents = new Array<number>(count).fill(0);
	if (count < 2) return tangents;
	const slopes = new Array<number>(count - 1);
	for (let index = 0; index < count - 1; index += 1) {
		const span = times[index + 1] - times[index];
		slopes[index] = span > 1e-6 ? (speeds[index + 1] - speeds[index]) / span : 0;
	}
	tangents[0] = slopes[0];
	tangents[count - 1] = slopes[count - 2];
	for (let index = 1; index < count - 1; index += 1) {
		const left = slopes[index - 1];
		const right = slopes[index];
		tangents[index] = left * right <= 0 ? 0 : (left + right) / 2;
	}
	for (let index = 0; index < count - 1; index += 1) {
		const slope = slopes[index];
		if (Math.abs(slope) < 1e-9) {
			tangents[index] = 0;
			tangents[index + 1] = 0;
			continue;
		}
		const leftRatio = tangents[index] / slope;
		const rightRatio = tangents[index + 1] / slope;
		const magnitude = Math.hypot(leftRatio, rightRatio);
		if (magnitude > 3) {
			const scale = 3 / magnitude;
			tangents[index] = scale * leftRatio * slope;
			tangents[index + 1] = scale * rightRatio * slope;
		}
	}
	return tangents;
}

// cubic Hermite integral basis: the antiderivative of the Hermite basis
// functions over 0..u, so a segment's source time is exact, not sampled
function hermiteIntegral(u: number): [number, number, number, number] {
	const u2 = u * u;
	const u3 = u2 * u;
	const u4 = u3 * u;
	return [
		0.5 * u4 - u3 + u,
		0.25 * u4 - (2 / 3) * u3 + 0.5 * u2,
		-0.5 * u4 + u3,
		0.25 * u4 - (1 / 3) * u3
	];
}

function evaluateSpeedCurveAt(
	series: Keyframe[],
	tangents: number[],
	clipTime: number
): number {
	if (series.length === 1) return series[0].value;
	if (clipTime <= series[0].time) return series[0].value;
	const last = series[series.length - 1];
	if (clipTime >= last.time) return last.value;
	let index = 0;
	while (index < series.length - 2 && clipTime > series[index + 1].time) index += 1;
	const start = series[index];
	const end = series[index + 1];
	const span = end.time - start.time;
	if (span <= 1e-6) return end.value;
	const u = (clipTime - start.time) / span;
	const u2 = u * u;
	const u3 = u2 * u;
	const h00 = 2 * u3 - 3 * u2 + 1;
	const h10 = u3 - 2 * u2 + u;
	const h01 = -2 * u3 + 3 * u2;
	const h11 = u3 - u2;
	return (
		h00 * start.value +
		h10 * span * tangents[index] +
		h01 * end.value +
		h11 * span * tangents[index + 1]
	);
}

export function getClipSpeedAt(clip: Clip, clipTime: number): number {
	const series = getClipKeyframeIndex(clip).speed;
	if (series.length === 0) return clip.speed ?? 1;
	const tangents = buildSpeedTangents(
		series.map((keyframe) => keyframe.time),
		series.map((keyframe) => keyframe.value)
	);
	return evaluateSpeedCurveAt(series, tangents, clipTime);
}

export function getClipSpeedRange(clip: Clip): { min: number; max: number } | null {
	const animated = clip.keyframes?.some((keyframe) => keyframe.property === 'speed') ?? false;
	if (!animated) return null;
	let min = clip.speed ?? 1;
	let max = clip.speed ?? 1;
	for (const keyframe of clip.keyframes ?? []) {
		if (keyframe.property !== 'speed') continue;
		min = Math.min(min, keyframe.value);
		max = Math.max(max, keyframe.value);
	}
	return { min, max };
}

// source time consumed up to clipTime, integrating the speed curve
// speed segments interpolate between keyframes with their easing; the curve
// before the first and after the last speed keyframe holds a constant speed
export function getClipSourceOffset(clip: Clip, clipTime: number): number {
	const keyframes = getClipKeyframeIndex(clip);
	const series = keyframes.speed;
	const time = Math.min(clip.duration, Math.max(0, clipTime));
	if (series.length === 0) return time * (clip.speed ?? 1);

	const times = series.map((keyframe) => keyframe.time);
	const speeds = series.map((keyframe) => keyframe.value);
	const tangents = buildSpeedTangents(times, speeds);

	let offset = 0;
	let segmentStart = 0;
	let segmentSpeed = speeds[0];
	for (let index = 0; index < series.length; index += 1) {
		const segmentEnd = times[index];
		const segmentDuration = segmentEnd - segmentStart;
		const nextSpeed = speeds[index];
		const tangentStart = index === 0 ? 0 : tangents[index - 1];
		const tangentEnd = index === 0 ? 0 : tangents[index];
		if (segmentDuration > 0) {
			if (time <= segmentEnd) {
				const u = (time - segmentStart) / segmentDuration;
				const [h00, h10, h01, h11] = hermiteIntegral(u);
				return (
					offset +
					segmentDuration *
						(h00 * segmentSpeed +
							h10 * segmentDuration * tangentStart +
							h01 * nextSpeed +
							h11 * segmentDuration * tangentEnd)
				);
			}
			const [i00, i10, i01, i11] = hermiteIntegral(1);
			offset +=
				segmentDuration *
				(i00 * segmentSpeed +
					i10 * segmentDuration * tangentStart +
					i01 * nextSpeed +
					i11 * segmentDuration * tangentEnd);
		}
		segmentStart = segmentEnd;
		segmentSpeed = nextSpeed;
	}
	return offset + segmentSpeed * Math.max(0, time - segmentStart);
}

export function getClipSourceTime(clip: Clip, clipTime: number): number {
	const sourceStart = clip.sourceStart ?? 0;
	if (clip.frozen === true) return sourceStart;
	const offset = getClipSourceOffset(clip, clipTime);
	if (clip.reversed === true) {
		return sourceStart + getClipSourceOffset(clip, clip.duration) - offset;
	}
	return sourceStart + offset;
}

// longest clip time that consumes at most maxSourceOffset source seconds
// used to bound right-edge trims against the persisted source duration
export function getClipSourceLimitDuration(clip: Clip, maxSourceOffset: number): number {
	if (maxSourceOffset <= 0) return 0;
	const keyframes = getClipKeyframeIndex(clip);
	const series = keyframes.speed;
	if (series.length === 0) {
		const speed = clip.speed ?? 1;
		return speed > 0 ? maxSourceOffset / speed : 0;
	}
	let minSpeed = clip.speed ?? 1;
	for (const keyframe of series) minSpeed = Math.min(minSpeed, keyframe.value);
	if (minSpeed <= 0) return 0;
	let low = 0;
	let high = maxSourceOffset / minSpeed + 1;
	for (let iteration = 0; iteration < 48; iteration += 1) {
		const middle = (low + high) / 2;
		if (getClipSourceOffset(clip, middle) <= maxSourceOffset) {
			low = middle;
		} else {
			high = middle;
		}
	}
	return roundToFrame(low);
}

export function upsertClipKeyframe(
	clip: Clip,
	property: KeyframeProperty,
	value: number,
	time: number,
	id: string
): Clip {
	return upsertClipKeyframes(clip, time, [{ id, property, value }]);
}

export function upsertClipKeyframes(clip: Clip, time: number, values: KeyframeValue[]): Clip {
	if (values.length === 0) return clip;
	const frameTime = clampClipTimeToFrame(time, clip.duration);
	const updates = new Map(values.map((value) => [value.property, value]));
	const updatedProperties = new Set<KeyframeProperty>();
	const keyframes: Keyframe[] = [];

	for (const keyframe of clip.keyframes ?? []) {
		const update = updates.get(keyframe.property);
		if (!update || frameIndex(keyframe.time) !== frameIndex(frameTime)) {
			keyframes.push({ ...keyframe });
			continue;
		}
		if (updatedProperties.has(keyframe.property)) continue;
		updatedProperties.add(keyframe.property);
		keyframes.push({
			...keyframe,
			time: frameTime,
			value: clampKeyframeValue(keyframe.property, update.value),
			easing: update.easing ?? keyframe.easing,
			bezier: update.bezier ?? keyframe.bezier
		});
	}

	for (const update of values) {
		if (updatedProperties.has(update.property)) continue;
		updatedProperties.add(update.property);
		keyframes.push({
			id: update.id,
			time: frameTime,
			property: update.property,
			value: clampKeyframeValue(update.property, update.value),
			easing: update.easing ?? 'linear',
			bezier: update.easing === 'bezier' ? (update.bezier ?? DEFAULT_BEZIER_POINTS) : undefined
		});
	}

	keyframes.sort(compareKeyframes);
	return { ...clip, keyframes };
}

export function splitClipKeyframes(
	clip: Clip,
	splitTime: number,
	leftIdPrefix: string,
	rightIdPrefix: string
): { left: Keyframe[] | undefined; right: Keyframe[] | undefined } {
	const frameTime = clampClipTimeToFrame(splitTime, clip.duration);
	const properties = getAnimatedProperties(clip.keyframes);
	if (properties.length === 0) return { left: undefined, right: undefined };

	const boundaryValues = properties.map((property) => ({
		property,
		value: interpolateKeyframes(clip.keyframes ?? [], frameTime, property) ?? 0
	}));
	const left = (clip.keyframes ?? [])
		.filter((keyframe) => frameIndex(keyframe.time) <= frameIndex(frameTime))
		.map((keyframe) => ({ ...keyframe }));
	const right = (clip.keyframes ?? [])
		.filter((keyframe) => frameIndex(keyframe.time) >= frameIndex(frameTime))
		.map((keyframe) => ({ ...keyframe, time: roundToFrame(keyframe.time - frameTime) }));

	for (const boundary of boundaryValues) {
		if (
			!left.some(
				(keyframe) => keyframe.property === boundary.property && keyframe.time === frameTime
			)
		) {
			left.push(
				createBoundaryKeyframe(boundary, frameTime, `${leftIdPrefix}-${boundary.property}`)
			);
		}
		if (!right.some((keyframe) => keyframe.property === boundary.property && keyframe.time === 0)) {
			right.push(createBoundaryKeyframe(boundary, 0, `${rightIdPrefix}-${boundary.property}`));
		}
	}

	left.sort(compareKeyframes);
	right.sort(compareKeyframes);
	return {
		left: left.map((keyframe, index) => ({ ...keyframe, id: `${leftIdPrefix}-${index}` })),
		right: right.map((keyframe, index) => ({ ...keyframe, id: `${rightIdPrefix}-${index}` }))
	};
}

// split one clip at several absolute timeline times, keeping source offsets,
// reverse/frozen semantics and keyframes intact for every resulting piece
export function splitClipAtTimes(
	clip: Clip,
	cutTimes: number[],
	createId: (prefix: string) => string
): Clip[] {
	const clipEnd = roundToFrame(clip.startTime + clip.duration);
	const times = [...new Set(cutTimes.map((time) => roundToFrame(time)))]
		.filter((time) => time > roundToFrame(clip.startTime) + 1e-4 && time < clipEnd - 1e-4)
		.sort((left, right) => left - right);
	if (times.length === 0) return [clip];
	const pieces: Clip[] = [];
	let current: Clip = { ...clip };
	for (const cutTime of times) {
		const splitTime = roundToFrame(cutTime - current.startTime);
		if (splitTime <= 1e-4 || splitTime >= current.duration - 1e-4) continue;
		const leftId = createId('clip');
		const rightId = createId('clip');
		const splitKeyframes = splitClipKeyframes(
			current,
			splitTime,
			`${leftId}-keyframe`,
			`${rightId}-keyframe`
		);
		const splitSourceTime = roundToFrame(getClipSourceTime(current, splitTime));
		const leftClip: Clip = {
			...current,
			id: leftId,
			duration: splitTime,
			keyframes: splitKeyframes.left,
			sourceStart: current.reversed === true ? splitSourceTime : (current.sourceStart ?? 0)
		};
		const rightClip: Clip = {
			...current,
			id: rightId,
			startTime: roundToFrame(current.startTime + splitTime),
			duration: roundToFrame(current.startTime + current.duration - cutTime),
			sourceStart:
				current.frozen === true || current.reversed === true
					? (current.sourceStart ?? 0)
					: splitSourceTime,
			keyframes: splitKeyframes.right
		};
		pieces.push(leftClip);
		current = rightClip;
	}
	if (pieces.length === 0) return [clip];
	pieces.push(current);
	return pieces;
}

export function trimClipKeyframesStart(
	clip: Clip,
	trimTime: number,
	idPrefix: string
): Keyframe[] | undefined {
	const frameTime = clampClipTimeToFrame(trimTime, clip.duration);
	const properties = getAnimatedProperties(clip.keyframes);
	if (properties.length === 0) return undefined;
	const keyframes = (clip.keyframes ?? [])
		.filter((keyframe) => frameIndex(keyframe.time) >= frameIndex(frameTime))
		.map((keyframe) => ({ ...keyframe, time: roundToFrame(keyframe.time - frameTime) }));

	for (const property of properties) {
		if (keyframes.some((keyframe) => keyframe.property === property && keyframe.time === 0))
			continue;
		const value = interpolateKeyframes(clip.keyframes ?? [], frameTime, property);
		if (value === null) continue;
		keyframes.push(createBoundaryKeyframe({ property, value }, 0, `${idPrefix}-${property}`));
	}

	keyframes.sort(compareKeyframes);
	return keyframes;
}

export function trimClipKeyframesEnd(
	clip: Clip,
	trimTime: number,
	idPrefix: string
): Keyframe[] | undefined {
	const frameTime = clampClipTimeToFrame(trimTime, clip.duration);
	const properties = getAnimatedProperties(clip.keyframes);
	if (properties.length === 0) return undefined;
	const keyframes = (clip.keyframes ?? [])
		.filter((keyframe) => frameIndex(keyframe.time) <= frameIndex(frameTime))
		.map((keyframe) => ({ ...keyframe }));

	for (const property of properties) {
		if (
			keyframes.some(
				(keyframe) =>
					keyframe.property === property && frameIndex(keyframe.time) === frameIndex(frameTime)
			)
		) {
			continue;
		}
		const value = interpolateKeyframes(clip.keyframes ?? [], frameTime, property);
		if (value === null) continue;
		keyframes.push(
			createBoundaryKeyframe({ property, value }, frameTime, `${idPrefix}-${property}`)
		);
	}

	keyframes.sort(compareKeyframes);
	return keyframes;
}

function clampClipTimeToFrame(time: number, duration: number): number {
	const safeTime = Number.isFinite(time) ? time : 0;
	const maxFrame = Math.max(0, Math.floor(duration * FRAME_RATE + Number.EPSILON));
	return Math.min(maxFrame, Math.max(0, Math.round(safeTime * FRAME_RATE))) / FRAME_RATE;
}

function frameIndex(time: number): number {
	return Math.round(time * FRAME_RATE);
}

function compareKeyframes(left: Keyframe, right: Keyframe): number {
	return left.time - right.time || left.property.localeCompare(right.property);
}

function getAnimatedProperties(keyframes: Keyframe[] | undefined): KeyframeProperty[] {
	return [...new Set(keyframes?.map((keyframe) => keyframe.property) ?? [])];
}

function createBoundaryKeyframe(
	value: Pick<Keyframe, 'property' | 'value'>,
	time: number,
	id: string
): Keyframe {
	return { ...value, id, time, easing: 'linear' };
}

function applyEasing(t: number, easing: KeyframeEasing, bezier?: BezierControlPoints): number {
	if (easing === 'linear') return t;
	if (easing === 'ease-in') return t * t;
	if (easing === 'ease-out') return 1 - (1 - t) * (1 - t);
	if (easing === 'ease-in-out') return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
	if (easing === 'bezier' && bezier) return cubicBezierEasing(bezier, t);
	return t;
}

// evaluate the y coordinate of a cubic bezier at x (unit interval). solves for
// the curve parameter via Newton-Raphson, then samples the y component.
function cubicBezierEasing(bezier: BezierControlPoints, x: number): number {
	const [x1, y1, x2, y2] = bezier;
	const clampedX = Math.min(1, Math.max(0, x));

	// derivative of the x component: 3(1-t)²(x1-0) + 6(1-t)t(x2-x1) + 3t²(1-x2)
	const derivative = (t: number) =>
		3 * (1 - t) * (1 - t) * x1 + 6 * (1 - t) * t * (x2 - x1) + 3 * t * t * (1 - x2);

	let t = clampedX;
	for (let iteration = 0; iteration < 12; iteration += 1) {
		const error = bezierX(x1, x2, t) - clampedX;
		if (Math.abs(error) < 1e-6) break;
		const slope = derivative(t);
		if (Math.abs(slope) < 1e-6) break;
		t = Math.min(1, Math.max(0, t - error / slope));
	}

	return bezierY(y1, y2, t);
}

function bezierX(x1: number, x2: number, t: number): number {
	const u = 1 - t;
	return 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t;
}

function bezierY(y1: number, y2: number, t: number): number {
	const u = 1 - t;
	return 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t;
}

export function getColorAdjustFilter(adjust: ColorAdjust | undefined): string {
	// one filter string drives both the css preview and the canvas export
	if (!adjust) return '';
	const temperature = adjust.temperature ?? 0;
	const tint = adjust.tint ?? 0;
	if (
		adjust.brightness === 0 &&
		adjust.contrast === 0 &&
		adjust.saturation === 0 &&
		adjust.hue === 0 &&
		temperature === 0 &&
		tint === 0
	) {
		return '';
	}
	const parts: string[] = [];
	if (adjust.brightness !== 0) {
		parts.push(`brightness(${1 + adjust.brightness / 100})`);
	}
	if (adjust.contrast !== 0) {
		parts.push(`contrast(${1 + adjust.contrast / 100})`);
	}
	if (adjust.saturation !== 0) {
		parts.push(`saturate(${1 + adjust.saturation / 100})`);
	}
	if (temperature !== 0) {
		// warm pushes toward sepia, cool pulls the hue back toward blue, both
		// scaled so 100 is a strong but still usable grade
		if (temperature > 0) {
			parts.push(`sepia(${(temperature / 100) * 0.5})`);
			parts.push(`saturate(${1 + (temperature / 100) * 0.25})`);
		} else {
			const cool = -temperature / 100;
			parts.push(`sepia(${cool * 0.3})`);
			parts.push(`hue-rotate(${cool * 180}deg)`);
			parts.push(`saturate(${1 + cool * 0.2})`);
		}
	}
	if (tint !== 0) {
		// sepia gives the hue a base to rotate: negative lands on green, positive
		// on magenta, scaled so 100 is noticeable but still usable
		const strength = Math.abs(tint) / 100;
		parts.push(`sepia(${strength * 0.35})`);
		parts.push(`hue-rotate(${(tint > 0 ? -1 : 1) * strength * 70}deg)`);
	}
	if (adjust.hue !== 0) {
		parts.push(`hue-rotate(${adjust.hue}deg)`);
	}
	return parts.join(' ');
}

export function getClipVisualTransform(clip: Clip, clipTime: number): VisualTransform {
	return getClipVisualState(clip, clipTime).transform;
}

type ClipKeyframeIndex = Record<KeyframeProperty, Keyframe[]>;

const keyframeIndexByClip = new WeakMap<Clip, ClipKeyframeIndex>();

function createClipVisualState(
	transform: VisualTransform,
	opacity: number,
	volume: number,
	audioFadeIn: number,
	audioFadeOut: number,
	colorAdjust: ColorAdjust,
	framingX: number,
	framingY: number
): ClipVisualState {
	return {
		transform,
		opacity: Math.max(0, Math.min(1, opacity)),
		volume,
		audioFadeIn,
		audioFadeOut,
		colorAdjust,
		framingX,
		framingY
	};
}
// mask follow stores the mask top-left corner in the maskX/maskY keyframe
// slots as frame fractions, so the resolved rect is the base geometry moved
// to that corner
function resolveMaskAt(
	clip: Clip,
	keyframes: ClipKeyframeIndex,
	clipTime: number
): ClipRegionMask | undefined {
	const mask = clip.mask;
	if (!mask) return undefined;
	const x = resolveKeyframeSeries(keyframes.maskX, clipTime);
	const y = resolveKeyframeSeries(keyframes.maskY, clipTime);
	if (x === null && y === null) return mask;
	const nextX = clampRegionMaskUnit(x ?? mask.x, mask.x);
	const nextY = clampRegionMaskUnit(y ?? mask.y, mask.y);
	if (nextX === mask.x && nextY === mask.y) return mask;
	return { ...mask, x: nextX, y: nextY };
}

export function getClipVisualState(clip: Clip, clipTime: number): ClipVisualState {
	const base: VisualTransform = { ...DEFAULT_VISUAL_TRANSFORM, ...clip.visualTransform };
	let opacity = clip.opacity ?? 1;
	const baseColorAdjust = clip.colorAdjust ?? DEFAULT_COLOR_ADJUST;
	if (!clip.keyframes || clip.keyframes.length === 0) {
		const state = createClipVisualState(
			base,
			opacity,
			clip.volume ?? 1,
			clip.audioFadeIn ?? 0,
			clip.audioFadeOut ?? 0,
			baseColorAdjust,
			clampFramingOffset(clip.framingX),
			clampFramingOffset(clip.framingY)
		);
		state.mask = clip.mask;
		return state;
	}

	const keyframes = getClipKeyframeIndex(clip);
	const x = resolveKeyframeSeries(keyframes.x, clipTime);
	const y = resolveKeyframeSeries(keyframes.y, clipTime);
	const scale = resolveKeyframeSeries(keyframes.scale, clipTime);
	const rotation = resolveKeyframeSeries(keyframes.rotation, clipTime);
	const keyframeOpacity = resolveKeyframeSeries(keyframes.opacity, clipTime);
	if (keyframeOpacity !== null) opacity = keyframeOpacity / 100;
	const state = createClipVisualState(
		{
			x: x ?? base.x,
			y: y ?? base.y,
			scale: scale ?? base.scale,
			rotation: rotation ?? base.rotation,
			flipX: base.flipX,
			flipY: base.flipY,
			blendMode: base.blendMode,
			mask: base.mask
		},
		opacity,
		resolveKeyframeSeries(keyframes.volume, clipTime) ?? clip.volume ?? 1,
		resolveKeyframeSeries(keyframes.audioFadeIn, clipTime) ?? clip.audioFadeIn ?? 0,
		resolveKeyframeSeries(keyframes.audioFadeOut, clipTime) ?? clip.audioFadeOut ?? 0,
		{
			brightness:
				resolveKeyframeSeries(keyframes.brightness, clipTime) ?? baseColorAdjust.brightness,
			contrast: resolveKeyframeSeries(keyframes.contrast, clipTime) ?? baseColorAdjust.contrast,
			saturation:
				resolveKeyframeSeries(keyframes.saturation, clipTime) ?? baseColorAdjust.saturation,
			hue: resolveKeyframeSeries(keyframes.hue, clipTime) ?? baseColorAdjust.hue,
			temperature: baseColorAdjust.temperature ?? 0,
			tint: baseColorAdjust.tint ?? 0
		},
		resolveKeyframeSeries(keyframes.framingX, clipTime) ?? clampFramingOffset(clip.framingX),
		resolveKeyframeSeries(keyframes.framingY, clipTime) ?? clampFramingOffset(clip.framingY)
	);
	state.mask = resolveMaskAt(clip, keyframes, clipTime);
	return state;
}

function getClipKeyframeIndex(clip: Clip): ClipKeyframeIndex {
	const cached = keyframeIndexByClip.get(clip);
	if (cached) return cached;
	const index = Object.fromEntries(
		KEYFRAME_PROPERTIES.map((property) => [property, [] as Keyframe[]])
	) as ClipKeyframeIndex;
	for (const keyframe of clip.keyframes ?? []) index[keyframe.property].push(keyframe);
	for (const keyframes of Object.values(index)) {
		keyframes.sort((left, right) => left.time - right.time);
	}
	keyframeIndexByClip.set(clip, index);
	return index;
}

function resolveKeyframeSeries(keyframes: Keyframe[], clipTime: number): number | null {
	if (keyframes.length === 0) return null;
	let low = 0;
	let high = keyframes.length;
	while (low < high) {
		const middle = (low + high) >>> 1;
		if (keyframes[middle].time <= clipTime) {
			low = middle + 1;
			continue;
		}
		high = middle;
	}
	const previous = keyframes[Math.max(0, low - 1)];
	const next = keyframes[Math.min(keyframes.length - 1, low)];
	if (low === 0) return next.value;
	if (low === keyframes.length || previous.time === next.time) return previous.value;
	const progress = (clipTime - previous.time) / (next.time - previous.time);
	const easedProgress = applyEasing(progress, previous.easing, previous.bezier);
	return previous.value + (next.value - previous.value) * easedProgress;
}

export const DEFAULT_VISUAL_TRANSFORM: VisualTransform = {
	x: 50,
	y: 50,
	scale: 1,
	rotation: 0,
	flipX: false,
	flipY: false,
	blendMode: 'normal'
};

export const DEFAULT_COLOR_ADJUST: ColorAdjust = {
	temperature: 0,
	tint: 0,
	brightness: 0,
	contrast: 0,
	saturation: 0,
	hue: 0
};

export const CLIP_SPEED_OPTIONS = [0.25, 0.5, 1, 1.5, 2, 4] as const;

export const MIN_CLIP_SPEED = 0.1;
export const MAX_CLIP_SPEED = 4;
