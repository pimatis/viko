import type { MessageKey } from '$lib/i18n/en';
import { MAX_FRAMING_OFFSET } from './framing';
import { clampRampSpeed, MAX_RAMP_SPEED, MIN_RAMP_SPEED } from './speed-ramp';
import {
	clampBezierControlPoints,
	clampKeyframeValue,
	DEFAULT_BEZIER_POINTS,
	isKeyframeEasing,
	KEYFRAME_PROPERTIES,
	MAX_MASK_OFFSET,
	MAX_VISUAL_ROTATION,
	MAX_VISUAL_SCALE,
	MIN_VISUAL_ROTATION,
	MIN_VISUAL_SCALE,
	roundToFrame,
	type BezierControlPoints,
	type Keyframe,
	type KeyframeEasing,
	type KeyframeProperty
} from './timeline';

export type KeyframeGroupId =
	| 'position'
	| 'scale'
	| 'speed'
	| 'rotation'
	| 'opacity'
	| 'volume'
	| 'color'
	| 'fades'
	| 'framing'
	| 'mask'
	| 'spill';

export type KeyframeGroup = {
	id: KeyframeGroupId;
	label: MessageKey;
	properties: readonly KeyframeProperty[];
};

export const KEYFRAME_GROUPS: readonly KeyframeGroup[] = [
	{ id: 'position', label: 'position', properties: ['x', 'y'] },
	{ id: 'scale', label: 'scale', properties: ['scale'] },
	{ id: 'speed', label: 'speed', properties: ['speed'] },
	{ id: 'rotation', label: 'rotation', properties: ['rotation'] },
	{ id: 'opacity', label: 'opacity', properties: ['opacity'] },
	{ id: 'volume', label: 'volume', properties: ['volume'] },
	{
		id: 'color',
		label: 'keyframeGroupColour',
		properties: ['brightness', 'contrast', 'saturation', 'hue']
	},
	{ id: 'fades', label: 'keyframeGroupFades', properties: ['audioFadeIn', 'audioFadeOut'] },
	{ id: 'framing', label: 'framing', properties: ['framingX', 'framingY'] },
	{ id: 'mask', label: 'mask', properties: ['maskX', 'maskY'] },
	{ id: 'spill', label: 'keyframeSpill', properties: ['spill'] }
];

export const KEYFRAME_PROPERTY_LABELS: Record<KeyframeProperty, MessageKey> = {
	x: 'positionX',
	y: 'positionY',
	scale: 'scale',
	rotation: 'rotation',
	opacity: 'opacity',
	volume: 'volume',
	speed: 'speed',
	brightness: 'brightness',
	contrast: 'contrast',
	saturation: 'saturation',
	hue: 'hue',
	spill: 'keyframeSpill',
	audioFadeIn: 'fadeIn',
	audioFadeOut: 'fadeOut',
	framingX: 'keyframeFramingX',
	framingY: 'keyframeFramingY',
	maskX: 'keyframeMaskX',
	maskY: 'keyframeMaskY'
};

export type KeyframeValueScale = {
	min: number;
	max: number;
	unit: '%' | '°' | 'x' | 's' | '';
	step: number;
	log?: boolean;
};

export const KEYFRAME_VALUE_SCALES: Record<KeyframeProperty, KeyframeValueScale> = {
	x: { min: 0, max: 100, unit: '%', step: 0.1 },
	y: { min: 0, max: 100, unit: '%', step: 0.1 },
	scale: { min: MIN_VISUAL_SCALE, max: MAX_VISUAL_SCALE, unit: 'x', step: 0.01 },
	rotation: { min: MIN_VISUAL_ROTATION, max: MAX_VISUAL_ROTATION, unit: '°', step: 1 },
	opacity: { min: 0, max: 100, unit: '%', step: 1 },
	speed: { min: MIN_RAMP_SPEED, max: MAX_RAMP_SPEED, unit: 'x', step: 0.05, log: true },
	volume: { min: 0, max: 4, unit: 'x', step: 0.05 },
	audioFadeIn: { min: 0, max: 5, unit: 's', step: 0.05 },
	audioFadeOut: { min: 0, max: 5, unit: 's', step: 0.05 },
	brightness: { min: -100, max: 100, unit: '%', step: 1 },
	contrast: { min: -100, max: 100, unit: '%', step: 1 },
	saturation: { min: -100, max: 100, unit: '%', step: 1 },
	hue: { min: -180, max: 180, unit: '°', step: 1 },
	spill: { min: 0, max: 100, unit: '%', step: 1 },
	framingX: { min: -MAX_FRAMING_OFFSET, max: MAX_FRAMING_OFFSET, unit: '%', step: 1 },
	framingY: { min: -MAX_FRAMING_OFFSET, max: MAX_FRAMING_OFFSET, unit: '%', step: 1 },
	maskX: { min: 0, max: MAX_MASK_OFFSET, unit: '', step: 0.01 },
	maskY: { min: 0, max: MAX_MASK_OFFSET, unit: '', step: 0.01 }
};

export type KeyframeGroupDomain = {
	min: number;
	max: number;
	unit: KeyframeValueScale['unit'];
	log: boolean;
};

export function getKeyframeGroupDomain(group: KeyframeGroup): KeyframeGroupDomain {
	const scales = group.properties.map((property) => KEYFRAME_VALUE_SCALES[property]);
	const units = new Set(scales.map((scale) => scale.unit));
	return {
		min: Math.min(...scales.map((scale) => scale.min)),
		max: Math.max(...scales.map((scale) => scale.max)),
		unit: units.size === 1 ? scales[0].unit : '',
		log: scales.every((scale) => scale.log)
	};
}

export type KeyframeEasingPreset = {
	id: string;
	labelKey: MessageKey;
	easing: KeyframeEasing;
	bezier?: BezierControlPoints;
};

export const KEYFRAME_EASING_PRESETS: readonly KeyframeEasingPreset[] = [
	{ id: 'linear', labelKey: 'linear', easing: 'linear' },
	{ id: 'ease-in', labelKey: 'easeIn', easing: 'ease-in' },
	{ id: 'ease-out', labelKey: 'easeOut', easing: 'ease-out' },
	{ id: 'ease-in-out', labelKey: 'easeInOut', easing: 'ease-in-out' },
	{ id: 'smooth', labelKey: 'keyframeEaseSmooth', easing: 'bezier', bezier: [0.42, 0, 0.58, 1] },
	{ id: 'gentle', labelKey: 'keyframeEaseGentle', easing: 'bezier', bezier: [0.25, 0.1, 0.25, 1] },
	{ id: 'snappy', labelKey: 'keyframeEaseSnappy', easing: 'bezier', bezier: [0.2, 0, 0, 1] },
	{
		id: 'slow-start',
		labelKey: 'keyframeEaseSlowStart',
		easing: 'bezier',
		bezier: [0.6, 0.04, 0.98, 0.34]
	},
	{
		id: 'slow-end',
		labelKey: 'keyframeEaseSlowEnd',
		easing: 'bezier',
		bezier: [0.06, 0.76, 0.24, 1]
	}
];

export function getKeyframeBezier(keyframe: Pick<Keyframe, 'bezier'>): BezierControlPoints {
	return keyframe.bezier ? [...keyframe.bezier] : [...DEFAULT_BEZIER_POINTS];
}

export function getEasingPresetId(keyframe: Pick<Keyframe, 'easing' | 'bezier'>): string {
	if (keyframe.easing !== 'bezier') return keyframe.easing;
	const points = getKeyframeBezier(keyframe);
	const match = KEYFRAME_EASING_PRESETS.find(
		(preset) =>
			preset.easing === 'bezier' &&
			preset.bezier?.every((value, index) => Math.abs(value - points[index]) < 0.005)
	);
	return match?.id ?? 'custom';
}

export function resolveEasingPreset(
	presetId: string,
	fallbackBezier: BezierControlPoints | undefined
): { easing: KeyframeEasing; bezier?: BezierControlPoints } | null {
	if (presetId === 'custom') {
		return {
			easing: 'bezier',
			bezier: fallbackBezier ? [...fallbackBezier] : [...DEFAULT_BEZIER_POINTS]
		};
	}
	const preset = KEYFRAME_EASING_PRESETS.find((candidate) => candidate.id === presetId);
	if (!preset) return null;
	if (preset.easing === 'bezier') {
		return {
			easing: 'bezier',
			bezier: [...(preset.bezier ?? DEFAULT_BEZIER_POINTS)] as BezierControlPoints
		};
	}
	return { easing: preset.easing };
}

export function reverseBezier(points: BezierControlPoints): BezierControlPoints {
	const [x1, y1, x2, y2] = points;
	return [
		Math.round((1 - x2) * 10000) / 10000,
		Math.round((1 - y2) * 10000) / 10000,
		Math.round((1 - x1) * 10000) / 10000,
		Math.round((1 - y1) * 10000) / 10000
	];
}

export function reverseEasing(
	easing: KeyframeEasing,
	bezier?: BezierControlPoints
): { easing: KeyframeEasing; bezier?: BezierControlPoints } {
	if (easing === 'ease-in') return { easing: 'ease-out' };
	if (easing === 'ease-out') return { easing: 'ease-in' };
	if (easing === 'bezier') {
		return { easing: 'bezier', bezier: reverseBezier(bezier ?? DEFAULT_BEZIER_POINTS) };
	}
	return { easing };
}

function compareKeyframes(left: Keyframe, right: Keyframe): number {
	return left.time - right.time || left.property.localeCompare(right.property);
}

export function reverseKeyframes(
	keyframes: readonly Keyframe[],
	targetIds: ReadonlySet<string>
): Keyframe[] {
	const grouped = new Map<KeyframeProperty, Keyframe[]>();
	for (const keyframe of keyframes) {
		if (!targetIds.has(keyframe.id)) continue;
		const list = grouped.get(keyframe.property) ?? [];
		list.push(keyframe);
		grouped.set(keyframe.property, list);
	}
	const updates = new Map<string, Keyframe>();
	for (const [property, list] of grouped) {
		if (list.length < 2) continue;
		const sorted = [...list].sort(compareKeyframes);
		const firstTime = sorted[0].time;
		const lastTime = sorted[sorted.length - 1].time;
		for (let index = 0; index < sorted.length; index += 1) {
			const original = sorted[index];
			let easing = original.easing;
			let bezier = original.bezier;
			if (property !== 'speed' && index > 0) {
				const previous = sorted[index - 1];
				const reversed = reverseEasing(previous.easing, previous.bezier);
				easing = reversed.easing;
				bezier = reversed.bezier;
			}
			updates.set(original.id, {
				...original,
				time: roundToFrame(firstTime + lastTime - original.time),
				easing,
				bezier
			});
		}
	}
	return keyframes.map((keyframe) => updates.get(keyframe.id) ?? keyframe).sort(compareKeyframes);
}

export function reverseSpeedCurvePoints<T extends { at: number; speed: number }>(
	points: readonly T[]
): T[] {
	return points
		.map((point) => ({ ...point, at: Math.round((1 - point.at) * 10000) / 10000 }))
		.sort((left, right) => left.at - right.at);
}

export type CopiedKeyframe = {
	property: KeyframeProperty;
	offset: number;
	value: number;
	easing: KeyframeEasing;
	bezier?: BezierControlPoints;
};

export type KeyframeClipboard = {
	items: CopiedKeyframe[];
	sourceDuration: number;
};

export const KEYFRAME_CLIPBOARD_STORAGE_KEY = 'viko:keyframe-clipboard';

export function createKeyframeClipboard(
	keyframes: readonly Keyframe[],
	sourceDuration: number
): KeyframeClipboard | null {
	if (keyframes.length === 0 || !Number.isFinite(sourceDuration) || sourceDuration <= 0) {
		return null;
	}
	const items = [...keyframes].sort(compareKeyframes).map((keyframe) => ({
		property: keyframe.property,
		offset: Math.min(1, Math.max(0, keyframe.time / sourceDuration)),
		value: keyframe.value,
		easing: keyframe.easing,
		...(keyframe.easing === 'bezier'
			? { bezier: getKeyframeBezier(keyframe) as BezierControlPoints }
			: {})
	}));
	return { items, sourceDuration };
}

function isKeyframeProperty(value: unknown): value is KeyframeProperty {
	return typeof value === 'string' && (KEYFRAME_PROPERTIES as readonly string[]).includes(value);
}

function clampStoredKeyframeValue(property: KeyframeProperty, value: number): number {
	return property === 'speed' ? clampRampSpeed(value) : clampKeyframeValue(property, value);
}

export function parseKeyframeClipboard(raw: unknown): KeyframeClipboard | null {
	if (!raw || typeof raw !== 'object') return null;
	const record = raw as Record<string, unknown>;
	const sourceDuration = Number(record.sourceDuration);
	if (!Number.isFinite(sourceDuration) || sourceDuration <= 0 || !Array.isArray(record.items)) {
		return null;
	}
	const items: CopiedKeyframe[] = [];
	for (const candidate of record.items) {
		if (!candidate || typeof candidate !== 'object') continue;
		const item = candidate as Record<string, unknown>;
		if (!isKeyframeProperty(item.property) || !isKeyframeEasing(item.easing)) continue;
		const offset = Number(item.offset);
		const value = Number(item.value);
		if (!Number.isFinite(offset) || !Number.isFinite(value)) continue;
		const bezier =
			item.easing === 'bezier'
				? (clampBezierControlPoints(item.bezier) ??
					([...DEFAULT_BEZIER_POINTS] as BezierControlPoints))
				: undefined;
		items.push({
			property: item.property,
			offset: Math.min(1, Math.max(0, offset)),
			value: clampStoredKeyframeValue(item.property, value),
			easing: item.easing,
			...(bezier ? { bezier } : {})
		});
	}
	if (items.length === 0) return null;
	return { items, sourceDuration };
}

export function readKeyframeClipboard(): KeyframeClipboard | null {
	if (typeof localStorage === 'undefined') return null;
	try {
		const raw = localStorage.getItem(KEYFRAME_CLIPBOARD_STORAGE_KEY);
		if (!raw) return null;
		return parseKeyframeClipboard(JSON.parse(raw));
	} catch {
		return null;
	}
}

export function writeKeyframeClipboard(clipboard: KeyframeClipboard) {
	if (typeof localStorage === 'undefined') return;
	try {
		localStorage.setItem(KEYFRAME_CLIPBOARD_STORAGE_KEY, JSON.stringify(clipboard));
	} catch {
		// storage can be full or blocked; copying still works for this session
	}
}

export function pasteKeyframes(
	keyframes: readonly Keyframe[],
	clipboard: KeyframeClipboard,
	atTime: number,
	targetDuration: number,
	createId: (item: CopiedKeyframe, index: number) => string
): Keyframe[] {
	if (!Number.isFinite(targetDuration) || targetDuration <= 0) return [...keyframes];
	const time = Math.min(targetDuration, Math.max(0, atTime));
	const pasted = clipboard.items.map((item, index) => ({
		id: createId(item, index),
		time: roundToFrame(Math.min(targetDuration, Math.max(0, time + item.offset * targetDuration))),
		property: item.property,
		value: clampStoredKeyframeValue(item.property, item.value),
		easing: item.easing,
		bezier:
			item.easing === 'bezier'
				? ([...(item.bezier ?? DEFAULT_BEZIER_POINTS)] as BezierControlPoints)
				: undefined
	}));
	const frameKey = (property: KeyframeProperty, time: number) =>
		`${property}@${Math.round(time * 10000)}`;
	const replacements = new Set(
		pasted.map((keyframe) => frameKey(keyframe.property, keyframe.time))
	);
	const kept = keyframes.filter(
		(keyframe) => !replacements.has(frameKey(keyframe.property, keyframe.time))
	);
	return [...kept, ...pasted].sort(compareKeyframes);
}
