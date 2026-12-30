<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import { onDestroy, tick, untrack } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Select from '$lib/components/ui/select';
	import * as Tooltip from '$lib/components/ui/tooltip';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Popover from '$lib/components/ui/popover';
	import {
		applyEffectToClip,
		applyTransitionToClip,
		DEFAULT_TRANSITION_DURATION,
		EFFECT_DRAG_MIME,
		getEffectPreset,
		isClipTransitionPreset,
		sanitizeCustomEffectSnapshot,
		removeTransitionFromClips,
		TRANSITION_DRAG_MIME,
		removeEffectsFromClips,
		type EffectApplyRequest
	} from '$lib/effects';
	import {
		canApplyAudioCrossfade,
		applyAudioCrossfadeToTracks,
		hasAudioCrossfadeForClips,
		reconcileAudioCrossfades,
		removeAudioCrossfadeFromClips
	} from '$lib/editor/audio-crossfade';
	import {
		DEFAULT_AUDIO_CROSSFADE_DURATION,
		collectTrackAudioCrossfades
	} from '$lib/audio/crossfade';
	import { SIDEBAR_ASSET_MIME, SIDEBAR_RESOURCE_MIME } from '$lib/editor/sidebar';
	import { TEXT_PRESETS, type TextStyle } from '$lib/editor/text';
	import { SHAPE_KINDS, type ShapeKind } from '$lib/editor/shapes';
	import { buildCaptionClips, CAPTION_PRESETS, cutCaptionRange } from '$lib/editor/captions';
	import {
		clampTimelineZoom,
		TIMELINE_PIXELS_PER_SECOND_PER_ZOOM,
		type EditorTool
	} from '$lib/editor/toolbar';
	import {
		fitTimelineZoom,
		resolveTimelineFitTarget
	} from '$lib/editor/timeline-zoom';
	import {
		DEFAULT_RULER_DISPLAY_MODE,
		formatRulerLabel,
		getRulerStep,
		isRulerDisplayMode,
		nextRulerDisplayMode,
		normalizeFrameRate,
		RULER_DISPLAY_MODE_STORAGE_KEY,
		type RulerDisplayMode
	} from '$lib/editor/timeline-ruler';
	import {
		buildMinimapBlocks,
		clampScrollLeft,
		getMinimapLaneCount,
		minimapClickScrollLeft,
		minimapDragScrollLeft,
		projectMinimapWindow,
		timeToMinimapX
	} from '$lib/editor/timeline-minimap';
	import {
		getMarqueeSelectedClipIds,
		normalizeMarqueeRect
	} from '$lib/editor/timeline-marquee';
	import { cloneColorGradeOrNull } from '$lib/grading';
	import { createFrameRenderer, type ComposedFrameRenderer } from '$lib/export';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import {
		clampClipStart,
		cloneTracks,
		cutClipRange,
		FRAME_RATE,
		getClipKeyframeTimes,
		getClipSourceTime,
		getClipSpeedRange,
		groupClips,
		expandLinkedSelection,
		getLinkedClipIds,
		KEYFRAME_PROPERTIES,
		moveLinkedClips,
		moveTrack,
		nudgeClips,
		nudgeStepFrames,
		resizeClip,
		rippleDeleteClips,
		rippleInsertClips,
		rollingTrim,
		roundToFrame,
		slideClip,
		slipClip,
		reconcileClipTransitions,
		splitClipAtTimes,
		splitClipKeyframes,
		snapClipEdge,
		snapClipStart,
		ungroupClips,
		unwrapSequenceClip,
		trimClipKeyframesEnd,
		trimClipKeyframesStart,
		updateClipProperty,
		updateClipVisual,
		wrapClipsInSequence,
		type ClipInsertRequest,
		type Clip,
		type AudioCrossfadeRequest,
		type ClipPropertyBatchRequest,
		type ClipPropertyChangeRequest,
		type ClipColorLabelRequest,
		type ClipSpeedPresetRequest,
		type ClipSpeedRampRequest,
		type ClipSplitRequest,
		type TrackCutRequest,
		type SilenceCutRequest,
		type ClipVisualUpdateRequest,
		type KeyframeProperty,
		type TimelineCommandRequest,
		type ClipSyncPlacement,
		type Track,
		type Marker
	} from '$lib/editor/timeline';
	import { planMarkerSplits } from '$lib/editor/marker-split';
	import { planSplitAllAtPlayhead } from '$lib/editor/clip-split-all';
	import { normalizeMarkerLabel, sortMarkers } from '$lib/editor/markers';
	import {
		groupCommentsByTime,
		type CommentTimeGroup,
		type ProjectComment
	} from '$lib/editor/comments';
	import {
		alignClips,
		distributeClips,
		equalizeDurations,
		type ClipAlignMode,
		type ClipLayoutBlockReason,
		type ClipLayoutResult
	} from '$lib/editor/clip-align';
	import {
		joinAdjacentClips,
		type JoinClipsBlockReason
	} from '$lib/editor/clip-join';
	import { closeClipGaps, insertGapAtPlayhead } from '$lib/editor/clip-gaps';
	import { planClipSlip, type ClipSlipDirection, type ClipSlipStep } from '$lib/editor/clip-slip';
	import {
		findCutTarget,
		type CutNavigationDirection
	} from '$lib/editor/cut-navigation';
	import { planClipRoll, type ClipRollDirection, type ClipRollStep } from '$lib/editor/clip-roll';
	import { planClipTrim } from '$lib/editor/clip-trim';
	import { planClipRippleTrim, type ClipRippleTrimSide } from '$lib/editor/clip-ripple-trim';
	import { planSilenceCut } from '$lib/editor/silence-cut';
	import InsertGapDialog from './dialogs/InsertGapDialog.svelte';
	import StartDurationDialog from './dialogs/StartDurationDialog.svelte';
	import ReplaceMediaDialog from './dialogs/ReplaceMediaDialog.svelte';
	import {
		isReplaceableMediaClip,
		planReplaceMedia,
		type ReplaceMediaError
	} from '$lib/editor/clip-replace';
	import {
		planClipTiming,
		type ClipTimingError,
		type TimingFormat
	} from '$lib/editor/clip-timing';
	import {
		DEFAULT_START_TIMECODE,
		formatProjectTimecodeAtTime,
		parseStartTimecodeFrames
	} from '$lib/editor/start-timecode';
	import {
		planClipTrackMove,
		type ClipTrackMove,
		type ClipTrackMoveBlockReason
	} from '$lib/editor/clip-track-move';
	import {
		clampSpeedPreset,
		getConstantClipSpeed,
		isSpeedPresetActive,
		QUICK_SPEED_PRESETS
	} from '$lib/editor/speed-presets';
	import {
		applySpeedPresetToTracks,
		applySpeedRampToTracks
	} from '$lib/editor/speed-preset-apply';
	import {
		applyClipColorLabelToTracks,
		CLIP_COLOR_LABEL_KEYS,
		CLIP_COLOR_PALETTE,
		getClipColorHex,
		getClipColorLabel,
		getClipIdsWithColorLabel,
		getCommonClipColorLabel,
		type ClipColorOptionId
	} from '$lib/editor/clip-color-label';
	import { isVisualTrack, toggleTrackVisibility } from '$lib/editor/track-visibility';
	import {
		DEFAULT_HISTORY_LABEL,
		describeUndoHistory,
		historyJump,
		type HistoryLabel
	} from '$lib/editor/undo-history';
	import {
		resolvePlaybackRange,
		resolvePlaybackStartTime,
		stepPlaybackTime,
		type PlaybackRange
	} from '$lib/editor/player';
	import { sound } from '$lib/sound';
	import { isChromaKeyActive } from '$lib/chroma';
	import type { MediaAsset } from '$lib/editor/sidebar';
	import Waveform from './Waveform.svelte';
	import {
		formatShortcut,
		useShortcuts,
		type ShortcutBinding,
		type ShortcutSpec
	} from '$lib/shortcuts';
	import { key } from '$lib/editor/keymap.svelte';
	const shortcutLabel = (id: string) => formatShortcut(key(id));
	import { cn } from '$lib/utils';
	import ContextHelp from './ContextHelp.svelte';
	import { nextStep } from '$lib/editor/next-step.svelte';
	import { t } from '$lib/i18n/index.svelte';

	type Props = {
		currentTime?: number;
		duration?: number;
		playbackEnd?: number;
		tracks?: Track[];
		zoom?: number;
		frameRate?: number;
		startTimecode?: string;
		isPlaying?: boolean;
		onSeek?: (time: number) => void;
		onClipSelect?: (clipId: string | null) => void;
		onClipSelectionChange?: (clipIds: string[]) => void;
		onTracksChange?: (tracks: Track[]) => void;
		onAssetDrop?: (assetId: string, trackId: string, startTime: number) => void;
		onResourceDrop?: (resourceId: string, trackId: string, startTime: number) => void;
		onCreateTextAt?: (trackId: string, startTime: number) => void;
		onAddTitle?: () => void;
		onAddShape?: (kind: ShapeKind) => void;
		activeTool?: EditorTool;
		snappingEnabled?: boolean;
		effectRequest?: EffectApplyRequest | null;
		clipInsertRequest?: ClipInsertRequest | null;
		clipPropertyChangeRequest?: ClipPropertyChangeRequest | null;
		clipPropertyBatchRequest?: ClipPropertyBatchRequest | null;
		audioCrossfadeRequest?: AudioCrossfadeRequest | null;
		clipColorLabelRequest?: ClipColorLabelRequest | null;
		speedPresetRequest?: ClipSpeedPresetRequest | null;
		speedRampRequest?: ClipSpeedRampRequest | null;
		clipSplitRequest?: ClipSplitRequest | null;
		trackCutRequest?: TrackCutRequest | null;
		silenceCutRequest?: SilenceCutRequest | null;
		sceneCutPreview?: number[];
		blackRangePreview?: { start: number; end: number }[];
		visualUpdateRequest?: ClipVisualUpdateRequest | null;
		commandRequest?: TimelineCommandRequest | null;
		onEffectApplied?: (label: string) => void;
		historyEpoch?: number;
		onHistoryAvailabilityChange?: (canUndo: boolean, canRedo: boolean) => void;
		playbackRate?: number;
		loopEnabled?: boolean;
		selectedClipId?: string | null;
		rippleMode?: boolean;
		markers?: Marker[];
		onMarkersChange?: (markers: Marker[]) => void;
		comments?: ProjectComment[];
		onJumpToComment?: (id: string) => void;
		inOutPoints?: { in: number | null; out: number | null };
		playbackRange?: PlaybackRange;
		onInOutPointsChange?: (points: { in: number | null; out: number | null }) => void;
		onSetInPoint?: () => void;
		onSetOutPoint?: () => void;
		onClearInOutPoints?: () => void;
		onPropertiesOpen?: () => void;
		onAddKeyframes?: (clipId: string, properties: KeyframeProperty[], time: number) => void;
		onRemoveKeyframesAtTime?: (clipId: string, time: number) => void;
		onSequenceEdit?: (clipId: string) => void;
		onDestructiveAction?: () => void;
		onSyncClipsByAudio?: () => void;
		onNotice?: (message: string) => void;
		onShowShortcuts?: () => void;
		mediaAssets?: MediaAsset[];
	};

	type ClipboardEntry = {
		clip: Clip;
		sourceTrackId: string;
		offset: number;
	};

	type TimelineClipboard = {
		entries: ClipboardEntry[];
	};

	type TimelinePointerInteraction = {
		pointerId: number;
		target: HTMLElement;
	};

	type ThumbnailJob = {
		id: string;
		clipId: string;
		time: number;
		priority: 'hover' | 'filmstrip';
		frameIndex?: number;
	};

	type ClipDrag = {
		clipId: string;
		sourceTrackId: string;
		targetTrackId: string;
		pointerOffsetX: number;
		originClientX: number;
		originClientY: number;
		originalTracks: Track[];
		didMove: boolean;
	};

	type ClipTrim = {
		clipId: string;
		trackId: string;
		mode: 'trim' | 'rolling' | 'slip' | 'slide' | 'fade';
		edge: 'start' | 'end';
		originClientX: number;
		originScrollLeft: number;
		originalEdgeTime: number;
		originalTracks: Track[];
		didMove: boolean;
	};

	type ClipFadeDrag = {
		clipId: string;
		trackId: string;
		edge: 'in' | 'out';
		originClientX: number;
		originScrollLeft: number;
		originalFade: number;
		originalTracks: Track[];
		maxFade: number;
		didMove: boolean;
	};

	type TimelinePan = {
		clientX: number;
		clientY: number;
		scrollLeft: number;
		scrollTop: number;
	};

	type MarqueeDrag = {
		pointerId: number;
		originClientX: number;
		originClientY: number;
		originX: number;
		originY: number;
		currentX: number;
		currentY: number;
		baseSelection: string[];
		restoreSelection: string[];
		didMove: boolean;
		lastSelectionKey: string;
	};

	const escapeShortcut: ShortcutSpec = { key: 'escape' };
	const redoAltShortcut: ShortcutSpec = { key: 'y', ctrlOrMeta: true };

	const timelineShortcuts = $derived<ShortcutBinding[]>([
		// trim timecode readout opens while the user holds an arrow key
		{
			...key('step-back'),
			ignoreWhenTyping: true,
			ignoreWithModifiers: true,
			onKeyDown: trimByArrow(-1, 1)
		},
		{
			...key('step-forward'),
			ignoreWhenTyping: true,
			ignoreWithModifiers: true,
			onKeyDown: trimByArrow(1, 1)
		},
		{
			...key('ten-back'),
			ignoreWhenTyping: true,
			onKeyDown: trimByArrow(-1, 10)
		},
		{
			...key('ten-forward'),
			ignoreWhenTyping: true,
			onKeyDown: trimByArrow(1, 10)
		},
		{
			...key('nudge-left-frame'),
			ignoreWhenTyping: true,
			onKeyDown: () => nudgeSelectedClips(-1, false)
		},
		{
			...key('nudge-right-frame'),
			ignoreWhenTyping: true,
			onKeyDown: () => nudgeSelectedClips(1, false)
		},
		{
			...key('nudge-left-second'),
			ignoreWhenTyping: true,
			onKeyDown: () => nudgeSelectedClips(-1, true)
		},
		{
			...key('nudge-right-second'),
			ignoreWhenTyping: true,
			onKeyDown: () => nudgeSelectedClips(1, true)
		},
		{
			...key('move-clip-up-track'),
			ignoreWhenTyping: true,
			onKeyDown: () => moveSelectedClipsToTrack(-1)
		},
		{
			...key('move-clip-down-track'),
			ignoreWhenTyping: true,
			onKeyDown: () => moveSelectedClipsToTrack(1)
		},
		{
			...key('play'),
			ignoreWhenTyping: true,
			onKeyDown: togglePlaybackFromKeyboard
		},
		{
			...escapeShortcut,
			ignoreWhenTyping: true,
			enabled: () => marquee !== null,
			onKeyDown: cancelMarquee
		},
		{
			...escapeShortcut,
			ignoreWhenTyping: true,
			enabled: () => clipTrim !== null,
			onKeyDown: cancelClipTrim
		},
		{
			...escapeShortcut,
			ignoreWhenTyping: true,
			enabled: () => clipDrag !== null,
			onKeyDown: cancelClipDrag
		},
		{ ...escapeShortcut, ignoreWhenTyping: true, onKeyDown: clearClipSelection },
		{ ...key('undo'), ignoreWhenTyping: true, onKeyDown: undoTimeline },
		{ ...key('redo'), ignoreWhenTyping: true, onKeyDown: redoTimeline },
		{ ...redoAltShortcut, ignoreWhenTyping: true, onKeyDown: redoTimeline },
		{ ...key('select-all'), ignoreWhenTyping: true, onKeyDown: selectAllClips },
		{ ...key('split'), ignoreWhenTyping: true, onKeyDown: splitClipAtPlayhead },
		{
			...key('split-all-at-playhead'),
			ignoreWhenTyping: true,
			onKeyDown: splitAllClipsAtPlayhead
		},
		{
			...key('split-at-markers'),
			ignoreWhenTyping: true,
			onKeyDown: splitClipsAtMarkers
		},
		{ ...key('ungroup'), ignoreWhenTyping: true, onKeyDown: ungroupSelectedClips },
		{ ...key('group'), ignoreWhenTyping: true, onKeyDown: groupSelectedClips },
		{ ...key('cut'), ignoreWhenTyping: true, onKeyDown: cutSelectedClips },
		{ ...key('copy'), ignoreWhenTyping: true, onKeyDown: copySelectedClips },
		{ ...key('paste'), ignoreWhenTyping: true, onKeyDown: pasteClips },
		{ ...key('duplicate'), ignoreWhenTyping: true, onKeyDown: duplicateSelectedClips },
		{ ...key('insert'), ignoreWhenTyping: true, onKeyDown: insertClipsAtPlayhead },
		{ ...key('overwrite'), ignoreWhenTyping: true, onKeyDown: overwriteClipsAtPlayhead },
		{
			...key('clear-in-out'),
			ignoreWhenTyping: true,
			onKeyDown: () => {
				onClearInOutPoints();
				sound.select();
			}
		},
		{
			...key('shortcuts'),
			ignoreWhenTyping: true,
			onKeyDown: openShortcutsDialog
		},
		{ ...key('zoom-in'), ignoreWhenTyping: true, onKeyDown: zoomIn },
		{ ...key('zoom-out'), ignoreWhenTyping: true, onKeyDown: zoomOut },
		{ ...key('fit-timeline'), ignoreWhenTyping: true, onKeyDown: fitTimelineToWindow },
		{ ...key('start'), ignoreWhenTyping: true, onKeyDown: skipBack },
		{ ...key('end'), ignoreWhenTyping: true, onKeyDown: skipForward },
		{
			...key('previous-cut'),
			ignoreWhenTyping: true,
			ignoreWithModifiers: true,
			onKeyDown: () => jumpToCut('previous')
		},
		{
			...key('next-cut'),
			ignoreWhenTyping: true,
			ignoreWithModifiers: true,
			onKeyDown: () => jumpToCut('next')
		},
		{ ...key('delete'), ignoreWhenTyping: true, onKeyDown: deleteSelection },
		{ key: 'Backspace', ignoreWhenTyping: true, onKeyDown: deleteSelection },
		{ ...key('ripple-delete'), ignoreWhenTyping: true, onKeyDown: rippleDeleteSelectedClips },
		{
			key: 'Backspace',
			shift: true,
			ignoreWhenTyping: true,
			onKeyDown: rippleDeleteSelectedClips
		},
		{ ...key('trim-start'), ignoreWhenTyping: true, onKeyDown: trimSelectedClipStarts },
		{ ...key('trim-end'), ignoreWhenTyping: true, onKeyDown: trimSelectedClipEnds },
		{
			...key('ripple-trim-previous'),
			ignoreWhenTyping: true,
			onKeyDown: () => rippleTrimAtPlayhead('previous')
		},
		{
			...key('ripple-trim-next'),
			ignoreWhenTyping: true,
			onKeyDown: () => rippleTrimAtPlayhead('next')
		},
		{
			...key('trim-start-inward-frame'),
			ignoreWhenTyping: true,
			onKeyDown: () => trimSelectedClipsBy('start', 'inward', false)
		},
		{
			...key('trim-start-inward-second'),
			ignoreWhenTyping: true,
			onKeyDown: () => trimSelectedClipsBy('start', 'inward', true)
		},
		{
			...key('trim-start-outward-frame'),
			ignoreWhenTyping: true,
			onKeyDown: () => trimSelectedClipsBy('start', 'outward', false)
		},
		{
			...key('trim-start-outward-second'),
			ignoreWhenTyping: true,
			onKeyDown: () => trimSelectedClipsBy('start', 'outward', true)
		},
		{
			...key('trim-end-inward-frame'),
			ignoreWhenTyping: true,
			onKeyDown: () => trimSelectedClipsBy('end', 'inward', false)
		},
		{
			...key('trim-end-inward-second'),
			ignoreWhenTyping: true,
			onKeyDown: () => trimSelectedClipsBy('end', 'inward', true)
		},
		{
			...key('trim-end-outward-frame'),
			ignoreWhenTyping: true,
			onKeyDown: () => trimSelectedClipsBy('end', 'outward', false)
		},
		{
			...key('trim-end-outward-second'),
			ignoreWhenTyping: true,
			onKeyDown: () => trimSelectedClipsBy('end', 'outward', true)
		},
		{ ...key('marker'), ignoreWhenTyping: true, onKeyDown: () => addMarkerAtPlayhead() },
		{
			...key('keyframe'),
			ignoreWhenTyping: true,
			// K is the JKL shuttle pause key: while playing (or shuttling) it pauses;
			// while paused it keeps the original add-keyframes-at-playhead behavior
			onKeyDown: () => {
				if (isPlaying || shuttleKey !== null) {
					stopPlayback();
					clearShuttle();
					sound.pause();
					return;
				}
				addKeyframesAtPlayhead();
			}
		},
		{ ...key('freeze'), ignoreWhenTyping: true, onKeyDown: freezeSelectedClipsAtPlayhead },
		{ ...key('reverse'), ignoreWhenTyping: true, onKeyDown: toggleSelectedClipsReversed },
		{ ...key('detach-audio'), ignoreWhenTyping: true, onKeyDown: detachSelectedAudio },
		{
			...key('in'),
			ignoreWhenTyping: true,
			onKeyDown: () => {
				onSetInPoint();
				sound.select();
			}
		},
		{
			...key('out'),
			ignoreWhenTyping: true,
			onKeyDown: () => {
				onSetOutPoint();
				sound.select();
			}
		},
		{ ...key('play'), ignoreWhenTyping: true, onKeyDown: togglePlay },
		{
			...key('shuttle-back'),
			ignoreWhenTyping: true,
			onKeyDown: () => handleShuttleKey('back'),
			onKeyUp: () => handleShuttleKeyUp('back')
		},
		{
			...key('shuttle-forward'),
			ignoreWhenTyping: true,
			onKeyDown: () => handleShuttleKey('forward'),
			onKeyUp: () => handleShuttleKeyUp('forward')
		}
	]);

	const TRACK_COLORS: Record<string, { bg: string; border: string; accent: string; dot: string }> =
		{
			blue: {
				bg: 'bg-blue-500/10',
				border: 'border-blue-500/30',
				accent: 'text-blue-400',
				dot: 'bg-blue-500'
			},
			purple: {
				bg: 'bg-purple-500/10',
				border: 'border-purple-500/30',
				accent: 'text-purple-400',
				dot: 'bg-purple-500'
			},
			emerald: {
				bg: 'bg-emerald-500/10',
				border: 'border-emerald-500/30',
				accent: 'text-emerald-400',
				dot: 'bg-emerald-500'
			},
			amber: {
				bg: 'bg-amber-500/10',
				border: 'border-amber-500/30',
				accent: 'text-amber-400',
				dot: 'bg-amber-500'
			}
		};

	let {
		currentTime = $bindable(0),
		duration = 30,
		playbackEnd = duration,
		tracks = $bindable([] as Track[]),
		zoom = $bindable(100),
		frameRate = FRAME_RATE,
		startTimecode = DEFAULT_START_TIMECODE,
		isPlaying = $bindable(false),
		onSeek = () => {},
		onClipSelect = () => {},
		onClipSelectionChange = () => {},
		onTracksChange = () => {},
		onAssetDrop = () => {},
		onResourceDrop = () => {},
		onCreateTextAt = () => {},
		onAddTitle = () => {},
		onAddShape = () => {},
		activeTool = 'select',
		snappingEnabled = true,
		effectRequest = null,
		clipInsertRequest = null,
		clipPropertyChangeRequest = null,
		clipPropertyBatchRequest = null,
		audioCrossfadeRequest = null,
		clipColorLabelRequest = null,
		speedPresetRequest = null,
		speedRampRequest = null,
		clipSplitRequest = null,
		trackCutRequest = null,
		silenceCutRequest = null,
		sceneCutPreview = [],
		blackRangePreview = [],
		visualUpdateRequest = null,
		commandRequest = null,
		onEffectApplied = () => {},
		historyEpoch = 0,
		onHistoryAvailabilityChange = () => {},
		playbackRate = $bindable(1),
		loopEnabled = false,
		selectedClipId = $bindable(null),
		rippleMode = false,
		markers = [],
		onMarkersChange = () => {},
		comments = [],
		onJumpToComment = () => {},
		inOutPoints = { in: null, out: null },
		playbackRange = undefined,
		onInOutPointsChange = () => {},
		onSetInPoint = () => {},
		onSetOutPoint = () => {},
		onClearInOutPoints = () => {},
		onPropertiesOpen = () => {},
		onAddKeyframes = () => {},
		onRemoveKeyframesAtTime = () => {},
		onSequenceEdit = () => {},
		mediaAssets = [],
		onDestructiveAction = () => {},
		onSyncClipsByAudio = () => {},
		onNotice = () => {},
		onShowShortcuts = () => {}
	}: Props = $props();

	let scrollContainer = $state<HTMLElement | null>(null);
	let headerScrollContainer = $state<HTMLElement | null>(null);
	// visible horizontal window of the timeline in pixels; clips and ruler marks
	// outside it are not rendered
	let timelineViewportLeft = $state(0);
	let timelineViewportWidth = $state(0);
	let viewportFrame: number | null = null;
	let minimapTrack = $state<HTMLElement | null>(null);
	let minimapWidth = $state(0);
	let minimapHeight = $state(0);
	let minimapDrag = $state<{
		pointerId: number;
		startX: number;
		originLeft: number;
		startScrollLeft: number;
	} | null>(null);
	let isDraggingPlayhead = $state(false);
	let playbackFrame: number | null = null;
	let lastPlaybackTimestamp: number | null = null;
	// JKL shuttle state: held direction key accelerates through 1x -> 2x -> 4x
	let shuttleKey = $state<'back' | 'forward' | null>(null);
	let shuttleLevel = 0;
	let shuttleRampTimer: ReturnType<typeof setInterval> | null = null;
	let clipboard = $state<TimelineClipboard | null>(null);
	let clipboardPanelOpen = $state(false);
	let clipDrag = $state<ClipDrag | null>(null);
	let clipTrim = $state<ClipTrim | null>(null);
	let clipFadeDrag = $state<ClipFadeDrag | null>(null);
	let marquee = $state<MarqueeDrag | null>(null);
	let timelinePan = $state<TimelinePan | null>(null);
	let inOutDrag = $state<{ edge: 'in' | 'out' } | null>(null);
	let markerDrag = $state<{
		id: string;
		originTime: number;
		originClientX: number;
		originScrollLeft: number;
		didMove: boolean;
	} | null>(null);
	let selectedMarkerId = $state<string | null>(null);
	let markerMenuOpen = $state(false);
	let markerRenameId = $state<string | null>(null);
	let markerRenameValue = $state('');
	let pointerInteraction: TimelinePointerInteraction | null = null;
	let timelineRenderer: ComposedFrameRenderer | null = null;
	let thumbnailWorker: Worker | null = null;
	let activeThumbnailJob: ThumbnailJob | null = null;
	let thumbnailJobs: ThumbnailJob[] = [];
	let thumbnailJobIds = new SvelteSet<string>();
	let filmstripFrames = $state<Record<string, string[]>>({});
	let hoverPreview = $state<{ clipId: string; x: number; y: number; image: string | null } | null>(
		null
	);
	let activeTrackId = $state<string | null>(tracks[0]?.id ?? null);
	let selectedClipIds = $state<string[]>(selectedClipId ? [selectedClipId] : []);
	let contextMenuClipId = $state<string | null>(null);
	let clipContextMenuOpen = $state(false);
	let fittedZoom = $state<number | null>(null);
	let rulerDisplayMode = $state<RulerDisplayMode>(readStoredRulerDisplayMode());
	let fittedRange = $state<{ start: number; end: number } | null>(null);
	type HistorySnapshot = { tracks: Track[]; markers: Marker[] };
	type HistoryEntry = { snapshot: HistorySnapshot; label: HistoryLabel };
	let undoHistory = $state<HistoryEntry[]>([]);
	let redoHistory = $state<HistoryEntry[]>([]);
	let historyPanelOpen = $state(false);
	const historyView = $derived(
		describeUndoHistory(
			undoHistory.map((entry) => entry.label),
			redoHistory.map((entry) => entry.label)
		)
	);
	let timelineScrollbarHeight = $state(0);
	let clipIdSequence = 0;

	const assetsById = $derived(new Map(mediaAssets.map((asset) => [asset.id, asset])));
	let trackIdSequence = 0;
	let effectIdSequence = 0;
	let handledEffectRequestId: string | null = null;
	let handledClipInsertRequestId: string | null = null;
	let handledClipPropertyChangeRequestId: string | null = null;
	let handledClipPropertyBatchRequestId: string | null = null;
	let handledAudioCrossfadeRequestId: string | null = null;
	let handledClipColorLabelRequestId: string | null = null;
	let handledSpeedPresetRequestId: string | null = null;
	let handledSpeedRampRequestId: string | null = null;
	let handledClipSplitRequestId: string | null = null;
	let handledTrackCutRequestId: string | null = null;
	let handledSilenceCutRequestId: string | null = null;
	let handledVisualUpdateRequestId: string | null = null;
	let handledCommandRequestId: string | null = null;
	let handledHistoryEpoch = 0;
	let textEditorOpen = $state(false);
	let insertGapDialogOpen = $state(false);
	let timingDialogOpen = $state(false);
	let timingDialogClipId = $state<string | null>(null);
	let replaceMediaDialogOpen = $state(false);
	let replaceMediaClipId = $state<string | null>(null);
	let editingTextClipId = $state<string | null>(null);
	let textDraft = $state('');
	let textStyleDraft = $state<TextStyle | null>(null);
	let editingTrackId = $state<string | null>(null);
	let trackNameDraft = $state('');
	// shown while trimming: the exact timecode of the edge being trimmed
	let trimReadout = $state<{ label: string; time: number } | null>(null);
	let trimReadoutTimer: ReturnType<typeof setTimeout> | null = null;
	let snapGuideTime = $state<number | null>(null);
	let snapEnabled = $state(true);
	let altPressed = $state(false);
	// Shift while dragging a clip keeps it on its track instead of snapping
	const snappingActive = $derived(snapEnabled && !altPressed);

	const TRACK_HEIGHT = 44;
	const RULER_HEIGHT = 28;
	const HEADER_WIDTH = 164;
	const MINIMAP_HEIGHT = 28;
	const MINIMAP_PADDING_PX = 4;
	const MINIMAP_LANE_GAP_PX = 1;
	// read at call time: FRAME_RATE is a live project setting
	const playbackFrameIntervalMs = () => 1000 / FRAME_RATE;
	const DRAG_THRESHOLD_PX = 3;
	const AUTO_SCROLL_EDGE_PX = 28;
	const AUTO_SCROLL_STEP_PX = 12;
	const HISTORY_LIMIT = 100;
	const SNAP_THRESHOLD_PX = 10;
	const TIMELINE_OVERSCAN_PX = 600;
	const FIT_PADDING_PX = 24;
	const TRACK_COLOR_NAMES = Object.keys(TRACK_COLORS);
	const timelineIconButtonClass =
		'size-6 shrink-0 rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground';
	const timelineActiveButtonClass = 'bg-wash text-primary hover:bg-wash hover:text-primary';
	const trackIconButtonClass =
		'flex size-[18px] shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-30';
	const trackActiveButtonClass = 'bg-wash text-primary hover:bg-wash hover:text-primary';
	const TEXT_FONT_FAMILIES = [
		...new Set(TEXT_PRESETS.map((preset) => preset.textStyle.fontFamily))
	];
	const TEXT_FONT_WEIGHTS = [400, 500, 600, 700, 800] as const;

	const pixelsPerSecond = $derived(zoom * TIMELINE_PIXELS_PER_SECOND_PER_ZOOM);
	const contentEnd = $derived(
		Math.max(
			0,
			...tracks.flatMap((track) => track.clips.map((clip) => clip.startTime + clip.duration))
		)
	);
	const visibleTimeWindow = $derived.by(() => {
		const pps = pixelsPerSecond;
		const width = timelineViewportWidth > 0 ? timelineViewportWidth : 1200;
		return {
			start: Math.max(0, (timelineViewportLeft - TIMELINE_OVERSCAN_PX) / pps),
			end: (timelineViewportLeft + width + TIMELINE_OVERSCAN_PX) / pps
		};
	});
	// keep selected clips mounted even if the view scrolls away from them
	function getVisibleClips(clips: Clip[]): Clip[] {
		if (timelineViewportWidth <= 0) return clips;
		const { start, end } = visibleTimeWindow;
		return clips.filter((clip) => {
			if (clip.id === selectedClipId || selectedClipIds.includes(clip.id)) return true;
			return clip.startTime + clip.duration >= start && clip.startTime <= end;
		});
	}
	const playheadX = $derived(currentTime * pixelsPerSecond);
	const marqueeBox = $derived.by(() => {
		const drag = marquee;
		if (!drag || !drag.didMove) return null;
		return normalizeMarqueeRect(
			{ x: drag.originX, y: drag.originY },
			{ x: drag.currentX, y: drag.currentY }
		);
	});
	const markerPositions = $derived(
		markers.map((marker) => ({ ...marker, x: marker.time * pixelsPerSecond }))
	);
	const commentMarkers = $derived(
		groupCommentsByTime(comments).map((group) => ({
			...group,
			x: group.time * pixelsPerSecond
		}))
	);
	const effectivePlaybackEnd = $derived(Math.max(0, Math.min(playbackEnd, duration)));
	const activePlaybackRange = $derived(
		playbackRange ?? resolvePlaybackRange(inOutPoints, effectivePlaybackEnd)
	);
	const fitTarget = $derived(
		resolveTimelineFitTarget({
			playbackRange: activePlaybackRange,
			contentEnd,
			fallbackDuration: duration
		})
	);
	const fitTimelineLabelKey = $derived(
		fitTarget.mode === 'in-out'
			? 'fitTimelineInOut'
			: fitTarget.mode === 'content'
				? 'fitTimelineContent'
				: 'fitTimelineToWindow'
	);
	const fitTimelineLabel = $derived(t(fitTimelineLabelKey));
	const fitActive = $derived(
		fittedZoom !== null && fittedRange !== null && Math.abs(zoom - fittedZoom) < 0.001
	);
	// while a fitted range is active, size the canvas from the content plus a
	// right margin instead of the trailing paste room, so fitting all content
	// cannot leave a horizontal scrollbar behind
	const timelineWidth = $derived(
		fitActive
			? Math.max(contentEnd * pixelsPerSecond + FIT_PADDING_PX, timelineViewportWidth)
			: Math.max(duration * pixelsPerSecond + 200, 800)
	);
	const minimapHasContent = $derived(tracks.some((track) => track.clips.length > 0));
	const minimapTotalDuration = $derived(
		pixelsPerSecond > 0 ? timelineWidth / pixelsPerSecond : 0
	);
	const minimapLaneCount = $derived(getMinimapLaneCount(tracks.length));
	const minimapLaneHeight = $derived.by(() => {
		if (minimapLaneCount <= 0) return 0;
		const innerHeight = minimapHeight > 0 ? minimapHeight : MINIMAP_HEIGHT - MINIMAP_PADDING_PX * 2;
		const available =
			innerHeight - Math.max(0, minimapLaneCount - 1) * MINIMAP_LANE_GAP_PX;
		return Math.max(1, available / minimapLaneCount);
	});
	const minimapBlocks = $derived(buildMinimapBlocks(tracks, minimapTotalDuration, minimapWidth));
	const minimapWindow = $derived(
		projectMinimapWindow({
			scrollLeft: timelineViewportLeft,
			viewportWidth: timelineViewportWidth,
			totalWidth: timelineWidth,
			minimapWidth
		})
	);
	const minimapPlayheadX = $derived(
		timeToMinimapX(currentTime, minimapTotalDuration, minimapWidth)
	);
	const minimapMarkers = $derived(
		markers.map((marker) => ({
			id: marker.id,
			x: timeToMinimapX(marker.time, minimapTotalDuration, minimapWidth)
		}))
	);
	const timelineStartFrame = $derived(
		parseStartTimecodeFrames(startTimecode, normalizeFrameRate(frameRate))
	);
	const rulerStep = $derived(getRulerStep(pixelsPerSecond, rulerDisplayMode, frameRate));
	const snapGridIntervals = $derived(getSnapGridIntervals(pixelsPerSecond));
	const rulerModeLabelKey = $derived(
		rulerDisplayMode === 'timecode'
			? 'rulerDisplayTimecode'
			: rulerDisplayMode === 'seconds'
				? 'rulerDisplaySeconds'
				: 'rulerDisplayFrames'
	);
	const rulerModeLabel = $derived(t(rulerModeLabelKey));
	const rulerModeIcon = $derived(
		rulerDisplayMode === 'timecode'
			? 'Clock'
			: rulerDisplayMode === 'seconds'
				? 'TimerReset'
				: 'Film'
	);

	const rulerMarks = $derived.by(() => {
		const marks: { time: number; frame: number; major: boolean; label: string | null }[] = [];
		const { majorFrames, minorFrames } = rulerStep;
		const fps = normalizeFrameRate(frameRate);
		const pps = pixelsPerSecond;
		const overscan = TIMELINE_OVERSCAN_PX / pps;
		const maxTime = Math.min(duration, timelineWidth / pps);
		const windowStart =
			timelineViewportWidth > 0 ? Math.max(0, timelineViewportLeft / pps - overscan) : 0;
		const windowEnd =
			timelineViewportWidth > 0
				? Math.min(maxTime, (timelineViewportLeft + timelineViewportWidth) / pps + overscan)
				: maxTime;
		const maxFrame = Math.floor(maxTime * fps + 1e-6);
		const firstFrame = Math.max(0, Math.floor((windowStart * fps) / minorFrames) * minorFrames);
		const lastFrame = Math.max(firstFrame, Math.ceil((windowEnd * fps) / minorFrames) * minorFrames);

		for (let frame = firstFrame; frame <= lastFrame; frame += minorFrames) {
			if (frame > maxFrame) break;
			const major = frame % majorFrames === 0;
			marks.push({
				time: frame / fps,
				frame,
				major,
				label: major
					? formatRulerLabel(frame, rulerDisplayMode, fps, timelineStartFrame)
					: null
			});
		}
		return marks;
	});

	const currentTimeDisplay = $derived(
		timelineStartFrame > 0
			? formatProjectTimecodeAtTime(currentTime, frameRate, startTimecode)
			: formatTimeDisplay(currentTime)
	);
	const selectedClipsHaveEffects = $derived(
		tracks.some((track) =>
			track.clips.some(
				(clip) =>
					(selectedClipIds.includes(clip.id) || selectedClipId === clip.id) &&
					Boolean(clip.effects?.length)
			)
		)
	);
	const selectedClipsHaveTransitions = $derived(
		tracks.some((track) =>
			track.clips.some(
				(clip) =>
					(selectedClipIds.includes(clip.id) || selectedClipId === clip.id) &&
					Boolean(clip.clipTransition)
			)
		)
	);
	const selectedClipsHaveGroup = $derived(
		tracks.some((track) =>
			track.clips.some((clip) => selectedClipIds.includes(clip.id) && Boolean(clip.groupId))
		)
	);
	const selectedSequenceClip = $derived(
		tracks
			.flatMap((track) => track.clips)
			.find((clip) => selectedClipIds.includes(clip.id) && Boolean(clip.sequence)) ?? null
	);
	const selectedTextClip = $derived(
		tracks
			.flatMap((track) => track.clips)
			.find((clip) => clip.id === selectedClipId && Boolean(clip.textStyle)) ?? null
	);
	const selectedUnlockedClips = $derived(
		(() => {
			const selectedIds = new Set(getSelectedClipIds());
			return tracks.flatMap((track) =>
				track.locked ? [] : track.clips.filter((clip) => selectedIds.has(clip.id))
			);
		})()
	);
	const selectedClipsCanSplit = $derived(
		selectedUnlockedClips.some(
			(clip) => currentTime > clip.startTime && currentTime < clip.startTime + clip.duration
		)
	);
	const selectedConstantSpeed = $derived.by(() => {
		const selectedIds = new Set(
			selectedClipIds.length > 0 ? selectedClipIds : selectedClipId ? [selectedClipId] : []
		);
		const speeds = tracks.flatMap((track) =>
			track.clips
				.filter((clip) => selectedIds.has(clip.id))
				.map((clip) => getConstantClipSpeed(clip))
		);
		if (speeds.length === 0) return null;
		const first = speeds[0];
		if (first === null) return null;
		return speeds.every((speed) => speed !== null && Math.abs(speed - first) < 1e-6)
			? first
			: null;
	});
	const selectedClipColorLabel = $derived.by(() => {
		const selectedIds = new Set(getSelectedClipIds());
		const clips = tracks
			.flatMap((track) => track.clips)
			.filter((clip) => selectedIds.has(clip.id));
		return getCommonClipColorLabel(clips);
	});
	const contextMenuClip = $derived(
		contextMenuClipId
			? (tracks.flatMap((track) => track.clips).find((clip) => clip.id === contextMenuClipId) ??
					null)
			: null
	);
	const contextMenuClipLocked = $derived(
		contextMenuClipId
			? tracks.some(
					(track) => track.locked && track.clips.some((clip) => clip.id === contextMenuClipId)
				)
			: false
	);
	const timingDialogClip = $derived(
		timingDialogClipId
			? (tracks.flatMap((track) => track.clips).find((clip) => clip.id === timingDialogClipId) ??
					null)
			: null
	);
	const timingDialogLocked = $derived(
		timingDialogClipId
			? tracks.some(
					(track) => track.locked && track.clips.some((clip) => clip.id === timingDialogClipId)
				)
			: false
	);
	const replaceMediaTrack = $derived(
		replaceMediaClipId
			? (tracks.find((track) =>
					track.clips.some((clip) => clip.id === replaceMediaClipId)
				) ?? null)
			: null
	);
	const replaceMediaDialogClip = $derived(
		replaceMediaTrack?.clips.find((clip) => clip.id === replaceMediaClipId) ?? null
	);
	const replaceMediaDialogLocked = $derived(replaceMediaTrack?.locked ?? false);
	const replaceMediaDialogTrackType = $derived(replaceMediaTrack?.type ?? 'video');
	const clipsCanSplitAtMarkers = $derived(
		planMarkerSplits(tracks, markers, getSelectedClipIds(), FRAME_RATE).splits.length > 0
	);
	const selectedMediaClips = $derived(selectedUnlockedClips.filter(isMediaClip));
	const selectedClipsCanFreeze = $derived(
		selectedMediaClips.some(
			(clip) => currentTime >= clip.startTime && currentTime < clip.startTime + clip.duration
		)
	);
	const selectedClipsCanReverse = $derived(selectedMediaClips.length > 0);
	const selectedClipsWithAudio = $derived(
		selectedMediaClips.filter((clip) => {
			const asset = clip.assetId ? assetsById.get(clip.assetId) : null;
			return (
				clip.audioMuted !== true &&
				asset?.playbackSupported !== false &&
				(asset?.kind === 'audio' || asset?.kind === 'video')
			);
		})
	);
	const audioCrossfadeEnvelopes = $derived(collectTrackAudioCrossfades(tracks));

	function isAudioCrossfadeEligibleClip(clip: Clip): boolean {
		const asset = clip.assetId ? assetsById.get(clip.assetId) : null;
		return (
			asset?.playbackSupported !== false &&
			(asset?.kind === 'audio' || asset?.kind === 'video')
		);
	}

	const selectedClipsCanApplyAudioCrossfade = $derived.by(() =>
		canApplyAudioCrossfade(
			tracks,
			getSelectedClipIds(),
			DEFAULT_AUDIO_CROSSFADE_DURATION,
			{ isEligible: isAudioCrossfadeEligibleClip }
		)
	);
	const selectedClipsHaveAudioCrossfade = $derived.by(() =>
		hasAudioCrossfadeForClips(tracks, getSelectedClipIds())
	);

	function getClipCrossfadeSegments(
		clip: Clip
	): { role: string; left: number; width: number }[] {
		const envelopes = audioCrossfadeEnvelopes.get(clip.id);
		if (!envelopes) return [];
		const clipStart = clip.startTime;
		const clipEnd = clipStart + clip.duration;
		return envelopes.flatMap((envelope) => {
			const start = Math.max(clipStart, envelope.startTime);
			const end = Math.min(clipEnd, envelope.endTime);
			if (!(end > start)) return [];
			return [
				{
					role: envelope.role,
					left: (start - clipStart) * pixelsPerSecond,
					width: Math.max(2, (end - start) * pixelsPerSecond)
				}
			];
		});
	}
	const activeTrackLocked = $derived(
		tracks.find((track) => track.id === activeTrackId)?.locked ?? false
	);
	const filmstripClips = $derived(
		tracks.flatMap((track) =>
			track.clips.filter((clip) => {
				const asset = clip.assetId ? assetsById.get(clip.assetId) : null;
				return asset?.kind === 'video' || asset?.kind === 'image';
			})
		)
	);
	// only the clips in view get filmstrip frames, with a cap so a very long
	// timeline does not decode hundreds of thumbnails in one go
	const visibleFilmstripClips = $derived.by(() => {
		if (timelineViewportWidth <= 0) return filmstripClips.slice(0, 40);
		const { start, end } = visibleTimeWindow;
		return filmstripClips
			.filter((clip) => clip.startTime + clip.duration >= start && clip.startTime <= end)
			.slice(0, 60);
	});

	$effect(() => {
		const container = scrollContainer;
		if (!container) return;

		const updateScrollbarHeight = () => {
			timelineScrollbarHeight = container.offsetHeight - container.clientHeight;
		};
		const frameId = requestAnimationFrame(updateScrollbarHeight);
		const observer = new ResizeObserver(updateScrollbarHeight);
		observer.observe(container);

		return () => {
			cancelAnimationFrame(frameId);
			observer.disconnect();
		};
	});

	// measure the visible timeline window on mount and whenever its size changes
	$effect(() => {
		const container = scrollContainer;
		if (!container) return;
		updateTimelineViewport();
		const observer = new ResizeObserver(() => updateTimelineViewport());
		observer.observe(container);
		return () => {
			observer.disconnect();
			if (viewportFrame !== null) {
				cancelAnimationFrame(viewportFrame);
				viewportFrame = null;
			}
		};
	});

	// the minimap projects into its own pixel width, so remeasure it on resize
	$effect(() => {
		const track = minimapTrack;
		if (!track) return;
		const measure = () => {
			minimapWidth = track.clientWidth;
			minimapHeight = track.clientHeight;
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(track);
		return () => {
			observer.disconnect();
			if (minimapTrack === track) {
				minimapWidth = 0;
				minimapHeight = 0;
			}
		};
	});

	$effect(() => {
		onHistoryAvailabilityChange(undoHistory.length > 0, redoHistory.length > 0);
	});

	$effect(() => {
		timelineRenderer?.dispose();
		timelineRenderer = createFrameRenderer(tracks, mediaAssets);
		filmstripFrames = {};
		thumbnailJobs = [];
		thumbnailJobIds = new SvelteSet();
		untrack(() => queueFilmstripFrames());
		return () => {
			timelineRenderer?.dispose();
			timelineRenderer = null;
		};
	});

	// as the view scrolls or zooms, queue filmstrip frames for clips that just
	// entered the visible window; clips that left keep nothing pending
	$effect(() => {
		const key = visibleFilmstripClips.map((clip) => clip.id).join('|');
		if (!key) return;
		// reading thumbnails and job state inside the queue must not make this
		// effect depend on the state that queueing itself writes
		untrack(() => queueFilmstripFrames());
	});

	$effect(() => {
		if (!selectedClipId && selectedClipIds.length > 0) {
			selectedClipIds = [];
			return;
		}
		if (!selectedClipId || selectedClipIds.includes(selectedClipId)) return;
		selectedClipIds = [selectedClipId];
	});

	$effect(() => {
		if (!clipContextMenuOpen) contextMenuClipId = null;
	});

	$effect(() => {
		if (historyEpoch === handledHistoryEpoch) return;
		handledHistoryEpoch = historyEpoch;
		undoHistory = [];
		redoHistory = [];
		clearClipSelection();
		activeTrackId = tracks[0]?.id ?? null;
	});

	$effect(() => {
		if (!commandRequest || commandRequest.id === handledCommandRequestId) return;
		handledCommandRequestId = commandRequest.id;
		switch (commandRequest.command) {
			case 'undo':
				undoTimeline();
				break;
			case 'redo':
				redoTimeline();
				break;
			case 'history':
				historyPanelOpen = true;
				break;
			case 'split':
				splitClipAtPlayhead();
				break;
			case 'split-all-at-playhead':
				splitAllClipsAtPlayhead();
				break;
			case 'split-at-markers':
				splitClipsAtMarkers();
				break;
			case 'add-markers':
				if (commandRequest.markers?.length) {
					addLabeledMarkers(commandRequest.markers, commandRequest.historyLabel);
				} else {
					addMarkersAtTimes(commandRequest.times ?? []);
				}
				break;
			case 'add-silence-markers':
				addSilenceMarkersAtTimes(commandRequest.times ?? []);
				break;
			case 'add-black-frame-markers':
				addBlackFrameMarkersAtTimes(commandRequest.times ?? []);
				break;
			case 'marker-add':
				addMarkerAtPlayhead(commandRequest.markerLabel ?? '');
				break;
			case 'marker-rename':
				if (commandRequest.markerId) {
					handleMarkerLabelChange(commandRequest.markerId, commandRequest.markerLabel ?? '');
				}
				break;
			case 'marker-delete':
				if (commandRequest.markerId) removeMarker(commandRequest.markerId);
				break;
			case 'split-at-times':
				splitClipsAtTimes(commandRequest.times ?? []);
				break;
			case 'trim-start':
				trimSelectedClipStarts();
				break;
			case 'trim-end':
				trimSelectedClipEnds();
				break;
			case 'ripple-trim-previous':
				rippleTrimAtPlayhead('previous');
				break;
			case 'ripple-trim-next':
				rippleTrimAtPlayhead('next');
				break;
			case 'slip-back-frame':
				slipSelectedClips('backward', 'frame');
				break;
			case 'slip-back-second':
				slipSelectedClips('backward', 'second');
				break;
			case 'slip-forward-frame':
				slipSelectedClips('forward', 'frame');
				break;
			case 'slip-forward-second':
				slipSelectedClips('forward', 'second');
				break;
			case 'roll-back-frame':
				rollSelectedClips('backward', 'frame');
				break;
			case 'roll-back-second':
				rollSelectedClips('backward', 'second');
				break;
			case 'roll-forward-frame':
				rollSelectedClips('forward', 'frame');
				break;
			case 'roll-forward-second':
				rollSelectedClips('forward', 'second');
				break;
			case 'jump-previous-cut':
				jumpToCut('previous');
				break;
			case 'jump-next-cut':
				jumpToCut('next');
				break;
			case 'delete':
				deleteSelectedClips();
				break;
			case 'ripple-delete':
				rippleDeleteSelectedClips();
				break;
			case 'duplicate':
				duplicateSelectedClips();
				break;
			case 'detach-audio':
				detachSelectedAudio();
				break;
			case 'copy':
				copySelectedClips();
				break;
			case 'paste':
				pasteClips();
				break;
			case 'marker':
				addMarkerAtPlayhead();
				break;
			case 'keyframe':
				addKeyframesAtPlayhead();
				break;
			case 'fit-timeline':
				fitTimelineToWindow();
				break;
			case 'zoom-to-selection':
				zoomToSelection();
				break;
			case 'select-same-color-label':
				selectClipsWithSameColorLabel(selectedClipId);
				break;
			case 'align-start':
				alignSelectedClips('start');
				break;
			case 'align-end':
				alignSelectedClips('end');
				break;
			case 'join-clips':
				joinSelectedClips();
				break;
			case 'close-gaps':
				closeSelectedGaps();
				break;
			case 'insert-gap':
				insertGapDialogOpen = true;
				break;
			case 'edit-timing':
				openClipTiming(commandRequest.clipId ?? selectedClipId);
				break;
			case 'replace-media':
				openReplaceMedia(commandRequest.clipId ?? selectedClipId);
				break;
			case 'sync-clips':
				applyClipSyncPlacements(
					commandRequest.clipSyncPlacements ?? [],
					commandRequest.clipSyncSkipped ?? 0
				);
				break;
			case 'distribute':
				distributeSelectedClips();
				break;
			case 'equalize-durations':
				equalizeSelectedClipDurations();
				break;
			case 'move-track-up':
				moveActiveTrack(-1);
				break;
			case 'move-track-down':
				moveActiveTrack(1);
				break;
			case 'toggle-track-visibility':
				toggleActiveTrackVisibility();
				break;
			case 'reveal-clip':
				revealClip(commandRequest.clipId ?? null);
				break;
		}
	});

	// keep a fitted view fitted when the timeline panel is resized; any manual
	// zoom change drops the fit so the normal timeline canvas returns
	$effect(() => {
		if (!fittedRange || fittedZoom === null) return;
		if (Math.abs(zoom - fittedZoom) >= 0.001) {
			fittedRange = null;
			fittedZoom = null;
			return;
		}
		const viewportWidth = timelineViewportWidth;
		if (viewportWidth <= 0) return;
		const result = fitTimelineZoom({
			start: fittedRange.start,
			end: fittedRange.end,
			frameRate: FRAME_RATE,
			viewportWidth,
			paddingPx: FIT_PADDING_PX
		});
		if (Math.abs(result.zoom - fittedZoom) < 0.001) return;
		const container = scrollContainer;
		const nextScrollLeft =
			result.start * result.zoom * TIMELINE_PIXELS_PER_SECOND_PER_ZOOM;
		fittedZoom = result.zoom;
		zoom = result.zoom;
		fittedRange = { start: result.start, end: result.end };
		if (!container) return;
		void tick().then(() => {
			if (scrollContainer !== container) return;
			container.scrollLeft = nextScrollLeft;
			syncHeaderScroll();
			updateTimelineViewport();
		});
	});

	$effect(() => {
		if (!clipInsertRequest || clipInsertRequest.id === handledClipInsertRequestId) return;
		handledClipInsertRequestId = clipInsertRequest.id;
		insertRequestedClip(clipInsertRequest);
	});

	$effect(() => {
		if (
			!clipPropertyChangeRequest ||
			clipPropertyChangeRequest.id === handledClipPropertyChangeRequestId
		)
			return;
		handledClipPropertyChangeRequestId = clipPropertyChangeRequest.id;
		const nextTracks = updateClipProperty(
			tracks,
			clipPropertyChangeRequest.clipId,
			clipPropertyChangeRequest.updater
		);
		if (nextTracks === tracks) return;
		commitTracks(
			nextTracks,
			tracks,
			clipPropertyChangeRequest.historyLabel ?? DEFAULT_HISTORY_LABEL
		);
	});

	$effect(() => {
		if (
			!clipPropertyBatchRequest ||
			clipPropertyBatchRequest.id === handledClipPropertyBatchRequestId
		)
			return;
		handledClipPropertyBatchRequestId = clipPropertyBatchRequest.id;
		let nextTracks = tracks;
		for (const clipId of clipPropertyBatchRequest.clipIds) {
			nextTracks = updateClipProperty(nextTracks, clipId, clipPropertyBatchRequest.updater);
		}
		if (nextTracks === tracks) return;
		commitTracks(
			nextTracks,
			tracks,
			clipPropertyBatchRequest.historyLabel ?? DEFAULT_HISTORY_LABEL,
			clipPropertyBatchRequest.historyCoalesceKey
		);
	});

	$effect(() => {
		if (!clipColorLabelRequest || clipColorLabelRequest.id === handledClipColorLabelRequestId) return;
		handledClipColorLabelRequestId = clipColorLabelRequest.id;
		applyColorLabelToClips(clipColorLabelRequest.clipIds, clipColorLabelRequest.colorLabel);
	});

	$effect(() => {
		if (
			!audioCrossfadeRequest ||
			audioCrossfadeRequest.id === handledAudioCrossfadeRequestId
		)
			return;
		handledAudioCrossfadeRequestId = audioCrossfadeRequest.id;
		const nextTracks =
			audioCrossfadeRequest.action === 'apply'
				? applyAudioCrossfadeToTracks(
						tracks,
						audioCrossfadeRequest.clipIds,
						audioCrossfadeRequest.duration ?? DEFAULT_AUDIO_CROSSFADE_DURATION,
						{ frameRate: FRAME_RATE, isEligible: isAudioCrossfadeEligibleClip }
					)
				: removeAudioCrossfadeFromClips(tracks, audioCrossfadeRequest.clipIds, {
						frameRate: FRAME_RATE
					});
		if (nextTracks === tracks) return;
		commitTracks(nextTracks, tracks, 'historyAudioCrossfade');
	});

	$effect(() => {
		if (!speedPresetRequest || speedPresetRequest.id === handledSpeedPresetRequestId) return;
		handledSpeedPresetRequestId = speedPresetRequest.id;
		applySpeedPresetToClips(speedPresetRequest.clipIds, speedPresetRequest.speed);
	});

	$effect(() => {
		if (!speedRampRequest || speedRampRequest.id === handledSpeedRampRequestId) return;
		handledSpeedRampRequestId = speedRampRequest.id;
		applySpeedRampToClips(speedRampRequest.clipIds, speedRampRequest.points);
	});

	$effect(() => {
		if (!clipSplitRequest || clipSplitRequest.id === handledClipSplitRequestId) return;
		handledClipSplitRequestId = clipSplitRequest.id;
		const timesByClip = new Map<string, Set<number>>();
		const addTimes = (clipId: string, times: number[]) => {
			const set = timesByClip.get(clipId) ?? new Set<number>();
			for (const time of times) set.add(roundToFrame(time));
			timesByClip.set(clipId, set);
		};
		for (const split of clipSplitRequest.splits) {
			addTimes(split.clipId, split.times);
			for (const linkedId of getLinkedClipIds(tracks, split.clipId)) {
				addTimes(linkedId, split.times);
			}
		}
		if (timesByClip.size === 0) return;
		const splitClipIds: string[] = [];
		let didSplit = false;
		const nextTracks = tracks.map((track) => {
			if (track.locked) return track;
			let trackChanged = false;
			const nextClips = track.clips.flatMap((clip) => {
				const times = timesByClip.get(clip.id);
				if (!times || times.size === 0) return [clip];
				const pieces = splitClipAtTimes(clip, [...times], createClipId);
				if (pieces.length === 1 && pieces[0] === clip) return [clip];
				didSplit = true;
				trackChanged = true;
				for (const piece of pieces) splitClipIds.push(piece.id);
				return pieces;
			});
			return trackChanged ? { ...track, clips: nextClips } : track;
		});
		if (!didSplit) return;
		commitTracks(nextTracks, tracks, 'historySplit');
		if (splitClipIds.length > 0) setClipSelection(splitClipIds);
		onDestructiveAction();
	});

	$effect(() => {
		if (!trackCutRequest || trackCutRequest.id === handledTrackCutRequestId) return;
		handledTrackCutRequestId = trackCutRequest.id;
		let nextTracks = tracks;
		// apply the last range first so earlier absolute times stay valid
		for (const range of [...trackCutRequest.ranges].sort((a, b) => b.start - a.start)) {
			const currentTrack = nextTracks.find((track) =>
				track.clips.some(
					(clip) =>
						clip.startTime - 1e-4 <= range.start &&
						clip.startTime + clip.duration + 1e-4 >= range.end &&
						!clip.caption
				)
			);
			const target = currentTrack?.clips.find(
				(clip) =>
					clip.startTime - 1e-4 <= range.start &&
					clip.startTime + clip.duration + 1e-4 >= range.end &&
					!clip.caption
			);
			if (!target) continue;
			const result = cutClipRange(
				nextTracks,
				target.id,
				range.start - target.startTime,
				range.end - target.startTime,
				() => createClipId()
			);
			if (result) nextTracks = result.tracks;
		}
		if (nextTracks === tracks) return;
		const captionRanges = [...trackCutRequest.ranges].sort((a, b) => a.start - b.start);
		nextTracks = nextTracks.map((track) => {
			if (track.type !== 'subtitle') return track;
			const existingCaptions = track.clips
				.filter((clip) => clip.caption)
				.sort((a, b) => a.startTime - b.startTime);
			if (existingCaptions.length === 0) return track;
			let segments = existingCaptions.map((clip) => ({
				text: clip.name,
				startTime: clip.startTime,
				duration: clip.duration
			}));
			let removedSoFar = 0;
			for (const range of captionRanges) {
				segments = cutCaptionRange(
					segments,
					Math.max(0, range.start - removedSoFar),
					Math.max(0, range.end - removedSoFar)
				);
				removedSoFar += range.end - range.start;
			}
			const template = existingCaptions.find((clip) => clip.textStyle) ?? existingCaptions[0];
			const captionClips = buildCaptionClips(segments, CAPTION_PRESETS[0], () => createClipId()).map(
				(clip) => ({
					...clip,
					...(template?.textStyle ? { textStyle: { ...template.textStyle } } : {}),
					...(template?.visualTransform
						? { visualTransform: { ...template.visualTransform } }
						: {})
				})
			);
			return {
				...track,
				clips: track.clips
					.filter((clip) => !clip.caption)
					.concat(captionClips.map((clip) => ({ ...clip, trackId: track.id })))
					.sort((a, b) => a.startTime - b.startTime)
			};
		});
		commitTracks(nextTracks, tracks, 'historyDelete');
		onDestructiveAction();
	});

	$effect(() => {
		if (!silenceCutRequest || silenceCutRequest.id === handledSilenceCutRequestId) return;
		handledSilenceCutRequestId = silenceCutRequest.id;
		const result = planSilenceCut(tracks, silenceCutRequest.clipId, silenceCutRequest.ranges, () =>
			createClipId()
		);
		if (!result.changed) return;
		commitTracks(result.tracks, tracks, 'historyRemoveSilences');
		if (result.remainingClipIds.length > 0) setClipSelection(result.remainingClipIds);
		onDestructiveAction();
	});

	$effect(() => {
		if (!visualUpdateRequest || visualUpdateRequest.id === handledVisualUpdateRequestId) return;
		handledVisualUpdateRequestId = visualUpdateRequest.id;
		const nextTracks = updateClipVisual(tracks, visualUpdateRequest.clipId, visualUpdateRequest);
		if (nextTracks === tracks) return;
		commitTracks(nextTracks, tracks, 'historyTransform');
		setClipSelection([visualUpdateRequest.clipId]);
	});

	$effect(() => {
		if (!effectRequest || effectRequest.id === handledEffectRequestId) return;
		handledEffectRequestId = effectRequest.id;
		if (!selectedClipId) return;
		if (effectRequest.custom) {
			const nextTracks = applyEffectToClip(
				tracks,
				selectedClipId,
				effectRequest.presetId,
				createEffectId(),
				effectRequest.custom
			);
			if (nextTracks === tracks) return;
			commitTracks(nextTracks, tracks, 'historyCustomEffect');
			onEffectApplied(effectRequest.custom.name);
			return;
		}
		if (isClipTransitionPreset(effectRequest.presetId)) {
			const nextTracks = applyTransitionToClip(
				tracks,
				selectedClipId,
				effectRequest.presetId,
				DEFAULT_TRANSITION_DURATION
			);
			if (nextTracks === tracks) return;
			commitTracks(nextTracks, tracks, 'historyEffect');
			onEffectApplied(getEffectPreset(effectRequest.presetId)?.name ?? 'Effect applied');
			return;
		}
		const nextTracks = applyEffectToClip(
			tracks,
			selectedClipId,
			effectRequest.presetId,
			createEffectId()
		);
		if (nextTracks === tracks) return;
		commitTracks(nextTracks, tracks, 'historyEffect');
		onEffectApplied(getEffectPreset(effectRequest.presetId)?.name ?? 'Effect applied');
	});

	$effect(() => {
		if (isPlaying) {
			startPlayback();
			return;
		}
		clearPlaybackFrame();
	});

	$effect(() => {
		if (currentTime <= effectivePlaybackEnd) return;
		currentTime = effectivePlaybackEnd;
		onSeek(effectivePlaybackEnd);
		stopPlayback();
	});

	function getSnapGridIntervals(value: number) {
		if (value >= 80) return { majorInterval: 1, minorInterval: 0.25 };
		if (value >= 40) return { majorInterval: 2, minorInterval: 0.5 };
		if (value >= 15) return { majorInterval: 5, minorInterval: 1 };
		return { majorInterval: 10, minorInterval: 2 };
	}

	function readStoredRulerDisplayMode(): RulerDisplayMode {
		if (typeof window === 'undefined') return DEFAULT_RULER_DISPLAY_MODE;
		try {
			const stored = window.localStorage.getItem(RULER_DISPLAY_MODE_STORAGE_KEY);
			return isRulerDisplayMode(stored) ? stored : DEFAULT_RULER_DISPLAY_MODE;
		} catch {
			return DEFAULT_RULER_DISPLAY_MODE;
		}
	}

	function cycleRulerDisplayMode() {
		rulerDisplayMode = nextRulerDisplayMode(rulerDisplayMode);
		try {
			window.localStorage.setItem(RULER_DISPLAY_MODE_STORAGE_KEY, rulerDisplayMode);
		} catch {
			// private mode: the choice holds for this session only
		}
	}

	function formatTime(seconds: number): string {
		const mins = Math.floor(seconds / 60);
		const secs = Math.floor(seconds % 60);
		return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
	}

	function formatTimecode(seconds: number): string {
		return formatProjectTimecodeAtTime(seconds, frameRate, startTimecode);
	}

	function formatTimeDisplay(seconds: number): string {
		const mins = Math.floor(seconds / 60);
		const secs = Math.floor(seconds % 60);
		const frames = Math.floor((seconds % 1) * FRAME_RATE);
		return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
	}

	function seekToPosition(clientX: number) {
		const time = getTimeAtClientX(clientX);
		if (time === null) return;
		currentTime = time;
		onSeek(time);
	}

	function getTimeAtClientX(clientX: number): number | null {
		if (!scrollContainer) return null;
		const rect = scrollContainer.getBoundingClientRect();
		const x = clientX - rect.left + scrollContainer.scrollLeft;
		return Math.max(0, Math.min(duration, x / pixelsPerSecond));
	}

	function getTimelineContentPoint(
		clientX: number,
		clientY: number
	): { x: number; y: number } | null {
		if (!scrollContainer) return null;
		const rect = scrollContainer.getBoundingClientRect();
		return {
			x: clientX - rect.left + scrollContainer.scrollLeft,
			y: clientY - rect.top + scrollContainer.scrollTop
		};
	}

	function startMarquee(event: PointerEvent, additive: boolean, previousSelection: string[]): boolean {
		if (!scrollContainer || activeTool !== 'select' || event.button !== 0) return false;
		const point = getTimelineContentPoint(event.clientX, event.clientY);
		if (!point || !beginPointerInteraction(event)) return false;
		marquee = {
			pointerId: event.pointerId,
			originClientX: event.clientX,
			originClientY: event.clientY,
			originX: point.x,
			originY: point.y,
			currentX: point.x,
			currentY: point.y,
			baseSelection: additive ? [...previousSelection] : [],
			restoreSelection: [...previousSelection],
			didMove: false,
			lastSelectionKey: ''
		};
		return true;
	}

	function moveMarquee(event: PointerEvent) {
		const drag = marquee;
		if (!drag || event.pointerId !== drag.pointerId) return;
		const movedDistance = Math.hypot(
			event.clientX - drag.originClientX,
			event.clientY - drag.originClientY
		);
		if (!drag.didMove && movedDistance < DRAG_THRESHOLD_PX) return;
		drag.didMove = true;
		autoScrollTimeline(event.clientX, event.clientY);
		const point = getTimelineContentPoint(event.clientX, event.clientY);
		if (!point) return;
		drag.currentX = point.x;
		drag.currentY = point.y;
		const rect = normalizeMarqueeRect(
			{ x: drag.originX, y: drag.originY },
			{ x: point.x, y: point.y }
		);
		const ids = getMarqueeSelectedClipIds(
			tracks,
			rect,
			{ rulerHeight: RULER_HEIGHT, trackHeight: TRACK_HEIGHT, pixelsPerSecond },
			{ base: drag.baseSelection }
		);
		const key = ids.join('|');
		if (key === drag.lastSelectionKey) return;
		drag.lastSelectionKey = key;
		setClipSelection(ids);
	}

	function finishMarquee() {
		marquee = null;
	}

	function cancelMarquee() {
		if (!marquee) return;
		endPointerInteraction();
		const restore = marquee.restoreSelection;
		marquee = null;
		setClipSelection(restore);
	}

	function beginPointerInteraction(event: PointerEvent): boolean {
		if (!(event.currentTarget instanceof HTMLElement)) return false;
		try {
			event.currentTarget.setPointerCapture(event.pointerId);
		} catch {
			// the pointer may already be gone (e.g. released between pointerdown
			// and capture); abort the interaction instead of throwing
			return false;
		}
		pointerInteraction = { pointerId: event.pointerId, target: event.currentTarget };
		return true;
	}

	function endPointerInteraction(event?: PointerEvent) {
		const interaction = pointerInteraction;
		if (!interaction || (event && event.pointerId !== interaction.pointerId)) return;
		try {
			interaction.target.releasePointerCapture(interaction.pointerId);
		} catch {
			// capture may already be released when a clip is recreated during an edit
		}
		pointerInteraction = null;
	}

	function queueThumbnail(job: ThumbnailJob) {
		if (thumbnailJobIds.has(job.id)) return;
		thumbnailJobIds.add(job.id);
		thumbnailJobs = [...thumbnailJobs, job];
		dispatchThumbnailJob();
	}

	function dispatchThumbnailJob() {
		if (!thumbnailWorker || activeThumbnailJob || thumbnailJobs.length === 0) return;
		const hoverJobIndex = thumbnailJobs.findIndex((job) => job.priority === 'hover');
		const jobIndex = hoverJobIndex >= 0 ? hoverJobIndex : 0;
		const job = thumbnailJobs[jobIndex];
		if (!job) return;
		thumbnailJobs = thumbnailJobs.filter((_, index) => index !== jobIndex);
		activeThumbnailJob = job;
		thumbnailWorker.postMessage(job);
	}

	function queueFilmstripFrames() {
		for (const clip of visibleFilmstripClips) {
			if ((filmstripFrames[clip.id]?.filter(Boolean).length ?? 0) >= 3) continue;
			const times = [0.15, 0.5, 0.85].map((position) =>
				roundToFrame(clip.startTime + Math.max(0, clip.duration - 1 / FRAME_RATE) * position)
			);
			for (const [frameIndex, time] of times.entries()) {
				queueThumbnail({
					id: `filmstrip:${clip.id}:${frameIndex}`,
					clipId: clip.id,
					time,
					priority: 'filmstrip',
					frameIndex
				});
			}
		}
	}

	async function renderThumbnail(job: ThumbnailJob) {
		const renderer = timelineRenderer;
		if (!renderer) return;
		const canvas = document.createElement('canvas');
		canvas.width = job.priority === 'hover' ? 240 : 96;
		canvas.height = Math.max(2, Math.round((canvas.width * 9) / 16));
		await renderer.render(canvas, job.time);
		const image = canvas.toDataURL('image/jpeg', 0.72);
		if (job.priority === 'hover') {
			if (hoverPreview?.clipId === job.clipId) hoverPreview = { ...hoverPreview, image };
			return;
		}
		const frames = [...(filmstripFrames[job.clipId] ?? [])];
		frames[job.frameIndex ?? 0] = image;
		filmstripFrames = { ...filmstripFrames, [job.clipId]: frames };
	}

	function queueHoverPreview(event: PointerEvent, clip: Clip) {
		const target = event.currentTarget;
		if (!(target instanceof HTMLElement)) return;
		const rect = target.getBoundingClientRect();
		const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / Math.max(1, rect.width)));
		const time = roundToFrame(clip.startTime + Math.max(0, clip.duration - 1 / FRAME_RATE) * ratio);
		hoverPreview = { clipId: clip.id, x: event.clientX + 14, y: event.clientY - 110, image: null };
		queueThumbnail({
			id: `hover:${clip.id}:${time}`,
			clipId: clip.id,
			time,
			priority: 'hover'
		});
	}

	function moveHoverPreview(event: PointerEvent, clip: Clip) {
		if (hoverPreview?.clipId !== clip.id) return;
		hoverPreview = { ...hoverPreview, x: event.clientX + 14, y: event.clientY - 110 };
	}

	function clearHoverPreview(clipId: string) {
		if (hoverPreview?.clipId === clipId) hoverPreview = null;
	}

	function startTimelinePan(event: PointerEvent) {
		if (!scrollContainer || event.button !== 0 || !beginPointerInteraction(event)) return;
		event.preventDefault();
		event.stopPropagation();
		timelinePan = {
			clientX: event.clientX,
			clientY: event.clientY,
			scrollLeft: scrollContainer.scrollLeft,
			scrollTop: scrollContainer.scrollTop
		};
	}

	function createClipId(): string {
		clipIdSequence += 1;
		return `clip-${Date.now()}-${clipIdSequence}`;
	}

	function createTrackId(): string {
		trackIdSequence += 1;
		return `track-${Date.now()}-${trackIdSequence}`;
	}

	function createEffectId(): string {
		effectIdSequence += 1;
		return `effect-${Date.now()}-${effectIdSequence}`;
	}

	function setClipSelection(clipIds: string[], expandLinked = true) {
		// linked A/V pairs select together: selecting a video clip also selects its
		// matching audio clip (and vice versa)
		const uniqueClipIds = [
			...new Set(expandLinked ? expandLinkedSelection(tracks, clipIds) : clipIds)
		];
		selectedClipIds = uniqueClipIds;
		selectedClipId = uniqueClipIds.at(-1) ?? null;
		onClipSelect(selectedClipId);
		onClipSelectionChange(uniqueClipIds);
	}

	function clearClipSelection() {
		setClipSelection([]);
	}

	function getSelectedClipIds(): string[] {
		if (selectedClipIds.length > 0) return selectedClipIds;
		if (selectedClipId) return [selectedClipId];
		return [];
	}

	function selectClipsWithSameColorLabel(clipId: string | null) {
		if (!clipId) return;
		const clip = tracks
			.flatMap((track) => track.clips)
			.find((candidate) => candidate.id === clipId);
		if (!clip) return;
		const colorLabel = getClipColorLabel(clip);
		if (colorLabel === 'none') return;
		const matchingIds = getClipIdsWithColorLabel(tracks, colorLabel);
		if (matchingIds.length === 0) return;
		// keep the source clip last so it stays the primary selection
		const orderedIds = [...matchingIds.filter((id) => id !== clipId), clipId];
		sound.select();
		setClipSelection(orderedIds, false);
	}

	const NUDGE_UNDO_COALESCE_MS = 600;
	let nudgeUndoKey = '';
	let nudgeUndoExpires = 0;

	function resetNudgeCoalescing() {
		nudgeUndoKey = '';
		nudgeUndoExpires = 0;
	}

	function cloneMarkers(list: Marker[] = markers): Marker[] {
		return list.map((marker) => ({ ...marker }));
	}

	function markersEqual(left: Marker[], right: Marker[]): boolean {
		if (left.length !== right.length) return false;
		return left.every((marker, index) => {
			const other = right[index];
			return (
				marker.id === other.id &&
				marker.time === other.time &&
				marker.label === other.label &&
				marker.color === other.color
			);
		});
	}

	function pushUndoSnapshot(snapshot: HistorySnapshot, label: HistoryLabel = DEFAULT_HISTORY_LABEL) {
		undoHistory = [...undoHistory.slice(-(HISTORY_LIMIT - 1)), { snapshot, label }];
		redoHistory = [];
		resetNudgeCoalescing();
	}

	function commitTracks(
		nextTracks: Track[],
		previousTracks = tracks,
		label: HistoryLabel = DEFAULT_HISTORY_LABEL,
		coalesceKey?: string
	) {
		const reconciledTracks = reconcileAudioCrossfades(reconcileClipTransitions(nextTracks));
		if (reconciledTracks === tracks) return;
		const now = performance.now();
		const continueBurst =
			coalesceKey !== undefined && coalesceKey === nudgeUndoKey && now < nudgeUndoExpires;
		if (!continueBurst) {
			pushUndoSnapshot({ tracks: previousTracks, markers: cloneMarkers() }, label);
			if (coalesceKey !== undefined) nudgeUndoKey = coalesceKey;
		}
		if (coalesceKey !== undefined) nudgeUndoExpires = now + NUDGE_UNDO_COALESCE_MS;
		tracks = reconciledTracks;
		onTracksChange(reconciledTracks);
	}

	function commitMarkers(nextMarkers: Marker[], label: HistoryLabel = DEFAULT_HISTORY_LABEL) {
		if (markersEqual(markers, nextMarkers)) return;
		pushUndoSnapshot({ tracks: cloneTracks(tracks), markers: cloneMarkers() }, label);
		onMarkersChange(nextMarkers);
	}

	function updateTrack(
		trackId: string,
		update: (track: Track) => Track,
		label: HistoryLabel = DEFAULT_HISTORY_LABEL
	) {
		commitTracks(
			tracks.map((track) => (track.id === trackId ? update(track) : track)),
			tracks,
			label
		);
	}

	function createTrack(): Track {
		let trackNumber = tracks.length + 1;
		while (tracks.some((track) => track.name === `Track ${trackNumber}`)) trackNumber += 1;

		return {
			id: createTrackId(),
			name: `Track ${trackNumber}`,
			type: 'video',
			color: TRACK_COLOR_NAMES[tracks.length % TRACK_COLOR_NAMES.length] ?? 'blue',
			clips: [],
			muted: false,
			locked: false,
			volume: 1,
			pan: 0
		};
	}

	function addTrack() {
		sound.select();
		const newTrack = createTrack();
		commitTracks([...tracks, newTrack], tracks, 'historyAddTrack');
		activeTrackId = newTrack.id;
		clearClipSelection();
	}

	// an adjustment layer is a full-frame clip whose effects and grading are
	// applied to every visual clip below it that overlaps its time range
	function addAdjustmentLayer() {
		sound.select();
		const clipId = createClipId();
		const adjustmentClip: Clip = {
			id: clipId,
			name: 'Adjustment Layer',
			startTime: 0,
			duration: Math.max(1 / FRAME_RATE, duration)
		};
		const newTrack: Track = {
			id: createTrackId(),
			name: 'Adjustment Layer',
			type: 'adjustment',
			color: 'purple',
			clips: [adjustmentClip],
			muted: false,
			locked: false,
			volume: 1,
			pan: 0
		};
		commitTracks([...tracks, newTrack], tracks, 'historyAddClip');
		activeTrackId = newTrack.id;
		setClipSelection([clipId]);
	}

	function insertNewTrack(trackList: Track[], newTrack: Track, index: number | undefined): Track[] {
		if (index === undefined) return [...trackList, newTrack];
		const at = Math.max(0, Math.min(trackList.length, Math.trunc(index)));
		return [...trackList.slice(0, at), newTrack, ...trackList.slice(at)];
	}

	function insertRequestedClip(request: ClipInsertRequest) {
		const requestedTrack = tracks.find(
			(track) => track.id === request.targetTrackId && !track.locked
		);
		const targetTrack = request.createTrack
			? undefined
			: (requestedTrack ?? tracks.find((track) => !track.locked));
		let baseTracks = tracks;
		if (request.muteTrackIds?.length) {
			const mutedIds = new Set(request.muteTrackIds);
			baseTracks = baseTracks.map((track) =>
				mutedIds.has(track.id) ? { ...track, muted: true } : track
			);
		}
		const insertTime = request.clips[0]?.startTime ?? currentTime;
		const totalInsertDuration = request.clips.reduce((sum, c) => sum + c.duration, 0);
		if (rippleMode && totalInsertDuration > 0 && targetTrack) {
			const shifted = rippleInsertClips(baseTracks, targetTrack.id, insertTime, totalInsertDuration);
			if (shifted !== baseTracks) baseTracks = shifted;
		}
		const createdTrackId = request.trackId ?? createTrackId();

		// primary placement (video clip on its target track, or a fresh track)
		let nextTracks = targetTrack
			? baseTracks.map((track) =>
					track.id === targetTrack.id
						? {
								...track,
								clips: [...track.clips, ...request.clips.map((clip) => ({ ...clip }))].sort(
									(left, right) => left.startTime - right.startTime
								)
							}
						: track
				)
			: insertNewTrack(
					baseTracks,
					{
						id: createdTrackId,
						name: request.trackName?.trim().slice(0, 80) || `Track ${tracks.length + 1}`,
						type: request.trackType,
						color: TRACK_COLOR_NAMES[0] ?? 'blue',
						clips: request.clips.map((clip) => ({ ...clip })),
						...(request.trackLanguage ? { language: request.trackLanguage } : {}),
						muted: false,
						locked: false,
						volume: 1,
						pan: 0
					},
					request.trackIndex
				);

		// linked partner (audio clip for a video insert) lands in the same commit
		if (request.linkedClips && request.linkedClips.clips.length > 0) {
			const linked = request.linkedClips;
			const linkedRequestedTrack = tracks.find(
				(track) => track.id === linked.targetTrackId && !track.locked
			);
			const linkedTargetTrack = linked.createTrack
				? undefined
				: (linkedRequestedTrack ??
					tracks.find((track) => track.type === linked.trackType && !track.locked));
			if (linkedTargetTrack) {
				nextTracks = nextTracks.map((track) =>
					track.id === linkedTargetTrack.id
						? {
								...track,
								clips: [...track.clips, ...linked.clips.map((clip) => ({ ...clip }))].sort(
									(left, right) => left.startTime - right.startTime
								)
							}
						: track
				);
			} else {
				nextTracks = insertNewTrack(
					nextTracks,
					{
						id: createTrackId(),
						name: linked.trackName?.trim().slice(0, 80) || `Track ${tracks.length + 1}`,
						type: linked.trackType,
						color: TRACK_COLOR_NAMES[0] ?? 'blue',
						clips: linked.clips.map((clip) => ({ ...clip })),
						muted: false,
						locked: false,
						volume: 1,
						pan: 0
					},
					linked.trackIndex
				);
			}
		}

		commitTracks(nextTracks, tracks, request.historyLabel ?? 'historyAddClip');
		activeTrackId =
			targetTrack?.id ??
			(request.createTrack
				? createdTrackId
				: request.linkedClips?.clips.length
					? (nextTracks[nextTracks.length - 1]?.id ?? null)
					: null);
		setClipSelection([
			...request.clips.map((clip) => clip.id),
			...(request.linkedClips?.clips.map((clip) => clip.id) ?? [])
		]);
	}

	function startEditingTrack(track: Track) {
		if (track.locked) return;
		editingTrackId = track.id;
		trackNameDraft = track.name;
	}

	function finishEditingTrack() {
		if (!editingTrackId) return;
		const trackId = editingTrackId;
		const nextName = trackNameDraft.trim().slice(0, 80);
		editingTrackId = null;
		if (!nextName) return;
		const track = tracks.find((candidate) => candidate.id === trackId);
		if (!track || track.locked || track.name === nextName) return;
		updateTrack(
			trackId,
			(candidate) => ({ ...candidate, name: nextName }),
			'historyRenameTrack'
		);
	}

	function handleTrackNameKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter') {
			event.preventDefault();
			finishEditingTrack();
			return;
		}
		if (event.key !== 'Escape') return;
		editingTrackId = null;
	}

	function moveTrackById(trackId: string, direction: -1 | 1) {
		const nextTracks = moveTrack(tracks, trackId, direction);
		if (nextTracks === tracks) return;
		sound.select();
		activeTrackId = trackId;
		commitTracks(nextTracks, tracks, 'historyTrackOrder');
	}

	function moveActiveTrack(direction: -1 | 1) {
		const trackId = activeTrackId ?? tracks[0]?.id;
		if (!trackId) return;
		moveTrackById(trackId, direction);
	}

	function deleteActiveTrack() {
		const trackIndex = tracks.findIndex((track) => track.id === activeTrackId);
		if (trackIndex === -1 || tracks[trackIndex].locked) return;
		const nextTracks = tracks.filter((_, index) => index !== trackIndex);
		commitTracks(nextTracks, tracks, 'historyDeleteTrack');
		activeTrackId = nextTracks[Math.min(trackIndex, nextTracks.length - 1)]?.id ?? null;
		clearClipSelection();
		onDestructiveAction();
	}

	function undoTimeline() {
		sound.undo();
		resetNudgeCoalescing();
		const previous = undoHistory.at(-1);
		if (!previous) return;
		redoHistory = [
			...redoHistory,
			{
				snapshot: { tracks: cloneTracks(tracks), markers: cloneMarkers(markers) },
				label: previous.label
			}
		];
		undoHistory = undoHistory.slice(0, -1);
		const restoredMarkers = cloneMarkers(previous.snapshot.markers);
		tracks = previous.snapshot.tracks;
		onTracksChange(previous.snapshot.tracks);
		onMarkersChange(restoredMarkers);
		clearClipSelection();
	}

	function redoTimeline() {
		sound.redo();
		resetNudgeCoalescing();
		const next = redoHistory.at(-1);
		if (!next) return;
		undoHistory = [
			...undoHistory,
			{
				snapshot: { tracks: cloneTracks(tracks), markers: cloneMarkers(markers) },
				label: next.label
			}
		];
		redoHistory = redoHistory.slice(0, -1);
		const restoredMarkers = cloneMarkers(next.snapshot.markers);
		tracks = next.snapshot.tracks;
		onTracksChange(next.snapshot.tracks);
		onMarkersChange(restoredMarkers);
		clearClipSelection();
	}

	function jumpToHistoryStep(section: 'applied' | 'redoable', index: number) {
		const jump = historyJump(historyView, section, index);
		if (!jump) return;
		if (jump.direction === 'undo') {
			for (let step = 0; step < jump.steps; step += 1) undoTimeline();
			return;
		}
		for (let step = 0; step < jump.steps; step += 1) redoTimeline();
	}

	function handleRulerClick(e: PointerEvent) {
		if (activeTool === 'hand') {
			startTimelinePan(e);
			return;
		}
		if (e.ctrlKey || e.metaKey) {
			const time = getTimeAtClientX(e.clientX);
			if (time !== null) {
				sound.select();
				const newMarker: Marker = {
					id: `marker-${Date.now()}-${trackIdSequence++}`,
					time: roundTimelineTime(time),
					label: '',
					color: '#ef4444'
				};
				commitMarkers(
					[...markers, newMarker].sort((a, b) => a.time - b.time),
					'historyAddMarker'
				);
			}
			return;
		}
		seekToPosition(e.clientX);
	}

	function handlePlayheadPointerDown(e: PointerEvent) {
		if (e.button !== 0 || !beginPointerInteraction(e)) return;
		e.preventDefault();
		e.stopPropagation();
		isDraggingPlayhead = true;
	}

	function handlePointerMove(e: PointerEvent) {
		if (marquee) {
			moveMarquee(e);
			return;
		}

		if (markerDrag) {
			moveDraggedMarker(e);
			return;
		}

		if (inOutDrag) {
			handleInOutDragMove(e);
			return;
		}

		if (timelinePan && scrollContainer) {
			scrollContainer.scrollLeft = timelinePan.scrollLeft - (e.clientX - timelinePan.clientX);
			scrollContainer.scrollTop = timelinePan.scrollTop - (e.clientY - timelinePan.clientY);
			syncHeaderScroll();
			return;
		}

		if (isDraggingPlayhead) {
			seekToPosition(e.clientX);
			return;
		}

		if (clipFadeDrag) {
			const fade = clipFadeDrag;
			const deltaSeconds =
				(e.clientX -
					fade.originClientX +
					((scrollContainer?.scrollLeft ?? fade.originScrollLeft) - fade.originScrollLeft)) /
				pixelsPerSecond;
			const next =
				fade.edge === 'in' ? fade.originalFade + deltaSeconds : fade.originalFade - deltaSeconds;
			const clamped = Math.min(fade.maxFade, Math.max(0, Math.round(next * 100) / 100));
			const key = fade.edge === 'in' ? 'audioFadeIn' : 'audioFadeOut';
			tracks = fade.originalTracks.map((track) =>
				track.id !== fade.trackId
					? track
					: {
							...track,
							clips: track.clips.map((clip) =>
								clip.id === fade.clipId ? { ...clip, [key]: clamped } : clip
							)
						}
			);
			fade.didMove = true;
			return;
		}

		if (clipTrim) {
			autoScrollTimeline(e.clientX, e.clientY);
			const deltaSeconds =
				(e.clientX -
					clipTrim.originClientX +
					((scrollContainer?.scrollLeft ?? clipTrim.originScrollLeft) -
						clipTrim.originScrollLeft)) /
				pixelsPerSecond;
			let nextTracks: Track[];
			if (clipTrim.mode === 'slip') {
				nextTracks = slipClip(clipTrim.originalTracks, clipTrim.clipId, deltaSeconds);
			} else if (clipTrim.mode === 'slide') {
				nextTracks = slideClip(clipTrim.originalTracks, clipTrim.clipId, deltaSeconds, duration);
			} else {
				const rawEdgeTime = clipTrim.originalEdgeTime + deltaSeconds;
				const edgeTime = snappingActive
					? snapClipEdge(
							clipTrim.originalTracks,
							clipTrim.clipId,
							rawEdgeTime,
							currentTime,
							duration,
							SNAP_THRESHOLD_PX / pixelsPerSecond,
							snapGridIntervals.minorInterval
						)
					: rawEdgeTime;
				if (snappingActive && Math.abs(edgeTime - rawEdgeTime) > 1e-6) {
					snapGuideTime = edgeTime;
				} else {
					snapGuideTime = null;
				}
				showTrimReadout(clipTrim.edge === 'start' ? 'Start' : 'End', edgeTime);
				if (clipTrim.mode === 'rolling') {
					nextTracks = rollingTrim(
						clipTrim.originalTracks,
						clipTrim.clipId,
						clipTrim.edge,
						edgeTime - clipTrim.originalEdgeTime,
						duration
					);
				} else {
					nextTracks = resizeClip(
						clipTrim.originalTracks,
						clipTrim.clipId,
						clipTrim.edge,
						edgeTime,
						duration
					);
				}
			}
			clipTrim.didMove = nextTracks !== clipTrim.originalTracks;
			tracks = nextTracks;
			return;
		}

		if (!clipDrag || !scrollContainer) return;
		const drag = clipDrag;
		const movedDistance = Math.hypot(
			e.clientX - drag.originClientX,
			e.clientY - drag.originClientY
		);
		if (!drag.didMove && movedDistance < DRAG_THRESHOLD_PX) return;

		drag.didMove = true;
		autoScrollTimeline(e.clientX, e.clientY);

		const lane = document
			.elementFromPoint(e.clientX, e.clientY)
			?.closest<HTMLElement>('[data-track-id]');
		const candidateTrackId = lane?.dataset.trackId;
		const candidateTrack = tracks.find((track) => track.id === candidateTrackId);

		if (candidateTrack && !candidateTrack.locked) {
			drag.targetTrackId = candidateTrack.id;
		}

		const rect = scrollContainer.getBoundingClientRect();
		const contentX = e.clientX - rect.left + scrollContainer.scrollLeft - drag.pointerOffsetX;
		const draggedClip = drag.originalTracks
			.flatMap((track) => track.clips)
			.find((clip) => clip.id === drag.clipId);
		const rawStartTime = contentX / pixelsPerSecond;
		const nextStartTime = snappingActive
			? snapClipStart(
					drag.originalTracks,
					drag.clipId,
					drag.targetTrackId,
					rawStartTime,
					currentTime,
					duration,
					SNAP_THRESHOLD_PX / pixelsPerSecond,
					snapGridIntervals.minorInterval
				)
			: clampClipStart(rawStartTime, draggedClip?.duration ?? 0, duration);
		if (snappingActive && Math.abs(nextStartTime - rawStartTime) > 1e-6) {
			const clipEnd = nextStartTime + (draggedClip?.duration ?? 0);
			// the guide sits on whichever edge actually snapped
			snapGuideTime =
				Math.abs(nextStartTime - rawStartTime) <=
				Math.abs(clipEnd - (rawStartTime + (draggedClip?.duration ?? 0)))
					? nextStartTime
					: clipEnd;
		} else {
			snapGuideTime = null;
		}
		tracks = moveLinkedClips(
			drag.originalTracks,
			drag.clipId,
			drag.targetTrackId,
			nextStartTime,
			duration
		);
	}

	function handlePointerEnd(event?: PointerEvent) {
		if (event && pointerInteraction && event.pointerId !== pointerInteraction.pointerId) return;
		endPointerInteraction(event);
		if (markerDrag) {
			const drag = markerDrag;
			markerDrag = null;
			if (drag.didMove) {
				sound.drop();
				const originMarkers = markers
					.map((marker) => (marker.id === drag.id ? { ...marker, time: drag.originTime } : { ...marker }))
					.sort((left, right) => left.time - right.time);
				pushUndoSnapshot(
					{ tracks: cloneTracks(tracks), markers: originMarkers },
					'historyMoveMarker'
				);
			} else {
				const marker = markers.find((item) => item.id === drag.id);
				if (marker) seekToMarker(marker);
			}
		} else if (inOutDrag) {
			handleInOutDragEnd();
		} else if (marquee) {
			finishMarquee();
		} else {
			finishClipInteraction();
		}
		isDraggingPlayhead = false;
		timelinePan = null;
	}

	function finishClipInteraction() {
		snapGuideTime = null;
		trimReadout = null;
		if (clipFadeDrag) {
			const fade = clipFadeDrag;
			if (fade.didMove) {
				sound.drop();
				pushUndoSnapshot(
					{ tracks: fade.originalTracks, markers: cloneMarkers() },
					'historyFade'
				);
				onTracksChange(tracks);
			}
			activeTrackId = fade.trackId;
			clipFadeDrag = null;
			return;
		}
		if (clipTrim) {
			if (clipTrim.didMove) {
				sound.drop();
				pushUndoSnapshot(
					{ tracks: clipTrim.originalTracks, markers: cloneMarkers() },
					'historyTrim'
				);
				onTracksChange(tracks);
			}
			activeTrackId = clipTrim.trackId;
			clipTrim = null;
			return;
		}
		if (!clipDrag) return;
		if (clipDrag.didMove) {
			sound.drop();
			pushUndoSnapshot(
				{ tracks: clipDrag.originalTracks, markers: cloneMarkers() },
				'historyMoveClip'
			);
			onTracksChange(tracks);
		}
		activeTrackId = clipDrag.targetTrackId;
		clipDrag = null;
	}

	function handleModifierKey(event: KeyboardEvent, pressed: boolean) {
		if (event.key !== 'Alt') return;
		altPressed = pressed;
	}

	function handleWindowKeydown(event: KeyboardEvent) {
		handleModifierKey(event, true);
		if (event.key === 'Escape' && historyPanelOpen) {
			event.preventDefault();
			historyPanelOpen = false;
		}
	}

	function handleWindowBlurReset() {
		altPressed = false;
		snapGuideTime = null;
	}


	function cancelClipDrag() {
		endPointerInteraction();
		if (!clipDrag) return;
		tracks = clipDrag.originalTracks;
		activeTrackId = clipDrag.sourceTrackId;
		clipDrag = null;
	}

	function cancelClipFade() {
		endPointerInteraction();
		if (!clipFadeDrag) return;
		tracks = clipFadeDrag.originalTracks;
		activeTrackId = clipFadeDrag.trackId;
		clipFadeDrag = null;
	}

	function cancelClipTrim() {
		endPointerInteraction();
		if (!clipTrim) return;
		tracks = clipTrim.originalTracks;
		activeTrackId = clipTrim.trackId;
		clipTrim = null;
	}

	function autoScrollTimeline(clientX: number, clientY: number) {
		if (!scrollContainer) return;
		const rect = scrollContainer.getBoundingClientRect();

		if (clientX < rect.left + AUTO_SCROLL_EDGE_PX) {
			scrollContainer.scrollLeft -= AUTO_SCROLL_STEP_PX;
		}
		if (clientX > rect.right - AUTO_SCROLL_EDGE_PX) {
			scrollContainer.scrollLeft += AUTO_SCROLL_STEP_PX;
		}
		if (clientY < rect.top + RULER_HEIGHT + AUTO_SCROLL_EDGE_PX) {
			scrollContainer.scrollTop -= AUTO_SCROLL_STEP_PX;
		}
		if (clientY > rect.bottom - AUTO_SCROLL_EDGE_PX) {
			scrollContainer.scrollTop += AUTO_SCROLL_STEP_PX;
		}

		syncHeaderScroll();
	}

	function togglePlay() {
		if (isPlaying) sound.pause();
		if (!isPlaying) sound.play();
		if (shuttleKey !== null || shuttleLevel > 0) clearShuttle();
		if (isPlaying) {
			stopPlayback();
			return;
		}

		startPlayback();
	}

	function startPlayback(direction: 1 | -1 = 1) {
		if (playbackFrame !== null) return;
		if (activePlaybackRange.end <= 0) {
			isPlaying = false;
			return;
		}
		const startTime = resolvePlaybackStartTime({
			currentTime,
			direction,
			range: activePlaybackRange
		});
		if (startTime !== currentTime) {
			currentTime = startTime;
			onSeek(startTime);
		}
		isPlaying = true;
		lastPlaybackTimestamp = null;
		playbackFrame = requestAnimationFrame(updatePlayback);
	}

	function updatePlayback(timestamp: number) {
		if (!isPlaying) {
			clearPlaybackFrame();
			return;
		}
		if (lastPlaybackTimestamp === null) {
			lastPlaybackTimestamp = timestamp;
			playbackFrame = requestAnimationFrame(updatePlayback);
			return;
		}
		const elapsedMs = timestamp - lastPlaybackTimestamp;
		if (elapsedMs < playbackFrameIntervalMs()) {
			playbackFrame = requestAnimationFrame(updatePlayback);
			return;
		}
		lastPlaybackTimestamp = timestamp;
		const step = stepPlaybackTime({
			currentTime,
			elapsedSeconds: elapsedMs / 1000,
			playbackRate,
			range: activePlaybackRange,
			loopEnabled
		});
		currentTime = step.time;
		onSeek(step.time);
		if (!step.reachedBoundary || step.looped) {
			playbackFrame = requestAnimationFrame(updatePlayback);
			return;
		}
		stopPlayback();
	}

	function stopPlayback() {
		isPlaying = false;
		clearPlaybackFrame();
	}

	function clearPlaybackFrame() {
		if (playbackFrame !== null) cancelAnimationFrame(playbackFrame);
		playbackFrame = null;
		lastPlaybackTimestamp = null;
	}

	// JKL shuttle (Premiere-style): tap to play a direction, tap again or hold to
	// accelerate. Releasing the key keeps playback at the current speed; K pauses.
	const SHUTTLE_RATES = [1, 2, 4] as const;

	function applyShuttle() {
		// the clock derives direction from the sign of playbackRate
		const rate = SHUTTLE_RATES[shuttleLevel] ?? 4;
		playbackRate = shuttleKey === 'back' ? -rate : rate;
		startPlayback(shuttleKey === 'back' ? -1 : 1);
	}

	function startShuttleRamp() {
		if (shuttleRampTimer !== null) return;
		shuttleRampTimer = setInterval(() => {
			shuttleLevel = Math.min(SHUTTLE_RATES.length - 1, shuttleLevel + 1);
			applyShuttle();
			sound.select();
		}, 600);
	}

	function stopShuttleRamp() {
		if (shuttleRampTimer !== null) clearInterval(shuttleRampTimer);
		shuttleRampTimer = null;
	}

	function clearShuttle() {
		shuttleKey = null;
		shuttleLevel = 0;
		stopShuttleRamp();
		playbackRate = 1;
	}

	function handleShuttleKey(direction: 'back' | 'forward') {
		if (shuttleKey === direction) {
			shuttleLevel = Math.min(SHUTTLE_RATES.length - 1, shuttleLevel + 1);
		} else {
			shuttleKey = direction;
			shuttleLevel = 0;
		}
		applyShuttle();
		startShuttleRamp();
		sound.select();
	}

	function handleShuttleKeyUp(direction: 'back' | 'forward') {
		if (shuttleKey !== direction) return;
		// release keeps playing at the current speed, just stops the ramp
		stopShuttleRamp();
	}

	function skipBack() {
		sound.skipPrev();
		stopPlayback();
		currentTime = 0;
		onSeek(0);
	}

	function skipForward() {
		sound.skipNext();
		stopPlayback();
		currentTime = effectivePlaybackEnd;
		onSeek(effectivePlaybackEnd);
	}

	function stepBackward() {
		sound.seek();
		stopPlayback();
		const step = 1 / FRAME_RATE;
		const newTime = Math.max(0, currentTime - step);
		currentTime = newTime;
		onSeek(newTime);
	}

	function stepForward() {
		sound.seek();
		stopPlayback();
		const step = 1 / FRAME_RATE;
		const newTime = Math.min(effectivePlaybackEnd, currentTime + step);
		currentTime = newTime;
		onSeek(newTime);
	}

	// Jump to the nearest clip edge before/after the playhead across every
	// track. At the first/last cut the playhead stays put and a short notice
	// says why nothing happened.
	function jumpToCut(direction: CutNavigationDirection) {
		const target = findCutTarget(tracks, currentTime, direction);
		if (target === null) {
			sound.select();
			onNotice(t(direction === 'previous' ? 'noPreviousCut' : 'noNextCut'));
			return;
		}
		sound.seek();
		stopPlayback();
		currentTime = target;
		onSeek(target);
	}

	function zoomIn() {
		sound.select();
		zoom = Math.min(200, zoom + 10);
	}

	function zoomOut() {
		sound.select();
		zoom = Math.max(10, zoom - 10);
	}

	function openShortcutsDialog() {
		onShowShortcuts();
	}

	function applyZoomFit(range: { start: number; end: number }): boolean {
		const container = scrollContainer;
		if (!container) return false;
		const viewportWidth = container.clientWidth;
		if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return false;
		timelineViewportWidth = viewportWidth;
		const result = fitTimelineZoom({
			start: range.start,
			end: range.end,
			frameRate: FRAME_RATE,
			viewportWidth,
			paddingPx: FIT_PADDING_PX
		});
		sound.select();
		fittedRange = { start: result.start, end: result.end };
		fittedZoom = result.zoom;
		zoom = result.zoom;
		const nextScrollLeft =
			result.start * result.zoom * TIMELINE_PIXELS_PER_SECOND_PER_ZOOM;
		if (nextScrollLeft <= 0) {
			container.scrollLeft = 0;
			syncHeaderScroll();
			updateTimelineViewport();
			return true;
		}
		void tick().then(() => {
			if (scrollContainer !== container) return;
			container.scrollLeft = nextScrollLeft;
			syncHeaderScroll();
			updateTimelineViewport();
		});
		return true;
	}

	function fitTimelineToWindow() {
		applyZoomFit(fitTarget);
	}

	function zoomToSelection() {
		const selectedIds = new Set(getSelectedClipIds());
		if (selectedIds.size === 0) return;
		let start = Number.POSITIVE_INFINITY;
		let end = 0;
		for (const track of tracks) {
			for (const clip of track.clips) {
				if (!selectedIds.has(clip.id)) continue;
				start = Math.min(start, clip.startTime);
				end = Math.max(end, clip.startTime + clip.duration);
			}
		}
		if (!Number.isFinite(start) || end <= start) return;
		applyZoomFit({ start, end });
	}

	function handleTimelineWheel(event: WheelEvent) {
		// plain wheel pans the timeline sideways
		if (!event.ctrlKey && !event.metaKey) {
			if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
				scrollContainer!.scrollLeft += event.deltaY;
				event.preventDefault();
				syncHeaderScroll();
			}
			return;
		}
		if (!scrollContainer) return;

		event.preventDefault();

		const rect = scrollContainer.getBoundingClientRect();
		const clientX = event.clientX;
		const timeAtCursor = Math.max(
			0,
			Math.min(duration, (clientX - rect.left + scrollContainer.scrollLeft) / pixelsPerSecond)
		);

		// Exponential scaling keeps the gesture smooth and direction-agnostic.
		// Round to a whole percent so the stored zoom (and every UI readout that
		// renders `zoom%`) never shows long float tails like 70.65843620492187%.
		const nextZoom = clampTimelineZoom(Math.round(zoom * Math.exp(-event.deltaY * 0.01)));

		if (nextZoom === zoom) return;
		zoom = nextZoom;

		// Keep the time under the cursor at the same screen position after zooming
		const nextPixelsPerSecond = nextZoom * TIMELINE_PIXELS_PER_SECOND_PER_ZOOM;
		const maxScrollLeft = Math.max(0, scrollContainer.scrollWidth - scrollContainer.clientWidth);
		const newScrollLeft = timeAtCursor * nextPixelsPerSecond - (clientX - rect.left);
		scrollContainer.scrollLeft = Math.min(Math.max(0, newScrollLeft), maxScrollLeft);
		syncHeaderScroll();
	}

	function toggleTrackVisibilityById(trackId: string) {
		const track = tracks.find((candidate) => candidate.id === trackId);
		if (!track || !isVisualTrack(track)) return;
		if (track.hidden) sound.toggleOn();
		else sound.toggleOff();
		const nextTracks = toggleTrackVisibility(tracks, trackId);
		if (nextTracks === tracks) return;
		activeTrackId = trackId;
		commitTracks(nextTracks, tracks, track.hidden ? 'historyShowTrack' : 'historyHideTrack');
	}

	function toggleActiveTrackVisibility() {
		const active = tracks.find((track) => track.id === activeTrackId);
		const selectedIds = new Set(getSelectedClipIds());
		const selectedTrack = tracks.find((track) =>
			track.clips.some((clip) => selectedIds.has(clip.id))
		);
		const target =
			(active && isVisualTrack(active) ? active : null) ??
			(selectedTrack && isVisualTrack(selectedTrack) ? selectedTrack : null) ??
			tracks.find((track) => isVisualTrack(track));
		if (!target) return;
		toggleTrackVisibilityById(target.id);
	}

	function toggleMute(trackId: string) {
		const track = tracks.find((t) => t.id === trackId);
		if (track?.muted) sound.toggleOff();
		if (track && !track.muted) sound.toggleOn();
		updateTrack(
			trackId,
			(track) => ({ ...track, muted: !track.muted }),
			'historyMuteTrack'
		);
	}

	function toggleSolo(trackId: string) {
		const track = tracks.find((t) => t.id === trackId);
		if (track?.solo) sound.toggleOff();
		if (track && !track.solo) sound.toggleOn();
		updateTrack(
			trackId,
			(track) => ({ ...track, solo: !track.solo }),
			'historySoloTrack'
		);
	}

	function toggleLock(trackId: string) {
		const track = tracks.find((t) => t.id === trackId);
		if (track?.locked) sound.unlock();
		if (track && !track.locked) sound.lock();
		updateTrack(
			trackId,
			(track) => ({ ...track, locked: !track.locked }),
			'historyLockTrack'
		);
	}

	function handleTrackPointerDown(e: PointerEvent, trackId: string) {
		if ((e.target as HTMLElement).closest('[data-clip]')) return;
		if (activeTool === 'hand') {
			startTimelinePan(e);
			return;
		}

		activeTrackId = trackId;
		const additive = e.shiftKey || e.ctrlKey || e.metaKey;
		const previousSelection = getSelectedClipIds();
		if (!additive) clearClipSelection();
		if (e.button !== 0) return;
		const time = getTimeAtClientX(e.clientX);
		if (time !== null) {
			currentTime = time;
			onSeek(time);
		}
		if (activeTool === 'text') {
			if (time !== null) onCreateTextAt(trackId, time);
			return;
		}
		if (activeTool === 'select' && startMarquee(e, additive, previousSelection)) {
			e.stopPropagation();
		}
	}

	function handleTimelineBackgroundPointerDown(e: PointerEvent) {
		if (activeTool === 'hand') return;
		selectedMarkerId = null;
		markerMenuOpen = false;
		const target = e.target as HTMLElement;
		if (target.closest('[data-clip]')) return;
		const onRuler = Boolean(target.closest('[data-timeline-ruler]'));
		const additive = e.shiftKey || e.ctrlKey || e.metaKey;
		const previousSelection = getSelectedClipIds();
		if (!additive) clearClipSelection();
		if (e.button !== 0) return;
		const time = getTimeAtClientX(e.clientX);
		if (time !== null) {
			currentTime = time;
			onSeek(time);
		}
		if (!onRuler && activeTool === 'select' && startMarquee(e, additive, previousSelection)) {
			e.stopPropagation();
		}
	}

	function handleInsertDragOver(event: DragEvent, track: Track | null) {
		const dataTransfer = event.dataTransfer;
		if (!dataTransfer) return;
		const types = dataTransfer.types;
		if (
			track?.locked ||
			(!types?.includes(SIDEBAR_ASSET_MIME) && !types?.includes(SIDEBAR_RESOURCE_MIME))
		) {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		dataTransfer.dropEffect = 'copy';
	}

	function handleInsertDrop(event: DragEvent, track: Track | null) {
		if (track?.locked || !scrollContainer) return;
		event.preventDefault();
		event.stopPropagation();
		try {
			const assetData = event.dataTransfer?.getData(SIDEBAR_ASSET_MIME) ?? '';
			const resourceData = event.dataTransfer?.getData(SIDEBAR_RESOURCE_MIME) ?? '';
			const payload: unknown = JSON.parse(assetData || resourceData);
			if (!payload || typeof payload !== 'object') return;
			const rect = scrollContainer.getBoundingClientRect();
			const contentX = event.clientX - rect.left + scrollContainer.scrollLeft;
			const startTime = Math.max(0, Math.min(duration, contentX / pixelsPerSecond));

			let targetTrack = track;
			if (!targetTrack) {
				sound.select();
				const newTrack = createTrack();
				commitTracks([...tracks, newTrack], tracks, 'historyAddTrack');
				targetTrack = newTrack;
			}
			activeTrackId = targetTrack.id;
			if (assetData && 'id' in payload && typeof payload.id === 'string') {
				if (payload.id.length === 0 || payload.id.length > 200) return;
				onAssetDrop(payload.id, targetTrack.id, startTime);
				return;
			}
			if (!('resourceId' in payload) || typeof payload.resourceId !== 'string') return;
			if (payload.resourceId.length === 0 || payload.resourceId.length > 200) return;
			onResourceDrop(payload.resourceId, targetTrack.id, startTime);
		} catch {
			return;
		}
	}

	function handleEffectDragOver(event: DragEvent, track: Track) {
		if (track.locked || !event.dataTransfer) return;
		if (
			!event.dataTransfer.types.includes(EFFECT_DRAG_MIME) &&
			!event.dataTransfer.types.includes(TRANSITION_DRAG_MIME)
		)
			return;
		event.preventDefault();
		event.stopPropagation();
		event.dataTransfer.dropEffect = 'copy';
	}

	function handleEffectDrop(event: DragEvent, track: Track, clip: Clip) {
		if (track.locked || !event.dataTransfer) return;
		event.preventDefault();
		event.stopPropagation();
		try {
			const transitionData = event.dataTransfer.getData(TRANSITION_DRAG_MIME);
			if (transitionData) {
				const payload: unknown = JSON.parse(transitionData);
				if (!payload || typeof payload !== 'object' || !('presetId' in payload)) return;
				if (typeof payload.presetId !== 'string' || !isClipTransitionPreset(payload.presetId))
					return;
				const nextTracks = applyTransitionToClip(
					tracks,
					clip.id,
					payload.presetId,
					DEFAULT_TRANSITION_DURATION
				);
				if (nextTracks === tracks) return;
				sound.drop();
				commitTracks(nextTracks, tracks, 'historyEffect');
				setClipSelection([clip.id]);
				activeTrackId = track.id;
				return;
			}
			const effectData = event.dataTransfer.getData(EFFECT_DRAG_MIME);
			if (!effectData) return;
			const payload: unknown = JSON.parse(effectData);
			if (!payload || typeof payload !== 'object' || !('presetId' in payload)) return;
			if (
				typeof payload.presetId !== 'string' ||
				payload.presetId.length === 0 ||
				payload.presetId.length > 100
			) {
				return;
			}
			const custom =
				'custom' in payload ? sanitizeCustomEffectSnapshot(payload.custom) : null;
			const preset = getEffectPreset(payload.presetId);
			if (!custom && (!preset || preset.kind === 'clip-transitions')) return;
			const nextTracks = applyEffectToClip(
				tracks,
				clip.id,
				payload.presetId,
				createEffectId(),
				custom ?? undefined
			);
			if (nextTracks === tracks) return;
			commitTracks(nextTracks, tracks, custom ? 'historyCustomEffect' : 'historyEffect');
			setClipSelection([clip.id]);
			activeTrackId = track.id;
			if (custom) onEffectApplied(custom.name);
		} catch {
			return;
		}
	}

	function handleClipClick(e: MouseEvent, clipId: string) {
		e.stopPropagation();
		if (activeTool !== 'select') return;
		onPropertiesOpen();
		if (e.ctrlKey || e.metaKey) {
			if (selectedClipIds.includes(clipId)) {
				// toggling a linked clip off also removes its partner(s)
				const removeIds = new Set([clipId, ...getLinkedClipIds(tracks, clipId)]);
				const nextSelection = selectedClipIds.filter((selectedId) => !removeIds.has(selectedId));
				setClipSelection(nextSelection);
			} else {
				setClipSelection([...selectedClipIds, clipId]);
			}
			return;
		}

		setClipSelection([clipId]);
	}

	function openTextEditor(clip: Clip) {
		if (!clip.textStyle) return;
		editingTextClipId = clip.id;
		textDraft = clip.name;
		textStyleDraft = { ...clip.textStyle };
		textEditorOpen = true;
	}

	function handleClipDoubleClick(event: MouseEvent, clip: Clip) {
		event.preventDefault();
		event.stopPropagation();
		// sequence clips open the nested editor
		if (clip.sequence) {
			onSequenceEdit?.(clip.id);
			return;
		}
		openTextEditor(clip);
	}

	function saveTextContent() {
		if (!editingTextClipId || !textStyleDraft) return;
		const content = textDraft.trim();
		if (!content) return;
		const nextTextStyle: TextStyle = { ...textStyleDraft };
		const track = tracks.find((candidate) =>
			candidate.clips.some((clip) => clip.id === editingTextClipId)
		);
		if (!track || track.locked) return;
		updateTrack(
			track.id,
			(candidate) => ({
				...candidate,
				clips: candidate.clips.map((clip) =>
					clip.id === editingTextClipId ? { ...clip, name: content, textStyle: nextTextStyle } : clip
				)
			}),
			'historyEdit'
		);
		textEditorOpen = false;
	}

	function handleTextInputKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter') {
			event.preventDefault();
			saveTextContent();
			return;
		}
		if (event.key !== 'Escape') return;
		textEditorOpen = false;
	}

	function updateTextFontFamily(value: string) {
		if (!textStyleDraft) return;
		const fontFamily = TEXT_FONT_FAMILIES.find((candidate) => candidate === value);
		if (!fontFamily) return;
		textStyleDraft = { ...textStyleDraft, fontFamily };
	}

	function updateTextFontWeight(value: string) {
		if (!textStyleDraft) return;
		const fontWeight = Number(value);
		if (!TEXT_FONT_WEIGHTS.some((candidate) => candidate === fontWeight)) return;
		textStyleDraft = { ...textStyleDraft, fontWeight };
	}

	function updateTextBackground(value: string) {
		if (!textStyleDraft || !['transparent', '#000000b3', '#ffffff'].includes(value)) return;
		textStyleDraft = { ...textStyleDraft, backgroundColor: value };
	}

	function updateTextAlignment(value: string) {
		if (!textStyleDraft || !['left', 'center', 'right'].includes(value)) return;
		textStyleDraft = { ...textStyleDraft, textAlign: value as TextStyle['textAlign'] };
	}

	function updateTextTransform(value: string) {
		if (!textStyleDraft || !['none', 'uppercase'].includes(value)) return;
		textStyleDraft = { ...textStyleDraft, textTransform: value as TextStyle['textTransform'] };
	}

	function handleClipPointerDown(e: PointerEvent, track: Track, clip: Clip) {
		if (e.button !== 0 || track.locked || !scrollContainer) return;
		if ((e.target as HTMLElement).closest('[data-trim-handle]')) return;
		if ((e.target as HTMLElement).closest('[data-fade-handle]')) return;
		if (activeTool === 'hand') {
			startTimelinePan(e);
			return;
		}

		e.preventDefault();
		e.stopPropagation();
		const pointerTime = getTimeAtClientX(e.clientX);
		if (activeTool === 'text') {
			if (pointerTime !== null) onCreateTextAt(track.id, pointerTime);
			return;
		}
		if (activeTool === 'razor') {
			if (pointerTime === null) return;
			currentTime = pointerTime;
			onSeek(pointerTime);
			activeTrackId = track.id;
			setClipSelection([clip.id]);
			splitClipAtPlayhead();
			return;
		}
		if (activeTool === 'slip' || activeTool === 'slide') {
			startClipTrim(e, track, clip, 'end', activeTool);
			return;
		}

		if (!e.ctrlKey && !e.metaKey && !selectedClipIds.includes(clip.id)) {
			setClipSelection([clip.id]);
		}
		// clicking a clip also moves the playhead to the click position
		if (pointerTime !== null) {
			currentTime = pointerTime;
			onSeek(pointerTime);
		}
		if (!beginPointerInteraction(e)) return;
		activeTrackId = track.id;

		const rect = scrollContainer.getBoundingClientRect();
		const clipViewportX = rect.left - scrollContainer.scrollLeft + clip.startTime * pixelsPerSecond;
		clipDrag = {
			clipId: clip.id,
			sourceTrackId: track.id,
			targetTrackId: track.id,
			pointerOffsetX: e.clientX - clipViewportX,
			originClientX: e.clientX,
			originClientY: e.clientY,
			originalTracks: tracks,
			didMove: false
		};
	}

	function startClipTrim(
		event: PointerEvent,
		track: Track,
		clip: Clip,
		edge: ClipTrim['edge'],
		mode: ClipTrim['mode'] = 'trim'
	) {
		if (event.button !== 0 || track.locked || !scrollContainer || !beginPointerInteraction(event))
			return;
		event.preventDefault();
		event.stopPropagation();
		stopPlayback();
		activeTrackId = track.id;
		setClipSelection([clip.id]);
		clipTrim = {
			clipId: clip.id,
			trackId: track.id,
			mode,
			edge,
			originClientX: event.clientX,
			originScrollLeft: scrollContainer.scrollLeft,
			originalEdgeTime: edge === 'start' ? clip.startTime : clip.startTime + clip.duration,
			originalTracks: tracks,
			didMove: false
		};
	}

	const FADE_MAX_SECONDS = 5;

	function startFadeDrag(
		event: PointerEvent,
		track: Track,
		clip: Clip,
		edge: 'in' | 'out'
	) {
		if (event.button !== 0 || track.locked || !beginPointerInteraction(event)) return;
		event.preventDefault();
		event.stopPropagation();
		stopPlayback();
		activeTrackId = track.id;
		setClipSelection([clip.id]);
		clipFadeDrag = {
			clipId: clip.id,
			trackId: track.id,
			edge,
			originClientX: event.clientX,
			originScrollLeft: scrollContainer?.scrollLeft ?? 0,
			originalFade: (edge === 'in' ? clip.audioFadeIn : clip.audioFadeOut) ?? 0,
			originalTracks: tracks,
			maxFade: Math.min(FADE_MAX_SECONDS, clip.duration),
			didMove: false
		};
	}

	function findClipTrackId(clipId: string): string | null {
		for (const track of tracks) {
			if (track.clips.some((c) => c.id === clipId)) return track.id;
		}
		return null;
	}

	function handleClipContextMenu(clipId: string) {
		if (!selectedClipIds.includes(clipId)) setClipSelection([clipId]);
		activeTrackId = findClipTrackId(clipId);
		contextMenuClipId = clipId;
	}

	function handleTrackHeaderContextMenu(track: Track) {
		activeTrackId = track.id;
	}

	function applyClipSplitEntries(
		splits: readonly { clipId: string; times: number[] }[],
		historyLabel: HistoryLabel
	) {
		const timesByClip = new Map(splits.map((split) => [split.clipId, split.times]));
		const splitClipIds: string[] = [];
		let splitClipCount = 0;
		let splitPointCount = 0;
		const nextTracks = tracks.map((track) => {
			if (track.locked) return track;
			let trackChanged = false;
			const nextClips = track.clips.flatMap((clip) => {
				const times = timesByClip.get(clip.id);
				if (!times || times.length === 0) return [clip];
				const pieces = splitClipAtTimes(clip, times, createClipId);
				if (pieces.length <= 1) return [clip];
				trackChanged = true;
				splitClipCount += 1;
				splitPointCount += pieces.length - 1;
				for (const piece of pieces) splitClipIds.push(piece.id);
				return pieces;
			});
			return trackChanged ? { ...track, clips: nextClips } : track;
		});
		if (splitClipCount === 0) return { splitClipCount, splitPointCount };
		sound.snap();
		commitTracks(nextTracks, tracks, historyLabel);
		setClipSelection(splitClipIds);
		onDestructiveAction();
		return { splitClipCount, splitPointCount };
	}

	function applyMarkerSplitPlan(plan: ReturnType<typeof planMarkerSplits>) {
		return applyClipSplitEntries(plan.splits, 'historySplit');
	}

	function splitAllClipsAtPlayhead() {
		const plan = planSplitAllAtPlayhead(tracks, currentTime, FRAME_RATE);
		if (plan.clipCount === 0) {
			onNotice(t('noClipsToSplitAtPlayhead'));
			return;
		}
		const { splitClipCount } = applyClipSplitEntries(
			plan.splits.map((split) => ({ clipId: split.clipId, times: [split.time] })),
			'historySplitAll'
		);
		if (splitClipCount === 0) onNotice(t('noClipsToSplitAtPlayhead'));
	}

	function cleanBeatTimes(times: number[]): number[] {
		return [
			...new Set(
				times
					.filter((time) => Number.isFinite(time) && time >= 0)
					.map((time) => Math.max(0, Math.round(time * FRAME_RATE) / FRAME_RATE))
			)
		].sort((left, right) => left - right);
	}

	function splitClipsAtMarkers() {
		if (markers.length === 0) {
			onNotice(t('addMarkerBeforeSplitting'));
			return;
		}
		const plan = planMarkerSplits(tracks, markers, getSelectedClipIds(), FRAME_RATE);
		if (plan.splits.length === 0) {
			onNotice(t('noClipsToSplitAtMarkers'));
			return;
		}
		const { splitClipCount, splitPointCount } = applyMarkerSplitPlan(plan);
		if (splitClipCount === 0) {
			onNotice(t('noClipsToSplitAtMarkers'));
			return;
		}
		onNotice(t('splitAtMarkersDone', { clips: splitClipCount, points: splitPointCount }));
	}

	function splitClipsAtTimes(times: number[]) {
		const cleanTimes = cleanBeatTimes(times);
		if (cleanTimes.length === 0) {
			onNotice(t('noBeatsDetected'));
			return;
		}
		// reuse the bulk marker split planner by treating beat times as markers
		const beatMarkers: Marker[] = cleanTimes.map((time, index) => ({
			id: `beat-${index}`,
			time,
			label: '',
			color: '#ef4444'
		}));
		const plan = planMarkerSplits(tracks, beatMarkers, getSelectedClipIds(), FRAME_RATE);
		if (plan.splits.length === 0) {
			onNotice(t('noClipsToSplitAtBeats'));
			return;
		}
		const { splitClipCount, splitPointCount } = applyMarkerSplitPlan(plan);
		if (splitClipCount === 0) {
			onNotice(t('noClipsToSplitAtBeats'));
			return;
		}
		onNotice(t('splitAtBeatsDone', { clips: splitClipCount, points: splitPointCount }));
	}

	function addMarkersAtTimes(times: number[]) {
		const cleanTimes = cleanBeatTimes(times);
		if (cleanTimes.length === 0) {
			onNotice(t('noBeatsDetected'));
			return;
		}
		const existingFrames = new Set(
			markers.map((marker) => Math.round(marker.time * FRAME_RATE))
		);
		const added: Marker[] = cleanTimes
			.filter((time) => !existingFrames.has(Math.round(time * FRAME_RATE)))
			.map((time) => ({
				id: `marker-${Date.now()}-${trackIdSequence++}`,
				time,
				label: '',
				color: '#ef4444'
			}));
		if (added.length === 0) {
			onNotice(t('beatMarkersAlreadyExist'));
			return;
		}
		sound.select();
		commitMarkers(
			[...markers, ...added].sort((left, right) => left.time - right.time),
			'historyAddMarker'
		);
		onNotice(t('beatMarkersAdded', { count: added.length }));
	}

	function addSilenceMarkersAtTimes(times: number[]) {
		const cleanTimes = [
			...new Set(
				times
					.filter((time) => Number.isFinite(time) && time >= 0)
					.map(roundTimelineTime)
			)
		].sort((left, right) => left - right);
		if (cleanTimes.length === 0) {
			onNotice(t('noSilenceFoundWithTheseSettings'));
			return;
		}
		const existingFrames = new Set(
			markers.map((marker) => Math.round(marker.time * FRAME_RATE))
		);
		const added: Marker[] = cleanTimes
			.filter((time) => !existingFrames.has(Math.round(time * FRAME_RATE)))
			.map((time) => ({
				id: `marker-${Date.now()}-${trackIdSequence++}`,
				time,
				label: '',
				color: '#f59e0b'
			}));
		if (added.length === 0) {
			onNotice(t('silenceMarkersAlreadyExist'));
			return;
		}
		sound.select();
		commitMarkers(
			[...markers, ...added].sort((left, right) => left.time - right.time),
			'historyAddSilenceMarkers'
		);
		onNotice(t('silenceMarkersAdded', { count: added.length }));
	}

	function addBlackFrameMarkersAtTimes(times: number[]) {
		const cleanTimes = [
			...new Set(
				times
					.filter((time) => Number.isFinite(time) && time >= 0)
					.map((time) => Math.max(0, Math.round(time * FRAME_RATE) / FRAME_RATE))
			)
		].sort((left, right) => left - right);
		if (cleanTimes.length === 0) {
			onNotice(t('noBlackFramesFound'));
			return;
		}
		const existingFrames = new Set(
			markers.map((marker) => Math.round(marker.time * FRAME_RATE))
		);
		const added: Marker[] = cleanTimes
			.filter((time) => !existingFrames.has(Math.round(time * FRAME_RATE)))
			.map((time) => ({
				id: `marker-${Date.now()}-${trackIdSequence++}`,
				time,
				label: '',
				color: '#0ea5e9'
			}));
		if (added.length === 0) {
			onNotice(t('blackFrameMarkersAlreadyExist'));
			return;
		}
		sound.select();
		commitMarkers(
			[...markers, ...added].sort((left, right) => left.time - right.time),
			'historyFindBlackFrames'
		);
		onNotice(t('blackFrameMarkersAdded', { count: added.length }));
	}

	function addLabeledMarkers(
		items: { time: number; label: string }[],
		historyLabel: HistoryLabel = 'historyAddMarker'
	) {
		const nearThreshold = 0.5;
		const next = markers.map((marker) => ({ ...marker }));
		let added = 0;
		let merged = 0;
		for (const item of [...items].sort((left, right) => left.time - right.time)) {
			const time = roundTimelineTime(Math.max(0, item.time));
			const label = item.label.trim();
			const existing = next.find(
				(marker) => Math.abs(marker.time - time) < nearThreshold
			);
			if (existing) {
				if (!existing.label.trim() && label) {
					existing.label = label;
					merged += 1;
				}
				continue;
			}
			next.push({
				id: `marker-${Date.now()}-${trackIdSequence++}`,
				time,
				label,
				color: '#ef4444'
			});
			added += 1;
		}
		if (added === 0 && merged === 0) {
			onNotice(t('chapterMarkersAlreadyExist'));
			return;
		}
		sound.select();
		commitMarkers(
			next.sort((left, right) => left.time - right.time),
			historyLabel
		);
		onNotice(t('chapterMarkersAdded', { count: added }));
	}

	function splitClipAtPlayhead() {
		sound.snap();
		const selectedIds = new Set(getSelectedClipIds());
		if (selectedIds.size === 0) return;
		// the playhead also cuts every linked partner, so a razor on the video clip
		// produces the matching audio pieces in the same commit
		const clipsToSplit = new SvelteMap<string, Clip>();
		for (const clip of tracks.flatMap((track) => track.clips)) {
			if (!selectedIds.has(clip.id)) continue;
			if (currentTime <= clip.startTime || currentTime >= clip.startTime + clip.duration) continue;
			clipsToSplit.set(clip.id, clip);
			for (const linkedId of getLinkedClipIds(tracks, clip.id)) {
				const linked = tracks
					.flatMap((track) => track.clips)
					.find((candidate) => candidate.id === linkedId);
				if (
					linked &&
					currentTime > linked.startTime &&
					currentTime < linked.startTime + linked.duration
				) {
					clipsToSplit.set(linkedId, linked);
				}
			}
		}
		if (clipsToSplit.size === 0) return;
		const splitClipIds: string[] = [];
		let didSplit = false;
		const nextTracks = tracks.map((track) => {
			if (track.locked) return track;
			const nextClips = track.clips.flatMap((clip) => {
				if (!clipsToSplit.has(clip.id)) return [clip];

				didSplit = true;
				const splitTime = roundToFrame(currentTime - clip.startTime);
				const leftClipId = createClipId();
				const rightClipId = createClipId();
				const splitKeyframes = splitClipKeyframes(
					clip,
					splitTime,
					`${leftClipId}-keyframe`,
					`${rightClipId}-keyframe`
				);
				// the split frame in source time; reversed clips show this frame at the
				// start of their piece, frozen clips pin it for the whole remainder
				const splitSourceTime = roundToFrame(getClipSourceTime(clip, splitTime));
				const leftClip = {
					...clip,
					id: leftClipId,
					duration: splitTime,
					keyframes: splitKeyframes.left,
					sourceStart: clip.reversed === true ? splitSourceTime : (clip.sourceStart ?? 0)
				};
				const rightClip = {
					...clip,
					id: rightClipId,
					startTime: currentTime,
					duration: clip.startTime + clip.duration - currentTime,
					sourceStart:
						clip.frozen === true || clip.reversed === true
							? (clip.sourceStart ?? 0)
							: splitSourceTime,
					keyframes: splitKeyframes.right
				};
				splitClipIds.push(leftClip.id, rightClip.id);
				return [leftClip, rightClip];
			});
			return { ...track, clips: nextClips };
		});
		if (!didSplit) return;
		commitTracks(nextTracks, tracks, 'historySplit');
		setClipSelection(splitClipIds);
		onDestructiveAction();
		nextStep.show('nextStepAfterSplit', 'cut');
	}

	function trimSelectedClipStarts() {
		const selectedIds = new Set(getSelectedClipIds());
		if (selectedIds.size === 0) return;
		let changed = false;
		const nextTracks = tracks.map((track) => {
			if (track.locked) return track;
			return {
				...track,
				clips: track.clips.map((clip) => {
					if (!selectedIds.has(clip.id)) return clip;
					const clipEnd = clip.startTime + clip.duration;
					if (currentTime <= clip.startTime || currentTime >= clipEnd) return clip;
					const trimmedDuration = currentTime - clip.startTime;
					const nextDuration = roundTimelineTime(clipEnd - currentTime);
					changed = true;
					return {
						...clip,
						startTime: roundTimelineTime(currentTime),
						duration: nextDuration,
						keyframes: trimClipKeyframesStart(
							clip,
							trimmedDuration,
							`${clip.id}-trim-start-${Date.now()}`
						),
						// frozen clips hold one frame and reversed clips consume from the
						// window top, so start trims never advance the source start
						sourceStart:
							clip.frozen === true || clip.reversed === true
								? clip.sourceStart
								: roundToFrame(getClipSourceTime(clip, trimmedDuration))
					};
				})
			};
		});
		if (!changed) return;
		commitTracks(nextTracks, tracks, 'historyTrim');
	}

	function trimSelectedClipEnds() {
		const selectedIds = new Set(getSelectedClipIds());
		if (selectedIds.size === 0) return;
		let changed = false;
		const nextTracks = tracks.map((track) => {
			if (track.locked) return track;
			return {
				...track,
				clips: track.clips.map((clip) => {
					if (!selectedIds.has(clip.id)) return clip;
					if (currentTime <= clip.startTime || currentTime >= clip.startTime + clip.duration) {
						return clip;
					}
					changed = true;
					const nextDuration = roundTimelineTime(currentTime - clip.startTime);
					return {
						...clip,
						duration: nextDuration,
						keyframes: trimClipKeyframesEnd(
							clip,
							nextDuration,
							`${clip.id}-trim-end-${Date.now()}`
						),
						// reversed clips remove from the window bottom, so the source start
						// moves to the source time at the new end; frozen clips never move it
						sourceStart:
							clip.frozen === true
								? clip.sourceStart
								: clip.reversed === true
									? roundToFrame(getClipSourceTime(clip, nextDuration))
									: clip.sourceStart
					};
				})
			};
		});
		if (!changed) return;
		commitTracks(nextTracks, tracks, 'historyTrim');
	}

	// Q / W trim the clip under the playhead to the playhead and pull later
	// clips on the same track left to close the gap. A selection limits the
	// edit to selected clips; without one every unlocked track is trimmed.
	function rippleTrimAtPlayhead(side: ClipRippleTrimSide) {
		const result = planClipRippleTrim(tracks, getSelectedClipIds(), currentTime, side);
		if (!result.changed) return;
		commitTracks(result.tracks, tracks, 'historyRippleTrim');
		sound.select();
	}

	// Slip buttons and palette commands shift only the source window of every
	// selected media clip in one undo step; timeline position and duration stay.
	function slipSelectedClips(direction: ClipSlipDirection, step: ClipSlipStep) {
		const clipIds = getSelectedClipIds();
		if (clipIds.length === 0) return;
		const result = planClipSlip(tracks, clipIds, direction, step);
		if (!result.changed) return;
		commitTracks(result.tracks, tracks, 'historySlip');
		sound.select();
	}

	// Roll buttons and palette commands move the cut between touching clips in
	// one undo step; the pair's combined duration and outer edges stay fixed.
	function rollSelectedClips(direction: ClipRollDirection, step: ClipRollStep) {
		const clipIds = getSelectedClipIds();
		if (clipIds.length === 0) return;
		const result = planClipRoll(tracks, clipIds, direction, step);
		if (!result.changed) return;
		commitTracks(result.tracks, tracks, 'historyRoll');
		sound.select();
	}

	// Keyboard trim moves every selected clip's start or end edge by one frame,
	// or one second with Shift. Rapid presses of the same action coalesce into
	// one undo step; the pure planner keeps source, neighbor and minimum limits.
	function trimSelectedClipsBy(
		edge: 'start' | 'end',
		direction: 'inward' | 'outward',
		bySecond: boolean
	) {
		const clipIds = getSelectedClipIds();
		if (clipIds.length === 0) return;
		const result = planClipTrim(tracks, clipIds, edge, direction, bySecond, duration);
		if (!result.changed) return;
		const key = `trim:${edge}:${direction}:${bySecond ? 'second' : 'frame'}:${clipIds
			.slice()
			.sort()
			.join('|')}`;
		commitTracks(result.tracks, tracks, 'historyTrim', key);
		sound.select();
	}

	// detach: keep the picture, move the sound. the video clip keeps its place and
	// goes silent, a new audio clip with the same source window lands on an audio
	// track at the same start time. one undo step for the whole move.
	function detachSelectedAudio() {
		const targets = selectedClipsWithAudio;
		if (targets.length === 0) return;
		const targetIds = new Set(targets.map((clip) => clip.id));
		const cutRangesByTrack = new Map<string, { clip: Clip; start: number; end: number }[]>();
		const detached: { trackId: string; clip: Clip }[] = [];

		for (const track of tracks) {
			if (track.locked) continue;
			for (const clip of track.clips) {
				if (!targetIds.has(clip.id)) continue;
				const ranges = cutRangesByTrack.get(track.id) ?? [];
				ranges.push({ clip, start: clip.startTime, end: clip.startTime + clip.duration });
				cutRangesByTrack.set(track.id, ranges);
				const audioClip: Clip = {
					id: createClipId(),
					name: clip.name,
					assetId: clip.assetId,
					sourceStart: clip.sourceStart ?? 0,
					sourceDuration: clip.sourceDuration ?? clip.duration,
					speed: clip.speed,
					reversed: clip.reversed,
					startTime: clip.startTime,
					duration: clip.duration,
					volume: clip.volume,
					audioFadeIn: clip.audioFadeIn,
					audioFadeOut: clip.audioFadeOut
				};
				detached.push({ trackId: track.id, clip: audioClip });
			}
		}
		if (detached.length === 0) return;

		let nextTracks = tracks.map((track) => {
			const ranges = cutRangesByTrack.get(track.id);
			if (!ranges) return track;
			// every detached video clip keeps its own audio flag off so the picture
			// stays but the sound is gone
			return {
				...track,
				clips: track.clips.map((clip) =>
					targetIds.has(clip.id) ? { ...clip, audioMuted: true } : clip
				)
			};
		});

		// squash every new audio clip into one audio track when the windows do not
		// overlap, otherwise stack them on extra audio tracks
		const audioTracks = nextTracks.filter((track) => track.type === 'audio' && !track.locked);
		const placed: { trackId: string; clip: Clip }[] = [];
		for (const item of detached) {
			const fits = (track: Track) =>
				track.clips.every(
					(clip) =>
						clip.startTime + clip.duration <= item.clip.startTime ||
						clip.startTime >= item.clip.startTime + item.clip.duration
				) &&
				!placed.some(
					(entry) =>
						entry.trackId === track.id &&
						(entry.clip.startTime + entry.clip.duration > item.clip.startTime &&
							entry.clip.startTime < item.clip.startTime + item.clip.duration)
				);
			const existing = audioTracks.find(fits);
			if (existing) {
				placed.push({ trackId: existing.id, clip: item.clip });
			} else {
				placed.push({ trackId: '', clip: item.clip });
			}
		}

		let addedTracks: Track[] = [];
		for (const item of placed) {
			if (!item.trackId) {
				const index = audioTracks.length + addedTracks.length + 1;
				const newTrack: Track = {
					id: createTrackId(),
					name: `Audio ${index}`,
					type: 'audio',
					color: 'green',
					clips: [],
					muted: false,
					locked: false,
					volume: 1,
					pan: 0
				};
				addedTracks = [...addedTracks, newTrack];
				audioTracks.push(newTrack);
				item.trackId = newTrack.id;
			}
		}

		nextTracks = [...nextTracks, ...addedTracks].map((track) => {
			const incoming = placed.filter((entry) => entry.trackId === track.id);
			if (incoming.length === 0) return track;
			return {
				...track,
				clips: [...track.clips, ...incoming.map((entry) => entry.clip)].sort(
					(a, b) => a.startTime - b.startTime
				)
			};
		});

		commitTracks(nextTracks, tracks, 'historyDetachAudio');
		setClipSelection(placed.map((entry) => entry.clip.id));
		sound.drop();
	}

	// media clips with a source asset are eligible for freeze and reverse
	function isMediaClip(clip: Clip): boolean {
		if (!clip.assetId) return false;
		if (clip.textStyle || clip.shapeStyle || clip.sticker || clip.caption) return false;
		const asset = assetsById.get(clip.assetId);
		return asset ? asset.kind !== 'image' : true;
	}

	// freeze the frame at the playhead: split the clip at the playhead and pin the
	// right piece to that source frame for its remaining duration. when the playhead
	// sits at the clip start, the whole clip becomes the hold
	function freezeSelectedClipsAtPlayhead() {
		const selectedIds = new Set(getSelectedClipIds());
		if (selectedIds.size === 0) return;
		const frozenClipIds: string[] = [];
		let didFreeze = false;
		const nextTracks = tracks.map((track) => {
			if (track.locked) return track;
			const nextClips = track.clips.flatMap((clip) => {
				if (!selectedIds.has(clip.id)) return [clip];
				if (!isMediaClip(clip)) return [clip];
				const clipEnd = clip.startTime + clip.duration;
				if (currentTime < clip.startTime || currentTime >= clipEnd) return [clip];
				if (clip.frozen === true && currentTime === clip.startTime) return [clip];

				didFreeze = true;
				if (currentTime === clip.startTime) {
					// freeze from the very first frame: the whole clip becomes the hold
					const frozenClip = { ...clip, frozen: true };
					frozenClipIds.push(frozenClip.id);
					return [frozenClip];
				}

				const splitTime = roundToFrame(currentTime - clip.startTime);
				const leftClipId = createClipId();
				const rightClipId = createClipId();
				const splitKeyframes = splitClipKeyframes(
					clip,
					splitTime,
					`${leftClipId}-keyframe`,
					`${rightClipId}-keyframe`
				);
				const leftClip = {
					...clip,
					id: leftClipId,
					duration: splitTime,
					keyframes: splitKeyframes.left
				};
				const rightClip = {
					...clip,
					id: rightClipId,
					startTime: currentTime,
					duration: clipEnd - currentTime,
					sourceStart: roundToFrame(getClipSourceTime(clip, splitTime)),
					frozen: true,
					keyframes: splitKeyframes.right
				};
				frozenClipIds.push(leftClip.id, rightClip.id);
				return [leftClip, rightClip];
			});
			return { ...track, clips: nextClips };
		});
		if (!didFreeze) return;
		sound.snap();
		commitTracks(nextTracks, tracks, 'historyFreeze');
		setClipSelection(frozenClipIds);
	}

	function applyColorLabelToClips(clipIds: string[], colorLabel: ClipColorOptionId) {
		const nextTracks = applyClipColorLabelToTracks(tracks, clipIds, colorLabel);
		if (nextTracks !== tracks) commitTracks(nextTracks, tracks, 'historyColorLabel');
	}

	function handleContextColorLabel(colorLabel: ClipColorOptionId) {
		const clipIds = getSelectedClipIds();
		if (clipIds.length === 0) return;
		sound.select();
		applyColorLabelToClips(clipIds, colorLabel);
	}

	function applySpeedPresetToClips(clipIds: string[], speed: number) {
		const appliedSpeed = clampSpeedPreset(speed);
		const result = applySpeedPresetToTracks(tracks, clipIds, appliedSpeed);
		if (result.tracks !== tracks) commitTracks(result.tracks, tracks, 'historySpeedPreset');
		const appliedCount = result.appliedClipIds.length;
		const skippedCount = result.skippedLockedClipIds.length;
		if (appliedCount === 0) {
			if (skippedCount > 0) {
				const selectedCount = new Set(clipIds).size;
				onNotice(
					skippedCount >= selectedCount
						? t('speedPresetAllLocked')
						: t('speedPresetLockedSkipped', { count: skippedCount })
				);
			}
			return;
		}
		const clearedCount = result.clearedCurveClipIds.length;
		const baseNotice =
			clearedCount > 0
				? t('speedPresetCurveCleared', {
						speed: appliedSpeed,
						curves: clearedCount,
						count: appliedCount
					})
				: appliedCount === 1
					? t('speedPresetApplied', { speed: appliedSpeed })
					: t('speedPresetAppliedToClips', { speed: appliedSpeed, count: appliedCount });
		onNotice(
			skippedCount > 0
				? `${baseNotice} · ${t('speedPresetLockedSkipped', { count: skippedCount })}`
				: baseNotice
		);
	}

	function handleContextSpeedPreset(speed: number) {
		const clipIds = getSelectedClipIds();
		if (clipIds.length === 0) return;
		sound.select();
		applySpeedPresetToClips(clipIds, speed);
	}

	function applySpeedRampToClips(clipIds: string[], points: ClipSpeedRampRequest['points']) {
		const result = applySpeedRampToTracks(tracks, clipIds, points);
		if (result.tracks === tracks) return;
		const coalesceKey = `speed-ramp:${[...clipIds].sort().join(',')}`;
		commitTracks(result.tracks, tracks, 'speedRamp', coalesceKey);
	}

	function applySelectedAudioCrossfade(duration = DEFAULT_AUDIO_CROSSFADE_DURATION) {
		const selectedIds = getSelectedClipIds();
		if (selectedIds.length === 0) return;
		const nextTracks = applyAudioCrossfadeToTracks(tracks, selectedIds, duration, {
			frameRate: FRAME_RATE,
			isEligible: isAudioCrossfadeEligibleClip
		});
		if (nextTracks === tracks) return;
		sound.select();
		commitTracks(nextTracks, tracks, 'historyAudioCrossfade');
	}

	function removeSelectedAudioCrossfade() {
		const selectedIds = getSelectedClipIds();
		if (selectedIds.length === 0) return;
		const nextTracks = removeAudioCrossfadeFromClips(tracks, selectedIds, {
			frameRate: FRAME_RATE
		});
		if (nextTracks === tracks) return;
		sound.select();
		commitTracks(nextTracks, tracks, 'historyAudioCrossfade');
	}

	// flip playback direction for the selected media clips; each toggle is one
	// immutable history entry
	function toggleSelectedClipsReversed() {
		const selectedIds = new Set(getSelectedClipIds());
		if (selectedIds.size === 0) return;
		let changed = false;
		const nextTracks = tracks.map((track) => {
			if (track.locked) return track;
			return {
				...track,
				clips: track.clips.map((clip) => {
					if (!selectedIds.has(clip.id) || !isMediaClip(clip)) return clip;
					changed = true;
					return { ...clip, reversed: !(clip.reversed === true) };
				})
			};
		});
		if (!changed) return;
		sound.select();
		commitTracks(nextTracks, tracks, 'historyReverse');
	}

	function roundTimelineTime(time: number): number {
		return Math.max(1 / FRAME_RATE, Math.round(time * FRAME_RATE) / FRAME_RATE);
	}

	function formatSpeedValue(speed: number): string {
		return Number.isInteger(speed) ? String(speed) : speed.toFixed(1);
	}

	function deleteSelectedClips() {
		sound.delete();
		// deleting a linked clip also deletes its partner(s)
		const selectedIds = new Set(expandLinkedSelection(tracks, getSelectedClipIds()));
		if (selectedIds.size === 0) return;
		const nextTracks = rippleMode
			? rippleDeleteClips(tracks, [...selectedIds])
			: tracks.map((track) => {
					if (track.locked) return track;
					return { ...track, clips: track.clips.filter((clip) => !selectedIds.has(clip.id)) };
				});
		if (nextTracks.every((track, index) => track.clips.length === tracks[index].clips.length))
			return;
		commitTracks(nextTracks, tracks, 'historyDelete');
		clearClipSelection();
		onDestructiveAction();
	}

	function rippleDeleteSelectedClips() {
		const selectedIds = expandLinkedSelection(tracks, getSelectedClipIds());
		if (selectedIds.length === 0) return;
		sound.delete();
		const nextTracks = rippleDeleteClips(tracks, selectedIds);
		if (nextTracks.every((track, index) => track.clips.length === tracks[index].clips.length))
			return;
		commitTracks(nextTracks, tracks, 'historyDelete');
		clearClipSelection();
		onDestructiveAction();
	}

	function clipLayoutBlockMessage(reason: ClipLayoutBlockReason): string {
		switch (reason) {
			case 'no-selection':
			case 'too-few-clips':
				return t('clipLayoutNeedsTwoClips');
			case 'overlap':
				return t('clipLayoutBlockedOverlap');
			case 'does-not-fit':
				return t('clipLayoutBlockedNoSpace');
			case 'locked':
				return t('clipLayoutBlockedLocked');
		}
	}

	function commitClipLayout(result: ClipLayoutResult<Track>, label: HistoryLabel) {
		if (!result.ok) {
			onNotice(clipLayoutBlockMessage(result.reason));
			return;
		}
		if (!result.changed) return;
		sound.select();
		commitTracks(result.tracks, tracks, label);
	}

	function alignSelectedClips(mode: ClipAlignMode) {
		commitClipLayout(alignClips(tracks, getSelectedClipIds(), mode, FRAME_RATE), 'historyAlign');
	}

	function joinClipsBlockMessage(reason: JoinClipsBlockReason): string {
		switch (reason) {
			case 'no-selection':
			case 'too-few-clips':
				return t('joinClipsNeedsTwoClips');
			case 'different-tracks':
				return t('joinClipsBlockedDifferentTracks');
			case 'locked':
				return t('joinClipsBlockedLocked');
			case 'different-asset':
				return t('joinClipsBlockedDifferentAsset');
			case 'gap':
				return t('joinClipsBlockedGap');
			case 'source-discontinuity':
				return t('joinClipsBlockedSource');
			case 'speed-mismatch':
				return t('joinClipsBlockedSpeed');
			case 'speed-curve':
				return t('joinClipsBlockedSpeedCurve');
			case 'direction-mismatch':
				return t('joinClipsBlockedDirection');
			case 'style-mismatch':
				return t('joinClipsBlockedStyle');
		}
	}

	function joinSelectedClips() {
		const result = joinAdjacentClips(tracks, getSelectedClipIds());
		if (!result.ok) {
			onNotice(joinClipsBlockMessage(result.reason));
			return;
		}
		sound.select();
		commitTracks(result.tracks, tracks, 'historyJoinClips');
		setClipSelection([result.clip.id], false);
	}

	function formatGapSeconds(seconds: number): string {
		return String(Number(seconds.toFixed(2)));
	}

	function closeSelectedGaps() {
		const result = closeClipGaps(tracks, getSelectedClipIds(), FRAME_RATE);
		if (!result.changed) {
			onNotice(t('closeGapsNone'));
			return;
		}
		sound.select();
		commitTracks(result.tracks, tracks, 'historyCloseGaps');
		onNotice(
			t('closeGapsDone', {
				count: result.gapsClosed,
				seconds: formatGapSeconds(result.secondsSaved)
			})
		);
	}

	function applyInsertGap(seconds: number) {
		const result = insertGapAtPlayhead(
			tracks,
			getSelectedClipIds(),
			currentTime,
			seconds,
			FRAME_RATE
		);
		if (!result.ok) {
			onNotice(t('insertGapInvalid'));
			return;
		}
		if (!result.changed) {
			onNotice(t('insertGapNone'));
			return;
		}
		sound.select();
		commitTracks(result.tracks, tracks, 'historyInsertGap');
		onNotice(
			t('insertGapDone', {
				count: result.shiftedCount,
				seconds: formatGapSeconds(result.duration)
			})
		);
	}

	function openReplaceMedia(clipId: string | null) {
		if (!clipId) return;
		const track = tracks.find((candidate) =>
			candidate.clips.some((clip) => clip.id === clipId)
		);
		const clip = track?.clips.find((candidate) => candidate.id === clipId);
		if (!track || !clip) return;
		if (!isReplaceableMediaClip(clip)) {
			onNotice(t('clipReplaceNotMedia'));
			return;
		}
		if (track.locked) {
			onNotice(t('clipReplaceLocked'));
			return;
		}
		replaceMediaClipId = clipId;
		replaceMediaDialogOpen = true;
	}

	function applyReplaceMedia(asset: MediaAsset): ReplaceMediaError | null {
		const clipId = replaceMediaClipId;
		if (!clipId) return 'not-found';
		const result = planReplaceMedia(tracks, clipId, asset, FRAME_RATE);
		if (!result.ok) return result.error;
		commitTracks(result.tracks, tracks, 'historyReplaceMedia');
		sound.select();
		onNotice(
			result.shortened
				? t('clipReplaceTrimmed', { name: asset.name })
				: t('clipReplaceDone', { name: asset.name })
		);
		return null;
	}

	function openClipTiming(clipId: string | null) {
		if (!clipId) return;
		const exists = tracks.some((track) => track.clips.some((clip) => clip.id === clipId));
		if (!exists) return;
		timingDialogClipId = clipId;
		timingDialogOpen = true;
	}

	function applyClipTiming(
		start: string,
		duration: string,
		format: TimingFormat
	): ClipTimingError | null {
		const clipId = timingDialogClipId;
		if (!clipId) return 'not-found';
		const result = planClipTiming(tracks, clipId, { start, duration, format }, FRAME_RATE);
		if (!result.ok) return result.error;
		if (result.changed) {
			commitTracks(result.tracks, tracks, 'historySetTiming');
			sound.select();
		}
		return null;
	}

	// audio sync placements come from the state layer after envelope analysis.
	// Locked tracks stay untouched; any resulting overlap on a track blocks the
	// whole move, matching the align/distribute overlap rules.
	function applyClipSyncPlacements(placements: ClipSyncPlacement[], skipped: number) {
		if (placements.length === 0) return;
		const placementMap = new Map(
			placements.map((placement) => [placement.clipId, placement.startTime])
		);
		let changedCount = 0;
		let maxShiftSeconds = 0;
		const nextTracks = tracks.map((track) => {
			if (track.locked) return track;
			let changed = false;
			const clips = track.clips.map((clip) => {
				const target = placementMap.get(clip.id);
				if (target === undefined) return clip;
				const nextStart = roundToFrame(Math.max(0, target));
				if (Math.abs(nextStart - clip.startTime) < 1e-6) return clip;
				changed = true;
				changedCount += 1;
				maxShiftSeconds = Math.max(maxShiftSeconds, Math.abs(nextStart - clip.startTime));
				return { ...clip, startTime: nextStart };
			});
			if (!changed) return track;
			return {
				...track,
				clips: clips.sort((left, right) => left.startTime - right.startTime)
			};
		});
		if (changedCount === 0) return;
		let overlap = false;
		for (const track of nextTracks) {
			if (!track.clips.some((clip) => placementMap.has(clip.id))) continue;
			const sorted = track.clips.slice().sort((left, right) => left.startTime - right.startTime);
			for (let index = 1; index < sorted.length; index += 1) {
				const previous = sorted[index - 1];
				const current = sorted[index];
				if (
					current.startTime < previous.startTime + previous.duration - 1e-6 &&
					(placementMap.has(previous.id) || placementMap.has(current.id))
				) {
					overlap = true;
					break;
				}
			}
			if (overlap) break;
		}
		if (overlap) {
			onNotice(t('clipLayoutBlockedOverlap'));
			return;
		}
		sound.select();
		commitTracks(nextTracks, tracks, 'historySync');
		const ms = Math.round(maxShiftSeconds * 1000);
		onNotice(
			skipped > 0
				? t('clipSyncDoneWithSkipped', { count: changedCount, ms, skipped })
				: t('clipSyncDone', { count: changedCount, ms })
		);
	}

	function distributeSelectedClips() {
		commitClipLayout(
			distributeClips(tracks, getSelectedClipIds(), FRAME_RATE),
			'historyDistribute'
		);
	}

	function equalizeSelectedClipDurations() {
		commitClipLayout(
			equalizeDurations(tracks, getSelectedClipIds(), FRAME_RATE),
			'historyEqualizeDurations'
		);
	}

	function groupSelectedClips() {
		const selectedIds = getSelectedClipIds();
		if (selectedIds.length < 2) return;
		sound.select();
		const groupId = `group-${Date.now()}-${trackIdSequence++}`;
		const nextTracks = groupClips(tracks, selectedIds, groupId);
		if (nextTracks === tracks) return;
		commitTracks(nextTracks, tracks, 'historyGroup');
	}

	function ungroupSelectedClips() {
		const selectedIds = getSelectedClipIds();
		if (selectedIds.length === 0) return;
		sound.select();
		const nextTracks = ungroupClips(tracks, selectedIds);
		if (nextTracks === tracks) return;
		commitTracks(nextTracks, tracks, 'historyUngroup');
	}

	function wrapSelectedClipsInSequence() {
		const selectedIds = getSelectedClipIds();
		if (selectedIds.length < 2) return;
		sound.select();
		const sequenceId = `sequence-${Date.now()}-${trackIdSequence++}`;
		const nextTracks = wrapClipsInSequence(tracks, selectedIds, sequenceId);
		if (nextTracks === tracks) return;
		commitTracks(nextTracks, tracks, 'historyEdit');
		setClipSelection([sequenceId]);
	}

	function unwrapSelectedSequence() {
		if (!selectedSequenceClip) return;
		sound.select();
		const nextTracks = unwrapSequenceClip(tracks, selectedSequenceClip.id);
		if (nextTracks === tracks) return;
		commitTracks(nextTracks, tracks, 'historyEdit');
		clearClipSelection();
	}

	function revealClip(clipId: string | null) {
		if (!clipId) return;
		let targetTrack: Track | undefined;
		let targetClip: Clip | undefined;
		for (const track of tracks) {
			const clip = track.clips.find((candidate) => candidate.id === clipId);
			if (clip) {
				targetTrack = track;
				targetClip = clip;
				break;
			}
		}
		if (!targetTrack || !targetClip) return;
		sound.seek();
		activeTrackId = targetTrack.id;
		setClipSelection([targetClip.id], false);
		const targetTime = targetClip.startTime;
		currentTime = targetTime;
		onSeek(targetTime);

		const container = scrollContainer;
		if (!container) return;
		const viewportWidth = container.clientWidth;
		if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return;
		const clipLeft = targetClip.startTime * pixelsPerSecond;
		const clipRight = (targetClip.startTime + targetClip.duration) * pixelsPerSecond;
		const clipWidth = Math.max(0, clipRight - clipLeft);
		const margin = 24;
		const visibleLeft = container.scrollLeft;
		const visibleRight = visibleLeft + viewportWidth;
		if (clipLeft >= visibleLeft + margin && clipRight <= visibleRight - margin) return;
		const centered =
			clipWidth >= viewportWidth - margin * 2
				? clipLeft - margin
				: clipLeft - Math.max(margin, (viewportWidth - clipWidth) / 2);
		container.scrollLeft = clampScrollLeft(centered, timelineWidth, viewportWidth);
		updateTimelineViewport();
		syncHeaderScroll();
	}

	function seekToMarker(marker: Marker) {
		sound.seek();
		currentTime = Math.max(0, Math.min(duration, marker.time));
		onSeek(currentTime);
	}

	function seekToComment(group: CommentTimeGroup) {
		sound.seek();
		currentTime = Math.max(0, Math.min(duration, group.time));
		onSeek(currentTime);
		onJumpToComment(group.commentIds[0]);
	}

	function addMarkerAtPlayhead(label = '') {
		sound.select();
		const newMarker: Marker = {
			id: `marker-${Date.now()}-${trackIdSequence++}`,
			time: roundTimelineTime(currentTime),
			label: normalizeMarkerLabel(label),
			color: '#ef4444'
		};
		commitMarkers(sortMarkers([...markers, newMarker]), 'historyAddMarker');
	}

	function removeMarker(markerId: string) {
		sound.delete();
		commitMarkers(
			markers.filter((marker) => marker.id !== markerId),
			'historyRemoveMarker'
		);
		onDestructiveAction();
	}

	function handleMarkerLabelChange(markerId: string, label: string) {
		commitMarkers(
			markers.map((marker) =>
				marker.id === markerId ? { ...marker, label: normalizeMarkerLabel(label) } : marker
			),
			'historyRenameMarker'
		);
	}

	function deleteSelection() {
		if (selectedMarkerId && !markerRenameId) {
			removeMarker(selectedMarkerId);
			selectedMarkerId = null;
			markerMenuOpen = false;
			return;
		}
		deleteSelectedClips();
	}

	function startMarkerDrag(event: PointerEvent, marker: Marker) {
		if (event.button !== 0) return;
		event.stopPropagation();
		markerMenuOpen = false;
		markerRenameId = null;
		selectedMarkerId = marker.id;
		if (!beginPointerInteraction(event)) return;
		markerDrag = {
			id: marker.id,
			originTime: marker.time,
			originClientX: event.clientX,
			originScrollLeft: scrollContainer?.scrollLeft ?? 0,
			didMove: false
		};
	}

	function moveDraggedMarker(event: PointerEvent) {
		if (!markerDrag) return;
		const deltaX =
			event.clientX -
			markerDrag.originClientX +
			((scrollContainer?.scrollLeft ?? markerDrag.originScrollLeft) - markerDrag.originScrollLeft);
		if (!markerDrag.didMove && Math.abs(deltaX) < 3) return;
		markerDrag.didMove = true;
		const id = markerDrag.id;
		const nextTime = Math.max(0, markerDrag.originTime + deltaX / pixelsPerSecond);
		onMarkersChange(
			markers
				.map((marker) =>
					marker.id === id
						? { ...marker, time: Math.round(nextTime * FRAME_RATE) / FRAME_RATE }
						: marker
				)
				.sort((a, b) => a.time - b.time)
		);
	}

	function startMarkerRename(marker: Marker) {
		markerMenuOpen = false;
		selectedMarkerId = marker.id;
		markerRenameValue = marker.label;
		markerRenameId = marker.id;
		void tick().then(() => {
			const input = scrollContainer?.querySelector<HTMLInputElement>('[data-marker-rename-input]');
			input?.focus();
			input?.select();
		});
	}

	function commitMarkerRename() {
		if (!markerRenameId) return;
		handleMarkerLabelChange(markerRenameId, markerRenameValue.trim());
		markerRenameId = null;
		markerRenameValue = '';
	}

	function cancelMarkerRename() {
		markerRenameId = null;
		markerRenameValue = '';
	}

	function toggleMarkerTask(markerId: string) {
		commitMarkers(
			markers.map((marker) =>
				marker.id === markerId
					? {
							...marker,
							label: marker.label.startsWith('[x] ')
								? marker.label.slice(4)
								: `[x] ${marker.label || 'Task'}`
						}
					: marker
			),
			'historyEdit'
		);
	}

	function startInOutDrag(event: PointerEvent, edge: 'in' | 'out') {
		if (!beginPointerInteraction(event)) return;
		inOutDrag = { edge };
	}

	function handleInOutDragMove(e: PointerEvent) {
		if (!inOutDrag) return;
		const time = getTimeAtClientX(e.clientX);
		if (time === null) return;
		const rounded = roundTimelineTime(time);
		if (inOutDrag.edge === 'in') {
			onInOutPointsChange({
				in: rounded,
				out: inOutPoints.out !== null && rounded >= inOutPoints.out ? null : inOutPoints.out
			});
			return;
		}
		onInOutPointsChange({
			in: inOutPoints.in !== null && rounded <= inOutPoints.in ? null : inOutPoints.in,
			out: rounded
		});
	}

	function handleInOutDragEnd() {
		inOutDrag = null;
	}

	function handleKeyframeLaneClick(e: MouseEvent, clip: Clip) {
		if (trackLockedForClip(clip)) return;
		e.stopPropagation();
		e.preventDefault();
		const time = getTimeAtClientX(e.clientX);
		if (time === null) return;
		const clipTime = Math.max(0, Math.min(clip.duration, time - clip.startTime));
		currentTime = clip.startTime + clipTime;
		onSeek(currentTime);
	}

	function handleKeyframeDotClick(e: MouseEvent, clip: Clip) {
		if (trackLockedForClip(clip)) return;
		e.stopPropagation();
		e.preventDefault();
		addKeyframeForClip(clip);
	}

	function addKeyframeForClip(clip: Clip) {
		if (trackLockedForClip(clip)) return;
		const clipTime = Math.max(0, Math.min(clip.duration, currentTime - clip.startTime));
		sound.select();
		onAddKeyframes(clip.id, [...KEYFRAME_PROPERTIES], clipTime);
	}

	function handleKeyframeControlKeydown(event: KeyboardEvent, action: () => void) {
		if (event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		event.stopPropagation();
		action();
	}

	function getSelectedClipAtPlayhead(): Clip | null {
		const selectedId = selectedClipId ?? selectedClipIds.at(-1);
		if (!selectedId) return null;
		for (const track of tracks) {
			if (track.locked) continue;
			const clip = track.clips.find((candidate) => candidate.id === selectedId);
			if (!clip) continue;
			if (currentTime < clip.startTime || currentTime > clip.startTime + clip.duration) return null;
			return clip;
		}
		return null;
	}

	function addKeyframesAtPlayhead() {
		const clip = getSelectedClipAtPlayhead();
		if (!clip) return;
		const clipTime = currentTime - clip.startTime;
		sound.select();
		onAddKeyframes(clip.id, [...KEYFRAME_PROPERTIES], clipTime);
	}

	function handleKeyframeDiamondClick(e: MouseEvent, clip: Clip, keyframeTime: number) {
		e.stopPropagation();
		e.preventDefault();
		currentTime = clip.startTime + keyframeTime;
		onSeek(currentTime);
	}

	function seekToKeyframe(clip: Clip, keyframeTime: number) {
		currentTime = clip.startTime + keyframeTime;
		onSeek(currentTime);
	}

	function handleKeyframeDiamondDelete(e: MouseEvent, clipId: string, keyframeTime: number) {
		e.stopPropagation();
		e.preventDefault();
		onRemoveKeyframesAtTime(clipId, keyframeTime);
	}

	function trackLockedForClip(clip: Clip): boolean {
		const track = tracks.find((t) => t.clips.some((c) => c.id === clip.id));
		return track?.locked ?? false;
	}

	function matchFrameToSelectedClip() {
		const selectedIds = new Set(getSelectedClipIds());
		const selectedClips = tracks
			.flatMap((track) => track.clips)
			.filter((clip) => selectedIds.has(clip.id))
			.sort((a, b) => Math.abs(currentTime - a.startTime) - Math.abs(currentTime - b.startTime));
		if (selectedClips.length === 0) return;
		sound.seek();
		stopPlayback();
		currentTime = selectedClips[0].startTime;
		onSeek(selectedClips[0].startTime);
	}

	function removeSelectedEffects() {
		const selectedIds = getSelectedClipIds();
		if (selectedIds.length === 0) return;
		const nextTracks = removeEffectsFromClips(tracks, selectedIds);
		if (nextTracks === tracks) return;
		commitTracks(nextTracks, tracks, 'historyEffect');
		onDestructiveAction();
	}

	function removeSelectedTransitions() {
		const selectedIds = getSelectedClipIds();
		if (selectedIds.length === 0) return;
		const nextTracks = removeTransitionFromClips(tracks, selectedIds);
		if (nextTracks === tracks) return;
		commitTracks(nextTracks, tracks, 'historyEffect');
		onDestructiveAction();
	}

	function cutSelectedClips() {
		if (!copySelectedClips()) return;
		deleteSelectedClips();
	}

	function copySelectedClips(): boolean {
		const selectedIds = new Set(getSelectedClipIds());
		if (selectedIds.size === 0) return false;
		const selectedEntries = tracks.flatMap((track) =>
			track.clips
				.filter((clip) => selectedIds.has(clip.id))
				.map((clip) => ({ clip, sourceTrackId: track.id }))
		);
		if (selectedEntries.length === 0) return false;
		const earliestStart = Math.min(...selectedEntries.map((entry) => entry.clip.startTime));
		clipboard = {
			entries: selectedEntries.map((entry) => ({
				clip: { ...entry.clip },
				sourceTrackId: entry.sourceTrackId,
				offset: entry.clip.startTime - earliestStart
			}))
		};
		return true;
	}

	function pasteClips() {
		pasteClipsWithLabel('historyPaste');
	}

	function pasteClipsWithLabel(label: HistoryLabel) {
		if (!clipboard) return;
		const preferredTrackId = findClipTrackId(selectedClipId ?? '') ?? activeTrackId;
		const preferredTrack = tracks.find((track) => track.id === preferredTrackId);
		const additions: Record<string, Clip[]> = Object.create(null);
		const pastedClipIds: string[] = [];

		for (const entry of clipboard.entries) {
			const sourceTrack = tracks.find((track) => track.id === entry.sourceTrackId && !track.locked);
			const targetTrack =
				clipboard.entries.length === 1 && preferredTrack && !preferredTrack.locked
					? preferredTrack
					: (sourceTrack ??
						(preferredTrack && !preferredTrack.locked ? preferredTrack : undefined) ??
						tracks.find((track) => !track.locked));
			if (!targetTrack) continue;

			const newClipId = createClipId();
			const newClip = {
				...entry.clip,
				id: newClipId,
				sourceInstanceId: newClipId,
				keyframes: entry.clip.keyframes?.map((keyframe, index) => ({
					...keyframe,
					id: `${newClipId}-keyframe-${index}`
				})),
				startTime: clampClipStart(currentTime + entry.offset, entry.clip.duration, duration)
			};
			additions[targetTrack.id] = [...(additions[targetTrack.id] ?? []), newClip];
			pastedClipIds.push(newClip.id);
			activeTrackId = targetTrack.id;
		}
		if (pastedClipIds.length === 0) return;

		let baseTracks = tracks;
		if (rippleMode) {
			const totalDuration = getInsertionSpan(additions, currentTime);
			for (const targetId of Object.keys(additions)) {
				const shifted = rippleInsertClips(baseTracks, targetId, currentTime, totalDuration);
				if (shifted !== baseTracks) baseTracks = shifted;
			}
		}

		commitTracks(
			baseTracks.map((track) => ({
				...track,
				clips: [...track.clips, ...(additions[track.id] ?? [])].sort(
					(left, right) => left.startTime - right.startTime
				)
			})),
			tracks,
			label
		);
		setClipSelection(pastedClipIds);
	}

	function duplicateSelectedClips() {
		if (!copySelectedClips()) return;
		pasteClipsWithLabel('historyDuplicate');
	}

	function clearClipboard() {
		clipboard = null;
	}

	function pasteClipboardEntry(entryIndex: number) {
		if (!clipboard) return;
		const entry = clipboard.entries[entryIndex];
		if (!entry) return;
		const preferredTrackId = activeTrackId;
		const targetTrack =
			tracks.find((t) => t.id === preferredTrackId && !t.locked) ?? tracks.find((t) => !t.locked);
		if (!targetTrack) return;
		const newClipId = createClipId();
		const newClip = {
			...entry.clip,
			id: newClipId,
			sourceInstanceId: newClipId,
			colorGrade: cloneColorGradeOrNull(entry.clip.colorGrade),
			keyframes: entry.clip.keyframes?.map((keyframe, index) => ({
				...keyframe,
				id: `${newClipId}-keyframe-${index}`
			})),
			startTime: clampClipStart(currentTime, entry.clip.duration, duration)
		};
		let baseTracks = tracks;
		if (rippleMode) {
			const shifted = rippleInsertClips(tracks, targetTrack.id, currentTime, entry.clip.duration);
			if (shifted !== tracks) baseTracks = shifted;
		}
		commitTracks(
			baseTracks.map((track) =>
				track.id === targetTrack.id
					? { ...track, clips: [...track.clips, newClip].sort((a, b) => a.startTime - b.startTime) }
					: track
			),
			tracks,
			'historyPaste'
		);
		activeTrackId = targetTrack.id;
		setClipSelection([newClipId]);
		sound.drop();
	}

	// shared source for insert/overwrite editing: rebuild the clipboard entries as
	// fresh clips at the playhead, each targeting the active track (single entry)
	// or its original source track (multi-entry), preserving relative offsets
	function buildClipsFromClipboard(insertTime: number): {
		additions: Record<string, Clip[]>;
		pastedClipIds: string[];
	} {
		const additions: Record<string, Clip[]> = Object.create(null);
		const pastedClipIds: string[] = [];
		if (!clipboard || clipboard.entries.length === 0) return { additions, pastedClipIds };
		const preferredTrack =
			tracks.find((track) => track.id === activeTrackId && !track.locked) ??
			tracks.find((track) => !track.locked);
		if (!preferredTrack) return { additions, pastedClipIds };

		for (const entry of clipboard.entries) {
			const sourceTrack = tracks.find((track) => track.id === entry.sourceTrackId && !track.locked);
			const targetTrack =
				clipboard.entries.length === 1 ? preferredTrack : (sourceTrack ?? preferredTrack);
			if (!targetTrack) continue;
			const newClipId = createClipId();
			const newClip = {
				...entry.clip,
				id: newClipId,
				sourceInstanceId: newClipId,
				colorGrade: cloneColorGradeOrNull(entry.clip.colorGrade),
				keyframes: entry.clip.keyframes?.map((keyframe, index) => ({
					...keyframe,
					id: `${newClipId}-keyframe-${index}`
				})),
				startTime: clampClipStart(insertTime + entry.offset, entry.clip.duration, duration)
			};
			additions[targetTrack.id] = [...(additions[targetTrack.id] ?? []), newClip];
			pastedClipIds.push(newClip.id);
			activeTrackId = targetTrack.id;
		}
		return { additions, pastedClipIds };
	}

	// the actual timeline span the inserted clips occupy (end of the last clip
	// minus the playhead). this is the ripple/overwrite amount - the SUM of the
	// durations would double-count linked pairs that span multiple tracks.
	function getInsertionSpan(additions: Record<string, Clip[]>, insertTime: number): number {
		let spanEnd = insertTime;
		for (const clip of Object.values(additions).flat()) {
			spanEnd = Math.max(spanEnd, clip.startTime + clip.duration);
		}
		return Math.max(0, spanEnd - insertTime);
	}

	// split every clip on a track at the given time (razor semantics: sourceStart
	// and keyframes follow the same rules as the razor tool). used by the insert
	// edit so a splice through the middle of a clip produces a clean edge.
	function splitTrackAtTime(baseTracks: Track[], trackId: string, splitTime: number): Track[] {
		let changed = false;
		const nextTracks = baseTracks.map((track) => {
			if (track.id !== trackId || track.locked) return track;
			const nextClips = track.clips.flatMap((clip) => {
				if (splitTime <= clip.startTime || splitTime >= clip.startTime + clip.duration) {
					return [clip];
				}
				changed = true;
				const leftId = createClipId();
				const rightId = createClipId();
				const clipSplitTime = roundToFrame(splitTime - clip.startTime);
				const splitKeyframes = splitClipKeyframes(
					clip,
					clipSplitTime,
					`${leftId}-keyframe`,
					`${rightId}-keyframe`
				);
				const splitSourceTime = roundToFrame(getClipSourceTime(clip, clipSplitTime));
				const leftClip = {
					...clip,
					id: leftId,
					duration: clipSplitTime,
					keyframes: splitKeyframes.left,
					sourceStart: clip.reversed === true ? splitSourceTime : (clip.sourceStart ?? 0)
				};
				const rightClip = {
					...clip,
					id: rightId,
					startTime: splitTime,
					duration: roundToFrame(clip.startTime + clip.duration - splitTime),
					sourceStart:
						clip.frozen === true || clip.reversed === true
							? (clip.sourceStart ?? 0)
							: splitSourceTime,
					keyframes: splitKeyframes.right
				};
				return [leftClip, rightClip];
			});
			return { ...track, clips: nextClips };
		});
		return changed ? nextTracks : baseTracks;
	}

	// Insert edit (,): splice the clipboard into the timeline at the playhead.
	// clips spanning the playhead are split first, then every unlocked track's
	// clips at/after the playhead ripple right by the total inserted duration, so
	// nothing gets covered - a true insert edit.
	function insertClipsAtPlayhead() {
		const { additions, pastedClipIds } = buildClipsFromClipboard(currentTime);
		if (pastedClipIds.length === 0) return;
		const totalDuration = getInsertionSpan(additions, currentTime);
		let baseTracks = tracks;
		// 1) split clips that span the playhead on every unlocked track
		for (const track of tracks) {
			if (track.locked) continue;
			baseTracks = splitTrackAtTime(baseTracks, track.id, currentTime);
		}
		// 2) ripple: shift every clip at/after the playhead right by the insert
		for (const track of tracks) {
			if (track.locked) continue;
			const shifted = rippleInsertClips(baseTracks, track.id, currentTime, totalDuration);
			if (shifted !== baseTracks) baseTracks = shifted;
		}
		commitTracks(
			baseTracks.map((track) => ({
				...track,
				clips: [...track.clips, ...(additions[track.id] ?? [])].sort(
					(left, right) => left.startTime - right.startTime
				)
			})),
			tracks,
			'historyAddClip'
		);
		setClipSelection(pastedClipIds);
		sound.drop();
	}

	// Overwrite edit (.): replace the [playhead, playhead + inserted duration)
	// range on every track that receives a clip - overlapping clips are trimmed,
	// removed or split, and nothing shifts (standard overwrite semantics).
	function overwriteClipsAtPlayhead() {
		const { additions, pastedClipIds } = buildClipsFromClipboard(currentTime);
		if (pastedClipIds.length === 0) return;
		const totalDuration = getInsertionSpan(additions, currentTime);
		let baseTracks = tracks;
		for (const targetId of Object.keys(additions)) {
			baseTracks = overwriteRangeOnTrack(baseTracks, targetId, currentTime, totalDuration);
		}
		commitTracks(
			baseTracks.map((track) => ({
				...track,
				clips: [...track.clips, ...(additions[track.id] ?? [])].sort(
					(left, right) => left.startTime - right.startTime
				)
			})),
			tracks,
			'historyAddClip'
		);
		setClipSelection(pastedClipIds);
		sound.drop();
	}

	// clear the [insertTime, insertTime + insertDuration) range on one track: clips
	// fully inside are removed, clips hanging over an edge are trimmed, and a clip
	// spanning the whole range is split into head + tail pieces. sourceStart and
	// keyframes follow the same rules as the razor tool so the remaining content
	// stays glued to its source position.
	function overwriteRangeOnTrack(
		baseTracks: Track[],
		targetTrackId: string,
		insertTime: number,
		insertDuration: number
	): Track[] {
		if (insertDuration <= 0) return baseTracks;
		const rangeEnd = insertTime + insertDuration;
		let changed = false;
		const nextTracks = baseTracks.map((track) => {
			if (track.id !== targetTrackId || track.locked) return track;
			const nextClips: Clip[] = [];
			for (const clip of track.clips) {
				const clipEnd = clip.startTime + clip.duration;
				if (clipEnd <= insertTime || clip.startTime >= rangeEnd) {
					nextClips.push(clip);
					continue;
				}
				changed = true;
				// fully covered by the range: remove
				if (clip.startTime >= insertTime && clipEnd <= rangeEnd) continue;
				// overlaps only the range start: keep the head
				if (clip.startTime < insertTime && clipEnd <= rangeEnd) {
					const headDuration = roundToFrame(insertTime - clip.startTime);
					nextClips.push({
						...clip,
						duration: headDuration,
						keyframes: trimClipKeyframesEnd(clip, headDuration, `${clip.id}-overwrite-end`)
					});
					continue;
				}
				// overlaps only the range end: keep the tail
				if (clip.startTime >= insertTime && clipEnd > rangeEnd) {
					const newStart = roundToFrame(rangeEnd);
					const splitTime = rangeEnd - clip.startTime;
					nextClips.push({
						...clip,
						startTime: newStart,
						duration: roundToFrame(clipEnd - newStart),
						sourceStart:
							clip.frozen === true || clip.reversed === true
								? (clip.sourceStart ?? 0)
								: getClipSourceTime(clip, splitTime),
						keyframes: trimClipKeyframesStart(clip, splitTime, `${clip.id}-overwrite-start`)
					});
					continue;
				}
				// spans the whole range: split into head + tail
				const leftId = createClipId();
				const rightId = createClipId();
				const splitKeyframes = splitClipKeyframes(
					clip,
					insertTime - clip.startTime,
					`${leftId}-keyframe`,
					`${rightId}-keyframe`
				);
				const headDuration = roundToFrame(insertTime - clip.startTime);
				const tailStart = roundToFrame(rangeEnd);
				nextClips.push({
					...clip,
					id: leftId,
					duration: headDuration,
					keyframes: splitKeyframes.left
				});
				nextClips.push({
					...clip,
					id: rightId,
					startTime: tailStart,
					duration: roundToFrame(clip.startTime + clip.duration - tailStart),
					sourceStart:
						clip.frozen === true || clip.reversed === true
							? (clip.sourceStart ?? 0)
							: getClipSourceTime(clip, rangeEnd - clip.startTime),
					keyframes: splitKeyframes.right
				});
			}
			return { ...track, clips: nextClips };
		});
		return changed ? nextTracks : baseTracks;
	}

	function getClipboardClipType(entry: ClipboardEntry): string {
		if (entry.clip.assetId) return 'media';
		if (entry.clip.textStyle) return 'text';
		if (entry.clip.shapeStyle) return 'shape';
		if (entry.clip.sticker) return 'sticker';
		return 'clip';
	}

	function selectAllClips() {
		setClipSelection(
			tracks.flatMap((track) => (track.locked ? [] : track.clips.map((clip) => clip.id)))
		);
	}

	function updateTimelineViewport() {
		if (!scrollContainer) return;
		timelineViewportLeft = scrollContainer.scrollLeft;
		timelineViewportWidth = scrollContainer.clientWidth;
	}

	function applyMinimapScroll(nextScrollLeft: number) {
		if (!scrollContainer) return;
		const clamped = clampScrollLeft(nextScrollLeft, timelineWidth, timelineViewportWidth);
		scrollContainer.scrollLeft = clamped;
		updateTimelineViewport();
	}

	function handleMinimapPointerDown(event: PointerEvent) {
		if (event.button !== 0 || !scrollContainer || !minimapTrack) return;
		if (minimapWidth <= 0 || minimapTotalDuration <= 0) return;
		event.preventDefault();
		event.stopPropagation();
		const rect = minimapTrack.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const windowRight = Math.max(minimapWindow.right, minimapWindow.left + 2);
		const insideWindow = x >= minimapWindow.left && x <= windowRight;
		let startScrollLeft = scrollContainer.scrollLeft;
		if (!insideWindow) {
			startScrollLeft = minimapClickScrollLeft({
				x,
				minimapWidth,
				totalWidth: timelineWidth,
				viewportWidth: timelineViewportWidth
			});
		}
		minimapDrag = {
			pointerId: event.pointerId,
			startX: x,
			originLeft: rect.left,
			startScrollLeft
		};
		minimapTrack.setPointerCapture(event.pointerId);
		minimapTrack.focus({ preventScroll: true });
		applyMinimapScroll(startScrollLeft);
	}

	function handleMinimapPointerMove(event: PointerEvent) {
		if (!minimapDrag || event.pointerId !== minimapDrag.pointerId) return;
		event.preventDefault();
		event.stopPropagation();
		const x = event.clientX - minimapDrag.originLeft;
		applyMinimapScroll(
			minimapDragScrollLeft({
				startScrollLeft: minimapDrag.startScrollLeft,
				deltaX: x - minimapDrag.startX,
				minimapWidth,
				totalWidth: timelineWidth,
				viewportWidth: timelineViewportWidth
			})
		);
	}

	function handleMinimapPointerUp(event: PointerEvent) {
		if (!minimapDrag || event.pointerId !== minimapDrag.pointerId) return;
		event.stopPropagation();
		minimapDrag = null;
		if (minimapTrack?.hasPointerCapture(event.pointerId)) {
			minimapTrack.releasePointerCapture(event.pointerId);
		}
	}

	function handleMinimapKeydown(event: KeyboardEvent) {
		if (!scrollContainer) return;
		let next: number;
		if (event.key === 'ArrowLeft') {
			next = scrollContainer.scrollLeft - Math.max(1, timelineViewportWidth * 0.1);
		} else if (event.key === 'ArrowRight') {
			next = scrollContainer.scrollLeft + Math.max(1, timelineViewportWidth * 0.1);
		} else if (event.key === 'Home') {
			next = 0;
		} else if (event.key === 'End') {
			next = timelineWidth;
		} else {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		applyMinimapScroll(next);
	}

	// scroll events can fire many times per frame; coalesce them into one layout
	// read per animation frame so zooming and scrolling stay smooth
	function scheduleViewportUpdate() {
		if (viewportFrame !== null) return;
		viewportFrame = requestAnimationFrame(() => {
			viewportFrame = null;
			updateTimelineViewport();
		});
	}

	function syncHeaderScroll() {
		scheduleViewportUpdate();
		if (!scrollContainer || !headerScrollContainer) return;
		if (headerScrollContainer.scrollTop === scrollContainer.scrollTop) return;
		headerScrollContainer.scrollTop = scrollContainer.scrollTop;
	}

	function syncTimelineScroll() {
		if (!scrollContainer || !headerScrollContainer) return;
		if (scrollContainer.scrollTop === headerScrollContainer.scrollTop) return;
		scrollContainer.scrollTop = headerScrollContainer.scrollTop;
	}

	function splitAtPlayheadToolbar() {
		if (getSelectedClipIds().length === 0) return;
		splitClipAtPlayhead();
	}

	// Arrow keys aim at the selected clip edge; with no selection they step the
	// playhead. The readout always shows the edge time as HH:MM:SS:FF.
	function trimByArrow(direction: 1 | -1, frames: number) {
		return () => {
			const selected = getSelectedClipIds();
			const clip = selected.length
				? tracks.flatMap((track) => track.clips).find((c) => c.id === selected[0])
				: undefined;
			if (!clip) {
				stepPlayhead(direction, frames);
				return;
			}
			// nearest edge to the playhead: the side the user is working on
			const startDistance = Math.abs(currentTime - clip.startTime);
			const endDistance = Math.abs(currentTime - (clip.startTime + clip.duration));
			const edge = startDistance <= endDistance ? 'start' : 'end';
			const originalEdge =
				edge === 'start' ? clip.startTime : clip.startTime + clip.duration;
			const nextEdge = roundToFrame(
				Math.max(0, Math.min(duration, originalEdge + (direction * frames) / FRAME_RATE))
			);
			if (nextEdge === originalEdge) {
				showTrimReadout(edge === 'start' ? 'Start' : 'End', originalEdge);
				return;
			}
			const nextTracks = resizeClip(tracks, clip.id, edge, nextEdge, duration);
			if (nextTracks === tracks) return;
			commitTracks(nextTracks, tracks, 'historyTrim');
			currentTime = nextEdge;
			onSeek(nextEdge);
			sound.select();
			showTrimReadout(edge === 'start' ? 'Start' : 'End', nextEdge);
		};
	}

	function togglePlaybackFromKeyboard() {
		togglePlay();
	}

	function showTrimReadout(label: string, time: number) {
		trimReadout = { label: `${label} ${formatTimecode(time)}`, time };
		if (trimReadoutTimer) clearTimeout(trimReadoutTimer);
		trimReadoutTimer = setTimeout(() => {
			trimReadout = null;
			trimReadoutTimer = null;
		}, 2000);
	}

	// Arrow keys step the playhead by one frame, or ten with Shift.
	function stepPlayhead(direction: 1 | -1, frames = 1) {
		const step = frames / FRAME_RATE;
		const next = Math.max(0, Math.min(duration, roundToFrame(currentTime + direction * step)));
		currentTime = next;
		onSeek(next);
		showTrimReadout(direction > 0 ? 'Playhead' : 'Playhead', next);
	}

	// Keyboard nudge moves every selected clip (plus grouped and linked
	// partners) by the same frame delta with snapping off. Rapid presses share
	// one undo step; the pure helper enforces bounds and neighbor gaps for the
	// whole group together.
	function nudgeSelectedClips(direction: -1 | 1, bySecond: boolean) {
		const selectedIds = new Set(expandLinkedSelection(tracks, getSelectedClipIds()));
		if (selectedIds.size === 0) return;
		const groupIds = new Set(
			tracks
				.flatMap((track) => track.clips)
				.filter((clip) => selectedIds.has(clip.id) && clip.groupId)
				.map((clip) => clip.groupId as string)
		);
		if (groupIds.size > 0) {
			for (const track of tracks) {
				for (const clip of track.clips) {
					if (clip.groupId && groupIds.has(clip.groupId)) selectedIds.add(clip.id);
				}
			}
		}
		const clipIds = [...selectedIds];
		const nextTracks = nudgeClips(
			tracks,
			clipIds,
			nudgeStepFrames(direction, bySecond),
			duration
		);
		if (nextTracks === tracks) return;
		const now = performance.now();
		const key = clipIds.slice().sort().join('|');
		const continueBurst = key === nudgeUndoKey && now < nudgeUndoExpires;
		if (!continueBurst) {
			pushUndoSnapshot({ tracks, markers: cloneMarkers() }, 'historyNudge');
			nudgeUndoKey = key;
		}
		nudgeUndoExpires = now + NUDGE_UNDO_COALESCE_MS;
		tracks = nextTracks;
		onTracksChange(nextTracks);
		sound.seek();
	}

	function trackMoveBlockMessage(
		reason: Exclude<ClipTrackMoveBlockReason, 'no-selection'>
	): string {
		switch (reason) {
			case 'no-track-above':
				return t('trackMoveBlockedNoTrackAbove');
			case 'no-track-below':
				return t('trackMoveBlockedNoTrackBelow');
			case 'source-locked':
				return t('trackMoveBlockedSourceLocked');
			case 'target-locked':
				return t('trackMoveBlockedTargetLocked');
			case 'target-incompatible':
				return t('trackMoveBlockedTargetIncompatible');
			case 'target-overlap':
				return t('trackMoveBlockedTargetOverlap');
		}
	}

	function applyTrackMovePlan(moves: ClipTrackMove[]): Track[] {
		const moveByClipId = new Map(moves.map((move) => [move.clipId, move]));
		const movingClips = new Map<string, Clip>();
		for (const track of tracks) {
			for (const clip of track.clips) {
				if (moveByClipId.has(clip.id)) movingClips.set(clip.id, clip);
			}
		}
		return tracks.map((track) => {
			const incoming = moves
				.filter((move) => move.toTrackId === track.id)
				.flatMap((move) => {
					const clip = movingClips.get(move.clipId);
					return clip ? [{ ...clip, startTime: move.startTime }] : [];
				});
			const remaining = track.clips.filter((clip) => !moveByClipId.has(clip.id));
			if (incoming.length === 0 && remaining.length === track.clips.length) return track;
			const clips =
				incoming.length > 0
					? [...remaining, ...incoming].sort((left, right) => left.startTime - right.startTime)
					: remaining;
			return { ...track, clips };
		});
	}

	// Alt+Up/Down moves the selected clips (plus linked and grouped partners)
	// to the adjacent track at the same time. The whole group is blocked with a
	// notice when any target is missing, locked, occupied or the wrong type.
	function moveSelectedClipsToTrack(direction: -1 | 1) {
		const clipIds = getSelectedClipIds();
		if (clipIds.length === 0) return;
		const plan = planClipTrackMove(tracks, clipIds, direction);
		if (!plan.ok) {
			if (plan.reason !== 'no-selection') onNotice(trackMoveBlockMessage(plan.reason));
			return;
		}
		const nextTracks = applyTrackMovePlan(plan.moves);
		if (nextTracks === tracks) return;
		const now = performance.now();
		const key = `track:${direction}:${[...new Set(plan.moves.map((move) => move.clipId))]
			.sort()
			.join('|')}`;
		const continueBurst = key === nudgeUndoKey && now < nudgeUndoExpires;
		if (!continueBurst) {
			pushUndoSnapshot({ tracks, markers: cloneMarkers() }, 'historyMoveClip');
			nudgeUndoKey = key;
		}
		nudgeUndoExpires = now + NUDGE_UNDO_COALESCE_MS;
		tracks = nextTracks;
		onTracksChange(nextTracks);
		sound.seek();
	}

	$effect(() => {
		const worker = new Worker(
			new URL('../../lib/editor/timelineThumbnailQueue.worker.ts', import.meta.url),
			{ type: 'module' }
		);
		thumbnailWorker = worker;
		worker.onmessage = async ({ data }: MessageEvent<ThumbnailJob>) => {
			try {
				await renderThumbnail(data);
			} catch {
				// Timeline thumbnails are best-effort and must never block editing.
			} finally {
				thumbnailJobIds.delete(data.id);
				activeThumbnailJob = null;
				dispatchThumbnailJob();
			}
		};
		queueFilmstripFrames();
		return () => {
			worker.terminate();
			if (thumbnailWorker === worker) thumbnailWorker = null;
		};
	});

	onDestroy(() => {
		stopPlayback();
		timelineRenderer?.dispose();
	});
</script>

<svelte:window
	onpointermove={handlePointerMove}
	onpointerup={(event) => handlePointerEnd(event)}
	onpointercancel={(event) => handlePointerEnd(event)}
	onblur={handleWindowBlurReset}
	onkeydown={handleWindowKeydown}
	onkeyup={(event) => handleModifierKey(event, false)}
/>

<div
	data-timeline-root
	data-guide-target="timeline"
	use:useShortcuts={timelineShortcuts}
	class="flex h-44 shrink-0 flex-col overflow-hidden rounded-t-xl border-t border-border bg-timeline-surface select-none md:h-56"
>
	<!-- Timeline toolbar -->
	<div class="flex h-9 shrink-0 items-center border-b border-border bg-timeline-surface">
		<div
			class="no-scrollbar flex h-9 min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-2"
		>
			<!-- playback group -->
		<div class="flex shrink-0 items-center gap-0.5">
			<Tooltip.Provider delayDuration={400}>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class={timelineIconButtonClass}
								onclick={skipBack}
								aria-label="Skip to start"
							>
								<Icon icon="SkipBack" class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>Skip to start ({shortcutLabel('start')})</Tooltip.Content>
				</Tooltip.Root>
			</Tooltip.Provider>
			<Tooltip.Provider delayDuration={400}>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class={timelineIconButtonClass}
								onclick={undoTimeline}
								disabled={undoHistory.length === 0}
								aria-label={t('undo')}
							>
								<Icon icon="Undo" class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>Undo ({shortcutLabel('undo')})</Tooltip.Content>
				</Tooltip.Root>
			</Tooltip.Provider>
			<Tooltip.Provider delayDuration={400}>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class={timelineIconButtonClass}
								onclick={redoTimeline}
								disabled={redoHistory.length === 0}
								aria-label={t('redo')}
							>
								<Icon icon="Redo2" class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>Redo ({shortcutLabel('redo')})</Tooltip.Content>
				</Tooltip.Root>
			</Tooltip.Provider>
			<Popover.Root bind:open={historyPanelOpen}>
				<Popover.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={cn(timelineIconButtonClass, historyPanelOpen && timelineActiveButtonClass)}
							aria-label={t('historyPanel')}
							title={t('historyPanel')}
							data-history-toggle
						>
							<Icon icon="History" class="size-4" />
						</Button>
					{/snippet}
				</Popover.Trigger>
				<Popover.Content
					align="start"
					side="top"
					sideOffset={6}
					class="w-64 gap-0 overflow-hidden border border-border bg-popover p-0 shadow-lg"
					onInteractOutside={(event) => event.preventDefault()}
				>
					<div
						class="flex h-9 shrink-0 items-center justify-between border-b border-border px-3"
						data-history-header
					>
						<span class="text-[13px] font-medium text-foreground">{t('historyPanel')}</span>
						<div class="flex items-center gap-0.5">
							<span class="px-1 font-mono text-xs text-muted-foreground tabular-nums">
								{historyView.activeIndex}/{historyView.totalSteps}
							</span>
							<button
								type="button"
								class="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
								aria-label={t('closeHistoryPanel')}
								data-history-close
								onclick={() => (historyPanelOpen = false)}
							>
								<Icon icon="X" class="size-4" />
							</button>
						</div>
					</div>

					{#if historyView.applied.length === 0 && historyView.redoable.length === 0}
						<div
							class="flex min-h-24 items-center justify-center px-4 py-4 text-center"
							data-history-empty
						>
							<p class="text-xs leading-relaxed text-muted-foreground">
								{t('historyEmptyHint')}
							</p>
						</div>
					{:else}
						<div class="max-h-80 overflow-y-auto py-1" data-history-list>
							<div class="px-3 pt-1 pb-1 text-xs font-medium text-muted-foreground">
								{t('historyApplied')}
							</div>
							{#if historyView.applied.length === 0}
								<div
									class="flex items-center gap-2 bg-wash px-3 py-1.5 text-xs text-foreground"
									data-history-initial
									aria-current="step"
								>
									<span class="size-1.5 shrink-0 rounded-full bg-primary"></span>
									<span class="min-w-0 flex-1 truncate">{t('historyInitialState')}</span>
									<span class="shrink-0 text-xs text-muted-foreground">
										{t('historyCurrent')}
									</span>
								</div>
							{:else}
								{#each historyView.applied as step, index (index)}
									<button
										type="button"
										class={cn(
											'flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors',
											step.current
												? 'bg-wash text-foreground'
												: 'text-muted-foreground hover:bg-accent hover:text-foreground'
										)}
										data-history-row="applied"
										data-history-index={index}
										data-history-label={t(step.label)}
										data-history-current={step.current ? 'true' : undefined}
										aria-current={step.current ? 'step' : undefined}
										onclick={() => jumpToHistoryStep('applied', index)}
									>
										<span
											class={cn(
												'size-1.5 shrink-0 rounded-full',
												step.current ? 'bg-primary' : 'bg-muted-foreground/40'
											)}
										></span>
										<span class="min-w-0 flex-1 truncate">{t(step.label)}</span>
										{#if step.current}
											<span class="shrink-0 text-xs text-muted-foreground">
												{t('historyCurrent')}
											</span>
										{/if}
									</button>
								{/each}
							{/if}
							{#if historyView.redoable.length > 0}
								<div
									class="mt-1 border-t border-border px-3 pt-1.5 pb-1 text-xs font-medium text-muted-foreground"
								>
									{t('historyRedoable')}
								</div>
								{#each historyView.redoable as step, index (index)}
									<button
										type="button"
										class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-muted-foreground/60 transition-colors hover:bg-accent hover:text-muted-foreground"
										data-history-row="redoable"
										data-history-index={index}
										data-history-label={t(step.label)}
										onclick={() => jumpToHistoryStep('redoable', index)}
									>
										<Icon icon="Redo2" class="size-3 shrink-0" />
										<span class="min-w-0 flex-1 truncate">{t(step.label)}</span>
									</button>
								{/each}
							{/if}
						</div>
					{/if}
				</Popover.Content>
			</Popover.Root>
			<Tooltip.Provider delayDuration={400}>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class={timelineIconButtonClass}
								onclick={togglePlay}
								aria-label={isPlaying ? t('pausePlayback') : t('playPlayback')}
							>
								{#if isPlaying}
									<Icon icon="Pause" class="size-4" />
								{:else}
									<Icon icon="Play" class="size-4" />
								{/if}
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content
						>{isPlaying ? 'Pause' : 'Play'} ({shortcutLabel('play')})</Tooltip.Content
					>
				</Tooltip.Root>
			</Tooltip.Provider>
			<Tooltip.Provider delayDuration={400}>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class={timelineIconButtonClass}
								onclick={() => jumpToCut('previous')}
								aria-label={t('goToPreviousCut')}
								data-cut-nav="previous"
							>
								<Icon icon="ArrowLeftToLine" class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>{t('goToPreviousCut')} ({shortcutLabel('previous-cut')})</Tooltip.Content>
				</Tooltip.Root>
			</Tooltip.Provider>
			<Tooltip.Provider delayDuration={400}>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class={timelineIconButtonClass}
								onclick={stepBackward}
								aria-label={t('previousFrame')}
							>
								<Icon icon="ChevronLeft" class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>Previous frame ({shortcutLabel('step-back')})</Tooltip.Content>
				</Tooltip.Root>
			</Tooltip.Provider>
			<Tooltip.Provider delayDuration={400}>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class={timelineIconButtonClass}
								onclick={stepForward}
								aria-label={t('nextFrame')}
							>
								<Icon icon="ChevronRight" class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>Next frame ({shortcutLabel('step-forward')})</Tooltip.Content>
				</Tooltip.Root>
			</Tooltip.Provider>
			<Tooltip.Provider delayDuration={400}>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class={timelineIconButtonClass}
								onclick={() => jumpToCut('next')}
								aria-label={t('goToNextCut')}
								data-cut-nav="next"
							>
								<Icon icon="ArrowRightToLine" class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>{t('goToNextCut')} ({shortcutLabel('next-cut')})</Tooltip.Content>
				</Tooltip.Root>
			</Tooltip.Provider>
			<Tooltip.Provider delayDuration={400}>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class={timelineIconButtonClass}
								onclick={skipForward}
								aria-label={t('goToTimelineEnd')}
							>
								<Icon icon="SkipForward" class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>Skip to end ({shortcutLabel('end')})</Tooltip.Content>
				</Tooltip.Root>
			</Tooltip.Provider>
		</div>

		<div class="h-4 w-px shrink-0 bg-border"></div>

		<!-- time display -->
		<span
			class="min-w-[76px] shrink-0 px-1 font-mono text-xs font-medium text-muted-foreground tabular-nums"
		>
			{currentTimeDisplay}
		</span>

		<div class="h-4 w-px shrink-0 bg-border"></div>

		<!-- edit tools -->
		<Tooltip.Provider delayDuration={400}>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={timelineIconButtonClass}
							onclick={splitAtPlayheadToolbar}
							disabled={!selectedClipsCanSplit}
							aria-label={t('splitAtPlayhead')}
						>
							<Icon icon="Scissors" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>Split at playhead ({shortcutLabel('split')})</Tooltip.Content>
			</Tooltip.Root>
		</Tooltip.Provider>
		<Tooltip.Provider delayDuration={400}>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={timelineIconButtonClass}
							onclick={splitClipsAtMarkers}
							disabled={!clipsCanSplitAtMarkers}
							aria-label={t('splitAtMarkers')}
							data-split-at-markers
						>
							<Icon icon="Slice" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>
					{t('splitAtMarkers')} ({shortcutLabel('split-at-markers')})
				</Tooltip.Content>
			</Tooltip.Root>
		</Tooltip.Provider>
		<Tooltip.Provider delayDuration={400}>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={cn(timelineIconButtonClass, snapEnabled && timelineActiveButtonClass)}
							onclick={() => (snapEnabled = !snapEnabled)}
							aria-label={t('snapToEdges')}
							aria-pressed={snapEnabled}
						>
							<Icon icon="Magnet" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>Snap ({snapEnabled ? 'on' : 'off'}) - hold Alt to drag freely</Tooltip.Content>
			</Tooltip.Root>
		</Tooltip.Provider>
		<Tooltip.Provider delayDuration={400}>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={timelineIconButtonClass}
							onclick={rippleDeleteSelectedClips}
							disabled={selectedClipIds.length === 0}
							aria-label={t('rippleDelete')}
						>
							<Icon icon="ArrowLeftRight" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>Ripple delete ({shortcutLabel('ripple-delete')})</Tooltip.Content>
			</Tooltip.Root>
		</Tooltip.Provider>
		<Tooltip.Provider delayDuration={400}>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={timelineIconButtonClass}
							onclick={deleteSelectedClips}
							disabled={selectedClipIds.length === 0}
							aria-label={t('deleteClip')}
						>
							<Icon icon="Trash2" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>Delete, leaves a gap ({shortcutLabel('delete')})</Tooltip.Content>
			</Tooltip.Root>
		</Tooltip.Provider>
		<Tooltip.Provider delayDuration={400}>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={cn(timelineIconButtonClass, 'max-md:hidden')}
							onclick={freezeSelectedClipsAtPlayhead}
							disabled={!selectedClipsCanFreeze}
							aria-label={t('freezeFrame')}
						>
							<Icon icon="Snowflake" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>Freeze frame ({shortcutLabel('freeze')})</Tooltip.Content>
			</Tooltip.Root>
		</Tooltip.Provider>
		<Tooltip.Provider delayDuration={400}>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={cn(timelineIconButtonClass, 'max-md:hidden')}
							onclick={wrapSelectedClipsInSequence}
							disabled={selectedClipIds.length < 2}
							aria-label={t('nestSequence')}
						>
							<Icon icon="Layers" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{t('nestSequence')}</Tooltip.Content>
			</Tooltip.Root>
		</Tooltip.Provider>
		<Tooltip.Provider delayDuration={400}>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={cn(timelineIconButtonClass, 'max-md:hidden')}
							onclick={toggleSelectedClipsReversed}
							disabled={!selectedClipsCanReverse}
							aria-label={t('reverseClip')}
						>
							<Icon icon="FlipHorizontal2" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>Reverse clip ({shortcutLabel('reverse')})</Tooltip.Content>
			</Tooltip.Root>
		</Tooltip.Provider>
		<Tooltip.Provider delayDuration={400}>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={timelineIconButtonClass}
							onclick={() => {
								sound.select();
								onAddTitle();
							}}
							aria-label={t('addText')}
						>
							<Icon icon="Type" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{t('addText')}</Tooltip.Content>
			</Tooltip.Root>
		</Tooltip.Provider>
		<Popover.Root>
			<Popover.Trigger>
				{#snippet child({ props })}
					<Button
						{...props}
						variant="ghost"
						size="icon-xs"
						class={timelineIconButtonClass}
						aria-label={t('addShape')}
						title={t('addShape')}
					>
						<Icon icon="Square" class="size-4" />
					</Button>
				{/snippet}
			</Popover.Trigger>
			<Popover.Content align="start" side="top" sideOffset={6} class="w-40 p-1">
				<div class="flex flex-col gap-0.5">
					<span
						class="px-2 pt-1 pb-1 text-xs font-medium text-muted-foreground"
					>
						{t('shape')}
					</span>
					{#each SHAPE_KINDS as shape (shape.kind)}
						<button
							type="button"
							class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-secondary/60"
							onclick={() => {
								sound.select();
								onAddShape(shape.kind);
							}}
							data-add-shape={shape.kind}
						>
							{#if shape.kind === 'rectangle'}
								<Icon icon="Square" class="size-3.5 text-muted-foreground" />
							{:else if shape.kind === 'ellipse'}
								<Icon icon="Circle" class="size-3.5 text-muted-foreground" />
							{:else if shape.kind === 'line'}
								<Icon icon="Minus" class="size-3.5 text-muted-foreground" />
							{:else}
								<Icon icon="ArrowRight" class="size-3.5 text-muted-foreground" />
							{/if}
							{shape.label}
						</button>
					{/each}
				</div>
			</Popover.Content>
		</Popover.Root>
		<Tooltip.Provider delayDuration={400}>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={cn(timelineIconButtonClass, 'max-md:hidden')}
							onclick={addTrack}
							aria-label={t('addTrack2')}
						>
							<Icon icon="ListPlus" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{t('addTrack2')}</Tooltip.Content>
			</Tooltip.Root>
		</Tooltip.Provider>
		<Tooltip.Provider delayDuration={400}>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={cn(
								timelineIconButtonClass,
								'max-md:hidden',
								clipboardPanelOpen && clipboard && timelineActiveButtonClass
							)}
							onclick={() => (clipboardPanelOpen = !clipboardPanelOpen)}
							disabled={!clipboard}
							aria-label={`Clipboard (${clipboard?.entries.length ?? 0})`}
						>
							<Icon icon="ClipboardPaste" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>Clipboard ({clipboard?.entries.length ?? 0})</Tooltip.Content>
			</Tooltip.Root>
		</Tooltip.Provider>

		</div>

		<!-- zoom group -->
		<div class="mr-1.5 flex shrink-0 items-center gap-0.5 sm:mr-2.5">
			<Tooltip.Provider delayDuration={400}>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class={timelineIconButtonClass}
								onclick={zoomOut}
								aria-label={t('zoomOutTimeline')}
							>
								<Icon icon="Minus" class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>Zoom out ({shortcutLabel('zoom-out')})</Tooltip.Content>
				</Tooltip.Root>
			</Tooltip.Provider>
			<span
				class="hidden h-7 min-w-8 cursor-default rounded-md text-center text-xs font-medium text-muted-foreground tabular-nums hover:bg-accent hover:text-foreground sm:inline-block"
			>
				{Math.round(zoom)}%
			</span>
			<Tooltip.Provider delayDuration={400}>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class={timelineIconButtonClass}
								onclick={zoomIn}
								aria-label={t('zoomInTimeline')}
							>
								<Icon icon="Plus" class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>Zoom in ({shortcutLabel('zoom-in')})</Tooltip.Content>
				</Tooltip.Root>
			</Tooltip.Provider>
			<Tooltip.Provider delayDuration={400}>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="xs"
								class="h-7 shrink-0 gap-1 rounded-md px-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
								onclick={cycleRulerDisplayMode}
								aria-label={t('cycleRulerDisplayMode', { mode: rulerModeLabel })}
								data-ruler-mode-toggle
								data-ruler-mode={rulerDisplayMode}
							>
								<Icon icon={rulerModeIcon} class="size-4" />
								<span class="hidden sm:inline">{rulerModeLabel}</span>
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>
						{t('cycleRulerDisplayMode', { mode: rulerModeLabel })}
					</Tooltip.Content>
				</Tooltip.Root>
			</Tooltip.Provider>
			<Tooltip.Provider delayDuration={400}>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="xs"
								class="h-7 shrink-0 gap-1 rounded-md px-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
								onclick={fitTimelineToWindow}
								aria-label={fitTimelineLabel}
								data-fit-timeline
							>
								<Icon icon="Maximize" class="size-4" />
								<span class="hidden sm:inline">{t('fit')}</span>
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>
						{fitTimelineLabel} ({shortcutLabel('fit-timeline')})
					</Tooltip.Content>
				</Tooltip.Root>
			</Tooltip.Provider>
			<Tooltip.Provider delayDuration={400}>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class={timelineIconButtonClass}
								onclick={zoomToSelection}
								disabled={selectedClipIds.length === 0}
								aria-label={t('zoomToSelection')}
								data-zoom-to-selection
							>
								<Icon icon="Scan" class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>{t('zoomToSelection')}</Tooltip.Content>
				</Tooltip.Root>
			</Tooltip.Provider>
		</div>
		<ContextHelp topic="timeline" align="end" class="mr-2 shrink-0" />
	</div>

	<!-- Clipboard panel -->
	{#if markers.length > 0}
		<div
			class="flex h-9 shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border bg-timeline-ruler px-2.5"
		>
			<span class="shrink-0 text-xs font-medium text-muted-foreground">{t('markers')}</span>
			{#each markers as marker (marker.id)}
				<button
					class={cn(
						'flex h-6 shrink-0 items-center gap-1 rounded-md border border-border bg-card px-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
						marker.label.startsWith('[x] ') && 'opacity-60'
					)}
					onclick={() => seekToMarker(marker)}
					title={t('goToTime', { time: formatTime(marker.time) })}
				>
					<Icon icon="MapPin" class="size-3.5 text-primary" />
					<span class="font-mono tabular-nums">{formatTime(marker.time)}</span>
					<span class="max-w-32 truncate">{marker.label.replace(/^\[x\] /, '') || 'Task'}</span>
				</button>
				<button
					class="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
					onclick={() => toggleMarkerTask(marker.id)}
					aria-label={t('toggleMarkerTask')}
					title={t('toggleTask')}
				>
					{marker.label.startsWith('[x] ') ? '✓' : '○'}
				</button>
				<button
					class="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
					onclick={() => removeMarker(marker.id)}
					aria-label={t('deleteMarker')}
					title={t('deleteMarker')}
				>
					<Icon icon="Trash" class="size-3.5" />
				</button>
			{/each}
		</div>
	{/if}

	{#if clipboardPanelOpen && clipboard}
		<div
			class="flex max-h-24 shrink-0 flex-col gap-1.5 overflow-y-auto border-b border-border bg-timeline-ruler px-2.5 py-2"
		>
			<div class="flex items-center justify-between">
				<span class="text-xs font-medium text-foreground"
					>Clipboard - {clipboard.entries.length} item{clipboard.entries.length > 1
						? 's'
						: ''}</span
				>
				<div class="flex items-center gap-1">
					<Button
						variant="ghost"
						size="icon-xs"
						class="size-5"
						onclick={pasteClips}
						aria-label={t('pasteAll')}
						title={t('pasteAllAtPlayhead')}
					>
						<Icon icon="ClipboardPaste" class="size-3.5" />
					</Button>
					<Button
						variant="ghost"
						size="sm"
						class="h-5 px-1.5 text-xs text-muted-foreground hover:text-foreground"
						onclick={insertClipsAtPlayhead}
						title={t('insertAtPlayheadRipplesAllUnlockedTracks')}
					>
						{t('insert')}
					</Button>
					<Button
						variant="ghost"
						size="sm"
						class="h-5 px-1.5 text-xs text-muted-foreground hover:text-foreground"
						onclick={overwriteClipsAtPlayhead}
						title={t('overwriteAtPlayheadReplacesTheRangeNoShi')}
					>
						{t('overwrite')}
					</Button>
					<Button
						variant="ghost"
						size="icon-xs"
						class="size-5"
						onclick={clearClipboard}
						aria-label={t('clearClipboard')}
					>
						<Icon icon="Trash2" class="size-3.5" />
					</Button>
				</div>
			</div>
			<div class="flex flex-wrap gap-1.5">
				{#each clipboard.entries as entry, i (i)}
					<button
						class="flex items-center gap-1.5 rounded-sm bg-secondary px-2 py-1 text-left text-xs transition-colors hover:bg-secondary/70"
						onclick={() => pasteClipboardEntry(i)}
						title={t('clickToInsertAtPlayhead')}
					>
						<span class="size-1.5 rounded-full bg-blue-500 text-primary"></span>
						<span class="max-w-[120px] truncate font-medium text-foreground">{entry.clip.name}</span
						>
						<span class="text-muted-foreground tabular-nums">{getClipboardClipType(entry)}</span>
						<span class="text-muted-foreground tabular-nums">{entry.clip.duration.toFixed(1)}s</span
						>
					</button>
				{/each}
			</div>
		</div>
	{/if}

	<!-- Minimap overview -->
	{#if minimapHasContent}
		<div
			class="flex shrink-0 border-b border-border bg-timeline-surface"
			style="height: {MINIMAP_HEIGHT}px"
			data-timeline-minimap-row
		>
			<div
				class="flex shrink-0 items-center border-r border-border px-2.5 text-[10px] font-medium tracking-wide text-muted-foreground uppercase"
				style="width: min({HEADER_WIDTH}px, 30vw)"
			>
				<span class="truncate">{t('timelineMinimap')}</span>
			</div>
			<div class="min-w-0 flex-1" style="padding: {MINIMAP_PADDING_PX}px 6px">
				<div
					bind:this={minimapTrack}
					role="scrollbar"
					tabindex="0"
					aria-label={t('timelineMinimapAriaLabel')}
					aria-orientation="horizontal"
					aria-controls="timeline-scroll"
					aria-valuemin={0}
					aria-valuemax={Math.max(0, Math.round(timelineWidth - timelineViewportWidth))}
					aria-valuenow={Math.max(0, Math.round(timelineViewportLeft))}
					title={t('timelineMinimapAriaLabel')}
					data-timeline-minimap
					data-minimap-width={minimapWidth}
					class={cn(
						'relative h-full w-full touch-none overflow-hidden rounded-[3px] bg-timeline-ruler shadow-[inset_0_0_0_1px_var(--border)] outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
						minimapDrag ? 'cursor-grabbing' : 'cursor-pointer'
					)}
					onpointerdown={handleMinimapPointerDown}
					onpointermove={handleMinimapPointerMove}
					onpointerup={handleMinimapPointerUp}
					onpointercancel={handleMinimapPointerUp}
					onkeydown={handleMinimapKeydown}
				>
					{#each minimapBlocks as block (block.clipId)}
						<div
							class="pointer-events-none absolute rounded-[1px]"
							data-minimap-clip={block.clipId}
							data-minimap-track={block.trackIndex}
							style="left: {block.left}px; width: {Math.max(1, block.width)}px; top: {block.lane * (minimapLaneHeight + MINIMAP_LANE_GAP_PX)}px; height: {minimapLaneHeight}px; background-color: {block.color};"
						></div>
					{/each}
					{#each minimapMarkers as marker (marker.id)}
						<div
							class="pointer-events-none absolute inset-y-0 z-20 w-px bg-amber-500/80"
							data-minimap-marker={marker.id}
							style="left: {marker.x}px"
						></div>
					{/each}
					{#if minimapWindow.width > 0}
						<!-- svelte-ignore a11y_no_static_element_interactions -->
						<div
							class={cn(
								'absolute inset-y-0 z-30 rounded-[3px] border border-primary/80 bg-primary/15',
								minimapDrag ? 'cursor-grabbing' : 'cursor-grab'
							)}
							data-minimap-window
							data-minimap-window-left={minimapWindow.left}
							data-minimap-window-width={minimapWindow.width}
							style="left: {minimapWindow.left}px; width: {Math.max(2, minimapWindow.width)}px"
							onpointerdown={handleMinimapPointerDown}
						></div>
					{/if}
					<div
						class="pointer-events-none absolute inset-y-0 z-40 w-px bg-primary"
						data-minimap-playhead
						style="left: {minimapPlayheadX}px"
					></div>
				</div>
			</div>
		</div>
	{/if}

	<!-- Timeline body -->
	<ContextMenu.Root bind:open={clipContextMenuOpen}>
		<ContextMenu.Trigger>
			{#snippet child({ props })}
				<div {...props} class="relative flex min-h-0 flex-1">
					<!-- Track headers (fixed, scrolls vertically only) -->
					<div
						class="min-h-0 shrink-0 overflow-x-hidden overflow-y-auto border-r border-border bg-timeline-surface"
						style="width: min({HEADER_WIDTH}px, 30vw)"
						bind:this={headerScrollContainer}
						onscroll={syncTimelineScroll}
					>
						<!-- Ruler spacer -->
						<div
							class="sticky top-0 z-10 border-b border-border bg-timeline-ruler"
							style="height: {RULER_HEIGHT}px"
						></div>
						{#each tracks as track, trackIndex (track.id)}
							<ContextMenu.Root>
								<ContextMenu.Trigger
									oncontextmenu={() => handleTrackHeaderContextMenu(track)}
									class="contents"
								>
									<div
										class={cn(
											'group flex items-center gap-0.5 border-b border-border px-1 transition-colors hover:bg-accent/60',
											track.hidden && 'bg-muted/40'
										)}
										style="height: {TRACK_HEIGHT}px"
									>
										{#if editingTrackId === track.id}
											<input
												type="text"
												bind:value={trackNameDraft}
												onblur={finishEditingTrack}
												onkeydown={handleTrackNameKeydown}
												maxlength="80"
												class="h-6 min-w-0 flex-1 rounded-md border border-ring bg-background px-1.5 text-xs outline-none"
											/>
										{:else}
											<div
												class={cn(
													'size-2 shrink-0 rounded-full',
													(TRACK_COLORS[track.color] ?? TRACK_COLORS.blue).dot
												)}
											></div>
											<button
												class={cn(
													'min-w-0 flex-1 truncate text-left text-xs font-medium text-foreground hover:underline',
													track.hidden && 'opacity-55'
												)}
												ondblclick={() => startEditingTrack(track)}
												title={t('rightClickOrDoubleClickToRename')}
											>
												{track.name}
											</button>
										{/if}
										{#if track.type === 'adjustment'}
											<span
												class="shrink-0 rounded-sm bg-wash px-1 py-px text-[10px] font-medium tracking-wide text-primary uppercase"
												title={t('adjustmentLayerAppliesEffectsAndGradingT')}
											>
												{t('adj')}
											</span>
										{/if}
										<div class="flex shrink-0 flex-col">
											<button
												type="button"
												class={cn(trackIconButtonClass, 'leading-none disabled:cursor-not-allowed')}
												disabled={trackIndex === 0}
												aria-label={t('moveTrackUp')}
												title={t('moveTrackUp')}
												data-track-move-up={track.id}
												onclick={(event) => {
													event.stopPropagation();
													moveTrackById(track.id, -1);
												}}
											>
												<Icon icon="ChevronUp" class="size-3" />
											</button>
											<button
												type="button"
												class={cn(trackIconButtonClass, 'leading-none disabled:cursor-not-allowed')}
												disabled={trackIndex === tracks.length - 1}
												aria-label={t('moveTrackDown')}
												title={t('moveTrackDown')}
												data-track-move-down={track.id}
												onclick={(event) => {
													event.stopPropagation();
													moveTrackById(track.id, 1);
												}}
											>
												<Icon icon="ChevronDown" class="size-3" />
											</button>
										</div>
										{#if isVisualTrack(track)}
											<Tooltip.Provider delayDuration={400}>
												<Tooltip.Root>
													<Tooltip.Trigger>
														{#snippet child({ props })}
															<button
																{...props}
																type="button"
																class={cn(trackIconButtonClass, track.hidden && trackActiveButtonClass)}
																aria-pressed={track.hidden === true}
																aria-label={track.hidden ? t('showTrack') : t('hideTrack')}
																data-track-visibility={track.id}
																onclick={() => toggleTrackVisibilityById(track.id)}
															>
																{#if track.hidden}
																	<Icon icon="EyeOff" class="size-3.5" />
																{:else}
																	<Icon icon="Eye" class="size-3.5" />
																{/if}
															</button>
														{/snippet}
													</Tooltip.Trigger>
													<Tooltip.Content side="right" sideOffset={4}>
														{track.hidden ? t('showTrack') : t('hideTrack')}
													</Tooltip.Content>
												</Tooltip.Root>
											</Tooltip.Provider>
										{/if}
										<Tooltip.Provider delayDuration={400}>
											<Tooltip.Root>
												<Tooltip.Trigger>
													{#snippet child({ props })}
														<button
															{...props}
															class={cn(trackIconButtonClass, track.muted && trackActiveButtonClass)}
															aria-pressed={track.muted === true}
															data-track-mute={track.id}
															onclick={() => toggleMute(track.id)}
														>
															{#if track.muted}
																<Icon icon="VolumeX" class="size-3.5" />
															{:else}
																<Icon icon="Volume2" class="size-3.5" />
															{/if}
														</button>
													{/snippet}
												</Tooltip.Trigger>
												<Tooltip.Content side="right" sideOffset={4}>
													{track.muted ? 'Unmute' : 'Mute'}
												</Tooltip.Content>
											</Tooltip.Root>
										</Tooltip.Provider>
										{#if track.type === 'audio'}
											<Tooltip.Provider delayDuration={400}>
												<Tooltip.Root>
													<Tooltip.Trigger>
														{#snippet child({ props })}
															<button
																{...props}
																class={cn(
																	trackIconButtonClass,
																	'text-[11px] font-semibold',
																	track.solo && trackActiveButtonClass
																)}
																aria-pressed={track.solo === true}
																aria-label={track.solo ? 'Unsolo' : 'Solo'}
																data-track-solo={track.id}
																onclick={() => toggleSolo(track.id)}
															>
																S
															</button>
														{/snippet}
													</Tooltip.Trigger>
													<Tooltip.Content side="right" sideOffset={4}>
														{track.solo ? 'Unsolo' : 'Solo'}
													</Tooltip.Content>
												</Tooltip.Root>
											</Tooltip.Provider>
										{/if}
										<Tooltip.Provider delayDuration={400}>
											<Tooltip.Root>
												<Tooltip.Trigger>
													{#snippet child({ props })}
														<button
															{...props}
															class={cn(trackIconButtonClass, track.locked && trackActiveButtonClass)}
															aria-pressed={track.locked === true}
															aria-label={track.locked ? 'Unlock' : 'Lock'}
															onclick={() => toggleLock(track.id)}
														>
															{#if track.locked}
																<Icon icon="Lock" class="size-3.5" />
															{:else}
																<Icon icon="Unlock" class="size-3.5" />
															{/if}
														</button>
													{/snippet}
												</Tooltip.Trigger>
												<Tooltip.Content side="right" sideOffset={4}>
													{track.locked ? 'Unlock' : 'Lock'}
												</Tooltip.Content>
											</Tooltip.Root>
										</Tooltip.Provider>
									</div>
								</ContextMenu.Trigger>
								<ContextMenu.Content>
									<ContextMenu.Item
										onclick={() => startEditingTrack(track)}
										disabled={track.locked}
									>
										<Icon icon="Pencil" class="size-4" />
										{t('renameTrack')}
									</ContextMenu.Item>
									<ContextMenu.Separator />
									<ContextMenu.Item
										variant="destructive"
										onclick={deleteActiveTrack}
										disabled={track.locked}
									>
										<Icon icon="Trash2" class="size-4" />
										{t('deleteTrack')}
									</ContextMenu.Item>
								</ContextMenu.Content>
							</ContextMenu.Root>
						{/each}
						<div aria-hidden="true" style="height: {timelineScrollbarHeight}px"></div>
					</div>

					<!-- Scrollable timeline area (both directions) -->
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
					<div
						id="timeline-scroll"
						class="min-h-0 min-w-0 flex-1 overflow-auto"
						tabindex="0"
						role="region"
						aria-label={t('timeline')}
						bind:this={scrollContainer}
						onscroll={syncHeaderScroll}
						onwheel={handleTimelineWheel}
						onpointerdown={handleTimelineBackgroundPointerDown}
						ondragover={(event) => handleInsertDragOver(event, null)}
						ondrop={(event) => handleInsertDrop(event, null)}
					>
						<div class="relative" style="width: {timelineWidth}px">
							<!-- Time ruler -->
							<!-- svelte-ignore a11y_no_static_element_interactions -->
							<div
								data-timeline-ruler
								class="relative sticky top-0 z-10 cursor-pointer border-b border-border bg-timeline-ruler"
								style="height: {RULER_HEIGHT}px"
								onpointerdown={handleRulerClick}
							>
								{#each rulerMarks as mark (mark.frame)}
									<div
										class="absolute top-0 flex flex-col items-center"
										style="left: {mark.time * pixelsPerSecond}px"
									>
										<div
											class={cn(
												'w-px',
												mark.major ? 'h-2.5 bg-border-strong' : 'h-1.5 bg-border'
											)}
										></div>
										{#if mark.label}
											<span
												class="absolute top-2.5 font-mono text-[10px] leading-none font-medium whitespace-nowrap text-muted-foreground tabular-nums"
												data-ruler-label={mark.label}
											>
												{mark.label}
											</span>
										{/if}
									</div>
								{/each}
								<!-- Markers -->
								{#each markerPositions as marker (marker.id)}
									<div
										class="absolute top-0 z-20"
										style="left: {marker.x}px"
										role="button"
										tabindex="0"
										aria-label={marker.label || t('markerAt', { time: formatTime(marker.time) })}
										data-timeline-marker={marker.time}
										title={marker.label || t('markerAt', { time: formatTime(marker.time) })}
										onpointerdown={(event) => startMarkerDrag(event, marker)}
										onkeydown={(event) => {
											if (event.key === 'Enter' || event.key === ' ') {
												event.preventDefault();
												seekToMarker(marker);
											}
										}}
										ondblclick={(event) => {
											event.stopPropagation();
											startMarkerRename(marker);
										}}
									>
										<div
											class={cn(
												'h-3 w-0.5 rounded-b-sm',
												selectedMarkerId === marker.id
													? 'bg-primary'
													: 'bg-muted-foreground/70'
											)}
										></div>
										<div
											class={cn(
												'absolute top-0 left-0 flex h-2.5 w-3 -translate-x-1/2 items-center justify-center rounded-b-sm',
												selectedMarkerId === marker.id
													? 'bg-primary'
													: 'bg-muted-foreground'
											)}
										>
											<span class="size-1 rounded-full bg-background"></span>
										</div>
										{#if markerRenameId === marker.id}
											<input
												class="absolute top-3 left-0 w-28 -translate-x-1/2 rounded-lg border border-ring bg-card px-1 py-0.5 text-xs text-foreground outline-none"
												data-marker-rename-input
												placeholder={t('markerLabelPlaceholder')}
												aria-label={t('markerLabel')}
												bind:value={markerRenameValue}
												onpointerdown={(event) => event.stopPropagation()}
												onclick={(event) => event.stopPropagation()}
												onblur={commitMarkerRename}
												onkeydown={(event) => {
													if (event.key === 'Enter') {
														event.preventDefault();
														commitMarkerRename();
													} else if (event.key === 'Escape') {
														event.preventDefault();
														cancelMarkerRename();
													}
												}}
											/>
										{:else if marker.label}
											<span
												class="absolute top-3.5 left-0 text-[10px] leading-none font-medium whitespace-nowrap text-muted-foreground tabular-nums"
											>
												{marker.label}
											</span>
										{/if}
										{#if selectedMarkerId === marker.id && markerRenameId !== marker.id}
											<Popover.Root bind:open={markerMenuOpen}>
												<Popover.Trigger>
													{#snippet child({ props })}
														<button
															{...props}
															class="absolute top-0 left-0 flex size-4 -translate-x-1/2 items-center justify-center text-white opacity-0 outline-none"
															data-marker-menu
															aria-label={t('markerMenu')}
															onpointerdown={(event) => event.stopPropagation()}
														></button>
													{/snippet}
												</Popover.Trigger>
												<Popover.Content class="w-44 p-1" align="start" sideOffset={6}>
													<button
														class="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs hover:bg-secondary"
														data-marker-rename
														onclick={() => startMarkerRename(marker)}
													>
														<Icon icon="Pencil" class="size-3.5" />{t('renameMarker')}
													</button>
													<button
														class="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs hover:bg-secondary"
														onclick={() => seekToMarker(marker)}
													>
														<Icon icon="MapPin" class="size-3.5" />{t('goToMarker')}
													</button>
													<button
														class="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs hover:bg-secondary disabled:pointer-events-none disabled:opacity-50"
														data-marker-split-at-markers
														disabled={!clipsCanSplitAtMarkers}
														onclick={() => {
															splitClipsAtMarkers();
															markerMenuOpen = false;
														}}
													>
														<Icon icon="Slice" class="size-3.5" />{t('splitAtMarkers')}
													</button>
													<button
														class="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs text-destructive hover:bg-destructive/15"
														data-marker-remove
														onclick={() => {
															removeMarker(marker.id);
															selectedMarkerId = null;
														}}
													>
														<Icon icon="Trash" class="size-3.5" />{t('removeMarker')}
													</button>
												</Popover.Content>
											</Popover.Root>
										{/if}
									</div>
								{/each}

								<!-- Review comments -->
								{#each commentMarkers as group (group.id)}
									<button
										type="button"
										class="absolute bottom-0.5 z-30 flex h-3.5 -translate-x-1/2 items-center gap-0.5 rounded-full border border-amber-500/60 bg-card px-1 text-amber-600 shadow-sm transition-colors hover:bg-amber-500/15 dark:text-amber-400"
										style="left: {group.x}px"
										aria-label={group.count > 1
											? t('commentsAtTimeCount', {
													time: formatTime(group.time),
													count: group.count
												})
											: t('commentAtTime', { time: formatTime(group.time) })}
										title={group.count > 1
											? t('commentsAtTimeCount', {
													time: formatTime(group.time),
													count: group.count
												})
											: t('commentAtTime', { time: formatTime(group.time) })}
										data-timeline-comment={group.time}
										data-timeline-comment-count={group.count}
										onpointerdown={(event) => event.stopPropagation()}
										onclick={(event) => {
											event.stopPropagation();
											seekToComment(group);
										}}
									>
										<Icon icon="MessageCircle" class="size-2.5" />
										{#if group.count > 1}
											<span class="font-mono text-[9px] leading-none tabular-nums"
												>{group.count}</span
											>
										{/if}
									</button>
								{/each}

								<!-- In/out points overlay -->
								{#if inOutPoints.in !== null || inOutPoints.out !== null}
									{@const inX = inOutPoints.in !== null ? inOutPoints.in * pixelsPerSecond : 0}
									{@const outX =
										inOutPoints.out !== null ? inOutPoints.out * pixelsPerSecond : timelineWidth}
									<div
										class={cn(
											'pointer-events-none absolute top-0 bottom-0 z-15 border-x bg-wash',
											loopEnabled ? 'border-primary' : 'border-primary/40'
										)}
										style="left: {inX}px; width: {Math.max(0, outX - inX)}px"
										data-playback-range
										data-range-looping={loopEnabled ? 'true' : 'false'}
									></div>
									{#if inOutPoints.in !== null}
										<div
											class="pointer-events-auto absolute top-0 bottom-0 z-20 cursor-ew-resize"
											style="left: {inX}px; width: 3px"
											title={t('inPointX', { time: formatTime(inOutPoints.in) })}
											onpointerdown={(e) => {
												e.stopPropagation();
												e.preventDefault();
												startInOutDrag(e, 'in');
											}}
										>
											<div
												class="absolute top-0 left-1/2 h-full w-px -translate-x-1/2 bg-primary"
											></div>
											<div
												class="absolute top-0 left-1/2 -translate-x-1/2 rounded-b-sm bg-primary px-1 py-px text-[9px] leading-none font-semibold tracking-wide whitespace-nowrap text-primary-foreground"
											>
												IN
											</div>
										</div>
									{/if}
									{#if inOutPoints.out !== null}
										<div
											class="pointer-events-auto absolute top-0 bottom-0 z-20 cursor-ew-resize"
											style="left: {outX}px; width: 3px"
											title={t('outPointX', { time: formatTime(inOutPoints.out) })}
											onpointerdown={(e) => {
												e.stopPropagation();
												e.preventDefault();
												startInOutDrag(e, 'out');
											}}
										>
											<div
												class="absolute top-0 left-1/2 h-full w-px -translate-x-1/2 bg-primary"
											></div>
											<div
												class="absolute top-0 left-1/2 -translate-x-1/2 rounded-b-sm bg-primary px-1 py-px text-[9px] leading-none font-semibold tracking-wide whitespace-nowrap text-primary-foreground"
											>
												{t('out')}
											</div>
										</div>
									{/if}
								{/if}
							</div>

							<!-- Track lanes -->
							{#each tracks as track, trackIndex (track.id)}
								<!-- svelte-ignore a11y_no_static_element_interactions -->
								<div
									data-track-id={track.id}
									class={cn(
										'relative border-b border-border',
										activeTool === 'hand' && 'cursor-grab',
										activeTool === 'razor' && 'cursor-crosshair',
										activeTool === 'text' && 'cursor-text',
										trackIndex % 2 === 0 ? 'bg-timeline-lane' : 'bg-timeline-lane-alt'
									)}
									style="height: {TRACK_HEIGHT}px"
									onpointerdown={(e) => handleTrackPointerDown(e, track.id)}
									oncontextmenu={() => (activeTrackId = track.id)}
									ondragover={(event) => handleInsertDragOver(event, track)}
									ondrop={(event) => handleInsertDrop(event, track)}
								>
									{#each getVisibleClips(track.clips) as clip (clip.id)}
										{@const colors = TRACK_COLORS[track.color] ?? TRACK_COLORS.blue}
										{@const clipWidth = clip.duration * pixelsPerSecond}
										{@const clipLeft = clip.startTime * pixelsPerSecond}
										{@const asset = clip.assetId ? assetsById.get(clip.assetId) : null}
										{@const isClipSelected =
											selectedClipIds.includes(clip.id) || selectedClipId === clip.id}
										<button
											data-clip
											data-clip-start={clip.startTime}
											data-clip-duration={clip.duration}
											data-clip-source-start={clip.sourceStart ?? 0}
											data-clip-color-label={getClipColorLabel(clip)}
											class={cn(
												'group absolute top-1 bottom-1 flex touch-none items-center rounded-md border px-1.5 text-left transition-colors',
												activeTool === 'hand' && 'cursor-grab',
												activeTool === 'razor' && 'cursor-crosshair',
												activeTool === 'text' && 'cursor-text',
												(activeTool === 'slip' ||
													activeTool === 'rolling' ||
													activeTool === 'slide') &&
													'cursor-ew-resize',
												colors.bg,
												colors.border,
												clip.effects?.length && 'ring-1 ring-primary/40',
												isChromaKeyActive(clip.chromaKey) && 'ring-1 ring-primary/30',
												clip.frozen && 'ring-1 ring-primary/40',
												clip.reversed && 'ring-1 ring-primary/25',
												clip.clipTransition && 'border-primary/70',
												track.hidden && 'opacity-45 saturate-50',
												isClipSelected ? 'clip-selected' : 'hover:brightness-[1.02]'
												)}
											style="left: {clipLeft}px; width: {Math.max(clipWidth, 2)}px"
											onclick={(e) => handleClipClick(e, clip.id)}
											ondblclick={(event) => handleClipDoubleClick(event, clip)}
											onpointerdown={(e) => handleClipPointerDown(e, track, clip)}
											onpointerenter={(event) => queueHoverPreview(event, clip)}
											onpointermove={(event) => moveHoverPreview(event, clip)}
											onpointerleave={() => clearHoverPreview(clip.id)}
											oncontextmenu={() => handleClipContextMenu(clip.id)}
											ondragover={(event) => handleEffectDragOver(event, track)}
											ondrop={(event) => handleEffectDrop(event, track, clip)}
										>
											{#if getClipColorLabel(clip) !== 'none'}
												<span
													data-clip-color-strip={getClipColorLabel(clip)}
													aria-hidden="true"
													class="pointer-events-none absolute inset-y-0 left-0 z-[2] w-1.5 rounded-l-md shadow-[inset_0_0_0_1px_rgba(0,0,0,0.18)]"
													style="background-color: {getClipColorHex(clip.colorLabel)}"
												></span>
											{/if}
											{#if asset && asset.playbackSupported !== false && (asset.kind === 'audio' || asset.kind === 'video') && clip.assetId}
												<div
													class={track.type === 'video'
														? 'pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-[58%]'
														: 'pointer-events-none absolute inset-0 z-[1]'}
												>
													<Waveform
														src={asset.src}
														{pixelsPerSecond}
														volume={clip.volume ?? 1}
														sourceStart={clip.sourceStart ?? 0}
														sourceDuration={clip.duration}
														fadeIn={clip.audioFadeIn ?? 0}
														fadeOut={clip.audioFadeOut ?? 0}
														background={track.type === 'video'
															? 'rgba(0,0,0,0.28)'
															: 'rgba(0,0,0,0.22)'}
														muted={clip.audioMuted === true || track.muted}
													/>
												</div>
												{/if}
												{#each getClipCrossfadeSegments(clip) as segment, segmentIndex (`${clip.id}-crossfade-${segmentIndex}`)}
												<div
													class="pointer-events-none absolute inset-y-0 z-[3] rounded-sm border border-primary/70"
													style="left: {segment.left}px; width: {segment.width}px; background-image: repeating-linear-gradient(135deg, color-mix(in srgb, var(--primary) 60%, transparent) 0px, color-mix(in srgb, var(--primary) 60%, transparent) 1.5px, transparent 1.5px, transparent 6px), repeating-linear-gradient(45deg, color-mix(in srgb, var(--primary) 45%, transparent) 0px, color-mix(in srgb, var(--primary) 45%, transparent) 1.5px, transparent 1.5px, transparent 6px), linear-gradient(90deg, color-mix(in srgb, var(--primary) 18%, transparent), transparent);"
													data-audio-crossfade-region={segment.role}
													aria-hidden="true"
													title={t('audioCrossfade')}
												></div>
												{/each}
												{#if clip.assetId && (asset?.kind === 'audio' || asset?.kind === 'video')}
												<!-- svelte-ignore a11y_no_static_element_interactions -->
												<span
												data-fade-handle="in"
											data-fade-value={clip.audioFadeIn ?? 0}
											class="absolute top-0 z-20 h-2 w-2 cursor-ew-resize touch-none rounded-sm bg-foreground/75 opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
											style="left: {Math.min(
												Math.max(0, clipWidth - 8),
												(clip.audioFadeIn ?? 0) * pixelsPerSecond
											)}px"
											onpointerdown={(event) => startFadeDrag(event, track, clip, 'in')}
											title={t('dragToFadeIn')}
										></span>
										<!-- svelte-ignore a11y_no_static_element_interactions -->
										<span
											data-fade-handle="out"
											data-fade-value={clip.audioFadeOut ?? 0}
											class="absolute top-0 z-20 h-2 w-2 cursor-ew-resize touch-none rounded-sm bg-foreground/75 opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
											style="left: {Math.max(
												0,
												clipWidth - 8 - (clip.audioFadeOut ?? 0) * pixelsPerSecond
											)}px"
											onpointerdown={(event) => startFadeDrag(event, track, clip, 'out')}
											title={t('dragToFadeOut')}
										></span>
									{/if}
									{#if filmstripFrames[clip.id]?.length && track.type !== 'audio'}
												<div
													class="pointer-events-none absolute inset-0 flex overflow-hidden opacity-55"
													aria-hidden="true"
												>
													{#each filmstripFrames[clip.id] as frame, frameIndex (`${clip.id}-${frameIndex}`)}
														{#if frame}
															<img src={frame} alt="" class="h-full min-w-0 flex-1 object-cover" />
														{/if}
													{/each}
												</div>
											{/if}
											{#if track.type === 'adjustment' && clipWidth > 16}
												<Icon icon="Layers" class="size-3.5 shrink-0 text-primary" title={t('adjustmentLayer')} />
											{/if}
											<!-- svelte-ignore a11y_no_static_element_interactions -->
											<span
												data-trim-handle="start"
												class={cn(
													'absolute top-0 bottom-0 left-0 z-10 w-1.5 cursor-ew-resize touch-none rounded-l-md bg-foreground/60 opacity-0 transition-opacity group-hover:opacity-100 max-md:w-3 max-md:opacity-100',
													isClipSelected && 'opacity-100',
													track.locked && 'cursor-not-allowed'
												)}
												onpointerdown={(event) =>
													startClipTrim(
														event,
														track,
														clip,
														'start',
														activeTool === 'rolling' ? 'rolling' : 'trim'
													)}
												title={t('trimStart')}
											></span>
											{#if clipWidth > 28 || clip.textStyle || clip.shapeStyle}
												<span
													class="relative z-[1] truncate text-[11px] font-medium text-foreground/85"
												>
													{clip.name}
												</span>
											{/if}
											{#if clip.caption && clipWidth > 20}
												<Icon icon="Captions" class="ml-1 size-3.5 shrink-0 text-foreground/60" />
											{/if}
											{#if clip.duckSource && clipWidth > 20}
												<Icon icon="Mic" class="ml-1 size-3.5 shrink-0 text-primary" title={t('autoDucking')} />
											{/if}
											{#if clip.frozen && clipWidth > 20}
												<Icon icon="Snowflake" class="ml-1 size-3.5 shrink-0 text-primary" title={t('frozenFrame')} />
											{/if}
											{#if clip.reversed && clipWidth > 20}
												<Icon icon="FlipHorizontal2"
													class="ml-1 size-3.5 shrink-0 text-primary"
													title={t('reversed')}
												/>
											{/if}
											{#if isChromaKeyActive(clip.chromaKey) && clipWidth > 20}
												<Icon icon="Slice" class="ml-auto size-3.5 shrink-0 text-primary" />
											{/if}
											{#if clip.effects?.length && clipWidth > 20}
												<Icon icon="Sparkles"
													class={cn(
														'size-3 shrink-0 text-primary',
														!isChromaKeyActive(clip.chromaKey) && 'ml-auto'
													)}
												/>
											{/if}
											{#if clip.clipTransition && clipWidth > 28}
												<Icon icon="ArrowLeftRight" class="ml-1 size-3.5 shrink-0 text-primary" />
											{/if}
											{#if clipWidth > 30}
												{@const clipSpeedRange = getClipSpeedRange(clip)}
												{#if clipSpeedRange}
													<span
														class="ml-1 shrink-0 text-[10px] font-medium text-primary tabular-nums"
														title={t('speedRamp')}
													>
														{formatSpeedValue(clipSpeedRange.min)}x-{formatSpeedValue(
															clipSpeedRange.max
														)}x
													</span>
													{:else if clip.speed && clip.speed !== 1}
													<span
														class="ml-1 shrink-0 text-[10px] font-medium text-primary tabular-nums"
													>
														{clip.speed}x
													</span>
													{/if}
													{/if}
													{#if clip.sequence && clipWidth > 25}
													<span class="ml-1 shrink-0 text-primary" title={t('nestedSequence')}>
													<Icon icon="Layers" class="size-2.5" />
													</span>
													{:else if clip.groupId && clipWidth > 25}
													<span class="ml-1 shrink-0 text-primary">
													<Icon icon="Group" class="size-2.5" />
													</span>
													{/if}
											<!-- svelte-ignore a11y_no_static_element_interactions -->
											<span
												data-trim-handle="end"
												class={cn(
													'absolute top-0 right-0 bottom-0 z-10 w-1.5 cursor-ew-resize touch-none rounded-r-md bg-foreground/60 opacity-0 transition-opacity group-hover:opacity-100 max-md:w-3 max-md:opacity-100',
													isClipSelected && 'opacity-100',
													track.locked && 'cursor-not-allowed'
												)}
												onpointerdown={(event) =>
													startClipTrim(
														event,
														track,
														clip,
														'end',
														activeTool === 'rolling' ? 'rolling' : 'trim'
													)}
												title={t('trimEnd')}
											></span>
											{#if isClipSelected && !track.locked && clipWidth > 50}
												<!-- keyframe lane -->
												<!-- svelte-ignore a11y_click_events_have_key_events -->
												<div
													class="keyframe-lane"
													onclick={(e) => handleKeyframeLaneClick(e, clip)}
													role="button"
													tabindex="-1"
													aria-label={t('keyframeLaneClickToSeek')}
												>
													{#each getClipKeyframeTimes(clip) as keyframeTime (keyframeTime)}
														{@const kfX = keyframeTime * pixelsPerSecond}
														{#if kfX >= 0 && kfX <= clipWidth}
															<div
																class="keyframe-diamond"
																style="left: {kfX}px; --kf-color: #f59e0b"
																onclick={(e) => handleKeyframeDiamondClick(e, clip, keyframeTime)}
																onkeydown={(event) =>
																	handleKeyframeControlKeydown(event, () =>
																		seekToKeyframe(clip, keyframeTime)
																	)}
																role="button"
																tabindex="0"
																aria-label={t('keyframeAtSeek', { time: keyframeTime.toFixed(2) })}
																title={t('keyframeAtShort', { time: keyframeTime.toFixed(2) })}
															>
																<span
																	class="keyframe-delete"
																	onclick={(e) =>
																		handleKeyframeDiamondDelete(e, clip.id, keyframeTime)}
																	onkeydown={(event) =>
																		handleKeyframeControlKeydown(event, () =>
																			onRemoveKeyframesAtTime(clip.id, keyframeTime)
																		)}
																	role="button"
																	tabindex="0"
																	aria-label={t('deleteKeyframe')}
																	title={t('deleteKeyframe')}
																>
																	<Icon icon="X" class="size-2" />
																</span>
															</div>
														{/if}
													{/each}
												</div>
												<!-- unified keyframe control -->
												<div
													class="keyframe-dots opacity-0 transition-opacity duration-150 group-hover:opacity-100"
												>
													<span
														class="keyframe-dot"
														style="background: #f59e0b"
														onclick={(e) => handleKeyframeDotClick(e, clip)}
														onkeydown={(event) =>
															handleKeyframeControlKeydown(event, () => addKeyframeForClip(clip))}
														role="button"
														tabindex="0"
														aria-label={t('addKeyframeAtPlayhead')}
														title={t('addKeyframeAtPlayhead')}>K</span
													>
												</div>
											{/if}
										</button>
									{/each}
								</div>
							{/each}
							{#if tracks.length === 0}
								<!-- svelte-ignore a11y_no_static_element_interactions -->
								<div
									class="h-9 border-b border-border bg-timeline-lane"
									ondragover={(event) => handleInsertDragOver(event, null)}
									ondrop={(event) => handleInsertDrop(event, null)}
								></div>
							{/if}

							{#if sceneCutPreview.length > 0}
								<div class="pointer-events-none absolute inset-0 z-[15]">
									{#each sceneCutPreview as time (time)}
										<div
											class="absolute top-0 bottom-0 border-l-2 border-dashed border-primary/70"
											style="left: {time * pixelsPerSecond}px"
											data-scene-cut-preview={time}
											title={t('sceneCutAt', { time: formatTime(time) })}
										>
											<div
												class="absolute top-0 flex size-4 -translate-x-1/2 items-center justify-center rounded-b bg-primary text-primary-foreground"
											>
												<Icon icon="Scissors" class="size-2.5" />
											</div>
										</div>
									{/each}
								</div>
							{/if}

							{#if blackRangePreview.length > 0}
								<div
									class="pointer-events-none absolute inset-0 z-[14]"
									data-black-range-preview-layer
								>
									{#each blackRangePreview as range, index (`${range.start}-${range.end}-${index}`)}
										<div
											class="absolute top-0 bottom-0 border-x border-sky-400/60 bg-sky-400/15"
											style="left: {range.start * pixelsPerSecond}px; width: {(range.end -
												range.start) *
												pixelsPerSecond}px"
											data-black-range-preview={`${range.start}-${range.end}`}
											title={t('blackFrameRangeAt', {
												start: formatTime(range.start),
												end: formatTime(range.end)
											})}
										></div>
									{/each}
								</div>
							{/if}

							{#if hoverPreview?.image}
								<div
									class="pointer-events-none fixed z-[70] overflow-hidden rounded-lg border border-border bg-card p-1 shadow-xl"
									style="left: {hoverPreview.x}px; top: {hoverPreview.y}px"
								>
									<img
										src={hoverPreview.image}
										alt={t('timelinePreview')}
										class="h-[135px] w-[240px] object-cover"
									/>
								</div>
							{/if}

							{#if snapGuideTime !== null}
								<!-- Snap guide: a thin line where the dragged edge lands -->
								<div
									class="pointer-events-none absolute top-0 bottom-0 z-30 w-px bg-primary/60"
									style="left: {snapGuideTime * pixelsPerSecond}px"
								></div>
							{/if}

							{#if trimReadout}
								<div
									class="pointer-events-none absolute top-1 z-40 -translate-x-1/2 rounded border border-border bg-foreground px-1.5 py-0.5 font-mono text-xs text-background tabular-nums shadow"
									style="left: {trimReadout.time * pixelsPerSecond}px"
								>
									{trimReadout.label}
								</div>
							{/if}

							<!-- Marquee selection box -->
							{#if marqueeBox}
								<div
									class="pointer-events-none absolute z-30 rounded-[2px] border border-primary/80 bg-primary/15"
									aria-hidden="true"
									data-timeline-marquee
									data-marquee-left={marqueeBox.left}
									data-marquee-top={marqueeBox.top}
									data-marquee-width={marqueeBox.width}
									data-marquee-height={marqueeBox.height}
									style="left: {marqueeBox.left}px; top: {marqueeBox.top}px; width: {marqueeBox.width}px; height: {marqueeBox.height}px"
								></div>
							{/if}

							<!-- Playhead -->
							<div
								class={cn(
									'absolute bottom-0 z-20',
									isDraggingPlayhead ? 'cursor-col-resize' : 'pointer-events-none'
								)}
								style="left: {playheadX}px; top: 0"
							>
								<!-- Handle (triangle) -->
								<!-- svelte-ignore a11y_no_static_element_interactions -->
								<div
									class="pointer-events-auto absolute top-0 left-1/2 h-2.5 w-3 -translate-x-1/2 cursor-col-resize rounded-b-sm bg-primary shadow-hw-control transition-[filter] hover:brightness-110"
									onpointerdown={handlePlayheadPointerDown}
								></div>
								<!-- Line -->
								<div class="absolute top-2 bottom-0 left-0 w-px bg-primary"></div>
							</div>
						</div>
					</div>
					{#if tracks.length === 0}
						<div
							data-timeline-empty
							class="pointer-events-none absolute inset-x-0 top-8 bottom-0 z-10 flex items-center justify-center px-4"
						>
							<div
								class="flex w-full max-w-md flex-col items-center gap-1.5 rounded-lg border border-dashed border-border-strong bg-card/90 px-4 py-3 text-center shadow-hw-control backdrop-blur-sm md:gap-2 md:px-6 md:py-4"
								>
								<span
									class="hidden size-9 items-center justify-center rounded-md bg-muted text-muted-foreground md:flex"
								>
									<Icon icon="Film" class="size-4" />
								</span>
								<span class="text-balance text-[13px] font-medium text-foreground"
									>{t('timelineEmptyTitle')}</span
								>
								<span class="text-pretty text-xs leading-relaxed text-muted-foreground"
									>{t('timelineEmptyHint')}</span
								>
							</div>
						</div>
					{/if}
				</div>
			{/snippet}
		</ContextMenu.Trigger>
		<ContextMenu.Content>
			{#if getSelectedClipIds().length > 0}
				<ContextMenu.Item onclick={cutSelectedClips}>
					<Icon icon="Scissors" class="size-4" />
					{t('cut')}
					<ContextMenu.Shortcut>{shortcutLabel('cut')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item onclick={copySelectedClips}>
					<Icon icon="Copy" class="size-4" />
					{t('copy')}
					<ContextMenu.Shortcut>{shortcutLabel('copy')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item onclick={pasteClips} disabled={!clipboard}>
					<Icon icon="ClipboardPaste" class="size-4" />
					{t('paste')}
					<ContextMenu.Shortcut>{shortcutLabel('paste')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item onclick={duplicateSelectedClips}>
					<Icon icon="CopyPlus" class="size-4" />
					{t('duplicate')}
					<ContextMenu.Shortcut>{shortcutLabel('duplicate')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Separator />
				<ContextMenu.Item onclick={splitClipAtPlayhead} disabled={!selectedClipsCanSplit}>
					<Icon icon="Scissors" class="size-4" />
					{t('splitAtPlayhead')}
					<ContextMenu.Shortcut>{shortcutLabel('split')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item
					onclick={freezeSelectedClipsAtPlayhead}
					disabled={!selectedClipsCanFreeze}
				>
					<Icon icon="Snowflake" class="size-4" />
					{t('freezeFrame')}
					<ContextMenu.Shortcut>{shortcutLabel('freeze')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item
					onclick={detachSelectedAudio}
					disabled={selectedClipsWithAudio.length === 0}
				>
					<Icon icon="AudioLines" class="size-4" />
					{t('detachAudio')}
					<ContextMenu.Shortcut>{shortcutLabel('detach-audio')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item
					onclick={() => applySelectedAudioCrossfade()}
					disabled={!selectedClipsCanApplyAudioCrossfade}
					data-apply-audio-crossfade
				>
					<Icon icon="AudioWaveform" class="size-4" />
					{t('applyAudioCrossfade')}
				</ContextMenu.Item>
				{#if selectedClipsHaveAudioCrossfade}
					<ContextMenu.Item onclick={removeSelectedAudioCrossfade} data-remove-audio-crossfade>
						<Icon icon="AudioLines" class="size-4" />
						{t('removeAudioCrossfade')}
					</ContextMenu.Item>
				{/if}
				<ContextMenu.Item onclick={toggleSelectedClipsReversed} disabled={!selectedClipsCanReverse}>
					<Icon icon="FlipHorizontal2" class="size-4" />
					{t('reverseClip')}
					<ContextMenu.Shortcut>{shortcutLabel('reverse')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Sub>
					<ContextMenu.SubTrigger class="gap-2">
						<Icon icon="Gauge" class="size-4" />
						{t('speedPresets')}
					</ContextMenu.SubTrigger>
					<ContextMenu.SubContent>
						{#each QUICK_SPEED_PRESETS as preset (preset)}
							{@const active =
								selectedConstantSpeed !== null &&
								isSpeedPresetActive(selectedConstantSpeed, preset)}
							<ContextMenu.Item
								onclick={() => handleContextSpeedPreset(preset)}
								class={active ? 'text-primary' : undefined}
								data-speed-preset={preset}
								aria-checked={active}
							>
								<span class="tabular-nums">{preset}x</span>
								{#if active}
									<Icon icon="Check" class="ml-auto size-4" />
								{/if}
							</ContextMenu.Item>
						{/each}
					</ContextMenu.SubContent>
				</ContextMenu.Sub>
				<ContextMenu.Sub>
					<ContextMenu.SubTrigger class="gap-2">
						<Icon icon="Palette" class="size-4" />
						{t('colorLabel')}
					</ContextMenu.SubTrigger>
					<ContextMenu.SubContent>
						{#each CLIP_COLOR_PALETTE as option (option.id)}
							{@const active = selectedClipColorLabel === option.id}
							<ContextMenu.Item
								onclick={() => handleContextColorLabel(option.id)}
								class={active ? 'text-primary' : undefined}
								data-clip-color-option={option.id}
								aria-checked={active}
							>
								{#if option.hex}
									<span
										class="size-3.5 shrink-0 rounded-full border border-black/15"
										style="background-color: {option.hex}"
									></span>
								{:else}
									<span
										class="relative size-3.5 shrink-0 overflow-hidden rounded-full border border-muted-foreground/70"
									>
										<span
											class="absolute top-1/2 left-0 h-px w-full -translate-y-1/2 rotate-45 bg-muted-foreground"
										></span>
									</span>
								{/if}
								<span>{t(CLIP_COLOR_LABEL_KEYS[option.id])}</span>
								{#if active}
									<Icon icon="Check" class="ml-auto size-4" />
								{/if}
							</ContextMenu.Item>
						{/each}
					</ContextMenu.SubContent>
				</ContextMenu.Sub>
				<ContextMenu.Item
					onclick={() => selectClipsWithSameColorLabel(contextMenuClipId)}
					disabled={!contextMenuClip || getClipColorLabel(contextMenuClip) === 'none'}
					data-select-same-color-label
				>
					<Icon icon="SquareDashed" class="size-4" />
					{t('selectClipsWithSameColorLabel')}
				</ContextMenu.Item>
				<ContextMenu.Item
					onclick={() => addKeyframesAtPlayhead()}
					disabled={!getSelectedClipAtPlayhead()}
				>
					<Icon icon="Diamond" class="size-4" />
					{t('addKeyframe')}
					<ContextMenu.Shortcut>{shortcutLabel('keyframe')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item onclick={trimSelectedClipStarts} disabled={!selectedClipsCanSplit}>
					<Icon icon="PanelLeftClose" class="size-4" />
					{t('trimStartToPlayhead')}
					<ContextMenu.Shortcut>{shortcutLabel('trim-start')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item onclick={trimSelectedClipEnds} disabled={!selectedClipsCanSplit}>
					<Icon icon="PanelRightClose" class="size-4" />
					{t('trimEndToPlayhead')}
					<ContextMenu.Shortcut>{shortcutLabel('trim-end')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item
					onclick={() => openClipTiming(contextMenuClipId ?? selectedClipId)}
					disabled={!contextMenuClip || contextMenuClipLocked}
					data-edit-timing
				>
					<Icon icon="Clock" class="size-4" />
					{t('clipTiming')}
				</ContextMenu.Item>
				<ContextMenu.Item
					onclick={() => openReplaceMedia(contextMenuClipId ?? selectedClipId)}
					disabled={!contextMenuClip ||
						contextMenuClipLocked ||
						!isReplaceableMediaClip(contextMenuClip)}
					data-replace-media
				>
					<Icon icon="ArrowLeftRight" class="size-4" />
					{t('clipReplace')}
				</ContextMenu.Item>
				<ContextMenu.Item
					onclick={() => rippleTrimAtPlayhead('previous')}
					disabled={!selectedClipsCanSplit}
				>
					<Icon icon="PanelLeftClose" class="size-4" />
					{t('rippleTrimPrevious')}
					<ContextMenu.Shortcut>{shortcutLabel('ripple-trim-previous')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item
					onclick={() => rippleTrimAtPlayhead('next')}
					disabled={!selectedClipsCanSplit}
				>
					<Icon icon="PanelRightClose" class="size-4" />
					{t('rippleTrimNext')}
					<ContextMenu.Shortcut>{shortcutLabel('ripple-trim-next')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				{#if selectedTextClip}
					<ContextMenu.Item onclick={() => openTextEditor(selectedTextClip)}>
						{t('editText')}
					</ContextMenu.Item>
				{/if}
				{#if selectedClipsHaveEffects}
					<ContextMenu.Item onclick={removeSelectedEffects}>
						<Icon icon="Sparkles" class="size-4" />
						{t('removeEffects')}
					</ContextMenu.Item>
				{/if}
				{#if selectedClipsHaveTransitions}
					<ContextMenu.Item onclick={removeSelectedTransitions}>
						<Icon icon="ArrowLeftRight" class="size-4" />
						{t('removeClipTransition')}
					</ContextMenu.Item>
				{/if}
				<ContextMenu.Separator />
				<ContextMenu.Item onclick={closeSelectedGaps} data-close-gaps>
					<Icon icon="ArrowLeftToLine" class="size-4" />
					{t('closeGaps')}
				</ContextMenu.Item>
				<ContextMenu.Item onclick={() => (insertGapDialogOpen = true)} data-insert-gap>
					<Icon icon="ArrowRightToLine" class="size-4" />
					{t('insertGapAtPlayhead')}
				</ContextMenu.Item>
				{#if selectedClipIds.length >= 2}
					<ContextMenu.Separator />
					<ContextMenu.Item onclick={joinSelectedClips} data-join-clips>
						<Icon icon="Merge" class="size-4" />
						{t('joinClips')}
					</ContextMenu.Item>
					<ContextMenu.Item
						onclick={() => alignSelectedClips('start')}
						data-clip-align="start"
					>
						<Icon icon="AlignLeft" class="size-4" />
						{t('alignClipsToStart')}
					</ContextMenu.Item>
					<ContextMenu.Item
						onclick={onSyncClipsByAudio}
						disabled={selectedClipsWithAudio.length < 2}
						data-sync-clips-by-audio
					>
						<Icon icon="AudioWaveform" class="size-4" />
						{t('syncClipsByAudio')}
					</ContextMenu.Item>
					<ContextMenu.Item onclick={() => alignSelectedClips('end')} data-clip-align="end">
						<Icon icon="AlignRight" class="size-4" />
						{t('alignClipsToEnd')}
					</ContextMenu.Item>
					<ContextMenu.Item onclick={distributeSelectedClips} data-clip-distribute>
						<Icon icon="AlignHorizontalDistributeCenter" class="size-4" />
						{t('distributeClipsEvenly')}
					</ContextMenu.Item>
					<ContextMenu.Item
						onclick={equalizeSelectedClipDurations}
						data-clip-equalize-durations
					>
						<Icon icon="BetweenHorizontalStart" class="size-4" />
						{t('equalizeClipDurations')}
					</ContextMenu.Item>
					<ContextMenu.Separator />
					<ContextMenu.Item onclick={groupSelectedClips}>
						<Icon icon="Group" class="size-4" />
						{t('groupClips')}
						<ContextMenu.Shortcut>{shortcutLabel('group')}</ContextMenu.Shortcut>
					</ContextMenu.Item>
				{/if}
				{#if selectedClipsHaveGroup}
					<ContextMenu.Item onclick={ungroupSelectedClips}>
						<Icon icon="Ungroup" class="size-4" />
						{t('ungroupClips')}
						<ContextMenu.Shortcut>{shortcutLabel('ungroup')}</ContextMenu.Shortcut>
					</ContextMenu.Item>
				{/if}
				{#if selectedClipIds.length >= 2}
					<ContextMenu.Item onclick={wrapSelectedClipsInSequence}>
						<Icon icon="Layers" class="size-4" />
						{t('nestSequence')}
					</ContextMenu.Item>
				{/if}
				{#if selectedSequenceClip}
					<ContextMenu.Item onclick={() => onSequenceEdit?.(selectedSequenceClip.id)}>
						{t('editSequence2')}
					</ContextMenu.Item>
					<ContextMenu.Item onclick={unwrapSelectedSequence}>
						<Icon icon="Ungroup" class="size-4" />
						{t('unnestSequence')}
					</ContextMenu.Item>
				{/if}
				<ContextMenu.Separator />
				<ContextMenu.Item onclick={matchFrameToSelectedClip}>
					<Icon icon="Crosshair" class="size-4" />
					{t('matchFrame')}
				</ContextMenu.Item>
				<ContextMenu.Item onclick={rippleDeleteSelectedClips}>
					<Icon icon="ArrowLeftRight" class="size-4" />
					{t('rippleDelete')}
					<ContextMenu.Shortcut>{shortcutLabel('ripple-delete')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Separator />
				<ContextMenu.Item variant="destructive" onclick={deleteSelectedClips}>
					<Icon icon="Trash" class="size-4" />
					{t('delete')}
					<ContextMenu.Shortcut>{shortcutLabel('delete')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
			{:else}
				<ContextMenu.Item onclick={addTrack}>
					<Icon icon="ListPlus" class="size-4" />
					{t('addTrack2')}
				</ContextMenu.Item>
				<ContextMenu.Item onclick={addAdjustmentLayer}>
					<Icon icon="Layers" class="size-4" />
					{t('addAdjustmentLayer')}
				</ContextMenu.Item>
				<ContextMenu.Item
					variant="destructive"
					onclick={deleteActiveTrack}
					disabled={!activeTrackId || activeTrackLocked}
				>
					<Icon icon="Trash2" class="size-4" />
					{t('deleteTrack')}
				</ContextMenu.Item>
				<ContextMenu.Item onclick={pasteClips} disabled={!clipboard}>
					<Icon icon="ClipboardPaste" class="size-4" />
					{t('paste')}
					<ContextMenu.Shortcut>{shortcutLabel('paste')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Separator />
				<ContextMenu.Item onclick={onSetInPoint}>
					{t('setInPoint')}
					<ContextMenu.Shortcut>{shortcutLabel('in')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item onclick={onSetOutPoint}>
					{t('setOutPoint')}
					<ContextMenu.Shortcut>{shortcutLabel('out')}</ContextMenu.Shortcut>
				</ContextMenu.Item>
				{#if inOutPoints.in !== null || inOutPoints.out !== null}
					<ContextMenu.Item onclick={onClearInOutPoints}>
						{t('clearInOut')}
						<ContextMenu.Shortcut>Ctrl+Shift+I</ContextMenu.Shortcut>
					</ContextMenu.Item>
				{/if}
				<ContextMenu.Separator />
				<ContextMenu.Item onclick={selectAllClips}>
					{t('selectAll')}
					<ContextMenu.Shortcut>Ctrl+A</ContextMenu.Shortcut>
				</ContextMenu.Item>
			{/if}
		</ContextMenu.Content>
	</ContextMenu.Root>

	<Dialog.Root bind:open={textEditorOpen}>
		<Dialog.Content class="sm:max-w-sm">
			<Dialog.Header>
				<Dialog.Title>{t('editText')}</Dialog.Title>
				<Dialog.Description>{t('updateTheTextShownInThePreview')}</Dialog.Description>
			</Dialog.Header>
			<div class="grid gap-3">
				<input
					type="text"
					bind:value={textDraft}
					onkeydown={handleTextInputKeydown}
					maxlength="500"
					class="h-9 w-full rounded-lg border border-input bg-background px-3 text-[13px] text-foreground outline-none focus:ring-1 focus:ring-ring"
				/>
				{#if textStyleDraft}
					<div class="grid grid-cols-2 gap-2">
						<div class="grid gap-1 text-xs text-muted-foreground">
							<span>{t('font')}</span>
							<Select.Root
								type="single"
								value={textStyleDraft.fontFamily}
								onValueChange={updateTextFontFamily}
							>
								<Select.Trigger size="sm" class="h-8 w-full text-xs">
									<span class="truncate">{textStyleDraft.fontFamily}</span>
								</Select.Trigger>
								<Select.Content>
									{#each TEXT_FONT_FAMILIES as fontFamily (fontFamily)}
										<Select.Item value={fontFamily} label={fontFamily} />
									{/each}
								</Select.Content>
							</Select.Root>
						</div>
						<div class="grid gap-1 text-xs text-muted-foreground">
							<span>{t('weight')}</span>
							<Select.Root
								type="single"
								value={String(textStyleDraft.fontWeight)}
								onValueChange={updateTextFontWeight}
							>
								<Select.Trigger size="sm" class="h-8 w-full text-xs">
									<span>{textStyleDraft.fontWeight}</span>
								</Select.Trigger>
								<Select.Content>
									<Select.Item value="400" label={t('regular')} />
									<Select.Item value="500" label={t('medium2')} />
									<Select.Item value="600" label={t('semibold')} />
									<Select.Item value="700" label={t('bold')} />
									<Select.Item value="800" label={t('extraBold')} />
								</Select.Content>
							</Select.Root>
						</div>
						<label class="grid gap-1 text-xs text-muted-foreground">
							{t('size')}
							<input
								type="number"
								min="8"
								max="200"
								bind:value={textStyleDraft.fontSize}
								class="h-8 rounded-lg border border-input bg-background px-2 text-xs text-foreground"
							/>
						</label>
						<div class="grid gap-1 text-xs text-muted-foreground">
							<span>{t('background')}</span>
							<Select.Root
								type="single"
								value={textStyleDraft.backgroundColor}
								onValueChange={updateTextBackground}
							>
								<Select.Trigger size="sm" class="h-8 w-full text-xs">
									<span
										>{textStyleDraft.backgroundColor === 'transparent'
											? 'Transparent'
											: textStyleDraft.backgroundColor === '#000000b3'
												? 'Black'
												: 'White'}</span
									>
								</Select.Trigger>
								<Select.Content>
									<Select.Item value="transparent" label="Transparent" />
									<Select.Item value="#000000b3" label="Black" />
									<Select.Item value="#ffffff" label="White" />
								</Select.Content>
							</Select.Root>
						</div>
						<label class="grid gap-1 text-xs text-muted-foreground">
							{t('textColor')}
							<input
								type="color"
								bind:value={textStyleDraft.color}
								class="h-8 w-full rounded-lg border border-input bg-background p-1"
							/>
						</label>
						<div class="grid gap-1 text-xs text-muted-foreground">
							<span>{t('alignment')}</span>
							<Select.Root
								type="single"
								value={textStyleDraft.textAlign}
								onValueChange={updateTextAlignment}
							>
								<Select.Trigger size="sm" class="h-8 w-full text-xs capitalize">
									<span>{textStyleDraft.textAlign}</span>
								</Select.Trigger>
								<Select.Content>
									<Select.Item value="left" label="Left" />
									<Select.Item value="center" label="Center" />
									<Select.Item value="right" label="Right" />
								</Select.Content>
							</Select.Root>
						</div>
						<div class="grid gap-1 text-xs text-muted-foreground">
							<span>{t('case')}</span>
							<Select.Root
								type="single"
								value={textStyleDraft.textTransform}
								onValueChange={updateTextTransform}
							>
								<Select.Trigger size="sm" class="h-8 w-full text-xs">
									<span
										>{textStyleDraft.textTransform === 'uppercase' ? 'Uppercase' : 'Original'}</span
									>
								</Select.Trigger>
								<Select.Content>
									<Select.Item value="none" label="Original" />
									<Select.Item value="uppercase" label="Uppercase" />
								</Select.Content>
							</Select.Root>
						</div>
					</div>
				{/if}
			</div>
			<Dialog.Footer>
				<Button variant="ghost" onclick={() => (textEditorOpen = false)}>{t('cancel')}</Button>
				<Button onclick={saveTextContent} disabled={!textDraft.trim()}>{t('save')}</Button>
			</Dialog.Footer>
		</Dialog.Content>
	</Dialog.Root>

	<InsertGapDialog bind:open={insertGapDialogOpen} onConfirm={applyInsertGap} />
	<StartDurationDialog
		bind:open={timingDialogOpen}
		clip={timingDialogClip}
		frameRate={FRAME_RATE}
		locked={timingDialogLocked}
		onConfirm={applyClipTiming}
	/>
	<ReplaceMediaDialog
		bind:open={replaceMediaDialogOpen}
		clip={replaceMediaDialogClip}
		assets={mediaAssets}
		trackType={replaceMediaDialogTrackType}
		locked={replaceMediaDialogLocked}
		onConfirm={applyReplaceMedia}
	/>
</div>

<style>
	.keyframe-lane {
		position: absolute;
		bottom: 2px;
		left: 4px;
		right: 4px;
		height: 14px;
		cursor: crosshair;
		pointer-events: auto;
		z-index: 5;
	}

	.keyframe-diamond {
		position: absolute;
		bottom: 1px;
		width: 8px;
		height: 8px;
		transform: translateX(-50%) rotate(45deg);
		background: var(--kf-color, #888);
		border: 1px solid rgba(255, 255, 255, 0.3);
		cursor: pointer;
		transition: scale 0.1s;
	}

	.keyframe-diamond:hover {
		scale: 1.4;
		z-index: 6;
	}

	.keyframe-delete {
		position: absolute;
		top: -12px;
		left: 50%;
		transform: translateX(-50%) rotate(-45deg);
		display: flex;
		align-items: center;
		justify-content: center;
		width: 14px;
		height: 14px;
		border-radius: 50%;
		background: hsl(0 72% 51%);
		color: white;
		opacity: 0;
		pointer-events: none;
		transition: opacity 0.1s;
	}

	.keyframe-diamond:hover .keyframe-delete {
		opacity: 1;
		pointer-events: auto;
	}

	.keyframe-delete:hover {
		background: hsl(0 84% 60%);
	}

	.keyframe-dots {
		position: absolute;
		bottom: 18px;
		left: 4px;
		display: flex;
		gap: 2px;
		z-index: 7;
		pointer-events: auto;
	}

	.keyframe-dot {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 12px;
		height: 12px;
		border-radius: 3px;
		font-size: 7px;
		font-weight: 700;
		color: white;
		cursor: pointer;
		opacity: 0.7;
		transition:
			opacity 0.1s,
			scale 0.1s;
		line-height: 1;
	}

	.keyframe-dot:hover {
		opacity: 1;
		scale: 1.2;
	}
</style>
