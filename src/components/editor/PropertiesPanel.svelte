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
		getActiveSpeedRampPresetId,
		getConstantClipSpeed,
		isSpeedPresetActive,
		QUICK_SPEED_PRESETS,
		SPEED_RAMP_PRESETS,
		type SpeedRampPresetId
	} from '$lib/editor/speed-presets';
	import {
		clearKenBurnsFromClip,
		getActiveKenBurnsPresetId,
		KEN_BURNS_PRESETS,
		type KenBurnsPresetId
	} from '$lib/editor/ken-burns';
	import {
		getMotionPresetConflict,
		MOTION_PRESETS,
		type MotionPresetId
	} from '$lib/editor/motion-presets';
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
		getActiveWhiteBalancePresetId,
		getWhiteBalancePreset,
		WHITE_BALANCE_PRESETS,
		type WhiteBalancePreset
	} from '$lib/editor/white-balance';
	import {
		clampChromaSimilarity,
		clampChromaSmoothness,
		clampChromaSpill,
		DEFAULT_CHROMA_KEY,
		isChromaKeyActive
	} from '$lib/chroma';
	import { cloneColorGrade, DEFAULT_COLOR_GRADE, type ColorGrade } from '$lib/grading';
	import { formatTimecodeAtTime } from '$lib/export/timecode';
	import {
		LOUDNESS_PRESETS,
		normalizeLoudnessTargetLufs,
		type LoudnessPresetId
	} from '$lib/audio/loudness';
	import {
		getClipSlipLimits,
		type ClipSlipDirection,
		type ClipSlipStep
	} from '$lib/editor/clip-slip';
	import {
		type ClipRollDirection,
		type ClipRollStep,
		type ClipRollTarget
	} from '$lib/editor/clip-roll';
	import { clampBackgroundFeather, type BackgroundRemovalPhase } from '$lib/background-removal';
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
		clampDenoiseStrength,
		DEFAULT_CLIP_AUDIO_ENHANCE,
		sanitizeClipAudioEnhance,
		type ClipAudioEnhance
	} from '$lib/audio/enhance';
	import {
		clampAudioCrossfadeDuration,
		DEFAULT_AUDIO_CROSSFADE_DURATION,
		MIN_AUDIO_CROSSFADE_DURATION,
		MAX_AUDIO_CROSSFADE_DURATION
	} from '$lib/audio/crossfade';
	import {
		AUDIO_FADE_PRESETS,
		formatAudioFadeDuration,
		isAudioFadePresetActive,
		MAX_AUDIO_FADE_DURATION,
		type AudioFadeEdge
	} from '$lib/editor/audio-fade-presets';
	import {
		getAutoReframeSettings,
		supportsAutoReframe
	} from '$lib/editor/autoreframe';
	import { getRecommendedLayoutPresets, type LayoutPresetId } from '$lib/editor/layouts';
	import { CANVAS_ALIGN_ANCHORS, type CanvasAlignAnchor } from '$lib/editor/canvas-align';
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
import {
	DEFAULT_BLACK_THRESHOLD,
	DEFAULT_MIN_BLACK_DURATION,
	MAX_BLACK_DURATION,
	MAX_BLACK_THRESHOLD,
	MIN_BLACK_DURATION,
	MIN_BLACK_THRESHOLD,
	type BlackRange
} from '$lib/editor/black-frames';
	import { t } from '$lib/i18n/index.svelte';
	import type { MessageKey } from '$lib/i18n/en';
	import type { HistoryLabel } from '$lib/editor/undo-history';

	type Props = {
		selectedClipIds?: string[];
		selectedVisualClipCount?: number;
		projectAspectRatio?: { width: number; height: number };
		projectFrameRate?: number;
		projectResolution?: { width: number; height: number };
		onApplyLayout?: (presetId: LayoutPresetId) => void;
		onAlignVisual?: (anchor: CanvasAlignAnchor) => void;
		clip: Clip | null;
		isAudioClip?: boolean;
		clipTime: number;
		onPropertyChange: (
			clipId: string,
			updater: (clip: Clip) => Clip,
			historyLabel?: HistoryLabel
		) => void;
		onClipStyleChange?: (clipId: string, updater: (clip: Clip) => Clip) => void;
		onApplyClipStylePreset?: (presetId: ClipStylePresetId) => void;
		onVisualUpdate?: (clipId: string, update: { transform?: VisualTransform }) => void;
		onToggleReverse?: (clipId: string) => void;
		onSlipClip?: (direction: ClipSlipDirection, step: ClipSlipStep) => void;
		rollTarget?: ClipRollTarget | null;
		onRollClip?: (direction: ClipRollDirection, step: ClipRollStep) => void;
		timingLocked?: boolean;
		onOpenTiming?: (clipId: string) => void;
		onOpenReplaceMedia?: (clipId: string) => void;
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
		onApplySpeedRampPreset?: (presetId: SpeedRampPresetId) => void;
		onApplyKenBurns?: (presetId: KenBurnsPresetId) => void;
		onClearKenBurns?: () => void;
		onApplyMotionPreset?: (presetId: MotionPresetId) => void;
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
		clipNormalizeTargetLufs?: number;
		onClipNormalizeTargetChange?: (targetLufs: number) => void;
		onNormalizeAudio?: (clipId: string, targetLufs?: number) => void;
		onApplyAudioFadePreset?: (edge: AudioFadeEdge, seconds: number) => void;
		onAudioEnhanceChange?: (clipId: string, updater: (clip: Clip) => Clip) => void;
		audioCrossfade?: { duration: number; role: 'outgoing' | 'incoming' } | null;
		onApplyAudioCrossfade?: (clipId: string, duration: number) => void;
		onRemoveAudioCrossfade?: (clipId: string) => void;
		// silence cut
		silenceThresholdDb?: number;
		silenceMinDuration?: number;
		detectingSilence?: boolean;
		onSilenceThresholdChange?: (value: number) => void;
		onSilenceMinDurationChange?: (value: number) => void;
		onCutSilence?: () => void;
		onMarkSilences?: () => void;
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
		// black frame detection
		canDetectBlackFrames?: boolean;
		blackThreshold?: number;
		blackMinDuration?: number;
		detectingBlackFrames?: boolean;
		blackProgress?: number | null;
		blackFrameRanges?: BlackRange[];
		onBlackThresholdChange?: (value: number) => void;
		onBlackMinDurationChange?: (value: number) => void;
		onDetectBlackFrames?: () => void;
		onCancelBlackFrameDetection?: () => void;
		// regional privacy mask and auto reframe controls
		maskShape?: ClipRegionMaskShape;
		onToggleMask?: (clipId: string, shape: ClipRegionMaskShape) => void;
		onUpdateMask?: (clipId: string, patch: Partial<ClipRegionMask>) => void;
		onRemoveMask?: (clipId: string) => void;
		onAutoReframeChange?: (clipId: string, settings: AutoReframeSettings) => void;
		autoReframeProgress?: number | null;
		onMaskFollowChange?: (clipId: string, follow: boolean) => void;
		maskFollowProgress?: number | null;
		objectTrackSources?: { id: string; name: string }[];
		onObjectTrackStart?: (clipId: string, referenceClipId: string, strength: number) => void;
		onObjectTrackCancel?: () => void;
		objectTrackProgress?: number | null;
		// offline background removal
		backgroundRemovalBusy?: boolean;
		backgroundRemovalProgress?: number;
		backgroundRemovalFileName?: string | null;
		backgroundRemovalPhase?: BackgroundRemovalPhase;
		backgroundRemovalError?: string | null;
		onGenerateBackgroundMask?: (clipId: string) => void;
		onCancelBackgroundRemoval?: () => void;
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
		projectFrameRate,
		projectResolution,
		onApplyLayout = () => {},
		onAlignVisual = () => {},
		clip,
		isAudioClip = false,
		clipTime,
		onPropertyChange,
		onClipStyleChange,
		onApplyClipStylePreset = () => {},
		onVisualUpdate = () => {},
		onToggleReverse = () => {},
		onSlipClip = () => {},
		rollTarget = null,
		onRollClip = () => {},
		timingLocked = false,
		onOpenTiming = () => {},
		onOpenReplaceMedia = () => {},
		onAddKeyframe,
		onAddKeyframes,
		onRemoveKeyframesAtTime,
		onUpdateKeyframe = () => {},
		onSpeedCurveChange = () => {},
		onApplySpeedPreset = () => {},
		onApplySpeedRampPreset = () => {},
		onApplyKenBurns = () => {},
		onClearKenBurns = () => {},
		onApplyMotionPreset = () => {},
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
		clipNormalizeTargetLufs = -14,
		onClipNormalizeTargetChange = () => {},
		onNormalizeAudio = () => {},
		onAudioEnhanceChange = () => {},
		audioCrossfade = null,
		onApplyAudioCrossfade = () => {},
		onRemoveAudioCrossfade = () => {},
		maskShape = 'rect',
		onToggleMask = () => {},
		onUpdateMask = () => {},
		onRemoveMask = () => {},
		onAutoReframeChange = () => {},
		autoReframeProgress = null,
		onMaskFollowChange = () => {},
		maskFollowProgress = null,
		objectTrackSources = [],
		onObjectTrackStart = () => {},
		onObjectTrackCancel = () => {},
		objectTrackProgress = null,
		backgroundRemovalBusy = false,
		backgroundRemovalProgress = 0,
		backgroundRemovalFileName = null,
		backgroundRemovalPhase = 'loading',
		backgroundRemovalError = null,
		onGenerateBackgroundMask = () => {},
		onCancelBackgroundRemoval = () => {},
		linked = false,
		onUnlink = () => {},
		onColorPaste = () => {},
		hasStyleClipboard = false,
		stylePasteGroups = { ...DEFAULT_CLIP_STYLE_GROUPS },
		onCopyProperties = () => {},
		onPasteProperties = () => {},
		onStylePasteGroupChange = () => {},
		onApplyAudioFadePreset = () => {},
		silenceThresholdDb = -40,
		silenceMinDuration = 0.5,
		detectingSilence = false,
		onSilenceThresholdChange = () => {},
		onSilenceMinDurationChange = () => {},
		onCutSilence = () => {},
		onMarkSilences = () => {},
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
		onClearScenePreview = () => {},
		canDetectBlackFrames = false,
		blackThreshold = DEFAULT_BLACK_THRESHOLD,
		blackMinDuration = DEFAULT_MIN_BLACK_DURATION,
		detectingBlackFrames = false,
		blackProgress = null,
		blackFrameRanges = [],
		onBlackThresholdChange = () => {},
		onBlackMinDurationChange = () => {},
		onDetectBlackFrames = () => {},
		onCancelBlackFrameDetection = () => {}
	}: Props = $props();

	const MAX_FADE_DURATION = MAX_AUDIO_FADE_DURATION;
	const STYLE_GROUP_LABELS: Record<ClipStyleGroup, MessageKey> = {
		effects: 'effects',
		grading: 'advancedColorGrading',
		transform: 'transform',
		chromaMask: 'chromaKeyAndMask',
		audio: 'audioProperties'
	};
	let keyframeEditorOpen = $state(false);
	let pasteGroupsOpen = $state(true);
	let objectTrackSourceId = $state('');
	let objectTrackStrength = $state(1);
	const collapsedSections = $state<Record<string, boolean>>({});

	function toggleSection(id: string) {
		collapsedSections[id] = !collapsedSections[id];
	}
	const hasEnabledPasteGroup = $derived(CLIP_STYLE_GROUPS.some((group) => stylePasteGroups[group]));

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

	function handleSpeedRampPreset(presetId: SpeedRampPresetId) {
		if (!clip) return;
		sound.select();
		onApplySpeedRampPreset(presetId);
	}

	function handleKenBurnsPreset(presetId: KenBurnsPresetId) {
		if (!clip) return;
		sound.select();
		onApplyKenBurns(presetId);
	}

	function handleClearKenBurns() {
		if (!clip) return;
		sound.select();
		onClearKenBurns();
	}

	function handleMotionPreset(presetId: MotionPresetId) {
		if (!clip) return;
		sound.select();
		onApplyMotionPreset(presetId);
	}

	function handleClipColorLabel(colorLabel: ClipColorOptionId) {
		if (!clip) return;
		sound.select();
		onApplyClipColorLabel(colorLabel);
	}

	const activeClipColorLabel = $derived(clip ? getClipColorLabel(clip) : 'none');
	const speedCurve = $derived<SpeedCurvePoint[]>(clip ? getClipSpeedCurve(clip) : []);
	const activePresetSpeed = $derived(clip ? getConstantClipSpeed(clip) : null);
	const activeRampPresetId = $derived(
		clip ? getActiveSpeedRampPresetId(clip, projectFrameRate ?? 30) : null
	);
	const activeKenBurnsPresetId = $derived(
		clip ? getActiveKenBurnsPresetId(clip, projectFrameRate ?? 30) : null
	);
	const hasKenBurnsMotion = $derived(Boolean(clip && clearKenBurnsFromClip(clip) !== clip));
	const motionPresetConflict = $derived(
		clip ? getMotionPresetConflict(clip, projectFrameRate ?? 30) : null
	);
	const activeMotionPresetId = $derived(motionPresetConflict?.activePresetId ?? null);
	const hasMotionPresetKeyframes = $derived(motionPresetConflict?.hasTransformKeyframes ?? false);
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
			if (effect.custom) return [{ ...effect, name: effect.custom.name }];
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

	function handleBackgroundRemovalToggle(checked: boolean) {
		if (!clip || !clip.backgroundRemoval) return;
		if (checked) sound.toggleOn();
		else sound.toggleOff();
		onPropertyChange(clip.id, (current) =>
			current.backgroundRemoval
				? {
						...current,
						backgroundRemoval: { ...current.backgroundRemoval, enabled: checked }
					}
				: current
		);
	}

	function handleBackgroundRemovalFeather(event: Event) {
		if (!clip) return;
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		onPropertyChange(clip.id, (current) =>
			current.backgroundRemoval
				? {
						...current,
						backgroundRemoval: {
							...current.backgroundRemoval,
							feather: clampBackgroundFeather(value)
						}
					}
				: current
		);
	}

	function handleRemoveBackgroundRemoval() {
		if (!clip) return;
		sound.select();
		onPropertyChange(clip.id, (current) => {
			if (!current.backgroundRemoval) return current;
			const next = { ...current };
			delete next.backgroundRemoval;
			return next;
		});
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

	function handleObjectTrackStrength(event: Event) {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		objectTrackStrength = Math.min(1.5, Math.max(0, value));
	}

	function handleObjectTrackStart() {
		if (!clip || !selectedObjectTrackSourceId) return;
		sound.select();
		onObjectTrackStart(clip.id, selectedObjectTrackSourceId, objectTrackStrength);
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

	function loudnessPresetLabel(id: LoudnessPresetId): string {
		if (id === 'streaming') return t('loudnessPresetStreaming');
		if (id === 'podcast') return t('loudnessPresetPodcast');
		return t('loudnessPresetBroadcast');
	}

	function handleNormalizeTargetChange(event: Event) {
		const target = normalizeLoudnessTargetLufs(
			Number((event.currentTarget as HTMLSelectElement).value)
		);
		sound.select();
		onClipNormalizeTargetChange(target);
	}

	function handleNormalizeLoudness() {
		if (!clip || !canNormalizeAudio || normalizing) return;
		sound.select();
		onNormalizeAudio(clip.id, normalizeTargetLufs);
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

	function handleAudioFadePreset(edge: AudioFadeEdge, seconds: number) {
		if (!clip || !canNormalizeAudio) return;
		sound.select();
		onApplyAudioFadePreset(edge, seconds);
	}

	function handleCrossfadeDurationChange(event: Event) {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		crossfadeDuration = clampAudioCrossfadeDuration(value);
	}

	function handleApplyAudioCrossfade() {
		if (!clip) return;
		sound.select();
		onApplyAudioCrossfade(clip.id, clampAudioCrossfadeDuration(crossfadeDuration));
	}

	function handleRemoveAudioCrossfade() {
		if (!clip) return;
		sound.select();
		onRemoveAudioCrossfade(clip.id);
	}

	function updateAudioEnhance(patch: Partial<ClipAudioEnhance>) {
		if (!clip) return;
		onAudioEnhanceChange(clip.id, (currentClip) => ({
			...currentClip,
			audioEnhance: {
				...(sanitizeClipAudioEnhance(currentClip.audioEnhance) ?? DEFAULT_CLIP_AUDIO_ENHANCE),
				...patch
			}
		}));
	}

	function handleDenoiseToggle(enabled: boolean) {
		if (enabled) sound.toggleOn();
		else sound.toggleOff();
		updateAudioEnhance({ denoise: enabled });
	}

	function handleDenoiseStrengthChange(event: Event) {
		const value = clampDenoiseStrength(Number((event.currentTarget as HTMLInputElement).value));
		updateAudioEnhance({ denoise: true, denoiseStrength: value });
	}

	function handleIsolateVoiceToggle(enabled: boolean) {
		if (enabled) sound.toggleOn();
		else sound.toggleOff();
		updateAudioEnhance({ isolateVoice: enabled });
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
		if (hasUnifiedKeyframes() && key !== 'temperature' && key !== 'tint') {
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
		['tint', 'tint', -100, 100],
		['hue', 'hue', -180, 180]
	] as const;

	// presets only write the simple sliders, so the user can adjust after tapping
	const COLOR_PRESETS: { name: MessageKey; values: Partial<ColorAdjust> }[] = [
		{ name: 'none', values: { tint: 0 } },
		{ name: 'warm', values: { temperature: 45, tint: 0, saturation: 12 } },
		{ name: 'cool', values: { temperature: -45, tint: 0, saturation: 12 } },
		{ name: 'mono', values: { tint: 0, saturation: -100, contrast: 12 } },
		{ name: 'vivid', values: { tint: 0, saturation: 45, contrast: 18 } }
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
		const keys = ['brightness', 'contrast', 'saturation', 'temperature', 'tint'] as const;
		return keys.every((key) => {
			const wanted = values[key] ?? 0;
			const base = key === 'temperature' || key === 'tint' ? (current[key] ?? 0) : current[key];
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
				temperature: values.temperature ?? 0,
				tint: values.tint ?? 0
			}
		}));
	}

	function handleColorSliderReset(key: keyof ColorAdjust) {
		if (!clip) return;
		sound.select();
		if (hasUnifiedKeyframes() && key !== 'temperature' && key !== 'tint') {
			onAddKeyframe(clip.id, key, 0, clipTime);
			return;
		}
		onPropertyChange(clip.id, (c) => ({
			...c,
			colorAdjust: { ...(c.colorAdjust ?? DEFAULT_COLOR_ADJUST), [key]: 0 }
		}));
	}

	function handleWhiteBalancePreset(preset: WhiteBalancePreset) {
		if (!clip) return;
		sound.select();
		// temperature and tint change together as one history step
		onPropertyChange(
			clip.id,
			(c) => ({
				...c,
				colorAdjust: {
					...(c.colorAdjust ?? DEFAULT_COLOR_ADJUST),
					temperature: preset.temperature,
					tint: preset.tint
				}
			}),
			'historyWhiteBalance'
		);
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

	function handleGradeChange(
		updater: (grade: ColorGrade) => ColorGrade,
		historyLabel?: HistoryLabel
	) {
		if (!clip) return;
		onPropertyChange(
			clip.id,
			(c) => ({
				...c,
				colorGrade: updater(c.colorGrade ?? cloneColorGrade(DEFAULT_COLOR_GRADE))
			}),
			historyLabel
		);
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
	const normalizeTargetLufs = $derived(normalizeLoudnessTargetLufs(clipNormalizeTargetLufs));
	const currentMuted = $derived(clip?.audioMuted === true);
	const currentFadeIn = $derived(currentVisualState.audioFadeIn);
	const currentFadeOut = $derived(currentVisualState.audioFadeOut);
	const hasAudioCrossfade = $derived(Boolean(audioCrossfade));
	let crossfadeDuration = $state(DEFAULT_AUDIO_CROSSFADE_DURATION);
	let crossfadeSyncKey = '';
	$effect(() => {
		const key = `${clip?.id ?? ''}:${audioCrossfade?.duration ?? ''}:${audioCrossfade?.role ?? ''}`;
		if (key === crossfadeSyncKey) return;
		crossfadeSyncKey = key;
		crossfadeDuration = audioCrossfade?.duration ?? DEFAULT_AUDIO_CROSSFADE_DURATION;
	});
	const currentDuckAmountDb = $derived(clip ? getDuckAmountDb(clip) : DUCKING_DEFAULT_DB);
	const currentAudioEnhance = $derived(
		sanitizeClipAudioEnhance(clip?.audioEnhance) ?? DEFAULT_CLIP_AUDIO_ENHANCE
	);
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

	const ALIGN_LABEL_KEYS: Record<CanvasAlignAnchor, MessageKey> = {
		'top-left': 'alignTopLeft',
		top: 'alignTop',
		'top-right': 'alignTopRight',
		left: 'alignLeft',
		center: 'alignCenter',
		right: 'alignRight',
		'bottom-left': 'alignBottomLeft',
		bottom: 'alignBottom',
		'bottom-right': 'alignBottomRight'
	};

	function handleAlignVisual(anchor: CanvasAlignAnchor) {
		if (layoutClipCount < 1) return;
		sound.select();
		onAlignVisual(anchor);
	}
	const currentOpacity = $derived(currentVisualState.opacity);
	const currentColorAdjust = $derived(currentVisualState.colorAdjust);
	const activeWhiteBalanceId = $derived(getActiveWhiteBalancePresetId(currentColorAdjust));
	const activeWhiteBalance = $derived(
		activeWhiteBalanceId ? getWhiteBalancePreset(activeWhiteBalanceId) : null
	);
	const keyframeTimes = $derived(clip ? getClipKeyframeTimes(clip) : []);
	const currentFraming = $derived(clip ? getClipFraming(clip) : DEFAULT_CLIP_FRAMING);
	const currentBlendMode = $derived(currentVisualTransform.blendMode);
	const currentMask = $derived(currentVisualTransform.mask);
	const regionMask = $derived(clip?.mask ?? null);
	const backgroundRemoval = $derived(clip?.backgroundRemoval ?? null);
	const autoReframe = $derived(clip ? getAutoReframeSettings(clip) : null);
	const canAutoReframe = $derived(Boolean(clip && supportsAutoReframe(clip)));
	const canObjectTrack = $derived(Boolean(clip && !isAudioClip && !clip.sequence));
	const objectTrackSourceOptions = $derived(
		clip ? objectTrackSources.filter((source) => source.id !== clip.id) : []
	);
	const selectedObjectTrackSourceId = $derived(
		objectTrackSourceOptions.some((source) => source.id === objectTrackSourceId)
			? objectTrackSourceId
			: (objectTrackSourceOptions[0]?.id ?? '')
	);
	const selectedObjectTrackSourceName = $derived(
		objectTrackSourceOptions.find((source) => source.id === selectedObjectTrackSourceId)?.name ?? ''
	);
	const hasMediaAsset = $derived(Boolean(clip?.assetId));
	const slipLimits = $derived(clip ? getClipSlipLimits(clip) : null);
	const slipSourceStart = $derived(clip?.sourceStart ?? 0);
	const slipSourceEnd = $derived.by(() => {
		if (!clip || !slipLimits) return 0;
		const end = slipSourceStart + slipLimits.sourceWindow;
		return typeof clip.sourceDuration === 'number' && Number.isFinite(clip.sourceDuration)
			? Math.min(clip.sourceDuration, end)
			: end;
	});
	const canSlipSource = $derived(hasMediaAsset);
	const canSlipBackward = $derived(canSlipSource && slipSourceStart > 1e-6);
	const canSlipForward = $derived(
		canSlipSource && slipLimits ? slipSourceStart < slipLimits.maxSourceStart - 1e-6 : false
	);
	const slipFrameRate = $derived(projectFrameRate ?? 30);

	function formatSourceTime(seconds: number): string {
		return formatTimecodeAtTime(seconds, slipFrameRate);
	}

	function handleSlipClip(direction: ClipSlipDirection, step: ClipSlipStep) {
		if (!clip || !canSlipSource) return;
		if (direction === 'backward' && !canSlipBackward) return;
		if (direction === 'forward' && !canSlipForward) return;
		sound.select();
		onSlipClip(direction, step);
	}
	const rollBoundary = $derived(rollTarget?.boundary ?? 0);
	const canRollBackward = $derived(
		Boolean(rollTarget && !rollTarget.locked && rollTarget.boundary > rollTarget.minBoundary + 1e-6)
	);
	const canRollForward = $derived(
		Boolean(rollTarget && !rollTarget.locked && rollTarget.boundary < rollTarget.maxBoundary - 1e-6)
	);

	function handleRollClip(direction: ClipRollDirection, step: ClipRollStep) {
		if (!rollTarget || rollTarget.locked) return;
		if (direction === 'backward' && !canRollBackward) return;
		if (direction === 'forward' && !canRollForward) return;
		sound.select();
		onRollClip(direction, step);
	}

	function handleOpenTiming() {
		if (!clip || timingLocked) return;
		sound.select();
		onOpenTiming(clip.id);
	}

	function handleOpenReplaceMedia() {
		if (!clip || !hasMediaAsset || timingLocked) return;
		sound.select();
		onOpenReplaceMedia(clip.id);
	}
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

{#snippet sectionToggle(id: string, label: string, icon: string, meta: string)}
	<button
		type="button"
		class="hw-section-toggle"
		aria-expanded={collapsedSections[id] !== true}
		onclick={() => toggleSection(id)}
	>
		{#if icon}
			<Icon {icon} class="size-3.5 shrink-0 text-muted-foreground" />
		{/if}
		<span class="hw-section-label">{label}</span>
		{#if meta}
			<span class="hw-section-meta">{meta}</span>
		{/if}
	</button>
{/snippet}

{#snippet sectionChevron(id: string, label: string)}
	<button
		type="button"
		class="hw-section-chevron"
		aria-expanded={collapsedSections[id] !== true}
		aria-label={label}
		onclick={() => toggleSection(id)}
	>
		<Icon icon={collapsedSections[id] === true ? 'ChevronRight' : 'ChevronDown'} class="size-3.5" />
	</button>
{/snippet}

{#snippet sectionHeader(id: string, label: string, icon: string, meta: string)}
	<div class="hw-section-head">
		{@render sectionToggle(id, label, icon, meta)}
		{@render sectionChevron(id, label)}
	</div>
{/snippet}

{#if clip}
	<div class="hw-inspector">
		<!-- clip meta -->
		<div class="hw-clip-meta">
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
				<button type="button" onclick={onUnlink} class="hw-link-danger">
					{t('unlink')}
				</button>
			{/if}
		</div>

		<div class="hw-sections">
			{#if hasMediaAsset}
				<section
					class="hw-section"
					data-section="replaceMedia"
					data-replace-media-section
					data-collapsed={collapsedSections.replaceMedia === true}
				>
					{@render sectionHeader('replaceMedia', t('media'), 'ArrowLeftRight', '')}
					<div class="hw-stack">
						<Button
							variant="outline"
							size="sm"
							class="hw-action-button"
							onclick={handleOpenReplaceMedia}
							disabled={timingLocked}
							data-open-replace-media
						>
							<Icon icon="ArrowLeftRight" class="size-3.5" />
							{t('clipReplace')}
						</Button>
						{#if timingLocked}
							<p class="text-[11px] text-muted-foreground" data-replace-media-locked>
								{t('clipReplaceLocked')}
							</p>
						{/if}
					</div>
				</section>
			{/if}
			<section
				class="hw-section"
				data-section="timing"
				data-timing-section
				data-timing-locked={timingLocked}
				data-collapsed={collapsedSections.timing === true}
			>
				{@render sectionHeader('timing', t('clipTiming'), 'Clock', '')}
				<div class="hw-stack">
					<div class="hw-label-row">
						<span>{t('clipTimingStart')}</span>
						<span
							class="font-mono text-[11px] tabular-nums"
							data-clip-start-time={clip.startTime}
							title={`${clip.startTime.toFixed(3)} s`}>{formatSourceTime(clip.startTime)}</span
						>
					</div>
					<div class="hw-label-row">
						<span>{t('clipTimingDuration')}</span>
						<span
							class="font-mono text-[11px] tabular-nums"
							data-clip-duration={clip.duration}
							title={`${clip.duration.toFixed(3)} s`}>{formatSourceTime(clip.duration)}</span
						>
					</div>
					<Button
						variant="outline"
						size="sm"
						class="hw-action-button"
						onclick={handleOpenTiming}
						disabled={timingLocked}
						data-open-timing
					>
						<Icon icon="Clock" class="size-3.5" />
						{t('clipTimingOpen')}
					</Button>
					{#if timingLocked}
						<p class="text-[11px] text-muted-foreground" data-timing-locked>
							{t('clipTimingLocked')}
						</p>
					{/if}
				</div>
			</section>

			<section
				class="hw-section"
				data-clip-color-labels
				data-section="colorLabel"
				data-collapsed={collapsedSections.colorLabel === true}
			>
				{@render sectionHeader('colorLabel', t('colorLabel'), 'Palette', '')}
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

			{#if hasMediaAsset}
				<section
					class="hw-section"
					data-section="slip"
					data-slip-section
					data-collapsed={collapsedSections.slip === true}
				>
					{@render sectionHeader('slip', t('slipSource'), 'ArrowLeftRight', '')}
					<div class="hw-stack">
						<div class="hw-label-row">
							<span>{t('slipSourceWindow')}</span>
							<span class="flex items-center gap-0.5 font-mono text-[11px] tabular-nums">
								<span data-slip-source-start={slipSourceStart}
									>{formatSourceTime(slipSourceStart)}</span
								>
								<span aria-hidden="true">–</span>
								<span data-slip-source-end={slipSourceEnd}>{formatSourceTime(slipSourceEnd)}</span>
							</span>
						</div>
						<div
							class="grid grid-cols-4 gap-1"
							role="group"
							aria-label={t('slipSource')}
							data-slip-controls
						>
							<button
								type="button"
								class="rounded-md border border-border bg-background px-1 py-1 text-[11px] font-medium tabular-nums text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
								disabled={!canSlipBackward}
								aria-label={t('slipBackSecond')}
								title={t('slipBackSecond')}
								data-slip-back-second
								onclick={() => handleSlipClip('backward', 'second')}
							>
								−1s
							</button>
							<button
								type="button"
								class="rounded-md border border-border bg-background px-1 py-1 text-[11px] font-medium tabular-nums text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
								disabled={!canSlipBackward}
								aria-label={t('slipBackFrame')}
								title={t('slipBackFrame')}
								data-slip-back-frame
								onclick={() => handleSlipClip('backward', 'frame')}
							>
								−1f
							</button>
							<button
								type="button"
								class="rounded-md border border-border bg-background px-1 py-1 text-[11px] font-medium tabular-nums text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
								disabled={!canSlipForward}
								aria-label={t('slipForwardFrame')}
								title={t('slipForwardFrame')}
								data-slip-forward-frame
								onclick={() => handleSlipClip('forward', 'frame')}
							>
								+1f
							</button>
							<button
								type="button"
								class="rounded-md border border-border bg-background px-1 py-1 text-[11px] font-medium tabular-nums text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
								disabled={!canSlipForward}
								aria-label={t('slipForwardSecond')}
								title={t('slipForwardSecond')}
								data-slip-forward-second
								onclick={() => handleSlipClip('forward', 'second')}
							>
								+1s
							</button>
						</div>
					</div>
				</section>
			{/if}

			{#if rollTarget}
				<section
					class="hw-section"
					data-section="roll"
					data-roll-section
					data-roll-locked={rollTarget.locked}
					data-collapsed={collapsedSections.roll === true}
				>
					{@render sectionHeader('roll', t('rollEdit'), 'ArrowLeftRight', '')}
					<div class="hw-stack">
						<div class="hw-label-row">
							<span>{t('rollCut')}</span>
							<span
								class="font-mono text-[11px] tabular-nums"
								data-roll-boundary={rollBoundary}>{formatSourceTime(rollBoundary)}</span
							>
						</div>
						<div
							class="grid grid-cols-4 gap-1"
							role="group"
							aria-label={t('rollEdit')}
							data-roll-controls
						>
							<button
								type="button"
								class="rounded-md border border-border bg-background px-1 py-1 text-[11px] font-medium tabular-nums text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
								disabled={!canRollBackward}
								aria-label={t('rollBackSecond')}
								title={t('rollBackSecond')}
								data-roll-back-second
								onclick={() => handleRollClip('backward', 'second')}
							>
								−1s
							</button>
							<button
								type="button"
								class="rounded-md border border-border bg-background px-1 py-1 text-[11px] font-medium tabular-nums text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
								disabled={!canRollBackward}
								aria-label={t('rollBackFrame')}
								title={t('rollBackFrame')}
								data-roll-back-frame
								onclick={() => handleRollClip('backward', 'frame')}
							>
								−1f
							</button>
							<button
								type="button"
								class="rounded-md border border-border bg-background px-1 py-1 text-[11px] font-medium tabular-nums text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
								disabled={!canRollForward}
								aria-label={t('rollForwardFrame')}
								title={t('rollForwardFrame')}
								data-roll-forward-frame
								onclick={() => handleRollClip('forward', 'frame')}
							>
								+1f
							</button>
							<button
								type="button"
								class="rounded-md border border-border bg-background px-1 py-1 text-[11px] font-medium tabular-nums text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
								disabled={!canRollForward}
								aria-label={t('rollForwardSecond')}
								title={t('rollForwardSecond')}
								data-roll-forward-second
								onclick={() => handleRollClip('forward', 'second')}
							>
								+1s
							</button>
						</div>
					</div>
				</section>
			{/if}

			<section class="hw-section hw-actions" data-clip-properties-actions>
				<div class="hw-stack">
					<Button
						variant="outline"
						size="sm"
						class="hw-action-button"
						onclick={handleCopyProperties}
						data-copy-properties
					>
						<Icon icon="Copy" class="size-3.5" />
						{t('copyProperties')}
					</Button>
					<Button
						variant="outline"
						size="sm"
						class="hw-action-button"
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
					class="hw-disclosure"
					onclick={() => (pasteGroupsOpen = !pasteGroupsOpen)}
					aria-expanded={pasteGroupsOpen}
					data-toggle-paste-groups
				>
					<span>{t('pastePropertiesGroups')}</span>
					<Icon icon={pasteGroupsOpen ? 'ChevronUp' : 'ChevronDown'} class="size-3" />
				</button>
				{#if pasteGroupsOpen}
					<div class="hw-subgroup mt-1.5" data-paste-property-groups>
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
				<section
					class="hw-section"
					data-scene-detect-section
					data-section="scenes"
					data-collapsed={collapsedSections.scenes === true}
				>
					{@render sectionHeader('scenes', t('sceneDetection'), 'Clapperboard', '')}
					<div class="hw-stack">
						{#if canDetectScenes}
							<div>
								<div class="hw-label-row">
									<span>{t('sceneThreshold')}</span>
									<span class="tabular-nums">{Math.round(sceneThreshold * 100)}%</span>
								</div>
								<input
									type="range"
									min={MIN_SCENE_THRESHOLD}
									max={MAX_SCENE_THRESHOLD}
									step="0.01"
									value={sceneThreshold}
									oninput={(event) => onSceneThresholdChange(Number(event.currentTarget.value))}
									class="hw-range"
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
								<div class="hw-label-row">
									<span>{t('detectingScenes')}</span>
									<span class="tabular-nums">
										{Math.round((sceneProgress ?? 0) * 100)}%
									</span>
								</div>
								<div class="hw-progress">
									<div
										class="h-full bg-primary transition-[width] duration-150"
										style:width={`${Math.round((sceneProgress ?? 0) * 100)}%`}
									></div>
								</div>
							</div>
							<Button variant="outline" size="sm" class="w-full" onclick={onCancelSceneDetection}>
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

			{#if canDetectBlackFrames || detectingBlackFrames || blackFrameRanges.length > 0}
				<!-- black frame detection -->
				<section
					class="hw-section"
					data-black-frame-section
					data-section="blackFrames"
					data-collapsed={collapsedSections.blackFrames === true}
				>
					{@render sectionHeader('blackFrames', t('blackFrameDetection'), 'Moon', '')}
					<div class="hw-stack">
						{#if canDetectBlackFrames}
							<div>
								<div class="hw-label-row">
									<span>{t('blackFrameThreshold')}</span>
									<span class="tabular-nums">{Math.round(blackThreshold * 100)}%</span>
								</div>
								<input
									type="range"
									min={MIN_BLACK_THRESHOLD}
									max={MAX_BLACK_THRESHOLD}
									step="0.01"
									value={blackThreshold}
									oninput={(event) => onBlackThresholdChange(Number(event.currentTarget.value))}
									class="hw-range"
									aria-label={t('blackFrameThreshold')}
									disabled={detectingBlackFrames}
									data-black-threshold
								/>
							</div>
							<div>
								<div class="hw-label-row">
									<span>{t('blackFrameMinDuration')}</span>
									<span class="tabular-nums">{blackMinDuration.toFixed(2)}s</span>
								</div>
								<input
									type="range"
									min={MIN_BLACK_DURATION}
									max={MAX_BLACK_DURATION}
									step="0.05"
									value={blackMinDuration}
									oninput={(event) => onBlackMinDurationChange(Number(event.currentTarget.value))}
									class="hw-range"
									aria-label={t('blackFrameMinDuration')}
									disabled={detectingBlackFrames}
									data-black-min-duration
								/>
							</div>
							<p class="text-xs leading-snug text-muted-foreground">
								{t('blackFrameDetectionDescription')}
							</p>
						{/if}
						{#if detectingBlackFrames}
							<div>
								<div class="hw-label-row">
									<span>{t('detectingBlackFrames')}</span>
									<span class="tabular-nums">
										{Math.round((blackProgress ?? 0) * 100)}%
									</span>
								</div>
								<div class="hw-progress" data-black-progress>
									<div
										class="h-full bg-primary transition-[width] duration-150"
										style:width={`${Math.round((blackProgress ?? 0) * 100)}%`}
									></div>
								</div>
							</div>
							<Button
								variant="outline"
								size="sm"
								class="w-full"
								onclick={onCancelBlackFrameDetection}
								data-cancel-black-frames
							>
								<Icon icon="X" class="size-3.5" />
								{t('cancel')}
							</Button>
						{:else}
							<Button
								variant="outline"
								size="sm"
								class="w-full"
								onclick={onDetectBlackFrames}
								disabled={!canDetectBlackFrames}
								data-detect-black-frames
							>
								<Icon icon="Moon" class="size-3.5" />
								{t('findBlackFrames')}
							</Button>
						{/if}
						{#if blackFrameRanges.length > 0 && !detectingBlackFrames}
							<div
								class="rounded-lg border border-sky-400/40 bg-sky-400/10 px-2.5 py-2 text-xs"
								data-black-ranges-summary
							>
								<div class="font-medium text-foreground">
									{t('blackRangesFound', { count: blackFrameRanges.length })}
								</div>
								<ul
									class="mt-1.5 max-h-32 space-y-0.5 overflow-y-auto font-mono text-[11px] text-muted-foreground"
									data-black-range-list
								>
									{#each blackFrameRanges as range, index (`${range.start}-${range.end}-${index}`)}
										<li
											data-black-range-row
											data-black-range-start={range.start}
											data-black-range-end={range.end}
										>
											{formatSourceTime(range.start)} – {formatSourceTime(range.end)}
										</li>
									{/each}
								</ul>
							</div>
						{/if}
					</div>
				</section>
			{/if}

			{#if hasMediaAsset}
				<!-- silence cut -->
				<section
					class="hw-section"
					data-section="silence"
					data-collapsed={collapsedSections.silence === true}
				>
					{@render sectionHeader('silence', t('silence'), 'AudioWaveform', '')}
					<div class="hw-stack">
						<div>
							<div class="hw-label-row">
								<span>{t('threshold')}</span>
								<span class="tabular-nums">{silenceThresholdDb} dB</span>
							</div>
							<input
								type="range"
								min="-60"
								max="-10"
								step="1"
								value={silenceThresholdDb}
								oninput={(event) => onSilenceThresholdChange(Number(event.currentTarget.value))}
								class="hw-range"
								aria-label={t('silenceThreshold')}
							/>
						</div>
						<div>
							<div class="hw-label-row">
								<span>{t('shortest')}</span>
								<span class="tabular-nums">{silenceMinDuration.toFixed(1)}s</span>
							</div>
							<input
								type="range"
								min="0.1"
								max="3"
								step="0.1"
								value={silenceMinDuration}
								oninput={(event) => onSilenceMinDurationChange(Number(event.currentTarget.value))}
								class="hw-range"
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
						<Button
							variant="outline"
							size="sm"
							class="w-full"
							onclick={onMarkSilences}
							disabled={detectingSilence}
						>
							<Icon icon="BookMarked" class="size-3.5" />
							{t('markSilences')}
						</Button>
					</div>
				</section>
			{/if}

			{#if hasMediaAsset}
				<!-- rhythm and beat detection -->
				<section
					class="hw-section"
					data-beat-detection
					data-section="rhythm"
					data-collapsed={collapsedSections.rhythm === true}
				>
					{@render sectionHeader('rhythm', t('rhythm'), 'Music2', '')}
					<div class="hw-stack">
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
							<div class="hw-readout" data-beat-result>
								<div class="flex items-center justify-between">
									<span class="text-muted-foreground">{t('detectedTempo')}</span>
									<span class="font-medium text-foreground tabular-nums" data-beat-bpm>
										{beatBpm.toFixed(1)} BPM
									</span>
								</div>
								<div class="mt-1 flex items-center justify-between">
									<span class="text-muted-foreground">{t('beatCountLabel')}</span>
									<span class="font-medium text-foreground tabular-nums" data-beat-count>
										{beatCount}
									</span>
								</div>
							</div>
							<div class="grid grid-cols-2 gap-1.5">
								<Button size="sm" onclick={onAddBeatMarkers} data-add-beat-markers>
									<Icon icon="MapPin" class="size-3.5" />
									{t('addAsMarkers')}
								</Button>
								<Button variant="outline" size="sm" onclick={onSplitAtBeats} data-split-at-beats>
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
				<section
					class="hw-section"
					data-section="shape"
					data-collapsed={collapsedSections.shape === true}
				>
					{@render sectionHeader('shape', t('shape'), 'Square', '')}
					<div class="hw-stack">
						<div>
							<div class="mb-1 text-xs text-muted-foreground">{t('type')}</div>
							<Select.Root
								type="single"
								value={shapeStyle.kind}
								onValueChange={(value) => {
									if (value) setShapeKind(value as ShapeKind);
								}}
							>
								<Select.Trigger size="sm" class="hw-select">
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
							<div class="hw-subgroup">
								<div class="flex items-center justify-between">
									<span class="hw-field-label">{t('fill')}</span>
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
											class="hw-color"
											value={shapeStyle.fill}
											oninput={(event) => updateShapeStyle({ fill: event.currentTarget.value })}
											aria-label={t('shapeFillColor')}
										/>
									</label>
								{/if}
							</div>

							<div class="hw-subgroup">
								<div class="flex items-center justify-between">
									<span class="hw-field-label">{t('stroke')}</span>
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
												class="hw-color"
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
												class="hw-input"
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
										class="hw-color"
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
										class="hw-input"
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
										class="hw-input"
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
									class="hw-input"
									value={shapeStyle.opacity}
									oninput={(event) => handleShapeNumber('opacity', event.currentTarget.value, 0, 1)}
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
									class="hw-input"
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
				<section
					class="hw-section"
					data-section="text"
					data-collapsed={collapsedSections.text === true}
				>
					{@render sectionHeader('text', t('text'), 'Type', '')}
					<div class="hw-stack">
						<textarea
							class="hw-textarea"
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
								<Select.Trigger size="sm" class="hw-select">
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
									class="hw-input"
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
									<Select.Trigger size="sm" class="hw-select">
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
								<span class="hw-field-label">{t('italic')}</span>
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
									class="hw-color"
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
									class="hw-input"
									value={titleStyle.opacity ?? 1}
									oninput={(event) => handleTitleNumber('opacity', event.currentTarget.value, 0, 1)}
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
									class="hw-input"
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
									class="hw-input"
									value={titleStyle.letterSpacing ?? 0}
									oninput={(event) =>
										handleTitleNumber('letterSpacing', event.currentTarget.value, -20, 80)}
									aria-label={t('letterSpacing')}
								/>
							</label>
						</div>

						<!-- background box -->
						<div class="hw-subgroup">
							<div class="flex items-center justify-between">
								<span class="hw-field-label">{t('backgroundBox')}</span>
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
											class="hw-color"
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
											class="hw-input"
											value={titleStyle.backgroundPadding ?? 12}
											oninput={(event) =>
												handleTitleNumber('backgroundPadding', event.currentTarget.value, 0, 120)}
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
											class="hw-input"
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
						<div class="hw-subgroup">
							<div class="flex items-center justify-between">
								<span class="hw-field-label">{t('stroke')}</span>
								<Switch.Root
									size="sm"
									checked={(titleStyle.outlineWidth ?? 0) > 0}
									onCheckedChange={(checked) => updateTitleStyle({ outlineWidth: checked ? 2 : 0 })}
								/>
							</div>
							{#if (titleStyle.outlineWidth ?? 0) > 0}
								<div class="mt-2 grid grid-cols-2 gap-2">
									<label class="block">
										<span class="mb-1 block text-xs text-muted-foreground">{t('color')}</span>
										<input
											type="color"
											class="hw-color"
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
											class="hw-input"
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
						<div class="hw-subgroup">
							<div class="flex items-center justify-between">
								<span class="hw-field-label">{t('shadow')}</span>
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
											class="hw-color"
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
											class="hw-input"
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
											class="hw-input"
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
											class="hw-input"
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
			<section
				class="hw-section"
				data-section="speed"
				data-collapsed={collapsedSections.speed === true}
			>
				{@render sectionHeader('speed', t('speed'), 'Gauge', '')}
				<Select.Root type="single" value={String(currentSpeed)} onValueChange={handleSpeedChange}>
					<Select.Trigger size="sm" class="hw-select">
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
				{#if hasMediaAsset && !isAudioClip}
					<div class="mt-2" data-speed-ramp-presets>
						<span class="mb-1 block text-xs text-muted-foreground">{t('speedRamp')}</span>
						<div class="grid grid-cols-2 gap-1" role="group" aria-label={t('speedRamp')}>
							{#each SPEED_RAMP_PRESETS as preset (preset.id)}
								{@const active = activeRampPresetId === preset.id}
								<button
									type="button"
									class={cn(
										'h-[30px] truncate rounded-md border px-1.5 text-[11px] font-medium transition-colors',
										active
											? 'border-primary bg-primary/10 text-primary'
											: 'border-border bg-background text-muted-foreground hover:border-primary/60 hover:text-foreground'
									)}
									aria-pressed={active}
									aria-label={t(preset.labelKey)}
									title={t(preset.descriptionKey)}
									data-speed-ramp-preset={preset.id}
									onclick={() => handleSpeedRampPreset(preset.id)}
								>
									{t(preset.labelKey)}
								</button>
							{/each}
						</div>
					</div>
				{/if}
				{#if hasMediaAsset}
					<div class="hw-control-row">
						<div class="flex items-center gap-1.5">
							<Icon
								icon="FlipHorizontal2"
								class={cn(
									'size-3.5',
									clip.reversed === true ? 'text-primary' : 'text-muted-foreground'
								)}
							/>
							<span class="hw-field-label">{t('reversePlayback')}</span>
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
				<section
					class="hw-section"
					data-section="transition"
					data-collapsed={collapsedSections.transition === true}
				>
					<div class="hw-section-head">
						{@render sectionToggle('transition', t('transition'), '', '')}
						<div class="hw-section-actions">
							<button
								type="button"
								class="hw-icon-danger"
								onclick={() => onRemoveTransition(clip.id)}
								aria-label={t('removeTransition')}
							>
								<Icon icon="Trash2" class="size-3.5" />
							</button>
						</div>
						{@render sectionChevron('transition', t('transition'))}
					</div>
					<div class="grid grid-cols-[1fr_4rem] gap-1.5">
						<select
							class="hw-select"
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
							class="hw-input"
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
				<section
					class="hw-section"
					data-section="effects"
					data-collapsed={collapsedSections.effects === true}
				>
					{@render sectionHeader('effects', t('effects'), '', String(appliedEffects.length))}
					<div class="space-y-1.5">
						{#each appliedEffects as effect (effect.id)}
							<div class="hw-effect-row">
								<div class="flex items-center justify-between gap-1">
									<span class="hw-field-label truncate">{effect.name}</span>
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
										class="hw-range"
										oninput={(event) =>
											onEffectIntensity(clip.id, effect.id, Number(event.currentTarget.value))}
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
				<section
					class="hw-section"
					data-section="framing"
					data-collapsed={collapsedSections.framing === true}
				>
					{@render sectionHeader(
						'framing',
						t('framing'),
						'',
						currentFraming.mode === 'fill' ? 'Fill' : 'Fit'
					)}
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
					<div class="hw-stack mt-2">
						<div>
							<div class="hw-label-row">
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
								class="hw-range"
							/>
						</div>
						<div>
							<div class="hw-label-row">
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
								class="hw-range"
							/>
						</div>
						<div>
							<div class="hw-label-row">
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
								class="hw-range"
							/>
						</div>
					</div>
				</section>

				<!-- auto reframe -->
				{#if canAutoReframe}
					<section
						class="hw-section"
						data-section="autoReframe"
						data-collapsed={collapsedSections.autoReframe === true}
					>
						<div class="hw-section-head">
							{@render sectionToggle('autoReframe', t('autoReframe'), 'ScanEye', '')}
							<div class="hw-section-actions">
								<Switch.Root
									size="sm"
									checked={autoReframe?.enabled ?? false}
									onCheckedChange={handleAutoReframeToggle}
									aria-label={t('autoReframe')}
								/>
							</div>
							{@render sectionChevron('autoReframe', t('autoReframe'))}
						</div>
						{#if autoReframe?.enabled}
							<div class="hw-stack">
								<div>
									<div class="hw-label-row">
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
										class="hw-range"
									/>
								</div>
								{#if autoReframeProgress !== null}
									<div>
										<div class="hw-label-row">
											<span>{t('analyzing')}</span>
											<span class="tabular-nums">{Math.round(autoReframeProgress * 100)}%</span>
										</div>
										<div class="hw-progress">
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
				<section
					class="hw-section"
					data-section="regionMask"
					data-collapsed={collapsedSections.regionMask === true}
				>
					<div class="hw-section-head">
						{@render sectionToggle('regionMask', t('regionMask'), 'SquareDashed', '')}
						<div class="hw-section-actions">
							<Switch.Root
								size="sm"
								checked={Boolean(regionMask)}
								onCheckedChange={handleToggleMask}
								aria-label={t('regionMask')}
							/>
						</div>
						{@render sectionChevron('regionMask', t('regionMask'))}
					</div>
					{#if regionMask}
						<div class="hw-stack">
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
									<Select.Trigger class="hw-select" aria-label={t('maskMode')} />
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
									<div class="hw-label-row">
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
										class="hw-range"
									/>
								</div>
							{/if}
							<div>
								<div class="hw-label-row">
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
									class="hw-range"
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
									<div class="hw-label-row">
										<span>{t('tracking')}</span>
										<span class="tabular-nums">{Math.round(maskFollowProgress * 100)}%</span>
									</div>
									<div class="hw-progress">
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
				<section
					class="hw-section"
					data-audio-volume
					data-section="volume"
					data-collapsed={collapsedSections.volume === true}
				>
					<div class="hw-section-head">
						{@render sectionToggle('volume', t('volume'), 'Volume2', '')}
						<div class="hw-section-actions">
							<span class="hw-section-meta tabular-nums" data-audio-volume-db
								>{currentVolumeDb.toFixed(1)} dB</span
							>
							<button
								type="button"
								class="hw-inline-action"
								disabled={currentVolumeDb === 0}
								onclick={handleVolumeReset}
								title={t('resetVolumeTo0Db')}
								data-audio-volume-reset>{t('reset')}</button
							>
						</div>
						{@render sectionChevron('volume', t('volume'))}
					</div>
					<input
						type="range"
						min={VOLUME_DB_MIN}
						max={VOLUME_DB_MAX}
						step="0.5"
						value={currentVolumeDb}
						oninput={handleVolumeDbChange}
						class="hw-range"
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
						<div class="mt-2 space-y-1.5" data-audio-normalize-loudness>
							<label class="block space-y-1 text-xs text-muted-foreground">
								<span>{t('loudnessTarget')}</span>
								<select
									class="hw-select"
									value={normalizeTargetLufs}
									onchange={handleNormalizeTargetChange}
									aria-label={t('loudnessTarget')}
									data-clip-loudness-target
								>
									{#each LOUDNESS_PRESETS as preset (preset.id)}
										<option value={preset.targetLufs}>{loudnessPresetLabel(preset.id)}</option>
									{/each}
								</select>
							</label>
							<Button
								variant="outline"
								size="sm"
								class="w-full"
								onclick={handleNormalizeLoudness}
								disabled={normalizing}
								data-clip-normalize-button
							>
								<Icon icon="AudioWaveform" class="size-3.5" />
								{normalizing ? t('analyzingLoudness') : t('normalizeLoudness')}
							</Button>
						</div>
					{/if}
				</section>

				<!-- offline audio enhancement -->
				{#if canNormalizeAudio && clip}
					<section
						class="hw-section"
						data-section="audioEnhance"
						data-audio-enhance
						data-collapsed={collapsedSections.audioEnhance === true}
					>
						{@render sectionHeader('audioEnhance', t('audioEnhance'), 'AudioLines', '')}
						<div class="hw-stack">
							<div>
								<div class="flex items-center justify-between gap-2">
									<span class="text-xs font-medium">{t('audioEnhanceDenoise')}</span>
									<Switch.Root
										size="sm"
										checked={currentAudioEnhance.denoise}
										onCheckedChange={handleDenoiseToggle}
										aria-label={t('audioEnhanceDenoise')}
										data-audio-denoise-toggle
									/>
								</div>
								<p class="mt-1 text-xs leading-snug text-muted-foreground">
									{t('audioEnhanceDenoiseHint')}
								</p>
							</div>
							{#if currentAudioEnhance.denoise}
								<div>
									<div class="hw-label-row">
										<span>{t('audioEnhanceDenoiseStrength')}</span>
										<span class="tabular-nums">{currentAudioEnhance.denoiseStrength}%</span>
									</div>
									<input
										type="range"
										min="0"
										max="100"
										step="1"
										value={currentAudioEnhance.denoiseStrength}
										oninput={handleDenoiseStrengthChange}
										class="hw-range"
										data-audio-denoise-strength
										aria-label={t('audioEnhanceDenoiseStrength')}
									/>
								</div>
							{/if}
							<div>
								<div class="flex items-center justify-between gap-2">
									<span class="text-xs font-medium">{t('audioEnhanceIsolateVoice')}</span>
									<Switch.Root
										size="sm"
										checked={currentAudioEnhance.isolateVoice}
										onCheckedChange={handleIsolateVoiceToggle}
										aria-label={t('audioEnhanceIsolateVoice')}
										data-audio-isolate-toggle
									/>
								</div>
								<p class="mt-1 text-xs leading-snug text-muted-foreground">
									{t('audioEnhanceIsolateVoiceHint')}
								</p>
							</div>
						</div>
					</section>
				{/if}

				<!-- audio fade -->
				<section
					class="hw-section"
					data-section="audioFade"
					data-audio-fade
					data-collapsed={collapsedSections.audioFade === true}
				>
					{@render sectionHeader('audioFade', t('audioFade'), '', '')}
					<div class="hw-stack">
						<div>
							<div class="hw-label-row">
								<span>{t('fadeIn')}</span>
								<span class="tabular-nums" data-audio-fade-in-value
									>{formatAudioFadeDuration(currentFadeIn)}</span
								>
							</div>
							<input
								type="range"
								min="0"
								max={MAX_FADE_DURATION}
								step="0.05"
								value={currentFadeIn}
								oninput={handleFadeInChange}
								class="hw-range"
							/>
							{#if canNormalizeAudio}
								<div
									class="mt-1.5 flex flex-wrap gap-1.5"
									role="group"
									aria-label={t('fadeInPresets')}
									data-audio-fade-in-presets
								>
									{#each AUDIO_FADE_PRESETS as preset (preset.seconds)}
										{@const active = isAudioFadePresetActive(currentFadeIn, preset.seconds)}
										<button
											type="button"
											class={cn(
												'rounded-full border px-2 py-0.5 text-xs transition-colors',
												active
													? 'border-primary bg-primary/10 text-primary'
													: 'border-border text-muted-foreground hover:text-foreground'
											)}
											onclick={() => handleAudioFadePreset('in', preset.seconds)}
											aria-pressed={active}
											aria-label={t('fadeInPresetLabel', { duration: preset.label })}
											data-audio-fade-in-preset={preset.seconds}
										>
											{preset.label}
										</button>
									{/each}
								</div>
							{/if}
						</div>
						<div>
							<div class="hw-label-row">
								<span>{t('fadeOut')}</span>
								<span class="tabular-nums" data-audio-fade-out-value
									>{formatAudioFadeDuration(currentFadeOut)}</span
								>
							</div>
							<input
								type="range"
								min="0"
								max={MAX_FADE_DURATION}
								step="0.05"
								value={currentFadeOut}
								oninput={handleFadeOutChange}
								class="hw-range"
							/>
							{#if canNormalizeAudio}
								<div
									class="mt-1.5 flex flex-wrap gap-1.5"
									role="group"
									aria-label={t('fadeOutPresets')}
									data-audio-fade-out-presets
								>
									{#each AUDIO_FADE_PRESETS as preset (preset.seconds)}
										{@const active = isAudioFadePresetActive(currentFadeOut, preset.seconds)}
										<button
											type="button"
											class={cn(
												'rounded-full border px-2 py-0.5 text-xs transition-colors',
												active
													? 'border-primary bg-primary/10 text-primary'
													: 'border-border text-muted-foreground hover:text-foreground'
											)}
											onclick={() => handleAudioFadePreset('out', preset.seconds)}
											aria-pressed={active}
											aria-label={t('fadeOutPresetLabel', { duration: preset.label })}
											data-audio-fade-out-preset={preset.seconds}
										>
											{preset.label}
										</button>
									{/each}
								</div>
							{/if}
						</div>
					</div>
				</section>

				{#if clip && (canNormalizeAudio || hasAudioCrossfade)}
					<!-- equal-power crossfade between consecutive clips on this track -->
					<section
						class="hw-section"
						data-section="audioCrossfade"
						data-audio-crossfade
						data-collapsed={collapsedSections.audioCrossfade === true}
					>
						{@render sectionHeader('audioCrossfade', t('audioCrossfade'), 'AudioWaveform', '')}
						<div class="hw-stack">
							<div>
								<div class="hw-label-row">
									<span>{t('audioCrossfadeDuration')}</span>
									<span class="tabular-nums">{crossfadeDuration.toFixed(1)}s</span>
								</div>
								<input
									type="range"
									min={MIN_AUDIO_CROSSFADE_DURATION}
									max={MAX_AUDIO_CROSSFADE_DURATION}
									step="0.1"
									value={crossfadeDuration}
									oninput={handleCrossfadeDurationChange}
									class="hw-range"
									data-audio-crossfade-duration
									aria-label={t('audioCrossfadeDuration')}
								/>
							</div>
							<p class="text-xs leading-snug text-muted-foreground">
								{t('audioCrossfadeHint')}
							</p>
							<div class="flex gap-1.5">
								<Button
									variant="outline"
									size="sm"
									class="flex-1"
									onclick={handleApplyAudioCrossfade}
									data-apply-audio-crossfade
								>
									<Icon icon="AudioWaveform" class="size-3.5" />
									{t('applyAudioCrossfade')}
								</Button>
								{#if hasAudioCrossfade}
									<Button
										variant="outline"
										size="icon-sm"
										onclick={handleRemoveAudioCrossfade}
										aria-label={t('removeAudioCrossfade')}
										title={t('removeAudioCrossfade')}
										data-remove-audio-crossfade
									>
										<Icon icon="Trash2" class="size-3.5" />
									</Button>
								{/if}
							</div>
						</div>
					</section>
				{/if}

				<!-- auto-ducking -->
				<section
					class="hw-section"
					data-section="autoDucking"
					data-collapsed={collapsedSections.autoDucking === true}
				>
					<div class="hw-section-head">
						{@render sectionToggle('autoDucking', t('autoDucking'), 'Mic', '')}
						<div class="hw-section-actions">
							<Switch.Root
								size="sm"
								checked={isDuckSource(clip)}
								onCheckedChange={handleDuckSourceToggle}
								aria-label={t('toggleAutoDucking')}
							/>
						</div>
						{@render sectionChevron('autoDucking', t('autoDucking'))}
					</div>
					{#if isDuckSource(clip)}
						<div>
							<div class="hw-label-row">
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
								class="hw-range"
							/>
						</div>
					{/if}
				</section>
			{/if}

			{#if layoutClipCount > 0 || !isAudioClip}
				<section
					class="hw-section"
					data-layout-section
					data-section="layouts"
					data-collapsed={collapsedSections.layouts === true}
				>
					{@render sectionHeader('layouts', t('layouts'), 'LayoutTemplate', '')}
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
					{#if layoutClipCount > 0}
						<div class="mt-2.5 flex items-center gap-3 border-t border-border pt-2.5" data-canvas-align>
							<div
								class="grid shrink-0 grid-cols-3 gap-1"
								role="group"
								aria-label={t('alignCanvas')}
							>
								{#each CANVAS_ALIGN_ANCHORS as anchor, index (anchor)}
									<button
										type="button"
										class="flex size-[30px] items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-colors hover:border-primary/60 hover:bg-primary/5 hover:text-foreground"
										onclick={() => handleAlignVisual(anchor)}
										aria-label={t(ALIGN_LABEL_KEYS[anchor])}
										title={t(ALIGN_LABEL_KEYS[anchor])}
										data-align-anchor={anchor}
									>
										<span
											class="relative block size-4 rounded-[3px] border border-current/40"
											aria-hidden="true"
										>
											<span class="absolute inset-[3px]">
												<span
													class="absolute size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current"
													style:left={`${(index % 3) * 50}%`}
													style:top={`${Math.floor(index / 3) * 50}%`}
												></span>
											</span>
										</span>
									</button>
								{/each}
							</div>
							<div class="min-w-0">
								<p class="text-[11px] font-medium text-foreground">{t('alignCanvas')}</p>
								<p class="mt-0.5 text-[11px] leading-snug text-muted-foreground">
									{t('alignCanvasHint')}
								</p>
							</div>
						</div>
					{/if}
					<p class="mt-1.5 text-[11px] leading-snug text-muted-foreground">{t('layoutsHint')}</p>
				</section>
			{/if}

			<section
				class="hw-section"
				data-section="transform"
				data-collapsed={collapsedSections.transform === true}
			>
				{@render sectionHeader('transform', t('transform'), '', '')}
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
							class="hw-input"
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
							class="hw-input"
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
							class="hw-input"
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
							class="hw-input"
						/>
					</label>
				</div>

				{#if hasMediaAsset && !isAudioClip}
					<div class="mt-2" data-ken-burns-presets>
						<div class="mb-1 flex items-center justify-between gap-2">
							<span class="text-xs text-muted-foreground">{t('kenBurns')}</span>
							{#if hasKenBurnsMotion}
								<button
									type="button"
									class="h-[30px] shrink-0 rounded-md border border-border bg-background px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:border-destructive/60 hover:text-destructive"
									title={t('kenBurnsClearHint')}
									aria-label={t('kenBurnsClear')}
									data-ken-burns-clear
									onclick={handleClearKenBurns}
								>
									{t('kenBurnsClear')}
								</button>
							{/if}
						</div>
						<div class="grid grid-cols-5 gap-1" role="group" aria-label={t('kenBurns')}>
							{#each KEN_BURNS_PRESETS as preset (preset.id)}
								{@const active = activeKenBurnsPresetId === preset.id}
								<button
									type="button"
									class={cn(
										'h-[30px] min-w-0 truncate rounded-md border px-0.5 text-[11px] font-medium transition-colors',
										active
											? 'border-primary bg-primary/10 text-primary'
											: 'border-border bg-background text-muted-foreground hover:border-primary/60 hover:text-foreground'
									)}
									aria-pressed={active}
									aria-label={t(preset.labelKey)}
									title={t(preset.descriptionKey)}
									data-ken-burns-preset={preset.id}
									onclick={() => handleKenBurnsPreset(preset.id)}
								>
									{t(preset.labelKey)}
								</button>
							{/each}
						</div>
					</div>
				{/if}

				{#if !isAudioClip && !clip.sequence}
					<div class="mt-2" data-motion-presets>
						<span class="text-xs text-muted-foreground">{t('motionPresets')}</span>
						<div
							class="mt-1 grid grid-cols-4 gap-1"
							role="group"
							aria-label={t('motionPresets')}
						>
							{#each MOTION_PRESETS as preset (preset.id)}
								{@const active = activeMotionPresetId === preset.id}
								<button
									type="button"
									class={cn(
										'h-[30px] min-w-0 truncate rounded-md border px-0.5 text-[11px] font-medium transition-colors',
										active
											? 'border-primary bg-primary/10 text-primary'
											: 'border-border bg-background text-muted-foreground hover:border-primary/60 hover:text-foreground'
									)}
									aria-pressed={active}
									aria-label={t(preset.labelKey)}
									title={t(preset.descriptionKey)}
									data-motion-preset={preset.id}
									onclick={() => handleMotionPreset(preset.id)}
								>
									{t(preset.labelKey)}
								</button>
							{/each}
						</div>
						{#if hasMotionPresetKeyframes}
							<p class="mt-1.5 text-[11px] leading-snug text-destructive" data-motion-preset-conflict>
								{t('motionPresetExistingKeyframes')}
							</p>
						{/if}
					</div>
				{/if}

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

				<div class="hw-stack mt-2.5">
					<label class="block space-y-1 text-xs text-muted-foreground">
						<span>{t('blendMode')}</span>
						<Select.Root
							type="single"
							value={currentBlendMode}
							onValueChange={handleBlendModeChange}
						>
							<Select.Trigger size="sm" class="hw-select">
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
						<div class="hw-label-row">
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
							<Select.Trigger size="sm" class="hw-select">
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

			{#if canObjectTrack}
				<!-- object motion tracking -->
				<section
					class="hw-section"
					data-section="objectTrack"
					data-collapsed={collapsedSections.objectTrack === true}
				>
					{@render sectionHeader('objectTrack', t('objectTrack'), 'Crosshair', '')}
					<div class="hw-stack">
						{#if objectTrackSourceOptions.length > 0}
							<div>
								<span class="mb-1 block text-xs text-muted-foreground"
									>{t('objectTrackReference')}</span
								>
								<Select.Root
									type="single"
									value={selectedObjectTrackSourceId}
									onValueChange={(value: string) => {
										if (value) objectTrackSourceId = value;
									}}
								>
									<Select.Trigger
										class="hw-select"
										aria-label={t('objectTrackReference')}
									>
										<span class="truncate">{selectedObjectTrackSourceName}</span>
									</Select.Trigger>
									<Select.Content>
										{#each objectTrackSourceOptions as source (source.id)}
											<Select.Item value={source.id}>{source.name}</Select.Item>
										{/each}
									</Select.Content>
								</Select.Root>
							</div>
							<div>
								<div class="hw-label-row">
									<span>{t('objectTrackStrength')}</span>
									<span class="tabular-nums">{Math.round(objectTrackStrength * 100)}%</span>
								</div>
								<input
									type="range"
									min="0"
									max="1.5"
									step="0.05"
									value={objectTrackStrength}
									oninput={handleObjectTrackStrength}
									aria-label={t('objectTrackStrength')}
									class="hw-range"
								/>
							</div>
							{#if objectTrackProgress !== null}
								<div>
									<div class="hw-label-row">
										<span>{t('tracking')}</span>
										<span class="tabular-nums"
											>{Math.round(objectTrackProgress * 100)}%</span
										>
									</div>
									<div class="hw-progress">
										<div
											class="h-full bg-primary transition-[width] duration-150"
											style:width={`${Math.round(objectTrackProgress * 100)}%`}
										></div>
									</div>
									<Button
										variant="outline"
										size="sm"
										class="mt-1.5 w-full"
										onclick={onObjectTrackCancel}
									>
										<Icon icon="X" class="size-3.5" />
										{t('cancel')}
									</Button>
								</div>
							{:else}
								<Button
									variant="default"
									size="sm"
									class="w-full"
									onclick={handleObjectTrackStart}
									disabled={!selectedObjectTrackSourceId}
								>
									<Icon icon="Crosshair" class="size-3.5" />
									{t('objectTrackStart')}
								</Button>
							{/if}
							<p class="text-xs leading-snug text-muted-foreground">
								{t('objectTrackHint')}
							</p>
						{:else}
							<p class="text-xs leading-snug text-muted-foreground">
								{t('objectTrackNoSources')}
							</p>
						{/if}
					</div>
				</section>
			{/if}

			{#if hasMediaAsset && !isAudioClip && !clip.textStyle && !clip.sticker && !clip.shapeStyle}
				<!-- border, corner radius and drop shadow for media layers -->
				<section
					class="hw-section"
					data-clip-style-section
					data-section="clipStyle"
					data-collapsed={collapsedSections.clipStyle === true}
				>
					{@render sectionHeader('clipStyle', t('clipStyle'), 'Square', '')}
					<div class="hw-stack">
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
						<div class="hw-subgroup">
							<div class="flex items-center justify-between">
								<span class="hw-field-label">{t('border')}</span>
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
											class="hw-color"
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
											class="hw-input"
											value={visualStyle.border.width}
											oninput={handleBorderWidth}
											aria-label={t('borderWidth')}
											data-border-width
										/>
									</label>
								</div>
							{/if}
						</div>

						<div class="hw-subgroup">
							<div class="flex items-center justify-between">
								<span class="hw-field-label">{t('cornerRadius')}</span>
								<span class="text-xs text-muted-foreground tabular-nums">
									{Math.round(visualStyle.cornerRadius)}px
								</span>
							</div>
							<input
								type="range"
								min="0"
								max={MAX_CLIP_CORNER_RADIUS}
								step="1"
								class="hw-range mt-2"
								value={visualStyle.cornerRadius}
								oninput={handleCornerRadiusChange}
								aria-label={t('cornerRadius')}
								data-corner-radius
							/>
						</div>

						<div class="hw-subgroup">
							<div class="flex items-center justify-between">
								<span class="hw-field-label">{t('dropShadow')}</span>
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
											class="hw-color"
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
											class="hw-input"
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
											class="hw-input"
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
											class="hw-input"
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
											class="hw-input"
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
			<section
				class="hw-section"
				data-section="opacity"
				data-collapsed={collapsedSections.opacity === true}
			>
				{@render sectionHeader(
					'opacity',
					t('opacity'),
					'Droplet',
					`${Math.round(currentOpacity * 100)}%`
				)}
				<input
					type="range"
					min="0"
					max="1"
					step="0.01"
					value={currentOpacity}
					oninput={handleOpacityChange}
					class="hw-range"
				/>
			</section>

			<!-- color correction -->
			<section
				class="hw-section"
				data-section="color"
				data-collapsed={collapsedSections.color === true}
			>
				<div class="hw-section-head">
					{@render sectionToggle('color', t('color'), 'Palette', '')}
					<div class="hw-section-actions">
						<button class="hw-inline-action" onclick={handleCopyColor} aria-label={t('copyColor')}
							>{t('copy')}</button
						>
						<button
							class="hw-inline-action"
							onclick={handlePasteColor}
							disabled={!colorClipboard}
							aria-label={t('pasteColor')}>{t('paste')}</button
						>
						<button
							class="hw-inline-action"
							onclick={resetColorAdjust}
							aria-label={t('resetAllColor')}>{t('resetAll')}</button
						>
					</div>
					{@render sectionChevron('color', t('color'))}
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
				<div
					class="space-y-1.5"
					data-white-balance
					data-white-balance-active={activeWhiteBalanceId ?? 'custom'}
				>
					<div
						class="flex items-center justify-between gap-2"
						role="group"
						aria-label={t('whiteBalance')}
					>
						<span class="text-xs text-muted-foreground">{t('whiteBalance')}</span>
						<span class="text-[11px] text-muted-foreground" data-white-balance-label>
							{activeWhiteBalance ? t(activeWhiteBalance.labelKey) : t('whiteBalanceCustom')}
						</span>
					</div>
					<div class="flex flex-wrap gap-1.5">
						{#each WHITE_BALANCE_PRESETS as preset (preset.id)}
							{@const active = activeWhiteBalanceId === preset.id}
							<button
								type="button"
								class={cn(
									'rounded-full border px-2 py-0.5 text-xs transition-colors',
									active
										? 'border-primary bg-primary/10 text-primary'
										: 'border-border text-muted-foreground hover:text-foreground'
								)}
								onclick={() => handleWhiteBalancePreset(preset)}
								aria-pressed={active}
								data-white-balance-preset={preset.id}
							>
								{t(preset.labelKey)}
							</button>
						{/each}
					</div>
				</div>
				<div class="hw-stack">
					{#each COLOR_SLIDERS as [key, label, min, max] (key)}
						<div>
							<div class="hw-label-row">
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
								class="hw-range"
								data-color-adjust={key}
								/>
						</div>
					{/each}
				</div>
			</section>

			<!-- chroma key -->
			{#if hasMediaAsset && !isAudioClip && !clip.textStyle && !clip.sticker}
				<section
					class="hw-section"
					data-section="chromaKey"
					data-collapsed={collapsedSections.chromaKey === true}
				>
					<div class="hw-section-head">
						{@render sectionToggle('chromaKey', t('chromaKey'), 'Wand2', '')}
						<div class="hw-section-actions">
							{#if clip.chromaKey}
								<button class="hw-inline-action" onclick={handleResetChromaKey}>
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
						{@render sectionChevron('chromaKey', t('chromaKey'))}
					</div>
					{#if chromaState}
						<div class="hw-stack">
							<div class="hw-label-row">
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
									<div class="hw-label-row">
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
										class="hw-range"
									/>
								</div>
							{/each}
						</div>
					{/if}
				</section>
			{/if}

			<!-- background removal -->
			{#if hasMediaAsset && !isAudioClip && !clip.textStyle && !clip.sticker}
				<section
					class="hw-section"
					data-section="backgroundRemoval"
					data-collapsed={collapsedSections.backgroundRemoval === true}
				>
					<div class="hw-section-head">
						{@render sectionToggle('backgroundRemoval', t('removeBackground'), 'Scissors', '')}
						<div class="hw-section-actions">
							{#if backgroundRemoval}
								<Switch.Root
									size="sm"
									checked={backgroundRemoval.enabled}
									disabled={backgroundRemovalBusy}
									onCheckedChange={handleBackgroundRemovalToggle}
									aria-label={t('toggleBackgroundRemoval')}
								/>
							{/if}
						</div>
						{@render sectionChevron('backgroundRemoval', t('removeBackground'))}
					</div>
					<div class="hw-stack">
						<div class="flex items-center gap-1.5">
							<Button
								variant="outline"
								size="sm"
								class="hw-action-button min-w-0 flex-1"
								onclick={() => onGenerateBackgroundMask(clip.id)}
								disabled={backgroundRemovalBusy}
								data-create-background-mask
							>
								{#if backgroundRemovalBusy}
									<Icon icon="Loader2" class="size-3.5 animate-spin" />
								{:else}
									<Icon icon="Scissors" class="size-3.5" />
								{/if}
								{backgroundRemoval ? t('recreateBackgroundMask') : t('createBackgroundMask')}
							</Button>
							{#if backgroundRemoval}
								<Button
									variant="ghost"
									size="sm"
									class="shrink-0"
									onclick={handleRemoveBackgroundRemoval}
									disabled={backgroundRemovalBusy}
									data-remove-background-mask
								>
									{t('removeMask')}
								</Button>
							{/if}
						</div>
						{#if backgroundRemovalBusy}
							<div>
								<div class="hw-label-row">
									<span class="min-w-0 truncate">
										{#if backgroundRemovalPhase === 'loading'}
											{backgroundRemovalFileName
												? t('backgroundRemovalDownloadingModelFile', {
														file: backgroundRemovalFileName
													})
												: t('backgroundRemovalDownloadingModel')}
										{:else}
											{t('backgroundRemovalAnalyzing')}
										{/if}
									</span>
									<span class="shrink-0 tabular-nums">{backgroundRemovalProgress}%</span>
								</div>
								<div class="hw-progress">
									<div
										class="h-full bg-primary transition-[width] duration-150"
										style:width={`${backgroundRemovalProgress}%`}
									></div>
								</div>
								<div class="mt-1 flex justify-end">
									<Button
										variant="ghost"
										size="xs"
										class="h-6 px-2 text-xs"
										onclick={onCancelBackgroundRemoval}
									>
										{t('cancel')}
									</Button>
								</div>
							</div>
						{/if}
						{#if backgroundRemovalError}
							<div
								class="rounded-md border border-destructive/30 bg-destructive/10 px-2 py-1.5 text-xs leading-relaxed text-destructive"
								role="alert"
								data-background-removal-error
							>
								{backgroundRemovalError}
							</div>
						{/if}
						{#if backgroundRemoval}
							<div>
								<div class="hw-label-row">
									<span>{t('backgroundRemovalFeather')}</span>
									<span class="tabular-nums">{Math.round(backgroundRemoval.feather)}%</span>
								</div>
								<input
									type="range"
									min="0"
									max="100"
									step="1"
									value={backgroundRemoval.feather}
									oninput={handleBackgroundRemovalFeather}
									class="hw-range"
									aria-label={t('backgroundRemovalFeather')}
									data-background-removal-feather
								/>
							</div>
						{/if}
						<p class="text-[11px] leading-snug text-muted-foreground">
							{t('backgroundRemovalRunsEntirelyInYourBrowser')}
						</p>
					</div>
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
			<section
				class="hw-section"
				data-section="keyframes"
				data-collapsed={collapsedSections.keyframes === true}
			>
				<div class="hw-section-head">
					{@render sectionToggle('keyframes', t('keyframes'), 'Diamond', '')}
					<div class="hw-section-actions">
						{#if keyframeCount > 0}
							<span class="hw-count-badge" data-keyframe-count>
								{keyframeCount}
							</span>
						{/if}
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
					{@render sectionChevron('keyframes', t('keyframes'))}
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
	<div class="hw-empty">
		<div class="hw-empty-head">
			<Icon icon="Diamond" class="size-5 opacity-30" />
			<span class="max-w-44 text-center text-xs leading-relaxed">
				{t('selectAClipToEditItsProperties')}
			</span>
		</div>
		<div class="hw-project-summary">
			<div class="hw-summary-row">
				<span>{t('aspectRatio')}</span>
				<span class="tabular-nums">{projectAspectRatio.width}:{projectAspectRatio.height}</span>
			</div>
			{#if projectFrameRate}
				<div class="hw-summary-row">
					<span>{t('frameRate')}</span>
					<span class="tabular-nums">{projectFrameRate} fps</span>
				</div>
			{/if}
			{#if projectResolution}
				<div class="hw-summary-row">
					<span>{t('resolution')}</span>
					<span class="tabular-nums">
						{projectResolution.width} × {projectResolution.height}
					</span>
				</div>
			{/if}
		</div>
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

<style>
	.hw-inspector {
		display: flex;
		height: 100%;
		min-height: 0;
		flex-direction: column;
		overflow-y: auto;
		background: var(--hw-panel);
		color: var(--hw-ink);
	}

	.hw-inspector :global([data-slot='select-trigger']) {
		width: 100%;
		height: 30px;
		padding: 0 0.5rem;
		border: 1px solid var(--hw-border);
		border-radius: 6px;
		background: var(--hw-panel);
		font-size: 12px;
		color: var(--hw-ink);
		box-shadow: none;
	}

	.hw-inspector :global([data-slot='select-trigger']:hover) {
		border-color: var(--hw-border-strong);
	}

	.hw-inspector :global([data-slot='select-trigger']:focus-visible) {
		border-color: var(--hw-accent);
		box-shadow: 0 0 0 2px var(--hw-wash);
	}

	.hw-section :global([data-slot='select-trigger'] > span),
	.hw-section :global([data-slot='select-trigger'] [data-slot='select-value']) {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.hw-clip-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 0.75rem;
		border-bottom: 1px solid var(--hw-border);
		font-size: 11px;
		color: var(--hw-ink-muted);
		font-variant-numeric: tabular-nums;
	}

	.hw-link-danger {
		border: 1px solid var(--hw-border);
		border-radius: 4px;
		padding: 0 0.375rem;
		font-size: 11px;
		font-weight: 500;
		color: var(--hw-ink-muted);
		transition:
			border-color 120ms ease,
			color 120ms ease;
	}

	.hw-link-danger:hover {
		border-color: color-mix(in srgb, var(--destructive) 55%, var(--hw-border));
		color: var(--destructive);
	}

	.hw-sections {
		display: flex;
		flex-direction: column;
		padding: 0 0.75rem 0.75rem;
	}

	.hw-section {
		border-top: 1px solid var(--hw-border);
		padding: 0.375rem 0 0.625rem;
	}

	.hw-section:first-child {
		border-top: 0;
		padding-top: 0.375rem;
	}

	.hw-sections > :global(section:not(.hw-section)) {
		min-width: 0;
		border-top: 1px solid var(--hw-border);
		padding: 0.375rem 0 0.625rem;
	}

	.hw-sections > :global(section:not(.hw-section) button.flex-1) {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		padding-inline: 0.25rem;
	}

	.hw-control-row {
		display: flex;
		min-height: 30px;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.hw-section-head {
		display: flex;
		min-height: 30px;
		align-items: center;
		gap: 0.25rem;
	}

	.hw-section-toggle {
		display: flex;
		min-width: 0;
		flex: 1 1 auto;
		align-items: center;
		gap: 0.375rem;
		height: 28px;
		padding: 0;
		border: 0;
		border-radius: 5px;
		background: transparent;
		color: var(--hw-ink);
		text-align: left;
		cursor: pointer;
	}

	.hw-section-toggle:hover .hw-section-label {
		color: var(--hw-accent);
	}

	.hw-section-label {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 12px;
		font-weight: 500;
		letter-spacing: 0.01em;
		line-height: 1.2;
		transition: color 120ms ease;
	}

	.hw-section-meta {
		margin-left: auto;
		flex-shrink: 0;
		font-size: 11px;
		color: var(--hw-ink-muted);
		font-variant-numeric: tabular-nums;
	}

	.hw-section-actions {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		gap: 0.25rem;
	}

	.hw-section-chevron {
		display: inline-flex;
		width: 24px;
		height: 24px;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		border: 0;
		border-radius: 5px;
		background: transparent;
		color: var(--hw-ink-muted);
		cursor: pointer;
		transition:
			background-color 120ms ease,
			color 120ms ease;
	}

	.hw-section-chevron:hover {
		background: var(--hw-hover);
		color: var(--hw-ink);
	}

	.hw-section[data-collapsed='true'] > :not(.hw-section-head),
	.hw-section[data-collapsed='true'] > :global(*) {
		display: none;
	}

	.hw-section[data-collapsed='true'] > .hw-section-head {
		display: flex;
		margin-bottom: 0;
	}

	.hw-inline-action {
		padding: 0.125rem 0.25rem;
		border: 0;
		border-radius: 4px;
		background: transparent;
		font-size: 11px;
		color: var(--hw-ink-muted);
		transition:
			background-color 120ms ease,
			color 120ms ease;
	}

	.hw-inline-action:hover:not(:disabled) {
		background: var(--hw-hover);
		color: var(--hw-ink);
	}

	.hw-inline-action:disabled {
		opacity: 0.4;
		cursor: default;
	}

	.hw-icon-danger {
		display: inline-flex;
		width: 24px;
		height: 24px;
		align-items: center;
		justify-content: center;
		border: 0;
		border-radius: 5px;
		background: transparent;
		color: var(--hw-ink-muted);
		transition:
			background-color 120ms ease,
			color 120ms ease;
	}

	.hw-icon-danger:hover {
		background: color-mix(in srgb, var(--destructive) 12%, transparent);
		color: var(--destructive);
	}

	.hw-disclosure {
		display: flex;
		width: 100%;
		align-items: center;
		justify-content: space-between;
		gap: 0.375rem;
		margin-top: 0.5rem;
		padding: 0.125rem 0;
		border: 0;
		background: transparent;
		font-size: 11px;
		color: var(--hw-ink-muted);
		transition: color 120ms ease;
	}

	.hw-disclosure:hover {
		color: var(--hw-ink);
	}

	.hw-action-button {
		width: 100%;
		justify-content: flex-start;
		font-size: 12px;
	}

	.hw-field-label {
		font-size: 12px;
		font-weight: 500;
		color: var(--hw-ink);
	}

	.hw-stack {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.hw-label-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		min-height: 18px;
		margin-bottom: 0.25rem;
		font-size: 12px;
		color: var(--hw-ink-muted);
		font-variant-numeric: tabular-nums;
	}

	.hw-label-row > span:first-child {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.hw-section :global(input[type='number'].hw-input),
	.hw-section :global(input[type='text'].hw-input) {
		min-width: 0;
	}

	.hw-input {
		width: 100%;
		height: 30px;
		min-width: 0;
		padding: 0 0.5rem;
		border: 1px solid var(--hw-border);
		border-radius: 6px;
		background: var(--hw-panel);
		font-size: 12px;
		color: var(--hw-ink);
		font-variant-numeric: tabular-nums;
		outline: none;
		transition:
			border-color 120ms ease,
			box-shadow 120ms ease;
	}

	.hw-input:hover {
		border-color: var(--hw-border-strong);
	}

	.hw-input:focus {
		border-color: var(--hw-accent);
		box-shadow: 0 0 0 2px var(--hw-wash);
	}

	.hw-textarea {
		width: 100%;
		min-height: 60px;
		padding: 0.375rem 0.5rem;
		border: 1px solid var(--hw-border);
		border-radius: 6px;
		background: var(--hw-panel);
		font-size: 12px;
		color: var(--hw-ink);
		outline: none;
		resize: vertical;
	}

	.hw-textarea:focus {
		border-color: var(--hw-accent);
		box-shadow: 0 0 0 2px var(--hw-wash);
	}

	.hw-select {
		width: 100%;
		height: 30px;
		min-width: 0;
		padding: 0 0.5rem;
		border: 1px solid var(--hw-border);
		border-radius: 6px;
		background: var(--hw-panel);
		font-size: 12px;
		color: var(--hw-ink);
		box-shadow: none;
		outline: none;
	}

	select.hw-select {
		padding-right: 0.25rem;
	}

	.hw-color {
		width: 100%;
		height: 30px;
		min-width: 0;
		padding: 2px;
		border: 1px solid var(--hw-border);
		border-radius: 6px;
		background: var(--hw-panel);
		cursor: pointer;
	}

	.hw-color::-webkit-color-swatch-wrapper {
		padding: 0;
	}

	.hw-color::-webkit-color-swatch {
		border: 0;
		border-radius: 4px;
	}

	.hw-range {
		width: 100%;
		min-width: 0;
		height: 22px;
		margin: 0;
		background: transparent;
		cursor: pointer;
		-webkit-appearance: none;
		appearance: none;
	}

	.hw-effect-row .hw-range {
		flex: 1 1 auto;
		width: auto;
	}

	.hw-range::-webkit-slider-runnable-track {
		height: 4px;
		border: 1px solid var(--hw-border);
		border-radius: 999px;
		background: color-mix(in srgb, var(--hw-border-strong) 45%, var(--hw-border));
	}

	.hw-range::-webkit-slider-thumb {
		width: 12px;
		height: 12px;
		margin-top: -5px;
		border: 1.5px solid var(--hw-accent);
		border-radius: 50%;
		background: var(--hw-panel);
		-webkit-appearance: none;
		appearance: none;
	}

	.hw-range:hover::-webkit-slider-thumb {
		background: var(--hw-wash);
	}

	.hw-range:focus-visible::-webkit-slider-thumb {
		box-shadow: 0 0 0 3px var(--hw-wash-strong);
	}

	.hw-range::-moz-range-track {
		height: 4px;
		border: 1px solid var(--hw-border);
		border-radius: 999px;
		background: color-mix(in srgb, var(--hw-border-strong) 45%, var(--hw-border));
	}

	.hw-range::-moz-range-thumb {
		width: 10px;
		height: 10px;
		border: 1.5px solid var(--hw-accent);
		border-radius: 50%;
		background: var(--hw-panel);
	}

	.hw-range:disabled {
		opacity: 0.45;
		cursor: default;
	}

	.hw-progress {
		width: 100%;
		height: 4px;
		overflow: hidden;
		border-radius: 999px;
		background: var(--hw-well);
	}

	.hw-subgroup {
		border-top: 1px solid var(--hw-border);
		padding: 0.5rem 0 0;
	}

	.hw-readout {
		border: 1px solid var(--hw-border);
		border-radius: 6px;
		background: var(--hw-well);
		padding: 0.5rem 0.625rem;
		font-size: 12px;
	}

	.hw-effect-row {
		border-top: 1px solid var(--hw-border);
		padding: 0.375rem 0;
	}

	.hw-effect-row:first-child {
		border-top: 0;
		padding-top: 0;
	}

	.hw-count-badge {
		border-radius: 4px;
		background: var(--hw-wash);
		padding: 0.125rem 0.375rem;
		font-family: var(--font-mono);
		font-size: 10px;
		color: var(--hw-accent);
		font-variant-numeric: tabular-nums;
	}

	.hw-section :global(button[data-slot='button']) {
		box-shadow: none;
		font-size: 12px;
	}

	.hw-section :global(button[data-slot='button'][class*='size-']) {
		font-size: 12px;
	}

	.hw-empty {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		gap: 1.25rem;
		padding: 2rem 0.875rem 1rem;
		color: var(--hw-ink-muted);
	}

	.hw-empty-head {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.5rem;
		text-align: center;
	}

	.hw-project-summary {
		display: flex;
		flex-direction: column;
		border-top: 1px solid var(--hw-border);
	}

	.hw-summary-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		min-height: 32px;
		border-bottom: 1px solid var(--hw-border);
		font-size: 12px;
	}

	.hw-summary-row > span:last-child {
		color: var(--hw-ink);
	}
</style>
