<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import * as Select from '$lib/components/ui/select';
	import * as Switch from '$lib/components/ui/switch';
	import {
		BLEND_MODES,
		CLIP_SPEED_OPTIONS,
		DEFAULT_COLOR_ADJUST,
		getClipChromaKeyState,
		getClipKeyframeTimes,
		getClipSpeedAt,
		getClipVisualState,
		KEYFRAME_PROPERTIES,
		roundToFrame,
		MAX_REGION_MASK_BLUR,
		type AutoReframeSettings,
		type BlendMode,
		type Clip,
		type ClipMask,
		type ClipRegionMask,
		type ClipRegionMaskMode,
		type ClipRegionMaskShape,
		type ChromaKey,
		type ColorAdjust,
		type Keyframe,
		type KeyframeEasing,
		type KeyframeProperty,
		dbToGain,
		gainToDb,
		roundDb,
		VOLUME_DB_MAX,
		VOLUME_DB_MIN
	} from '$lib/editor/timeline';
	import {
		getClipSpeedRamp,
		MAX_RAMP_SPEED,
		MIN_RAMP_SPEED,
		type SpeedRampPoint
	} from '$lib/editor/speed-ramp';
	import {
		DEFAULT_CLIP_FRAMING,
		MAX_FRAMING_OFFSET,
		MAX_FRAMING_ZOOM,
		MIN_FRAMING_ZOOM,
		getClipFraming
	} from '$lib/editor/framing';
	import {
		clampChromaSimilarity,
		clampChromaSmoothness,
		clampChromaSpill,
		DEFAULT_CHROMA_KEY,
		isChromaKeyActive
	} from '$lib/chroma';
	import { cloneColorGrade, DEFAULT_COLOR_GRADE, type ColorGrade } from '$lib/grading';
	import {
		clampTransitionDuration,
		EFFECT_PRESETS,
		getEffectPreset,
		MAX_TRANSITION_DURATION,
		MIN_TRANSITION_DURATION
	} from '$lib/effects';
	import {
		clampDuckAmountDb,
		DUCKING_DEFAULT_DB,
		DUCKING_MAX_DB,
		DUCKING_MIN_DB,
		getDuckAmountDb,
		isDuckSource
	} from '$lib/audio/ducking';
	import {
		getAutoReframeSettings,
		supportsAutoReframe
	} from '$lib/editor/autoreframe';
	import { sound } from '$lib/sound';
	import { cn } from '$lib/utils';
	import {
		AlignCenter,
		AlignLeft,
		AlignRight,
		Bold,
		Gauge,
		Volume2,
		Mic,
		Droplet,
		Palette,
		Wand2,
		Diamond,
		Plus,
		Trash2,
		GripHorizontal,
		FlipHorizontal2,
		AudioWaveform,
		ScanEye,
		Scissors,
		Square,
		SquareDashed,
		Type,
		X
	} from '@lucide/svelte';
	import {
		DEFAULT_TITLE_TEXT_STYLE,
		TITLE_FONTS,
		type TextStyle
	} from '$lib/editor/text';
	import {
		DEFAULT_SHAPE_STYLE,
		SHAPE_KINDS,
		type ShapeKind,
		type ShapeStyle
	} from '$lib/editor/shapes';
	import GradingPanel from './GradingPanel.svelte';

	type Props = {
		clip: Clip | null;
		isAudioClip?: boolean;
		clipTime: number;
		onPropertyChange: (clipId: string, updater: (clip: Clip) => Clip) => void;
		onToggleReverse?: (clipId: string) => void;
		onAddKeyframe: (
			clipId: string,
			property: KeyframeProperty,
			value: number,
			time?: number
		) => void;
		onAddKeyframes: (clipId: string, properties: KeyframeProperty[], time: number) => void;
		onRemoveKeyframesAtTime: (clipId: string, time: number) => void;
		onUpdateKeyframe?: (
			clipId: string,
			keyframeId: string,
			update: { time?: number; value?: number; easing?: KeyframeEasing }
		) => void;
		onSpeedRampChange?: (clipId: string, points: SpeedRampPoint[]) => void;
		onSetTransition?: (clipId: string, presetId: string, duration: number) => void;
		onRemoveTransition?: (clipId: string) => void;
		onEffectIntensity?: (clipId: string, effectId: string, intensity: number) => void;
		onRemoveEffect?: (clipId: string, effectId: string) => void;
		matchSources?: { id: string; name: string }[];
		onMatchColor?: (sourceClipId: string) => void;
		matching?: boolean;
		onAutoLevels?: () => void;
		autoLeveling?: boolean;
		onLutPreview?: (lutId: string | null, canvas: HTMLCanvasElement) => void;
		canNormalizeAudio?: boolean;
		normalizing?: boolean;
		onNormalizeAudio?: (clipId: string) => void;
		// silence cut
		silenceThresholdDb?: number;
		silenceMinDuration?: number;
		detectingSilence?: boolean;
		onSilenceThresholdChange?: (value: number) => void;
		onSilenceMinDurationChange?: (value: number) => void;
		onCutSilence?: () => void;
		// regional privacy mask and auto reframe controls
		maskShape?: ClipRegionMaskShape;
		onToggleMask?: (clipId: string, shape: ClipRegionMaskShape) => void;
		onUpdateMask?: (clipId: string, patch: Partial<ClipRegionMask>) => void;
		onRemoveMask?: (clipId: string) => void;
		onAutoReframeChange?: (clipId: string, settings: AutoReframeSettings) => void;
		autoReframeProgress?: number | null;
		onMaskFollowChange?: (clipId: string, follow: boolean) => void;
		maskFollowProgress?: number | null;
		// linked A/V pair status; unlink breaks the sourceInstanceId pairing
		linked?: boolean;
		onUnlink?: () => void;
		onClose?: () => void;
	};

	let {
		clip,
		isAudioClip = false,
		clipTime,
		onPropertyChange,
		onToggleReverse = () => {},
		onAddKeyframe,
		onAddKeyframes,
		onRemoveKeyframesAtTime,
		onUpdateKeyframe = () => {},
		onSpeedRampChange = () => {},
		onSetTransition = () => {},
		onRemoveTransition = () => {},
		onEffectIntensity = () => {},
		onRemoveEffect = () => {},
		matchSources = [],
		onMatchColor,
		matching = false,
		onAutoLevels = () => {},
		autoLeveling = false,
		onLutPreview = () => {},
		canNormalizeAudio = false,
		normalizing = false,
		maskShape = 'rect',
		onToggleMask = () => {},
		onUpdateMask = () => {},
		onRemoveMask = () => {},
		onAutoReframeChange = () => {},
		autoReframeProgress = null,
		onMaskFollowChange = () => {},
		maskFollowProgress = null,
		linked = false,
		onUnlink = () => {},
		onClose = () => {},
		onNormalizeAudio = () => {},
		silenceThresholdDb = -40,
		silenceMinDuration = 0.5,
		detectingSilence = false,
		onSilenceThresholdChange = () => {},
		onSilenceMinDurationChange = () => {},
		onCutSilence = () => {}
	}: Props = $props();

	const MAX_FADE_DURATION = 5;

	function hasUnifiedKeyframes(): boolean {
		return Boolean(clip?.keyframes?.length);
	}

	function updateNumericProperty(
		property: KeyframeProperty,
		value: number,
		updateClip: (currentClip: Clip, safeValue: number) => Clip
	) {
		if (!clip || !Number.isFinite(value)) return;
		if (hasUnifiedKeyframes()) {
			onAddKeyframe(clip.id, property, value, clipTime);
			return;
		}
		onPropertyChange(clip.id, (currentClip) => updateClip(currentClip, value));
	}

	function handleReverseToggle() {
		if (!clip) return;
		sound.select();
		onToggleReverse(clip.id);
	}

	function handleSpeedChange(value: string) {
		if (!clip) return;
		const speed = Number(value);
		if (!CLIP_SPEED_OPTIONS.some((s) => s === speed)) return;
		sound.select();
		if (hasUnifiedKeyframes()) {
			onAddKeyframe(clip.id, 'speed', speed, clipTime);
			return;
		}
		// retime: keep the same source range and rescale the clip duration so the
		// timeline width and playback length follow the new speed
		onPropertyChange(clip.id, (c) => {
			const previousSpeed = c.speed ?? 1;
			if (previousSpeed === speed) return c;
			return {
				...c,
				speed,
				duration: Math.max(1 / 120, roundToFrame((c.duration * previousSpeed) / speed))
			};
		});
	}

	const speedRamp = $derived(clip ? getClipSpeedRamp(clip) : []);
	const keyframeRows = $derived(
		(clip?.keyframes ?? [])
			.filter((keyframe) => keyframe.property !== 'speed')
			.slice()
			.sort(
				(left, right) =>
					left.time - right.time || left.property.localeCompare(right.property)
			)
	);

	function addSpeedRampPoint() {
		if (!clip) return;
		const time = Math.min(clip.duration, Math.max(0, roundToFrame(clipTime)));
		const speed = getClipSpeedAt(clip, time);
		const existing = speedRamp.filter((point) => Math.abs(point.time - time) < 1 / 60);
		if (existing.length > 0) return;
		const points = [
			...speedRamp.map((point) => ({ ...point })),
			{ id: `ramp-${Date.now()}-${Math.round(time * 1000)}`, time, speed }
		];
		onSpeedRampChange(clip.id, points);
	}

	function updateSpeedRampPoint(
		point: SpeedRampPoint,
		update: { time?: number; speed?: number }
	) {
		if (!clip) return;
		const points = speedRamp.map((candidate) => {
			if (candidate.id !== point.id) return candidate;
			return {
				...candidate,
				time: Math.min(
					clip.duration,
					Math.max(0, roundToFrame(update.time ?? candidate.time))
				),
				speed: Math.min(
					MAX_RAMP_SPEED,
					Math.max(MIN_RAMP_SPEED, update.speed ?? candidate.speed)
				)
			};
		});
		onSpeedRampChange(clip.id, points);
	}

	function removeSpeedRampPoint(point: SpeedRampPoint) {
		if (!clip) return;
		onSpeedRampChange(
			clip.id,
			speedRamp.filter((candidate) => candidate.id !== point.id)
		);
	}

	function updateKeyframeValue(keyframe: Keyframe, property: 'time' | 'value', raw: string) {
		if (!clip) return;
		const value = Number(raw);
		if (!Number.isFinite(value)) return;
		onUpdateKeyframe(clip.id, keyframe.id, { [property]: value });
	}

	function updateKeyframeEasing(keyframe: Keyframe, easing: KeyframeEasing) {
		if (!clip) return;
		onUpdateKeyframe(clip.id, keyframe.id, { easing });
	}

	const transitionPresets = $derived(
		EFFECT_PRESETS.filter((preset) => preset.kind === 'clip-transitions')
	);
	const transitionName = $derived(
		clip?.clipTransition ? (getEffectPreset(clip.clipTransition.presetId)?.name ?? '') : ''
	);
	const appliedEffects = $derived(
		(clip?.effects ?? []).flatMap((effect) => {
			const preset = getEffectPreset(effect.presetId);
			return preset ? [{ ...effect, name: preset.name }] : [];
		})
	);

	function setTransitionDuration(event: Event) {
		if (!clip?.clipTransition) return;
		const duration = clampTransitionDuration(
			Number((event.currentTarget as HTMLInputElement).value)
		);
		onSetTransition(clip.id, clip.clipTransition.presetId, duration);
	}

	function setFramingMode(mode: 'fit' | 'fill') {
		if (!clip) return;
		sound.select();
		onPropertyChange(clip.id, (c) => ({ ...c, framingMode: mode }));
	}

	function handleFramingZoom(event: Event) {
		if (!clip) return;
		const value = Number((event.currentTarget as HTMLInputElement).value);
		onPropertyChange(clip.id, (c) => ({ ...c, framingZoom: value }));
	}

	function handleFramingOffset(axis: 'x' | 'y', event: Event) {
		if (!clip) return;
		const value = Number((event.currentTarget as HTMLInputElement).value);
		onPropertyChange(clip.id, (c) =>
			axis === 'x' ? { ...c, framingX: value } : { ...c, framingY: value }
		);
	}

	function handleToggleMask() {
		if (!clip) return;
		sound.select();
		if (clip.mask) {
			onRemoveMask(clip.id);
			return;
		}
		onToggleMask(clip.id, maskShape);
	}

	function handleMaskPatch(patch: Partial<ClipRegionMask>) {
		if (!clip) return;
		onUpdateMask(clip.id, patch);
	}

	function handleMaskUnit(field: 'x' | 'y' | 'w' | 'h' | 'feather', event: Event) {
		if (!clip) return;
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		handleMaskPatch({ [field]: value } as Partial<ClipRegionMask>);
	}

	function handleMaskBlur(event: Event) {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		handleMaskPatch({ blurAmount: value });
	}

	function handleMaskColor(event: Event) {
		handleMaskPatch({ color: (event.currentTarget as HTMLInputElement).value });
	}

	function handleAutoReframeToggle(enabled: boolean) {
		if (!clip || !autoReframe) return;
		sound.select();
		onAutoReframeChange(clip.id, { ...autoReframe, enabled });
	}

	function handleAutoReframeStrength(event: Event) {
		if (!clip || !autoReframe) return;
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		onAutoReframeChange(clip.id, { ...autoReframe, strength: value });
	}

	function handleMaskFollowToggle(follow: boolean) {
		if (!clip) return;
		sound.select();
		onMaskFollowChange(clip.id, follow);
	}

	function handleVolumeChange(event: Event) {
		const volume = Number((event.currentTarget as HTMLInputElement).value);
		updateNumericProperty('volume', volume, (currentClip, safeVolume) => ({
			...currentClip,
			volume: safeVolume
		}));
	}

	function handleVolumeDbChange(event: Event) {
		const db = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(db)) return;
		const clamped = Math.min(VOLUME_DB_MAX, Math.max(VOLUME_DB_MIN, db));
		// -60 dB is silence, so keep the stored gain at exactly 0 there
		const gain = clamped <= VOLUME_DB_MIN ? 0 : dbToGain(clamped);
		updateNumericProperty('volume', gain, (currentClip, safeGain) => ({
			...currentClip,
			volume: safeGain
		}));
	}

	function handleVolumeReset() {
		if (!clip) return;
		sound.select();
		updateNumericProperty('volume', 1, (currentClip, safeGain) => ({
			...currentClip,
			volume: safeGain
		}));
	}

	function handleAudioMuteToggle() {
		if (!clip) return;
		sound.select();
		const next = clip.audioMuted !== true;
		onPropertyChange(clip.id, (currentClip) => ({ ...currentClip, audioMuted: next }));
	}

	function handleFadeInChange(event: Event) {
		const audioFadeIn = Number((event.currentTarget as HTMLInputElement).value);
		updateNumericProperty('audioFadeIn', audioFadeIn, (currentClip, safeFadeIn) => ({
			...currentClip,
			audioFadeIn: safeFadeIn
		}));
	}

	function handleFadeOutChange(event: Event) {
		const audioFadeOut = Number((event.currentTarget as HTMLInputElement).value);
		updateNumericProperty('audioFadeOut', audioFadeOut, (currentClip, safeFadeOut) => ({
			...currentClip,
			audioFadeOut: safeFadeOut
		}));
	}

	function handleDuckSourceToggle() {
		if (!clip) return;
		const nextDuckSource = !isDuckSource(clip);
		if (nextDuckSource) sound.toggleOn();
		if (!nextDuckSource) sound.toggleOff();
		onPropertyChange(clip.id, (currentClip) => ({
			...currentClip,
			duckSource: nextDuckSource,
			duckAmountDb: nextDuckSource
				? clampDuckAmountDb(currentClip.duckAmountDb ?? DUCKING_DEFAULT_DB)
				: currentClip.duckAmountDb
		}));
	}

	function handleDuckAmountChange(event: Event) {
		if (!clip) return;
		const duckAmountDb = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(duckAmountDb)) return;
		sound.select();
		onPropertyChange(clip.id, (currentClip) => ({
			...currentClip,
			duckSource: true,
			duckAmountDb: clampDuckAmountDb(duckAmountDb)
		}));
	}

	function handleOpacityChange(event: Event) {
		const opacity = Number((event.currentTarget as HTMLInputElement).value);
		updateNumericProperty('opacity', opacity * 100, (currentClip, safeOpacity) => ({
			...currentClip,
			opacity: safeOpacity / 100
		}));
	}

	function handleVisualChange(property: 'x' | 'y' | 'scale' | 'rotation', event: Event) {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		updateNumericProperty(property, value, (currentClip, safeValue) => ({
			...currentClip,
			visualTransform: {
				x: currentClip.visualTransform?.x ?? 50,
				y: currentClip.visualTransform?.y ?? 50,
				scale: currentClip.visualTransform?.scale ?? 1,
				rotation: currentClip.visualTransform?.rotation ?? 0,
				blendMode: currentClip.visualTransform?.blendMode ?? 'normal',
				mask: currentClip.visualTransform?.mask,
				[property]: safeValue
			}
		}));
	}

	function handleBlendModeChange(value: string) {
		if (!clip || !(BLEND_MODES as string[]).includes(value)) return;
		sound.select();
		onPropertyChange(clip.id, (currentClip) => ({
			...currentClip,
			visualTransform: {
				x: currentClip.visualTransform?.x ?? 50,
				y: currentClip.visualTransform?.y ?? 50,
				scale: currentClip.visualTransform?.scale ?? 1,
				rotation: currentClip.visualTransform?.rotation ?? 0,
				blendMode: value as BlendMode,
				mask: currentClip.visualTransform?.mask
			}
		}));
	}

	function handleMaskTypeChange(value: string) {
		if (!clip) return;
		sound.select();
		onPropertyChange(clip.id, (currentClip) => {
			let mask: ClipMask | undefined;
			if (value === 'rect') {
				mask = { type: 'rect', x: 25, y: 25, width: 50, height: 50 };
			} else if (value === 'ellipse') {
				mask = { type: 'ellipse', cx: 50, cy: 50, rx: 50, ry: 50 };
			} else if (value === 'polygon') {
				mask = {
					type: 'polygon',
					points: [
						{ x: 50, y: 5 },
						{ x: 95, y: 50 },
						{ x: 50, y: 95 },
						{ x: 5, y: 50 }
					]
				};
			}
			return {
				...currentClip,
				visualTransform: {
					x: currentClip.visualTransform?.x ?? 50,
					y: currentClip.visualTransform?.y ?? 50,
					scale: currentClip.visualTransform?.scale ?? 1,
					rotation: currentClip.visualTransform?.rotation ?? 0,
					blendMode: currentClip.visualTransform?.blendMode ?? 'normal',
					mask
				}
			};
		});
	}

	function handleMaskRemove() {
		if (!clip) return;
		sound.delete();
		onPropertyChange(clip.id, (currentClip) => {
			if (!currentClip.visualTransform?.mask) return currentClip;
			return {
				...currentClip,
				visualTransform: {
					...currentClip.visualTransform,
					mask: undefined
				}
			};
		});
	}

	function handleColorAdjustChange(key: keyof ColorAdjust, event: Event) {
		if (!clip) return;
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		if (hasUnifiedKeyframes() && key !== 'temperature') {
			onAddKeyframe(clip.id, key, value, clipTime);
			return;
		}
		onPropertyChange(clip.id, (c) => ({
			...c,
			colorAdjust: { ...(c.colorAdjust ?? DEFAULT_COLOR_ADJUST), [key]: value }
		}));
	}

	const COLOR_SLIDERS = [
		['brightness', 'Brightness', -100, 100],
		['contrast', 'Contrast', -100, 100],
		['saturation', 'Saturation', -100, 100],
		['temperature', 'Temperature', -100, 100],
		['hue', 'Hue', -180, 180]
	] as const;

	// presets only write the four simple sliders, so the user can adjust after tapping
	const COLOR_PRESETS: { name: string; values: Partial<ColorAdjust> }[] = [
		{ name: 'None', values: {} },
		{ name: 'Warm', values: { temperature: 45, saturation: 12 } },
		{ name: 'Cool', values: { temperature: -45, saturation: 12 } },
		{ name: 'Mono', values: { saturation: -100, contrast: 12 } },
		{ name: 'Vivid', values: { saturation: 45, contrast: 18 } }
	];

	const CHROMA_SWATCHES = ['#00ff00', '#00b3ff', '#1414ff', '#ff00ff', '#ffffff'];

	let colorClipboard = $state<{ colorAdjust: ColorAdjust; chromaKey?: ChromaKey } | null>(null);

	function isPresetActive(values: Partial<ColorAdjust>): boolean {
		const current = currentColorAdjust;
		const keys = ['brightness', 'contrast', 'saturation', 'temperature'] as const;
		return keys.every((key) => {
			const wanted = values[key] ?? 0;
			const base = key === 'temperature' ? (current.temperature ?? 0) : current[key];
			return Math.abs(base - wanted) < 0.5;
		});
	}

	function handleColorPreset(values: Partial<ColorAdjust>) {
		if (!clip) return;
		sound.select();
		onPropertyChange(clip.id, (c) => ({
			...c,
			colorAdjust: {
				...(c.colorAdjust ?? DEFAULT_COLOR_ADJUST),
				brightness: values.brightness ?? 0,
				contrast: values.contrast ?? 0,
				saturation: values.saturation ?? 0,
				temperature: values.temperature ?? 0
			}
		}));
	}

	function handleColorSliderReset(key: keyof ColorAdjust) {
		if (!clip) return;
		sound.select();
		if (hasUnifiedKeyframes() && key !== 'temperature') {
			onAddKeyframe(clip.id, key, 0, clipTime);
			return;
		}
		onPropertyChange(clip.id, (c) => ({
			...c,
			colorAdjust: { ...(c.colorAdjust ?? DEFAULT_COLOR_ADJUST), [key]: 0 }
		}));
	}

	function handleCopyColor() {
		if (!clip) return;
		sound.select();
		colorClipboard = {
			colorAdjust: { ...(clip.colorAdjust ?? DEFAULT_COLOR_ADJUST) },
			chromaKey: clip.chromaKey ? { ...clip.chromaKey } : undefined
		};
	}

	function handlePasteColor() {
		if (!clip || !colorClipboard) return;
		sound.select();
		const source = colorClipboard;
		onPropertyChange(clip.id, (c) => ({
			...c,
			colorAdjust: { ...source.colorAdjust },
			chromaKey: source.chromaKey ? { ...source.chromaKey } : undefined
		}));
	}

	function handleChromaSwatch(color: string) {
		if (!clip) return;
		sound.select();
		updateChromaKey((current) => ({ ...current, keyColor: color, enabled: true }));
	}

	function resetColorAdjust() {
		if (!clip) return;
		sound.select();
		if (hasUnifiedKeyframes()) {
			for (const property of ['brightness', 'contrast', 'saturation', 'hue'] as const) {
				onAddKeyframe(clip.id, property, DEFAULT_COLOR_ADJUST[property], clipTime);
			}
		}
		onPropertyChange(clip.id, (c) => ({ ...c, colorAdjust: { ...DEFAULT_COLOR_ADJUST } }));
	}

	function handleGradeChange(updater: (grade: ColorGrade) => ColorGrade) {
		if (!clip) return;
		onPropertyChange(clip.id, (c) => ({
			...c,
			colorGrade: updater(c.colorGrade ?? cloneColorGrade(DEFAULT_COLOR_GRADE))
		}));
	}

	function updateChromaKey(updater: (current: ChromaKey) => ChromaKey) {
		if (!clip) return;
		onPropertyChange(clip.id, (c) => ({
			...c,
			chromaKey: updater(c.chromaKey ? { ...c.chromaKey } : { ...DEFAULT_CHROMA_KEY })
		}));
	}

	function handleChromaKeyToggle() {
		if (!clip) return;
		const nextEnabled = !isChromaKeyActive(clip.chromaKey);
		if (nextEnabled) sound.toggleOn();
		if (!nextEnabled) sound.toggleOff();
		updateChromaKey((current) => ({ ...current, enabled: nextEnabled }));
	}

	function handleChromaKeyColorChange(event: Event) {
		const value = (event.currentTarget as HTMLInputElement).value;
		if (!/^#[0-9a-f]{6}$/i.test(value)) return;
		sound.select();
		updateChromaKey((current) => ({ ...current, keyColor: value.toLowerCase(), enabled: true }));
	}

	function handleChromaSliderChange(
		key: 'similarity' | 'smoothness' | 'spillSuppression',
		event: Event
	) {
		if (!clip) return;
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		if (key === 'spillSuppression' && hasUnifiedKeyframes()) {
			onAddKeyframe(clip.id, 'spill', value, clipTime);
			return;
		}
		const clamp =
			key === 'similarity'
				? clampChromaSimilarity
				: key === 'smoothness'
					? clampChromaSmoothness
					: clampChromaSpill;
		updateChromaKey((current) => ({ ...current, [key]: clamp(value), enabled: true }));
	}

	function handleResetChromaKey() {
		if (!clip) return;
		sound.select();
		onPropertyChange(clip.id, (c) => {
			if (!c.chromaKey) return c;
			const nextClip = { ...c };
			delete nextClip.chromaKey;
			return nextClip;
		});
	}

	function handleAddKeyframe() {
		if (!clip) return;
		sound.select();
		onAddKeyframes(clip.id, [...KEYFRAME_PROPERTIES], clipTime);
	}

	function hasKeyframeAtCurrentTime(): boolean {
		const frameTime = roundToFrame(clipTime);
		return keyframeTimes.some((time) => roundToFrame(time) === frameTime);
	}

	function handleRemoveKeyframe(time: number) {
		if (!clip) return;
		sound.delete();
		onRemoveKeyframesAtTime(clip.id, time);
	}

	const currentSpeed = $derived(clip ? getClipSpeedAt(clip, clipTime) : 1);
	const currentVisualState = $derived(
		clip
			? getClipVisualState(clip, clipTime)
			: {
					transform: { x: 50, y: 50, scale: 1, rotation: 0, blendMode: 'normal' as BlendMode },
					opacity: 1,
					volume: 1,
					audioFadeIn: 0,
					audioFadeOut: 0,
					colorAdjust: DEFAULT_COLOR_ADJUST,
					framingX: 0,
					framingY: 0
				}
	);
	const currentVolume = $derived(currentVisualState.volume);
	const currentVolumeDb = $derived(roundDb(gainToDb(currentVolume)));
	const currentMuted = $derived(clip?.audioMuted === true);
	const currentFadeIn = $derived(currentVisualState.audioFadeIn);
	const currentFadeOut = $derived(currentVisualState.audioFadeOut);
	const currentDuckAmountDb = $derived(clip ? getDuckAmountDb(clip) : DUCKING_DEFAULT_DB);
	const currentVisualTransform = $derived(currentVisualState.transform);
	const currentOpacity = $derived(currentVisualState.opacity);
	const currentColorAdjust = $derived(currentVisualState.colorAdjust);
	const keyframeTimes = $derived(clip ? getClipKeyframeTimes(clip) : []);
	const currentFraming = $derived(clip ? getClipFraming(clip) : DEFAULT_CLIP_FRAMING);
	const currentBlendMode = $derived(currentVisualTransform.blendMode);
	const currentMask = $derived(currentVisualTransform.mask);
	const regionMask = $derived(clip?.mask ?? null);
	const autoReframe = $derived(clip ? getAutoReframeSettings(clip) : null);
	const canAutoReframe = $derived(Boolean(clip && supportsAutoReframe(clip)));
	const hasMediaAsset = $derived(Boolean(clip?.assetId));
	const allowLut = $derived(Boolean(clip && !clip.textStyle && !clip.sticker));
	// overlay title: any text clip that is not a caption gets the full title controls
	const isTitle = $derived(Boolean(clip?.textStyle) && !clip?.caption);
	const titleStyle = $derived<TextStyle | null>(
		isTitle && clip?.textStyle ? clip.textStyle : null
	);
	const titleFontOptions = TITLE_FONTS;

	function updateTitleStyle(patch: Partial<TextStyle>) {
		if (!clip) return;
		onPropertyChange(clip.id, (currentClip) => ({
			...currentClip,
			textStyle: { ...DEFAULT_TITLE_TEXT_STYLE, ...currentClip.textStyle, ...patch }
		}));
	}

	function handleTitleNumber(key: keyof TextStyle, raw: string, min: number, max: number) {
		const value = Number(raw);
		if (!Number.isFinite(value)) return;
		updateTitleStyle({ [key]: Math.min(max, Math.max(min, value)) } as Partial<TextStyle>);
	}

	// overlay shape: rectangle, ellipse, line or arrow on a title track
	const isShape = $derived(Boolean(clip?.shapeStyle));
	const shapeStyle = $derived<ShapeStyle | null>(
		isShape && clip?.shapeStyle ? clip.shapeStyle : null
	);

	function updateShapeStyle(patch: Partial<ShapeStyle>) {
		if (!clip) return;
		onPropertyChange(clip.id, (currentClip) => ({
			...currentClip,
			shapeStyle: { ...DEFAULT_SHAPE_STYLE, ...currentClip.shapeStyle, ...patch }
		}));
	}

	function handleShapeNumber(key: keyof ShapeStyle, raw: string, min: number, max: number) {
		const value = Number(raw);
		if (!Number.isFinite(value)) return;
		updateShapeStyle({ [key]: Math.min(max, Math.max(min, value)) } as Partial<ShapeStyle>);
	}

	function setShapeKind(kind: ShapeKind) {
		if (!clip || !shapeStyle) return;
		onPropertyChange(clip.id, (currentClip) => ({
			...currentClip,
			name: SHAPE_KINDS.find((item) => item.kind === kind)?.label ?? currentClip.name,
			shapeStyle: { ...DEFAULT_SHAPE_STYLE, ...currentClip.shapeStyle, kind }
		}));
	}

	const chromaEnabled = $derived(isChromaKeyActive(clip?.chromaKey));
	const chromaState = $derived(
		clip && chromaEnabled ? getClipChromaKeyState(clip, clipTime) : null
	);
	const chromaSliderRows: {
		key: 'similarity' | 'smoothness' | 'spillSuppression';
		label: string;
	}[] = [
		{ key: 'similarity', label: 'Similarity' },
		{ key: 'smoothness', label: 'Smoothness' },
		{ key: 'spillSuppression', label: 'Spill Suppression' }
	];
</script>

{#if clip}
	<div class="flex h-full flex-col overflow-y-auto">
		<!-- clip header -->
		<div class="border-b border-border px-3 py-2.5">
			<div class="flex items-center gap-2">
				<div class="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">{clip.name}</div>
				<Button
					variant="ghost"
					size="icon-xs"
					class="shrink-0 text-muted-foreground hover:text-foreground"
					onclick={onClose}
					aria-label="Close properties"
					title="Close properties"
				>
					<X class="size-3.5" />
				</Button>
			</div>
			<div class="mt-0.5 flex items-center gap-2 text-[10px] text-muted-foreground tabular-nums">
				<span>{clip.duration.toFixed(1)}s</span>
				{#if clip.groupId}
					<span class="text-primary">- Grouped</span>
				{/if}
				{#if linked}
					<span class="flex items-center gap-1 font-medium text-primary">
						<span class="inline-block size-2.5 rounded-full border border-primary/60 bg-primary/15"
						></span>
						Linked A/V
					</span>
					<button
						type="button"
						onclick={onUnlink}
						class="rounded-sm border border-border px-1.5 py-px text-[9px] font-medium text-muted-foreground transition-colors hover:border-destructive/50 hover:text-destructive"
					>
						Unlink
					</button>
				{/if}
			</div>
		</div>

		<div class="space-y-4 px-3 py-3">
			{#if hasMediaAsset}
				<!-- silence cut -->
				<section>
					<div class="mb-1.5 flex items-center gap-1.5">
						<AudioWaveform class="size-3.5 text-muted-foreground" />
						<span class="text-[11px] font-semibold text-foreground">Silence</span>
					</div>
					<div class="space-y-2">
						<div>
							<div class="mb-1 flex justify-between text-[10px] text-muted-foreground">
								<span>Threshold</span>
								<span class="tabular-nums">{silenceThresholdDb} dB</span>
							</div>
							<input
								type="range"
								min="-60"
								max="-10"
								step="1"
								value={silenceThresholdDb}
								oninput={(event) =>
									onSilenceThresholdChange(Number(event.currentTarget.value))}
								class="h-1 w-full cursor-pointer accent-primary"
								aria-label="Silence threshold"
							/>
						</div>
						<div>
							<div class="mb-1 flex justify-between text-[10px] text-muted-foreground">
								<span>Shortest</span>
								<span class="tabular-nums">{silenceMinDuration.toFixed(1)}s</span>
							</div>
							<input
								type="range"
								min="0.1"
								max="3"
								step="0.1"
								value={silenceMinDuration}
								oninput={(event) =>
									onSilenceMinDurationChange(Number(event.currentTarget.value))}
								class="h-1 w-full cursor-pointer accent-primary"
								aria-label="Minimum silence length"
							/>
						</div>
						<Button
							variant="outline"
							size="sm"
							class="w-full"
							onclick={onCutSilence}
							disabled={detectingSilence}
						>
							<Scissors class="size-3.5" />
							{detectingSilence ? 'Scanning…' : 'Cut silence'}
						</Button>
					</div>
				</section>
			{/if}

			{#if isShape && shapeStyle}
				<!-- overlay shape styling -->
				<section>
					<div class="mb-1.5 flex items-center gap-1.5">
						<Square class="size-3.5 text-muted-foreground" />
						<span class="text-[11px] font-semibold text-foreground">Shape</span>
					</div>
					<div class="space-y-2">
						<div>
							<div class="mb-1 text-[10px] text-muted-foreground">Type</div>
							<Select.Root
								type="single"
								value={shapeStyle.kind}
								onValueChange={(value) => {
									if (value) setShapeKind(value as ShapeKind);
								}}
							>
								<Select.Trigger size="sm" class="h-7 w-full text-xs">
									<span>
										{SHAPE_KINDS.find((item) => item.kind === shapeStyle.kind)?.label ??
											shapeStyle.kind}
									</span>
								</Select.Trigger>
								<Select.Content>
									{#each SHAPE_KINDS as item (item.kind)}
										<Select.Item value={item.kind} label={item.label} />
									{/each}
								</Select.Content>
							</Select.Root>
						</div>

						{#if shapeStyle.kind === 'rectangle' || shapeStyle.kind === 'ellipse'}
							<div class="rounded-md border border-border/60 p-2">
								<div class="flex items-center justify-between">
									<span class="text-[11px] font-semibold text-foreground">Fill</span>
									<Switch.Root
										size="sm"
										checked={shapeStyle.fill !== 'transparent'}
										onCheckedChange={(checked) =>
											updateShapeStyle({ fill: checked ? '#3b82f6' : 'transparent' })}
										aria-label="Toggle shape fill"
									/>
								</div>
								{#if shapeStyle.fill !== 'transparent'}
									<label class="mt-2 block">
										<span class="mb-1 block text-[10px] text-muted-foreground">Color</span>
										<input
											type="color"
											class="h-7 w-full cursor-pointer rounded-md border border-border bg-background"
											value={shapeStyle.fill}
											oninput={(event) => updateShapeStyle({ fill: event.currentTarget.value })}
											aria-label="Shape fill color"
										/>
									</label>
								{/if}
							</div>

							<div class="rounded-md border border-border/60 p-2">
								<div class="flex items-center justify-between">
									<span class="text-[11px] font-semibold text-foreground">Stroke</span>
									<Switch.Root
										size="sm"
										checked={shapeStyle.strokeWidth > 0}
										onCheckedChange={(checked) =>
											updateShapeStyle({ strokeWidth: checked ? 4 : 0 })}
										aria-label="Toggle shape stroke"
									/>
								</div>
								{#if shapeStyle.strokeWidth > 0}
									<div class="mt-2 grid grid-cols-2 gap-2">
										<label class="block">
											<span class="mb-1 block text-[10px] text-muted-foreground">Color</span>
											<input
												type="color"
												class="h-7 w-full cursor-pointer rounded-md border border-border bg-background"
												value={shapeStyle.strokeColor}
												oninput={(event) =>
													updateShapeStyle({ strokeColor: event.currentTarget.value })}
												aria-label="Shape stroke color"
											/>
										</label>
										<label class="block">
											<span class="mb-1 block text-[10px] text-muted-foreground">Width</span>
											<input
												type="number"
												min="1"
												max="40"
												step="1"
												class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
												value={shapeStyle.strokeWidth}
												oninput={(event) =>
													handleShapeNumber('strokeWidth', event.currentTarget.value, 1, 40)}
												aria-label="Shape stroke width"
											/>
										</label>
									</div>
								{/if}
							</div>
						{:else}
							<div class="grid grid-cols-2 gap-2">
								<label class="block">
									<span class="mb-1 block text-[10px] text-muted-foreground">Color</span>
									<input
										type="color"
										class="h-7 w-full cursor-pointer rounded-md border border-border bg-background"
										value={shapeStyle.strokeColor}
										oninput={(event) =>
											updateShapeStyle({ strokeColor: event.currentTarget.value })}
										aria-label="Shape stroke color"
									/>
								</label>
								<label class="block">
									<span class="mb-1 block text-[10px] text-muted-foreground">Thickness</span>
									<input
										type="number"
										min="1"
										max="80"
										step="1"
										class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
										value={shapeStyle.thickness}
										oninput={(event) =>
											handleShapeNumber('thickness', event.currentTarget.value, 1, 80)}
										aria-label="Shape thickness"
									/>
								</label>
							</div>
						{/if}

						<div class="grid grid-cols-2 gap-2">
							{#if shapeStyle.kind === 'rectangle'}
								<label class="block">
									<span class="mb-1 block text-[10px] text-muted-foreground">Radius</span>
									<input
										type="number"
										min="0"
										max="200"
										step="1"
										class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
										value={shapeStyle.radius}
										oninput={(event) =>
											handleShapeNumber('radius', event.currentTarget.value, 0, 200)}
										aria-label="Shape corner radius"
									/>
								</label>
							{/if}
							<label class="block">
								<span class="mb-1 block text-[10px] text-muted-foreground">Opacity</span>
								<input
									type="number"
									min="0"
									max="1"
									step="0.05"
									class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
									value={shapeStyle.opacity}
									oninput={(event) =>
										handleShapeNumber('opacity', event.currentTarget.value, 0, 1)}
									aria-label="Shape opacity"
								/>
							</label>
							<label class="block">
								<span class="mb-1 block text-[10px] text-muted-foreground">Rotation</span>
								<input
									type="number"
									min="-360"
									max="360"
									step="1"
									class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
									value={currentVisualTransform.rotation}
									oninput={(event) => handleVisualChange('rotation', event)}
									aria-label="Shape rotation"
								/>
							</label>
						</div>
					</div>
				</section>
			{/if}

			{#if isTitle && titleStyle}
				<!-- overlay title styling -->
				<section>
					<div class="mb-1.5 flex items-center gap-1.5">
						<Type class="size-3.5 text-muted-foreground" />
						<span class="text-[11px] font-semibold text-foreground">Text</span>
					</div>
					<div class="space-y-2">
						<textarea
							class="min-h-14 w-full resize-y rounded-md border border-border bg-background px-2 py-1.5 text-xs text-foreground outline-none focus:border-primary"
							value={clip.name}
							oninput={(event) => {
								const text = event.currentTarget.value;
								onPropertyChange(clip.id, (currentClip) => ({
									...currentClip,
									name: text,
									textStyle: currentClip.textStyle
										? { ...currentClip.textStyle, text }
										: currentClip.textStyle
								}));
							}}
							aria-label="Title text"
						></textarea>

						<div>
							<div class="mb-1 text-[10px] text-muted-foreground">Font</div>
							<Select.Root
								type="single"
								value={titleStyle.fontFamily}
								onValueChange={(value) => {
									if (value) updateTitleStyle({ fontFamily: value });
								}}
							>
								<Select.Trigger size="sm" class="h-7 w-full text-xs">
									<span class="truncate"
										>{titleFontOptions.find((f) => f.stack === titleStyle.fontFamily)?.label ??
											titleStyle.fontFamily}</span
									>
								</Select.Trigger>
								<Select.Content>
									{#each titleFontOptions as font (font.stack)}
										<Select.Item value={font.stack} label={font.label} />
									{/each}
								</Select.Content>
							</Select.Root>
						</div>

						<div class="grid grid-cols-2 gap-2">
							<label class="block">
								<span class="mb-1 block text-[10px] text-muted-foreground">Size</span>
								<input
									type="number"
									min="8"
									max="400"
									step="1"
									class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
									value={titleStyle.fontSize}
									oninput={(event) =>
										handleTitleNumber('fontSize', event.currentTarget.value, 8, 400)}
									aria-label="Font size"
								/>
							</label>
							<label class="block">
								<span class="mb-1 block text-[10px] text-muted-foreground">Weight</span>
								<Select.Root
									type="single"
									value={String(titleStyle.fontWeight)}
									onValueChange={(value) => {
										if (value) updateTitleStyle({ fontWeight: Number(value) });
									}}
								>
									<Select.Trigger size="sm" class="h-7 w-full text-xs">
										<span>{titleStyle.fontWeight}</span>
									</Select.Trigger>
									<Select.Content>
										{#each [300, 400, 500, 600, 700, 800, 900] as weight (weight)}
											<Select.Item value={String(weight)} label={String(weight)} />
										{/each}
									</Select.Content>
								</Select.Root>
							</label>
						</div>

						<div class="flex items-center justify-between">
							<div class="flex items-center gap-1.5">
								<Bold class="size-3.5 text-muted-foreground" />
								<span class="text-[11px] font-semibold text-foreground">Italic</span>
							</div>
							<Switch.Root
								size="sm"
								checked={titleStyle.italic === true}
								onCheckedChange={(checked) => updateTitleStyle({ italic: Boolean(checked) })}
							/>
						</div>

						<div class="flex items-center gap-1">
							<span class="mr-auto text-[10px] text-muted-foreground">Align</span>
							{#each [{ value: 'left', icon: AlignLeft }, { value: 'center', icon: AlignCenter }, { value: 'right', icon: AlignRight }] as option (option.value)}
								<Button
									variant={titleStyle.textAlign === option.value ? 'secondary' : 'ghost'}
									size="icon-xs"
									onclick={() =>
										updateTitleStyle({
											textAlign: option.value as 'left' | 'center' | 'right'
										})}
									aria-label={`Align ${option.value}`}
									title={`Align ${option.value}`}
								>
									<option.icon class="size-3.5" />
								</Button>
							{/each}
						</div>

						<div class="grid grid-cols-2 gap-2">
							<label class="block">
								<span class="mb-1 block text-[10px] text-muted-foreground">Color</span>
								<input
									type="color"
									class="h-7 w-full cursor-pointer rounded-md border border-border bg-background"
									value={titleStyle.color}
									oninput={(event) => updateTitleStyle({ color: event.currentTarget.value })}
									aria-label="Text color"
								/>
							</label>
							<label class="block">
								<span class="mb-1 block text-[10px] text-muted-foreground">Opacity</span>
								<input
									type="number"
									min="0"
									max="1"
									step="0.05"
									class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
									value={titleStyle.opacity ?? 1}
									oninput={(event) =>
										handleTitleNumber('opacity', event.currentTarget.value, 0, 1)}
									aria-label="Text opacity"
								/>
							</label>
							<label class="block">
								<span class="mb-1 block text-[10px] text-muted-foreground">Line height</span>
								<input
									type="number"
									min="0.6"
									max="4"
									step="0.05"
									class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
									value={titleStyle.lineHeight ?? 1.22}
									oninput={(event) =>
										handleTitleNumber('lineHeight', event.currentTarget.value, 0.6, 4)}
									aria-label="Line height"
								/>
							</label>
							<label class="block">
								<span class="mb-1 block text-[10px] text-muted-foreground">Letter spacing</span>
								<input
									type="number"
									min="-20"
									max="80"
									step="0.5"
									class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
									value={titleStyle.letterSpacing ?? 0}
									oninput={(event) =>
										handleTitleNumber('letterSpacing', event.currentTarget.value, -20, 80)}
									aria-label="Letter spacing"
								/>
							</label>
						</div>

						<!-- background box -->
						<div class="rounded-md border border-border/60 p-2">
							<div class="flex items-center justify-between">
								<span class="text-[11px] font-semibold text-foreground">Background box</span>
								<Switch.Root
									size="sm"
									checked={titleStyle.backgroundEnabled === true}
									onCheckedChange={(checked) =>
										updateTitleStyle({ backgroundEnabled: Boolean(checked) })}
								/>
							</div>
							{#if titleStyle.backgroundEnabled}
								<div class="mt-2 grid grid-cols-2 gap-2">
									<label class="block">
										<span class="mb-1 block text-[10px] text-muted-foreground">Color</span>
										<input
											type="color"
											class="h-7 w-full cursor-pointer rounded-md border border-border bg-background"
											value={titleStyle.backgroundColor === 'transparent'
												? '#000000'
												: titleStyle.backgroundColor}
											oninput={(event) =>
												updateTitleStyle({ backgroundColor: event.currentTarget.value })}
											aria-label="Background color"
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-[10px] text-muted-foreground">Padding</span>
										<input
											type="number"
											min="0"
											max="120"
											step="1"
											class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={titleStyle.backgroundPadding ?? 12}
											oninput={(event) =>
												handleTitleNumber(
													'backgroundPadding',
													event.currentTarget.value,
													0,
													120
												)}
											aria-label="Background padding"
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-[10px] text-muted-foreground">Radius</span>
										<input
											type="number"
											min="0"
											max="80"
											step="1"
											class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={titleStyle.backgroundRadius ?? 6}
											oninput={(event) =>
												handleTitleNumber('backgroundRadius', event.currentTarget.value, 0, 80)}
											aria-label="Background radius"
										/>
									</label>
								</div>
							{/if}
						</div>

						<!-- stroke -->
						<div class="rounded-md border border-border/60 p-2">
							<div class="flex items-center justify-between">
								<span class="text-[11px] font-semibold text-foreground">Stroke</span>
								<Switch.Root
									size="sm"
									checked={(titleStyle.outlineWidth ?? 0) > 0}
									onCheckedChange={(checked) =>
										updateTitleStyle({ outlineWidth: checked ? 2 : 0 })}
								/>
							</div>
							{#if (titleStyle.outlineWidth ?? 0) > 0}
								<div class="mt-2 grid grid-cols-2 gap-2">
									<label class="block">
										<span class="mb-1 block text-[10px] text-muted-foreground">Color</span>
										<input
											type="color"
											class="h-7 w-full cursor-pointer rounded-md border border-border bg-background"
											value={titleStyle.outlineColor ?? '#000000'}
											oninput={(event) =>
												updateTitleStyle({ outlineColor: event.currentTarget.value })}
											aria-label="Stroke color"
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-[10px] text-muted-foreground">Width</span>
										<input
											type="number"
											min="1"
											max="24"
											step="0.5"
											class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={titleStyle.outlineWidth ?? 2}
											oninput={(event) =>
												handleTitleNumber('outlineWidth', event.currentTarget.value, 1, 24)}
											aria-label="Stroke width"
										/>
									</label>
								</div>
							{/if}
						</div>

						<!-- shadow -->
						<div class="rounded-md border border-border/60 p-2">
							<div class="flex items-center justify-between">
								<span class="text-[11px] font-semibold text-foreground">Shadow</span>
								<Switch.Root
									size="sm"
									checked={titleStyle.shadowEnabled === true}
									onCheckedChange={(checked) =>
										updateTitleStyle({ shadowEnabled: Boolean(checked) })}
								/>
							</div>
							{#if titleStyle.shadowEnabled}
								<div class="mt-2 grid grid-cols-2 gap-2">
									<label class="block">
										<span class="mb-1 block text-[10px] text-muted-foreground">Color</span>
										<input
											type="color"
											class="h-7 w-full cursor-pointer rounded-md border border-border bg-background"
											value={titleStyle.shadowColor ?? '#000000'}
											oninput={(event) =>
												updateTitleStyle({ shadowColor: event.currentTarget.value })}
											aria-label="Shadow color"
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-[10px] text-muted-foreground">Blur</span>
										<input
											type="number"
											min="0"
											max="60"
											step="1"
											class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={titleStyle.shadowBlur ?? 8}
											oninput={(event) =>
												handleTitleNumber('shadowBlur', event.currentTarget.value, 0, 60)}
											aria-label="Shadow blur"
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-[10px] text-muted-foreground">Offset X</span>
										<input
											type="number"
											min="-60"
											max="60"
											step="1"
											class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={titleStyle.shadowOffsetX ?? 0}
											oninput={(event) =>
												handleTitleNumber('shadowOffsetX', event.currentTarget.value, -60, 60)}
											aria-label="Shadow offset X"
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-[10px] text-muted-foreground">Offset Y</span>
										<input
											type="number"
											min="-60"
											max="60"
											step="1"
											class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={titleStyle.shadowOffsetY ?? 0}
											oninput={(event) =>
												handleTitleNumber('shadowOffsetY', event.currentTarget.value, -60, 60)}
											aria-label="Shadow offset Y"
										/>
									</label>
								</div>
							{/if}
						</div>
					</div>
				</section>
			{/if}

			<!-- speed control -->
			<section>
				<div class="mb-1.5 flex items-center gap-1.5">
					<Gauge class="size-3.5 text-muted-foreground" />
					<span class="text-[11px] font-semibold text-foreground">Speed</span>
				</div>
				<Select.Root type="single" value={String(currentSpeed)} onValueChange={handleSpeedChange}>
					<Select.Trigger size="sm" class="h-7 w-full text-xs">
						<span>{currentSpeed}x</span>
					</Select.Trigger>
					<Select.Content>
						{#each CLIP_SPEED_OPTIONS as speed (speed)}
							<Select.Item value={String(speed)} label={`${speed}x`} />
						{/each}
					</Select.Content>
				</Select.Root>
				{#if hasMediaAsset}
					<div class="mt-2 flex items-center justify-between">
						<div class="flex items-center gap-1.5">
							<FlipHorizontal2
								class={cn(
									'size-3.5',
									clip.reversed === true ? 'text-primary' : 'text-muted-foreground'
								)}
							/>
							<span class="text-[11px] font-semibold text-foreground">Reverse playback</span>
						</div>
						<Switch.Root
							size="sm"
							checked={clip.reversed === true}
							onCheckedChange={handleReverseToggle}
							aria-label="Toggle reverse playback"
						/>
					</div>
				{/if}
			</section>

			{#if hasMediaAsset && !isAudioClip}
				<!-- speed ramp points: the clip duration follows their integral -->
				<section>
					<div class="mb-1.5 flex items-center justify-between">
						<span class="text-[11px] font-semibold text-foreground">Speed ramp</span>
						<Button
							variant="ghost"
							size="icon-xs"
							class="size-5"
							onclick={addSpeedRampPoint}
							aria-label="Add speed ramp point at playhead"
							title="Add speed point at playhead"
						>
							<Plus class="size-3" />
						</Button>
					</div>
					{#if speedRamp.length === 0}
						<p class="text-[10px] text-muted-foreground">
							Constant {currentSpeed}x speed. Add points to ramp the speed.
						</p>
					{:else}
						<svg viewBox="0 0 100 30" class="mb-1.5 h-8 w-full rounded-sm bg-secondary" aria-hidden="true">
							<polyline
								fill="none"
								stroke="currentColor"
								stroke-width="1.5"
								class="text-primary"
								points={speedRamp
									.map((point) => {
										const x = clip.duration > 0 ? (point.time / clip.duration) * 100 : 0;
										const y =
											28 -
											((point.speed - MIN_RAMP_SPEED) / (MAX_RAMP_SPEED - MIN_RAMP_SPEED)) * 26;
										return `${x.toFixed(1)},${y.toFixed(1)}`;
									})
									.join(' ')}
							/>
						</svg>
						<div class="space-y-1">
							{#each speedRamp as point (point.id)}
								<div class="flex items-center gap-1">
									<input
										type="number"
										min="0"
										step="0.033"
										value={Number(point.time.toFixed(2))}
										class="h-6 w-14 rounded-sm border border-border bg-background px-1 text-[10px] tabular-nums"
										onchange={(event) =>
											updateSpeedRampPoint(point, {
												time: Number(event.currentTarget.value)
											})}
										aria-label="Speed ramp point time"
									/>
									<span class="text-[9px] text-muted-foreground">s</span>
									<input
										type="number"
										min={MIN_RAMP_SPEED}
										max={MAX_RAMP_SPEED}
										step="0.05"
										value={Number(point.speed.toFixed(2))}
										class="ml-auto h-6 w-14 rounded-sm border border-border bg-background px-1 text-[10px] tabular-nums"
										onchange={(event) =>
											updateSpeedRampPoint(point, {
												speed: Number(event.currentTarget.value)
											})}
										aria-label="Speed ramp point speed"
									/>
									<span class="text-[9px] text-muted-foreground">x</span>
									<button
										type="button"
										class="ml-1 text-muted-foreground hover:text-destructive"
										onclick={() => removeSpeedRampPoint(point)}
										aria-label="Remove speed ramp point"
									>
										<Trash2 class="size-3" />
									</button>
								</div>
							{/each}
						</div>
						<p class="mt-1 text-[9px] text-muted-foreground">
							Clip length and following clips follow the ramp.
						</p>
					{/if}
				</section>
			{/if}

			<!-- transition on the clip boundary -->
			{#if clip.clipTransition}
				<section>
					<div class="mb-1.5 flex items-center justify-between">
						<span class="text-[11px] font-semibold text-foreground">Transition</span>
						<button
							type="button"
							class="text-muted-foreground hover:text-destructive"
							onclick={() => onRemoveTransition(clip.id)}
							aria-label="Remove transition"
						>
							<Trash2 class="size-3" />
						</button>
					</div>
					<div class="grid grid-cols-[1fr_4rem] gap-1.5">
						<select
							class="h-7 rounded-md border border-border bg-background px-1.5 text-[11px]"
							value={clip.clipTransition.presetId}
							onchange={(event) =>
								onSetTransition(
									clip.id,
									event.currentTarget.value,
									clip.clipTransition?.duration ?? 0.5
								)}
							aria-label="Transition preset"
						>
							{#each transitionPresets as preset (preset.id)}
								<option value={preset.id}>{preset.name}</option>
							{/each}
						</select>
						<input
							type="number"
							min={MIN_TRANSITION_DURATION}
							max={MAX_TRANSITION_DURATION}
							step="0.1"
							value={Number(clip.clipTransition.duration.toFixed(2))}
							class="h-7 rounded-md border border-border bg-background px-1 text-[11px] tabular-nums"
							onchange={setTransitionDuration}
							aria-label="Transition duration"
						/>
					</div>
					<p class="mt-1 text-[9px] text-muted-foreground">
						{transitionName} · 0.2–3 s, applied over the next clip.
					</p>
				</section>
			{/if}

			<!-- applied effects with intensity -->
			{#if appliedEffects.length > 0}
				<section>
					<div class="mb-1.5 flex items-center justify-between">
						<span class="text-[11px] font-semibold text-foreground">Effects</span>
						<span class="text-[10px] text-muted-foreground">{appliedEffects.length}</span>
					</div>
					<div class="space-y-1.5">
						{#each appliedEffects as effect (effect.id)}
							<div class="rounded-sm bg-secondary px-1.5 py-1">
								<div class="flex items-center justify-between gap-1">
									<span class="truncate text-[10px] font-medium text-foreground">{effect.name}</span>
									<button
										type="button"
										class="shrink-0 text-muted-foreground hover:text-destructive"
										onclick={() => onRemoveEffect(clip.id, effect.id)}
										aria-label={`Remove ${effect.name}`}
									>
										<X class="size-3" />
									</button>
								</div>
								<div class="mt-1 flex items-center gap-1.5">
									<input
										type="range"
										min="0"
										max="100"
										step="1"
										value={effect.intensity ?? 100}
										class="h-1 flex-1 accent-primary"
										oninput={(event) =>
											onEffectIntensity(
												clip.id,
												effect.id,
												Number(event.currentTarget.value)
											)}
										aria-label={`${effect.name} intensity`}
									/>
									<span class="w-7 text-right text-[9px] text-muted-foreground tabular-nums">
										{Math.round(effect.intensity ?? 100)}%
									</span>
								</div>
							</div>
						{/each}
					</div>
				</section>
			{/if}

			{#if hasMediaAsset}
				<!-- framing (fit / fill + pan / zoom) -->
				<section>
					<div class="mb-1.5 flex items-center justify-between">
						<span class="text-[11px] font-semibold text-foreground">Framing</span>
						<span class="text-[10px] text-muted-foreground tabular-nums">
							{currentFraming.mode === 'fill' ? 'Fill' : 'Fit'}
						</span>
					</div>
					<div class="grid grid-cols-2 gap-1.5">
						<Button
							variant={currentFraming.mode === 'fit' ? 'default' : 'outline'}
							size="sm"
							onclick={() => setFramingMode('fit')}
						>
							Fit
						</Button>
						<Button
							variant={currentFraming.mode === 'fill' ? 'default' : 'outline'}
							size="sm"
							onclick={() => setFramingMode('fill')}
						>
							Fill
						</Button>
					</div>
					<div class="mt-2 space-y-2">
						<div>
							<div class="mb-1 flex justify-between text-[10px] text-muted-foreground">
								<span>Zoom</span>
								<span class="tabular-nums">{currentFraming.zoom.toFixed(2)}x</span>
							</div>
							<input
								type="range"
								min={MIN_FRAMING_ZOOM}
								max={MAX_FRAMING_ZOOM}
								step="0.01"
								value={currentFraming.zoom}
								oninput={handleFramingZoom}
								aria-label="Framing zoom"
								class="h-1 w-full cursor-pointer accent-primary"
							/>
						</div>
						<div>
							<div class="mb-1 flex justify-between text-[10px] text-muted-foreground">
								<span>Pan X</span>
								<span class="tabular-nums">{currentFraming.x.toFixed(0)}%</span>
							</div>
							<input
								type="range"
								min={-MAX_FRAMING_OFFSET}
								max={MAX_FRAMING_OFFSET}
								step="1"
								value={currentFraming.x}
								oninput={(event) => handleFramingOffset('x', event)}
								aria-label="Framing pan X"
								class="h-1 w-full cursor-pointer accent-primary"
							/>
						</div>
						<div>
							<div class="mb-1 flex justify-between text-[10px] text-muted-foreground">
								<span>Pan Y</span>
								<span class="tabular-nums">{currentFraming.y.toFixed(0)}%</span>
							</div>
							<input
								type="range"
								min={-MAX_FRAMING_OFFSET}
								max={MAX_FRAMING_OFFSET}
								step="1"
								value={currentFraming.y}
								oninput={(event) => handleFramingOffset('y', event)}
								aria-label="Framing pan Y"
								class="h-1 w-full cursor-pointer accent-primary"
							/>
						</div>
					</div>
				</section>

				<!-- auto reframe -->
				{#if canAutoReframe}
					<section>
						<div class="mb-1.5 flex items-center justify-between">
							<div class="flex items-center gap-1.5">
								<ScanEye class="size-3.5 text-muted-foreground" />
								<span class="text-[11px] font-semibold text-foreground">Auto reframe</span>
							</div>
							<Switch.Root
								checked={autoReframe?.enabled ?? false}
								onCheckedChange={handleAutoReframeToggle}
								aria-label="Auto reframe"
							/>
						</div>
						{#if autoReframe?.enabled}
							<div class="space-y-2">
								<div>
									<div class="mb-1 flex justify-between text-[10px] text-muted-foreground">
										<span>Strength</span>
										<span class="tabular-nums">{Math.round(autoReframe.strength * 100)}%</span>
									</div>
									<input
										type="range"
										min="0"
										max="1"
										step="0.05"
										value={autoReframe.strength}
										oninput={handleAutoReframeStrength}
										aria-label="Auto reframe strength"
										class="h-1 w-full cursor-pointer accent-primary"
									/>
								</div>
								{#if autoReframeProgress !== null}
									<div>
										<div class="mb-1 flex justify-between text-[10px] text-muted-foreground">
											<span>Analyzing</span>
											<span class="tabular-nums">{Math.round(autoReframeProgress * 100)}%</span>
										</div>
										<div class="h-1 w-full overflow-hidden rounded-full bg-muted">
											<div
												class="h-full bg-primary transition-[width] duration-150"
												style:width={`${Math.round(autoReframeProgress * 100)}%`}
											></div>
										</div>
									</div>
								{/if}
								<p class="text-[10px] leading-snug text-muted-foreground">
									Keeps the subject inside the crop window with pan keyframes.
								</p>
							</div>
						{/if}
					</section>
				{/if}

				<!-- regional privacy mask -->
				<section>
					<div class="mb-1.5 flex items-center justify-between">
						<div class="flex items-center gap-1.5">
							<SquareDashed class="size-3.5 text-muted-foreground" />
							<span class="text-[11px] font-semibold text-foreground">Region mask</span>
						</div>
						<Switch.Root
							checked={Boolean(regionMask)}
							onCheckedChange={handleToggleMask}
							aria-label="Region mask"
						/>
					</div>
					{#if regionMask}
						<div class="space-y-2">
							<div class="grid grid-cols-2 gap-1.5">
								<Button
									variant={regionMask.shape === 'rect' ? 'default' : 'outline'}
									size="sm"
									onclick={() => handleMaskPatch({ shape: 'rect' })}
								>
									Rect
								</Button>
								<Button
									variant={regionMask.shape === 'ellipse' ? 'default' : 'outline'}
									size="sm"
									onclick={() => handleMaskPatch({ shape: 'ellipse' })}
								>
									Ellipse
								</Button>
							</div>
							<div>
								<span class="mb-1 block text-[10px] text-muted-foreground">Mode</span>
								<Select.Root
									type="single"
									value={regionMask.mode}
									onValueChange={(value: string) => {
										if (value) handleMaskPatch({ mode: value as ClipRegionMaskMode });
								}}
								>
									<Select.Trigger class="w-full" aria-label="Mask mode" />
									<Select.Content>
										<Select.Item value="blur">Blur</Select.Item>
										<Select.Item value="pixelate">Pixelate</Select.Item>
										<Select.Item value="solid">Solid</Select.Item>
									</Select.Content>
								</Select.Root>
							</div>
							{#if regionMask.mode === 'solid'}
								<div class="flex items-center justify-between text-[10px] text-muted-foreground">
									<span>Color</span>
									<input
										type="color"
										value={regionMask.color}
										oninput={handleMaskColor}
										aria-label="Mask color"
										class="h-6 w-10 cursor-pointer rounded border border-border bg-transparent"
									/>
								</div>
							{:else}
								<div>
									<div class="mb-1 flex justify-between text-[10px] text-muted-foreground">
										<span>{regionMask.mode === 'blur' ? 'Blur' : 'Block'}</span>
										<span class="tabular-nums">{Math.round(regionMask.blurAmount)}px</span>
									</div>
									<input
										type="range"
										min="1"
										max={MAX_REGION_MASK_BLUR}
										step="1"
										value={regionMask.blurAmount}
										oninput={handleMaskBlur}
										aria-label="Mask blur amount"
										class="h-1 w-full cursor-pointer accent-primary"
									/>
								</div>
							{/if}
							<div>
								<div class="mb-1 flex justify-between text-[10px] text-muted-foreground">
									<span>Feather</span>
									<span class="tabular-nums">{Math.round(regionMask.feather * 100)}%</span>
								</div>
								<input
									type="range"
									min="0"
									max="1"
									step="0.01"
									value={regionMask.feather}
									oninput={(event) => handleMaskUnit('feather', event)}
									aria-label="Mask feather"
									class="h-1 w-full cursor-pointer accent-primary"
								/>
							</div>
							<label class="flex items-center justify-between text-[10px] text-muted-foreground">
								<span>Invert</span>
								<Switch.Root
									checked={regionMask.invert}
									onCheckedChange={(checked) => handleMaskPatch({ invert: Boolean(checked) })}
									aria-label="Invert mask"
								/>
							</label>
							<label class="flex items-center justify-between text-[10px] text-muted-foreground">
								<span>Follow subject</span>
								<Switch.Root
									checked={regionMask.follow}
									onCheckedChange={(checked) => handleMaskFollowToggle(Boolean(checked))}
									aria-label="Follow subject"
								/>
							</label>
							{#if maskFollowProgress !== null}
								<div>
									<div class="mb-1 flex justify-between text-[10px] text-muted-foreground">
										<span>Tracking</span>
										<span class="tabular-nums">{Math.round(maskFollowProgress * 100)}%</span>
									</div>
									<div class="h-1 w-full overflow-hidden rounded-full bg-muted">
										<div
											class="h-full bg-primary transition-[width] duration-150"
											style:width={`${Math.round(maskFollowProgress * 100)}%`}
										></div>
									</div>
								</div>
							{/if}
							<p class="text-[10px] leading-snug text-muted-foreground">
								Drag the box on the preview to move it, corners to resize.
							</p>
						</div>
					{/if}
				</section>

				<!-- volume control -->
				<section data-audio-volume>
					<div class="mb-1.5 flex items-center justify-between gap-2">
						<div class="flex min-w-0 items-center gap-1.5">
							<Volume2 class="size-3.5 shrink-0 text-muted-foreground" />
							<span class="text-[11px] font-semibold text-foreground">Volume</span>
						</div>
						<div class="flex shrink-0 items-center gap-1">
							<span
								class="text-[10px] tabular-nums text-muted-foreground"
								data-audio-volume-db
								>{currentVolumeDb.toFixed(1)} dB</span
							>
							<button
								type="button"
								class={cn(
									'rounded-md px-1.5 py-0.5 text-[10px] transition-colors',
									currentVolumeDb === 0
										? 'text-muted-foreground/50'
										: 'text-primary hover:bg-muted'
								)}
								disabled={currentVolumeDb === 0}
								onclick={handleVolumeReset}
								title="Reset volume to 0 dB"
								data-audio-volume-reset>Reset</button
							>
						</div>
					</div>
					<input
						type="range"
						min={VOLUME_DB_MIN}
						max={VOLUME_DB_MAX}
						step="0.5"
						value={currentVolumeDb}
						oninput={handleVolumeDbChange}
						class="h-1 w-full cursor-pointer accent-primary"
						data-audio-volume-slider
						aria-label="Clip volume in decibels"
					/>
					<button
						type="button"
						class={cn(
							'mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors',
							currentMuted
								? 'border-primary/40 bg-primary/10 text-primary'
								: 'border-border text-muted-foreground hover:bg-muted'
						)}
						onclick={handleAudioMuteToggle}
						aria-pressed={currentMuted}
						data-audio-mute-toggle
					>
						{currentMuted ? 'Muted' : 'Mute'}
					</button>
					{#if canNormalizeAudio && clip}
						<Button
							variant="outline"
							size="sm"
							class="mt-2 w-full"
							onclick={() => onNormalizeAudio(clip.id)}
							disabled={normalizing}
						>
							<AudioWaveform class="size-3.5" />
							{normalizing ? 'Analyzing loudness…' : 'Normalize audio'}
						</Button>
					{/if}
				</section>

				<!-- audio fade -->
				<section>
					<div class="mb-1.5 flex items-center gap-1.5">
						<span class="text-[11px] font-semibold text-foreground">Audio Fade</span>
					</div>
					<div class="space-y-2">
						<div>
							<div class="mb-1 flex justify-between text-[10px] text-muted-foreground">
								<span>Fade In</span>
								<span class="tabular-nums">{currentFadeIn.toFixed(1)}s</span>
							</div>
							<input
								type="range"
								min="0"
								max={MAX_FADE_DURATION}
								step="0.1"
								value={currentFadeIn}
								oninput={handleFadeInChange}
								class="h-1 w-full cursor-pointer accent-primary"
							/>
						</div>
						<div>
							<div class="mb-1 flex justify-between text-[10px] text-muted-foreground">
								<span>Fade Out</span>
								<span class="tabular-nums">{currentFadeOut.toFixed(1)}s</span>
							</div>
							<input
								type="range"
								min="0"
								max={MAX_FADE_DURATION}
								step="0.1"
								value={currentFadeOut}
								oninput={handleFadeOutChange}
								class="h-1 w-full cursor-pointer accent-primary"
							/>
						</div>
					</div>
				</section>

				<!-- auto-ducking -->
				<section>
					<div class="mb-1.5 flex items-center justify-between">
						<div class="flex items-center gap-1.5">
							<Mic
								class={cn(
									'size-3.5',
									isDuckSource(clip) ? 'text-primary' : 'text-muted-foreground'
								)}
							/>
							<span class="text-[11px] font-semibold text-foreground">Auto-ducking</span>
						</div>
						<Switch.Root
							size="sm"
							checked={isDuckSource(clip)}
							onCheckedChange={handleDuckSourceToggle}
							aria-label="Toggle auto-ducking"
						/>
					</div>
					{#if isDuckSource(clip)}
						<div>
							<div class="mb-1 flex justify-between text-[10px] text-muted-foreground">
								<span>Duck amount</span>
								<span class="tabular-nums">{currentDuckAmountDb.toFixed(1)} dB</span>
							</div>
							<input
								type="range"
								min={DUCKING_MIN_DB}
								max={DUCKING_MAX_DB}
								step="0.5"
								value={currentDuckAmountDb}
								oninput={handleDuckAmountChange}
								class="h-1 w-full cursor-pointer accent-primary"
							/>
						</div>
					{/if}
				</section>
			{/if}

			<section>
				<div class="mb-1.5 flex items-center gap-1.5">
					<span class="text-[11px] font-semibold text-foreground">Transform</span>
				</div>
				<div class="grid grid-cols-2 gap-2">
					<label class="space-y-1 text-[10px] text-muted-foreground">
						<span>Position X</span>
						<input
							type="number"
							min="-50"
							max="150"
							step="0.1"
							value={currentVisualTransform.x}
							oninput={(event) => handleVisualChange('x', event)}
							class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground tabular-nums"
						/>
					</label>
					<label class="space-y-1 text-[10px] text-muted-foreground">
						<span>Position Y</span>
						<input
							type="number"
							min="-50"
							max="150"
							step="0.1"
							value={currentVisualTransform.y}
							oninput={(event) => handleVisualChange('y', event)}
							class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground tabular-nums"
						/>
					</label>
					<label class="col-span-2 space-y-1 text-[10px] text-muted-foreground">
						<span>Scale</span>
						<input
							type="number"
							min="0.1"
							max="4"
							step="0.01"
							value={currentVisualTransform.scale}
							oninput={(event) => handleVisualChange('scale', event)}
							class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground tabular-nums"
						/>
					</label>
					<label class="col-span-2 space-y-1 text-[10px] text-muted-foreground">
						<span>Rotation (°)</span>
						<input
							type="number"
							min="-360"
							max="360"
							step="1"
							value={currentVisualTransform.rotation}
							oninput={(event) => handleVisualChange('rotation', event)}
							class="h-7 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground tabular-nums"
						/>
					</label>
				</div>

				<div class="mt-2.5 space-y-2">
					<label class="block space-y-1 text-[10px] text-muted-foreground">
						<span>Blend mode</span>
						<Select.Root
							type="single"
							value={currentBlendMode}
							onValueChange={handleBlendModeChange}
						>
							<Select.Trigger size="sm" class="h-7 w-full text-xs">
								<span>{currentBlendMode}</span>
							</Select.Trigger>
							<Select.Content>
								{#each BLEND_MODES as mode (mode)}
									<Select.Item value={mode} label={mode} />
								{/each}
							</Select.Content>
						</Select.Root>
					</label>

					<div>
						<div class="mb-1 flex items-center justify-between">
							<span class="text-[10px] text-muted-foreground">Mask</span>
							{#if currentMask}
								<button
									class="text-[10px] text-muted-foreground transition-colors hover:text-destructive"
									onclick={handleMaskRemove}
								>
									Remove mask
								</button>
							{/if}
						</div>
						<Select.Root
							type="single"
							value={currentMask ? currentMask.type : 'none'}
							onValueChange={handleMaskTypeChange}
						>
							<Select.Trigger size="sm" class="h-7 w-full text-xs">
								<span>{currentMask ? currentMask.type : 'none'}</span>
							</Select.Trigger>
							<Select.Content>
								<Select.Item value="none" label="None" />
								<Select.Item value="rect" label="Rectangle" />
								<Select.Item value="ellipse" label="Ellipse" />
								<Select.Item value="polygon" label="Polygon" />
							</Select.Content>
						</Select.Root>
					</div>
				</div>
			</section>

			<!-- opacity control -->
			<section>
				<div class="mb-1.5 flex items-center justify-between">
					<div class="flex items-center gap-1.5">
						<Droplet class="size-3.5 text-muted-foreground" />
						<span class="text-[11px] font-semibold text-foreground">Opacity</span>
					</div>
					<span class="text-[10px] text-muted-foreground tabular-nums">
						{Math.round(currentOpacity * 100)}%
					</span>
				</div>
				<input
					type="range"
					min="0"
					max="1"
					step="0.01"
					value={currentOpacity}
					oninput={handleOpacityChange}
					class="h-1 w-full cursor-pointer accent-primary"
				/>
			</section>

			<!-- color correction -->
			<section>
				<div class="mb-1.5 flex items-center justify-between">
					<div class="flex items-center gap-1.5">
						<Palette class="size-3.5 text-muted-foreground" />
						<span class="text-[11px] font-semibold text-foreground">Color</span>
					</div>
					<div class="flex items-center gap-2">
						<button
							class="text-[10px] text-muted-foreground transition-colors hover:text-foreground"
							onclick={handleCopyColor}
							aria-label="Copy color"
							>Copy</button
						>
						<button
							class="text-[10px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
							onclick={handlePasteColor}
							disabled={!colorClipboard}
							aria-label="Paste color"
							>Paste</button
						>
						<button
							class="text-[10px] text-muted-foreground transition-colors hover:text-foreground"
							onclick={resetColorAdjust}
							aria-label="Reset all color"
							>Reset all</button
						>
					</div>
				</div>
				<div class="mb-2 flex flex-wrap gap-1.5">
					{#each COLOR_PRESETS as preset (preset.name)}
						<button
							class={cn(
								'rounded-full border px-2 py-0.5 text-[10px] transition-colors',
								isPresetActive(preset.values)
									? 'border-primary bg-primary/10 text-primary'
									: 'border-border text-muted-foreground hover:text-foreground'
							)}
							onclick={() => handleColorPreset(preset.values)}
							aria-pressed={isPresetActive(preset.values)}
						>
							{preset.name}
						</button>
					{/each}
				</div>
				<div class="space-y-2">
					{#each COLOR_SLIDERS as [key, label, min, max] (key)}
						<div>
							<div class="mb-1 flex items-center justify-between text-[10px] text-muted-foreground">
								<span>{label}</span>
								<span class="flex items-center gap-1.5">
									<span class="tabular-nums">
										{currentColorAdjust[key] > 0 ? '+' : ''}{currentColorAdjust[key]}
									</span>
									<button
										class="text-muted-foreground transition-colors hover:text-foreground"
										onclick={() => handleColorSliderReset(key)}
										aria-label={`Reset ${label}`}
										>↺</button
									>
								</span>
							</div>
							<input
								type="range"
								{min}
								{max}
								step="1"
								value={currentColorAdjust[key]}
								aria-label={`${label} slider`}
								oninput={(e) => handleColorAdjustChange(key, e)}
								class="h-1 w-full cursor-pointer accent-primary"
							/>
						</div>
					{/each}
				</div>
			</section>

			<!-- chroma key -->
			{#if hasMediaAsset && !isAudioClip && !clip.textStyle && !clip.sticker}
				<section>
					<div class="mb-1.5 flex items-center justify-between">
						<div class="flex items-center gap-1.5">
							<Wand2
								class={cn('size-3.5', chromaEnabled ? 'text-primary' : 'text-muted-foreground')}
							/>
							<span class="text-[11px] font-semibold text-foreground">Chroma Key</span>
						</div>
						<div class="flex items-center gap-1.5">
							{#if clip.chromaKey}
								<button
									class="text-[10px] text-muted-foreground transition-colors hover:text-foreground"
									onclick={handleResetChromaKey}
								>
									Remove
								</button>
							{/if}
							<Switch.Root
								size="sm"
								checked={chromaEnabled}
								onCheckedChange={handleChromaKeyToggle}
								aria-label="Toggle chroma key"
							/>
						</div>
					</div>
					{#if chromaState}
						<div class="space-y-2">
							<div class="mb-1 flex items-center justify-between text-[10px] text-muted-foreground">
								<span>Key Color</span>
								<span class="flex items-center gap-1.5">
									<input
										type="color"
										value={chromaState.keyColor}
										onchange={handleChromaKeyColorChange}
										class="size-4 cursor-pointer border-0 bg-transparent p-0"
										aria-label="Chroma key color"
									/>
									<span class="tabular-nums">{chromaState.keyColor.toUpperCase()}</span>
								</span>
							</div>
							<div class="mb-1 flex gap-1.5">
								{#each CHROMA_SWATCHES as swatch (swatch)}
									<button
										class={cn(
											'size-4 rounded-full border',
											chromaState.keyColor === swatch ? 'border-foreground' : 'border-border'
										)}
										style={`background:${swatch}`}
										onclick={() => handleChromaSwatch(swatch)}
										aria-label={`Chroma key swatch ${swatch}`}
									></button>
								{/each}
							</div>
							{#each chromaSliderRows as row (row.key)}
								{@const rawValue =
									row.key === 'spillSuppression' ? chromaState.spill : chromaState[row.key]}
								<div>
									<div class="mb-1 flex justify-between text-[10px] text-muted-foreground">
										<span>{row.label}</span>
										<span class="tabular-nums">{Math.round(rawValue)}%</span>
									</div>
									<input
										type="range"
										min="0"
										max="100"
										step="1"
										value={rawValue}
										oninput={(event) => handleChromaSliderChange(row.key, event)}
										class="h-1 w-full cursor-pointer accent-primary"
									/>
								</div>
							{/each}
						</div>
					{/if}
				</section>
			{/if}

			<!-- color grading -->
			{#if !isAudioClip}
				<GradingPanel
					grade={clip.colorGrade}
					{allowLut}
					onGradeChange={handleGradeChange}
					{matchSources}
					{onMatchColor}
					{matching}
					onAutoLevels={clip?.assetId ? onAutoLevels : undefined}
					{autoLeveling}
					onLutPreview={clip?.assetId ? onLutPreview : undefined}
				/>
			{/if}

			<!-- keyframes -->
			<section>
				<div class="mb-1.5 flex items-center justify-between gap-1.5">
					<div class="flex items-center gap-1.5">
						<Diamond class="size-3.5 text-muted-foreground" />
						<span class="text-[11px] font-semibold text-foreground">Keyframes</span>
					</div>
					<div class="flex items-center gap-0.5">
						<Button
							variant="ghost"
							size="icon-xs"
							class="size-5 shrink-0"
							onclick={handleAddKeyframe}
							aria-label={`Set keyframe at ${clipTime.toFixed(2)} seconds`}
							title={`Set keyframe at ${clipTime.toFixed(2)}s`}
						>
							<Diamond class={hasKeyframeAtCurrentTime() ? 'size-3 fill-current' : 'size-3'} />
						</Button>
						{#if hasKeyframeAtCurrentTime()}
							<Button
								variant="ghost"
								size="icon-xs"
								class="size-5 shrink-0 text-muted-foreground hover:text-destructive"
								onclick={() => handleRemoveKeyframe(clipTime)}
								aria-label="Remove keyframes at playhead"
							>
								<Trash2 class="size-3" />
							</Button>
						{/if}
					</div>
				</div>
				<div class="space-y-1">
					{#if keyframeRows.length === 0}
						<p class="text-[10px] text-muted-foreground">
							No animation yet. Set a keyframe at the playhead to animate position, scale or
							opacity.
						</p>
					{/if}
					{#each keyframeRows as keyframe (keyframe.id)}
						<div class="flex items-center gap-1 rounded-sm bg-secondary px-1.5 py-1">
							<GripHorizontal class="size-3 shrink-0 text-muted-foreground" />
							<span class="w-16 shrink-0 truncate text-[10px] text-muted-foreground capitalize">
								{keyframe.property}
							</span>
							<input
								type="number"
								min="0"
								step="0.033"
								value={Number(keyframe.time.toFixed(2))}
								class="h-5 w-12 rounded-sm border border-border bg-background px-1 text-[10px] tabular-nums"
								onchange={(event) => updateKeyframeValue(keyframe, 'time', event.currentTarget.value)}
								aria-label={`${keyframe.property} keyframe time`}
							/>
							<input
								type="number"
								step="0.1"
								value={Number(keyframe.value.toFixed(2))}
								class="ml-auto h-5 w-14 rounded-sm border border-border bg-background px-1 text-[10px] tabular-nums"
								onchange={(event) => updateKeyframeValue(keyframe, 'value', event.currentTarget.value)}
								aria-label={`${keyframe.property} keyframe value`}
							/>
							<select
								class="h-5 shrink-0 rounded-sm border border-border bg-background px-0.5 text-[10px]"
								value={keyframe.easing}
								onchange={(event) =>
									updateKeyframeEasing(
										keyframe,
										event.currentTarget.value as KeyframeEasing
									)}
								aria-label={`${keyframe.property} keyframe easing`}
								disabled={keyframe.easing === 'bezier'}
							>
								<option value="linear">linear</option>
								<option value="ease-in">ease-in</option>
								<option value="ease-out">ease-out</option>
								<option value="ease-in-out">ease-in-out</option>
								{#if keyframe.easing === 'bezier'}
									<option value="bezier">bezier</option>
								{/if}
							</select>
							<button
								class="shrink-0 text-muted-foreground transition-colors hover:text-destructive"
								onclick={() =>
									onPropertyChange(clip.id, (currentClip) => ({
									...currentClip,
									keyframes: currentClip.keyframes?.filter(
										(candidate) => candidate.id !== keyframe.id
									)
								}))}
								aria-label="Remove keyframe"
							>
								<Trash2 class="size-3" />
							</button>
						</div>
					{/each}
				</div>
			</section>
		</div>
	</div>
{:else}
	<div
		class="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-muted-foreground"
	>
		<Diamond class="size-6 opacity-30" />
		<span class="text-[11px]">Select a clip to edit its properties</span>
	</div>
{/if}
