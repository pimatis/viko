<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import Icon from '$lib/icons/Icon.svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Dialog from '$lib/components/ui/dialog';
	import { t } from '$lib/i18n/index.svelte';
	import {
		clampKeyframeValue,
		FRAME_RATE,
		getClipKeyframeValue,
		type BezierControlPoints,
		type Clip,
		type Keyframe,
		type KeyframeProperty
	} from '$lib/editor/timeline';
	import {
		clampRampSpeed,
		evaluateSpeedCurve,
		getClipSpeedCurve,
		type SpeedCurvePoint
	} from '$lib/editor/speed-ramp';
	import {
		createKeyframeClipboard,
		getEasingPresetId,
		getKeyframeBezier,
		getKeyframeGroupDomain,
		KEYFRAME_EASING_PRESETS,
		KEYFRAME_GROUPS,
		KEYFRAME_PROPERTY_LABELS,
		KEYFRAME_VALUE_SCALES,
		pasteKeyframes,
		readKeyframeClipboard,
		resolveEasingPreset,
		reverseKeyframes,
		reverseSpeedCurvePoints,
		writeKeyframeClipboard,
		type KeyframeClipboard,
		type KeyframeGroupId
	} from '$lib/editor/keyframe-editor';

	type Props = {
		open?: boolean;
		clip: Clip | null;
		clipTime: number;
		onAddKeyframes: (clipId: string, properties: KeyframeProperty[], time: number) => void;
		onUpdateKeyframe: (
			clipId: string,
			keyframeId: string,
			update: {
				time?: number;
				value?: number;
				easing?: Keyframe['easing'];
				bezier?: BezierControlPoints;
			}
		) => void;
		onPropertyChange: (clipId: string, updater: (clip: Clip) => Clip) => void;
		onSpeedCurveChange: (clipId: string, points: SpeedCurvePoint[]) => void;
	};

	let {
		open = $bindable(false),
		clip,
		clipTime,
		onAddKeyframes,
		onUpdateKeyframe,
		onPropertyChange,
		onSpeedCurveChange
	}: Props = $props();

	const WIDTH = 580;
	const HEIGHT = 240;
	const PAD_LEFT = 44;
	const PAD_RIGHT = 16;
	const PAD_TOP = 16;
	const PAD_BOTTOM = 34;
	const PLOT_WIDTH = WIDTH - PAD_LEFT - PAD_RIGHT;
	const PLOT_HEIGHT = HEIGHT - PAD_TOP - PAD_BOTTOM;

	const CURVE_COLORS = [
		{ stroke: 'stroke-primary', fill: 'fill-primary', dot: 'bg-primary', text: 'text-primary' },
		{
			stroke: 'stroke-amber-500',
			fill: 'fill-amber-500',
			dot: 'bg-amber-500',
			text: 'text-amber-500'
		},
		{
			stroke: 'stroke-emerald-500',
			fill: 'fill-emerald-500',
			dot: 'bg-emerald-500',
			text: 'text-emerald-500'
		},
		{ stroke: 'stroke-sky-500', fill: 'fill-sky-500', dot: 'bg-sky-500', text: 'text-sky-500' }
	] as const;

	type PointerDrag =
		| { kind: 'point'; keyframeId: string; property: KeyframeProperty; pointerId: number }
		| { kind: 'handle'; keyframeId: string; handle: 1 | 2; pointerId: number }
		| { kind: 'speed'; index: number; pointerId: number };

	let activeGroupId = $state<KeyframeGroupId>('position');
	let selectedKeyframeId = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let clipboard = $state<KeyframeClipboard | null>(null);
	let svgElement = $state<SVGSVGElement | null>(null);
	let pointerDrag: PointerDrag | null = null;
	let noticeTimer: ReturnType<typeof setTimeout> | null = null;
	let lastClipId: string | null = null;

	const activeGroup = $derived(
		KEYFRAME_GROUPS.find((group) => group.id === activeGroupId) ?? KEYFRAME_GROUPS[0]
	);
	const duration = $derived(Math.max(1 / FRAME_RATE, clip?.duration ?? 1));
	const domain = $derived(getKeyframeGroupDomain(activeGroup));
	const groupKeyframes = $derived.by(() => {
		if (!clip) return [];
		return (clip.keyframes ?? [])
			.filter((keyframe) => activeGroup.properties.includes(keyframe.property))
			.slice()
			.sort((left, right) => left.time - right.time || left.property.localeCompare(right.property));
	});
	const speedPoints = $derived.by(() => {
		if (!clip || activeGroupId !== 'speed') return [];
		return getClipSpeedCurve(clip).map((point, index) => ({
			...point,
			id: index,
			time: point.at * duration
		}));
	});
	const selectedKeyframe = $derived(
		clip && selectedKeyframeId
			? ((clip.keyframes ?? []).find((keyframe) => keyframe.id === selectedKeyframeId) ?? null)
			: null
	);
	const selectedPresetId = $derived(
		selectedKeyframe && selectedKeyframe.property !== 'speed'
			? getEasingPresetId(selectedKeyframe)
			: ''
	);
	const reversibleCount = $derived.by(() => {
		if (activeGroupId === 'speed') return speedPoints.length;
		let total = 0;
		for (const property of activeGroup.properties) {
			const count = groupKeyframes.filter((keyframe) => keyframe.property === property).length;
			if (count > 1) total += count;
		}
		return total;
	});

	const curvePaths = $derived.by(() => {
		if (!clip || activeGroupId === 'speed') return [];
		return activeGroup.properties
			.map((property, index) => ({
				property,
				path: (clip.keyframes ?? []).some((keyframe) => keyframe.property === property)
					? buildPropertyPath(property)
					: '',
				strokeClass: CURVE_COLORS[index % CURVE_COLORS.length].stroke
			}))
			.filter((curve) => curve.path.length > 0);
	});

	const speedCurvePath = $derived.by(() => {
		if (!clip || activeGroupId !== 'speed') return '';
		const points = getClipSpeedCurve(clip);
		const steps = 96;
		let path = '';
		for (let step = 0; step <= steps; step += 1) {
			const ratio = step / steps;
			const x = timeToX(ratio * duration).toFixed(2);
			const y = valueToY(evaluateSpeedCurve(points, ratio)).toFixed(2);
			path += `${step === 0 ? 'M' : 'L'}${x},${y} `;
		}
		return path.trim();
	});

	const yGridLines = $derived.by(() => {
		if (domain.log) {
			return [8, 4, 2, 1, 0.5, 0.1].map((value) => ({
				value,
				y: valueToY(value),
				label: `${formatCompact(value)}${domain.unit}`
			}));
		}
		return Array.from({ length: 5 }, (_, index) => {
			const ratio = index / 4;
			const value = domain.max - (domain.max - domain.min) * ratio;
			return {
				value,
				y: PAD_TOP + PLOT_HEIGHT * ratio,
				label: `${formatCompact(value)}${domain.unit}`
			};
		});
	});

	const timeTicks = $derived(
		[0, 0.25, 0.5, 0.75, 1].map((ratio) => ({ ratio, time: duration * ratio }))
	);

	const handleGeometry = $derived.by(() => {
		if (!clip || !selectedKeyframe || selectedKeyframe.property === 'speed') return null;
		if (selectedKeyframe.easing !== 'bezier' || activeGroupId === 'speed') return null;
		const next = getNextKeyframe(selectedKeyframe);
		if (!next) return null;
		const points = getKeyframeBezier(selectedKeyframe);
		const colorIndex = colorIndexForProperty(selectedKeyframe.property);
		const averageLength = Math.hypot(
			timeToX(next.time) - timeToX(selectedKeyframe.time),
			valueToY(next.value) - valueToY(selectedKeyframe.value)
		);
		const handleRadius = averageLength < 30 ? 9 : 0;
		return {
			start: {
				x: timeToX(selectedKeyframe.time),
				y: valueToY(selectedKeyframe.value)
			},
			end: { x: timeToX(next.time), y: valueToY(next.value) },
			first: bezierHandlePoint(selectedKeyframe, next, points, 1),
			second: bezierHandlePoint(selectedKeyframe, next, points, 2),
			displayFirst: bezierHandlePoint(selectedKeyframe, next, points, 1, handleRadius),
			displaySecond: bezierHandlePoint(selectedKeyframe, next, points, 2, handleRadius),
			color: CURVE_COLORS[colorIndex % CURVE_COLORS.length]
		};
	});

	onMount(() => {
		clipboard = readKeyframeClipboard();
	});

	onDestroy(() => {
		if (noticeTimer) clearTimeout(noticeTimer);
	});

	$effect(() => {
		const nextClipId = clip?.id ?? null;
		if (nextClipId === lastClipId) return;
		lastClipId = nextClipId;
		selectedKeyframeId = null;
		pointerDrag = null;
		notice = null;
		if (!clip) return;
		const animatedGroup = KEYFRAME_GROUPS.find((group) =>
			group.properties.some((property) =>
				(clip.keyframes ?? []).some((keyframe) => keyframe.property === property)
			)
		);
		activeGroupId = animatedGroup?.id ?? 'position';
	});

	function showNotice(message: string) {
		notice = message;
		if (noticeTimer) clearTimeout(noticeTimer);
		noticeTimer = setTimeout(() => {
			notice = null;
		}, 4000);
	}

	function formatCompact(value: number) {
		const rounded = Math.round(value * 100) / 100;
		if (Object.is(rounded, -0) || Math.abs(rounded) < 0.0001) return '0';
		return Number.isInteger(rounded)
			? String(rounded)
			: String(rounded)
					.replace(/(\.\d*?)0+$/, '$1')
					.replace(/\.$/, '');
	}

	function formatValue(property: KeyframeProperty, value: number) {
		const scale = KEYFRAME_VALUE_SCALES[property];
		const number = formatCompact(value);
		return scale.unit === 's' && !Number.isInteger(value)
			? `${value.toFixed(2)}s`
			: `${number}${scale.unit}`;
	}

	function formatTime(time: number) {
		return `${time.toFixed(2)}s`;
	}

	function colorIndexForProperty(property: KeyframeProperty) {
		const index = activeGroup.properties.indexOf(property);
		return index < 0 ? 0 : index;
	}

	function colorForProperty(property: KeyframeProperty) {
		return CURVE_COLORS[colorIndexForProperty(property) % CURVE_COLORS.length];
	}

	function timeToX(time: number) {
		const ratio = Math.min(1, Math.max(0, time / duration));
		return PAD_LEFT + ratio * PLOT_WIDTH;
	}

	function xToTime(x: number) {
		const ratio = Math.min(1, Math.max(0, (x - PAD_LEFT) / PLOT_WIDTH));
		return ratio * duration;
	}

	function valueToY(value: number) {
		if (domain.log) {
			const minLog = Math.log(Math.max(1e-6, domain.min));
			const maxLog = Math.log(Math.max(minLog + 1e-6, domain.max));
			const clamped = Math.min(domain.max, Math.max(domain.min, value));
			const ratio = (Math.log(Math.max(1e-6, clamped)) - minLog) / Math.max(1e-6, maxLog - minLog);
			return PAD_TOP + (1 - Math.min(1, Math.max(0, ratio))) * PLOT_HEIGHT;
		}
		const ratio = (value - domain.min) / Math.max(1e-6, domain.max - domain.min);
		return PAD_TOP + (1 - Math.min(1, Math.max(0, ratio))) * PLOT_HEIGHT;
	}

	function yToValue(y: number) {
		const ratio = 1 - Math.min(1, Math.max(0, (y - PAD_TOP) / PLOT_HEIGHT));
		if (domain.log) {
			const minLog = Math.log(Math.max(1e-6, domain.min));
			const maxLog = Math.log(Math.max(minLog + 1e-6, domain.max));
			return Math.exp(minLog + ratio * (maxLog - minLog));
		}
		return domain.min + ratio * (domain.max - domain.min);
	}

	function buildPropertyPath(property: KeyframeProperty) {
		if (!clip) return '';
		const steps = 96;
		let path = '';
		for (let step = 0; step <= steps; step += 1) {
			const ratio = step / steps;
			const time = ratio * duration;
			const value =
				property === 'speed'
					? evaluateSpeedCurve(getClipSpeedCurve(clip), ratio)
					: getClipKeyframeValue(clip, time, property);
			const x = timeToX(time).toFixed(2);
			const y = valueToY(value).toFixed(2);
			path += `${step === 0 ? 'M' : 'L'}${x},${y} `;
		}
		return path.trim();
	}

	function getLocalPoint(event: PointerEvent) {
		if (!svgElement) return { x: 0, y: 0 };
		const box = svgElement.getBoundingClientRect();
		return {
			x: ((event.clientX - box.left) / Math.max(1, box.width)) * WIDTH,
			y: ((event.clientY - box.top) / Math.max(1, box.height)) * HEIGHT
		};
	}

	function getPropertyKeyframes(property: KeyframeProperty) {
		return (clip?.keyframes ?? [])
			.filter((keyframe) => keyframe.property === property)
			.slice()
			.sort((left, right) => left.time - right.time);
	}

	function getNextKeyframe(keyframe: Keyframe) {
		const siblings = getPropertyKeyframes(keyframe.property);
		const index = siblings.findIndex((candidate) => candidate.id === keyframe.id);
		return index >= 0 ? (siblings[index + 1] ?? null) : null;
	}

	function bezierHandlePoint(
		keyframe: Keyframe,
		next: Keyframe,
		points: BezierControlPoints,
		handle: 1 | 2,
		minimumRadius = 0
	) {
		const time =
			keyframe.time + (next.time - keyframe.time) * (handle === 1 ? points[0] : points[2]);
		const value =
			keyframe.value + (next.value - keyframe.value) * (handle === 1 ? points[1] : points[3]);
		const point = { x: timeToX(time), y: valueToY(value) };
		if (minimumRadius <= 0) return point;
		const anchor = {
			x: timeToX(handle === 1 ? keyframe.time : next.time),
			y: valueToY(handle === 1 ? keyframe.value : next.value)
		};
		const dx = point.x - anchor.x;
		const dy = point.y - anchor.y;
		const length = Math.hypot(dx, dy);
		if (length >= minimumRadius) return point;
		if (length < 1e-4) {
			return { x: anchor.x + minimumRadius, y: anchor.y };
		}
		const scale = minimumRadius / length;
		return { x: anchor.x + dx * scale, y: anchor.y + dy * scale };
	}

	function changeGroup(event: Event) {
		if (!(event.currentTarget instanceof HTMLSelectElement)) return;
		activeGroupId = event.currentTarget.value as KeyframeGroupId;
		selectedKeyframeId = null;
		pointerDrag = null;
		notice = null;
	}

	function handleAddKeyframe() {
		if (!clip) return;
		if (activeGroupId === 'speed') {
			const at = Math.min(1, Math.max(0, clipTime / duration));
			const points = getClipSpeedCurve(clip).map((point) => ({ ...point }));
			if (!points.some((point) => Math.abs(point.at - at) < 0.002)) {
				points.push({ at, speed: evaluateSpeedCurve(points, at) });
				commitSpeedCurve(points);
			}
			showNotice(t('keyframeEditorAdded'));
			return;
		}
		onAddKeyframes(clip.id, [...activeGroup.properties], clipTime);
		showNotice(t('keyframeEditorAdded'));
	}

	function startPointDrag(event: PointerEvent, keyframe: Keyframe) {
		if (event.button !== 0) return;
		event.stopPropagation();
		notice = null;
		selectedKeyframeId = keyframe.id;
		pointerDrag = {
			kind: 'point',
			keyframeId: keyframe.id,
			property: keyframe.property,
			pointerId: event.pointerId
		};
		(event.currentTarget as Element).setPointerCapture?.(event.pointerId);
	}

	function startHandleDrag(event: PointerEvent, handle: 1 | 2) {
		if (event.button !== 0 || !selectedKeyframe) return;
		event.stopPropagation();
		pointerDrag = {
			kind: 'handle',
			keyframeId: selectedKeyframe.id,
			handle,
			pointerId: event.pointerId
		};
		(event.currentTarget as Element).setPointerCapture?.(event.pointerId);
	}

	function startSpeedDrag(event: PointerEvent, index: number) {
		if (event.button !== 0) return;
		event.stopPropagation();
		notice = null;
		pointerDrag = { kind: 'speed', index, pointerId: event.pointerId };
		(event.currentTarget as Element).setPointerCapture?.(event.pointerId);
	}

	function handlePointerMove(event: PointerEvent) {
		if (!pointerDrag || !clip || event.pointerId !== pointerDrag.pointerId) return;
		const drag = pointerDrag;
		const local = getLocalPoint(event);

		if (drag.kind === 'speed') {
			const points = getClipSpeedCurve(clip).map((point) => ({ ...point }));
			const index = drag.index;
			const point = points[index];
			if (!point) return;
			if (points.length > 1) {
				const at = Math.min(1, Math.max(0, (local.x - PAD_LEFT) / PLOT_WIDTH));
				if (index === 0) point.at = 0;
				else if (index === points.length - 1) point.at = 1;
				else {
					const previous = points[index - 1];
					const next = points[index + 1];
					point.at = Math.min(
						next ? next.at - 0.002 : 1,
						Math.max(previous ? previous.at + 0.002 : 0, at)
					);
				}
			}
			point.speed = clampRampSpeed(yToValue(local.y));
			onSpeedCurveChange(clip.id, points);
			return;
		}

		const keyframe = (clip.keyframes ?? []).find((candidate) => candidate.id === drag.keyframeId);
		if (!keyframe) return;

		if (drag.kind === 'handle') {
			const next = getNextKeyframe(keyframe);
			if (!next) return;
			const points = getKeyframeBezier(keyframe);
			const time = xToTime(local.x);
			const value = yToValue(local.y);
			const spanTime = next.time - keyframe.time;
			const spanValue = next.value - keyframe.value;
			const fallbackX = drag.handle === 1 ? points[0] : points[2];
			const fallbackY = drag.handle === 1 ? points[1] : points[3];
			const nextX =
				spanTime > 1e-6 ? Math.min(1, Math.max(0, (time - keyframe.time) / spanTime)) : fallbackX;
			const nextY =
				Math.abs(spanValue) > 1e-6
					? Math.min(1, Math.max(0, (value - keyframe.value) / spanValue))
					: fallbackY;
			const bezier: BezierControlPoints =
				drag.handle === 1
					? [nextX, nextY, points[2], points[3]]
					: [points[0], points[1], nextX, nextY];
			onUpdateKeyframe(clip.id, keyframe.id, { bezier });
			return;
		}

		const siblings = getPropertyKeyframes(keyframe.property);
		const index = siblings.findIndex((candidate) => candidate.id === keyframe.id);
		const previous = index > 0 ? siblings[index - 1] : null;
		const next = index >= 0 ? (siblings[index + 1] ?? null) : null;
		let time = xToTime(local.x);
		if (previous) time = Math.max(time, previous.time + 1 / FRAME_RATE);
		if (next) time = Math.min(time, next.time - 1 / FRAME_RATE);
		if (previous && next && previous.time + 1 / FRAME_RATE > next.time - 1 / FRAME_RATE) {
			time = keyframe.time;
		}
		time = Math.min(duration, Math.max(0, time));
		const value = clampKeyframeValue(keyframe.property, yToValue(local.y));
		onUpdateKeyframe(clip.id, keyframe.id, { time, value });
	}

	function handlePointerUp(event: PointerEvent) {
		if (!pointerDrag || event.pointerId !== pointerDrag.pointerId) return;
		pointerDrag = null;
	}

	function selectKeyframe(keyframe: Keyframe) {
		selectedKeyframeId = keyframe.id;
		notice = null;
	}

	function updateKeyframeField(keyframe: Keyframe, field: 'time' | 'value', raw: string) {
		if (!clip) return;
		let value = Number(raw);
		if (!Number.isFinite(value)) return;
		notice = null;
		if (field === 'time') {
			const siblings = getPropertyKeyframes(keyframe.property);
			const index = siblings.findIndex((candidate) => candidate.id === keyframe.id);
			const previous = index > 0 ? siblings[index - 1] : null;
			const next = index >= 0 ? siblings[index + 1] ?? null : null;
			value = Math.min(duration, Math.max(0, value));
			if (previous) value = Math.max(value, previous.time + 1 / FRAME_RATE);
			if (next) value = Math.min(value, next.time - 1 / FRAME_RATE);
			if (previous && next && previous.time + 1 / FRAME_RATE > next.time - 1 / FRAME_RATE) {
				return;
			}
			onUpdateKeyframe(clip.id, keyframe.id, { time: value });
			return;
		}
		onUpdateKeyframe(clip.id, keyframe.id, { value });
	}

	function deleteKeyframe(keyframe: Keyframe) {
		if (!clip) return;
		onPropertyChange(clip.id, (currentClip) => ({
			...currentClip,
			keyframes: currentClip.keyframes?.filter((candidate) => candidate.id !== keyframe.id)
		}));
		if (selectedKeyframeId === keyframe.id) selectedKeyframeId = null;
		notice = null;
	}

	function commitSpeedCurve(points: SpeedCurvePoint[]) {
		if (!clip) return;
		const cleaned = points
			.map((point) => ({
				at: Math.min(1, Math.max(0, point.at)),
				speed: clampRampSpeed(point.speed)
			}))
			.sort((left, right) => left.at - right.at);
		onSpeedCurveChange(clip.id, cleaned);
	}

	function updateSpeedField(index: number, field: 'time' | 'speed', raw: string) {
		if (!clip) return;
		const value = Number(raw);
		if (!Number.isFinite(value)) return;
		notice = null;
		const points = getClipSpeedCurve(clip).map((point) => ({ ...point }));
		const point = points[index];
		if (!point) return;
		if (field === 'time') {
			let at = Math.min(1, Math.max(0, value / duration));
			const previous = index > 0 ? points[index - 1] : null;
			const next = index < points.length - 1 ? points[index + 1] : null;
			if (previous) at = Math.max(at, previous.at + 0.002);
			if (next) at = Math.min(at, next.at - 0.002);
			if (previous && next && previous.at + 0.002 > next.at - 0.002) return;
			point.at = Math.min(1, Math.max(0, at));
		} else {
			point.speed = clampRampSpeed(value);
		}
		commitSpeedCurve(points);
	}

	function deleteSpeedPoint(index: number) {
		if (!clip) return;
		const points = getClipSpeedCurve(clip);
		if (points.length <= 1) return;
		notice = null;
		commitSpeedCurve(points.filter((_, current) => current !== index));
	}

	function handlePresetChange(event: Event) {
		if (!clip || !selectedKeyframe || selectedKeyframe.property === 'speed') return;
		if (!(event.currentTarget instanceof HTMLSelectElement)) return;
		const preset = resolveEasingPreset(event.currentTarget.value, selectedKeyframe.bezier);
		if (!preset) return;
		notice = null;
		onUpdateKeyframe(clip.id, selectedKeyframe.id, preset);
	}

	function updateBezierInput(index: 0 | 1 | 2 | 3, raw: string) {
		if (!clip || !selectedKeyframe || selectedKeyframe.property === 'speed') return;
		const value = Number(raw);
		if (!Number.isFinite(value)) return;
		const next = getKeyframeBezier(selectedKeyframe);
		next[index] = Math.min(1, Math.max(0, value));
		notice = null;
		onUpdateKeyframe(clip.id, selectedKeyframe.id, { bezier: next });
	}

	function copyCurve() {
		if (!clip) return;
		const sourceKeyframes =
			activeGroupId === 'speed'
				? speedPoints.map((point, index) => ({
						id: `speed-${index}`,
						time: speedPoints.length === 1 ? 0 : point.time,
						property: 'speed' as const,
						value: point.speed,
						easing: 'linear' as const
					}))
				: selectedKeyframe
					? [selectedKeyframe]
					: groupKeyframes;
		const data = createKeyframeClipboard(sourceKeyframes, duration);
		if (!data) {
			showNotice(t('keyframeEditorNothingToCopy'));
			return;
		}
		clipboard = data;
		writeKeyframeClipboard(data);
		showNotice(t('keyframeEditorCopied', { count: data.items.length }));
	}

	function pasteCurve() {
		if (!clip || !clipboard) {
			showNotice(t('keyframeEditorClipboardEmpty'));
			return;
		}
		const atTime = Math.min(duration, Math.max(0, clipTime));
		if (clipboard.items.every((item) => item.property === 'speed')) {
			if (clipboard.items.length === 1) {
				commitSpeedCurve([{ at: 1, speed: clampRampSpeed(clipboard.items[0].value) }]);
			} else {
				let merged = getClipSpeedCurve(clip).map((point) => ({ ...point }));
				for (const item of clipboard.items) {
					const at = Math.min(1, Math.max(0, (atTime + item.offset * duration) / duration));
					merged = merged.filter((point) => Math.abs(point.at - at) > 0.002);
					merged.push({ at, speed: clampRampSpeed(item.value) });
				}
				commitSpeedCurve(merged);
			}
			showNotice(t('keyframeEditorPasted', { count: clipboard.items.length }));
			return;
		}
		const stamp = Date.now();
		const pastedIds = clipboard.items.map((_, index) => `keyframe-paste-${stamp}-${index}`);
		onPropertyChange(clip.id, (currentClip) => ({
			...currentClip,
			keyframes: pasteKeyframes(
				currentClip.keyframes ?? [],
				clipboard!,
				atTime,
				currentClip.duration,
				(_, index) => pastedIds[index] ?? `keyframe-paste-${stamp}-${index}`
			)
		}));
		selectedKeyframeId = pastedIds.length === 1 && activeGroupId !== 'speed' ? pastedIds[0] : null;
		showNotice(t('keyframeEditorPasted', { count: clipboard.items.length }));
	}

	function reverseCurve() {
		if (!clip) return;
		if (activeGroupId === 'speed') {
			const points = getClipSpeedCurve(clip);
			if (points.length < 2) return;
			onSpeedCurveChange(clip.id, reverseSpeedCurvePoints(points));
			showNotice(t('keyframeEditorReversed', { count: points.length }));
			return;
		}
		if (reversibleCount < 2) {
			showNotice(t('keyframeEditorNothingToReverse'));
			return;
		}
		const targetIds = new Set(groupKeyframes.map((keyframe) => keyframe.id));
		onPropertyChange(clip.id, (currentClip) => ({
			...currentClip,
			keyframes: reverseKeyframes(currentClip.keyframes ?? [], targetIds)
		}));
		showNotice(t('keyframeEditorReversed', { count: reversibleCount }));
	}

	const canCopy = $derived(
		activeGroupId === 'speed'
			? speedPoints.length > 0
			: selectedKeyframe !== null || groupKeyframes.length > 0
	);
	const canReverse = $derived(reversibleCount > 1);
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		data-keyframe-editor
		overlayClass="z-[120]"
		class="z-[121] max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-3xl"
	>
		<Dialog.Header>
			<div class="flex items-start gap-3 pr-7">
				<div
					class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
				>
					<Icon icon="Workflow" class="size-5" />
				</div>
				<div class="min-w-0">
					<Dialog.Title class="text-base leading-tight font-medium">
						{t('keyframeEditorTitle')}
					</Dialog.Title>
					<Dialog.Description class="mt-1.5 text-xs leading-relaxed">
						{t('keyframeEditorDescription')}
					</Dialog.Description>
				</div>
			</div>
		</Dialog.Header>

		<div class="min-h-0 space-y-2.5 overflow-y-auto pr-1">
			{#if clip}
				<div class="flex flex-wrap items-end gap-2">
					<label class="min-w-40 flex-1">
						<span class="mb-1 block text-xs font-medium text-muted-foreground">
							{t('keyframeEditorCurve')}
						</span>
						<select
							value={activeGroupId}
							onchange={changeGroup}
							class="h-8 w-full rounded-lg border border-input bg-card px-2 text-xs text-foreground shadow-hw-control outline-none focus:border-primary"
							data-keyframe-group-select
						>
							{#each KEYFRAME_GROUPS as group (group.id)}
								<option value={group.id}>{t(group.label)}</option>
							{/each}
						</select>
					</label>
					<div class="flex flex-wrap items-center gap-1.5">
						<Button variant="outline" size="sm" onclick={handleAddKeyframe}>
							<Icon icon="Diamond" class="size-3.5" />
							{t('addKeyframe')}
						</Button>
						<Button variant="outline" size="sm" disabled={!canCopy} onclick={copyCurve}>
							<Icon icon="Copy" class="size-3.5" />
							{t('copy')}
						</Button>
						<Button
							variant="outline"
							size="sm"
							disabled={!clipboard}
							onclick={pasteCurve}
							title={clipboard ? t('keyframeEditorPasteHint') : t('keyframeEditorClipboardEmpty')}
						>
							<Icon icon="ClipboardPaste" class="size-3.5" />
							{t('paste')}
						</Button>
						<Button variant="outline" size="sm" disabled={!canReverse} onclick={reverseCurve}>
							<Icon icon="ArrowLeftRight" class="size-3.5" />
							{t('keyframeEditorReverse')}
						</Button>
					</div>
				</div>

				{#if notice}
					<p
						role="status"
						class="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-foreground"
						data-keyframe-notice
					>
						{notice}
					</p>
				{/if}

				<div class="rounded-xl border border-border bg-background p-2.5">
					<div class="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
						<span class="text-xs font-medium text-foreground">
							{activeGroup.properties
								.map((property) => t(KEYFRAME_PROPERTY_LABELS[property]))
								.join(' / ')}
						</span>
						<span class="font-mono text-[11px] text-muted-foreground tabular-nums">
							{t('playhead')}: {formatTime(clipTime)} · {duration.toFixed(2)}s
						</span>
					</div>

					<svg
						bind:this={svgElement}
						viewBox="0 0 {WIDTH} {HEIGHT}"
						class="block h-auto w-full touch-none rounded-lg border border-border bg-muted/30 select-none"
						role="application"
						aria-label={t('keyframeEditorGraphAria')}
						onpointerdown={() => {
							selectedKeyframeId = null;
						}}
						onpointermove={handlePointerMove}
						onpointerup={handlePointerUp}
						onpointercancel={handlePointerUp}
					>
						{#each yGridLines as line (line.value)}
							<line
								x1={PAD_LEFT}
								x2={WIDTH - PAD_RIGHT}
								y1={line.y}
								y2={line.y}
								class="pointer-events-none stroke-border"
								stroke-width="1"
							/>
							<text
								x={PAD_LEFT - 6}
								y={line.y + 3}
								text-anchor="end"
								class="pointer-events-none fill-muted-foreground font-mono text-[10px] tabular-nums"
							>
								{line.label}
							</text>
						{/each}
						{#each timeTicks as tick (tick.ratio)}
							<line
								x1={timeToX(tick.time)}
								x2={timeToX(tick.time)}
								y1={PAD_TOP}
								y2={PAD_TOP + PLOT_HEIGHT}
								class="pointer-events-none stroke-border"
								stroke-width="1"
							/>
							<text
								x={timeToX(tick.time)}
								y={HEIGHT - 10}
								text-anchor="middle"
								class="pointer-events-none fill-muted-foreground font-mono text-[10px] tabular-nums"
							>
								{tick.time.toFixed(tick.time < 10 ? 2 : 1)}s
							</text>
						{/each}

						{#each curvePaths as curve (curve.property)}
							<path
								d={curve.path}
								fill="none"
								class={`pointer-events-none ${curve.strokeClass}`}
								stroke-width="1.8"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						{/each}

						{#if activeGroupId === 'speed'}
							<line
								x1={PAD_LEFT}
								x2={WIDTH - PAD_RIGHT}
								y1={valueToY(1)}
								y2={valueToY(1)}
								class="pointer-events-none stroke-border"
								stroke-width="1"
								stroke-dasharray="3 3"
							/>
							{#if speedCurvePath}
								<path
									d={speedCurvePath}
									fill="none"
									class="pointer-events-none stroke-primary"
									stroke-width="1.8"
									stroke-linecap="round"
									stroke-linejoin="round"
								/>
							{/if}
							{#if speedPoints.length === 0}
								<text
									x={WIDTH / 2}
									y={HEIGHT / 2}
									text-anchor="middle"
									class="pointer-events-none fill-muted-foreground text-xs"
								>
									{t('keyframeEditorNoCurve')}
								</text>
							{:else}
								{#each speedPoints as point, index (index)}
									<circle
										cx={timeToX(point.time)}
										cy={valueToY(point.speed)}
										r="4.5"
										class="cursor-grab fill-primary stroke-background"
										stroke-width="1.5"
										data-speed-point={index}
										role="slider"
										tabindex="-1"
										aria-label={t('speedPointAria', { number: index + 1 })}
										aria-valuenow={Number(point.speed.toFixed(2))}
										aria-valuemin={0.1}
										aria-valuemax={8}
										onpointerdown={(event) => startSpeedDrag(event, index)}
									/>
								{/each}
							{/if}
						{:else if groupKeyframes.length === 0}
							<text
								x={WIDTH / 2}
								y={HEIGHT / 2}
								text-anchor="middle"
								class="pointer-events-none fill-muted-foreground text-xs"
							>
								{t('keyframeEditorNoCurve')}
							</text>
						{:else if handleGeometry}
							{@const handles = handleGeometry}
							<line
								x1={handles.start.x}
								y1={handles.start.y}
								x2={handles.displayFirst.x}
								y2={handles.displayFirst.y}
								class={`pointer-events-none ${handles.color.stroke}`}
								stroke-width="1"
								stroke-dasharray="3 2"
							/>
							<line
								x1={handles.end.x}
								y1={handles.end.y}
								x2={handles.displaySecond.x}
								y2={handles.displaySecond.y}
								class={`pointer-events-none ${handles.color.stroke}`}
								stroke-width="1"
								stroke-dasharray="3 2"
							/>
							<circle
								cx={handles.displayFirst.x}
								cy={handles.displayFirst.y}
								r="4"
								class={`cursor-grab ${handles.color.fill} stroke-background`}
								stroke-width="1.5"
								data-bezier-handle="1"
								role="slider"
								tabindex="-1"
								aria-label={t('keyframeEditorStartHandle')}
								aria-valuenow={Number(handles.first.x.toFixed(0))}
								aria-valuetext={`${t('keyframeEditorStartHandle')}: ${handles.first.x.toFixed(0)}, ${handles.first.y.toFixed(0)}`}
								onpointerdown={(event) => startHandleDrag(event, 1)}
							/>
							<circle
								cx={handles.displaySecond.x}
								cy={handles.displaySecond.y}
								r="4"
								class={`cursor-grab ${handles.color.fill} stroke-background`}
								stroke-width="1.5"
								data-bezier-handle="2"
								role="slider"
								tabindex="-1"
								aria-label={t('keyframeEditorEndHandle')}
								aria-valuenow={Number(handles.second.x.toFixed(0))}
								aria-valuetext={`${t('keyframeEditorEndHandle')}: ${handles.second.x.toFixed(0)}, ${handles.second.y.toFixed(0)}`}
								onpointerdown={(event) => startHandleDrag(event, 2)}
							/>
						{/if}

						{#if activeGroupId !== 'speed'}
							{#each groupKeyframes as keyframe (keyframe.id)}
								{@const color = colorForProperty(keyframe.property)}
								{@const selected = selectedKeyframeId === keyframe.id}
								{#if selected}
									<circle
										cx={timeToX(keyframe.time)}
										cy={valueToY(keyframe.value)}
										r="8"
										class="pointer-events-none fill-none stroke-primary"
										stroke-width="1.5"
									/>
								{/if}
								<circle
									cx={timeToX(keyframe.time)}
									cy={valueToY(keyframe.value)}
									r={selected ? 4.5 : 3.5}
									class={`cursor-grab ${color.fill} stroke-background`}
									stroke-width="1.5"
									data-keyframe-point={keyframe.id}
									role="slider"
									tabindex="-1"
									aria-label={t('keyframeEditorPointAria', {
										property: t(KEYFRAME_PROPERTY_LABELS[keyframe.property]),
										time: keyframe.time.toFixed(2),
										value: formatValue(keyframe.property, keyframe.value)
									})}
									aria-valuenow={Number(keyframe.value.toFixed(2))}
									onpointerdown={(event) => startPointDrag(event, keyframe)}
								/>
							{/each}
						{/if}

						<line
							x1={timeToX(clipTime)}
							x2={timeToX(clipTime)}
							y1={PAD_TOP}
							y2={PAD_TOP + PLOT_HEIGHT}
							class="pointer-events-none stroke-primary"
							stroke-width="1.5"
							stroke-opacity="0.85"
							data-keyframe-playhead
						/>
						<path
							d={`M${timeToX(clipTime) - 5},${PAD_TOP} L${timeToX(clipTime) + 5},${PAD_TOP} L${timeToX(clipTime)},${PAD_TOP + 7} Z`}
							class="pointer-events-none fill-primary"
						/>
					</svg>

					<p class="mt-1.5 text-xs leading-relaxed text-muted-foreground">
						{t('keyframeEditorDragHint')}
					</p>
				</div>

				<div class="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
					<section class="rounded-xl border border-border bg-background p-3">
						<h3 class="text-xs font-medium text-foreground">{t('keyframeEditorEasing')}</h3>
						{#if selectedKeyframe && selectedKeyframe.property !== 'speed'}
							<div class="mt-2 space-y-2">
								<label class="block">
									<span class="mb-1 block text-xs text-muted-foreground">
										{t('keyframeEditorPreset')}
									</span>
									<select
										value={selectedPresetId === 'custom' ? 'custom' : selectedPresetId}
										onchange={handlePresetChange}
										class="h-8 w-full rounded-lg border border-input bg-card px-2 text-xs text-foreground shadow-hw-control outline-none focus:border-primary"
										data-keyframe-easing-select
									>
										{#each KEYFRAME_EASING_PRESETS as preset (preset.id)}
											<option value={preset.id}>{t(preset.labelKey)}</option>
										{/each}
										<option value="custom">{t('keyframeEditorCustomEasing')}</option>
									</select>
								</label>
								{#if selectedKeyframe.easing === 'bezier'}
									<div>
										<span class="mb-1 block text-xs text-muted-foreground">
											{t('keyframeEditorBezier')}
										</span>
										<div class="grid grid-cols-4 gap-1.5">
											{#each ['x1', 'y1', 'x2', 'y2'] as label, index (label)}
												<label class="block">
													<span
														class="mb-0.5 block text-center font-mono text-[10px] text-muted-foreground"
													>
														{label}
													</span>
													<input
														type="number"
														min="0"
														max="1"
														step="0.01"
														value={Number(getKeyframeBezier(selectedKeyframe)[index].toFixed(3))}
														onchange={(event) =>
															updateBezierInput(index as 0 | 1 | 2 | 3, event.currentTarget.value)}
														class="h-8 w-full rounded-lg border border-input bg-card px-1 text-center font-mono text-xs text-foreground tabular-nums outline-none focus:border-primary"
														aria-label={`${t('keyframeEditorBezier')} ${label}`}
														data-bezier-input={label}
													/>
												</label>
											{/each}
										</div>
									</div>
								{/if}
								{#if !getNextKeyframe(selectedKeyframe)}
									<p class="text-xs leading-relaxed text-muted-foreground">
										{t('keyframeEditorNoNextKeyframe')}
									</p>
								{:else if selectedKeyframe.easing === 'bezier'}
									<p class="text-xs leading-relaxed text-muted-foreground">
										{t('keyframeEditorBezierHint')}
									</p>
								{/if}
							</div>
						{:else}
							<p class="mt-2 text-xs leading-relaxed text-muted-foreground" data-easing-empty>
								{activeGroupId === 'speed'
									? t('keyframeEditorSpeedHint')
									: t('keyframeEditorSelectHint')}
							</p>
						{/if}
					</section>

					<section class="rounded-xl border border-border bg-background p-3">
						<h3 class="text-xs font-medium text-foreground">{t('keyframes')}</h3>
						<div class="mt-2 max-h-56 space-y-1 overflow-y-auto pr-1" data-keyframe-rows>
							{#if activeGroupId === 'speed'}
								{#each speedPoints as point, index (index)}
									<div
										class="flex min-h-9 items-center gap-2 rounded-lg border border-border bg-card px-2 py-1.5"
										data-speed-row={index}
									>
										<Icon icon="Activity" class="size-3.5 shrink-0 text-primary" />
										<span class="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
											{t('speed')}
										</span>
										<input
											type="number"
											min="0"
											max={duration}
											step={1 / FRAME_RATE}
											value={Number((point.at * duration).toFixed(2))}
											class="h-8 w-16 rounded-lg border border-input bg-card px-1.5 text-right font-mono text-xs text-foreground tabular-nums outline-none focus:border-primary"
											onchange={(event) =>
												updateSpeedField(index, 'time', event.currentTarget.value)}
											aria-label={t('keyframeEditorTimeFor', { property: t('speed') })}
										/>
										<span class="font-mono text-[11px] text-muted-foreground">s</span>
										<input
											type="number"
											min="0.1"
											max="8"
											step="0.05"
											value={Number(point.speed.toFixed(2))}
											class="h-8 w-16 rounded-lg border border-input bg-card px-1.5 text-right font-mono text-xs text-foreground tabular-nums outline-none focus:border-primary"
											onchange={(event) =>
												updateSpeedField(index, 'speed', event.currentTarget.value)}
											aria-label={t('keyframeValueAria', { property: t('speed') })}
										/>
										<Button
											variant="ghost"
											size="icon-xs"
											class="size-7 shrink-0 text-muted-foreground hover:text-destructive"
											disabled={speedPoints.length <= 1}
											onclick={() => deleteSpeedPoint(index)}
											aria-label={t('keyframeEditorRemovePoint')}
											title={t('keyframeEditorRemovePoint')}
										>
											<Icon icon="Trash2" class="size-3.5" />
										</Button>
									</div>
								{/each}
							{:else if groupKeyframes.length === 0}
								<p class="py-2 text-xs leading-relaxed text-muted-foreground">
									{t('keyframeEditorNoCurve')}
								</p>
							{:else}
								{#each groupKeyframes as keyframe (keyframe.id)}
									{@const scale = KEYFRAME_VALUE_SCALES[keyframe.property]}
									{@const color = colorForProperty(keyframe.property)}
									{@const selected = selectedKeyframeId === keyframe.id}
									<div
										class={`flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1.5 ${selected ? 'border-primary bg-primary/10' : 'border-border bg-card'}`}
										data-keyframe-row={keyframe.id}
									>
										<button
											type="button"
											class="flex w-full min-w-0 items-center gap-1.5 text-left sm:w-auto sm:flex-1"
											onclick={() => selectKeyframe(keyframe)}
											data-select-keyframe={keyframe.id}
										>
											<span class={`size-2 shrink-0 rounded-full ${color.dot}`}></span>
											<span class="truncate text-xs font-medium text-foreground">
												{t(KEYFRAME_PROPERTY_LABELS[keyframe.property])}
											</span>
										</button>
										<input
											type="number"
											min="0"
											max={duration}
											step={1 / FRAME_RATE}
											value={Number(keyframe.time.toFixed(2))}
											class="h-8 w-16 rounded-lg border border-input bg-card px-1.5 text-right font-mono text-xs text-foreground tabular-nums outline-none focus:border-primary"
											onchange={(event) =>
												updateKeyframeField(keyframe, 'time', event.currentTarget.value)}
											aria-label={t('keyframeTimeAria', {
												property: t(KEYFRAME_PROPERTY_LABELS[keyframe.property])
											})}
										/>
										<span class="font-mono text-[11px] text-muted-foreground">s</span>
										<input
											type="number"
											min={scale.min}
											max={scale.max}
											step={scale.step}
											value={Number(keyframe.value.toFixed(2))}
											class="h-8 w-16 rounded-lg border border-input bg-card px-1.5 text-right font-mono text-xs text-foreground tabular-nums outline-none focus:border-primary"
											onchange={(event) =>
												updateKeyframeField(keyframe, 'value', event.currentTarget.value)}
											aria-label={t('keyframeValueAria', {
												property: t(KEYFRAME_PROPERTY_LABELS[keyframe.property])
											})}
										/>
										<Button
											variant="ghost"
											size="icon-xs"
											class="ml-auto size-7 shrink-0 text-muted-foreground hover:text-destructive sm:ml-0"
											onclick={() => deleteKeyframe(keyframe)}
											aria-label={t('removeKeyframe')}
											title={t('removeKeyframe')}
										>
											<Icon icon="Trash2" class="size-3.5" />
										</Button>
									</div>
								{/each}
							{/if}
						</div>
					</section>
				</div>
			{:else}
				<div
					class="flex flex-col items-center gap-2 rounded-xl border border-border bg-background px-4 py-8 text-center text-muted-foreground"
				>
					<Icon icon="Diamond" class="size-6 opacity-40" />
					<span class="text-xs">{t('keyframeEditorNoClip')}</span>
				</div>
			{/if}
		</div>

		<div class="flex items-center justify-end border-t border-border pt-3">
			<Button variant="outline" onclick={() => (open = false)}>{t('close')}</Button>
		</div>
	</Dialog.Content>
</Dialog.Root>
