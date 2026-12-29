<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import { Button } from '$lib/components/ui/button';
	import SpeedCurveEditor from './SpeedCurveEditor.svelte';
	import KeyframeEditorDialog from './KeyframeEditorDialog.svelte';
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
		type BezierControlPoints,
		type BlendMode,
		type Clip,
		type ClipMask,
		type ClipRegionMask,
		type ClipRegionMaskMode,
		type ClipRegionMaskShape,
		type ChromaKey,
		type ColorAdjust,
		type KeyframeEasing,
		type KeyframeProperty,
		type VisualTransform,
		dbToGain,
		gainToDb,
		roundDb,
		VOLUME_DB_MAX,
		VOLUME_DB_MIN
	} from '$lib/editor/timeline';
	import { getClipSpeedCurve, type SpeedCurvePoint } from '$lib/editor/speed-ramp';
	import {
		getConstantClipSpeed,
		isSpeedPresetActive,
		QUICK_SPEED_PRESETS
	} from '$lib/editor/speed-presets';
	import {
		CLIP_COLOR_LABEL_KEYS,
		CLIP_COLOR_PALETTE,
		getClipColorLabel,
		type ClipColorOptionId
	} from '$lib/editor/clip-color-label';
	import {
		DEFAULT_CLIP_FRAMING,
		MAX_FRAMING_OFFSET,
		MAX_FRAMING_ZOOM,
		MIN_FRAMING_ZOOM,
		getClipFraming
	} from '$lib/editor/framing';
	import {
		DEFAULT_CLIP_VISUAL_STYLE,
		MAX_CLIP_BORDER_WIDTH,
		MAX_CLIP_CORNER_RADIUS,
		MAX_CLIP_SHADOW_BLUR,
		MAX_CLIP_SHADOW_OFFSET,
		normalizeClipVisualStyle,
		type ClipVisualStyle
	} from '$lib/editor/clip-style';
	import {
		CLIP_STYLE_PRESETS,
		getActiveClipStylePresetId,
		type ClipStylePresetId
	} from '$lib/editor/clip-style-presets';
	import {
		clampChromaSimilarity,
		clampChromaSmoothness,
		clampChromaSpill,
		DEFAULT_CHROMA_KEY,
		isChromaKeyActive
	} from '$lib/chroma';
	import { cloneColorGrade, DEFAULT_COLOR_GRADE, type ColorGrade } from '$lib/grading';
	import {
		CLIP_STYLE_GROUPS,
		DEFAULT_CLIP_STYLE_GROUPS,
		type ClipStyleGroup,
		type ClipStyleGroupSelection
	} from '$lib/editor/style-package';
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
	import { getRecommendedLayoutPresets, type LayoutPresetId } from '$lib/editor/layouts';
	import { sound } from '$lib/sound';
	import { cn } from '$lib/utils';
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
	import { MAX_SCENE_THRESHOLD, MIN_SCENE_THRESHOLD } from '$lib/editor/scenes';
	import { t } from '$lib/i18n/index.svelte';
import type { MessageKey } from '$lib/i18n/en';

	type Props = {
		selectedClipIds?: string[];
		selectedVisualClipCount?: number;
		projectAspectRatio?: { width: number; height: number };
		onApplyLayout?: (presetId: LayoutPresetId) => void;
		clip: Clip | null;
		isAudioClip?: boolean;
		clipTime: number;
		onPropertyChange: (clipId: string, updater: (clip: Clip) => Clip) => void;
		onClipStyleChange?: (clipId: string, updater: (clip: Clip) => Clip) => void;
		onApplyClipStylePreset?: (presetId: ClipStylePresetId) => void;
		onVisualUpdate?: (clipId: string, update: { transform?: VisualTransform }) => void;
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
			update: {
				time?: number;
				value?: number;
				easing?: KeyframeEasing;
				bezier?: BezierControlPoints;
			}
		) => void;
		onSpeedCurveChange?: (clipId: string, points: SpeedCurvePoint[]) => void;
		onApplySpeedPreset?: (speed: number) => void;
		onApplyClipColorLabel?: (colorLabel: ClipColorOptionId) => void;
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
		// rhythm and beat detection
		beatBpm?: number | null;
		beatCount?: number;
		detectingBeats?: boolean;
		onDetectBeats?: () => void;
		onAddBeatMarkers?: () => void;
		onSplitAtBeats?: () => void;
		// scene change detection
		canDetectScenes?: boolean;
		sceneThreshold?: number;
		detectingScenes?: boolean;
		sceneProgress?: number | null;
		sceneCutCount?: number;
		onSceneThresholdChange?: (value: number) => void;
		onDetectScenes?: () => void;
		onCancelSceneDetection?: () => void;
		onConfirmSceneSplits?: () => void;
		onClearScenePreview?: () => void;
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
		onColorPaste?: (count: number) => void;
		hasStyleClipboard?: boolean;
		stylePasteGroups?: ClipStyleGroupSelection;
		onCopyProperties?: (clipId: string) => void;
		onPasteProperties?: () => void;
		onStylePasteGroupChange?: (group: ClipStyleGroup, enabled: boolean) => void;
	};

	let {
		selectedClipIds = [] as string[],
		selectedVisualClipCount = 0,
		projectAspectRatio = { width: 16, height: 9 },
		onApplyLayout = () => {},
		clip,
		isAudioClip = false,
		clipTime,
		onPropertyChange,
		onClipStyleChange,
		onApplyClipStylePreset = () => {},
		onVisualUpdate = () => {},
		onToggleReverse = () => {},
		onAddKeyframe,
		onAddKeyframes,
		onRemoveKeyframesAtTime,
		onUpdateKeyframe = () => {},
		onSpeedCurveChange = () => {},
		onApplySpeedPreset = () => {},
		onApplyClipColorLabel = () => {},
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
		onColorPaste = () => {},
		hasStyleClipboard = false,
		stylePasteGroups = { ...DEFAULT_CLIP_STYLE_GROUPS },
		onCopyProperties = () => {},
		onPasteProperties = () => {},
		onStylePasteGroupChange = () => {},
		onNormalizeAudio = () => {},
		silenceThresholdDb = -40,
		silenceMinDuration = 0.5,
		detectingSilence = false,
		onSilenceThresholdChange = () => {},
		onSilenceMinDurationChange = () => {},
		onCutSilence = () => {},
		beatBpm = null,
		beatCount = 0,
		detectingBeats = false,
		onDetectBeats = () => {},
		onAddBeatMarkers = () => {},
		onSplitAtBeats = () => {},
		canDetectScenes = false,
		sceneThreshold = 0.32,
		detectingScenes = false,
		sceneProgress = null,
		sceneCutCount = 0,
		onSceneThresholdChange = () => {},
		onDetectScenes = () => {},
		onCancelSceneDetection = () => {},
		onConfirmSceneSplits = () => {},
		onClearScenePreview = () => {}
	}: Props = $props();

	const MAX_FADE_DURATION = 5;
	const STYLE_GROUP_LABELS: Record<ClipStyleGroup, MessageKey> = {
		effects: 'effects',
		grading: 'advancedColorGrading',
		transform: 'transform',
		chromaMask: 'chromaKeyAndMask',
		audio: 'audioProperties'
	};
	let keyframeEditorOpen = $state(false);
	let pasteGroupsOpen = $state(true);
	const hasEnabledPasteGroup = $derived(
		CLIP_STYLE_GROUPS.some((group) => stylePasteGroups[group])
	);

	function handleCopyProperties() {
		if (!clip) return;
		sound.select();
		onCopyProperties(clip.id);
	}

	function handlePasteProperties() {
		if (!clip || !hasStyleClipboard || !hasEnabledPasteGroup) return;
		sound.select();
		onPasteProperties();
	}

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
		onApplySpeedPreset(speed);
	}

	function handleSpeedPreset(speed: number) {
		if (!clip) return;
		sound.select();
		onApplySpeedPreset(speed);
	}

	function handleClipColorLabel(colorLabel: ClipColorOptionId) {
		if (!clip) return;
		sound.select();
		onApplyClipColorLabel(colorLabel);
	}

	const activeClipColorLabel = $derived(clip ? getClipColorLabel(clip) : 'none');
	const speedCurve = $derived<SpeedCurvePoint[]>(clip ? getClipSpeedCurve(clip) : []);
	const activePresetSpeed = $derived(clip ? getConstantClipSpeed(clip) : null);
	const keyframeCount = $derived(clip?.keyframes?.length ?? 0);
	const animatedPropertyCount = $derived(
		new Set((clip?.keyframes ?? []).map((keyframe) => keyframe.property)).size
	);

	function handleSpeedCurveChange(points: SpeedCurvePoint[]) {
		if (!clip) return;
		onSpeedCurveChange(clip.id, points);
	}

	const transitionPresets = $derived(
		EFFECT_PRESETS.filter((preset) => preset.kind === 'clip-transitions')
	);
	const transitionName = $derived(
		clip?.clipTransition ? t(getEffectPreset(clip.clipTransition.presetId)?.name ?? 'none') : ''
	);
	const appliedEffects = $derived(
		(clip?.effects ?? []).flatMap((effect) => {
			const preset = getEffectPreset(effect.presetId);
			return preset ? [{ ...effect, name: t(preset.name) }] : [];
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
				flipX: currentClip.visualTransform?.flipX ?? false,
				flipY: currentClip.visualTransform?.flipY ?? false,
				blendMode: currentClip.visualTransform?.blendMode ?? 'normal',
				mask: currentClip.visualTransform?.mask,
				[property]: safeValue
			}
		}));
	}

	function handleFlipToggle(axis: 'flipX' | 'flipY') {
		if (!clip) return;
		const next = !(currentVisualTransform[axis] === true);
		if (next) sound.toggleOn();
		if (!next) sound.toggleOff();
		onVisualUpdate(clip.id, {
			transform: {
				...currentVisualTransform,
				[axis]: next
			}
		});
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
				flipX: currentClip.visualTransform?.flipX ?? false,
				flipY: currentClip.visualTransform?.flipY ?? false,
				blendMode: value as BlendMode,
				mask: currentClip.visualTransform?.mask
			}
		}));
	}

	const visualStyle = $derived(
		normalizeClipVisualStyle(clip?.visualStyle ?? DEFAULT_CLIP_VISUAL_STYLE)
	);
	const activeStylePreset = $derived(getActiveClipStylePresetId(visualStyle));

	function handleClipStylePreset(presetId: ClipStylePresetId) {
		if (!clip) return;
		sound.select();
		onApplyClipStylePreset(presetId);
	}

	function updateClipVisualStyle(updater: (style: ClipVisualStyle) => ClipVisualStyle) {
		if (!clip) return;
		const change = onClipStyleChange ?? onPropertyChange;
		change(clip.id, (currentClip) => ({
			...currentClip,
			visualStyle: normalizeClipVisualStyle(
				updater(normalizeClipVisualStyle(currentClip.visualStyle ?? DEFAULT_CLIP_VISUAL_STYLE))
			)
		}));
	}

	function handleBorderToggle(enabled: boolean) {
		if (!clip) return;
		sound.select();
		updateClipVisualStyle((style) => ({
			...style,
			border: { ...style.border, enabled }
		}));
	}

	function handleBorderColor(event: Event) {
		const value = (event.currentTarget as HTMLInputElement).value;
		if (!/^#[0-9a-f]{6}$/i.test(value)) return;
		updateClipVisualStyle((style) => ({
			...style,
			border: { ...style.border, color: value.toLowerCase() }
		}));
	}

	function handleBorderWidth(event: Event) {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		updateClipVisualStyle((style) => ({
			...style,
			border: { ...style.border, width: value }
		}));
	}

	function handleCornerRadiusChange(event: Event) {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		updateClipVisualStyle((style) => ({ ...style, cornerRadius: value }));
	}

	function handleShadowToggle(enabled: boolean) {
		if (!clip) return;
		sound.select();
		updateClipVisualStyle((style) => ({
			...style,
			shadow: { ...style.shadow, enabled }
		}));
	}

	function handleShadowColor(event: Event) {
		const value = (event.currentTarget as HTMLInputElement).value;
		if (!/^#[0-9a-f]{6}$/i.test(value)) return;
		updateClipVisualStyle((style) => ({
			...style,
			shadow: { ...style.shadow, color: value.toLowerCase() }
		}));
	}

	function handleShadowNumber(
		key: 'blur' | 'offsetX' | 'offsetY' | 'opacity',
		event: Event
	) {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		updateClipVisualStyle((style) => ({
			...style,
			shadow: { ...style.shadow, [key]: value }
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
					flipX: currentClip.visualTransform?.flipX ?? false,
					flipY: currentClip.visualTransform?.flipY ?? false,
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

	// label is a message key, resolved at render time so the panel follows the language
	const COLOR_SLIDERS = [
		['brightness', 'brightness', -100, 100],
		['contrast', 'contrast', -100, 100],
		['saturation', 'saturation', -100, 100],
		['temperature', 'temperature', -100, 100],
		['hue', 'hue', -180, 180]
	] as const;

	// presets only write the four simple sliders, so the user can adjust after tapping
	const COLOR_PRESETS: { name: MessageKey; values: Partial<ColorAdjust> }[] = [
		{ name: 'none', values: {} },
		{ name: 'warm', values: { temperature: 45, saturation: 12 } },
		{ name: 'cool', values: { temperature: -45, saturation: 12 } },
		{ name: 'mono', values: { saturation: -100, contrast: 12 } },
		{ name: 'vivid', values: { saturation: 45, contrast: 18 } }
	];

	const CHROMA_SWATCHES = ['#00ff00', '#00b3ff', '#1414ff', '#ff00ff', '#ffffff'];

	let colorClipboard = $state<{
		colorAdjust: ColorAdjust;
		colorGrade?: ColorGrade;
		chromaKey?: ChromaKey;
	} | null>(null);

	// copy/paste applies to the whole timeline selection, across tracks
	function getColorTargets(): string[] {
		const ids = (selectedClipIds ?? []).filter(Boolean);
		if (ids.length > 0) return [...new Set(ids)];
		return clip ? [clip.id] : [];
	}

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
			colorGrade: cloneColorGrade(clip.colorGrade ?? DEFAULT_COLOR_GRADE),
			chromaKey: clip.chromaKey ? { ...clip.chromaKey } : undefined
		};
	}

	function handlePasteColor() {
		if (!colorClipboard) return;
		const targets = getColorTargets();
		if (targets.length === 0) return;
		sound.select();
		const source = colorClipboard;
		for (const clipId of targets) {
			onPropertyChange(clipId, (c) => ({
				...c,
				colorAdjust: { ...source.colorAdjust },
				colorGrade: source.colorGrade
					? cloneColorGrade(source.colorGrade)
					: cloneColorGrade(DEFAULT_COLOR_GRADE),
				chromaKey: source.chromaKey ? { ...source.chromaKey } : undefined
			}));
		}
		onColorPaste(targets.length);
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
					transform: {
						x: 50,
						y: 50,
						scale: 1,
						rotation: 0,
						flipX: false,
						flipY: false,
						blendMode: 'normal' as BlendMode
					},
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
	const layoutClipCount = $derived(
		selectedVisualClipCount > 0 ? selectedVisualClipCount : clip && !isAudioClip ? 1 : 0
	);
	const layoutPresets = $derived(getRecommendedLayoutPresets(projectAspectRatio, layoutClipCount));
	const layoutThumbnailFrame = $derived.by(() => {
		const width = projectAspectRatio.width > 0 ? projectAspectRatio.width : 16;
		const height = projectAspectRatio.height > 0 ? projectAspectRatio.height : 9;
		const ratio = width / height;
		if (ratio >= 1) return { width: 28, height: Math.max(8, Math.round(28 / ratio)) };
		return { width: Math.max(8, Math.round(18 * ratio)), height: 18 };
	});

	function handleApplyLayout(presetId: LayoutPresetId) {
		if (layoutClipCount < 1) return;
		sound.select();
		onApplyLayout(presetId);
	}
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
		<div class="border-b border-border px-4 py-3">
			<div class="min-w-0 truncate text-[13px] font-medium text-foreground">{clip.name}</div>
			<div class="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
				<span>{clip.duration.toFixed(1)}s</span>
				{#if clip.groupId}
					<span class="text-primary">- Grouped</span>
				{/if}
				{#if linked}
					<span class="flex items-center gap-1 font-medium text-primary">
						<span class="inline-block size-2.5 rounded-full border border-primary/60 bg-primary/15"
						></span>
						{t('linkedAV')}
					</span>
					<button
						type="button"
						onclick={onUnlink}
						class="rounded-sm border border-border px-1.5 py-px text-xs font-medium text-muted-foreground transition-colors hover:border-destructive/50 hover:text-destructive"
					>
						{t('unlink')}
					</button>
				{/if}
			</div>
		</div>

		<div class="space-y-4 px-4 py-4">
			<section data-clip-color-labels>
				<div class="mb-1.5 flex items-center gap-1.5">
					<Icon icon="Palette" class="size-3.5 text-muted-foreground" />
					<span class="text-xs font-medium text-foreground">{t('colorLabel')}</span>
				</div>
				<div
					class="flex flex-wrap items-center gap-1.5"
					role="group"
					aria-label={t('clipColorLabels')}
					data-clip-color-swatches
				>
					{#each CLIP_COLOR_PALETTE as option (option.id)}
						{@const active = activeClipColorLabel === option.id}
						<button
							type="button"
							class={cn(
								'relative flex size-6 items-center justify-center rounded-full border transition-transform hover:scale-110',
								option.hex
									? 'border-black/15'
									: 'border-dashed border-muted-foreground/70 bg-background',
								active && 'ring-2 ring-primary ring-offset-2 ring-offset-background'
							)}
							style={option.hex ? `background-color: ${option.hex}` : undefined}
							aria-pressed={active}
							aria-label={t('setClipColorLabel', {
								color: t(CLIP_COLOR_LABEL_KEYS[option.id])
							})}
							title={t(CLIP_COLOR_LABEL_KEYS[option.id])}
							data-clip-color-swatch={option.id}
							onclick={() => handleClipColorLabel(option.id)}
						>
							{#if !option.hex}
								<span
									class="absolute h-px w-3.5 rotate-45 bg-muted-foreground"
									aria-hidden="true"
								></span>
							{/if}
							{#if active && option.hex}
								<Icon
									icon="Check"
									class={cn(
										'size-3',
										option.id === 'yellow' ? 'text-neutral-900' : 'text-white'
									)}
								/>
							{:else if active}
								<Icon icon="Check" class="size-3 text-foreground" />
							{/if}
						</button>
					{/each}
				</div>
			</section>

			<section data-clip-properties-actions>
				<div class="flex flex-col gap-1.5">
					<Button
						variant="outline"
						size="sm"
						class="w-full justify-start text-xs"
						onclick={handleCopyProperties}
						data-copy-properties
					>
						<Icon icon="Copy" class="size-3.5" />
						{t('copyProperties')}
					</Button>
					<Button
						variant="outline"
						size="sm"
						class="w-full justify-start text-xs"
						onclick={handlePasteProperties}
						disabled={!hasStyleClipboard || !hasEnabledPasteGroup}
						data-paste-properties
					>
						<Icon icon="ClipboardPaste" class="size-3.5" />
						{t('pasteProperties')}
					</Button>
				</div>
				<button
					type="button"
					class="mt-2 flex w-full items-center justify-between gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
					onclick={() => (pasteGroupsOpen = !pasteGroupsOpen)}
					aria-expanded={pasteGroupsOpen}
					data-toggle-paste-groups
				>
					<span>{t('pastePropertiesGroups')}</span>
					<Icon icon={pasteGroupsOpen ? 'ChevronUp' : 'ChevronDown'} class="size-3" />
				</button>
				{#if pasteGroupsOpen}
					<div
						class="mt-1.5 space-y-1.5 rounded-lg border border-border/60 p-2"
						data-paste-property-groups
					>
						{#each CLIP_STYLE_GROUPS as group (group)}
							<label class="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
								<input
									type="checkbox"
									class="size-3.5 cursor-pointer accent-primary"
									checked={stylePasteGroups[group]}
									onchange={(event) =>
										onStylePasteGroupChange(
											group,
											(event.currentTarget as HTMLInputElement).checked
										)}
									data-paste-group={group}
								/>
								<span>{t(STYLE_GROUP_LABELS[group])}</span>
							</label>
						{/each}
					</div>
				{/if}
			</section>

			{#if canDetectScenes || detectingScenes || sceneCutCount > 0}
				<!-- scene change detection -->
				<section data-scene-detect-section>
					<div class="mb-1.5 flex items-center gap-1.5">
						<Icon icon="Clapperboard" class="size-3.5 text-muted-foreground" />
						<span class="text-xs font-medium text-foreground">{t('sceneDetection')}</span>
					</div>
					<div class="space-y-2">
						{#if canDetectScenes}
							<div>
								<div class="mb-1 flex justify-between text-xs text-muted-foreground">
									<span>{t('sceneThreshold')}</span>
									<span class="tabular-nums">{Math.round(sceneThreshold * 100)}%</span>
								</div>
								<input
									type="range"
									min={MIN_SCENE_THRESHOLD}
									max={MAX_SCENE_THRESHOLD}
									step="0.01"
									value={sceneThreshold}
									oninput={(event) =>
										onSceneThresholdChange(Number(event.currentTarget.value))}
									class="h-1 w-full cursor-pointer accent-primary"
									aria-label={t('sceneThreshold')}
									disabled={detectingScenes}
								/>
							</div>
							<p class="text-xs leading-snug text-muted-foreground">
								{t('sceneDetectionDescription')}
							</p>
						{/if}
						{#if detectingScenes}
							<div>
								<div class="mb-1 flex justify-between text-xs text-muted-foreground">
									<span>{t('detectingScenes')}</span>
									<span class="tabular-nums">
										{Math.round((sceneProgress ?? 0) * 100)}%
									</span>
								</div>
								<div class="h-1 w-full overflow-hidden rounded-full bg-muted">
									<div
										class="h-full bg-primary transition-[width] duration-150"
										style:width={`${Math.round((sceneProgress ?? 0) * 100)}%`}
									></div>
								</div>
							</div>
							<Button
								variant="outline"
								size="sm"
								class="w-full"
								onclick={onCancelSceneDetection}
							>
								<Icon icon="X" class="size-3.5" />
								{t('cancel')}
							</Button>
						{:else}
							<Button
								variant="outline"
								size="sm"
								class="w-full"
								onclick={onDetectScenes}
								disabled={!canDetectScenes}
							>
								<Icon icon="Clapperboard" class="size-3.5" />
								{t('detectScenes')}
							</Button>
						{/if}
						{#if sceneCutCount > 0 && !detectingScenes}
							<div
								class="rounded-lg border border-amber-400/40 bg-amber-400/10 px-2.5 py-2 text-xs"
								data-scene-cuts-summary
							>
								<div class="font-medium text-foreground">
									{t('sceneCutsFound', { count: sceneCutCount })}
								</div>
								<div class="mt-2 flex gap-1.5">
									<Button size="sm" class="flex-1" onclick={onConfirmSceneSplits}>
										{t('applySceneCuts', { count: sceneCutCount })}
									</Button>
									<Button variant="ghost" size="sm" onclick={onClearScenePreview}>
										{t('cancel')}
									</Button>
								</div>
							</div>
						{/if}
					</div>
				</section>
			{/if}

			{#if hasMediaAsset}
				<!-- silence cut -->
				<section>
					<div class="mb-1.5 flex items-center gap-1.5">
						<Icon icon="AudioWaveform" class="size-3.5 text-muted-foreground" />
						<span class="text-xs font-medium text-foreground">{t('silence')}</span>
					</div>
					<div class="space-y-2">
						<div>
							<div class="mb-1 flex justify-between text-xs text-muted-foreground">
								<span>{t('threshold')}</span>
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
								aria-label={t('silenceThreshold')}
							/>
						</div>
						<div>
							<div class="mb-1 flex justify-between text-xs text-muted-foreground">
								<span>{t('shortest')}</span>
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
								aria-label={t('minimumSilenceLength')}
							/>
						</div>
						<Button
							variant="outline"
							size="sm"
							class="w-full"
							onclick={onCutSilence}
							disabled={detectingSilence}
						>
							<Icon icon="Scissors" class="size-3.5" />
							{detectingSilence ? 'Scanning…' : 'Cut silence'}
						</Button>
					</div>
				</section>
			{/if}

			{#if hasMediaAsset}
				<!-- rhythm and beat detection -->
				<section data-beat-detection>
					<div class="mb-1.5 flex items-center gap-1.5">
						<Icon icon="Music2" class="size-3.5 text-muted-foreground" />
						<span class="text-xs font-medium text-foreground">{t('rhythm')}</span>
					</div>
					<div class="space-y-2">
						<Button
							variant="outline"
							size="sm"
							class="w-full"
							onclick={onDetectBeats}
							disabled={detectingBeats}
							data-detect-beats
						>
							<Icon icon="Activity" class="size-3.5" />
							{detectingBeats ? t('detectingBeats') : t('detectBeats')}
						</Button>
						{#if beatCount > 0 && beatBpm !== null}
							<div
								class="rounded-lg border border-border/60 bg-muted/30 px-2.5 py-2 text-xs"
								data-beat-result
							>
								<div class="flex items-center justify-between">
									<span class="text-muted-foreground">{t('detectedTempo')}</span>
									<span class="font-medium tabular-nums text-foreground" data-beat-bpm>
										{beatBpm.toFixed(1)} BPM
									</span>
								</div>
								<div class="mt-1 flex items-center justify-between">
									<span class="text-muted-foreground">{t('beatCountLabel')}</span>
									<span class="font-medium tabular-nums text-foreground" data-beat-count>
										{beatCount}
									</span>
								</div>
							</div>
							<div class="grid grid-cols-2 gap-1.5">
								<Button
									size="sm"
									onclick={onAddBeatMarkers}
									data-add-beat-markers
								>
									<Icon icon="MapPin" class="size-3.5" />
									{t('addAsMarkers')}
								</Button>
								<Button
									variant="outline"
									size="sm"
									onclick={onSplitAtBeats}
									data-split-at-beats
								>
									<Icon icon="Slice" class="size-3.5" />
									{t('splitAtBeats')}
								</Button>
							</div>
						{/if}
					</div>
				</section>
			{/if}

			{#if isShape && shapeStyle}
				<!-- overlay shape styling -->
				<section>
					<div class="mb-1.5 flex items-center gap-1.5">
						<Icon icon="Square" class="size-3.5 text-muted-foreground" />
						<span class="text-xs font-medium text-foreground">{t('shape')}</span>
					</div>
					<div class="space-y-2">
						<div>
							<div class="mb-1 text-xs text-muted-foreground">{t('type')}</div>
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
							<div class="rounded-lg border border-border/60 p-2">
								<div class="flex items-center justify-between">
									<span class="text-xs font-medium text-foreground">{t('fill')}</span>
									<Switch.Root
										size="sm"
										checked={shapeStyle.fill !== 'transparent'}
										onCheckedChange={(checked) =>
											updateShapeStyle({ fill: checked ? '#3b82f6' : 'transparent' })}
										aria-label={t('toggleShapeFill')}
									/>
								</div>
								{#if shapeStyle.fill !== 'transparent'}
									<label class="mt-2 block">
										<span class="mb-1 block text-xs text-muted-foreground">{t('color')}</span>
										<input
											type="color"
											class="h-7 w-full cursor-pointer rounded-lg border border-border bg-background"
											value={shapeStyle.fill}
											oninput={(event) => updateShapeStyle({ fill: event.currentTarget.value })}
											aria-label={t('shapeFillColor')}
										/>
									</label>
								{/if}
							</div>

							<div class="rounded-lg border border-border/60 p-2">
								<div class="flex items-center justify-between">
									<span class="text-xs font-medium text-foreground">{t('stroke')}</span>
									<Switch.Root
										size="sm"
										checked={shapeStyle.strokeWidth > 0}
										onCheckedChange={(checked) =>
											updateShapeStyle({ strokeWidth: checked ? 4 : 0 })}
										aria-label={t('toggleShapeStroke')}
									/>
								</div>
								{#if shapeStyle.strokeWidth > 0}
									<div class="mt-2 grid grid-cols-2 gap-2">
										<label class="block">
											<span class="mb-1 block text-xs text-muted-foreground">{t('color')}</span>
											<input
												type="color"
												class="h-7 w-full cursor-pointer rounded-lg border border-border bg-background"
												value={shapeStyle.strokeColor}
												oninput={(event) =>
													updateShapeStyle({ strokeColor: event.currentTarget.value })}
												aria-label={t('shapeStrokeColor')}
											/>
										</label>
										<label class="block">
											<span class="mb-1 block text-xs text-muted-foreground">{t('width')}</span>
											<input
												type="number"
												min="1"
												max="40"
												step="1"
												class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
												value={shapeStyle.strokeWidth}
												oninput={(event) =>
													handleShapeNumber('strokeWidth', event.currentTarget.value, 1, 40)}
												aria-label={t('shapeStrokeWidth')}
											/>
										</label>
									</div>
								{/if}
							</div>
						{:else}
							<div class="grid grid-cols-2 gap-2">
								<label class="block">
									<span class="mb-1 block text-xs text-muted-foreground">{t('color')}</span>
									<input
										type="color"
										class="h-7 w-full cursor-pointer rounded-lg border border-border bg-background"
										value={shapeStyle.strokeColor}
										oninput={(event) =>
											updateShapeStyle({ strokeColor: event.currentTarget.value })}
										aria-label={t('shapeStrokeColor')}
									/>
								</label>
								<label class="block">
									<span class="mb-1 block text-xs text-muted-foreground">{t('thickness')}</span>
									<input
										type="number"
										min="1"
										max="80"
										step="1"
										class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
										value={shapeStyle.thickness}
										oninput={(event) =>
											handleShapeNumber('thickness', event.currentTarget.value, 1, 80)}
										aria-label={t('shapeThickness')}
									/>
								</label>
							</div>
						{/if}

						<div class="grid grid-cols-2 gap-2">
							{#if shapeStyle.kind === 'rectangle'}
								<label class="block">
									<span class="mb-1 block text-xs text-muted-foreground">{t('radius')}</span>
									<input
										type="number"
										min="0"
										max="200"
										step="1"
										class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
										value={shapeStyle.radius}
										oninput={(event) =>
											handleShapeNumber('radius', event.currentTarget.value, 0, 200)}
										aria-label={t('shapeCornerRadius')}
									/>
								</label>
							{/if}
							<label class="block">
								<span class="mb-1 block text-xs text-muted-foreground">{t('opacity')}</span>
								<input
									type="number"
									min="0"
									max="1"
									step="0.05"
									class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
									value={shapeStyle.opacity}
									oninput={(event) =>
										handleShapeNumber('opacity', event.currentTarget.value, 0, 1)}
									aria-label={t('shapeOpacity')}
								/>
							</label>
							<label class="block">
								<span class="mb-1 block text-xs text-muted-foreground">{t('rotation')}</span>
								<input
									type="number"
									min="-360"
									max="360"
									step="1"
									class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
									value={currentVisualTransform.rotation}
									oninput={(event) => handleVisualChange('rotation', event)}
									aria-label={t('shapeRotation')}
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
						<Icon icon="Type" class="size-3.5 text-muted-foreground" />
						<span class="text-xs font-medium text-foreground">{t('text')}</span>
					</div>
					<div class="space-y-2">
						<textarea
							class="min-h-9 w-full resize-y rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-foreground outline-none focus:border-primary"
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
							aria-label={t('titleText')}
						></textarea>

						<div>
							<div class="mb-1 text-xs text-muted-foreground">{t('font')}</div>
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
								<span class="mb-1 block text-xs text-muted-foreground">{t('size')}</span>
								<input
									type="number"
									min="8"
									max="400"
									step="1"
									class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
									value={titleStyle.fontSize}
									oninput={(event) =>
										handleTitleNumber('fontSize', event.currentTarget.value, 8, 400)}
									aria-label={t('fontSize')}
								/>
							</label>
							<label class="block">
								<span class="mb-1 block text-xs text-muted-foreground">{t('weight')}</span>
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
								<Icon icon="Bold" class="size-3.5 text-muted-foreground" />
								<span class="text-xs font-medium text-foreground">{t('italic')}</span>
							</div>
							<Switch.Root
								size="sm"
								checked={titleStyle.italic === true}
								onCheckedChange={(checked) => updateTitleStyle({ italic: Boolean(checked) })}
							/>
						</div>

						<div class="flex items-center gap-1">
							<span class="mr-auto text-xs text-muted-foreground">{t('align')}</span>
							{#each [{ value: 'left', icon: 'AlignLeft' }, { value: 'center', icon: 'AlignCenter' }, { value: 'right', icon: 'AlignRight' }] as const as option (option.value)}
								<Button
									variant={titleStyle.textAlign === option.value ? 'secondary' : 'ghost'}
									size="icon-xs"
									onclick={() =>
										updateTitleStyle({
											textAlign: option.value as 'left' | 'center' | 'right'
										})}
									aria-label={t('alignX', { value: t(option.value) })}
									title={t('alignX', { value: t(option.value) })}
								>
									<Icon icon={option.icon} class="size-3.5" />
								</Button>
							{/each}
						</div>

						<div class="grid grid-cols-2 gap-2">
							<label class="block">
								<span class="mb-1 block text-xs text-muted-foreground">{t('color')}</span>
								<input
									type="color"
									class="h-7 w-full cursor-pointer rounded-lg border border-border bg-background"
									value={titleStyle.color}
									oninput={(event) => updateTitleStyle({ color: event.currentTarget.value })}
									aria-label={t('textColor')}
								/>
							</label>
							<label class="block">
								<span class="mb-1 block text-xs text-muted-foreground">{t('opacity')}</span>
								<input
									type="number"
									min="0"
									max="1"
									step="0.05"
									class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
									value={titleStyle.opacity ?? 1}
									oninput={(event) =>
										handleTitleNumber('opacity', event.currentTarget.value, 0, 1)}
									aria-label={t('textOpacity')}
								/>
							</label>
							<label class="block">
								<span class="mb-1 block text-xs text-muted-foreground">{t('lineHeight')}</span>
								<input
									type="number"
									min="0.6"
									max="4"
									step="0.05"
									class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
									value={titleStyle.lineHeight ?? 1.22}
									oninput={(event) =>
										handleTitleNumber('lineHeight', event.currentTarget.value, 0.6, 4)}
									aria-label={t('lineHeight')}
								/>
							</label>
							<label class="block">
								<span class="mb-1 block text-xs text-muted-foreground">{t('letterSpacing')}</span>
								<input
									type="number"
									min="-20"
									max="80"
									step="0.5"
									class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
									value={titleStyle.letterSpacing ?? 0}
									oninput={(event) =>
										handleTitleNumber('letterSpacing', event.currentTarget.value, -20, 80)}
									aria-label={t('letterSpacing')}
								/>
							</label>
						</div>

						<!-- background box -->
						<div class="rounded-lg border border-border/60 p-2">
							<div class="flex items-center justify-between">
								<span class="text-xs font-medium text-foreground">{t('backgroundBox')}</span>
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
										<span class="mb-1 block text-xs text-muted-foreground">{t('color')}</span>
										<input
											type="color"
											class="h-7 w-full cursor-pointer rounded-lg border border-border bg-background"
											value={titleStyle.backgroundColor === 'transparent'
												? '#000000'
												: titleStyle.backgroundColor}
											oninput={(event) =>
												updateTitleStyle({ backgroundColor: event.currentTarget.value })}
											aria-label={t('backgroundColor')}
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-xs text-muted-foreground">{t('padding')}</span>
										<input
											type="number"
											min="0"
											max="120"
											step="1"
											class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={titleStyle.backgroundPadding ?? 12}
											oninput={(event) =>
												handleTitleNumber(
													'backgroundPadding',
													event.currentTarget.value,
													0,
													120
												)}
											aria-label={t('backgroundPadding')}
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-xs text-muted-foreground">{t('radius')}</span>
										<input
											type="number"
											min="0"
											max="80"
											step="1"
											class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={titleStyle.backgroundRadius ?? 6}
											oninput={(event) =>
												handleTitleNumber('backgroundRadius', event.currentTarget.value, 0, 80)}
											aria-label={t('backgroundRadius')}
										/>
									</label>
								</div>
							{/if}
						</div>

						<!-- stroke -->
						<div class="rounded-lg border border-border/60 p-2">
							<div class="flex items-center justify-between">
								<span class="text-xs font-medium text-foreground">{t('stroke')}</span>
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
										<span class="mb-1 block text-xs text-muted-foreground">{t('color')}</span>
										<input
											type="color"
											class="h-7 w-full cursor-pointer rounded-lg border border-border bg-background"
											value={titleStyle.outlineColor ?? '#000000'}
											oninput={(event) =>
												updateTitleStyle({ outlineColor: event.currentTarget.value })}
											aria-label={t('strokeColor')}
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-xs text-muted-foreground">{t('width')}</span>
										<input
											type="number"
											min="1"
											max="24"
											step="0.5"
											class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={titleStyle.outlineWidth ?? 2}
											oninput={(event) =>
												handleTitleNumber('outlineWidth', event.currentTarget.value, 1, 24)}
											aria-label={t('strokeWidth')}
										/>
									</label>
								</div>
							{/if}
						</div>

						<!-- shadow -->
						<div class="rounded-lg border border-border/60 p-2">
							<div class="flex items-center justify-between">
								<span class="text-xs font-medium text-foreground">{t('shadow')}</span>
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
										<span class="mb-1 block text-xs text-muted-foreground">{t('color')}</span>
										<input
											type="color"
											class="h-7 w-full cursor-pointer rounded-lg border border-border bg-background"
											value={titleStyle.shadowColor ?? '#000000'}
											oninput={(event) =>
												updateTitleStyle({ shadowColor: event.currentTarget.value })}
											aria-label={t('shadowColor')}
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-xs text-muted-foreground">{t('blur')}</span>
										<input
											type="number"
											min="0"
											max="60"
											step="1"
											class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={titleStyle.shadowBlur ?? 8}
											oninput={(event) =>
												handleTitleNumber('shadowBlur', event.currentTarget.value, 0, 60)}
											aria-label={t('shadowBlur')}
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-xs text-muted-foreground">{t('offsetX')}</span>
										<input
											type="number"
											min="-60"
											max="60"
											step="1"
											class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={titleStyle.shadowOffsetX ?? 0}
											oninput={(event) =>
												handleTitleNumber('shadowOffsetX', event.currentTarget.value, -60, 60)}
											aria-label={t('shadowOffsetX')}
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-xs text-muted-foreground">{t('offsetY')}</span>
										<input
											type="number"
											min="-60"
											max="60"
											step="1"
											class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={titleStyle.shadowOffsetY ?? 0}
											oninput={(event) =>
												handleTitleNumber('shadowOffsetY', event.currentTarget.value, -60, 60)}
											aria-label={t('shadowOffsetY')}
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
					<Icon icon="Gauge" class="size-3.5 text-muted-foreground" />
					<span class="text-xs font-medium text-foreground">{t('speed')}</span>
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
				<div
					class="mt-1.5 grid grid-cols-5 gap-1"
					role="group"
					aria-label={t('speedPresets')}
					data-speed-presets
				>
					{#each QUICK_SPEED_PRESETS as preset (preset)}
						{@const active =
							activePresetSpeed !== null && isSpeedPresetActive(activePresetSpeed, preset)}
						<button
							type="button"
							class={cn(
								'rounded-md border px-1 py-1 text-[11px] font-medium tabular-nums transition-colors',
								active
									? 'border-primary bg-primary/10 text-primary'
									: 'border-border bg-background text-muted-foreground hover:border-primary/60 hover:text-foreground'
							)}
							aria-pressed={active}
							aria-label={t('setSpeedPreset', { speed: preset })}
							title={t('setSpeedPreset', { speed: preset })}
							data-speed-preset={preset}
							onclick={() => handleSpeedPreset(preset)}
						>
							{preset}x
						</button>
					{/each}
				</div>
				{#if hasMediaAsset}
					<div class="mt-2 flex items-center justify-between">
						<div class="flex items-center gap-1.5">
							<Icon icon="FlipHorizontal2"
								class={cn(
									'size-3.5',
									clip.reversed === true ? 'text-primary' : 'text-muted-foreground'
								)}
							/>
							<span class="text-xs font-medium text-foreground">{t('reversePlayback')}</span>
						</div>
						<Switch.Root
							size="sm"
							checked={clip.reversed === true}
							onCheckedChange={handleReverseToggle}
							aria-label={t('toggleReversePlayback')}
						/>
					</div>
				{/if}
			</section>

			{#if hasMediaAsset && !isAudioClip}
				<!-- speed curve: the clip duration follows the integral of the curve -->
				<SpeedCurveEditor
					points={speedCurve}
					duration={clip.duration}
					onChange={handleSpeedCurveChange}
				/>
			{/if}

			<!-- transition on the clip boundary -->
			{#if clip.clipTransition}
				<section>
					<div class="mb-1.5 flex items-center justify-between">
						<span class="text-xs font-medium text-foreground">{t('transition')}</span>
						<button
							type="button"
							class="text-muted-foreground hover:text-destructive"
							onclick={() => onRemoveTransition(clip.id)}
							aria-label={t('removeTransition')}
						>
							<Icon icon="Trash2" class="size-3.5" />
						</button>
					</div>
					<div class="grid grid-cols-[1fr_4rem] gap-1.5">
						<select
							class="h-7 rounded-lg border border-border bg-background px-1.5 text-xs"
							value={clip.clipTransition.presetId}
							onchange={(event) =>
								onSetTransition(
									clip.id,
									event.currentTarget.value,
									clip.clipTransition?.duration ?? 0.5
								)}
							aria-label={t('transitionPreset')}
						>
							{#each transitionPresets as preset (preset.id)}
								<option value={preset.id}>{t(preset.name)}</option>
							{/each}
						</select>
						<input
							type="number"
							min={MIN_TRANSITION_DURATION}
							max={MAX_TRANSITION_DURATION}
							step="0.1"
							value={Number(clip.clipTransition.duration.toFixed(2))}
							class="h-7 rounded-lg border border-border bg-background px-1 text-xs tabular-nums"
							onchange={setTransitionDuration}
							aria-label={t('transitionDuration')}
						/>
					</div>
					<p class="mt-1 text-xs text-muted-foreground">
						{transitionName} · 0.2–3 s, applied over the next clip.
					</p>
				</section>
			{/if}

			<!-- applied effects with intensity -->
			{#if appliedEffects.length > 0}
				<section>
					<div class="mb-1.5 flex items-center justify-between">
						<span class="text-xs font-medium text-foreground">{t('effects')}</span>
						<span class="text-xs text-muted-foreground">{appliedEffects.length}</span>
					</div>
					<div class="space-y-1.5">
						{#each appliedEffects as effect (effect.id)}
							<div class="rounded-sm bg-secondary px-1.5 py-1">
								<div class="flex items-center justify-between gap-1">
									<span class="truncate text-xs font-medium text-foreground">{effect.name}</span>
									<button
										type="button"
										class="shrink-0 text-muted-foreground hover:text-destructive"
										onclick={() => onRemoveEffect(clip.id, effect.id)}
										aria-label={t('removeEffectX', { name: effect.name })}
									>
										<Icon icon="X" class="size-3.5" />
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
										aria-label={t('xIntensity', { name: effect.name })}
									/>
									<span class="w-7 text-right text-xs text-muted-foreground tabular-nums">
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
						<span class="text-xs font-medium text-foreground">{t('framing')}</span>
						<span class="text-xs text-muted-foreground tabular-nums">
							{currentFraming.mode === 'fill' ? 'Fill' : 'Fit'}
						</span>
					</div>
					<div class="grid grid-cols-2 gap-1.5">
						<Button
							variant={currentFraming.mode === 'fit' ? 'default' : 'outline'}
							size="sm"
							onclick={() => setFramingMode('fit')}
						>
							{t('fit')}
						</Button>
						<Button
							variant={currentFraming.mode === 'fill' ? 'default' : 'outline'}
							size="sm"
							onclick={() => setFramingMode('fill')}
						>
							{t('fill')}
						</Button>
					</div>
					<div class="mt-2 space-y-2">
						<div>
							<div class="mb-1 flex justify-between text-xs text-muted-foreground">
								<span>{t('zoom')}</span>
								<span class="tabular-nums">{currentFraming.zoom.toFixed(2)}x</span>
							</div>
							<input
								type="range"
								min={MIN_FRAMING_ZOOM}
								max={MAX_FRAMING_ZOOM}
								step="0.01"
								value={currentFraming.zoom}
								oninput={handleFramingZoom}
								aria-label={t('framingZoom')}
								class="h-1 w-full cursor-pointer accent-primary"
							/>
						</div>
						<div>
							<div class="mb-1 flex justify-between text-xs text-muted-foreground">
								<span>{t('panX')}</span>
								<span class="tabular-nums">{currentFraming.x.toFixed(0)}%</span>
							</div>
							<input
								type="range"
								min={-MAX_FRAMING_OFFSET}
								max={MAX_FRAMING_OFFSET}
								step="1"
								value={currentFraming.x}
								oninput={(event) => handleFramingOffset('x', event)}
								aria-label={t('framingPanX')}
								class="h-1 w-full cursor-pointer accent-primary"
							/>
						</div>
						<div>
							<div class="mb-1 flex justify-between text-xs text-muted-foreground">
								<span>{t('panY')}</span>
								<span class="tabular-nums">{currentFraming.y.toFixed(0)}%</span>
							</div>
							<input
								type="range"
								min={-MAX_FRAMING_OFFSET}
								max={MAX_FRAMING_OFFSET}
								step="1"
								value={currentFraming.y}
								oninput={(event) => handleFramingOffset('y', event)}
								aria-label={t('framingPanY')}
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
								<Icon icon="ScanEye" class="size-3.5 text-muted-foreground" />
								<span class="text-xs font-medium text-foreground">{t('autoReframe')}</span>
							</div>
							<Switch.Root
								checked={autoReframe?.enabled ?? false}
								onCheckedChange={handleAutoReframeToggle}
								aria-label={t('autoReframe')}
							/>
						</div>
						{#if autoReframe?.enabled}
							<div class="space-y-2">
								<div>
									<div class="mb-1 flex justify-between text-xs text-muted-foreground">
										<span>{t('strength')}</span>
										<span class="tabular-nums">{Math.round(autoReframe.strength * 100)}%</span>
									</div>
									<input
										type="range"
										min="0"
										max="1"
										step="0.05"
										value={autoReframe.strength}
										oninput={handleAutoReframeStrength}
										aria-label={t('autoReframeStrength')}
										class="h-1 w-full cursor-pointer accent-primary"
									/>
								</div>
								{#if autoReframeProgress !== null}
									<div>
										<div class="mb-1 flex justify-between text-xs text-muted-foreground">
											<span>{t('analyzing')}</span>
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
								<p class="text-xs leading-snug text-muted-foreground">
									{t('keepsTheSubjectInsideTheCropWindowWithPa')}
								</p>
							</div>
						{/if}
					</section>
				{/if}

				<!-- regional privacy mask -->
				<section>
					<div class="mb-1.5 flex items-center justify-between">
						<div class="flex items-center gap-1.5">
							<Icon icon="SquareDashed" class="size-3.5 text-muted-foreground" />
							<span class="text-xs font-medium text-foreground">{t('regionMask')}</span>
						</div>
						<Switch.Root
							checked={Boolean(regionMask)}
							onCheckedChange={handleToggleMask}
							aria-label={t('regionMask')}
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
									{t('rect')}
								</Button>
								<Button
									variant={regionMask.shape === 'ellipse' ? 'default' : 'outline'}
									size="sm"
									onclick={() => handleMaskPatch({ shape: 'ellipse' })}
								>
									{t('ellipse')}
								</Button>
							</div>
							<div>
								<span class="mb-1 block text-xs text-muted-foreground">{t('mode')}</span>
								<Select.Root
									type="single"
									value={regionMask.mode}
									onValueChange={(value: string) => {
										if (value) handleMaskPatch({ mode: value as ClipRegionMaskMode });
								}}
								>
									<Select.Trigger class="w-full" aria-label={t('maskMode')} />
									<Select.Content>
										<Select.Item value="blur">{t('blur')}</Select.Item>
										<Select.Item value="pixelate">{t('pixelate')}</Select.Item>
										<Select.Item value="solid">{t('solid')}</Select.Item>
									</Select.Content>
								</Select.Root>
							</div>
							{#if regionMask.mode === 'solid'}
								<div class="flex items-center justify-between text-xs text-muted-foreground">
									<span>{t('color')}</span>
									<input
										type="color"
										value={regionMask.color}
										oninput={handleMaskColor}
										aria-label={t('maskColor')}
										class="h-6 w-10 cursor-pointer rounded border border-border bg-transparent"
									/>
								</div>
							{:else}
								<div>
									<div class="mb-1 flex justify-between text-xs text-muted-foreground">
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
										aria-label={t('maskBlurAmount')}
										class="h-1 w-full cursor-pointer accent-primary"
									/>
								</div>
							{/if}
							<div>
								<div class="mb-1 flex justify-between text-xs text-muted-foreground">
									<span>{t('feather')}</span>
									<span class="tabular-nums">{Math.round(regionMask.feather * 100)}%</span>
								</div>
								<input
									type="range"
									min="0"
									max="1"
									step="0.01"
									value={regionMask.feather}
									oninput={(event) => handleMaskUnit('feather', event)}
									aria-label={t('maskFeather')}
									class="h-1 w-full cursor-pointer accent-primary"
								/>
							</div>
							<label class="flex items-center justify-between text-xs text-muted-foreground">
								<span>{t('invert')}</span>
								<Switch.Root
									checked={regionMask.invert}
									onCheckedChange={(checked) => handleMaskPatch({ invert: Boolean(checked) })}
									aria-label={t('invertMask')}
								/>
							</label>
							<label class="flex items-center justify-between text-xs text-muted-foreground">
								<span>{t('followSubject')}</span>
								<Switch.Root
									checked={regionMask.follow}
									onCheckedChange={(checked) => handleMaskFollowToggle(Boolean(checked))}
									aria-label={t('followSubject')}
								/>
							</label>
							{#if maskFollowProgress !== null}
								<div>
									<div class="mb-1 flex justify-between text-xs text-muted-foreground">
										<span>{t('tracking')}</span>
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
							<p class="text-xs leading-snug text-muted-foreground">
								{t('dragTheBoxOnThePreviewToMoveItCornersToR')}
							</p>
						</div>
					{/if}
				</section>

				<!-- volume control -->
				<section data-audio-volume>
					<div class="mb-1.5 flex items-center justify-between gap-2">
						<div class="flex min-w-0 items-center gap-1.5">
							<Icon icon="Volume2" class="size-3.5 shrink-0 text-muted-foreground" />
							<span class="text-xs font-medium text-foreground">{t('volume')}</span>
						</div>
						<div class="flex shrink-0 items-center gap-1">
							<span
								class="text-xs tabular-nums text-muted-foreground"
								data-audio-volume-db
								>{currentVolumeDb.toFixed(1)} dB</span
							>
							<button
								type="button"
								class={cn(
									'rounded-lg px-1.5 py-0.5 text-xs transition-colors',
									currentVolumeDb === 0
										? 'text-muted-foreground/50'
										: 'text-primary hover:bg-muted'
								)}
								disabled={currentVolumeDb === 0}
								onclick={handleVolumeReset}
								title={t('resetVolumeTo0Db')}
								data-audio-volume-reset>{t('reset')}</button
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
						aria-label={t('clipVolumeInDecibels')}
					/>
					<button
						type="button"
						class={cn(
							'mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition-colors',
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
							<Icon icon="AudioWaveform" class="size-3.5" />
							{normalizing ? 'Analyzing loudness…' : 'Normalize audio'}
						</Button>
					{/if}
				</section>

				<!-- audio fade -->
				<section>
					<div class="mb-1.5 flex items-center gap-1.5">
						<span class="text-xs font-medium text-foreground">{t('audioFade')}</span>
					</div>
					<div class="space-y-2">
						<div>
							<div class="mb-1 flex justify-between text-xs text-muted-foreground">
								<span>{t('fadeIn')}</span>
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
							<div class="mb-1 flex justify-between text-xs text-muted-foreground">
								<span>{t('fadeOut')}</span>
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
							<Icon icon="Mic"
								class={cn(
									'size-3.5',
									isDuckSource(clip) ? 'text-primary' : 'text-muted-foreground'
								)}
							/>
							<span class="text-xs font-medium text-foreground">{t('autoDucking')}</span>
						</div>
						<Switch.Root
							size="sm"
							checked={isDuckSource(clip)}
							onCheckedChange={handleDuckSourceToggle}
							aria-label={t('toggleAutoDucking')}
						/>
					</div>
					{#if isDuckSource(clip)}
						<div>
							<div class="mb-1 flex justify-between text-xs text-muted-foreground">
								<span>{t('duckAmount')}</span>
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

			{#if layoutClipCount > 0 || !isAudioClip}
				<section data-layout-section>
					<div class="mb-1.5 flex items-center gap-1.5">
						<Icon icon="LayoutTemplate" class="size-3.5 text-muted-foreground" />
						<span class="text-xs font-medium text-foreground">{t('layouts')}</span>
					</div>
					{#if layoutPresets.length > 0}
						<div class="grid grid-cols-2 gap-1.5">
							{#each layoutPresets as preset (preset.id)}
								<button
									type="button"
									class="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-background px-2 py-1.5 text-left text-[11px] leading-tight text-foreground transition-colors hover:border-primary/60 hover:bg-primary/5"
									onclick={() => handleApplyLayout(preset.id)}
									aria-label={t(preset.labelKey)}
									title={t(preset.labelKey)}
									data-layout-preset={preset.id}
								>
									<span
										class="relative block shrink-0 overflow-hidden rounded-[3px] border border-border bg-muted"
										style:width={`${layoutThumbnailFrame.width}px`}
										style:height={`${layoutThumbnailFrame.height}px`}
										aria-hidden="true"
									>
										{#each preset.cells as cell, index (index)}
											<span
												class="absolute rounded-[1px] border border-primary/30 bg-primary/60"
												style:left={`${cell.x * 100}%`}
												style:top={`${cell.y * 100}%`}
												style:width={`${cell.width * 100}%`}
												style:height={`${cell.height * 100}%`}
											></span>
										{/each}
									</span>
									<span class="min-w-0 truncate">{t(preset.labelKey)}</span>
								</button>
							{/each}
						</div>
					{:else}
						<p class="text-xs leading-snug text-muted-foreground">{t('layoutsSelectHint')}</p>
					{/if}
					<p class="mt-1.5 text-[11px] leading-snug text-muted-foreground">{t('layoutsHint')}</p>
				</section>
			{/if}

			<section>
				<div class="mb-1.5 flex items-center gap-1.5">
					<span class="text-xs font-medium text-foreground">{t('transform')}</span>
				</div>
				<div class="grid grid-cols-2 gap-2">
					<label class="space-y-1 text-xs text-muted-foreground">
						<span>{t('positionX')}</span>
						<input
							type="number"
							min="-50"
							max="150"
							step="0.1"
							value={currentVisualTransform.x}
							oninput={(event) => handleVisualChange('x', event)}
							class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground tabular-nums"
						/>
					</label>
					<label class="space-y-1 text-xs text-muted-foreground">
						<span>{t('positionY')}</span>
						<input
							type="number"
							min="-50"
							max="150"
							step="0.1"
							value={currentVisualTransform.y}
							oninput={(event) => handleVisualChange('y', event)}
							class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground tabular-nums"
						/>
					</label>
					<label class="col-span-2 space-y-1 text-xs text-muted-foreground">
						<span>{t('scale')}</span>
						<input
							type="number"
							min="0.1"
							max="4"
							step="0.01"
							value={currentVisualTransform.scale}
							oninput={(event) => handleVisualChange('scale', event)}
							class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground tabular-nums"
						/>
					</label>
					<label class="col-span-2 space-y-1 text-xs text-muted-foreground">
						<span>{t('rotation3')}</span>
						<input
							type="number"
							min="-360"
							max="360"
							step="1"
							value={currentVisualTransform.rotation}
							oninput={(event) => handleVisualChange('rotation', event)}
							class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground tabular-nums"
						/>
					</label>
				</div>

				{#if !isAudioClip}
					<div class="mt-2 grid grid-cols-2 gap-2">
						<Button
							variant={currentVisualTransform.flipX ? 'default' : 'outline'}
							size="sm"
							class="justify-center gap-1.5"
							onclick={() => handleFlipToggle('flipX')}
							aria-pressed={currentVisualTransform.flipX}
						>
							<Icon icon="FlipHorizontal2" class="size-3.5" />
							<span>{t('flipHorizontal')}</span>
						</Button>
						<Button
							variant={currentVisualTransform.flipY ? 'default' : 'outline'}
							size="sm"
							class="justify-center gap-1.5"
							onclick={() => handleFlipToggle('flipY')}
							aria-pressed={currentVisualTransform.flipY}
						>
							<Icon icon="FlipHorizontal2" class="size-3.5 rotate-90" />
							<span>{t('flipVertical')}</span>
						</Button>
					</div>
				{/if}

				<div class="mt-2.5 space-y-2">
					<label class="block space-y-1 text-xs text-muted-foreground">
						<span>{t('blendMode')}</span>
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
							<span class="text-xs text-muted-foreground">{t('mask')}</span>
							{#if currentMask}
								<button
									class="text-xs text-muted-foreground transition-colors hover:text-destructive"
									onclick={handleMaskRemove}
								>
									{t('removeMask')}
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

			{#if hasMediaAsset && !isAudioClip && !clip.textStyle && !clip.sticker && !clip.shapeStyle}
				<!-- border, corner radius and drop shadow for media layers -->
				<section data-clip-style-section>
					<div class="mb-1.5 flex items-center gap-1.5">
						<Icon icon="Square" class="size-3.5 text-muted-foreground" />
						<span class="text-xs font-medium text-foreground">{t('clipStyle')}</span>
					</div>
					<div class="space-y-2">
						<div data-clip-style-presets>
							<span class="mb-1 block text-xs text-muted-foreground">{t('clipStylePresets')}</span>
							<div class="flex flex-wrap gap-1.5">
								{#each CLIP_STYLE_PRESETS as preset (preset.id)}
									{@const active = activeStylePreset === preset.id}
									<button
										type="button"
										class={cn(
											'rounded-full border px-2 py-0.5 text-xs transition-colors',
											active
												? 'border-primary bg-primary/10 text-primary'
												: 'border-border text-muted-foreground hover:text-foreground'
										)}
										onclick={() => handleClipStylePreset(preset.id)}
										aria-pressed={active}
										data-clip-style-preset={preset.id}
									>
										{t(preset.labelKey)}
									</button>
								{/each}
							</div>
						</div>
						<div class="rounded-lg border border-border/60 p-2">
							<div class="flex items-center justify-between">
								<span class="text-xs font-medium text-foreground">{t('border')}</span>
								<Switch.Root
									size="sm"
									checked={visualStyle.border.enabled}
									onCheckedChange={handleBorderToggle}
									aria-label={t('toggleBorder')}
									data-border-toggle
								/>
							</div>
							{#if visualStyle.border.enabled}
								<div class="mt-2 grid grid-cols-2 gap-2">
									<label class="block">
										<span class="mb-1 block text-xs text-muted-foreground">{t('color')}</span>
										<input
											type="color"
											class="h-7 w-full cursor-pointer rounded-lg border border-border bg-background"
											value={visualStyle.border.color}
											oninput={handleBorderColor}
											aria-label={t('borderColor')}
											data-border-color
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-xs text-muted-foreground">{t('borderWidth')}</span>
										<input
											type="number"
											min="0"
											max={MAX_CLIP_BORDER_WIDTH}
											step="1"
											class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={visualStyle.border.width}
											oninput={handleBorderWidth}
											aria-label={t('borderWidth')}
											data-border-width
										/>
									</label>
								</div>
							{/if}
						</div>

						<div class="rounded-lg border border-border/60 p-2">
							<div class="flex items-center justify-between">
								<span class="text-xs font-medium text-foreground">{t('cornerRadius')}</span>
								<span class="text-xs text-muted-foreground tabular-nums">
									{Math.round(visualStyle.cornerRadius)}px
								</span>
							</div>
							<input
								type="range"
								min="0"
								max={MAX_CLIP_CORNER_RADIUS}
								step="1"
								class="mt-2 h-1 w-full cursor-pointer accent-primary"
								value={visualStyle.cornerRadius}
								oninput={handleCornerRadiusChange}
								aria-label={t('cornerRadius')}
								data-corner-radius
							/>
						</div>

						<div class="rounded-lg border border-border/60 p-2">
							<div class="flex items-center justify-between">
								<span class="text-xs font-medium text-foreground">{t('dropShadow')}</span>
								<Switch.Root
									size="sm"
									checked={visualStyle.shadow.enabled}
									onCheckedChange={handleShadowToggle}
									aria-label={t('toggleShadow')}
									data-shadow-toggle
								/>
							</div>
							{#if visualStyle.shadow.enabled}
								<div class="mt-2 grid grid-cols-2 gap-2">
									<label class="block">
										<span class="mb-1 block text-xs text-muted-foreground">{t('color')}</span>
										<input
											type="color"
											class="h-7 w-full cursor-pointer rounded-lg border border-border bg-background"
											value={visualStyle.shadow.color}
											oninput={handleShadowColor}
											aria-label={t('shadowColor')}
											data-shadow-color
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-xs text-muted-foreground">{t('blur')}</span>
										<input
											type="number"
											min="0"
											max={MAX_CLIP_SHADOW_BLUR}
											step="1"
											class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={visualStyle.shadow.blur}
											oninput={(event) => handleShadowNumber('blur', event)}
											aria-label={t('shadowBlur')}
											data-shadow-blur
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-xs text-muted-foreground">{t('offsetX')}</span>
										<input
											type="number"
											min={-MAX_CLIP_SHADOW_OFFSET}
											max={MAX_CLIP_SHADOW_OFFSET}
											step="1"
											class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={visualStyle.shadow.offsetX}
											oninput={(event) => handleShadowNumber('offsetX', event)}
											aria-label={t('shadowOffsetX')}
											data-shadow-offset-x
										/>
									</label>
									<label class="block">
										<span class="mb-1 block text-xs text-muted-foreground">{t('offsetY')}</span>
										<input
											type="number"
											min={-MAX_CLIP_SHADOW_OFFSET}
											max={MAX_CLIP_SHADOW_OFFSET}
											step="1"
											class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={visualStyle.shadow.offsetY}
											oninput={(event) => handleShadowNumber('offsetY', event)}
											aria-label={t('shadowOffsetY')}
											data-shadow-offset-y
										/>
									</label>
									<label class="col-span-2 block">
										<span class="mb-1 block text-xs text-muted-foreground">
											{t('opacity')}
										</span>
										<input
											type="number"
											min="0"
											max="1"
											step="0.05"
											class="h-7 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
											value={visualStyle.shadow.opacity}
											oninput={(event) => handleShadowNumber('opacity', event)}
											aria-label={t('shadowOpacity')}
											data-shadow-opacity
										/>
									</label>
								</div>
							{/if}
						</div>
					</div>
				</section>
			{/if}

			<!-- opacity control -->
			<section>
				<div class="mb-1.5 flex items-center justify-between">
					<div class="flex items-center gap-1.5">
						<Icon icon="Droplet" class="size-3.5 text-muted-foreground" />
						<span class="text-xs font-medium text-foreground">{t('opacity')}</span>
					</div>
					<span class="text-xs text-muted-foreground tabular-nums">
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
						<Icon icon="Palette" class="size-3.5 text-muted-foreground" />
						<span class="text-xs font-medium text-foreground">{t('color')}</span>
					</div>
					<div class="flex items-center gap-2">
						<button
							class="text-xs text-muted-foreground transition-colors hover:text-foreground"
							onclick={handleCopyColor}
							aria-label={t('copyColor')}
							>{t('copy')}</button
						>
						<button
							class="text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
							onclick={handlePasteColor}
							disabled={!colorClipboard}
							aria-label={t('pasteColor')}
							>{t('paste')}</button
						>
						<button
							class="text-xs text-muted-foreground transition-colors hover:text-foreground"
							onclick={resetColorAdjust}
							aria-label={t('resetAllColor')}
							>{t('resetAll')}</button
						>
					</div>
				</div>
				<div class="mb-2 flex flex-wrap gap-1.5">
					{#each COLOR_PRESETS as preset (preset.name)}
						<button
							class={cn(
								'rounded-full border px-2 py-0.5 text-xs transition-colors',
								isPresetActive(preset.values)
									? 'border-primary bg-primary/10 text-primary'
									: 'border-border text-muted-foreground hover:text-foreground'
							)}
							onclick={() => handleColorPreset(preset.values)}
							aria-pressed={isPresetActive(preset.values)}
						>
							{t(preset.name)}
						</button>
					{/each}
				</div>
				<div class="space-y-2">
					{#each COLOR_SLIDERS as [key, label, min, max] (key)}
						<div>
							<div class="mb-1 flex items-center justify-between text-xs text-muted-foreground">
								<span>{t(label)}</span>
								<span class="flex items-center gap-1.5">
									<span class="tabular-nums">
										{currentColorAdjust[key] > 0 ? '+' : ''}{currentColorAdjust[key]}
									</span>
									<button
										class="text-muted-foreground transition-colors hover:text-foreground"
										onclick={() => handleColorSliderReset(key)}
										aria-label={t('resetX', { label: t(label) })}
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
								aria-label={t('xSlider', { label: t(label) })}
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
							<Icon icon="Wand2"
								class={cn('size-3.5', chromaEnabled ? 'text-primary' : 'text-muted-foreground')}
							/>
							<span class="text-xs font-medium text-foreground">{t('chromaKey')}</span>
						</div>
						<div class="flex items-center gap-1.5">
							{#if clip.chromaKey}
								<button
									class="text-xs text-muted-foreground transition-colors hover:text-foreground"
									onclick={handleResetChromaKey}
								>
									{t('remove')}
								</button>
							{/if}
							<Switch.Root
								size="sm"
								checked={chromaEnabled}
								onCheckedChange={handleChromaKeyToggle}
								aria-label={t('toggleChromaKey')}
							/>
						</div>
					</div>
					{#if chromaState}
						<div class="space-y-2">
							<div class="mb-1 flex items-center justify-between text-xs text-muted-foreground">
								<span>{t('keyColor')}</span>
								<span class="flex items-center gap-1.5">
									<input
										type="color"
										value={chromaState.keyColor}
										onchange={handleChromaKeyColorChange}
										class="size-4 cursor-pointer border-0 bg-transparent p-0"
										aria-label={t('chromaKeyColor')}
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
										aria-label={t('chromaKeySwatchX', { swatch })}
									></button>
								{/each}
							</div>
							{#each chromaSliderRows as row (row.key)}
								{@const rawValue =
									row.key === 'spillSuppression' ? chromaState.spill : chromaState[row.key]}
								<div>
									<div class="mb-1 flex justify-between text-xs text-muted-foreground">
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
			<section class="rounded-xl border border-border bg-card p-2.5 shadow-hw-control">
				<div class="flex items-center justify-between gap-1.5">
					<div class="flex items-center gap-1.5">
						<Icon icon="Diamond" class="size-3.5 text-muted-foreground" />
						<span class="text-xs font-medium text-foreground">{t('keyframes')}</span>
						{#if keyframeCount > 0}
							<span
								class="rounded-md bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-primary"
								data-keyframe-count
							>
								{keyframeCount}
							</span>
						{/if}
					</div>
					<div class="flex items-center gap-0.5">
						<Button
							variant="ghost"
							size="icon-xs"
							class="size-6 shrink-0"
							onclick={handleAddKeyframe}
							aria-label={t('setKeyframeAtAria', { time: clipTime.toFixed(2) })}
							title={t('setKeyframeAtShort', { time: clipTime.toFixed(2) })}
						>
							<Icon
								icon="Diamond"
								class={hasKeyframeAtCurrentTime() ? 'size-3.5 fill-current' : 'size-3.5'}
							/>
						</Button>
						{#if hasKeyframeAtCurrentTime()}
							<Button
								variant="ghost"
								size="icon-xs"
								class="size-6 shrink-0 text-muted-foreground hover:text-destructive"
								onclick={() => handleRemoveKeyframe(clipTime)}
								aria-label={t('removeKeyframesAtPlayhead')}
							>
								<Icon icon="Trash2" class="size-3.5" />
							</Button>
						{/if}
					</div>
				</div>
				<div class="mt-2 flex items-center justify-between gap-2">
					<p class="min-w-0 text-xs leading-relaxed text-muted-foreground" data-keyframe-summary>
						{#if keyframeCount > 0}
							{t('keyframeEditorSummary', {
								count: animatedPropertyCount,
								total: keyframeCount
							})}
						{:else}
							{t('noAnimationYetSetAKeyframeAtThePlayheadT')}
						{/if}
					</p>
					<Button
						variant="outline"
						size="sm"
						class="shrink-0"
						onclick={() => (keyframeEditorOpen = true)}
						data-open-keyframe-editor
					>
						<Icon icon="Workflow" class="size-3.5" />
						{t('keyframeEditorOpen')}
					</Button>
				</div>
			</section>
			</div>
			</div>
			{:else}
			<div
			class="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-muted-foreground"
			>
			<Icon icon="Diamond" class="size-6 opacity-30" />
			<span class="max-w-40 text-center text-xs leading-relaxed">{t('selectAClipToEditItsProperties')}</span>
			</div>
			{/if}

			<KeyframeEditorDialog
			bind:open={keyframeEditorOpen}
			{clip}
			{clipTime}
			onAddKeyframes={(clipId, properties, time) => onAddKeyframes(clipId, properties, time)}
			{onUpdateKeyframe}
			{onPropertyChange}
			{onSpeedCurveChange}
			/>
