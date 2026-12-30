import { onMount, onDestroy } from 'svelte';
import { t } from '$lib/i18n/index.svelte';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { saveMediaHandle, getMediaHandle, deleteMediaHandle, deleteMediaBlobs } from '$lib/db';
import { clearAutosaves, loadLatestAutosave, saveAutosave } from '$lib/db/autosave';
import { projectBackup, projectBackupErrorKey } from '$lib/backup/state.svelte';
import { readProjectFileVersion } from '$lib/editor/project-document';
import { collectTimelineAssetIds } from '$lib/editor/unused-media';
import { nextStep } from '$lib/editor/next-step.svelte';
import {
	buildBrandCaptionPreset,
	buildBrandLowerThirdPreset,
	cloneBrandKit,
	sanitizeBrandKit,
	type BrandKit
} from '$lib/editor/brand';
import { sound } from '$lib/sound';
import { audioEngine } from '$lib/audio/engine';
import { decodeAudioBuffer } from '$lib/audio/waveform';
import { DEFAULT_AUDIO_CROSSFADE_DURATION } from '$lib/audio/crossfade';
import {
	canApplyAudioCrossfade,
	getClipAudioCrossfadeInfo,
	hasAudioCrossfadeForClips
} from '$lib/editor/audio-crossfade';
import { applyAudioFadePreset, type AudioFadeEdge } from '$lib/editor/audio-fade-presets';
import type { ClipSlipDirection, ClipSlipStep } from '$lib/editor/clip-slip';
import { isReplaceableMediaClip } from '$lib/editor/clip-replace';
import {
	getClipRollTarget,
	type ClipRollDirection,
	type ClipRollStep
} from '$lib/editor/clip-roll';
import { formatShortcut, matchesShortcut, type ShortcutBinding } from '$lib/shortcuts';
import { key } from '$lib/editor/keymap.svelte';
import {
	applyTransitionToClip,
	removeTransitionFromClips,
	EFFECT_PRESETS,
	addCustomEffect,
	createCustomEffect,
	createCustomEffectSnapshot,
	mergeImportedCustomEffects,
	parseCustomEffects,
	parseCustomEffectsImport,
	removeCustomEffect,
	serializeCustomEffects,
	updateCustomEffect,
	type CreateCustomEffectResult,
	type CustomEffectImportOutcome,
	type CustomEffectInput,
	type CustomEffectPreset,
	type EffectApplyRequest
} from '$lib/effects';
import {
	canRestartExportJob,
	clearProject,
	createJobSnapshot,
	createLibraryProject,
	EXPORT_JOB_SCHEMA_VERSION,
	createProjectSnapshot,
	deleteLibraryProject as deleteLibraryProjectFromDb,
	deleteSetting,
	disposeRestoredMedia,
	duplicateLibraryProject,
	getSetting,
	getSettingBlob,
	loadLibraryProjects,
	loadMediaBlob,
	loadProject,
	loadVersions,
	normalizeProjectName,
	readActiveLibraryProjectId,
	renameLibraryProject,
	restoreExportJobRecords,
	restoreMediaAssets,
	saveLibraryProject,
	saveProject as saveProjectToDb,
	saveProjectDocument,
	saveVersions,
	setSetting,
	sortLibraryProjects,
	uniqueProjectName,
	updateLibraryProject,
	writeActiveLibraryProjectId,
	type ExportJobRecord,
	type ExportJobStatus,
	type LibraryProject,
	type ProjectDocument,
	type ProjectVersion
} from '$lib/db';
import {
	STICKER_PRESETS,
	captureVideoThumbnail,
	importMediaFiles,
	inspectMediaAsset,
	type EditorResource,
	type MediaAsset,
	type MediaFolder,
	type MediaImportProgress
} from '$lib/editor/sidebar';
import { createFrameStillAsset, nextFrameStillName } from '$lib/editor/frame-media';
import { normalizeClipLoudness } from '$lib/audio/normalize';
import {
	dbToLinearGain,
	DEFAULT_LOUDNESS_TARGET_LUFS,
	loudnessGainDb as computeLoudnessGainDb,
	normalizeLoudnessTargetLufs,
	type LoudnessMeasurementStatus
} from '$lib/audio/loudness';
import {
	DEFAULT_PEAK_LIMITER_CEILING_DB,
	normalizePeakLimiterCeilingDb
} from '$lib/audio/master-limiter';
import {
	DEFAULT_TITLE_TEXT_STYLE,
	TEXT_PRESETS,
	TITLE_DEFAULT_DURATION,
	type TextAnimation,
	type TextStyle
} from '$lib/editor/text';
import {
	DEFAULT_TIMECODE_BURN_IN,
	normalizeTimecodeBurnInSettings,
	type TimecodeBurnInSettings
} from '$lib/export/timecode';
import {
	DEFAULT_START_TIMECODE,
	normalizeStartTimecode
} from '$lib/editor/start-timecode';
import {
	createShapeStyle,
	getShapeLabel,
	SHAPE_KINDS,
	type ShapeKind,
	type ShapeStyle
} from '$lib/editor/shapes';
import {
	buildLowerThirdClips,
	LOWER_THIRD_PRESETS,
	getLowerThirdPreset,
	type LowerThirdPresetId
} from '$lib/editor/lower-third';
import {
	buildCaptionClips,
	CAPTION_PRESETS,
	estimateCaptionDuration,
	getCaptionPreset,
	getCaptionPositionFromY,
	splitTranscriptIntoSegments,
	transcribeMedia,
	type CaptionGeneratePayload,
	type CaptionPreset,
	type CaptionSegment
} from '$lib/editor/captions';
import { balanceCaptionText, getCaptionMaxLineLength } from '$lib/editor/caption-balance';
import { planCaptionReplace } from '$lib/editor/caption-replace';
import {
	hasCaptionClips as hasCaptionPaletteClips,
	isCaptionPaletteVisible,
	sanitizeCaptionOffset
} from '$lib/editor/caption-palettes';
import type { SuggestedChapter } from '$lib/editor/chapters-auto';
import {
	analyzeClipSilence,
	DEFAULT_SILENCE_OPTIONS,
	getClipSilenceCutRanges
} from '$lib/editor/silence';
import { planSilenceMarkers } from '$lib/editor/silence-markers';
import { analyzeClipBeats, mixBufferToMono } from '$lib/editor/beat-analysis';
import { mapBeatsToClip, type BeatDetectionResult } from '$lib/editor/beat-detect';
import {
	computeEnergyEnvelope,
	estimateEnvelopeLag,
	extractClipAudioWindow
} from '$lib/editor/clip-sync';
import {
	analyzeClipScenes,
	DEFAULT_SCENE_THRESHOLD,
	MAX_SCENE_THRESHOLD,
	MIN_SCENE_SEGMENT_DURATION,
	MIN_SCENE_THRESHOLD,
	mapSourceSceneCuts
} from '$lib/editor/scenes';
import {
	analyzeClipBlackFrames,
	blackRangeMarkerTimes,
	clampBlackThreshold,
	clampMinBlackDuration,
	DEFAULT_BLACK_THRESHOLD,
	DEFAULT_MIN_BLACK_DURATION,
	mapSourceBlackRanges
} from '$lib/editor/black-frames';
import { DEFAULT_KARAOKE_STYLE, type KaraokeCaptionStyle } from '$lib/editor/karaoke';
import { buildChaptersText, chaptersFileName } from '$lib/editor/chapters';
import { normalizeMarkerLabel, resolveMarkerLabel } from '$lib/editor/markers';
import {
	addComment,
	removeComment,
	sanitizeComments,
	updateComment,
	type ProjectComment
} from '$lib/editor/comments';
import { planMarkerSplits } from '$lib/editor/marker-split';
import {
	getClipColorLabel,
	isClipColorOptionId,
	type ClipColorOptionId
} from '$lib/editor/clip-color-label';
import { cloneClipVisualStyle } from '$lib/editor/clip-style';
import {
	applyClipStylePreset,
	getClipStylePreset,
	type ClipStylePresetId
} from '$lib/editor/clip-style-presets';
import {
	applyKenBurnsToClip,
	clearKenBurnsFromClip,
	getActiveKenBurnsPresetId,
	getKenBurnsPreset,
	type KenBurnsPresetId
} from '$lib/editor/ken-burns';
import {
	applyMotionPresetToClip,
	getMotionPreset,
	getMotionPresetConflict,
	type MotionPresetId
} from '$lib/editor/motion-presets';
import '$lib/transcription';
import {
	DEFAULT_TRANSCRIPTION_LANGUAGE,
	DEFAULT_TRANSCRIPTION_MODEL,
	isTranscriptionLanguageId,
	isTranscriptionModelId,
	type TranscriptionLanguageId,
	type TranscriptionModelId
} from '$lib/transcription/options';
import {
	cancelTranslation,
	detectCaptionLanguage,
	getTranslationLanguageLabelKey,
	getTranslationModel,
	isTranslationLanguageId,
	translateCaptionTexts,
	TranslationCancelledError,
	type TranslationLanguageId
} from '$lib/translation';
import {
	BackgroundRemovalCancelledError,
	DEFAULT_BACKGROUND_FEATHER,
	cancelBackgroundRemoval,
	captureMediaFrame,
	encodeMaskImageDataUrl,
	removeBackgroundFromFrame,
	type BackgroundRemovalPhase
} from '$lib/background-removal';
import type { EditorTool } from '$lib/editor/toolbar';
import { clampTimelineZoom, TIMELINE_ZOOM_STEP } from '$lib/editor/toolbar';
import { resolveTimelineFitTarget } from '$lib/editor/timeline-zoom';
import {
	DEFAULT_FRAME_RATE,
	FRAME_RATE,
	FRAME_RATE_OPTIONS,
	setProjectFrameRate,
	getClipVisualTransform,
	getClipKeyframeValue,
	getLinkedClipIds,
	clampKeyframeValue,
	clampBezierControlPoints,
	DEFAULT_BEZIER_POINTS,
	KEYFRAME_PROPERTIES,
	type BezierControlPoints,
	type KeyframeEasing,
	getClipSourceTime,
	getClipSourceOffset,
	removeClipKeyframesAtTime,
	roundToFrame,
	updateClipProperty,
	upsertClipKeyframes,
	applyClipTransformValues,
	clampTrackAudioEffects,
	DEFAULT_TRACK_AUDIO_EFFECTS,
	type ClipInsertRequest,
	type AudioCrossfadeRequest,
	type ClipPropertyBatchRequest,
	type ClipPropertyChangeRequest,
	type ClipColorLabelRequest,
	type ClipSpeedPresetRequest,
	type ClipSpeedRampRequest,
	type ClipSplitRequest,
	type TrackCutRequest,
	type SilenceCutRequest,
	type Clip,
	type ClipRegionMask,
	type ClipRegionMaskShape,
	type ClipVisualUpdateRequest,
	type AutoReframeSettings,
	type TimelineCommandRequest,
	type Track,
	type TrackType,
	type Marker,
	type KeyframeProperty,
	type TrackAudioEffects
} from '$lib/editor/timeline';
import { applySpeedCurve, type SpeedCurvePoint } from '$lib/editor/speed-ramp';
import { getSpeedRampPreset, type SpeedRampPresetId } from '$lib/editor/speed-presets';
import {
	computeLayoutTransforms,
	type LayoutContentRect,
	type LayoutPresetId
} from '$lib/editor/layouts';
import {
	alignLayerToAnchor,
	applyCanvasAlignToClip,
	type CanvasAlignAnchor,
	type CanvasAlignPosition
} from '$lib/editor/canvas-align';
import { getClipFraming, getMediaFitRect } from '$lib/editor/framing';
import {
	BLUR_FILL_DEFAULT_STRENGTH,
	clampBlurFillStrength,
	getBlurFillSettings,
	type BlurFillSettings
} from '$lib/editor/blur-fill';
import {
	DEFAULT_CANVAS_BACKGROUND_SETTINGS,
	getCanvasBackgroundSettings,
	normalizeCanvasBackgroundColor,
	type CanvasBackgroundSettings
} from '$lib/editor/canvas-background';
import { resolvePlaybackRange } from '$lib/editor/player';
import {
	analyzeClipFraming,
	analyzeClipMaskFollow,
	getAutoReframeSettings
} from '$lib/editor/autoreframe';
import {
	analyzeVideoMotion,
	buildPositionKeyframes
} from '$lib/editor/object-track';
import {
	cutClipRange,
	DEFAULT_CLIP_REGION_MASK,
	DEFAULT_COLOR_ADJUST,
	clampRegionMaskRect
} from '$lib/editor/timeline';
import { computeAverageColor, computeColorMatchAdjustment } from '$lib/editor/color-match';
import { cloneColorGrade, DEFAULT_COLOR_GRADE, getLutPreset } from '$lib/grading';
import {
	applyClipStylePackage,
	CLIP_STYLE_GROUPS,
	createClipStylePackage,
	DEFAULT_CLIP_STYLE_GROUPS,
	type ClipStyleGroup,
	type ClipStyleGroupSelection,
	type ClipStylePackage
} from '$lib/editor/style-package';
import { computeBandStats } from '$lib/grading/scopes';
import { computeGradeMatch } from '$lib/grading/match';
import {
	exportFrame,
	createFrameRenderer,
	EXPORT_QUALITIES,
	EXPORT_PRESETS,
	CUSTOM_EXPORT_PRESET_ID,
	DEFAULT_EXPORT_QUALITY,
	getExportPreset,
	getExportResolution,
	type ExportPreset,
	type ExportQuality,
	type ExportProgress
} from '$lib/export';
import { collectAudioClips } from '$lib/export/audio';
import {
	addCustomPreset,
	createCustomPreset,
	parseCustomPresets,
	removeCustomPreset,
	serializeCustomPresets,
	type CreateCustomPresetResult,
	type CustomExportPreset,
	type CustomPresetInput
} from '$lib/export/custom-presets';
import {
	applyExportFrameFitToTracks,
	createExportVariantFromPreset,
	validateExportVariants,
	type ExportVariant
} from '$lib/export/variants';
import {
	PLAYER_ASPECT_RATIOS,
	PLAYER_ASPECT_RATIO_PRESETS,
	type PlayerAspectRatioMode
} from '$lib/editor/player';
import {
	DEFAULT_ASSET_DURATION,
	MAX_VERSIONS,
	MIN_TIMELINE_DURATION,
	PROJECT_FORMAT,
	PROJECT_RESOLUTIONS,
	PROJECT_VERSION,
	TIMELINE_TAIL_DURATION
} from '$lib/editor/constants';
import {
	blobToDataUrl,
	formatRelativeTime,
	getFirstVisualClipTime,
	isVersionRecord
} from '$lib/editor/versions';
import { parseProjectDocument, isValidAspectRatio } from '$lib/editor/project-document';
import { getStarterTemplate, type StarterTemplateId } from '$lib/editor/templates';
import {
	USER_TEMPLATES_SETTING_KEY,
	addUserTemplate,
	createUserTemplate,
	normalizeUserTemplateName,
	removeUserTemplate,
	sanitizeUserTemplates,
	type UserTemplate
} from '$lib/editor/user-templates';

export const LAST_PROJECT_NAME_STORAGE_KEY = 'viko:last-project-name';
const LAST_PROJECT_NAME_KEY = LAST_PROJECT_NAME_STORAGE_KEY;
import {
	type PaletteCommand,
	paletteToolOptions,
	stickerIconById,
	effectIconByPresetId
} from '$lib/editor/palette';

const TRANSCRIPTION_LANGUAGE_KEY = 'viko:transcription-language';
const TRANSCRIPTION_MODEL_KEY = 'viko:transcription-model';

function getClipContentRect(
	clip: Clip,
	asset: MediaAsset | null | undefined,
	aspect: { width: number; height: number }
): LayoutContentRect {
	if (!asset?.width || !asset.height) return { x: 0, y: 0, width: 1, height: 1 };
	const rect = getMediaFitRect(
		asset.width,
		asset.height,
		aspect.width,
		aspect.height,
		getClipFraming(clip)
	);
	return {
		x: rect.x / aspect.width,
		y: rect.y / aspect.height,
		width: rect.width / aspect.width,
		height: rect.height / aspect.height
	};
}

function isVisualTimelineClip(clip: Clip, assets: MediaAsset[]): boolean {
	if (clip.textStyle || clip.sticker || clip.shapeStyle) return true;
	if (!clip.assetId) return false;
	const asset = assets.find((candidate) => candidate.id === clip.assetId);
	return asset?.kind === 'video' || asset?.kind === 'image';
}

function loadTranscriptionLanguage(): TranscriptionLanguageId {
	try {
		const stored = localStorage.getItem(TRANSCRIPTION_LANGUAGE_KEY);
		return isTranscriptionLanguageId(stored) ? stored : DEFAULT_TRANSCRIPTION_LANGUAGE;
	} catch {
		return DEFAULT_TRANSCRIPTION_LANGUAGE;
	}
}

function loadTranscriptionModel(): TranscriptionModelId {
	try {
		const stored = localStorage.getItem(TRANSCRIPTION_MODEL_KEY);
		return isTranscriptionModelId(stored) ? stored : DEFAULT_TRANSCRIPTION_MODEL;
	} catch {
		return DEFAULT_TRANSCRIPTION_MODEL;
	}
}

// ---- File System Access API helpers (typed loosely: not every lib.dom
// version ships the permission members) ----
type PermissionAwareHandle = FileSystemFileHandle & {
	queryPermission?: (descriptor?: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
	requestPermission?: (descriptor?: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
};

type PickerWindow = Window & {
	showOpenFilePicker?: (options?: { multiple?: boolean }) => Promise<FileSystemFileHandle[]>;
};

function queryReadPermission(handle: FileSystemFileHandle): Promise<PermissionState> {
	const aware = handle as PermissionAwareHandle;
	if (!aware.queryPermission) return Promise.resolve('granted');
	return aware.queryPermission({ mode: 'read' }).catch(() => 'denied' as PermissionState);
}

const requestReadPermission = (handle: FileSystemFileHandle): Promise<PermissionState> | null => {
	const aware = handle as PermissionAwareHandle;
	if (!aware.requestPermission) return null;
	return aware.requestPermission({ mode: 'read' }).catch(() => 'denied' as PermissionState);
};

function getOpenFilePicker(): PickerWindow['showOpenFilePicker'] {
	const picker = (window as unknown as PickerWindow).showOpenFilePicker;
	return typeof picker === 'function' ? picker.bind(window) : undefined;
}

import type { IconName } from '$lib/icons/Icon.svelte';

const THUMBNAIL_WIDTH = 320;

const EXPORT_QUEUE_SETTING_KEY = 'viko:export-queue';
const EXPORT_FILE_SETTING_PREFIX = 'viko:export-file:';
const CUSTOM_EXPORT_PRESETS_STORAGE_KEY = 'viko:custom-export-presets';
const CUSTOM_EFFECTS_STORAGE_KEY = 'viko:custom-effects';
const MAX_FINISHED_EXPORT_JOBS = 6;

function loadCustomEffects(): CustomEffectPreset[] {
	if (typeof localStorage === 'undefined') return [];
	try {
		return parseCustomEffects(localStorage.getItem(CUSTOM_EFFECTS_STORAGE_KEY));
	} catch {
		return [];
	}
}

function loadCustomExportPresets(): CustomExportPreset[] {
	if (typeof localStorage === 'undefined') return [];
	try {
		return parseCustomPresets(localStorage.getItem(CUSTOM_EXPORT_PRESETS_STORAGE_KEY));
	} catch {
		return [];
	}
}

/** queued job plus the in-memory abort hook; never persisted as a whole */
type ExportJob = ExportJobRecord;

export type RecoverySnapshot = {
	document: ProjectDocument;
	savedAt: number;
};

export type ExportErrorState = {
	message: string;
	/** re-runs the same export job when the user presses Retry */
	retry: () => Promise<void>;
};

const AUTOSAVE_INTERVAL_MS = 30_000;
const LOUDNESS_MEASURE_DEBOUNCE_MS = 400;

// plain English for an export failure, so the dialog never shows a bare stack
export function describeExportError(error: unknown): string {
	const raw = error instanceof Error ? error.message : String(error ?? '');
	const text = raw.trim();
	if (/memory|allocat/i.test(text)) return t('theBrowserRanOutOfMemoryWhileEncoding');
	if (/codec|encoder|not supported|unsupported/i.test(text))
		return t('thisBrowserCouldNotEncodeTheVideoTryALowerExportQuality');
	if (/decode|media|source|video element/i.test(text))
		return t('aMediaFileCouldNotBeReadCheckTheClipsInTheTimeline');
	if (/quota|storage/i.test(text)) return t('theBrowserCouldNotStoreTheExportedFile');
	if (!text) return t('theExportStoppedWithoutAReason');
	return t('exportFailedReason', { reason: text });
}
const MAX_PROJECT_FILE_BYTES = 25 * 1024 * 1024;

// shared by the progress panel and the time-left estimate
function computeExportPercent(progress: ExportProgress | null): number {
	if (!progress) return 0;
	if (progress.phase === 'done') return 100;
	if (progress.phase === 'preparing') return 3;
	if (progress.phase === 'mixing-audio') return 8;
	if (progress.phase === 'rendering') {
		return progress.totalFrames > 0
			? 10 + Math.round((progress.frame / progress.totalFrames) * 80)
			: 10;
	}
	if (progress.phase === 'encoding') {
		return progress.frame > 0
			? Math.min(99, 90 + Math.round((progress.frame / progress.totalFrames) * 9))
			: 90;
	}
	return 0;
}

function triggerDownload(url: string, fileName: string) {
	const link = document.createElement('a');
	link.href = url;
	link.download = fileName;
	link.click();
}

function isAbortError(error: unknown): boolean {
	return (
		(typeof DOMException !== 'undefined' &&
			error instanceof DOMException &&
			error.name === 'AbortError') ||
		(error as { name?: string } | null)?.name === 'AbortError'
	);
}

const MEMORY_WARNING_HEAP_RATIO = 0.85;
const MEMORY_WARNING_MEDIA_BYTES = 1.5 * 1024 * 1024 * 1024;

type SceneCutPreview = {
	id: string;
	cuts: { clipId: string; time: number }[];
};

type BlackFramePreviewRange = {
	clipId: string;
	start: number;
	end: number;
};

type BlackFrameRangePreview = {
	id: string;
	ranges: BlackFramePreviewRange[];
};

// track colors offered by the timeline; templates pick from the same list
const TRACK_COLOR_SEQUENCE = ['blue', 'purple', 'green', 'amber', 'rose', 'cyan'];
const BRAND_LOGO_TRANSFORM = {
	x: 80,
	y: 15,
	scale: 0.16,
	rotation: 0,
	flipX: false,
	flipY: false,
	blendMode: 'normal' as const
};

export class EditorState {
	// ---- state ----
	projectName = $state(t('untitledProject'));
	// shown in the header next to the name so a returning user sees the last project
	lastProjectName = $state<string | null>(null);
	libraryProjects = $state<LibraryProject[]>([]);
	activeLibraryProjectId = $state<string | null>(null);
	libraryBusy = $state(false);
	libraryLoaded = $state(false);
	userTemplates = $state<UserTemplate[]>([]);
	userTemplatesBusy = $state(false);
	userTemplatesLoaded = $state(false);
	saveTemplateDialogOpen = $state(false);
	startPanelOpen = $state(true);
	templateId = $state<StarterTemplateId | null>(null);
	zoom = $state(100);
	canUndo = $state(false);
	canRedo = $state(false);
	isSaved = $state(true);
	isSaving = $state(false);
	autoSaveEnabled = $state(false);
	sidebarOpen = $state(true);
	currentTime = $state(0);
	isPlaying = $state(false);
	selectedClipId = $state<string | null>(null);
	selectedClipIds = $state<string[]>([]);
	mediaAssets = $state<MediaAsset[]>([]);
	mediaFolders = $state<MediaFolder[]>([]);
	tracks = $state<Track[]>([]);
	captionTrackId = $state<string | null>(null);
	activeTool = $state<EditorTool>('select');
	snappingEnabled = $state(true);
	effectRequest = $state<EffectApplyRequest | null>(null);
	clipInsertRequest = $state<ClipInsertRequest | null>(null);
	clipPropertyChangeRequest = $state<ClipPropertyChangeRequest | null>(null);
	clipPropertyBatchRequest = $state<ClipPropertyBatchRequest | null>(null);
	audioCrossfadeRequest = $state<AudioCrossfadeRequest | null>(null);
	speedPresetRequest = $state<ClipSpeedPresetRequest | null>(null);
	speedRampRequest = $state<ClipSpeedRampRequest | null>(null);
	clipColorLabelRequest = $state<ClipColorLabelRequest | null>(null);
	styleClipboard = $state<ClipStylePackage | null>(null);
	stylePasteGroups = $state<ClipStyleGroupSelection>({ ...DEFAULT_CLIP_STYLE_GROUPS });
	clipSplitRequest = $state<ClipSplitRequest | null>(null);
	trackCutRequest = $state<TrackCutRequest | null>(null);
	silenceCutRequest = $state<SilenceCutRequest | null>(null);
	visualUpdateRequest = $state<ClipVisualUpdateRequest | null>(null);
	commandRequest = $state<TimelineCommandRequest | null>(null);
	historyEpoch = $state(0);
	playbackRate = $state(1);
	loopEnabled = $state(false);
	openProjectInput = $state<HTMLInputElement | null>(null);
	// hidden picker used by the start panel's t('importMedia')
	mediaInput = $state<HTMLInputElement | null>(null);
	newProjectDialogOpen = $state(false);
	quickEditOpen = $state(false);
	brandKitOpen = $state(false);
	appliedBrand = $state<BrandKit | null>(null);
	shortcutsDialogOpen = $state(false);
	historyDialogOpen = $state(false);
	projectNotice = $state<string | null>(null);
	versions = $state<ProjectVersion[]>([]);
	versionsLoaded = false;
	entitySequence = 0;
	exportQuality = $state<ExportQuality>(DEFAULT_EXPORT_QUALITY);
	exportPresetId = $state<string | null>(null);
	customPresets = $state<CustomExportPreset[]>(loadCustomExportPresets());
	customEffects = $state<CustomEffectPreset[]>(loadCustomEffects());
	playerAspectRatio = $state<{ width: number; height: number }>({ width: 16, height: 9 });
	aspectRatioMode = $state<PlayerAspectRatioMode>('16:9');
	captionBurnIn = $state(true);
	captionKaraoke = $state(false);
	blurFillEnabled = $state(false);
	blurFillStrength = $state(BLUR_FILL_DEFAULT_STRENGTH);
	canvasBackgroundColor = $state(DEFAULT_CANVAS_BACKGROUND_SETTINGS.color);
	canvasBackgroundGapsOnly = $state(DEFAULT_CANVAS_BACKGROUND_SETTINGS.gapsOnly);
	captionHighlightColor = $state(DEFAULT_KARAOKE_STYLE.highlightColor);
	timecodeBurnIn = $state<TimecodeBurnInSettings>({ ...DEFAULT_TIMECODE_BURN_IN });
	startTimecode = $state(DEFAULT_START_TIMECODE);
	isExporting = $state(false);
	isCapturingFrame = $state(false);
	matchingClipId = $state<string | null>(null);
	exportProgress = $state<ExportProgress | null>(null);
	exportQueue = $state<ExportJob[]>([]);
	exportEtaSeconds = $state<number | null>(null);
	exportCancelling = $state(false);
	importProgress = $state<MediaImportProgress | null>(null);
	memoryWarning = $state<string | null>(null);
	memoryWarningDismissed = false;
	private exportSamples: { at: number; percent: number }[] = [];
	// blob URLs for finished jobs in this session, cleared when the job is removed
	private exportFileUrls = new Map<string, string>();
	private exportAbortController: AbortController | null = null;
	private exportWakeLock: WakeLockSentinel | null = null;
	private exportWakeLockRequestId = 0;
	pendingRestoreProject = $state<ProjectDocument | null>(null);
	pendingRecovery = $state<RecoverySnapshot | null>(null);
	isRecovering = $state(false);
	lastAutosaveAt = $state<number | null>(null);
	exportError = $state<ExportErrorState | null>(null);
	isRestoringProject = $state(false);
	autoSaveBlocked = $state(false);
	isRestoringVersion = $state(false);
	versionSearchQuery = $state('');
	markers = $state<Marker[]>([]);
	comments = $state<ProjectComment[]>([]);
	chaptersPanelOpen = $state(false);
	markersPanelOpen = $state(false);
	inOutPoints = $state<{ in: number | null; out: number | null }>({ in: null, out: null });
	rippleMode = $state(false);
	propertiesPanelOpen = $state(false);
	propertyChangeFrame: number | null = null;
	pendingPropertyChange: { clipId: string; updater: (clip: Clip) => Clip } | null = null;
	styleChangeFrame: number | null = null;
	pendingStyleChange: {
		clipId: string;
		updater: (clip: Clip) => Clip;
		historyLabel?: ClipPropertyChangeRequest['historyLabel'];
	} | null = null;
	audioEnhanceChangeFrame: number | null = null;
	pendingAudioEnhanceChange: { clipId: string; updater: (clip: Clip) => Clip } | null = null;
	isSyncingClips = $state(false);
	clipSyncProgress = $state(0);
	private clipSyncAbortController: AbortController | null = null;
	isTranscribing = $state(false);
	transcribeProgress = $state(0);
	transcribeFileName = $state<string | null>(null);
	transcribeError = $state<string | null>(null);
	transcribeLanguage = $state<TranscriptionLanguageId>(loadTranscriptionLanguage());
	transcribeModel = $state<TranscriptionModelId>(loadTranscriptionModel());
	isTranslatingCaptions = $state(false);
	isRemovingBackground = $state(false);
	backgroundRemovalProgress = $state(0);
	backgroundRemovalFileName = $state<string | null>(null);
	backgroundRemovalPhase = $state<BackgroundRemovalPhase>('loading');
	backgroundRemovalError = $state<string | null>(null);
	backgroundRemovalClipId = $state<string | null>(null);
	translateTargetLanguage = $state<TranslationLanguageId>('en');
	translateProgress = $state(0);
	translateFileName = $state<string | null>(null);
	translateError = $state<string | null>(null);
	translatePhase = $state<'loading' | 'translating'>('loading');
	translateCompleted = $state(0);
	translateTotal = $state(0);
	projectLoadSequence = 0;
	mediaRestorePromise: Promise<void> | null = null;
	commandPaletteOpen = $state(false);
	clipSearchOpen = $state(false);
	sourceMonitorOpen = $state(false);
	sourceAssetId = $state<string | null>(null);
	sourceTime = $state(0);
	sourceIsPlaying = $state(false);
	sourceInPoint = $state<number | null>(null);
	sourceOutPoint = $state<number | null>(null);
	sourceMonitorRootEl = $state<HTMLElement | null>(null);
	mixerOpen = $state(false);
	mixerMasterVolume = $state(1);
	loudnessNormalizationEnabled = $state(false);
	loudnessTargetLufs = $state(DEFAULT_LOUDNESS_TARGET_LUFS);
	loudnessMeasuredLufs = $state<number | null>(null);
	loudnessGainDb = $state(0);
	loudnessMeasuring = $state(false);
	loudnessMeasurementStatus = $state<LoudnessMeasurementStatus>('idle');
	peakLimiterEnabled = $state(true);
	peakLimiterCeilingDb = $state(DEFAULT_PEAK_LIMITER_CEILING_DB);
	private loudnessMeasureSequence = 0;
	private loudnessMeasureTimer: ReturnType<typeof setTimeout> | null = null;
	private lastLoudnessSignature: string | null = null;
	sequenceEditorOpen = $state(false);
	editingSequenceClipId = $state<string | null>(null);
	frameRate = $state(DEFAULT_FRAME_RATE);
	projectSettingsOpen = $state(false);
	normalizing = $state(false);
	clipNormalizeTargetLufs = $state(DEFAULT_LOUDNESS_TARGET_LUFS);
	autoLeveling = $state(false);
	// 0-1 while auto reframe analysis runs, null when idle
	autoReframeProgress = $state<number | null>(null);
	autoReframeClipId = $state<string | null>(null);
	maskFollowProgress = $state<number | null>(null);
	maskFollowClipId = $state<string | null>(null);
	// 0-1 while object motion tracking runs, null when idle
	objectTrackProgress = $state<number | null>(null);
	objectTrackClipId = $state<string | null>(null);
	private objectTrackAbortController: AbortController | null = null;
	sceneThreshold = $state(DEFAULT_SCENE_THRESHOLD);
	isDetectingScenes = $state(false);
	sceneDetectProgress = $state<number | null>(null);
	scenePreview = $state<SceneCutPreview | null>(null);
	private sceneAbortController: AbortController | null = null;
	blackThreshold = $state(DEFAULT_BLACK_THRESHOLD);
	blackMinDuration = $state(DEFAULT_MIN_BLACK_DURATION);
	isDetectingBlackFrames = $state(false);
	blackDetectProgress = $state<number | null>(null);
	blackFramePreview = $state<BlackFrameRangePreview | null>(null);
	private blackFrameAbortController: AbortController | null = null;

	// ---- static config ----
	editorResources: EditorResource[] = [...TEXT_PRESETS, ...STICKER_PRESETS, ...EFFECT_PRESETS];

	private thumbnailPendingIds = new SvelteSet<string>();

	timelineContentEnd = $derived(
		Math.max(
			0,
			...this.tracks.flatMap((track) => track.clips.map((clip) => clip.startTime + clip.duration))
		)
	);
	timelineDuration = $derived(
		this.timelineContentEnd > 0
			? Math.max(MIN_TIMELINE_DURATION, this.timelineContentEnd + TIMELINE_TAIL_DURATION)
			: MIN_TIMELINE_DURATION
	);
	/** playback bounds for the current in/out points, falling back to the full timeline */
	playbackRange = $derived(resolvePlaybackRange(this.inOutPoints, this.timelineContentEnd));
	timelineFitTarget = $derived(
		resolveTimelineFitTarget({
			playbackRange: this.playbackRange,
			contentEnd: this.timelineContentEnd,
			fallbackDuration: this.timelineDuration
		})
	);
	timelineFitLabel = $derived(
		t(
			this.timelineFitTarget.mode === 'in-out'
				? 'fitTimelineInOut'
				: this.timelineFitTarget.mode === 'content'
					? 'fitTimelineContent'
					: 'fitTimelineToWindow'
		)
	);

	paletteCommands = $derived<PaletteCommand[]>([
		// file
		{
			id: 'palette-new-project',
			label: t('newProject'),
			keywords: 'create clear reset',
			group: t('file'),
			hint: formatShortcut(key('new-project')),
			icon: 'Plus',
			run: () => {
				this.newProjectDialogOpen = true;
			}
		},
		{
			id: 'palette-project-settings',
			label: t('projectSettings'),
			keywords: 'fps frame rate resolution settings project',
			group: t('file'),
			icon: 'Settings',
			run: () => {
				this.projectSettingsOpen = true;
			}
		},
		{
			id: 'palette-open-project',
			label: t('openProject'),
			keywords: 'import load',
			group: t('file'),
			hint: formatShortcut(key('open-project')),
			icon: 'FolderOpen',
			run: () => this.openProjectInput?.click()
		},
		{
			id: 'palette-save',
			label: t('save'),
			keywords: 'store persist',
			group: t('file'),
			hint: formatShortcut(key('save')),
			icon: 'Save',
			disabled: () => this.isSaved || this.isSaving,
			run: () => void this.saveProject()
		},
		{
			id: 'palette-save-as',
			label: t('saveAs'),
			keywords: 'export project file download',
			group: t('file'),
			hint: formatShortcut(key('save-as')),
			icon: 'Download',
			run: () => this.downloadProject()
		},
		{
			id: 'palette-save-template',
			label: t('saveAsTemplate'),
			keywords: 'template reusable preset save project',
			group: t('file'),
			icon: 'LayoutTemplate',
			disabled: () => this.userTemplatesBusy || !this.userTemplatesLoaded,
			run: () => {
				this.saveTemplateDialogOpen = true;
			}
		},
		{
			id: 'palette-export',
			label: t('exportVideo2'),
			keywords: 'render mp4 movie',
			group: t('file'),
			hint: formatShortcut(key('export')),
			icon: 'Download',
			run: () => void this.handleExportVideo()
		},
		{
			id: 'palette-version-history',
			label: t('versionHistory'),
			keywords: 'restore snapshot versions',
			group: t('file'),
			icon: 'History',
			run: () => {
				this.versionSearchQuery = '';
				this.historyDialogOpen = true;
				void this.loadVersionHistory();
			}
		},
		// edit
		{
			id: 'palette-quick-edit',
			label: t('quickEdit'),
			keywords: 'quick edit wizard recipe guide shorts vertical captions silence trim',
			group: t('edit'),
			icon: 'Sparkles',
			run: () => {
				this.quickEditOpen = true;
			}
		},
		{
			id: 'palette-brand-kit',
			label: t('brandKit'),
			keywords: 'brand kit logo palette colours colors font captions lower third identity style',
			group: t('edit'),
			icon: 'Palette',
			run: () => {
				this.brandKitOpen = true;
			}
		},
		{
			id: 'palette-undo',
			label: t('undo'),
			keywords: 'revert back',
			group: t('edit'),
			hint: formatShortcut(key('undo')),
			icon: 'Undo2',
			disabled: () => !this.canUndo,
			run: () => this.requestTimelineCommand('undo')
		},
		{
			id: 'palette-redo',
			label: t('redo'),
			keywords: 'forward repeat',
			group: t('edit'),
			hint: formatShortcut(key('redo')),
			icon: 'Redo2',
			disabled: () => !this.canRedo,
			run: () => this.requestTimelineCommand('redo')
		},
		{
			id: 'palette-history',
			label: t('historyPanel'),
			keywords: 'undo redo history steps edits timeline',
			group: t('edit'),
			icon: 'History',
			run: () => this.requestTimelineCommand('history')
		},
		{
			id: 'palette-apply-audio-crossfade',
			label: t('applyAudioCrossfade'),
			keywords: 'crossfade fade audio overlap transition clips',
			group: t('edit'),
			icon: 'AudioWaveform',
			disabled: () => !this.canApplySelectedAudioCrossfade,
			run: () => this.handleApplyAudioCrossfade(DEFAULT_AUDIO_CROSSFADE_DURATION)
		},
		{
			id: 'palette-remove-audio-crossfade',
			label: t('removeAudioCrossfade'),
			keywords: 'crossfade fade audio overlap remove transition clips',
			group: t('edit'),
			icon: 'AudioLines',
			disabled: () => !this.selectedHasAudioCrossfade,
			run: () => this.handleRemoveAudioCrossfade()
		},
		{
			id: 'palette-align-clips-start',
			label: t('alignClipsToStart'),
			keywords: 'align start left earliest clips timeline',
			group: t('edit'),
			icon: 'AlignLeft',
			disabled: () => this.selectedTimelineClipCount < 2,
			run: () => this.requestTimelineCommand('align-start')
		},
		{
			id: 'palette-sync-clips-by-audio',
			label: t('syncClipsByAudio'),
			keywords: 'sync audio align multicamera waveform correlation sound',
			group: t('edit'),
			icon: 'AudioWaveform',
			disabled: () => this.isSyncingClips || this.selectedClipSyncCandidateCount < 2,
			run: () => void this.syncSelectedClipsByAudio()
		},
		{
			id: 'palette-align-clips-end',
			label: t('alignClipsToEnd'),
			keywords: 'align end right latest clips timeline',
			group: t('edit'),
			icon: 'AlignRight',
			disabled: () => this.selectedTimelineClipCount < 2,
			run: () => this.requestTimelineCommand('align-end')
		},
		{
			id: 'palette-distribute-clips',
			label: t('distributeClipsEvenly'),
			keywords: 'distribute space evenly gaps equal clips timeline',
			group: t('edit'),
			icon: 'AlignHorizontalDistributeCenter',
			disabled: () => this.selectedTimelineClipCount < 2,
			run: () => this.requestTimelineCommand('distribute')
		},
		{
			id: 'palette-equalize-durations',
			label: t('equalizeClipDurations'),
			keywords: 'equalize duration length same shortest clips timeline',
			group: t('edit'),
			icon: 'BetweenHorizontalStart',
			disabled: () => this.selectedTimelineClipCount < 2,
			run: () => this.requestTimelineCommand('equalize-durations')
		},
		{
			id: 'palette-join-clips',
			label: t('joinClips'),
			keywords: 'join merge combine unite adjacent clips timeline',
			group: t('edit'),
			icon: 'Merge',
			disabled: () => this.selectedTimelineClipCount < 2,
			run: () => this.requestTimelineCommand('join-clips')
		},
		{
			id: 'palette-close-gaps',
			label: t('closeGaps'),
			keywords: 'close gaps remove spaces compact timeline clips track',
			group: t('edit'),
			icon: 'ArrowLeftToLine',
			run: () => this.requestTimelineCommand('close-gaps')
		},
		{
			id: 'palette-insert-gap',
			label: t('insertGapAtPlayhead'),
			keywords: 'insert gap space playhead shift clips right timeline',
			group: t('edit'),
			icon: 'ArrowRightToLine',
			run: () => this.requestTimelineCommand('insert-gap')
		},
		{
			id: 'palette-split',
			label: t('splitAtPlayhead2'),
			keywords: 'split cut razor scissors divide clip',
			group: t('edit'),
			hint: formatShortcut(key('split')),
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('split')
		},
		{
			id: 'palette-split-all',
			label: t('splitAllAtPlayhead'),
			keywords: 'split cut razor scissors divide clip all tracks playhead',
			group: t('edit'),
			hint: formatShortcut(key('split-all-at-playhead')),
			icon: 'Slice',
			run: () => this.requestTimelineCommand('split-all-at-playhead')
		},
		{
			id: 'palette-split-at-markers',
			label: t('splitAtMarkers'),
			keywords: 'split cut razor scissors divide marker markers bulk all together',
			group: t('edit'),
			hint: formatShortcut(key('split-at-markers')),
			icon: 'Slice',
			disabled: () =>
				planMarkerSplits(
					this.tracks,
					this.markers,
					this.selectedClipIds.length > 0
						? this.selectedClipIds
						: this.selectedClipId
							? [this.selectedClipId]
							: [],
					FRAME_RATE
				).splits.length === 0,
			run: () => this.requestTimelineCommand('split-at-markers')
		},
		{
			id: 'palette-move-track-up',
			label: t('moveTrackUp'),
			keywords: 'track layer order reorder raise above up',
			group: t('edit'),
			icon: 'ChevronUp',
			disabled: () => this.tracks.length < 2,
			run: () => this.requestTimelineCommand('move-track-up')
		},
		{
			id: 'palette-move-track-down',
			label: t('moveTrackDown'),
			keywords: 'track layer order reorder lower below down',
			group: t('edit'),
			icon: 'ChevronDown',
			disabled: () => this.tracks.length < 2,
			run: () => this.requestTimelineCommand('move-track-down')
		},
		{
			id: 'palette-toggle-track-visibility',
			label: t('toggleSelectedTrackVisibility'),
			keywords: 'hide show visible eye track layer',
			group: t('edit'),
			icon: 'EyeOff',
			disabled: () => !this.tracks.some((track) => track.type !== 'audio'),
			run: () => this.requestTimelineCommand('toggle-track-visibility')
		},
		{
			id: 'palette-trim-start',
			label: t('trimClipStart'),
			keywords: 'trim start in point head',
			group: t('edit'),
			hint: formatShortcut(key('trim-start')),
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('trim-start')
		},
		{
			id: 'palette-trim-end',
			label: t('trimClipEnd'),
			keywords: 'trim end out point tail',
			group: t('edit'),
			hint: formatShortcut(key('trim-end')),
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('trim-end')
		},
		{
			id: 'palette-ripple-trim-previous',
			label: t('rippleTrimPrevious'),
			keywords: 'ripple trim previous cut edit playhead close gap head start',
			group: t('edit'),
			hint: formatShortcut(key('ripple-trim-previous')),
			run: () => this.requestTimelineCommand('ripple-trim-previous')
		},
		{
			id: 'palette-ripple-trim-next',
			label: t('rippleTrimNext'),
			keywords: 'ripple trim next cut edit playhead close gap tail end',
			group: t('edit'),
			hint: formatShortcut(key('ripple-trim-next')),
			run: () => this.requestTimelineCommand('ripple-trim-next')
		},
		{
			id: 'palette-slip-back-frame',
			label: t('slipBackFrame'),
			keywords: 'slip source back previous earlier frame shift window',
			group: t('edit'),
			icon: 'ChevronLeft',
			disabled: () => !this.selectedClip?.assetId,
			run: () => this.handleSlipClip('backward', 'frame')
		},
		{
			id: 'palette-slip-back-second',
			label: t('slipBackSecond'),
			keywords: 'slip source back previous earlier second shift window',
			group: t('edit'),
			icon: 'ChevronLeft',
			disabled: () => !this.selectedClip?.assetId,
			run: () => this.handleSlipClip('backward', 'second')
		},
		{
			id: 'palette-slip-forward-frame',
			label: t('slipForwardFrame'),
			keywords: 'slip source forward next later frame shift window',
			group: t('edit'),
			icon: 'ChevronRight',
			disabled: () => !this.selectedClip?.assetId,
			run: () => this.handleSlipClip('forward', 'frame')
		},
		{
			id: 'palette-slip-forward-second',
			label: t('slipForwardSecond'),
			keywords: 'slip source forward next later second shift window',
			group: t('edit'),
			icon: 'ChevronRight',
			disabled: () => !this.selectedClip?.assetId,
			run: () => this.handleSlipClip('forward', 'second')
		},
		{
			id: 'palette-roll-back-frame',
			label: t('rollBackFrame'),
			keywords: 'roll cut boundary neighbor previous earlier frame trims lengthen shorten',
			group: t('edit'),
			icon: 'ChevronLeft',
			disabled: () => !this.canRollSelectedClip('backward'),
			run: () => this.handleRollClip('backward', 'frame')
		},
		{
			id: 'palette-roll-back-second',
			label: t('rollBackSecond'),
			keywords: 'roll cut boundary neighbor previous earlier second trims lengthen shorten',
			group: t('edit'),
			icon: 'ChevronLeft',
			disabled: () => !this.canRollSelectedClip('backward'),
			run: () => this.handleRollClip('backward', 'second')
		},
		{
			id: 'palette-roll-forward-frame',
			label: t('rollForwardFrame'),
			keywords: 'roll cut boundary neighbor next later frame trims lengthen shorten',
			group: t('edit'),
			icon: 'ChevronRight',
			disabled: () => !this.canRollSelectedClip('forward'),
			run: () => this.handleRollClip('forward', 'frame')
		},
		{
			id: 'palette-roll-forward-second',
			label: t('rollForwardSecond'),
			keywords: 'roll cut boundary neighbor next later second trims lengthen shorten',
			group: t('edit'),
			icon: 'ChevronRight',
			disabled: () => !this.canRollSelectedClip('forward'),
			run: () => this.handleRollClip('forward', 'second')
		},
		{
			id: 'palette-delete',
			label: t('deleteSelectedClips'),
			keywords: 'delete remove trash erase clip',
			group: t('edit'),
			hint: formatShortcut(key('delete')),
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('delete')
		},
		{
			id: 'palette-ripple-delete',
			label: t('rippleDelete2'),
			keywords: 'ripple delete remove close gap',
			group: t('edit'),
			hint: formatShortcut(key('ripple-delete')),
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('ripple-delete')
		},
		{
			id: 'palette-duplicate',
			label: t('duplicateClips'),
			keywords: 'duplicate copy clone repeat',
			group: t('edit'),
			hint: formatShortcut(key('duplicate')),
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('duplicate')
		},
		{
			id: 'palette-copy',
			label: t('copyClips'),
			keywords: 'copy clipboard',
			group: t('edit'),
			hint: formatShortcut(key('copy')),
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('copy')
		},
		{
			id: 'palette-paste',
			label: t('pasteClips'),
			keywords: 'paste clipboard insert',
			group: t('edit'),
			hint: formatShortcut(key('paste')),
			run: () => this.requestTimelineCommand('paste')
		},
		{
			id: 'palette-select-same-color-label',
			label: t('selectClipsWithSameColorLabel'),
			keywords: 'select same color label clip clips matching group all tag',
			group: t('edit'),
			icon: 'SquareDashed',
			disabled: () => !this.selectedClip || getClipColorLabel(this.selectedClip) === 'none',
			run: () => this.requestTimelineCommand('select-same-color-label')
		},
		{
			id: 'palette-add-marker',
			label: t('addMarker'),
			keywords: 'marker timeline pin flag',
			group: t('edit'),
			hint: formatShortcut(key('marker')),
			run: () => this.requestTimelineCommand('marker')
		},
		{
			id: 'palette-add-keyframe',
			label: t('addKeyframeAtPlayhead2'),
			keywords: 'keyframe animation key frame',
			group: t('edit'),
			hint: formatShortcut(key('keyframe')),
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('keyframe')
		},
		// view
		{
			id: 'palette-toggle-sidebar',
			label: t('toggleSidebar2'),
			keywords: 'panel show hide media',
			group: t('view'),
			hint: formatShortcut(key('toggle-sidebar')),
			icon: 'PanelLeft',
			run: () => this.toggleSidebar()
		},
		{
			id: 'palette-toggle-source-monitor',
			label: t('toggleSourceMonitor2'),
			keywords: 'source preview monitor in out insert',
			group: t('view'),
			icon: 'MonitorPlay',
			run: () => this.toggleSourceMonitor()
		},
		{
			id: 'palette-toggle-mixer',
			label: t('toggleAudioMixer2'),
			keywords: 'audio mixer fader vu pan volume mute levels',
			group: t('view'),
			icon: 'AudioLines',
			run: () => this.toggleMixer()
		},
		{
			id: 'palette-zoom-in',
			label: t('zoomIn'),
			keywords: 'timeline magnify',
			group: t('view'),
			hint: formatShortcut(key('zoom-in')),
			icon: 'ZoomIn',
			run: () => {
				this.zoom = clampTimelineZoom(this.zoom + TIMELINE_ZOOM_STEP);
			}
		},
		{
			id: 'palette-zoom-out',
			label: t('zoomOut'),
			keywords: 'timeline shrink',
			group: t('view'),
			hint: formatShortcut(key('zoom-out')),
			icon: 'ZoomOut',
			run: () => {
				this.zoom = clampTimelineZoom(this.zoom - TIMELINE_ZOOM_STEP);
			}
		},
		{
			id: 'palette-fit-timeline',
			label: this.timelineFitLabel,
			keywords: 'fit zoom timeline window all content in out range',
			group: t('view'),
			hint: formatShortcut(key('fit-timeline')),
			icon: 'Maximize',
			run: () => this.requestTimelineCommand('fit-timeline')
		},
		{
			id: 'palette-zoom-to-selection',
			label: t('zoomToSelection'),
			keywords: 'zoom fit selection selected clips',
			group: t('view'),
			icon: 'Scan',
			disabled: () => this.selectedClipIds.length === 0 && !this.selectedClipId,
			run: () => this.requestTimelineCommand('zoom-to-selection')
		},
		{
			id: 'palette-zoom-reset',
			label: t('fitToScreen'),
			keywords: 'zoom reset 100 percent',
			group: t('view'),
			hint: formatShortcut(key('fit-preview')),
			icon: 'Maximize2',
			run: () => {
				this.zoom = 100;
			}
		},
		{
			id: 'palette-find-clip',
			label: t('findClip'),
			keywords: 'find search clip clips media text caption timeline jump locate',
			group: t('view'),
			hint: formatShortcut(key('find-clip')),
			icon: 'Search',
			run: () => this.openClipSearch()
		},
		// transport
		{
			id: 'palette-set-in',
			label: t('setInPoint2'),
			keywords: 'mark range start',
			group: t('transport'),
			hint: formatShortcut(key('in')),
			icon: 'ArrowRightToLine',
			run: () => {
				if (this.isSourceMonitorActive()) this.setSourceInPoint();
				else this.handleSetInPoint();
			}
		},
		{
			id: 'palette-set-out',
			label: t('setOutPoint2'),
			keywords: 'mark range end',
			group: t('transport'),
			hint: formatShortcut(key('out')),
			icon: 'ArrowLeftToLine',
			run: () => {
				if (this.isSourceMonitorActive()) this.setSourceOutPoint();
				else this.handleSetOutPoint();
			}
		},
		{
			id: 'palette-clear-in-out',
			label: t('clearInOutPoints2'),
			keywords: 'remove range marks',
			group: t('transport'),
			hint: formatShortcut(key('clear-in-out')),
			icon: 'X',
			run: () => {
				if (this.isSourceMonitorActive()) this.clearSourceInOutPoints();
				else this.handleClearInOutPoints();
			}
		},
		{
			id: 'palette-previous-cut',
			label: t('goToPreviousCut'),
			keywords: 'previous cut edit point jump navigate playhead skip clip edge',
			group: t('transport'),
			hint: formatShortcut(key('previous-cut')),
			icon: 'ArrowLeftToLine',
			run: () => this.requestTimelineCommand('jump-previous-cut')
		},
		{
			id: 'palette-next-cut',
			label: t('goToNextCut'),
			keywords: 'next cut edit point jump navigate playhead skip clip edge',
			group: t('transport'),
			hint: formatShortcut(key('next-cut')),
			icon: 'ArrowRightToLine',
			run: () => this.requestTimelineCommand('jump-next-cut')
		},
		// tools
		...paletteToolOptions.map((tool) => ({
			id: `palette-tool-${tool.id}`,
			label: tool.label,
			keywords: 'tool',
			group: t('tools'),
			hint: formatShortcut(key(`tool-${tool.id}`)),
			icon: tool.icon,
			run: () => {
				this.activeTool = tool.id;
			}
		})),
		{
			id: 'palette-toggle-snapping',
			label: t('toggleSnapping2'),
			keywords: 'magnet align snap',
			group: t('tools'),
			hint: 'S',
			icon: 'Magnet',
			run: () => {
				this.snappingEnabled = !this.snappingEnabled;
			}
		},
		{
			id: 'palette-toggle-ripple',
			label: t('toggleRippleMode2'),
			keywords: 'delete ripple edit',
			group: t('tools'),
			hint: 'R',
			icon: 'Workflow',
			run: () => {
				this.handleRippleModeToggle(!this.rippleMode);
			}
		},
		// insert (text + stickers)
		...TEXT_PRESETS.map((preset) => ({
			id: `palette-insert-${preset.id}`,
			label: t('addXText', { name: t(preset.name) }),
			keywords: `text title insert ${preset.category ? t(preset.category) : ''}`,
			group: t('insert'),
			icon: 'Type',
			run: () => this.applyResource(preset)
		})),
		...SHAPE_KINDS.map((shape) => ({
			id: `palette-insert-shape-${shape.kind}`,
			label: t('addXShape', { name: t(shape.label) }),
			keywords: `shape overlay insert ${shape.kind}`,
			group: t('insert'),
			icon: 'Square',
			run: () => this.addShape(shape.kind)
		})),
		...LOWER_THIRD_PRESETS.map((preset) => ({
			id: `palette-insert-lower-third-${preset.id}`,
			label: t('addLowerThirdX', { name: t(preset.labelKey) }),
			keywords: `lower third title preset insert ${preset.id}`,
			group: t('insert'),
			icon: 'Type',
			run: () => this.addLowerThird(preset.id)
		})),
		...STICKER_PRESETS.map((preset) => ({
			id: `palette-insert-${preset.id}`,
			label: t('addXSticker', { name: t(preset.name) }),
			keywords: `sticker symbol insert ${preset.category ? t(preset.category) : ''}`,
			group: t('insert'),
			icon: preset.sticker ? (stickerIconById[preset.sticker] ?? 'Star') : 'Star',
			run: () => this.applyResource(preset)
		})),
		// effects
		...EFFECT_PRESETS.map((preset) => ({
			id: `palette-effect-${preset.id}`,
			label: t('applyX', { name: t(preset.name) }),
			keywords: `${preset.kind} effect filter transition ${preset.category ? t(preset.category) : ''}`,
			group: t('effects'),
			icon: effectIconByPresetId[preset.id] ?? 'Sparkles',
			run: () => this.applyResource(preset)
		})),
		// captions
		{
			id: 'palette-generate-captions',
			label: t('generateCaptions2'),
			keywords: 'subtitle captions transcript',
			group: t('captions'),
			icon: 'Captions',
			run: () => {
				this.handleGenerateCaptions({
					transcript: '',
					presetId: CAPTION_PRESETS[0]?.id ?? ''
				});
			}
		},
		{
			id: 'palette-transcribe-media',
			label: t('transcribeMedia'),
			keywords: 'whisper speech to text subtitles auto captions',
			group: t('captions'),
			icon: 'AudioLines',
			disabled: () => this.isTranscribing,
			run: () => {
				void this.handleTranscribeMedia(CAPTION_PRESETS[0]?.id ?? '');
			}
		}
	]);

	openCommandPalette() {
		this.commandPaletteOpen = true;
	}

	openClipSearch() {
		this.clipSearchOpen = true;
	}

	selectClipFromSearch(clipId: string) {
		const track = this.tracks.find((candidate) =>
			candidate.clips.some((clip) => clip.id === clipId)
		);
		const clip = track?.clips.find((candidate) => candidate.id === clipId);
		if (!track || !clip) return;
		this.clipSearchOpen = false;
		this.currentTime = clip.startTime;
		this.selectedClipId = clip.id;
		this.selectedClipIds = [clip.id];
		this.requestTimelineCommand('reveal-clip', undefined, { clipId });
	}

	paletteBindings = $derived<ShortcutBinding[]>([
		{
			...key('find-clip'),
			description: t('findClip'),
			ignoreWhenTyping: true,
			onKeyDown: () => this.openClipSearch()
		},
		{
			...key('command-palette'),
			description: t('commandPalette'),
			ignoreWhenTyping: true,
			onKeyDown: () => this.openCommandPalette()
		}
	]);

	// ---- derived ----
	sortedVersions = $derived([...this.versions].sort((a, b) => b.createdAt - a.createdAt));
	exportResolution = $derived(getExportResolution(this.playerAspectRatio, this.exportQuality));
	exportPresetLabel = $derived(this.resolveExportPreset(this.exportPresetId)?.label ?? null);
	exportPercent = $derived(computeExportPercent(this.exportProgress));
	filteredVersions = $derived.by(() => {
		const query = this.versionSearchQuery.trim().toLowerCase();
		if (!query) return this.sortedVersions;
		return this.sortedVersions.filter((version) =>
			version.document.name.toLowerCase().includes(query)
		);
	});
	selectedClip = $derived(
		this.tracks.flatMap((track) => track.clips).find((clip) => clip.id === this.selectedClipId) ??
			null
	);
	selectedClipRoll = $derived(
		this.selectedClip ? getClipRollTarget(this.tracks, this.selectedClip.id) : null
	);
	selectedClipTrackLocked = $derived.by(() => {
		const clipId = this.selectedClip?.id;
		if (!clipId) return false;
		return this.tracks.some(
			(track) => track.locked && track.clips.some((clip) => clip.id === clipId)
		);
	});
	selectedTimelineClipCount = $derived(
		this.selectedClipIds.length > 0
			? this.selectedClipIds.length
			: this.selectedClipId
				? 1
				: 0
	);
	selectedClipSyncCandidateCount = $derived(this.collectClipSyncCandidates().length);
	selectedVisualClips = $derived.by(() => {
		const selectedIds =
			this.selectedClipIds.length > 0
				? this.selectedClipIds
				: this.selectedClipId
					? [this.selectedClipId]
					: [];
		const wanted = new Set(selectedIds);
		if (wanted.size === 0) return [] as Clip[];
		const entries: { clip: Clip; trackIndex: number; clipIndex: number }[] = [];
		this.tracks.forEach((track, trackIndex) => {
			if (track.type === 'audio') return;
			track.clips.forEach((clip, clipIndex) => {
				if (!wanted.has(clip.id)) return;
				if (!isVisualTimelineClip(clip, this.mediaAssets)) return;
				entries.push({ clip, trackIndex, clipIndex });
			});
		});
		entries.sort(
			(left, right) =>
				left.clip.startTime - right.clip.startTime ||
				left.trackIndex - right.trackIndex ||
				left.clipIndex - right.clipIndex
		);
		return entries.map((entry) => entry.clip);
	});
	captionTrackOptions = $derived.by(() =>
		this.tracks
			.filter((track) => hasCaptionPaletteClips(track))
			.map((track) => ({
				id: track.id,
				name: track.name,
				visible: isCaptionPaletteVisible(track),
				offset: sanitizeCaptionOffset(track.captionOffset)
			}))
	);
	activeCaptionTrack = $derived.by(() => {
		const captionTracks = this.tracks.filter(
			(track) => track.type === 'subtitle' && track.clips.some((clip) => clip.caption)
		);
		return (
			captionTracks.find((track) => track.id === this.captionTrackId) ?? captionTracks[0] ?? null
		);
	});
	activeCaptionTrackId = $derived(this.activeCaptionTrack?.id ?? null);
	captionSegments = $derived.by(() => {
		const track = this.activeCaptionTrack;
		if (!track) return [];
		return track.clips
			.filter((clip) => clip.caption)
			.sort((a, b) => a.startTime - b.startTime)
			.map((clip) => ({ text: clip.name, startTime: clip.startTime, duration: clip.duration }));
	});
	karaokeStyle = $derived.by(() => {
		const clip = this.tracks
			.filter((track) => track.type === 'subtitle')
			.flatMap((track) => track.clips)
			.find((item) => item.caption && item.textStyle);
		return {
			highlightColor: this.captionHighlightColor,
			position: getCaptionPositionFromY(clip?.visualTransform?.y ?? CAPTION_PRESETS[0].positionY)
		};
	});
	captionStyle = $derived.by(() => {
		const clip = this.tracks
			.filter((track) => track.type === 'subtitle')
			.flatMap((track) => track.clips)
			.find((item) => item.caption && item.textStyle);
		return {
			textStyle: clip?.textStyle ?? CAPTION_PRESETS[0].textStyle,
			positionY: clip?.visualTransform?.y ?? CAPTION_PRESETS[0].positionY
		};
	});
	editingSequenceClip = $derived(
		this.editingSequenceClipId
			? (this.tracks
					.flatMap((track) => track.clips)
					.find((clip) => clip.id === this.editingSequenceClipId) ?? null)
			: null
	);
	matchSources = $derived.by(() => {
		const sources: { id: string; name: string }[] = [];
		for (const track of this.tracks) {
			if (track.type === 'audio' || track.type === 'subtitle') continue;
			for (const clip of track.clips) {
				if (clip.id === this.selectedClipId || !clip.assetId) continue;
				const asset = this.mediaAssets.find((candidate) => candidate.id === clip.assetId);
				if (!asset || asset.kind === 'audio') continue;
				sources.push({ id: clip.id, name: clip.name });
			}
		}
		return sources;
	});
	objectTrackSources = $derived.by(() => {
		const sources: { id: string; name: string }[] = [];
		for (const track of this.tracks) {
			if (track.type === 'audio') continue;
			for (const clip of track.clips) {
				if (clip.id === this.selectedClipId || !clip.assetId) continue;
				const asset = this.mediaAssets.find((candidate) => candidate.id === clip.assetId);
				if (asset?.kind === 'video' && asset.src) {
					sources.push({ id: clip.id, name: clip.name });
				}
			}
		}
		return sources;
	});
	playerClipTime = $derived(
		this.selectedClip
			? Math.min(
					this.selectedClip.duration,
					Math.max(0, this.currentTime - this.selectedClip.startTime)
				)
			: 0
	);
	selectedClipIsAudio = $derived.by(() => {
		const clip = this.selectedClip;
		return Boolean(
			clip &&
			clip.assetId &&
			this.mediaAssets.some((asset) => asset.id === clip.assetId && asset.kind === 'audio')
		);
	});
	selectedClipHasAudio = $derived(
		Boolean(
			this.selectedClip?.assetId &&
			this.mediaAssets.some(
				(asset) =>
					asset.id === this.selectedClip?.assetId &&
					(asset.kind === 'audio' || asset.kind === 'video')
			)
		)
	);
	selectedClipAudioCrossfade = $derived(
		this.selectedClip ? getClipAudioCrossfadeInfo(this.tracks, this.selectedClip.id) : null
	);
	canApplySelectedAudioCrossfade = $derived.by(() => {
		const clipIds = this.getCrossfadeSelectionIds();
		if (clipIds.length === 0) return false;
		const assetsById = new Map(this.mediaAssets.map((asset) => [asset.id, asset]));
		return canApplyAudioCrossfade(
			this.tracks,
			clipIds,
			DEFAULT_AUDIO_CROSSFADE_DURATION,
			{
				isEligible: (clip) => {
					const asset = clip.assetId ? assetsById.get(clip.assetId) : null;
					return (
						asset?.playbackSupported !== false &&
						(asset?.kind === 'audio' || asset?.kind === 'video')
					);
				}
			}
		);
	});
	selectedHasAudioCrossfade = $derived(
		hasAudioCrossfadeForClips(this.tracks, this.getCrossfadeSelectionIds())
	);
	sourceAsset = $derived(this.mediaAssets.find((asset) => asset.id === this.sourceAssetId) ?? null);
	usedAssetIds = $derived([...collectTimelineAssetIds(this.tracks)]);
	paletteVersionCommands = $derived<PaletteCommand[]>(
		this.sortedVersions.slice(0, 5).map((version) => ({
			id: `palette-version-${version.id}`,
			label: version.document.name,
			keywords: 'restore snapshot version',
			group: t('versions'),
			hint: formatRelativeTime(version.createdAt),
			run: () => void this.restoreVersion(version)
		}))
	);
	paletteGroups = $derived.by(() => {
		const all = [...this.paletteCommands, ...this.paletteVersionCommands];
		const order: string[] = [];
		for (const cmd of all) {
			if (!order.includes(cmd.group)) order.push(cmd.group);
		}
		return order.map((group) => ({
			group,
			items: all.filter((cmd) => cmd.group === group)
		}));
	});

	selectedClipLinked = $derived(
		this.selectedClip ? getLinkedClipIds(this.tracks, this.selectedClip.id).length > 0 : false
	);
	sceneTargetClipIds = $derived.by(() => {
		const selectedIds =
			this.selectedClipIds.length > 0
				? this.selectedClipIds
				: this.selectedClipId
					? [this.selectedClipId]
					: [];
		const clips = this.tracks.flatMap((track) => track.clips);
		return [...new Set(selectedIds)].filter((id) => {
			const clip = clips.find((candidate) => candidate.id === id);
			if (
				!clip?.assetId ||
				clip.caption ||
				clip.textStyle ||
				clip.sticker ||
				clip.shapeStyle ||
				clip.frozen
			) {
				return false;
			}
			const asset = this.mediaAssets.find((candidate) => candidate.id === clip.assetId);
			return asset?.kind === 'video' && Boolean(asset.src);
		});
	});
	scenePreviewTimes = $derived(
		this.scenePreview
			? [...new Set(this.scenePreview.cuts.map((cut) => cut.time))].sort(
					(left, right) => left - right
				)
			: []
	);
	blackFramePreviewRanges = $derived(
		this.blackFramePreview
			? [...this.blackFramePreview.ranges].sort((left, right) => left.start - right.start)
			: []
	);

	// ---- methods ----

	toggleSidebar() {
		this.sidebarOpen = !this.sidebarOpen;
	}

	handleSlipClip(direction: ClipSlipDirection, step: ClipSlipStep) {
		const command =
			direction === 'backward'
				? step === 'second'
					? 'slip-back-second'
					: 'slip-back-frame'
				: step === 'second'
					? 'slip-forward-second'
					: 'slip-forward-frame';
		this.requestTimelineCommand(command);
	}

	canRollSelectedClip(direction: ClipRollDirection): boolean {
		const target = this.selectedClipRoll;
		if (!target || target.locked) return false;
		return direction === 'backward'
			? target.boundary > target.minBoundary + 1e-6
			: target.boundary < target.maxBoundary - 1e-6;
	}

	handleRollClip(direction: ClipRollDirection, step: ClipRollStep) {
		const command =
			direction === 'backward'
				? step === 'second'
					? 'roll-back-second'
					: 'roll-back-frame'
				: step === 'second'
					? 'roll-forward-second'
					: 'roll-forward-frame';
		this.requestTimelineCommand(command);
	}

	handleOpenClipTiming(clipId: string) {
		const track = this.tracks.find((candidate) =>
			candidate.clips.some((clip) => clip.id === clipId)
		);
		const clip = track?.clips.find((candidate) => candidate.id === clipId);
		if (!track || !clip) return;
		if (track.locked) {
			this.projectNotice = t('clipTimingLocked');
			return;
		}
		this.requestTimelineCommand('edit-timing', undefined, { clipId });
	}

	handleOpenClipReplaceMedia(clipId: string) {
		const track = this.tracks.find((candidate) =>
			candidate.clips.some((clip) => clip.id === clipId)
		);
		const clip = track?.clips.find((candidate) => candidate.id === clipId);
		if (!track || !clip) return;
		if (!isReplaceableMediaClip(clip)) {
			this.projectNotice = t('clipReplaceNotMedia');
			return;
		}
		if (track.locked) {
			this.projectNotice = t('clipReplaceLocked');
			return;
		}
		this.requestTimelineCommand('replace-media', undefined, { clipId });
	}

	requestTimelineCommand(
		command: TimelineCommandRequest['command'],
		times?: number[],
		extras?: Pick<
			TimelineCommandRequest,
			| 'markers'
			| 'historyLabel'
			| 'clipSyncPlacements'
			| 'clipSyncSkipped'
			| 'clipId'
			| 'markerId'
			| 'markerLabel'
		>
	) {
		this.commandRequest = {
			id: this.createEntityId('timeline-command'),
			command,
			...(times ? { times } : {}),
			...(extras?.markers ? { markers: extras.markers } : {}),
			...(extras?.historyLabel ? { historyLabel: extras.historyLabel } : {}),
			...(extras?.clipSyncPlacements ? { clipSyncPlacements: extras.clipSyncPlacements } : {}),
			...(extras?.clipSyncSkipped ? { clipSyncSkipped: extras.clipSyncSkipped } : {}),
			...(extras?.clipId ? { clipId: extras.clipId } : {}),
			...(extras?.markerId ? { markerId: extras.markerId } : {}),
			...(extras?.markerLabel !== undefined ? { markerLabel: extras.markerLabel } : {})
		};
	}

	createEntityId(prefix: string): string {
		this.entitySequence += 1;
		return `${prefix}-${Date.now()}-${this.entitySequence}`;
	}

	addTimelineClip(
		name: string,
		clipDuration = DEFAULT_ASSET_DURATION,
		targetTrackId?: string,
		startTime = this.currentTime,
		assetId?: string,
		trackType: TrackType = 'video',
		textStyle?: TextStyle,
		sticker?: string,
		sourceDuration?: number,
		createTrack = false,
		trackName?: string,
		textAnimation?: TextAnimation,
		shapeStyle?: ShapeStyle
	) {
		const duration = Number.isFinite(clipDuration)
			? Math.max(clipDuration, 1 / FRAME_RATE)
			: DEFAULT_ASSET_DURATION;
		const styledTextStyle =
			textStyle && this.appliedBrand
				? { ...textStyle, fontFamily: this.appliedBrand.fontFamily }
				: textStyle;
		const clipId = this.createEntityId('clip');
		const clip: Clip = {
			id: clipId,
			name,
			startTime: roundToFrame(startTime),
			duration,
			assetId,
			sourceInstanceId: clipId,
			sourceDuration,
			textStyle: styledTextStyle,
			textAnimation,
			shapeStyle,
			sticker,
			stickerColor: sticker ? '#ffffff' : undefined
		};
		this.clipInsertRequest = {
			id: this.createEntityId('clip-insert'),
			clips: [clip],
			targetTrackId,
			trackType,
			createTrack,
			trackName
		};
		nextStep.show('nextStepAfterLayer', 'stickers');
	}

	applyResource(resource: EditorResource) {
		if (resource.kind === 'text' && resource.textStyle) {
			const brandLowerThird =
				this.appliedBrand && resource.textAnimation?.startsWith('lower-third')
					? buildBrandLowerThirdPreset(this.appliedBrand, resource.id)
					: null;
			this.addTimelineClip(
				t(resource.name),
				DEFAULT_ASSET_DURATION,
				undefined,
				this.currentTime,
				undefined,
				'video',
				brandLowerThird?.textStyle ?? resource.textStyle,
				undefined,
				undefined,
				true,
				t(resource.name),
				brandLowerThird?.textAnimation ?? resource.textAnimation
			);
			return;
		}
		if (resource.kind === 'stickers' && resource.sticker) {
			this.addTimelineClip(
				t(resource.name),
				DEFAULT_ASSET_DURATION,
				undefined,
				this.currentTime,
				undefined,
				'video',
				undefined,
				resource.sticker,
				undefined,
				true,
				t(resource.name)
			);
			return;
		}
		if (!this.selectedClipId) {
			this.projectNotice = t('selectAnUnlockedClipBeforeApplyingAnEffect');
			return;
		}
		this.effectRequest = { id: this.createEntityId('effect-request'), presetId: resource.id };
	}

	applyCustomEffect(presetId: string) {
		const preset = this.customEffects.find((candidate) => candidate.id === presetId);
		if (!preset) return;
		if (!this.selectedClipId) {
			this.projectNotice = t('selectAnUnlockedClipBeforeApplyingAnEffect');
			return;
		}
		this.effectRequest = {
			id: this.createEntityId('effect-request'),
			presetId: preset.id,
			custom: createCustomEffectSnapshot(preset)
		};
	}

	// an unlocked subtitle track without captions is free for titles
	findTitleTrack() {
		return this.tracks.find(
			(track) => track.type === 'subtitle' && !track.clips.some((clip) => clip.caption)
		);
	}

	// overlay title: starts at the playhead, above the picture, three seconds long
	addTitle(title = t('yourTextHere')) {
		const track = this.findTitleTrack();
		this.addTimelineClip(
			title,
			TITLE_DEFAULT_DURATION,
			track?.id,
			this.currentTime,
			undefined,
			'subtitle',
			{ ...DEFAULT_TITLE_TEXT_STYLE },
			undefined,
			undefined,
			!track,
			track?.name ?? t('title')
		);
	}

	// overlay shape: starts at the playhead on the title track, three seconds long
	addShape(kind: ShapeKind) {
		const track = this.findTitleTrack();
		this.addTimelineClip(
			getShapeLabel(kind),
			TITLE_DEFAULT_DURATION,
			track?.id,
			this.currentTime,
			undefined,
			'subtitle',
			undefined,
			undefined,
			undefined,
			!track,
			track?.name ?? t('title'),
			undefined,
			createShapeStyle(kind)
		);
	}

	// lower-third preset: editable title text plus its background shape, built
	// together at the playhead and inserted as one undo step
	addLowerThird(presetId: LowerThirdPresetId) {
		const preset = getLowerThirdPreset(presetId);
		if (!preset) return;
		const shapeTrackName = t('lowerThirdShapeTrack');
		const clips = buildLowerThirdClips(presetId, {
			ids: { shapeId: this.createEntityId('clip'), textId: this.createEntityId('clip') },
			startTime: roundToFrame(this.currentTime),
			shapeName: t('lowerThirdBackground', { name: t(preset.labelKey) })
		});
		if (!clips) return;
		const [shapeClip, textClip] = clips;
		const rangeFree = (candidate: Track) =>
			!candidate.locked &&
			candidate.clips.every(
				(clip) =>
					clip.startTime + clip.duration <= textClip.startTime + 1e-4 ||
					clip.startTime >= textClip.startTime + textClip.duration - 1e-4
			);
		const titleTrack = this.tracks.find(
			(track) =>
				track.type === 'subtitle' &&
				track.name !== shapeTrackName &&
				!track.clips.some((clip) => clip.caption) &&
				rangeFree(track)
		);
		const shapeTrack = this.tracks.find(
			(track) => track.type === 'subtitle' && track.name === shapeTrackName && rangeFree(track)
		);
		// overlay tracks sit above the picture: insert new title/shape tracks at
		// the top of the stack instead of below an existing video track
		const titleTrackIndex = titleTrack ? this.tracks.indexOf(titleTrack) : -1;
		const shapeTrackIndex = shapeTrack ? this.tracks.indexOf(shapeTrack) : -1;
		const titleInsertIndex = titleTrack
			? undefined
			: shapeTrack
				? shapeTrackIndex
				: 0;
		const shapeInsertIndex = shapeTrack
			? undefined
			: titleTrack
				? titleTrackIndex + 1
				: 1;
		this.clipInsertRequest = {
			id: this.createEntityId('clip-insert'),
			clips: [textClip],
			targetTrackId: titleTrack?.id,
			trackType: 'subtitle',
			createTrack: !titleTrack,
			trackName: titleTrack?.name ?? t('title'),
			trackIndex: titleInsertIndex,
			linkedClips: {
				clips: [shapeClip],
				trackType: 'subtitle',
				targetTrackId: shapeTrack?.id,
				createTrack: !shapeTrack,
				trackName: shapeTrackName,
				trackIndex: shapeInsertIndex
			},
			historyLabel: 'historyLowerThird'
		};
	}

	// text typed on the canvas: one undo step, name and body stay in sync
	updateTitleText(clipId: string, text: string) {
		this.handleClipPropertyChange(clipId, (clip) => ({
			...clip,
			name: text,
			textStyle: clip.textStyle ? { ...clip.textStyle, text } : clip.textStyle
		}));
	}

	// the preview edits a title live; the sidebar commits the whole result through
	// handleClipPropertyChange so one edit is one undo step
	updateSelectedClipProperty(updater: (clip: Clip) => Clip) {
		if (!this.selectedClipId) return;
		this.handleClipPropertyChange(this.selectedClipId, updater);
	}
	createDefaultText() {
		const preset = TEXT_PRESETS[0];
		this.addTimelineClip(
			t(preset.name),
			DEFAULT_ASSET_DURATION,
			undefined,
			this.currentTime,
			undefined,
			'video',
			preset.textStyle,
			undefined,
			undefined,
			true,
			t(preset.name)
		);
	}

	findCaptionSourceWindow(): {
		startTime: number;
		duration: number;
		assetId: string;
		name: string;
	} | null {
		const allClips = this.tracks.flatMap((track) => track.clips);
		const selectedMediaClip =
			allClips.find((clip) => clip.id === this.selectedClipId && Boolean(clip.assetId)) ?? null;
		if (selectedMediaClip?.assetId) {
			return {
				startTime: selectedMediaClip.startTime,
				duration: selectedMediaClip.duration,
				assetId: selectedMediaClip.assetId,
				name: selectedMediaClip.name
			};
		}
		const playheadMediaClip =
			allClips.find(
				(clip) =>
					Boolean(clip.assetId) &&
					this.currentTime >= clip.startTime &&
					this.currentTime < clip.startTime + clip.duration
			) ?? null;
		if (playheadMediaClip?.assetId) {
			return {
				startTime: playheadMediaClip.startTime,
				duration: playheadMediaClip.duration,
				assetId: playheadMediaClip.assetId,
				name: playheadMediaClip.name
			};
		}
		return null;
	}

	insertCaptionSegments(
		segments: CaptionSegment[],
		preset: CaptionPreset,
		options?: { language?: string; trackName?: string; muteTrackIds?: string[] }
	) {
		const effectivePreset = this.appliedBrand
			? buildBrandCaptionPreset(this.appliedBrand, preset.id)
			: preset;
		const clips = buildCaptionClips(segments, effectivePreset, (prefix) =>
			this.createEntityId(prefix)
		);
		const trackId = this.createEntityId('track');
		const language =
			options?.language ??
			detectCaptionLanguage(segments.map((segment) => segment.text)) ??
			undefined;
		this.clipInsertRequest = {
			id: this.createEntityId('clip-insert'),
			clips,
			trackType: 'subtitle',
			createTrack: true,
			trackName: options?.trackName ?? t('captions'),
			trackId,
			...(language ? { trackLanguage: language } : {}),
			...(options?.muteTrackIds?.length ? { muteTrackIds: options.muteTrackIds } : {})
		};
		this.captionTrackId = trackId;
		this.projectNotice = `Captions added (${clips.length} segments)`;
		nextStep.show('nextStepAfterCaptions', 'transcript');
	}

	handleCaptionSegmentsChange(segments: CaptionSegment[]) {
		const track = this.activeCaptionTrack;
		if (!track) {
			this.insertCaptionSegments(segments, CAPTION_PRESETS[0]);
			return;
		}
		const existingCaptions = track.clips
			.filter((clip) => clip.caption)
			.sort((a, b) => a.startTime - b.startTime);
		const template = existingCaptions[0];
		const nextCaptions = segments.map((segment, index) => {
			const existing = existingCaptions[index];
			if (existing) {
				return {
					...existing,
					name: segment.text,
					startTime: segment.startTime,
					duration: segment.duration
				};
			}
			return {
				...buildCaptionClips([segment], CAPTION_PRESETS[0], (prefix) =>
					this.createEntityId(prefix)
				)[0],
				textStyle: template?.textStyle ?? CAPTION_PRESETS[0].textStyle,
				visualTransform: template?.visualTransform
			};
		});
		const captionIds = new SvelteSet(existingCaptions.map((clip) => clip.id));
		this.tracks = this.tracks.map((candidate) =>
			candidate.id === track.id
				? {
						...candidate,
						clips: [
							...candidate.clips.filter((clip) => !captionIds.has(clip.id)),
							...nextCaptions
						].sort((a, b) => a.startTime - b.startTime)
					}
				: candidate
		);
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	// split long one-line captions into two balanced lines in one undo step;
	// selected captions win, otherwise the whole active caption track is balanced
	handleBalanceCaptionLines() {
		const track = this.activeCaptionTrack;
		const captions = track ? track.clips.filter((clip) => clip.caption) : [];
		if (captions.length === 0) {
			this.projectNotice = t('noCaptionsNeededBalancing');
			return;
		}
		const selectedIds = new Set(
			this.selectedClipIds.length > 0
				? this.selectedClipIds
				: this.selectedClipId
					? [this.selectedClipId]
					: []
		);
		const selectedCaptions = captions.filter((clip) => selectedIds.has(clip.id));
		const targets = selectedCaptions.length > 0 ? selectedCaptions : captions;
		const balancedTextById = new Map<string, string>();
		for (const clip of targets) {
			const balanced = balanceCaptionText(
				clip.name,
				getCaptionMaxLineLength(clip.textStyle?.fontSize)
			);
			if (balanced !== clip.name) balancedTextById.set(clip.id, balanced);
		}
		const balancedCount = balancedTextById.size;
		if (balancedCount === 0) {
			this.projectNotice = t('noCaptionsNeededBalancing');
			return;
		}
		this.flushClipPropertyChange();
		this.clipPropertyBatchRequest = {
			id: this.createEntityId('caption-balance'),
			clipIds: [...balancedTextById.keys()],
			updater: (clip) => {
				const name = balancedTextById.get(clip.id);
				return name === undefined ? clip : { ...clip, name };
			},
			historyLabel: 'historyEdit'
		};
		this.projectNotice = t('captionsBalanced', { count: balancedCount });
	}

	// find/replace over the active caption track's clips in one undo step
	handleReplaceCaptionText(search: string, replacement: string) {
		const track = this.activeCaptionTrack;
		const captions = track ? track.clips.filter((clip) => clip.caption) : [];
		const plan = planCaptionReplace(
			captions.map((clip) => clip.name),
			search,
			replacement
		);
		if (plan.changedLines === 0) {
			this.projectNotice = t(
				plan.matches > 0 ? 'captionReplaceNoChanges' : 'noCaptionMatches'
			);
			return;
		}
		const replacedById = new Map<string, string>();
		captions.forEach((clip, index) => {
			const entry = plan.entries[index];
			if (entry && entry.matches > 0 && entry.text !== clip.name) {
				replacedById.set(clip.id, entry.text);
			}
		});
		this.flushClipPropertyChange();
		this.clipPropertyBatchRequest = {
			id: this.createEntityId('caption-replace'),
			clipIds: [...replacedById.keys()],
			updater: (clip) => {
				const name = replacedById.get(clip.id);
				return name === undefined ? clip : { ...clip, name };
			},
			historyLabel: 'historyReplaceCaptions'
		};
		this.projectNotice = t('captionsReplaced', {
			matches: plan.matches,
			lines: plan.changedLines
		});
	}

	// text-based editing: cut the ranges the user deleted from the transcript out
	// of the video clip, ripple the track and keep the caption track in sync
	applyTranscriptCut(ranges: { start: number; end: number }[]): { removedSeconds: number } | null {
		const mediaClips = this.tracks
			.filter((track) => track.type === 'video' && !track.locked)
			.flatMap((track) => track.clips.filter((clip) => !clip.caption));
		const merged: { start: number; end: number }[] = [];
		for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
			const last = merged.at(-1);
			if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
			else merged.push({ start: range.start, end: range.end });
		}
		const first = merged[0];
		if (!first) return null;
		const covered = merged.every((range) =>
			mediaClips.some(
				(clip) =>
					clip.startTime <= range.start + 1e-4 && clip.startTime + clip.duration >= range.end - 1e-4
			)
		);
		if (!covered) {
			this.projectNotice = t('noClipUnderTheDeletedWords');
			return null;
		}
		const removedSoFar = merged.reduce((sum, range) => sum + (range.end - range.start), 0);
		this.trackCutRequest = {
			id: this.createEntityId('track-cut'),
			ranges: merged
		};
		return { removedSeconds: removedSoFar };
	}

	// filler cleanup: cut the chosen filler words in one undo step and report
	// how much was removed
	applyFillerCleanup(payload: { ranges: { start: number; end: number }[]; wordCount: number }) {
		const result = this.applyTranscriptCut(payload.ranges);
		if (!result) return false;
		this.projectNotice = t('fillerCleanupDone', {
			words: payload.wordCount,
			seconds: result.removedSeconds.toFixed(2)
		});
		return true;
	}

	applyCaptionStyle(textStyle: TextStyle, positionY: number) {
		const y = Math.max(0, Math.min(100, positionY));
		let changed = false;
		this.tracks = this.tracks.map((track) => {
			if (track.type !== 'subtitle') return track;
			return {
				...track,
				clips: track.clips.map((clip) => {
					if (!clip.caption) return clip;
					changed = true;
					return {
						...clip,
						textStyle: { ...textStyle },
						visualTransform: {
							...(clip.visualTransform ?? {
								x: 50,
								y,
								scale: 1,
								rotation: 0,
								flipX: false,
								flipY: false,
								blendMode: 'normal'
							}),
							x: 50,
							y
						}
					};
				})
			};
		});
		if (changed) {
			this.isSaved = false;
			this.autoSaveBlocked = false;
		}
	}

	async applyBrandKit(kit: BrandKit, logoBlob: Blob | null) {
		const clean = sanitizeBrandKit(kit);
		if (!clean) return;
		this.appliedBrand = cloneBrandKit(clean);
		this.captionBurnIn = true;
		this.captionHighlightColor = clean.palette.accent;
		const captionPreset = buildBrandCaptionPreset(clean);
		const lowerThird = buildBrandLowerThirdPreset(clean);
		this.tracks = this.tracks.map((track) => ({
			...track,
			clips: track.clips.map((clip) => {
				if (clip.caption) {
					return {
						...clip,
						textStyle: { ...captionPreset.textStyle },
						visualTransform: {
							...clip.visualTransform,
							x: 50,
							y: captionPreset.positionY,
							scale: clip.visualTransform?.scale ?? 1,
							rotation: clip.visualTransform?.rotation ?? 0,
							flipX: clip.visualTransform?.flipX ?? false,
							flipY: clip.visualTransform?.flipY ?? false,
							blendMode: clip.visualTransform?.blendMode ?? 'normal'
						}
					};
				}
				if (!clip.textStyle) return clip;
				const isLowerThird =
					clip.textAnimation === 'lower-third-slide' ||
					clip.textAnimation === 'lower-third-pop';
				if (isLowerThird) {
					return {
						...clip,
						textStyle: { ...lowerThird.textStyle },
						textAnimation: lowerThird.textAnimation
					};
				}
				return {
					...clip,
					textStyle: { ...clip.textStyle, fontFamily: clean.fontFamily }
				};
			})
		}));

		let logoAdded = false;
		let logoOnTimeline = false;
		if (logoBlob && clean.logo) {
			const assetId = `brand-logo-${clean.logo.id}`;
			const existingClip = this.tracks.some((track) =>
				track.clips.some((clip) => clip.assetId === assetId)
			);
			let asset = this.mediaAssets.find((candidate) => candidate.id === assetId) ?? null;
			if (!existingClip || !asset || !asset.src) {
				if (!asset || !asset.src) {
					const src = URL.createObjectURL(logoBlob);
					const baseAsset: MediaAsset = asset ?? {
						id: assetId,
						name: t('brandLogo'),
						kind: 'image',
						src,
						mimeType: clean.logo.mimeType,
						size: logoBlob.size,
						duration: null,
						width: null,
						height: null,
						playbackSupported: true,
						createdAt: Date.now(),
						folderId: null
					};
					try {
						asset = await inspectMediaAsset({
							...baseAsset,
							src,
							mimeType: clean.logo.mimeType,
							size: logoBlob.size,
							playbackSupported: true
						});
					} catch {
						asset = {
							...baseAsset,
							src,
							mimeType: clean.logo.mimeType,
							size: logoBlob.size,
							playbackSupported: true
						};
					}
					const exists = this.mediaAssets.some((candidate) => candidate.id === assetId);
					this.mediaAssets = exists
						? this.mediaAssets.map((candidate) =>
								candidate.id === assetId ? asset! : candidate
							)
						: [...this.mediaAssets, asset];
				}
				if (!existingClip && asset) {
					const duration = roundToFrame(
						this.timelineContentEnd > 0
							? Math.max(this.timelineContentEnd, 1 / FRAME_RATE)
							: 5
					);
					const clipId = this.createEntityId('clip');
					const logoClip: Clip = {
						id: clipId,
						name: t('brandLogo'),
						startTime: 0,
						duration,
						assetId: asset.id,
						sourceInstanceId: clipId,
						visualTransform: { ...BRAND_LOGO_TRANSFORM }
					};
					const logoTrack: Track = {
						id: this.createEntityId('track'),
						name: t('brandLogo'),
						type: 'video',
						color: TRACK_COLOR_SEQUENCE[this.tracks.length % TRACK_COLOR_SEQUENCE.length] ?? 'blue',
						clips: [logoClip],
						muted: false,
						locked: false,
						volume: 1,
						pan: 0
					};
					const firstNonVideo = this.tracks.findIndex((track) => track.type !== 'video');
					this.tracks =
						firstNonVideo === -1
							? [...this.tracks, logoTrack]
							: [
									...this.tracks.slice(0, firstNonVideo),
									logoTrack,
									...this.tracks.slice(firstNonVideo)
								];
					this.selectedClipId = logoClip.id;
					this.selectedClipIds = [logoClip.id];
					if (window.innerWidth >= 1280) this.propertiesPanelOpen = true;
					logoAdded = true;
				}
			}
			logoOnTimeline = existingClip || logoAdded;
		}

		this.isSaved = false;
		this.autoSaveBlocked = false;
		this.projectNotice = t('brandKitApplied');
		nextStep.show(
			logoOnTimeline ? 'nextStepAfterBrandLogo' : 'nextStepAfterBrandStyle',
			logoOnTimeline ? 'stickers' : 'colour'
		);
	}

	silenceThresholdDb = $state(DEFAULT_SILENCE_OPTIONS.thresholdDb);
	silenceMinDuration = $state(DEFAULT_SILENCE_OPTIONS.minDuration);
	isDetectingSilence = $state(false);

	// silence cut: scan the selected clip's audio and cut the quiet stretches
	async applySilenceCut() {
		const clip = this.selectedClip;
		if (!clip || this.isDetectingSilence) return;
		if (clip.caption) {
			this.projectNotice = t('selectAVideoOrAudioClipToCutSilence');
			return;
		}
		const track = this.tracks.find((item) => item.clips.some((entry) => entry.id === clip.id));
		if (!track || track.locked) {
			this.projectNotice = t('silenceCutLockedTrack');
			return;
		}
		const asset = this.mediaAssets.find((item) => item.id === clip.assetId);
		if (!asset?.src) {
			this.projectNotice = t('thisClipHasNoAudioToScan');
			return;
		}
		const options = {
			thresholdDb: Math.max(-80, Math.min(-5, this.silenceThresholdDb)),
			minDuration: Math.max(0.1, Math.min(10, this.silenceMinDuration))
		};
		this.isDetectingSilence = true;
		let ranges: { start: number; end: number }[] = [];
		try {
			ranges = await analyzeClipSilence(asset.src, options);
		} catch (error) {
			this.projectNotice = error instanceof Error ? error.message : t('couldNotReadTheClipAudio');
			this.isDetectingSilence = false;
			return;
		}
		this.isDetectingSilence = false;
		const cutRanges = getClipSilenceCutRanges(ranges, clip);
		if (cutRanges.length === 0) {
			this.projectNotice = ranges.length > 0
				? t('noSilenceLeftToRemove')
				: t('noSilenceFoundWithTheseSettings');
			return;
		}
		const saved = cutRanges.reduce((sum, range) => sum + (range.end - range.start), 0);
		this.silenceCutRequest = {
			id: this.createEntityId('silence-cut'),
			clipId: clip.id,
			ranges: cutRanges
		};
		this.projectNotice = t('cutSilentRanges', {
			count: cutRanges.length,
			seconds: saved.toFixed(2)
		});
		nextStep.show('nextStepAfterSilence', 'cut');
	}

	// silence markers: scan the selected clip's audio and mark the silent
	// ranges' start and end without cutting the clip
	async applySilenceMarkers() {
		const clip = this.selectedClip;
		if (!clip || this.isDetectingSilence) return;
		if (clip.caption) {
			this.projectNotice = t('selectAVideoOrAudioClipToCutSilence');
			return;
		}
		const asset = this.mediaAssets.find((item) => item.id === clip.assetId);
		if (!asset?.src) {
			this.projectNotice = t('thisClipHasNoAudioToScan');
			return;
		}
		const options = {
			thresholdDb: Math.max(-80, Math.min(-5, this.silenceThresholdDb)),
			minDuration: Math.max(0.1, Math.min(10, this.silenceMinDuration))
		};
		this.isDetectingSilence = true;
		let ranges: { start: number; end: number }[] = [];
		try {
			ranges = await analyzeClipSilence(asset.src, options);
		} catch (error) {
			this.projectNotice = error instanceof Error ? error.message : t('couldNotReadTheClipAudio');
			this.isDetectingSilence = false;
			return;
		}
		this.isDetectingSilence = false;
		const plan = planSilenceMarkers(ranges, clip, FRAME_RATE);
		if (plan.times.length === 0) {
			this.projectNotice = t('noSilenceFoundWithTheseSettings');
			return;
		}
		this.requestTimelineCommand('add-silence-markers', plan.times, {
			historyLabel: 'historyAddSilenceMarkers'
		});
	}

	beatResult = $state<{ clipId: string; bpm: number; beats: number[] } | null>(null);
	isDetectingBeats = $state(false);
	activeBeatResult = $derived(
		this.beatResult && this.selectedClip?.id === this.beatResult.clipId ? this.beatResult : null
	);

	// beat detection: scan the selected clip's audio and keep the detected
	// beat positions in timeline time for the properties panel actions
	async detectClipBeats() {
		const clip = this.selectedClip;
		if (!clip || this.isDetectingBeats) return;
		const asset = clip.assetId
			? this.mediaAssets.find((item) => item.id === clip.assetId)
			: undefined;
		if (!asset?.src) {
			this.projectNotice = t('selectAVideoOrAudioClipToDetectBeats');
			return;
		}
		this.isDetectingBeats = true;
		this.beatResult = null;
		let analysis: BeatDetectionResult;
		try {
			analysis = await analyzeClipBeats(asset.src);
		} catch {
			this.isDetectingBeats = false;
			this.projectNotice = t('thisFileHasNoDecodableAudioTrack');
			return;
		}
		this.isDetectingBeats = false;
		if (analysis.status === 'silent') {
			this.projectNotice = t('clipIsSilentNoBeats');
			return;
		}
		if (analysis.status !== 'ok' || analysis.beats.length === 0) {
			this.projectNotice = t('noBeatsDetectedInThisClip');
			return;
		}
		const beats = mapBeatsToClip(analysis.beats, clip, FRAME_RATE);
		if (beats.length === 0) {
			this.projectNotice = t('noBeatsInSelectedClipRange');
			return;
		}
		const bpm = Math.round(analysis.bpm * 10) / 10;
		this.beatResult = { clipId: clip.id, bpm, beats };
		this.projectNotice = t('beatsDetectedNotice', { bpm, count: beats.length });
	}

	addBeatMarkers() {
		const result = this.activeBeatResult;
		if (!result || result.beats.length === 0) return;
		this.requestTimelineCommand('add-markers', result.beats);
	}

	addChapterMarkers(chapters: SuggestedChapter[]) {
		if (chapters.length === 0) return;
		this.requestTimelineCommand('add-markers', undefined, {
			markers: chapters.map((chapter) => ({ time: chapter.start, label: chapter.title })),
			historyLabel: 'historyAddChapters'
		});
	}

	splitAtBeats() {
		const result = this.activeBeatResult;
		if (!result || result.beats.length === 0) return;
		this.requestTimelineCommand('split-at-times', result.beats);
	}

	// multi-camera sync: selected clips with audio are aligned by correlating
	// their energy envelopes against the earliest-starting selected clip
	private collectClipSyncCandidates() {
		const selectedIds =
			this.selectedClipIds.length > 0
				? this.selectedClipIds
				: this.selectedClipId
					? [this.selectedClipId]
					: [];
		if (selectedIds.length === 0) return [] as { clip: Clip; track: Track; asset: MediaAsset }[];
		const wanted = new Set(selectedIds);
		const assetsById = new Map(this.mediaAssets.map((asset) => [asset.id, asset]));
		const entries: { clip: Clip; track: Track; asset: MediaAsset }[] = [];
		for (const track of this.tracks) {
			if (track.locked) continue;
			for (const clip of track.clips) {
				if (!wanted.has(clip.id)) continue;
				if (clip.audioMuted === true) continue;
				if (!clip.assetId) continue;
				const asset = assetsById.get(clip.assetId);
				if (!asset || !asset.src || asset.playbackSupported === false) continue;
				if (asset.kind !== 'video' && asset.kind !== 'audio') continue;
				entries.push({ clip, track, asset });
			}
		}
		return entries;
	}

	cancelClipSync() {
		this.clipSyncAbortController?.abort();
	}

	async syncSelectedClipsByAudio() {
		if (this.isSyncingClips) {
			this.projectNotice = t('clipSyncAlreadyRunning');
			return;
		}
		const candidates = this.collectClipSyncCandidates();
		if (candidates.length < 2) {
			this.projectNotice = t('clipSyncNeedsTwoAudioClips');
			return;
		}
		const selectedOrder = new Map(
			(this.selectedClipIds.length > 0
				? this.selectedClipIds
				: this.selectedClipId
					? [this.selectedClipId]
					: []
			).map((id, index) => [id, index])
		);
		candidates.sort(
			(left, right) =>
				left.clip.startTime - right.clip.startTime ||
				(selectedOrder.get(left.clip.id) ?? 0) - (selectedOrder.get(right.clip.id) ?? 0)
		);
		const [reference, ...others] = candidates;
		const controller = new AbortController();
		this.clipSyncAbortController = controller;
		this.isSyncingClips = true;
		this.clipSyncProgress = 0;
		const totalSteps = candidates.length + others.length;
		let completedSteps = 0;
		const bump = () => {
			completedSteps += 1;
			this.clipSyncProgress = Math.min(
				99,
				Math.round((completedSteps / Math.max(1, totalSteps)) * 100)
			);
		};
		const decodedAssets = new Map<string, { mono: Float32Array; sampleRate: number } | null>();
		const loadAssetAudio = async (asset: MediaAsset) => {
			if (decodedAssets.has(asset.id)) return decodedAssets.get(asset.id) ?? null;
			try {
				const buffer = await decodeAudioBuffer(asset.src);
				const result = { mono: mixBufferToMono(buffer), sampleRate: buffer.sampleRate };
				decodedAssets.set(asset.id, result);
				return result;
			} catch {
				decodedAssets.set(asset.id, null);
				return null;
			}
		};
		const buildEnvelope = async (candidate: (typeof candidates)[number]) => {
			const decoded = await loadAssetAudio(candidate.asset);
			if (!decoded) return null;
			const windowSamples = extractClipAudioWindow(decoded.mono, decoded.sampleRate, {
				sourceStart: candidate.clip.sourceStart ?? 0,
				sourceDuration: getClipSourceOffset(candidate.clip, candidate.clip.duration),
				timelineDuration: candidate.clip.duration,
				reversed: candidate.clip.reversed === true
			});
			return computeEnergyEnvelope(windowSamples, decoded.sampleRate);
		};
		const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
		const placements: NonNullable<TimelineCommandRequest['clipSyncPlacements']> = [];
		let skipped = 0;
		let matched = 0;
		try {
			const referenceEnvelope = await buildEnvelope(reference);
			bump();
			if (controller.signal.aborted) {
				this.projectNotice = t('clipSyncCancelled');
				return;
			}
			if (!referenceEnvelope || referenceEnvelope.silent || referenceEnvelope.values.length < 8) {
				this.projectNotice = t('clipSyncNoUsableAudio');
				return;
			}
			await yieldToUi();
			for (const candidate of others) {
				if (controller.signal.aborted) {
					this.projectNotice = t('clipSyncCancelled');
					return;
				}
				const envelope = await buildEnvelope(candidate);
				bump();
				if (!envelope) {
					skipped += 1;
				} else {
					const lag = estimateEnvelopeLag(referenceEnvelope, envelope);
					if (lag.status === 'ok') {
						matched += 1;
						const nextStart = Math.max(
							0,
							roundToFrame(reference.clip.startTime + lag.lagSeconds)
						);
						if (Math.abs(nextStart - candidate.clip.startTime) > 1e-4) {
							placements.push({ clipId: candidate.clip.id, startTime: nextStart });
						}
					} else {
						skipped += 1;
					}
				}
				bump();
				await yieldToUi();
			}
		} catch {
			this.projectNotice = t('clipSyncFailed');
			return;
		} finally {
			this.isSyncingClips = false;
			this.clipSyncProgress = 0;
			this.clipSyncAbortController = null;
		}
		if (controller.signal.aborted) {
			this.projectNotice = t('clipSyncCancelled');
			return;
		}
		if (placements.length === 0) {
			this.projectNotice =
				matched > 0
					? t('clipsAlreadySynced')
					: skipped > 0
						? t('clipSyncFailedLowConfidence')
						: t('clipSyncNoUsableAudio');
			return;
		}
		this.requestTimelineCommand('sync-clips', undefined, {
			clipSyncPlacements: placements,
			clipSyncSkipped: skipped,
			historyLabel: 'historySync'
		});
	}

	// scene detection: scan the selected visual clip(s), preview the cut points
	// on the timeline, and split only after the user confirms
	async detectScenes() {
		if (this.isDetectingScenes) return;
		const targetIds = this.sceneTargetClipIds;
		if (targetIds.length === 0) {
			this.projectNotice = t('selectAVideoClipToDetectScenes');
			return;
		}
		this.scenePreview = null;
		this.isDetectingScenes = true;
		this.sceneDetectProgress = 0;
		const controller = new AbortController();
		this.sceneAbortController = controller;
		const threshold = Math.min(
			MAX_SCENE_THRESHOLD,
			Math.max(MIN_SCENE_THRESHOLD, this.sceneThreshold)
		);
		const cuts: { clipId: string; time: number; score: number }[] = [];
		try {
			for (const [index, clipId] of targetIds.entries()) {
				if (controller.signal.aborted) return;
				const clip = this.tracks
					.flatMap((track) => track.clips)
					.find((candidate) => candidate.id === clipId);
				if (!clip?.assetId) continue;
				const asset = this.mediaAssets.find((candidate) => candidate.id === clip.assetId);
				if (!asset?.src) continue;
				const sourceCuts = await analyzeClipScenes(asset.src, {
					sourceStart: getClipSourceTime(clip, 0),
					sourceEnd: getClipSourceTime(clip, clip.duration),
					threshold,
					signal: controller.signal,
					onProgress: (progress) => {
						if (this.sceneAbortController !== controller) return;
						this.sceneDetectProgress = (index + progress) / targetIds.length;
					}
				});
				if (controller.signal.aborted) return;
				const mapped = mapSourceSceneCuts(
					sourceCuts,
					clip,
					(clipTime) => getClipSourceTime(clip, clipTime),
					{
						frameRate: FRAME_RATE,
						minSegmentDuration: MIN_SCENE_SEGMENT_DURATION
					}
				);
				for (const cut of mapped) cuts.push({ clipId, time: cut.time, score: cut.score });
			}
			if (controller.signal.aborted) return;
			if (cuts.length === 0) {
				this.projectNotice = t('noSceneChangesFound');
				return;
			}
			cuts.sort((left, right) => left.time - right.time);
			this.scenePreview = {
				id: this.createEntityId('scene-preview'),
				cuts: cuts.map((cut) => ({ clipId: cut.clipId, time: cut.time }))
			};
			this.projectNotice = t('sceneCutsFound', { count: cuts.length });
			sound.success();
		} catch (error) {
			if (controller.signal.aborted || isAbortError(error)) return;
			sound.error();
			this.projectNotice = t('sceneDetectionFailed');
		} finally {
			if (this.sceneAbortController === controller) {
				this.sceneAbortController = null;
				this.isDetectingScenes = false;
				this.sceneDetectProgress = null;
			}
		}
	}

	cancelSceneDetection() {
		if (!this.isDetectingScenes) return;
		this.sceneAbortController?.abort();
		this.sceneAbortController = null;
		this.isDetectingScenes = false;
		this.sceneDetectProgress = null;
		this.projectNotice = t('sceneDetectionCancelled');
	}

	confirmSceneSplits() {
		const preview = this.scenePreview;
		if (!preview || preview.cuts.length === 0) return;
		const grouped = new Map<string, number[]>();
		for (const cut of preview.cuts) {
			const times = grouped.get(cut.clipId) ?? [];
			if (!times.includes(cut.time)) times.push(cut.time);
			grouped.set(cut.clipId, times);
		}
		this.clipSplitRequest = {
			id: this.createEntityId('clip-split'),
			splits: [...grouped.entries()].map(([clipId, times]) => ({
				clipId,
				times: times.sort((left, right) => left - right)
			}))
		};
		this.scenePreview = null;
		this.projectNotice = t('sceneCutsApplied', { count: preview.cuts.length });
		sound.snap();
	}

	clearScenePreview() {
		this.scenePreview = null;
	}

	// black frame detection: scan the selected visual clip(s) for dark stretches
	// and mark each start and end on the timeline in one undo step
	async detectBlackFrames() {
		if (this.isDetectingBlackFrames) return;
		const targetIds = this.sceneTargetClipIds;
		if (targetIds.length === 0) {
			this.projectNotice = t('selectAVideoClipToFindBlackFrames');
			return;
		}
		this.blackFramePreview = null;
		this.isDetectingBlackFrames = true;
		this.blackDetectProgress = 0;
		const controller = new AbortController();
		this.blackFrameAbortController = controller;
		const threshold = clampBlackThreshold(this.blackThreshold);
		const minDuration = clampMinBlackDuration(this.blackMinDuration);
		const ranges: BlackFramePreviewRange[] = [];
		try {
			for (const [index, clipId] of targetIds.entries()) {
				if (controller.signal.aborted) return;
				const clip = this.tracks
					.flatMap((track) => track.clips)
					.find((candidate) => candidate.id === clipId);
				if (!clip?.assetId) continue;
				const asset = this.mediaAssets.find((candidate) => candidate.id === clip.assetId);
				if (!asset?.src) continue;
				const sourceRanges = await analyzeClipBlackFrames(asset.src, {
					sourceStart: getClipSourceTime(clip, 0),
					sourceEnd: getClipSourceTime(clip, clip.duration),
					threshold,
					minDuration,
					signal: controller.signal,
					onProgress: (progress) => {
						if (this.blackFrameAbortController !== controller) return;
						this.blackDetectProgress = (index + progress) / targetIds.length;
					}
				});
				if (controller.signal.aborted) return;
				const mapped = mapSourceBlackRanges(
					sourceRanges,
					clip,
					(clipTime) => getClipSourceTime(clip, clipTime),
					{ frameRate: FRAME_RATE }
				);
				for (const range of mapped) {
					ranges.push({ clipId, start: range.start, end: range.end });
				}
			}
			if (controller.signal.aborted) return;
			if (ranges.length === 0) {
				this.projectNotice = t('noBlackFramesFound');
				return;
			}
			ranges.sort((left, right) => left.start - right.start);
			this.blackFramePreview = {
				id: this.createEntityId('black-preview'),
				ranges
			};
			const markerTimes = blackRangeMarkerTimes(ranges, FRAME_RATE);
			if (markerTimes.length > 0) {
				this.requestTimelineCommand('add-black-frame-markers', markerTimes, {
					historyLabel: 'historyFindBlackFrames'
				});
			}
		} catch (error) {
			if (controller.signal.aborted || isAbortError(error)) return;
			sound.error();
			this.projectNotice = t('blackFrameDetectionFailed');
		} finally {
			if (this.blackFrameAbortController === controller) {
				this.blackFrameAbortController = null;
				this.isDetectingBlackFrames = false;
				this.blackDetectProgress = null;
			}
		}
	}

	cancelBlackFrameDetection() {
		if (!this.isDetectingBlackFrames) return;
		this.blackFrameAbortController?.abort();
		this.blackFrameAbortController = null;
		this.isDetectingBlackFrames = false;
		this.blackDetectProgress = null;
		this.projectNotice = t('blackFrameDetectionCancelled');
	}

	getKaraokeCaptionStyle(): KaraokeCaptionStyle {
		return {
			highlightColor: this.captionHighlightColor,
			position: this.karaokeStyle.position,
			textColor: this.captionStyle.textStyle.color,
			fontSize: this.captionStyle.textStyle.fontSize
		};
	}

	setCaptionKaraoke(enabled: boolean) {
		if (this.captionKaraoke === enabled) return;
		this.captionKaraoke = enabled;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	setCaptionHighlightColor(color: string) {
		if (this.captionHighlightColor === color) return;
		this.captionHighlightColor = color;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	setCaptionBurnIn(enabled: boolean) {
		if (this.captionBurnIn === enabled) return;
		this.captionBurnIn = enabled;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	handleGenerateCaptions(payload: CaptionGeneratePayload) {
		const transcript = payload.transcript.trim().slice(0, 20_000);
		if (!transcript) {
			this.projectNotice = t('pasteATranscriptBeforeGeneratingCaptions');
			return;
		}
		const preset = getCaptionPreset(payload.presetId);
		if (!preset) {
			this.projectNotice = t('captionStyleIsNotSupported');
			return;
		}
		const sourceWindow = this.findCaptionSourceWindow();
		const window = sourceWindow ?? {
			startTime: this.currentTime,
			duration: estimateCaptionDuration(transcript)
		};
		const segments = splitTranscriptIntoSegments(transcript, window.duration).map((segment) => ({
			...segment,
			startTime: roundToFrame(window.startTime + segment.startTime)
		}));
		if (segments.length === 0) {
			this.projectNotice = t('transcriptIsEmpty');
			return;
		}
		this.insertCaptionSegments(segments, preset);
	}

	async resolveAssetBlob(assetId: string): Promise<Blob | null> {
		const asset = this.mediaAssets.find((candidate) => candidate.id === assetId);
		if (asset?.src) {
			try {
				const response = await fetch(asset.src);
				if (response.ok) return await response.blob();
			} catch {
				// fall through to the persisted blob
			}
		}
		return loadMediaBlob(assetId);
	}

	handleTranscribeLanguageChange(language: TranscriptionLanguageId) {
		if (!isTranscriptionLanguageId(language)) return;
		this.transcribeLanguage = language;
		try {
			localStorage.setItem(TRANSCRIPTION_LANGUAGE_KEY, language);
		} catch {
			// private mode or storage disabled: the choice holds for this session only
		}
	}

	handleTranscribeModelChange(model: TranscriptionModelId) {
		if (!isTranscriptionModelId(model)) return;
		this.transcribeModel = model;
		try {
			localStorage.setItem(TRANSCRIPTION_MODEL_KEY, model);
		} catch {
			// private mode or storage disabled: the choice holds for this session only
		}
	}

	async handleTranscribeMedia(presetId: string) {
		if (this.isTranscribing) return;
		const preset = getCaptionPreset(presetId);
		if (!preset) {
			this.projectNotice = t('captionStyleIsNotSupported');
			return;
		}
		// the Whisper model downloads from the Hugging Face hub on first use
		if (typeof navigator !== 'undefined' && !navigator.onLine) {
			this.projectNotice = t('transcriptionNeedsAConnectionTheSpeechModelIsNotCached');
			sound.error();
			return;
		}
		const sourceWindow = this.findCaptionSourceWindow();
		if (!sourceWindow) {
			this.projectNotice = t('selectAMediaClipOrPositionThePlayheadOverOneToTranscribe');
			return;
		}
		const media = await this.resolveAssetBlob(sourceWindow.assetId);
		if (!media) {
			this.projectNotice = t('mediaForThisClipIsNoLongerAvailable');
			return;
		}
		this.isTranscribing = true;
		this.transcribeProgress = 0;
		this.transcribeFileName = null;
		this.transcribeError = null;
		const processingCue = sound.processing();
		try {
			this.projectNotice = t('transcribingMediaThisMayTakeAMoment');
			const segments = await transcribeMedia(
				{ assetId: sourceWindow.assetId, name: sourceWindow.name, media },
				{
					language: this.transcribeLanguage === 'auto' ? undefined : this.transcribeLanguage,
					model: this.transcribeModel,
					onProgress: (progress, fileName) => {
						this.transcribeProgress = Math.max(0, Math.min(100, Math.round(progress)));
						this.transcribeFileName = fileName;
					}
				}
			);
			if (segments.length === 0) {
				this.projectNotice = t('noSpeechDetectedInThisClip');
				sound.error();
				return;
			}
			const offsetSegments = segments.map((segment) => ({
				...segment,
				startTime: roundToFrame(sourceWindow.startTime + segment.startTime)
			}));
			const windowEnd = sourceWindow.startTime + sourceWindow.duration;
			let previousEnd = sourceWindow.startTime;
			for (const segment of offsetSegments) {
				const start = Math.max(previousEnd, segment.startTime);
				const overflow = start + segment.duration - windowEnd;
				if (overflow > 0) {
					segment.duration = roundToFrame(Math.max(1 / FRAME_RATE, segment.duration - overflow));
				}
				segment.startTime = roundToFrame(start);
				previousEnd = start + segment.duration;
			}
			this.insertCaptionSegments(
				offsetSegments,
				preset,
				this.transcribeLanguage === 'auto' ? undefined : { language: this.transcribeLanguage }
			);
			sound.complete();
		} catch (error) {
			const reason = error instanceof Error ? error.message : 'unknown error';
			this.transcribeError = `Transcription failed: ${reason}`;
			this.projectNotice = this.transcribeError;
			sound.error();
		} finally {
			processingCue?.stop();
			this.isTranscribing = false;
			this.transcribeProgress = 0;
			this.transcribeFileName = null;
		}
	}

	setCaptionTrack(trackId: string) {
		if (
			!this.tracks.some(
				(track) =>
					track.id === trackId &&
					track.type === 'subtitle' &&
					track.clips.some((clip) => clip.caption)
			)
		) {
			return;
		}
		this.captionTrackId = trackId;
	}

	setCaptionTrackVisible(trackId: string, visible: boolean) {
		const track = this.tracks.find(
			(candidate) => candidate.id === trackId && hasCaptionPaletteClips(candidate)
		);
		if (!track) return;
		const muted = !visible;
		const hidden = visible ? false : track.hidden;
		if (track.muted === muted && (track.hidden ?? false) === hidden) return;
		this.tracks = this.tracks.map((candidate) =>
			candidate.id === trackId ? { ...candidate, muted, hidden } : candidate
		);
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	setCaptionTrackOffset(trackId: string, offset: number) {
		const track = this.tracks.find(
			(candidate) => candidate.id === trackId && hasCaptionPaletteClips(candidate)
		);
		if (!track) return;
		const next = sanitizeCaptionOffset(offset);
		const current = sanitizeCaptionOffset(track.captionOffset);
		if (next === current) return;
		this.tracks = this.tracks.map((candidate) =>
			candidate.id === trackId
				? {
						...candidate,
						captionOffset: next === 0 ? undefined : next
					}
				: candidate
		);
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	handleTranslateTargetChange(language: TranslationLanguageId) {
		if (!isTranslationLanguageId(language)) return;
		this.translateTargetLanguage = language;
	}

	insertTranslatedCaptionTrack(
		segments: CaptionSegment[],
		template: Clip | undefined,
		targetLanguage: TranslationLanguageId
	) {
		const clips = buildCaptionClips(segments, CAPTION_PRESETS[0], (prefix) =>
			this.createEntityId(prefix)
		).map((clip) => ({
			...clip,
			...(template?.textStyle ? { textStyle: { ...template.textStyle } } : {}),
			...(template?.visualTransform
				? { visualTransform: { ...template.visualTransform } }
				: {})
		}));
		const labelKey = getTranslationLanguageLabelKey(targetLanguage);
		const languageLabel = labelKey ? t(labelKey) : targetLanguage;
		const trackId = this.createEntityId('track');
		const muteTrackIds = this.tracks
			.filter(
				(track) =>
					track.id !== trackId &&
					track.type === 'subtitle' &&
					track.clips.some((clip) => clip.caption)
			)
			.map((track) => track.id);
		this.clipInsertRequest = {
			id: this.createEntityId('clip-insert'),
			clips,
			trackType: 'subtitle',
			createTrack: true,
			trackName: t('translatedCaptionTrackName', { language: languageLabel }),
			trackId,
			trackLanguage: targetLanguage,
			...(muteTrackIds.length > 0 ? { muteTrackIds } : {})
		};
		this.captionTrackId = trackId;
	}

	async handleTranslateCaptions() {
		if (this.isTranslatingCaptions) return;
		const sourceTrack = this.activeCaptionTrack;
		if (!sourceTrack) {
			this.projectNotice = t('noCaptionsToTranslate');
			return;
		}
		const sourceCaptions = sourceTrack.clips
			.filter((clip) => clip.caption)
			.sort((a, b) => a.startTime - b.startTime);
		if (sourceCaptions.length === 0) {
			this.projectNotice = t('noCaptionsToTranslate');
			return;
		}
		const targetLanguage = this.translateTargetLanguage;
		if (!isTranslationLanguageId(targetLanguage)) {
			this.projectNotice = t('captionStyleIsNotSupported');
			return;
		}
		const sourceLanguage =
			sourceTrack.language && isTranslationLanguageId(sourceTrack.language)
				? sourceTrack.language
				: detectCaptionLanguage(sourceCaptions.map((clip) => clip.name));
		if (!sourceLanguage) {
			this.translateError = t('translationSourceLanguageUnknown');
			this.projectNotice = this.translateError;
			sound.error();
			return;
		}
		const sourceLabelKey = getTranslationLanguageLabelKey(sourceLanguage);
		const targetLabelKey = getTranslationLanguageLabelKey(targetLanguage);
		const sourceLabel = sourceLabelKey ? t(sourceLabelKey) : sourceLanguage;
		const targetLabel = targetLabelKey ? t(targetLabelKey) : targetLanguage;
		if (sourceLanguage === targetLanguage) {
			this.translateError = t('translationSameLanguageError', { language: targetLabel });
			this.projectNotice = this.translateError;
			sound.error();
			return;
		}
		if (!getTranslationModel(sourceLanguage, targetLanguage)) {
			this.translateError = t('translationPairUnsupported', {
				from: sourceLabel,
				to: targetLabel
			});
			this.projectNotice = this.translateError;
			sound.error();
			return;
		}
		if (typeof navigator !== 'undefined' && !navigator.onLine) {
			this.translateError = t('translationNeedsConnectionTheModelIsNotCached');
			this.projectNotice = this.translateError;
			sound.error();
			return;
		}
		const template = sourceCaptions.find((clip) => clip.textStyle) ?? sourceCaptions[0];
		const texts = sourceCaptions.map((clip) => clip.name);
		this.isTranslatingCaptions = true;
		this.translatePhase = 'loading';
		this.translateProgress = 0;
		this.translateFileName = null;
		this.translateError = null;
		this.translateCompleted = 0;
		this.translateTotal = texts.length;
		const processingCue = sound.processing();
		try {
			this.projectNotice = t('translatingCaptionsThisMayTakeAMoment');
			const translations = await translateCaptionTexts(texts, {
				from: sourceLanguage,
				to: targetLanguage,
				onProgress: (update) => {
					this.translatePhase = update.phase;
					this.translateProgress = Math.max(0, Math.min(100, Math.round(update.progress)));
					this.translateFileName = update.fileName;
					this.translateCompleted = update.completed;
					this.translateTotal = update.total;
				}
			});
			const translatedSegments: CaptionSegment[] = sourceCaptions.map((clip, index) => ({
				text: (translations[index] ?? '').trim() || clip.name,
				startTime: clip.startTime,
				duration: clip.duration
			}));
			this.insertTranslatedCaptionTrack(translatedSegments, template, targetLanguage);
			this.projectNotice = t('captionsTranslated', {
				count: translatedSegments.length,
				language: targetLabel
			});
			sound.complete();
		} catch (error) {
			if (
				error instanceof TranslationCancelledError ||
				(error instanceof Error && error.name === 'AbortError')
			) {
				this.projectNotice = t('translationCancelled');
			} else {
				const reason = error instanceof Error ? error.message : 'unknown error';
				this.translateError = /fetch|network|offline|load failed/i.test(reason)
					? t('translationNeedsConnectionReconnectAndTryAgain')
					: t('translationFailedReason', { reason });
				this.projectNotice = this.translateError;
				sound.error();
			}
		} finally {
			processingCue?.stop();
			this.isTranslatingCaptions = false;
			this.translateProgress = 0;
			this.translateFileName = null;
		}
	}

	handleCancelTranslation() {
		if (!this.isTranslatingCaptions) return;
		cancelTranslation();
	}

	async handleGenerateBackgroundMask(clipId: string) {
		if (this.isRemovingBackground) {
			this.projectNotice = t('backgroundRemovalAlreadyRunning');
			return;
		}
		const clip = this.tracks.flatMap((track) => track.clips).find((item) => item.id === clipId);
		const asset = clip?.assetId
			? this.mediaAssets.find((candidate) => candidate.id === clip.assetId)
			: null;
		if (!clip || !asset || (asset.kind !== 'video' && asset.kind !== 'image')) {
			this.projectNotice = t('mediaForThisClipIsNoLongerAvailable');
			sound.error();
			return;
		}
		this.backgroundRemovalClipId = clipId;
		this.backgroundRemovalError = null;
		// the segmentation model downloads from the Hugging Face hub on first use
		if (typeof navigator !== 'undefined' && !navigator.onLine) {
			const message = t('backgroundRemovalNeedsAConnectionTheModelIsNotCached');
			this.backgroundRemovalError = message;
			this.projectNotice = message;
			sound.error();
			return;
		}
		const localTime =
			this.currentTime >= clip.startTime && this.currentTime <= clip.startTime + clip.duration
				? Math.min(clip.duration, Math.max(0, this.currentTime - clip.startTime))
				: 0;
		const sourceTime = getClipSourceTime(clip, localTime);
		this.isRemovingBackground = true;
		this.backgroundRemovalProgress = 0;
		this.backgroundRemovalFileName = null;
		this.backgroundRemovalPhase = 'loading';
		const processingCue = sound.processing();
		const targetClipId = clip.id;
		try {
			this.projectNotice = t('backgroundRemovalAnalyzing');
			const frame = await captureMediaFrame(asset, sourceTime);
			const mask = await removeBackgroundFromFrame(frame, {
				onProgress: (progress) => {
					this.backgroundRemovalPhase = progress.phase;
					this.backgroundRemovalProgress = Math.max(0, Math.min(100, Math.round(progress.progress)));
					this.backgroundRemovalFileName = progress.fileName;
				}
			});
			const dataUrl = encodeMaskImageDataUrl(mask);
			this.flushClipPropertyChange();
			this.clipPropertyChangeRequest = {
				id: this.createEntityId('clip-background-removal'),
				clipId: targetClipId,
				updater: (current) => ({
					...current,
					backgroundRemoval: {
						enabled: true,
						feather: current.backgroundRemoval?.feather ?? DEFAULT_BACKGROUND_FEATHER,
						mask: {
							dataUrl,
							width: mask.width,
							height: mask.height,
							sourceTime: roundToFrame(sourceTime)
						}
					}
				}),
				historyLabel: 'historyBackgroundRemoval'
			};
			this.projectNotice = t('backgroundRemovalMaskCreated');
			sound.complete();
		} catch (error) {
			if (
				error instanceof BackgroundRemovalCancelledError ||
				(error instanceof Error && error.name === 'AbortError')
			) {
				this.projectNotice = t('backgroundRemovalCancelled');
			} else {
				const reason = error instanceof Error ? error.message : 'unknown error';
				this.backgroundRemovalError = /fetch|network|offline|load failed/i.test(reason)
					? t('backgroundRemovalNeedsAConnectionReconnectAndTryAgain')
					: t('backgroundRemovalFailedReason', { reason });
				this.projectNotice = this.backgroundRemovalError;
				sound.error();
			}
		} finally {
			processingCue?.stop();
			this.isRemovingBackground = false;
			this.backgroundRemovalProgress = 0;
			this.backgroundRemovalFileName = null;
			this.backgroundRemovalPhase = 'loading';
		}
	}

	handleCancelBackgroundRemoval() {
		if (!this.isRemovingBackground) return;
		cancelBackgroundRemoval();
	}

	buildAssetClipRequest(
		asset: MediaAsset,
		startTime: number,
		trackId: string,
		createTrack = false,
		sourceStart?: number,
		sourceDuration?: number
	): ClipInsertRequest | null {
		const start = roundToFrame(startTime);
		const duration =
			sourceDuration !== undefined && sourceDuration > 0
				? roundToFrame(sourceDuration)
				: (asset.duration ?? DEFAULT_ASSET_DURATION);
		const instanceId = this.createEntityId('clip-instance');
		const clip: Clip = {
			id: this.createEntityId('clip'),
			name: asset.name,
			startTime: start,
			duration,
			assetId: asset.id,
			sourceInstanceId: instanceId,
			sourceStart,
			sourceDuration:
				sourceDuration !== undefined
					? roundToFrame(sourceDuration)
					: asset.kind === 'image'
						? undefined
						: (asset.duration ?? undefined)
		};
		const request: ClipInsertRequest = {
			id: this.createEntityId('clip-insert'),
			clips: [clip],
			targetTrackId: trackId,
			trackType: asset.kind === 'audio' ? 'audio' : 'video',
			createTrack,
			trackName: createTrack ? asset.name : undefined
		};
		return request;
	}

	dropMediaAsset(assetId: string, trackId: string, startTime: number, createTrack = false) {
		const asset = this.mediaAssets.find((candidate) => candidate.id === assetId);
		if (!asset) {
			this.projectNotice = t('mediaIsNoLongerAvailable');
			return;
		}
		// double-click / add-to-timeline (no explicit track): append after the
		// clips already on the active track of the matching type instead of
		// opening a new track for every clip
		if (!trackId && createTrack) {
			const trackType: TrackType = asset.kind === 'audio' ? 'audio' : 'video';
			const activeTrack = [...this.tracks]
				.reverse()
				.find((track) => track.type === trackType && !track.locked);
			if (activeTrack) {
				const trackEnd = activeTrack.clips.reduce(
					(end, clip) => Math.max(end, clip.startTime + clip.duration),
					0
				);
				this.clipInsertRequest = this.buildAssetClipRequest(
					asset,
					trackEnd,
					activeTrack.id,
					false
				);
				nextStep.show('nextStepAfterAddToTimeline', 'timeline');
				return;
			}
		}
		this.clipInsertRequest = this.buildAssetClipRequest(asset, startTime, trackId, createTrack);
		nextStep.show('nextStepAfterAddToTimeline', 'timeline');
	}

	async addVoiceoverClip(blob: Blob, startTime: number, fallbackDuration: number) {
		const clipPrefix = t('voiceoverClipName', { n: '' });
		const index = this.mediaAssets.filter((asset) => asset.name.startsWith(clipPrefix)).length + 1;
		const name = t('voiceoverClipName', { n: index });
		const src = URL.createObjectURL(blob);
		let duration = fallbackDuration;
		try {
			const buffer = await decodeAudioBuffer(src);
			if (buffer.duration > 0) duration = buffer.duration;
		} catch {
			// keep the measured recording duration when decoding is unavailable
		}
		if (!Number.isFinite(duration) || duration <= 0) {
			URL.revokeObjectURL(src);
			throw new Error('empty voiceover');
		}
		const asset: MediaAsset = {
			id: crypto.randomUUID(),
			name,
			kind: 'audio',
			src,
			mimeType: blob.type || 'audio/webm',
			size: blob.size,
			duration,
			width: null,
			height: null,
			playbackSupported: true,
			createdAt: Date.now(),
			folderId: null
		};
		this.handleMediaAssetsChange([...this.mediaAssets, asset]);

		const clipDuration = Math.max(1 / FRAME_RATE, duration);
		const roundedStart = roundToFrame(Math.max(0, startTime));
		const clipEnd = roundedStart + clipDuration;
		const voiceoverTrackName = t('voiceoverTrackName');
		const audioTracks = this.tracks.filter((track) => track.type === 'audio' && !track.locked);
		const isFree = (track: Track) =>
			track.clips.every(
				(clip) =>
					clip.startTime + clip.duration <= roundedStart + 1e-4 || clip.startTime >= clipEnd - 1e-4
			);
		const existingTrack = audioTracks.find(
			(track) => track.name === voiceoverTrackName && isFree(track)
		);
		let trackName = voiceoverTrackName;
		if (!existingTrack) {
			let suffix = 2;
			while (this.tracks.some((track) => track.name === trackName)) {
				trackName = `${voiceoverTrackName} ${suffix}`;
				suffix += 1;
			}
		}
		const clipId = this.createEntityId('clip');
		const clip: Clip = {
			id: clipId,
			name,
			startTime: roundedStart,
			duration: clipDuration,
			assetId: asset.id,
			sourceInstanceId: clipId,
			sourceDuration: clipDuration
		};
		this.clipInsertRequest = {
			id: this.createEntityId('clip-insert'),
			clips: [clip],
			targetTrackId: existingTrack?.id,
			trackType: 'audio',
			createTrack: !existingTrack,
			trackName: existingTrack ? undefined : trackName
		};
		this.projectNotice = t('voiceoverSaved', { name });
		sound.complete();
	}

	async addCameraRecording(
		blob: Blob,
		startTime: number,
		fallbackDuration: number,
		fallbackWidth: number | null = null,
		fallbackHeight: number | null = null
	) {
		await this.addRecordedVideoClip(
			blob,
			startTime,
			fallbackDuration,
			fallbackWidth,
			fallbackHeight,
			{
				prefix: t('cameraClipName', { n: '' }),
				clipName: (index) => t('cameraClipName', { n: index }),
				trackName: t('cameraTrackName'),
				saved: (name) => t('cameraSaved', { name })
			}
		);
	}

	async addScreenRecording(
		blob: Blob,
		startTime: number,
		fallbackDuration: number,
		fallbackWidth: number | null = null,
		fallbackHeight: number | null = null
	) {
		await this.addRecordedVideoClip(
			blob,
			startTime,
			fallbackDuration,
			fallbackWidth,
			fallbackHeight,
			{
				prefix: t('screenClipName', { n: '' }),
				clipName: (index) => t('screenClipName', { n: index }),
				trackName: t('screenTrackName'),
				saved: (name) => t('screenSaved', { name })
			}
		);
	}

	private async addRecordedVideoClip(
		blob: Blob,
		startTime: number,
		fallbackDuration: number,
		fallbackWidth: number | null,
		fallbackHeight: number | null,
		labels: {
			prefix: string;
			clipName: (index: number) => string;
			trackName: string;
			saved: (name: string) => string;
		}
	) {
		const index =
			this.mediaAssets.filter((asset) => asset.name.startsWith(labels.prefix)).length + 1;
		const name = labels.clipName(index);
		const src = URL.createObjectURL(blob);
		const provisional: MediaAsset = {
			id: crypto.randomUUID(),
			name,
			kind: 'video',
			src,
			mimeType: blob.type || 'video/webm',
			size: blob.size,
			duration: fallbackDuration > 0 ? fallbackDuration : null,
			width: fallbackWidth,
			height: fallbackHeight,
			playbackSupported: null,
			createdAt: Date.now(),
			folderId: null
		};
		let inspected: MediaAsset;
		try {
			inspected = await inspectMediaAsset(provisional);
		} catch {
			inspected = provisional;
		}
		const duration = inspected.duration ?? (fallbackDuration > 0 ? fallbackDuration : null);
		if (!Number.isFinite(duration) || duration === null || duration <= 0 || blob.size <= 0) {
			URL.revokeObjectURL(src);
			throw new Error('empty recording');
		}
		let asset: MediaAsset = {
			...inspected,
			duration,
			width: inspected.width ?? fallbackWidth,
			height: inspected.height ?? fallbackHeight,
			playbackSupported: inspected.playbackSupported ?? true
		};
		if (asset.playbackSupported) {
			const thumbnailUrl = await captureVideoThumbnail(asset).catch(() => null);
			if (thumbnailUrl) asset = { ...asset, thumbnailUrl };
		}
		this.handleMediaAssetsChange([...this.mediaAssets, asset]);

		const clipDuration = Math.max(1 / FRAME_RATE, duration);
		const roundedStart = roundToFrame(Math.max(0, startTime));
		const clipEnd = roundedStart + clipDuration;
		const recordedTrackName = labels.trackName;
		const videoTracks = this.tracks.filter((track) => track.type === 'video' && !track.locked);
		const isFree = (track: Track) =>
			track.clips.every(
				(clip) =>
					clip.startTime + clip.duration <= roundedStart + 1e-4 || clip.startTime >= clipEnd - 1e-4
			);
		const existingTrack = videoTracks.find(
			(track) => track.name === recordedTrackName && isFree(track)
		);
		let trackName = recordedTrackName;
		if (!existingTrack) {
			let suffix = 2;
			while (this.tracks.some((track) => track.name === trackName)) {
				trackName = `${recordedTrackName} ${suffix}`;
				suffix += 1;
			}
		}
		const clipId = this.createEntityId('clip');
		const clip: Clip = {
			id: clipId,
			name,
			startTime: roundedStart,
			duration: clipDuration,
			assetId: asset.id,
			sourceInstanceId: clipId,
			sourceDuration: clipDuration
		};
		this.clipInsertRequest = {
			id: this.createEntityId('clip-insert'),
			clips: [clip],
			targetTrackId: existingTrack?.id,
			trackType: 'video',
			createTrack: !existingTrack,
			trackName: existingTrack ? undefined : trackName
		};
		this.projectNotice = labels.saved(name);
		sound.complete();
	}

	// ---- source monitor ----

	isSourceMonitorActive(): boolean {
		if (!this.sourceMonitorOpen || !this.sourceAsset) return false;
		if ((this.sourceAsset.duration ?? 0) <= 0) return false;
		const root = this.sourceMonitorRootEl;
		if (!root) return false;
		return root.contains(document.activeElement);
	}

	openSourceMonitor(assetId: string | null) {
		if (assetId === null) return;
		const asset = this.mediaAssets.find((candidate) => candidate.id === assetId);
		if (!asset) return;
		this.sourceIsPlaying = false;
		this.sourceAssetId = assetId;
		this.sourceTime = 0;
		this.sourceInPoint = null;
		this.sourceOutPoint = null;
		this.sourceMonitorOpen = true;
	}

	closeSourceMonitor() {
		this.sourceIsPlaying = false;
		this.sourceMonitorOpen = false;
		this.sourceAssetId = null;
		this.sourceTime = 0;
		this.sourceInPoint = null;
		this.sourceOutPoint = null;
	}

	toggleSourceMonitor() {
		if (this.sourceMonitorOpen) {
			this.closeSourceMonitor();
			return;
		}
		const asset = this.sourceAsset ?? this.mediaAssets[0] ?? null;
		if (asset) this.openSourceMonitor(asset.id);
	}

	setSourceInPoint(time?: number) {
		const asset = this.sourceAsset;
		if (!asset || !(asset.duration ?? 0)) return;
		const duration = asset.duration ?? 0;
		const t = roundToFrame(
			time !== undefined
				? Math.min(duration, Math.max(0, time))
				: Math.min(duration, Math.max(0, this.sourceTime))
		);
		this.sourceInPoint = t;
		if (this.sourceOutPoint !== null && this.sourceOutPoint <= t) this.sourceOutPoint = null;
	}

	setSourceOutPoint(time?: number) {
		const asset = this.sourceAsset;
		if (!asset || !(asset.duration ?? 0)) return;
		const duration = asset.duration ?? 0;
		const t = roundToFrame(
			time !== undefined
				? Math.min(duration, Math.max(0, time))
				: Math.min(duration, Math.max(0, this.sourceTime))
		);
		this.sourceOutPoint = t;
		if (this.sourceInPoint !== null && this.sourceInPoint >= t) this.sourceInPoint = null;
	}

	clearSourceInOutPoints() {
		this.sourceInPoint = null;
		this.sourceOutPoint = null;
	}

	insertFromSourceMonitor() {
		const asset = this.sourceAsset;
		if (!asset) return;
		let sourceStart: number | undefined;
		let sourceDuration: number | undefined;
		if (this.sourceInPoint !== null || this.sourceOutPoint !== null) {
			const start = this.sourceInPoint ?? 0;
			const end = this.sourceOutPoint ?? asset.duration ?? start;
			sourceStart = roundToFrame(start);
			sourceDuration = Math.max(1 / FRAME_RATE, roundToFrame(Math.max(0, end - start)));
		}
		const request = this.buildAssetClipRequest(
			asset,
			this.currentTime,
			'',
			true,
			sourceStart,
			sourceDuration
		);
		if (request) {
			this.clipInsertRequest = request;
			nextStep.show('nextStepAfterAddToTimeline', 'timeline');
		}
	}

	// ---- mixer ----

	toggleMixer() {
		this.mixerOpen = !this.mixerOpen;
	}

	toggleChaptersPanel() {
		this.chaptersPanelOpen = !this.chaptersPanelOpen;
	}

	toggleMarkersPanel() {
		this.markersPanelOpen = !this.markersPanelOpen;
	}

	private markMixerDirty() {
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	handleMixerTrackVolume(trackId: string, volume: number) {
		const track = this.tracks.find((candidate) => candidate.id === trackId);
		if (!track) return;
		track.volume = volume;
		audioEngine.setTrackVolume(trackId, volume);
		this.markMixerDirty();
	}

	handleMixerTrackPan(trackId: string, pan: number) {
		const track = this.tracks.find((candidate) => candidate.id === trackId);
		if (!track) return;
		track.pan = pan;
		audioEngine.setTrackPan(trackId, pan);
		this.markMixerDirty();
	}

	handleMixerTrackEffects(trackId: string, patch: Partial<TrackAudioEffects>) {
		const track = this.tracks.find((candidate) => candidate.id === trackId);
		if (!track) return;
		const effects = clampTrackAudioEffects({
			...DEFAULT_TRACK_AUDIO_EFFECTS,
			...track.effects,
			...patch
		});
		track.effects = effects;
		audioEngine.setTrackEq(trackId, effects.eqLow, effects.eqMid, effects.eqHigh);
		audioEngine.setTrackCompressor(trackId, effects.compressorThreshold, effects.compressorRatio);
		audioEngine.setTrackReverb(trackId, effects.reverbAmount);
		this.markMixerDirty();
	}

	handleMixerToggleMute(trackId: string) {
		const track = this.tracks.find((candidate) => candidate.id === trackId);
		if (!track) return;
		track.muted = !track.muted;
		this.markMixerDirty();
	}

	handleMixerMasterVolume(volume: number) {
		this.mixerMasterVolume = volume;
		audioEngine.setMasterVolume(volume);
	}

	handleLoudnessNormalizationEnabled(enabled: boolean) {
		if (this.loudnessNormalizationEnabled === enabled) return;
		this.loudnessNormalizationEnabled = enabled;
		this.markMixerDirty();
		this.syncLoudnessGain();
	}

	handleLoudnessTargetChange(targetLufs: number) {
		if (!Number.isFinite(targetLufs)) return;
		const next = normalizeLoudnessTargetLufs(targetLufs);
		if (next === this.loudnessTargetLufs) return;
		this.loudnessTargetLufs = next;
		this.markMixerDirty();
		this.syncLoudnessGain();
	}

	handlePeakLimiterEnabled(enabled: boolean) {
		if (this.peakLimiterEnabled === enabled) return;
		this.peakLimiterEnabled = enabled;
		this.markMixerDirty();
	}

	handlePeakLimiterCeilingChange(ceilingDb: number) {
		if (!Number.isFinite(ceilingDb)) return;
		const next = normalizePeakLimiterCeilingDb(ceilingDb);
		if (next === this.peakLimiterCeilingDb) return;
		this.peakLimiterCeilingDb = next;
		this.markMixerDirty();
	}

	private syncLoudnessGain() {
		const gainDb =
			this.loudnessNormalizationEnabled && this.loudnessMeasuredLufs !== null
				? computeLoudnessGainDb(this.loudnessMeasuredLufs, this.loudnessTargetLufs)
				: 0;
		this.loudnessGainDb = gainDb;
		audioEngine.setLoudnessGain(dbToLinearGain(gainDb));
	}

	private cancelScheduledLoudnessMeasurement() {
		this.loudnessMeasureSequence += 1;
		if (this.loudnessMeasureTimer !== null) {
			clearTimeout(this.loudnessMeasureTimer);
			this.loudnessMeasureTimer = null;
		}
		if (this.loudnessMeasuring) {
			this.loudnessMeasuring = false;
			if (this.loudnessMeasurementStatus === 'measuring') {
				this.loudnessMeasurementStatus = 'idle';
			}
		}
	}

	private resetLoudnessMeasurement() {
		this.cancelScheduledLoudnessMeasurement();
		this.loudnessMeasuredLufs = null;
		this.loudnessMeasurementStatus = 'idle';
		this.syncLoudnessGain();
	}

	private scheduleLoudnessMeasurement(delay = LOUDNESS_MEASURE_DEBOUNCE_MS) {
		const sequence = ++this.loudnessMeasureSequence;
		if (this.loudnessMeasureTimer !== null) {
			clearTimeout(this.loudnessMeasureTimer);
			this.loudnessMeasureTimer = null;
		}
		this.loudnessMeasuring = true;
		this.loudnessMeasurementStatus = 'measuring';
		this.loudnessMeasureTimer = setTimeout(() => {
			this.loudnessMeasureTimer = null;
			void this.runLoudnessMeasurement(sequence, false);
		}, delay);
	}

	// signature of every field that can change the rendered audio mix; the
	// auto-measure effect watches this so visual-only edits do not trigger work
	private loudnessAudioSignature(): string {
		const parts: unknown[] = [this.inOutPoints.in, this.inOutPoints.out, this.loudnessTargetLufs];
		for (const asset of this.mediaAssets) {
			parts.push(asset.id, asset.kind, asset.src, asset.playbackSupported ?? null);
		}
		for (const track of this.tracks) {
			const fx = track.effects;
			parts.push(
				track.id,
				track.type,
				track.muted,
				track.solo === true,
				track.volume ?? 1,
				track.pan ?? 0,
				fx?.eqLow ?? 0,
				fx?.eqMid ?? 0,
				fx?.eqHigh ?? 0,
				fx?.compressorThreshold ?? 0,
				fx?.compressorRatio ?? 1,
				fx?.reverbAmount ?? 0
			);
			for (const clip of track.clips) {
				parts.push(
					clip.id,
					clip.assetId ?? null,
					clip.sourceInstanceId ?? null,
					clip.startTime,
					clip.duration,
					clip.sourceStart ?? 0,
					clip.sourceDuration ?? null,
					clip.speed ?? 1,
					clip.reversed === true,
					clip.frozen === true,
					clip.volume ?? 1,
					clip.audioMuted === true,
					clip.audioFadeIn ?? 0,
					clip.audioFadeOut ?? 0,
					clip.audioCrossfade?.duration ?? null,
					clip.audioCrossfade?.curve ?? null,
					clip.duckSource === true,
					clip.duckAmountDb ?? 0,
					clip.clipTransition?.presetId ?? null,
					clip.clipTransition?.duration ?? null,
					clip.clipTransition?.incomingClipId ?? null
				);
				for (const keyframe of clip.keyframes ?? []) {
					if (
						keyframe.property !== 'volume' &&
						keyframe.property !== 'audioFadeIn' &&
						keyframe.property !== 'audioFadeOut' &&
						keyframe.property !== 'speed'
					) {
						continue;
					}
					parts.push(
						keyframe.property,
						keyframe.time,
						keyframe.value,
						keyframe.easing,
						keyframe.bezier?.join(',') ?? null
					);
				}
			}
		}
		return JSON.stringify(parts);
	}

	private timelineHasAudioContent(): boolean {
		const assetsById = new Map(this.mediaAssets.map((asset) => [asset.id, asset]));
		for (const track of this.tracks) {
			for (const clip of track.clips) {
				if (!clip.assetId) continue;
				const asset = assetsById.get(clip.assetId);
				if (!asset) continue;
				if (asset.kind !== 'audio' && asset.kind !== 'video') continue;
				if (asset.playbackSupported === false) continue;
				return true;
			}
		}
		return false;
	}

	async measureTimelineLoudness() {
		const sequence = ++this.loudnessMeasureSequence;
		if (this.loudnessMeasureTimer !== null) {
			clearTimeout(this.loudnessMeasureTimer);
			this.loudnessMeasureTimer = null;
		}
		this.loudnessMeasuring = true;
		this.loudnessMeasurementStatus = 'measuring';
		await this.runLoudnessMeasurement(sequence, true);
	}

	private async runLoudnessMeasurement(sequence: number, notify: boolean) {
		await this.mediaRestorePromise;
		if (sequence !== this.loudnessMeasureSequence) return;
		const timelineEmpty = this.timelineContentEnd <= 0 || !this.timelineHasAudioContent();
		if (timelineEmpty) {
			this.loudnessMeasuredLufs = null;
			this.loudnessMeasurementStatus = 'empty';
			this.syncLoudnessGain();
			this.loudnessMeasuring = false;
			if (notify) this.projectNotice = t('loudnessNeedsAudio');
			return;
		}
		const { start: startTime, end: endTime } = this.playbackRange;
		if (!(endTime > startTime)) {
			this.loudnessMeasuredLufs = null;
			this.loudnessMeasurementStatus = 'empty';
			this.syncLoudnessGain();
			this.loudnessMeasuring = false;
			if (notify) this.projectNotice = t('loudnessNeedsAudio');
			return;
		}
		if (collectAudioClips(this.tracks, this.mediaAssets).length === 0) {
			this.loudnessMeasuredLufs = null;
			this.loudnessMeasurementStatus = 'silent';
			this.syncLoudnessGain();
			this.loudnessMeasuring = false;
			return;
		}
		try {
			const { measureTimelineLoudness } = await import('$lib/export');
			if (sequence !== this.loudnessMeasureSequence) return;
			const measurement = await measureTimelineLoudness(
				this.tracks,
				this.mediaAssets,
				startTime,
				endTime
			);
			if (sequence !== this.loudnessMeasureSequence) return;
			if (!measurement) {
				this.loudnessMeasuredLufs = null;
				this.loudnessMeasurementStatus = 'error';
				if (notify) this.projectNotice = t('loudnessMeasureFailed');
			} else if (!Number.isFinite(measurement.integratedLufs) || measurement.gatedBlocks === 0) {
				this.loudnessMeasuredLufs = null;
				this.loudnessMeasurementStatus = 'silent';
			} else {
				this.loudnessMeasuredLufs = measurement.integratedLufs;
				this.loudnessMeasurementStatus = 'ready';
			}
			this.syncLoudnessGain();
		} catch {
			if (sequence !== this.loudnessMeasureSequence) return;
			this.loudnessMeasuredLufs = null;
			this.loudnessMeasurementStatus = 'error';
			this.syncLoudnessGain();
			if (notify) this.projectNotice = t('loudnessMeasureFailed');
		} finally {
			if (sequence === this.loudnessMeasureSequence) this.loudnessMeasuring = false;
		}
	}

	handleMixerResetTrack(trackId: string) {
		const track = this.tracks.find((candidate) => candidate.id === trackId);
		if (!track) return;
		track.volume = 1;
		track.pan = 0;
		track.muted = false;
		track.effects = { ...DEFAULT_TRACK_AUDIO_EFFECTS };
		audioEngine.setTrackVolume(trackId, 1);
		audioEngine.setTrackPan(trackId, 0);
		const fx = track.effects;
		audioEngine.setTrackEq(trackId, fx.eqLow, fx.eqMid, fx.eqHigh);
		audioEngine.setTrackCompressor(trackId, fx.compressorThreshold, fx.compressorRatio);
		audioEngine.setTrackReverb(trackId, fx.reverbAmount);
		this.markMixerDirty();
	}

	handleMixerResetMaster() {
		this.mixerMasterVolume = 1;
		audioEngine.setMasterVolume(1);
	}

	// ---- resource/media/track handlers ----

	dropEditorResource(resourceId: string, trackId: string, startTime: number) {
		const resource = this.editorResources.find((candidate) => candidate.id === resourceId);
		if (!resource) return;
		if (resource.kind === 'text' && resource.textStyle) {
			this.addTimelineClip(
				resource.name,
				DEFAULT_ASSET_DURATION,
				trackId,
				startTime,
				undefined,
				'video',
				resource.textStyle,
				undefined,
				undefined,
				false,
				undefined,
				resource.textAnimation
			);
			return;
		}
		if (resource.kind !== 'stickers' || !resource.sticker) return;
		this.addTimelineClip(
			resource.name,
			DEFAULT_ASSET_DURATION,
			trackId,
			startTime,
			undefined,
			'video',
			undefined,
			resource.sticker
		);
	}

	handleMediaAssetsChange(assets: MediaAsset[]) {
		this.mediaAssets = assets;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	async deleteUnusedMediaAssets(assetIds: string[]) {
		const ids = new Set(assetIds);
		if (ids.size === 0) return;
		const removed = this.mediaAssets.filter((asset) => ids.has(asset.id));
		if (removed.length === 0) return;
		const removableIds = new Set(removed.map((asset) => asset.id));
		this.mediaAssets = this.mediaAssets.filter((asset) => !removableIds.has(asset.id));
		this.isSaved = false;
		this.autoSaveBlocked = false;
		this.autosaveAfterDestructiveAction();
		try {
			await Promise.all([
				deleteMediaBlobs([...removableIds]),
				...removed.map((asset) => deleteMediaHandle(asset.id))
			]);
			this.projectNotice = t('removedUnusedMedia', { count: removed.length });
		} catch {
			this.projectNotice = t('unusedMediaCleanupFailed');
			sound.error();
		}
	}

	// ---- media relinking ----

	// restore a missing asset from its stored File System Access handle when the
	// read permission is still granted; otherwise the Relink button handles it
	async autoRelinkGrantedAssets(assets: MediaAsset[]): Promise<MediaAsset[]> {
		const missing = assets.filter((asset) => asset.src === '');
		if (missing.length === 0) return assets;
		let next = assets;
		for (const asset of missing) {
			const handle = await getMediaHandle(asset.id);
			if (!handle) continue;
			try {
				const permission = await queryReadPermission(handle);
				if (permission !== 'granted') continue;
				const file = await handle.getFile();
				const src = URL.createObjectURL(file);
				const inspected = await inspectMediaAsset({
					...asset,
					src,
					mimeType: file.type,
					size: file.size
				});
				next = next.map((candidate) => (candidate.id === asset.id ? inspected : candidate));
			} catch {
				// stale or revoked handle: the asset stays missing for manual relink
			}
		}
		return next;
	}

	async handleRelinkAsset(assetId: string) {
		const asset = this.mediaAssets.find((candidate) => candidate.id === assetId);
		if (!asset) return;
		sound.select();
		const file = await this.pickRelinkFile(assetId);
		if (!file) return;
		await this.applyRelinkedFile(asset, file);
	}

	private async pickRelinkFile(assetId: string): Promise<File | null> {
		// stored handle first: permission can be requested inside the click gesture
		const stored = await getMediaHandle(assetId);
		if (stored) {
			try {
				let permission = await queryReadPermission(stored);
				if (permission !== 'granted' && requestReadPermission) {
					const requested = await requestReadPermission(stored);
					if (requested) permission = requested;
				}
				if (permission === 'granted') return await stored.getFile();
			} catch {
				// fall through to the picker
			}
		}
		const picker = getOpenFilePicker();
		if (picker) {
			try {
				const [handle] = await picker({ multiple: false });
				void saveMediaHandle(assetId, handle);
				return await handle.getFile();
			} catch {
				return null; // user cancelled the picker
			}
		}
		// fallback for browsers without the File System Access API
		return new Promise((resolve) => {
			const input = document.createElement('input');
			input.type = 'file';
			input.onchange = () => resolve(input.files?.[0] ?? null);
			input.oncancel = () => resolve(null);
			input.click();
		});
	}

	private async applyRelinkedFile(asset: MediaAsset, file: File) {
		try {
			const src = URL.createObjectURL(file);
			const inspected = await inspectMediaAsset({
				...asset,
				src,
				mimeType: file.type,
				size: file.size
			});
			this.mediaAssets = this.mediaAssets.map((candidate) =>
				candidate.id === asset.id ? inspected : candidate
			);
			this.markMixerDirty();
			sound.complete();
		} catch {
			this.projectNotice = t('mediaFileCouldNotBeRelinked');
			sound.error();
		}
	}

	handleMediaFoldersChange(folders: MediaFolder[]) {
		this.mediaFolders = folders;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	handleTracksChange(nextTracks: Track[]) {
		this.tracks = nextTracks;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	handleMarkersChange(nextMarkers: Marker[]) {
		this.markers = nextMarkers;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	handleMoveMarker(id: string, time: number) {
		if (!this.markers.some((marker) => marker.id === id)) return;
		const clamped = Math.max(0, Math.round(time * FRAME_RATE) / FRAME_RATE);
		this.handleMarkersChange(
			this.markers
				.map((marker) => (marker.id === id ? { ...marker, time: clamped } : marker))
				.sort((a, b) => a.time - b.time)
		);
	}

	handleAddMarker(label: string) {
		this.requestTimelineCommand('marker-add', undefined, {
			markerLabel: resolveMarkerLabel(this.markers, t('markerBaseName'), label)
		});
	}

	handleRenameMarker(id: string, label: string) {
		const marker = this.markers.find((item) => item.id === id);
		if (!marker) return;
		const nextLabel = normalizeMarkerLabel(label);
		if (nextLabel === normalizeMarkerLabel(marker.label)) return;
		this.requestTimelineCommand('marker-rename', undefined, {
			markerId: id,
			markerLabel: nextLabel
		});
	}

	handleRemoveMarker(id: string) {
		if (!this.markers.some((marker) => marker.id === id)) return;
		this.requestTimelineCommand('marker-delete', undefined, { markerId: id });
	}

	handleJumpToMarker(id: string) {
		const marker = this.markers.find((item) => item.id === id);
		if (!marker) return;
		this.currentTime = marker.time;
	}

	handleCommentsChange(nextComments: ProjectComment[]) {
		this.comments = nextComments;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	handleAddComment(text: string, author: string): boolean {
		const next = addComment(this.comments, {
			id: this.createEntityId('comment'),
			time: this.currentTime,
			text,
			author,
			createdAt: Date.now()
		});
		if (next === this.comments) return false;
		this.handleCommentsChange(next);
		return true;
	}

	handleUpdateComment(id: string, text: string, author: string): boolean {
		const next = updateComment(this.comments, id, { text, author });
		if (next === this.comments) return false;
		this.handleCommentsChange(next);
		return true;
	}

	handleRemoveComment(id: string) {
		const next = removeComment(this.comments, id);
		if (next === this.comments) return;
		this.handleCommentsChange(next);
		this.autosaveAfterDestructiveAction();
	}

	handleJumpToComment(id: string) {
		const comment = this.comments.find((item) => item.id === id);
		if (!comment) return;
		this.currentTime = comment.time;
	}

	/** the chapters .txt that YouTube takes as its chapter list */
	get chaptersText() {
		return buildChaptersText(this.markers, {
			firstTitle: t('chapterStart'),
			fallbackTitle: t('chapterFallback')
		});
	}

	handleExportChapters() {
		const text = this.chaptersText;
		if (!text) {
			this.projectNotice = t('chaptersNeedMarkers');
			return;
		}
		const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
		this.chaptersExported();
		triggerDownload(URL.createObjectURL(blob), chaptersFileName(this.projectName));
	}

	handleCopyChapters() {
		const text = this.chaptersText;
		if (!text) {
			this.projectNotice = t('chaptersNeedMarkers');
			return;
		}
		void navigator.clipboard.writeText(text);
		this.chaptersExported();
	}

	private chaptersExported() {
		this.projectNotice = t('chaptersExported');
	}

	/** resolves built-in presets and the user's saved custom presets */
	resolveExportPreset(id: string | null | undefined): ExportPreset | undefined {
		if (!id) return undefined;
		const builtIn = getExportPreset(id);
		if (builtIn) return builtIn;
		const custom = this.customPresets.find((preset) => preset.id === id);
		if (!custom) return undefined;
		const quality =
			EXPORT_QUALITIES.find((item) => item.id === custom.qualityId) ?? DEFAULT_EXPORT_QUALITY;
		const ratio = PLAYER_ASPECT_RATIOS[custom.aspectRatio];
		const resolution = getExportResolution(ratio, quality);
		return {
			id: custom.id,
			label: custom.label,
			shortLabel: custom.label,
			aspectRatio: custom.aspectRatio,
			qualityId: custom.qualityId,
			width: resolution.width,
			height: resolution.height,
			frameFit: custom.frameFit,
			bitrate: custom.bitrate
		};
	}

	/** main export target as variant data, used for dedup and multi-variant jobs */
	resolveCurrentExportVariant(): ExportVariant {
		const preset = this.resolveExportPreset(this.exportPresetId);
		if (preset) return createExportVariantFromPreset(preset);
		const quality = { ...this.exportQuality };
		return {
			presetId: null,
			label: `Custom (${quality.label})`,
			shortLabel: quality.label,
			aspectRatio: this.aspectRatioMode,
			ratio: { ...this.playerAspectRatio },
			qualityId: quality.id,
			width: this.exportResolution.width,
			height: this.exportResolution.height,
			bitrate: quality.bitrate,
			frameFit: 'fit'
		};
	}

	private persistCustomPresets() {
		try {
			localStorage.setItem(
				CUSTOM_EXPORT_PRESETS_STORAGE_KEY,
				serializeCustomPresets(this.customPresets)
			);
		} catch {
			// storage can be unavailable in private mode; presets still work this session
		}
	}

	saveCustomExportPreset(input: CustomPresetInput): CreateCustomPresetResult {
		const result = createCustomPreset(input, this.customPresets);
		if (!result.ok) return result;
		this.customPresets = addCustomPreset(this.customPresets, result.preset);
		this.persistCustomPresets();
		this.applyExportPreset(result.preset.id);
		this.projectNotice = t('customPresetSaved', { name: result.preset.label });
		return result;
	}

	deleteCustomExportPreset(id: string) {
		const preset = this.customPresets.find((item) => item.id === id);
		if (!preset) return;
		this.customPresets = removeCustomPreset(this.customPresets, id);
		this.persistCustomPresets();
		if (this.exportPresetId === id) {
			this.exportPresetId = null;
			this.isSaved = false;
			this.autoSaveBlocked = false;
		}
		this.projectNotice = t('customPresetDeleted', { name: preset.label });
	}

	private persistCustomEffects() {
		try {
			localStorage.setItem(CUSTOM_EFFECTS_STORAGE_KEY, serializeCustomEffects(this.customEffects));
		} catch {
			// storage can be unavailable in private mode; presets still work this session
		}
	}

	saveCustomEffect(id: string | null, input: CustomEffectInput): CreateCustomEffectResult {
		const current = id ? this.customEffects.find((preset) => preset.id === id) : undefined;
		const result = current
			? updateCustomEffect(current, input, this.customEffects)
			: createCustomEffect(input, this.customEffects);
		if (!result.ok) return result;
		this.customEffects = current
			? this.customEffects.map((preset) =>
					preset.id === result.preset.id ? result.preset : preset
				)
			: addCustomEffect(this.customEffects, result.preset);
		this.persistCustomEffects();
		this.projectNotice = t('customEffectSaved', { name: result.preset.name });
		return result;
	}

	deleteCustomEffect(id: string) {
		const preset = this.customEffects.find((item) => item.id === id);
		if (!preset) return;
		this.customEffects = removeCustomEffect(this.customEffects, id);
		this.persistCustomEffects();
		this.projectNotice = t('customEffectDeleted', { name: preset.name });
	}

	importCustomEffects(raw: string): CustomEffectImportOutcome {
		const parsed = parseCustomEffectsImport(raw);
		if (!parsed.ok) return parsed;
		const merged = mergeImportedCustomEffects(this.customEffects, parsed.presets);
		this.customEffects = merged.presets;
		this.persistCustomEffects();
		this.projectNotice = t('customEffectImported', { count: merged.added });
		return { ok: true, added: merged.added };
	}

	applyExportPreset(id: string) {
		const preset = this.resolveExportPreset(id);
		if (!preset) return;
		// the preset resolution is what the file gets, so the project ratio follows
		// it and the preview shows the same 9:16 / 1:1 frame the export produces
		if (preset.aspectRatio !== this.aspectRatioMode) {
			this.playerAspectRatio = { ...PLAYER_ASPECT_RATIOS[preset.aspectRatio] };
			this.aspectRatioMode = preset.aspectRatio;
		}
		// 'fill' presets (9:16, 1:1) crop instead of letterboxing, so clips that
		// still use the untouched default framing switch to cover the frame. The
		// preview and the export read the same clip framing, so both match.
		if (preset.frameFit === 'fill') {
			this.tracks = applyExportFrameFitToTracks(this.tracks, preset.frameFit);
		}
		this.exportQuality =
			EXPORT_QUALITIES.find((q) => q.id === preset.qualityId) ??
			{ ...preset, label: preset.shortLabel };
		this.exportPresetId = preset.id;
		try {
			localStorage.setItem('viko:export-quality', preset.qualityId);
		} catch {
			// storage can be unavailable in private mode
		}
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	handleExportQualityChange(id: string) {
		const q = EXPORT_QUALITIES.find((eq) => eq.id === id);
		if (!q) return;
		this.exportPresetId = null;
		try {
			localStorage.setItem('viko:export-quality', q.id);
		} catch {
			// private mode or storage disabled: the project document still holds it
		}
		if (q.id === this.exportQuality.id) return;
		this.exportQuality = q;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	handleAspectSettingsChange() {
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	handleTimecodeBurnInChange(patch: Partial<TimecodeBurnInSettings>) {
		this.timecodeBurnIn = normalizeTimecodeBurnInSettings({ ...this.timecodeBurnIn, ...patch });
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	setBlurFillEnabled(enabled: boolean) {
		if (this.blurFillEnabled === enabled) return;
		this.blurFillEnabled = enabled;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	setBlurFillStrength(value: number) {
		const next = clampBlurFillStrength(value);
		if (this.blurFillStrength === next) return;
		this.blurFillStrength = next;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	get blurFillSettings(): BlurFillSettings {
		return { enabled: this.blurFillEnabled, strength: this.blurFillStrength };
	}

	setCanvasBackgroundColor(value: string) {
		const next = normalizeCanvasBackgroundColor(value);
		if (this.canvasBackgroundColor === next) return;
		this.canvasBackgroundColor = next;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	setCanvasBackgroundGapsOnly(enabled: boolean) {
		if (this.canvasBackgroundGapsOnly === enabled) return;
		this.canvasBackgroundGapsOnly = enabled;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	get canvasBackgroundSettings(): CanvasBackgroundSettings {
		return { color: this.canvasBackgroundColor, gapsOnly: this.canvasBackgroundGapsOnly };
	}

	requestVisualUpdate(
		clipId: string,
		update: Pick<ClipVisualUpdateRequest, 'transform' | 'color' | 'mask'>
	) {
		const clip = this.tracks
			.flatMap((track) => track.clips)
			.find((candidate) => candidate.id === clipId);
		this.visualUpdateRequest = {
			id: this.createEntityId('visual-update'),
			clipId,
			clipTime: clip
				? Math.min(clip.duration, Math.max(0, this.currentTime - clip.startTime))
				: undefined,
			...update
		};
	}

	runPaletteCommand(cmd: PaletteCommand) {
		sound.select();
		cmd.run();
		this.commandPaletteOpen = false;
	}

	// ---- project document ----

	createProjectDocument(): ProjectDocument {
		return {
			format: PROJECT_FORMAT,
			version: PROJECT_VERSION,
			name: this.projectName,
			tracks: this.tracks,
			mediaAssets: this.mediaAssets,
			mediaFolders: this.mediaFolders,
			markers: this.markers,
			comments: this.comments,
			aspectRatio: { width: this.playerAspectRatio.width, height: this.playerAspectRatio.height },
			aspectRatioMode: this.aspectRatioMode,
			captionBurnIn: this.captionBurnIn,
			captionKaraoke: this.captionKaraoke,
			blurFillEnabled: this.blurFillEnabled,
			blurFillStrength: this.blurFillStrength,
			canvasBackgroundColor: this.canvasBackgroundColor,
			canvasBackgroundGapsOnly: this.canvasBackgroundGapsOnly,
			captionHighlightColor: this.captionHighlightColor,
			timecodeBurnIn: { ...this.timecodeBurnIn },
			startTimecode: this.startTimecode,
			...(this.appliedBrand ? { brand: cloneBrandKit(this.appliedBrand) } : {}),
			frameRate: this.frameRate,
			exportQualityId: this.exportQuality.id,
			exportPresetId: this.exportPresetId,
			loudnessNormalizationEnabled: this.loudnessNormalizationEnabled,
			loudnessTargetLufs: this.loudnessTargetLufs,
			peakLimiterEnabled: this.peakLimiterEnabled,
			peakLimiterCeilingDb: this.peakLimiterCeilingDb,
			updatedAt: Date.now()
		};
	}

	// ---- export/capture/match ----

	/** label of the current export target shown in the navbar and the dialog */
	exportTargetLabel = $derived(
		this.exportPresetId
			? (this.resolveExportPreset(this.exportPresetId)?.shortLabel ?? t('custom'))
			: t('custom')
	);

	exportDialogOpen = $state(false);

	// true when a queue panel is worth showing: jobs running, waiting or finished
	exportPanelVisible = $derived(
		this.exportQueue.some((job) => job.status !== 'done' || job.hasFile) || this.isExporting
	);

	openExportDialog() {
		this.exportDialogOpen = true;
	}

	exportJobCounts = $derived({
		active: this.exportQueue.filter((job) => job.status === 'running').length,
		pending: this.exportQueue.filter((job) => job.status === 'queued').length,
		finished: this.exportQueue.filter((job) => job.status === 'done').length
	});

	private exportRunningJobId: string | null = null;

	handleExportPresetChange(id: string) {
		if (id === CUSTOM_EXPORT_PRESET_ID) {
			this.exportPresetId = null;
			this.isSaved = false;
			this.autoSaveBlocked = false;
			return;
		}
		this.applyExportPreset(id);
	}

	/** true when every asset a queued job needs can still be read from storage */
	private jobMediaAvailable(job: ExportJob): boolean {
		const loadedIds = new Set(this.mediaAssets.map((asset) => asset.id));
		return job.document.mediaAssets.every((asset) => {
			if (!asset.src.startsWith('blob:')) return true;
			return loadedIds.has(asset.id) && asset.src !== '';
		});
	}

	/** starts one export (or every added variant) in the background and returns at once */
	async handleExportVideo(variants: readonly ExportVariant[] = []) {
		if (this.timelineContentEnd <= 0) {
			this.projectNotice = t('timelineIsEmptyAddClipsToExport');
			return;
		}
		// export uses the saved project document, so save first instead of making
		// the user find out why the button is disabled
		if (!this.isSaved) {
			await this.saveProject();
			if (!this.isSaved) {
				this.projectNotice = t('saveTheProjectBeforeExporting');
				return;
			}
		}
		await this.mediaRestorePromise;
		const startTime = this.inOutPoints.in ?? 0;
		const endTime = this.inOutPoints.out ?? this.timelineContentEnd;
		if (endTime <= startTime) {
			this.projectNotice = t('outPointMustBeAfterInPoint');
			return;
		}
		const mainVariant = this.resolveCurrentExportVariant();
		const validation = validateExportVariants(mainVariant, variants);
		if (!validation.ok) {
			const keys: Record<typeof validation.error, Parameters<typeof t>[0]> = {
				duplicate: 'exportVariantDuplicate',
				'too-many': 'exportVariantsTooMany',
				invalid: 'exportVariantInvalid'
			};
			this.projectNotice = t(keys[validation.error]);
			return;
		}
		const preset = this.resolveExportPreset(this.exportPresetId);
		const quality: ExportQuality = preset
			? {
					id: preset.id,
					label: preset.label,
					width: preset.width,
					height: preset.height,
					bitrate: preset.bitrate
				}
			: { ...this.exportQuality };
		const resolution = preset
			? { width: preset.width, height: preset.height }
			: { ...this.exportResolution };
		const baseDocument = createProjectSnapshot(this.createProjectDocument());
		const karaoke = this.captionKaraoke && this.captionBurnIn ? this.getKaraokeCaptionStyle() : null;
		const loudnessNormalization = this.loudnessNormalizationEnabled
			? { targetLufs: this.loudnessTargetLufs }
			: null;
		const peakLimiter = this.peakLimiterEnabled
			? { ceilingDb: this.peakLimiterCeilingDb }
			: null;
		const fileBase =
			this.projectName.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'project';
		const createJob = (options: {
			presetLabel: string;
			shortLabel: string;
			presetId: string | null;
			quality: ExportQuality;
			resolution: { width: number; height: number };
			document: ProjectDocument;
			variant?: ExportJobRecord['variant'];
		}): ExportJob => {
			const id = this.createEntityId('export');
			const shortLabel =
				options.shortLabel.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'export';
			return {
				schemaVersion: EXPORT_JOB_SCHEMA_VERSION,
				id,
				label: this.projectName,
				presetLabel: options.presetLabel,
				quality: options.quality,
				resolution: options.resolution,
				presetId: options.presetId,
				variant: options.variant ?? null,
				format: 'video',
				startTime,
				endTime,
				duration: endTime - startTime,
				karaoke,
				masterVolume: this.mixerMasterVolume,
				loudnessNormalization,
				peakLimiter,
				document: options.document,
				status: 'queued',
				progress: 0,
				message: t('waitingInTheQueue'),
				etaSeconds: null,
				error: null,
				fileName: `${fileBase}-${shortLabel}-${options.resolution.width}x${options.resolution.height}.mp4`,
				createdAt: Date.now(),
				updatedAt: Date.now(),
				hasFile: false
			};
		};
		const mainJob = createJob({
			presetLabel: preset?.label ?? `Custom (${quality.label})`,
			shortLabel: preset?.shortLabel ?? quality.label,
			presetId: preset?.id ?? null,
			quality,
			resolution,
			document: baseDocument
		});
		const variantJobs = validation.variants.map((variant) => {
			const variantDocument = createProjectSnapshot(baseDocument);
			variantDocument.aspectRatio = { ...variant.ratio };
			variantDocument.aspectRatioMode = (
				PLAYER_ASPECT_RATIO_PRESETS as readonly string[]
			).includes(variant.aspectRatio)
				? (variant.aspectRatio as PlayerAspectRatioMode)
				: 'custom';
			if (variant.frameFit === 'fill') {
				variantDocument.tracks = applyExportFrameFitToTracks(
					variantDocument.tracks,
					variant.frameFit
				);
			}
			return createJob({
				presetLabel: variant.label,
				shortLabel: variant.shortLabel,
				presetId: variant.presetId,
				quality: {
					id: variant.presetId ?? variant.qualityId,
					label: variant.label,
					width: variant.width,
					height: variant.height,
					bitrate: variant.bitrate
				},
				resolution: { width: variant.width, height: variant.height },
				document: variantDocument,
				variant: {
					...variant,
					ratio: { ...variant.ratio }
				}
			});
		});
		const jobs = [mainJob, ...variantJobs];
		this.exportQueue = [...this.exportQueue, ...jobs];
		this.exportError = null;
		this.trimFinishedExportJobs();
		this.persistExportQueue();
		const pending = this.exportQueue.filter((item) => item.status === 'queued').length;
		this.projectNotice =
			variantJobs.length > 0
				? t('exportVariantsQueued', { count: jobs.length })
				: this.isExporting
					? `Export added to the queue (${pending} waiting)`
					: t('exportStartedInTheBackground');
		nextStep.show('nextStepAfterExportStarted', 'export');
		void this.processExportQueue();
	}

	/** queues a WAV export of the audible timeline range, mixed offline */
	async handleExportAudio() {
		if (this.timelineContentEnd <= 0) {
			this.projectNotice = t('timelineIsEmptyAddClipsToExport');
			return;
		}
		if (!this.isSaved) {
			await this.saveProject();
			if (!this.isSaved) {
				this.projectNotice = t('saveTheProjectBeforeExporting');
				return;
			}
		}
		await this.mediaRestorePromise;
		const startTime = this.inOutPoints.in ?? 0;
		const endTime = this.inOutPoints.out ?? this.timelineContentEnd;
		if (endTime <= startTime) {
			this.projectNotice = t('outPointMustBeAfterInPoint');
			return;
		}
		if (collectAudioClips(this.tracks, this.mediaAssets).length === 0) {
			this.projectNotice = t('noAudioInTimelineToExport');
			return;
		}
		const id = this.createEntityId('export');
		const fileBase =
			this.projectName.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'project';
		const fileName = `${fileBase}-audio.wav`;
		const job: ExportJob = {
			schemaVersion: EXPORT_JOB_SCHEMA_VERSION,
			id,
			label: this.projectName,
			presetLabel: t('audioWavLabel'),
			quality: { ...this.exportQuality },
			resolution: { width: 0, height: 0 },
			presetId: null,
			variant: null,
			format: 'audio-wav',
			startTime,
			endTime,
			duration: endTime - startTime,
			karaoke: null,
			masterVolume: this.mixerMasterVolume,
			loudnessNormalization: this.loudnessNormalizationEnabled
				? { targetLufs: this.loudnessTargetLufs }
				: null,
			peakLimiter: this.peakLimiterEnabled ? { ceilingDb: this.peakLimiterCeilingDb } : null,
			document: createProjectSnapshot(this.createProjectDocument()),
			status: 'queued',
			progress: 0,
			message: t('waitingInTheQueue'),
			etaSeconds: null,
			error: null,
			fileName,
			createdAt: Date.now(),
			updatedAt: Date.now(),
			hasFile: false
		};
		this.exportQueue = [...this.exportQueue, job];
		this.exportError = null;
		this.trimFinishedExportJobs();
		this.persistExportQueue();
		const pending = this.exportQueue.filter((item) => item.status === 'queued').length;
		this.projectNotice = this.isExporting
			? t('exportQueued', { pending })
			: t('exportStartedInTheBackground');
		nextStep.show('nextStepAfterExportStarted', 'export');
		void this.processExportQueue();
	}

	private updateExportEta(progress: ExportProgress) {
		const now = performance.now();
		const percent = computeExportPercent(progress);
		const first = this.exportSamples[0];
		if (!first) {
			this.exportSamples = [{ at: now, percent }];
			return;
		}
		const elapsed = now - first.at;
		if (elapsed < 1500 || percent - first.percent < 1) return;
		const ratePerMs = (percent - first.percent) / elapsed;
		const remainingMs = (100 - percent) / ratePerMs;
		this.exportSamples.push({ at: now, percent });
		if (this.exportSamples.length > 60) this.exportSamples.shift();
		this.exportEtaSeconds =
			percent >= 99 || !Number.isFinite(remainingMs) || remainingMs <= 0
				? null
				: remainingMs / 1000;
	}

	/** cancels the running export and drops the jobs that have not started yet */
	cancelExport() {
		if (!this.isExporting) return;
		this.exportCancelling = true;
		this.exportQueue = this.exportQueue.filter((job) => job.status !== 'queued');
		this.projectNotice = t('cancellingExport');
		this.persistExportQueue();
		this.exportAbortController?.abort();
		void this.releaseExportWakeLock();
	}

	/** cancels one job: drops it from the queue or stops it when it is running */
	dismissMemoryWarning() {
		this.memoryWarning = null;
		this.memoryWarningDismissed = true;
	}

	cancelExportJob(id: string) {
		const job = this.exportQueue.find((item) => item.id === id);
		if (!job) return;
		if (job.status === 'running') {
			this.exportAbortController?.abort();
			void this.releaseExportWakeLock();
			return;
		}
		void this.removeExportJob(id);
	}

	/** keeps the screen awake while an export runs; silently skipped when unsupported */
	private async acquireExportWakeLock() {
		if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
		const wakeLock = navigator.wakeLock;
		if (!wakeLock || typeof wakeLock.request !== 'function') return;
		if (this.exportWakeLock && !this.exportWakeLock.released) return;
		const requestId = ++this.exportWakeLockRequestId;
		try {
			const lock = await wakeLock.request('screen');
			if (requestId !== this.exportWakeLockRequestId || !this.isExporting) {
				await lock.release().catch(() => {});
				return;
			}
			this.exportWakeLock = lock;
			lock.addEventListener('release', () => {
				if (this.exportWakeLock === lock) this.exportWakeLock = null;
			});
		} catch {
			// wake lock is optional: unsupported, denied or hidden tabs keep exporting
		}
	}

	private async releaseExportWakeLock() {
		this.exportWakeLockRequestId += 1;
		const lock = this.exportWakeLock;
		this.exportWakeLock = null;
		if (!lock) return;
		try {
			await lock.release();
		} catch {
			// already released by the browser
		}
	}

	/** puts an interrupted, failed or cancelled job back at the end of the queue */
	// a job stores the media list as it was when it was queued, so its blob URLs die
// with the page. after a reload the same assets exist again under new URLs, so
// every run re-points the job document at the live project copies by id
private resolveJobMedia(job: ExportJob): MediaAsset[] {
		const live = new Map(this.mediaAssets.map((asset) => [asset.id, asset]));
		return job.document.mediaAssets.map((asset) => {
			const current = live.get(asset.id);
			if (!current?.src) return asset;
			return { ...asset, src: current.src, playbackSupported: current.playbackSupported };
		});
	}

	async retryExportJob(id: string) {
		const job = this.exportQueue.find((item) => item.id === id);
		if (!job || !canRestartExportJob(job)) return;
		if (!this.jobMediaAvailable(job)) {
			this.projectNotice = t('theMediaForThisExportIsNoLongerInTheProject');
			return;
		}
		await this.deleteExportFile(id);
		this.exportQueue = this.exportQueue.map((item) =>
			item.id === id
				? {
						...item,
						status: 'queued',
						progress: 0,
						message: t('waitingInTheQueue'),
						etaSeconds: null,
						hasFile: false,
						updatedAt: Date.now()
					}
				: item
		);
		this.exportError = null;
		this.persistExportQueue();
		this.projectNotice = t('exportAddedBackToTheQueue');
		void this.processExportQueue();
	}

	/** downloads a finished job; falls back to the stored blob after a reload */
	async downloadExportJob(id: string) {
		const job = this.exportQueue.find((item) => item.id === id);
		if (!job || job.status !== 'done') return;
		const live = this.exportFileUrls.get(id);
		if (live) {
			triggerDownload(live, job.fileName);
			return;
		}
		const blob = await getSettingBlob(`${EXPORT_FILE_SETTING_PREFIX}${id}`).catch(() => null);
		if (!blob) {
			this.projectNotice = t('theExportedFileIsNoLongerStoredRunTheExportAgain');
			return;
		}
		triggerDownload(URL.createObjectURL(blob), job.fileName);
	}

	async clearFinishedExports() {
		const finished = this.exportQueue.filter((job) => job.status === 'done');
		if (finished.length === 0) return;
		this.exportQueue = this.exportQueue.filter((job) => job.status !== 'done');
		this.persistExportQueue();
		await Promise.all(finished.map((job) => this.deleteExportFile(job.id)));
		this.projectNotice = t('finishedExportsCleared');
	}

	private async removeExportJob(id: string) {
		this.exportQueue = this.exportQueue.filter((job) => job.id !== id);
		this.persistExportQueue();
		await this.deleteExportFile(id);
	}

	private async deleteExportFile(id: string) {
		const url = this.exportFileUrls.get(id);
		if (url) {
			URL.revokeObjectURL(url);
			this.exportFileUrls.delete(id);
		}
		await deleteSetting(`${EXPORT_FILE_SETTING_PREFIX}${id}`).catch(() => {});
	}

	private trimFinishedExportJobs() {
		const finished = this.exportQueue.filter((job) => job.status === 'done');
		if (finished.length <= MAX_FINISHED_EXPORT_JOBS) return;
		const dropCount = finished.length - MAX_FINISHED_EXPORT_JOBS;
		const dropIds = new Set(finished.slice(0, dropCount).map((job) => job.id));
		this.exportQueue = this.exportQueue.filter((job) => !dropIds.has(job.id));
		for (const id of dropIds) void this.deleteExportFile(id);
	}

	private queuePersistTimer: ReturnType<typeof setTimeout> | null = null;

	/** writes the job list to IndexedDB; throttled because progress updates often */
	private persistExportQueue() {
		if (this.queuePersistTimer) return;
		this.queuePersistTimer = setTimeout(() => {
			this.queuePersistTimer = null;
			void this.writeExportQueue();
		}, 400);
	}

	private async writeExportQueue() {
		const records = this.exportQueue.map((job) =>
			createJobSnapshot({
				...job,
				// a page reload ends the running encoder, so the stored copy must
				// say it was interrupted instead of pretending it still runs
				status: job.status === 'running' ? 'interrupted' : job.status,
				message: job.status === 'running' ? t('interruptedByAPageReload') : job.message,
				etaSeconds: null
			})
		);
		await setSetting(EXPORT_QUEUE_SETTING_KEY, records).catch(() => {});
	}

	/** reads the saved job list and marks anything that was running as interrupted */
	private async restoreExportQueue() {
		let stored: unknown = null;
		try {
			stored = await getSetting<unknown>(EXPORT_QUEUE_SETTING_KEY);
		} catch {
			stored = null;
		}
		const storedJobs = restoreExportJobRecords(stored, t('interruptedByAPageReload'));
		if (storedJobs.length === 0) return;
		const restored: ExportJob[] = [];
		for (const job of storedJobs) {
			restored.push({
				...job,
				hasFile: job.status === 'done' ? await this.storedExportFileExists(job.id) : false
			});
		}
		this.exportQueue = restored;
		this.persistExportQueue();
		// jobs that never started keep their place and continue automatically
		if (this.exportQueue.some((job) => job.status === 'queued')) void this.processExportQueue();
	}

	private async storedExportFileExists(id: string): Promise<boolean> {
		const blob = await getSettingBlob(`${EXPORT_FILE_SETTING_PREFIX}${id}`).catch(() => null);
		return blob !== null;
	}

	updateExportJob(id: string, patch: Partial<ExportJob>) {
		this.exportQueue = this.exportQueue.map((job) =>
			job.id === id ? { ...job, ...patch, updatedAt: Date.now() } : job
		);
	}

	private setExportJobStatus(id: string, status: ExportJobStatus, message: string) {
		this.exportQueue = this.exportQueue.map((job) =>
			job.id === id ? { ...job, status, message, updatedAt: Date.now() } : job
		);
	}

	private async runExportJob(job: ExportJob) {
		job = { ...job, document: { ...job.document, mediaAssets: this.resolveJobMedia(job) } };
		const { exportVideo, exportAudioWav } = await import('$lib/export');
		const controller = new AbortController();
		this.exportAbortController = controller;
		this.exportRunningJobId = job.id;
		this.exportSamples = [];
		this.exportEtaSeconds = null;
		this.exportCancelling = false;
		let lastAutosaveAt = performance.now();
		this.setExportJobStatus(job.id, 'running', t('starting'));
		this.isExporting = true;
		void this.acquireExportWakeLock();
		this.persistExportQueue();
		const onProgress = (progress: ExportProgress) => {
			this.exportProgress = progress;
			this.updateExportEta(progress);
			const percent = computeExportPercent(progress);
			this.updateExportJob(job.id, {
				progress: percent,
				message: progress.message,
				etaSeconds: this.exportEtaSeconds
			});
			this.persistExportQueue();
			// keep a recovery snapshot fresh during a long export, so a tab
			// reload or crash never loses edits made while it was running
			if (!this.isSaved && performance.now() - lastAutosaveAt > 10_000) {
				lastAutosaveAt = performance.now();
				this.saveAutosaveSnapshot();
			}
		};
		const duration = Math.max(
			...job.document.tracks.flatMap((track) =>
				track.clips.map((clip) => clip.startTime + clip.duration)
			),
			0
		);
		let blob: Blob | null;
		if (job.format === 'audio-wav') {
			blob = await exportAudioWav({
				tracks: job.document.tracks,
				mediaAssets: job.document.mediaAssets,
				startTime: job.startTime,
				endTime: job.endTime,
				masterVolume: job.masterVolume,
				loudnessNormalization: job.loudnessNormalization,
				peakLimiter: job.peakLimiter,
				signal: controller.signal,
				onProgress
			});
		} else {
			blob = await exportVideo({
				tracks: job.document.tracks,
				mediaAssets: job.document.mediaAssets,
				quality: { ...job.quality, ...job.resolution },
				duration,
				startTime: job.startTime,
				endTime: job.endTime,
				burnInCaptions: job.document.captionBurnIn !== false,
				karaoke: job.karaoke,
				timecode: job.document.timecodeBurnIn ?? null,
				startTimecode: job.document.startTimecode ?? DEFAULT_START_TIMECODE,
				blurFill: getBlurFillSettings(job.document),
				canvasBackground: getCanvasBackgroundSettings(job.document),
				masterVolume: job.masterVolume,
				loudnessNormalization: job.loudnessNormalization,
				peakLimiter: job.peakLimiter,
				signal: controller.signal,
				onProgress
			});
		}
		if (controller.signal.aborted) {
			throw new DOMException(t('exportCancelled'), 'AbortError');
		}
		if (!blob) {
			throw new Error(
				t(
					job.format === 'audio-wav'
						? 'theAudioExportDidNotProduceAFile'
						: 'theEncoderStoppedBeforeItProducedAVideo'
				)
			);
		}
		// the file stays in the queue panel for download and inside IndexedDB so a
		// reload keeps it; the editor is not blocked by an automatic download
		const url = URL.createObjectURL(blob);
		this.exportFileUrls.set(job.id, url);
		await setSetting(`${EXPORT_FILE_SETTING_PREFIX}${job.id}`, blob).catch(() => {});
		this.updateExportJob(job.id, {
			status: 'done',
			progress: 100,
			message: t('finishedReadyToDownload'),
			etaSeconds: null,
			hasFile: true,
			error: null
		});
		this.trimFinishedExportJobs();
		this.persistExportQueue();
		const mutedRampAudio = job.document.tracks.some((track) =>
			track.clips.some(
				(clip) =>
					clip.reversed === true &&
					clip.keyframes?.some((keyframe) => keyframe.property === 'speed')
			)
		);
		if (job.format === 'audio-wav') {
			this.projectNotice = mutedRampAudio
				? t('audioExportFinishedMutedAudio', { fileName: job.fileName })
				: t('audioExportFinished', { fileName: job.fileName });
		} else {
			this.projectNotice = `${job.presetLabel} export finished (${job.resolution.width}x${job.resolution.height})`;
			if (mutedRampAudio) {
				this.projectNotice = `${job.presetLabel} export finished - reversed speed-ramp audio was muted`;
			}
		}
		nextStep.show('nextStepAfterExportFinished', 'export');
		sound.complete();
	}

	// retry restarts the failed job; the progress panel never stays stuck because
	// isExporting and exportProgress are reset in finally on every failure
	async retryExport() {
		const failed = this.exportError;
		if (!failed || this.isExporting) return;
		this.exportError = null;
		sound.start();
		await failed.retry();
	}

	dismissExportError() {
		if (this.isExporting) return;
		this.exportError = null;
	}

	private resetExportState() {
		this.exportProgress = null;
		this.exportEtaSeconds = null;
		this.exportCancelling = false;
		this.exportAbortController = null;
		this.exportRunningJobId = null;
		this.exportSamples = [];
	}

	private async processExportQueue() {
		if (this.isExporting) return;
		this.isExporting = true;
		try {
			for (;;) {
				const job = this.exportQueue.find((item) => item.status === 'queued');
				if (!job) break;
				this.resetExportState();
				try {
					await this.runExportJob(job);
				} catch (error) {
					if (isAbortError(error)) {
						const cancelled = this.exportQueue.find((item) => item.id === job.id);
						if (cancelled && cancelled.status === 'running') {
							this.updateExportJob(job.id, {
								status: 'cancelled',
								message: t('cancelled'),
								progress: 0,
								etaSeconds: null
							});
						}
						this.projectNotice = t('exportCancelled');
						this.persistExportQueue();
						continue;
					}
					const message = describeExportError(error);
					this.updateExportJob(job.id, {
						status: 'failed',
						message,
						error: message,
						etaSeconds: null
					});
					this.persistExportQueue();
					this.projectNotice = `${job.presetLabel}: ${message}`;
					sound.error();
					continue;
				}
			}
		} finally {
			// always release the progress panel so the editor never stays in "exporting"
			await this.releaseExportWakeLock();
			this.resetExportState();
			this.isExporting = false;
		}
	}

	async handleLutPreview(lutId: string | null, canvas: HTMLCanvasElement) {
		if (!lutId || !this.selectedClip?.assetId) return;
		const lut = getLutPreset(lutId);
		if (!lut) return;
		try {
			await this.mediaRestorePromise;
			const renderer = createFrameRenderer(this.tracks, this.mediaAssets);
			try {
				canvas.width = 96;
				canvas.height = 54;
				const time = Math.min(
					this.selectedClip.startTime + this.selectedClip.duration - 1 / FRAME_RATE,
					Math.max(this.selectedClip.startTime, this.currentTime)
				);
				await renderer.render(canvas, time, { lutOverride: lut });
			} finally {
				renderer.dispose();
			}
		} catch {
			// Thumbnail failure must not interrupt grading.
		}
	}

	async handleAutoLevels() {
		const target = this.selectedClip;
		if (!target?.assetId || this.autoLeveling) return;
		this.autoLeveling = true;
		try {
			await this.mediaRestorePromise;
			const renderer = createFrameRenderer(this.tracks, this.mediaAssets);
			try {
				const canvas = document.createElement('canvas');
				canvas.width = 256;
				canvas.height = Math.max(
					2,
					Math.round((256 * this.playerAspectRatio.height) / this.playerAspectRatio.width)
				);
				const context = canvas.getContext('2d', { willReadFrequently: true });
				if (!context) return;
				const time = Math.min(
					target.startTime + target.duration - 1 / FRAME_RATE,
					Math.max(target.startTime, this.currentTime)
				);
				await renderer.render(canvas, time, { skipGrade: true });
				const stats = computeBandStats(context.getImageData(0, 0, canvas.width, canvas.height));
				const reference = {
					shadows: { red: 0.12, green: 0.12, blue: 0.12, luma: 0.12 },
					midtones: { red: 0.5, green: 0.5, blue: 0.5, luma: 0.5 },
					highlights: { red: 0.88, green: 0.88, blue: 0.88, luma: 0.88 }
				};
				const match = computeGradeMatch(stats, reference);
				this.handleClipPropertyChange(target.id, (clip) => ({
					...clip,
					colorGrade: {
						...(clip.colorGrade ?? cloneColorGrade(DEFAULT_COLOR_GRADE)),
						curves: {
							...(clip.colorGrade ?? DEFAULT_COLOR_GRADE).curves,
							master: match.masterCurve
						}
					}
				}));
				this.projectNotice = t('autoLevelsApplied');
				sound.complete();
			} finally {
				renderer.dispose();
			}
		} catch {
			this.projectNotice = t('autoLevelsFailed');
			sound.error();
		} finally {
			this.autoLeveling = false;
		}
	}

	async handleMatchColor(referenceClipId: string) {
		const target = this.selectedClip;
		if (!target || this.matchingClipId) return;
		const reference = this.tracks
			.flatMap((track) => track.clips)
			.find((clip) => clip.id === referenceClipId);
		if (!reference?.assetId || !target.assetId) {
			this.projectNotice = t('bothClipsNeedMediaToMatchColor');
			return;
		}
		if (reference.id === target.id) return;
		this.matchingClipId = target.id;
		try {
			await this.mediaRestorePromise;
			// sample the target without its current color adjust so the solver can
			// write the final bounded values straight into the clip's grading fields
			const sampleTracks = this.tracks.map((track) => ({
				...track,
				clips: track.clips.map((clip) =>
					clip.id === target.id
						? {
								...clip,
								colorAdjust: { ...DEFAULT_COLOR_ADJUST },
								keyframes: clip.keyframes?.filter(
									(frame) =>
										frame.property !== 'brightness' &&
										frame.property !== 'contrast' &&
										frame.property !== 'saturation' &&
										frame.property !== 'hue'
								)
							}
						: clip
				)
			}));
			const renderer = createFrameRenderer(sampleTracks, this.mediaAssets);
			try {
				const canvas = document.createElement('canvas');
				const safeAspect =
					this.playerAspectRatio.width > 0 && this.playerAspectRatio.height > 0
						? this.playerAspectRatio
						: { width: 16, height: 9 };
				canvas.width = 64;
				canvas.height = Math.max(2, Math.round((64 * safeAspect.height) / safeAspect.width));
				const context = canvas.getContext('2d', { willReadFrequently: true });
				if (!context) return;
				const targetTime = Math.min(
					target.startTime + target.duration - 1 / FRAME_RATE,
					Math.max(target.startTime, this.currentTime)
				);
				const referenceTime = Math.min(
					reference.startTime + reference.duration - 1 / FRAME_RATE,
					Math.max(reference.startTime, reference.startTime + reference.duration / 2)
				);
				await renderer.render(canvas, targetTime, { skipGrade: true });
				const targetAverage = computeAverageColor(
					context.getImageData(0, 0, canvas.width, canvas.height)
				);
				await renderer.render(canvas, referenceTime);
				const referenceAverage = computeAverageColor(
					context.getImageData(0, 0, canvas.width, canvas.height)
				);
				const match = computeColorMatchAdjustment(
					targetAverage,
					referenceAverage,
					target.colorAdjust ?? DEFAULT_COLOR_ADJUST
				);
				this.flushClipPropertyChange();
				this.clipPropertyChangeRequest = {
					id: this.createEntityId('clip-color-match'),
					clipId: target.id,
					updater: (clip) => ({
						...clip,
						colorAdjust: {
							...(clip.colorAdjust ?? DEFAULT_COLOR_ADJUST),
							temperature: match.temperature,
							tint: match.tint,
							brightness: match.brightness,
							saturation: match.saturation
						}
					}),
					historyLabel: 'historyColorMatch'
				};
				this.projectNotice = t('colorMatchedTo', { name: reference.name });
				sound.complete();
			} finally {
				renderer.dispose();
			}
		} catch {
			this.projectNotice = t('colorMatchFailed');
			sound.error();
		} finally {
			this.matchingClipId = null;
		}
	}

	async handleCaptureFrame(format: 'png' | 'jpeg') {
		if (this.isCapturingFrame || this.isExporting) return;
		if (this.timelineContentEnd <= 0) {
			this.projectNotice = t('timelineIsEmptyNothingToCapture');
			return;
		}
		this.isCapturingFrame = true;
		try {
			const blob = await exportFrame({
				tracks: this.tracks,
				mediaAssets: this.mediaAssets,
				time: Math.min(this.currentTime, this.timelineContentEnd),
				resolution: this.exportResolution,
				format,
				blurFill: this.blurFillSettings,
				canvasBackground: this.canvasBackgroundSettings
			});
			if (!blob) {
				this.projectNotice = t('frameCouldNotBeCaptured');
				return;
			}
			const extension = format === 'jpeg' ? 'jpg' : 'png';
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url;
			link.download = `${this.projectName.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'project'}-frame-${extension}`;
			link.click();
			setTimeout(() => URL.revokeObjectURL(url), 60_000);
			this.projectNotice = `Frame captured (${this.exportResolution.width}x${this.exportResolution.height})`;
			sound.complete();
		} catch {
			this.projectNotice = t('frameCouldNotBeCaptured');
			sound.error();
		} finally {
			this.isCapturingFrame = false;
		}
	}

	async handleAddFrameToMediaBin() {
		if (this.isCapturingFrame || this.isExporting) return;
		if (this.timelineContentEnd <= 0) {
			this.projectNotice = t('timelineIsEmptyNothingToCapture');
			return;
		}
		this.isCapturingFrame = true;
		try {
			const blob = await exportFrame({
				tracks: this.tracks,
				mediaAssets: this.mediaAssets,
				time: Math.min(this.currentTime, this.timelineContentEnd),
				resolution: this.exportResolution,
				format: 'png',
				blurFill: this.blurFillSettings,
				canvasBackground: this.canvasBackgroundSettings
			});
			if (!blob) {
				this.projectNotice = t('frameCouldNotBeCaptured');
				return;
			}
			const src = URL.createObjectURL(blob);
			const asset = createFrameStillAsset({
				id: crypto.randomUUID(),
				name: nextFrameStillName(
					this.mediaAssets.map((candidate) => candidate.name),
					(index) => t('frameStillName', { n: index })
				),
				src,
				blob,
				width: this.exportResolution.width,
				height: this.exportResolution.height
			});
			if (!asset) {
				URL.revokeObjectURL(src);
				this.projectNotice = t('frameCouldNotBeCaptured');
				sound.error();
				return;
			}
			this.handleMediaAssetsChange([...this.mediaAssets, asset]);
			this.projectNotice = t('frameAddedToMediaBin', { name: asset.name });
			sound.complete();
		} catch {
			this.projectNotice = t('frameCouldNotBeCaptured');
			sound.error();
		} finally {
			this.isCapturingFrame = false;
		}
	}

	// ---- project library ----

	private libraryStorage(): Storage | null {
		try {
			return typeof window === 'undefined' ? null : window.localStorage;
		} catch {
			return null;
		}
	}

	private syncActiveLibraryProject(id: string | null) {
		this.activeLibraryProjectId = id;
		writeActiveLibraryProjectId(this.libraryStorage(), id);
	}

	private upsertLibraryProject(entry: LibraryProject) {
		this.libraryProjects = sortLibraryProjects([
			entry,
			...this.libraryProjects.filter((project) => project.id !== entry.id)
		]);
	}

	private async persistActiveProjectToLibrary(): Promise<LibraryProject> {
		const now = Date.now();
		const snapshot = createProjectSnapshot(this.createProjectDocument());
		const existing = this.activeLibraryProjectId
			? this.libraryProjects.find((project) => project.id === this.activeLibraryProjectId)
			: undefined;
		let entry: LibraryProject;
		if (existing) {
			entry = updateLibraryProject(existing, snapshot, now);
		} else {
			const name = uniqueProjectName(
				normalizeProjectName(this.projectName, t('untitledProject')),
				this.libraryProjects.map((project) => project.name)
			);
			entry = createLibraryProject({
				id: crypto.randomUUID(),
				name,
				document: snapshot,
				now
			});
		}
		// write the shared media blobs and keep the active working project current
		await Promise.all([saveProjectToDb(entry.document), saveLibraryProject(entry)]);
		this.upsertLibraryProject(entry);
		this.syncActiveLibraryProject(entry.id);
		if (this.projectName !== entry.name) {
			this.projectName = entry.name;
			this.rememberProjectName(entry.name);
		}
		return entry;
	}

	async saveCurrentProjectToLibrary() {
		if (this.libraryBusy) return;
		this.libraryBusy = true;
		try {
			const entry = await this.persistActiveProjectToLibrary();
			this.projectNotice = t('projectSavedToLibrary', { name: entry.name });
			sound.success();
		} catch {
			this.projectNotice = t('projectCouldNotBeSaved');
			sound.error();
		} finally {
			this.libraryBusy = false;
		}
	}

	async openLibraryProject(id: string) {
		if (this.libraryBusy || this.isRestoringProject) return;
		this.libraryBusy = true;
		this.isRestoringProject = true;
		try {
			// save the active project first so switching never loses unsaved work
			await this.persistActiveProjectToLibrary();
			const target = this.libraryProjects.find((project) => project.id === id);
			if (!target) throw new Error('Project not found in library');
			const loadSequence = this.projectLoadSequence + 1;
			this.projectLoadSequence = loadSequence;
			disposeRestoredMedia();
			const restoredMedia = await restoreMediaAssets(target.document.mediaAssets);
			if (this.projectLoadSequence !== loadSequence) return;
			const now = Date.now();
			const openedDocument: ProjectDocument = {
				...target.document,
				name: target.name,
				mediaAssets: restoredMedia,
				updatedAt: now
			};
			this.applyProjectDocument(openedDocument);
			void this.refreshMissingAssetMetadata(restoredMedia, this.projectLoadSequence);
			await saveProjectDocument(openedDocument);
			this.autoSaveEnabled = true;
			this.autoSaveBlocked = false;
			this.pendingRestoreProject = null;
			this.pendingRecovery = null;
			this.syncActiveLibraryProject(target.id);
			this.projectNotice = t('projectOpenedFromLibrary', { name: target.name });
			sound.success();
		} catch {
			this.projectNotice = t('projectCouldNotBeRestored');
			sound.error();
		} finally {
			this.isRestoringProject = false;
			this.libraryBusy = false;
		}
	}

	async duplicateLibraryProjectById(id: string) {
		if (this.libraryBusy) return;
		const source = this.libraryProjects.find((project) => project.id === id);
		if (!source) return;
		this.libraryBusy = true;
		try {
			const now = Date.now();
			const copy = duplicateLibraryProject(
				source,
				this.libraryProjects.map((project) => project.name),
				now,
				crypto.randomUUID()
			);
			const entry: LibraryProject = {
				...copy,
				document: createProjectSnapshot(copy.document)
			};
			await saveLibraryProject(entry);
			this.upsertLibraryProject(entry);
			this.projectNotice = t('projectDuplicatedInLibrary', { name: entry.name });
			sound.success();
		} catch {
			this.projectNotice = t('projectCouldNotBeSaved');
			sound.error();
		} finally {
			this.libraryBusy = false;
		}
	}

	async renameLibraryProjectById(id: string, name: string) {
		if (this.libraryBusy) return;
		const source = this.libraryProjects.find((project) => project.id === id);
		if (!source) return;
		const now = Date.now();
		const renamed = renameLibraryProject(source, name, now);
		if (renamed.name === source.name) return;
		const updated: LibraryProject = {
			...renamed,
			document: createProjectSnapshot(renamed.document)
		};
		this.libraryBusy = true;
		try {
			await saveLibraryProject(updated);
			this.upsertLibraryProject(updated);
			if (this.activeLibraryProjectId === updated.id) {
				this.projectName = updated.name;
				this.rememberProjectName(updated.name);
				await saveProjectDocument({
					...createProjectSnapshot(this.createProjectDocument()),
					name: updated.name,
					updatedAt: updated.updatedAt
				});
			}
			this.projectNotice = t('projectRenamedInLibrary', { name: updated.name });
		} catch {
			this.projectNotice = t('projectCouldNotBeSaved');
			sound.error();
		} finally {
			this.libraryBusy = false;
		}
	}

	async deleteLibraryProjectById(id: string) {
		if (this.libraryBusy) return;
		const target = this.libraryProjects.find((project) => project.id === id);
		if (!target) return;
		this.libraryBusy = true;
		try {
			await deleteLibraryProjectFromDb(id);
			this.libraryProjects = this.libraryProjects.filter((project) => project.id !== id);
			if (this.activeLibraryProjectId === id) this.syncActiveLibraryProject(null);
			this.projectNotice = t('projectDeletedFromLibrary', { name: target.name });
			sound.delete();
		} catch {
			this.projectNotice = t('projectCouldNotBeDeleted');
			sound.error();
		} finally {
			this.libraryBusy = false;
		}
	}

	// ---- user templates ----

	async saveCurrentProjectAsTemplate(rawName: string): Promise<boolean> {
		if (this.userTemplatesBusy) return false;
		const baseName = normalizeUserTemplateName(rawName);
		if (!baseName) return false;
		this.userTemplatesBusy = true;
		try {
			const now = Date.now();
			const snapshot = createProjectSnapshot(this.createProjectDocument());
			const template = createUserTemplate({
				id: crypto.randomUUID(),
				name: baseName,
				document: snapshot,
				now,
				existingNames: this.userTemplates.map((entry) => entry.name)
			});
			if (!template) return false;
			const next = addUserTemplate(this.userTemplates, template);
			await Promise.all([
				saveProjectToDb(snapshot),
				setSetting(USER_TEMPLATES_SETTING_KEY, next)
			]);
			this.userTemplates = next;
			this.projectNotice = t('templateSaved', { name: template.name });
			sound.success();
			return true;
		} catch {
			this.projectNotice = t('templateCouldNotBeSaved');
			sound.error();
			return false;
		} finally {
			this.userTemplatesBusy = false;
		}
	}

	async deleteUserTemplate(id: string) {
		if (this.userTemplatesBusy) return;
		const target = this.userTemplates.find((entry) => entry.id === id);
		if (!target) return;
		this.userTemplatesBusy = true;
		try {
			const next = removeUserTemplate(this.userTemplates, id);
			await setSetting(USER_TEMPLATES_SETTING_KEY, next);
			this.userTemplates = next;
			this.projectNotice = t('templateDeleted', { name: target.name });
			sound.delete();
		} catch {
			this.projectNotice = t('templateCouldNotBeDeleted');
			sound.error();
		} finally {
			this.userTemplatesBusy = false;
		}
	}

	async applyUserTemplate(id: string) {
		if (this.userTemplatesBusy || this.isRestoringProject) return;
		const template = this.userTemplates.find((entry) => entry.id === id);
		if (!template) return;
		this.userTemplatesBusy = true;
		this.isRestoringProject = true;
		const loadSequence = this.projectLoadSequence + 1;
		this.projectLoadSequence = loadSequence;
		sound.open();
		this.syncActiveLibraryProject(null);
		try {
			disposeRestoredMedia();
			const restoredMedia = await restoreMediaAssets(template.document.mediaAssets);
			if (this.projectLoadSequence !== loadSequence) return;
			const relinkedMedia = await this.autoRelinkGrantedAssets(restoredMedia);
			if (this.projectLoadSequence !== loadSequence) return;
			this.applyProjectDocument({
				...template.document,
				name: template.name,
				mediaAssets: relinkedMedia,
				updatedAt: Date.now()
			});
			this.pendingRestoreProject = null;
			this.pendingRecovery = null;
			void this.refreshMissingAssetMetadata(relinkedMedia, this.projectLoadSequence);
			this.templateId = null;
			this.isSaved = false;
			this.autoSaveBlocked = false;
			this.projectNotice = t('templateReady', { name: template.name });
			sound.success();
		} catch {
			this.projectNotice = t('templateCouldNotBeApplied');
			sound.error();
		} finally {
			this.isRestoringProject = false;
			this.userTemplatesBusy = false;
		}
	}

	// ---- save/load/restore ----

	async saveProject() {
		if (this.isSaving) return;
		this.isSaving = true;
		try {
			await this.loadVersionHistory();
			const document = this.createProjectDocument();
			const versionDoc = createProjectSnapshot(document);
			const newVersion: ProjectVersion = {
				id: this.createEntityId('version'),
				createdAt: document.updatedAt,
				document: versionDoc
			};
			const nextVersions = [newVersion, ...this.versions].slice(0, MAX_VERSIONS);
			await Promise.all([saveProjectToDb(document), saveVersions(nextVersions)]);
			this.versions = nextVersions;
			void this.generateVersionThumbnail(newVersion);
			const isFirstSave = !this.autoSaveEnabled;
			this.autoSaveEnabled = true;
			this.autoSaveBlocked = false;
			this.isSaved = true;
			this.startPanelOpen = false;
			this.rememberProjectName(this.projectName);
			let backupError: string | null = null;
			if (projectBackup.hasFolder && projectBackup.supported) {
				const backupResult = await projectBackup.backup(document);
				if (!backupResult.ok) backupError = t(projectBackupErrorKey(backupResult.reason));
			}
			if (backupError) {
				this.projectNotice = backupError;
				sound.error();
			} else {
				this.projectNotice = isFirstSave ? t('projectSavedAutoSaveEnabled') : t('projectSaved');
				sound.success();
			}
		} catch {
			this.autoSaveBlocked = true;
			this.projectNotice = t('projectCouldNotBeSaved');
			sound.error();
		} finally {
			this.isSaving = false;
		}
	}

	downloadProject() {
		try {
			const doc = this.createProjectDocument();
			const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url;
			link.download = `${this.projectName.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'project'}.viko`;
			link.click();
			URL.revokeObjectURL(url);
			this.projectNotice = t('projectFileExported');
		} catch {
			this.projectNotice = t('projectFileCouldNotBeExported');
		}
	}

	async backupProjectNow() {
		if (!projectBackup.hasFolder) {
			projectBackup.error = 'no-folder';
			this.projectNotice = t('projectBackupNoFolder');
			return;
		}
		const result = await projectBackup.backup(this.createProjectDocument());
		if (result.ok) {
			this.projectNotice = t('projectBackupDone', { folder: projectBackup.folderName ?? '' });
			sound.success();
		} else {
			this.projectNotice = t(projectBackupErrorKey(result.reason));
			sound.error();
		}
	}

	applyProjectDocument(document: ProjectDocument) {
		this.projectLoadSequence += 1;
		this.projectName = document.name;
		this.startPanelOpen = false;
		this.rememberProjectName(document.name);
		this.tracks = document.tracks;
		this.mediaAssets = document.mediaAssets;
		this.mediaFolders = document.mediaFolders ?? [];
		this.markers = document.markers ?? [];
		this.comments = sanitizeComments(document.comments);
		this.beatResult = null;
		this.inOutPoints = { in: null, out: null };
		this.currentTime = 0;
		this.isPlaying = false;
		this.selectedClipId = null;
		this.playerAspectRatio = isValidAspectRatio(document.aspectRatio)
			? { width: document.aspectRatio.width, height: document.aspectRatio.height }
			: { width: 16, height: 9 };
		this.aspectRatioMode = document.aspectRatioMode ?? '16:9';
		this.exportPresetId = this.resolveExportPreset(document.exportPresetId)
			? (document.exportPresetId ?? null)
			: null;
		this.loudnessNormalizationEnabled = document.loudnessNormalizationEnabled === true;
		this.loudnessTargetLufs = normalizeLoudnessTargetLufs(document.loudnessTargetLufs);
		this.peakLimiterEnabled = document.peakLimiterEnabled !== false;
		this.peakLimiterCeilingDb = normalizePeakLimiterCeilingDb(document.peakLimiterCeilingDb);
		this.lastLoudnessSignature = null;
		this.resetLoudnessMeasurement();
		this.captionBurnIn = document.captionBurnIn !== false;
		this.captionKaraoke = document.captionKaraoke === true;
		this.blurFillEnabled = document.blurFillEnabled === true;
		this.blurFillStrength = clampBlurFillStrength(document.blurFillStrength);
		const canvasBackground = getCanvasBackgroundSettings(document);
		this.canvasBackgroundColor = canvasBackground.color;
		this.canvasBackgroundGapsOnly = canvasBackground.gapsOnly;
		this.captionHighlightColor =
			document.captionHighlightColor ?? DEFAULT_KARAOKE_STYLE.highlightColor;
		this.timecodeBurnIn = normalizeTimecodeBurnInSettings(document.timecodeBurnIn);
		this.appliedBrand = document.brand ? cloneBrandKit(document.brand) : null;
		this.frameRate = document.frameRate ?? DEFAULT_FRAME_RATE;
		this.startTimecode = normalizeStartTimecode(document.startTimecode, this.frameRate);
		// older projects have no quality id: fall back to the 720p default (after
		// the local last-used value) so a reload keeps the chosen resolution
		let rememberedQualityId: string | null = null;
		try {
			rememberedQualityId = localStorage.getItem('viko:export-quality');
		} catch {
			rememberedQualityId = null;
		}
		this.exportQuality =
			EXPORT_QUALITIES.find((quality) => quality.id === document.exportQualityId) ??
			EXPORT_QUALITIES.find((quality) => quality.id === rememberedQualityId) ??
			EXPORT_QUALITIES.find((quality) => quality.id === '720p') ??
			DEFAULT_EXPORT_QUALITY;
		setProjectFrameRate(this.frameRate);
		this.historyEpoch += 1;
		this.isSaved = true;
	}

	async refreshMissingAssetMetadata(assets: MediaAsset[], loadSequence: number) {
		const missing = assets.filter(
			(asset) =>
				(asset.kind === 'video' || asset.kind === 'image') &&
				(asset.width === null || asset.height === null)
		);
		if (missing.length === 0) return;
		try {
			const refreshed = await Promise.all(missing.map((asset) => inspectMediaAsset(asset)));
			if (this.projectLoadSequence !== loadSequence) return;
			const refreshedById = new SvelteMap(refreshed.map((asset) => [asset.id, asset]));
			this.mediaAssets = this.mediaAssets.map((asset) => refreshedById.get(asset.id) ?? asset);
			this.isSaved = false;
			this.autoSaveBlocked = false;
		} catch {
			// missing metadata stays null and auto-detection is skipped
		}
	}

	async handleProjectFileChange(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file || file.size <= 0 || file.size > 25 * 1024 * 1024) return;
		let raw: unknown;
		try {
			raw = JSON.parse(await file.text());
		} catch {
			this.projectNotice = t('thisProjectFileIsDamagedAndCannotBeOpened');
			return;
		}
		const version = readProjectFileVersion(raw);
		if (version === null) {
			this.projectNotice = t('thisIsNotAVikoProjectFile');
			return;
		}
		if (version > PROJECT_VERSION) {
			this.projectNotice = `This project needs a newer viko (file version ${version}). Update viko to open it.`;
			return;
		}
		try {
			const parsed = parseProjectDocument(raw);
			if (!parsed) {
				this.projectNotice = t('thisProjectFileIsDamagedAndCannotBeOpened');
				return;
			}
			this.syncActiveLibraryProject(null);
			this.applyProjectDocument(parsed);
			this.projectNotice = t('projectOpened');
		} catch {
			this.projectNotice = t('thisProjectFileIsDamagedAndCannotBeOpened');
		}
	}


	// ---- start panel ----

	// the start panel imports through the same path as the media bin, so a sample
	// clip and a hand-picked file behave the same way afterwards
	async importStartPanelFiles(files: File[]) {
		if (files.length === 0) return;
		const result = importMediaFiles(files, this.mediaAssets);
		if (result.accepted.length === 0) {
			this.projectNotice = result.rejected[0]?.reason ?? t('mediaCouldNotBeImported');
			return;
		}
		this.handleMediaAssetsChange([...this.mediaAssets, ...result.accepted]);
		const inspected: MediaAsset[] = [];
		const total = result.accepted.length;
		try {
			for (const [index, asset] of result.accepted.entries()) {
				this.importProgress = { name: asset.name, done: index, total };
				await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
				const inspectedAsset = await inspectMediaAsset(asset);
				let next = inspectedAsset;
				if (inspectedAsset.kind === 'video' && inspectedAsset.playbackSupported) {
					const thumbnailUrl = await captureVideoThumbnail(inspectedAsset).catch(() => null);
					if (thumbnailUrl) next = { ...inspectedAsset, thumbnailUrl };
				}
				inspected.push(next);
				this.mediaAssets = this.mediaAssets.map((candidate) =>
					candidate.id === next.id ? next : candidate
				);
				this.importProgress = { name: asset.name, done: index + 1, total };
			}
		} finally {
			this.importProgress = null;
		}
		this.startPanelOpen = false;
		const first = inspected[0];
		if (first) {
			const time = this.tracks.length > 0 ? this.currentTime : 0;
			this.dropMediaAsset(first.id, '', time, true);
		}
		const refused = inspected.find(
			(asset) => asset.kind === 'audio' && asset.playbackSupported === false
		);
		this.projectNotice = refused
			? `This browser cannot play ${refused.name}. Try a wav or mp3 file.`
			: inspected.length === 1
				? `${inspected[0].name} ready`
				: `${inspected.length} files imported`;
	}

	closeStartPanel() {
		this.startPanelOpen = false;
	}

	// last project name is remembered so the header can offer "continue" on the
	// next visit; it is plain localStorage, no handle and no file access
	rememberProjectName(name: string) {
		this.lastProjectName = name;
		try {
			localStorage.setItem(LAST_PROJECT_NAME_KEY, name);
		} catch {
			// private mode or storage disabled: the header still works for this visit
		}
	}

	loadLastProjectName(): string | null {
		try {
			return localStorage.getItem(LAST_PROJECT_NAME_KEY);
		} catch {
			return null;
		}
	}

	applyTemplate(id: StarterTemplateId) {
		const template = getStarterTemplate(id);
		if (!template) return;
		sound.open();
		this.syncActiveLibraryProject(null);
		this.projectLoadSequence += 1;
		this.projectName = t(template.name);
		this.rememberProjectName(this.projectName);
		this.markers = [];
		this.comments = [];
		this.beatResult = null;
		this.inOutPoints = { in: null, out: null };
		this.currentTime = 0;
		this.isPlaying = false;
		this.selectedClipId = null;
		this.exportPresetId = null;
		this.frameRate = DEFAULT_FRAME_RATE;
		this.startTimecode = DEFAULT_START_TIMECODE;
		setProjectFrameRate(DEFAULT_FRAME_RATE);
		// set the ratio here: applyProjectAspectRatio returns early when nothing changed
		this.playerAspectRatio = { ...template.ratio };
		this.aspectRatioMode = template.ratioLabel;
		this.tracks = template.tracks.map((track, index) => ({
			id: this.createEntityId('track'),
			name: t(track.name),
			type: track.type,
			color: TRACK_COLOR_SEQUENCE[index % TRACK_COLOR_SEQUENCE.length],
			clips: [],
			muted: false,
			locked: false,
			volume: 1,
			pan: 0
		}));
		this.templateId = id;
		this.appliedBrand = null;
		this.blurFillEnabled = false;
		this.blurFillStrength = BLUR_FILL_DEFAULT_STRENGTH;
		this.canvasBackgroundColor = DEFAULT_CANVAS_BACKGROUND_SETTINGS.color;
		this.canvasBackgroundGapsOnly = DEFAULT_CANVAS_BACKGROUND_SETTINGS.gapsOnly;
		this.loudnessNormalizationEnabled = false;
		this.loudnessTargetLufs = DEFAULT_LOUDNESS_TARGET_LUFS;
		this.peakLimiterEnabled = true;
		this.peakLimiterCeilingDb = DEFAULT_PEAK_LIMITER_CEILING_DB;
		this.lastLoudnessSignature = null;
		this.resetLoudnessMeasurement();
		this.startPanelOpen = false;
		this.historyEpoch += 1;
		this.isSaved = false;
		this.autoSaveBlocked = false;
		this.projectNotice = t('templateReady', { name: t(template.name) });
		nextStep.show('nextStepAfterTemplate', 'import');
	}

	createNewProject() {
		sound.open();
		this.syncActiveLibraryProject(null);
		this.projectLoadSequence += 1;
		this.projectName = t('untitledProject');
		this.tracks = [];
		// imported media is kept: only the timeline is reset, so a new project
		// never silently throws away the media bin
		this.markers = [];
		this.comments = [];
		this.beatResult = null;
		this.inOutPoints = { in: null, out: null };
		this.currentTime = 0;
		this.isPlaying = false;
		this.selectedClipId = null;
		this.playerAspectRatio = { width: 16, height: 9 };
		this.aspectRatioMode = '16:9';
		this.exportPresetId = null;
		this.captionBurnIn = true;
		this.captionKaraoke = false;
		this.blurFillEnabled = false;
		this.blurFillStrength = BLUR_FILL_DEFAULT_STRENGTH;
		this.canvasBackgroundColor = DEFAULT_CANVAS_BACKGROUND_SETTINGS.color;
		this.canvasBackgroundGapsOnly = DEFAULT_CANVAS_BACKGROUND_SETTINGS.gapsOnly;
		this.captionHighlightColor = DEFAULT_KARAOKE_STYLE.highlightColor;
		this.timecodeBurnIn = { ...DEFAULT_TIMECODE_BURN_IN };
		this.startTimecode = DEFAULT_START_TIMECODE;
		this.appliedBrand = null;
		this.loudnessNormalizationEnabled = false;
		this.loudnessTargetLufs = DEFAULT_LOUDNESS_TARGET_LUFS;
		this.peakLimiterEnabled = true;
		this.peakLimiterCeilingDb = DEFAULT_PEAK_LIMITER_CEILING_DB;
		this.lastLoudnessSignature = null;
		this.resetLoudnessMeasurement();
		this.frameRate = DEFAULT_FRAME_RATE;
		this.exportQuality = DEFAULT_EXPORT_QUALITY;
		setProjectFrameRate(DEFAULT_FRAME_RATE);
		this.historyEpoch += 1;
		this.isSaved = false;
		this.autoSaveBlocked = false;
		this.newProjectDialogOpen = false;
		this.projectNotice = t('newProjectCreatedMediaKept');
	}

	async clearAllData(): Promise<void> {
		await clearProject();
		await deleteSetting(USER_TEMPLATES_SETTING_KEY).catch(() => {});
		disposeRestoredMedia();
		await projectBackup.disconnect();
		this.projectLoadSequence += 1;
		this.projectName = t('untitledProject');
		this.lastProjectName = null;
		try {
			localStorage.removeItem(LAST_PROJECT_NAME_KEY);
		} catch {
			// storage disabled: the in-memory state is still cleared
		}
		this.startPanelOpen = true;
		this.templateId = null;
		this.zoom = 100;
		this.canUndo = false;
		this.canRedo = false;
		this.isSaved = true;
		this.isSaving = false;
		this.autoSaveEnabled = false;
		this.autoSaveBlocked = false;
		this.currentTime = 0;
		this.isPlaying = false;
		this.selectedClipId = null;
		this.selectedClipIds = [];
		this.mediaAssets = [];
		this.mediaFolders = [];
		this.tracks = [];
		this.captionTrackId = null;
		this.markers = [];
		this.comments = [];
		this.beatResult = null;
		this.inOutPoints = { in: null, out: null };
		this.versions = [];
		this.versionsLoaded = false;
		this.libraryProjects = [];
		this.libraryLoaded = true;
		this.userTemplates = [];
		this.userTemplatesBusy = false;
		this.userTemplatesLoaded = true;
		this.saveTemplateDialogOpen = false;
		this.syncActiveLibraryProject(null);
		this.pendingRestoreProject = null;
		this.pendingRecovery = null;
		this.lastAutosaveAt = null;
		this.playerAspectRatio = { width: 16, height: 9 };
		this.aspectRatioMode = '16:9';
		this.exportPresetId = null;
		this.captionBurnIn = true;
		this.captionKaraoke = false;
		this.blurFillEnabled = false;
		this.blurFillStrength = BLUR_FILL_DEFAULT_STRENGTH;
		this.canvasBackgroundColor = DEFAULT_CANVAS_BACKGROUND_SETTINGS.color;
		this.canvasBackgroundGapsOnly = DEFAULT_CANVAS_BACKGROUND_SETTINGS.gapsOnly;
		this.captionHighlightColor = DEFAULT_KARAOKE_STYLE.highlightColor;
		this.timecodeBurnIn = { ...DEFAULT_TIMECODE_BURN_IN };
		this.startTimecode = DEFAULT_START_TIMECODE;
		this.appliedBrand = null;
		this.loudnessNormalizationEnabled = false;
		this.loudnessTargetLufs = DEFAULT_LOUDNESS_TARGET_LUFS;
		this.peakLimiterEnabled = true;
		this.peakLimiterCeilingDb = DEFAULT_PEAK_LIMITER_CEILING_DB;
		this.lastLoudnessSignature = null;
		this.resetLoudnessMeasurement();
		this.frameRate = DEFAULT_FRAME_RATE;
		this.exportQuality = DEFAULT_EXPORT_QUALITY;
		setProjectFrameRate(DEFAULT_FRAME_RATE);
		this.historyEpoch += 1;
		this.scenePreview = null;
		this.blackFramePreview = null;
		this.sourceMonitorOpen = false;
		this.sourceAssetId = null;
		this.sourceTime = 0;
		this.sourceIsPlaying = false;
		this.sourceInPoint = null;
		this.sourceOutPoint = null;
		this.mediaRestorePromise = null;
		this.isRestoringProject = false;
		this.isRestoringVersion = false;
		this.newProjectDialogOpen = false;
		this.historyDialogOpen = false;
		this.chaptersPanelOpen = false;
		this.markersPanelOpen = false;
		this.propertiesPanelOpen = false;
	}

	applyProjectFrameRate(fps: number) {
		if (fps === this.frameRate) return;
		this.frameRate = fps;
		this.startTimecode = normalizeStartTimecode(this.startTimecode, fps);
		setProjectFrameRate(fps);
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	setProjectStartTimecode(value: string): string {
		const normalized = normalizeStartTimecode(value, this.frameRate);
		if (normalized !== this.startTimecode) {
			this.startTimecode = normalized;
			this.isSaved = false;
			this.autoSaveBlocked = false;
		}
		return normalized;
	}

	applyProjectAspectRatio(mode: Exclude<PlayerAspectRatioMode, 'auto'>) {
		this.exportPresetId = null;
		const preset = mode === 'custom' ? null : PLAYER_ASPECT_RATIOS[mode];
		if (mode !== 'custom' && !preset) return;
		if (preset) {
			if (
				this.playerAspectRatio.width === preset.width &&
				this.playerAspectRatio.height === preset.height &&
				this.aspectRatioMode === mode
			) {
				return;
			}
			this.playerAspectRatio = { ...preset };
		}
		this.aspectRatioMode = mode;
		// only the output frame changes: clips, duration and timecodes stay put
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	applyCustomAspectRatio(width: number, height: number) {
		if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
		this.exportPresetId = null;
		const safeWidth = Math.min(10000, Math.max(1, Math.round(width)));
		const safeHeight = Math.min(10000, Math.max(1, Math.round(height)));
		if (this.playerAspectRatio.width === safeWidth && this.playerAspectRatio.height === safeHeight) {
			this.aspectRatioMode = 'custom';
			return;
		}
		this.playerAspectRatio = { width: safeWidth, height: safeHeight };
		this.aspectRatioMode = 'custom';
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	applyProjectResolution(width: number, height: number) {
		if (this.playerAspectRatio.width === width && this.playerAspectRatio.height === height) return;
		this.playerAspectRatio = { width, height };
		let mode: PlayerAspectRatioMode = 'auto';
		for (const presetId of PLAYER_ASPECT_RATIO_PRESETS) {
			const preset = PLAYER_ASPECT_RATIOS[presetId];
			if (Math.abs(width * preset.height - height * preset.width) <= 2) {
				mode = presetId;
				break;
			}
		}
		this.aspectRatioMode = mode;
		const shortEdge = Math.min(width, height);
		const quality = EXPORT_QUALITIES.find((q) => q.height === shortEdge);
		if (quality) this.exportQuality = quality;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	async restorePendingProject() {
		const project = this.pendingRestoreProject;
		if (!project || this.isRestoringProject) return;
		disposeRestoredMedia();
		this.isRestoringProject = true;
		try {
			const activeLoadSequence = this.projectLoadSequence + 1;
			this.projectLoadSequence = activeLoadSequence;
			const restoredMedia = await restoreMediaAssets(project.mediaAssets);
			if (this.projectLoadSequence !== activeLoadSequence) return;
			const relinkedMedia = await this.autoRelinkGrantedAssets(restoredMedia);
			if (this.projectLoadSequence !== activeLoadSequence) return;
			this.applyProjectDocument({ ...project, mediaAssets: relinkedMedia });
			void this.refreshMissingAssetMetadata(relinkedMedia, this.projectLoadSequence);
			this.autoSaveEnabled = true;
			this.pendingRestoreProject = null;
		} catch {
			this.projectNotice = t('projectCouldNotBeRestored');
			sound.error();
		} finally {
			this.isRestoringProject = false;
		}
	}

	dismissPendingProject() {
		this.pendingRestoreProject = null;
	}

	async restoreVersion(version: ProjectVersion) {
		if (this.isRestoringVersion) return;
		this.isRestoringVersion = true;
		this.historyDialogOpen = false;
		disposeRestoredMedia();
		this.projectNotice = t('restoringVersion');
		sound.notification();
		try {
			const restoredMedia = await restoreMediaAssets(
				version.document.mediaAssets,
				(done, total) => {
					this.projectNotice = `Restoring version... ${done}/${total} media`;
				}
			);
			this.applyProjectDocument({ ...version.document, mediaAssets: restoredMedia });
			void this.refreshMissingAssetMetadata(restoredMedia, this.projectLoadSequence);
			this.autoSaveBlocked = false;
			this.projectNotice = t('projectVersionRestored');
			sound.success();
		} catch (error) {
			this.autoSaveBlocked = false;
			this.projectNotice = `Version could not be restored: ${
				error instanceof Error ? error.message : 'unknown error'
			}`;
			sound.error();
		} finally {
			this.isRestoringVersion = false;
		}
	}

	// ---- clip property/keyframe ----

	flushClipPropertyChange() {
		this.propertyChangeFrame = null;
		const pending = this.pendingPropertyChange;
		this.pendingPropertyChange = null;
		if (!pending) return;
		const nextTracks = updateClipProperty(this.tracks, pending.clipId, pending.updater);
		if (nextTracks === this.tracks) return;
		this.tracks = nextTracks;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	handleToggleClipReversed(clipId: string) {
		this.clipPropertyChangeRequest = {
			id: this.createEntityId('clip-reverse'),
			clipId,
			updater: (clip) => ({ ...clip, reversed: !(clip.reversed === true) }),
			historyLabel: 'historyReverse'
		};
	}

	handleToggleRegionMask(clipId: string, shape: ClipRegionMaskShape = 'rect') {
		sound.select();
		this.handleClipPropertyChange(clipId, (clip) => ({
			...clip,
			mask: clampRegionMaskRect({ ...DEFAULT_CLIP_REGION_MASK, shape })
		}));
	}

	handleUpdateRegionMask(clipId: string, patch: Partial<ClipRegionMask>) {
		this.handleClipPropertyChange(clipId, (clip) => ({
			...clip,
			mask: clampRegionMaskRect({ ...(clip.mask ?? DEFAULT_CLIP_REGION_MASK), ...patch })
		}));
	}

	handleRemoveRegionMask(clipId: string) {
		sound.select();
		this.handleClipPropertyChange(clipId, (clip) => ({ ...clip, mask: undefined }));
	}

	async handleAutoReframeChange(clipId: string, settings: AutoReframeSettings) {
		const clip = this.tracks.flatMap((track) => track.clips).find((c) => c.id === clipId);
		if (!clip) return;
		const asset = clip.assetId
			? this.mediaAssets.find((candidate) => candidate.id === clip.assetId)
			: null;
		const nextSettings = {
			...getAutoReframeSettings(clip),
			...settings,
			strength: Math.min(1, Math.max(0, settings.strength))
		};
		this.handleClipPropertyChange(clipId, (current) => ({
			...current,
			autoReframe: nextSettings
		}));
		if (!nextSettings.enabled || !asset) return;

		this.autoReframeProgress = 0;
		this.autoReframeClipId = clipId;
		try {
			const output = this.exportResolution;
			const keyframes = await analyzeClipFraming(
				asset.src,
				clip.duration,
				asset.width ?? 0,
				asset.height ?? 0,
				output.width,
				output.height,
				nextSettings.strength,
				(progress) => {
					if (this.autoReframeClipId === clipId) this.autoReframeProgress = progress;
				}
			);
			if (keyframes.length === 0) {
				sound.error();
				this.projectNotice = t('autoReframeFoundNoMotion');
				return;
			}
			this.clipPropertyChangeRequest = {
				id: this.createEntityId('clip-auto-reframe'),
				clipId,
				updater: (current) => ({
					...current,
					keyframes: [
						...(current.keyframes ?? []).filter(
							(frame) => frame.property !== 'framingX' && frame.property !== 'framingY'
						),
						...keyframes
					]
				}),
				historyLabel: 'historyTransform'
			};
			sound.success();
			this.projectNotice = t('autoReframeApplied');
			nextStep.show('nextStepAfterVertical', 'export');
		} catch {
			sound.error();
			this.projectNotice = t('autoReframeFailed');
		} finally {
			if (this.autoReframeClipId === clipId) {
				this.autoReframeClipId = null;
				this.autoReframeProgress = null;
			}
		}
	}

	async handleMaskFollowChange(clipId: string, follow: boolean) {
		const clip = this.tracks.flatMap((track) => track.clips).find((c) => c.id === clipId);
		if (!clip) return;
		const asset = clip.assetId
			? this.mediaAssets.find((candidate) => candidate.id === clip.assetId)
			: null;
		const mask = clip.mask ?? DEFAULT_CLIP_REGION_MASK;
		this.handleClipPropertyChange(clipId, (current) => ({
			...current,
			mask: clampRegionMaskRect({ ...(current.mask ?? DEFAULT_CLIP_REGION_MASK), follow })
		}));
		if (!follow || !asset) return;

		this.maskFollowProgress = 0;
		this.maskFollowClipId = clipId;
		try {
			const keyframes = await analyzeClipMaskFollow(
				asset.src,
				clip.duration,
				mask,
				(progress) => {
					if (this.maskFollowClipId === clipId) this.maskFollowProgress = progress;
				}
			);
			if (keyframes.length === 0) {
				sound.error();
				this.projectNotice = t('maskFollowFoundNoMotion');
				return;
			}
			this.clipPropertyChangeRequest = {
				id: this.createEntityId('clip-mask-follow'),
				clipId,
				updater: (current) => ({
					...current,
					keyframes: [
						...(current.keyframes ?? []).filter(
							(frame) => frame.property !== 'maskX' && frame.property !== 'maskY'
						),
						...keyframes
					]
				}),
				historyLabel: 'historyEdit'
			};
			sound.success();
			this.projectNotice = t('maskFollowApplied');
		} catch {
			sound.error();
			this.projectNotice = t('maskFollowFailed');
		} finally {
			if (this.maskFollowClipId === clipId) {
				this.maskFollowClipId = null;
				this.maskFollowProgress = null;
			}
		}
	}

	async handleObjectTrackStart(targetClipId: string, referenceClipId: string, strength = 1) {
		const clips = this.tracks.flatMap((track) => track.clips);
		const target = clips.find((clip) => clip.id === targetClipId);
		const reference = clips.find((clip) => clip.id === referenceClipId);
		if (!target || !reference || target.id === reference.id) return;
		const asset = reference.assetId
			? this.mediaAssets.find((candidate) => candidate.id === reference.assetId)
			: null;
		if (!asset || asset.kind !== 'video' || !asset.src) {
			sound.error();
			this.projectNotice = t('objectTrackFailed');
			return;
		}

		this.objectTrackAbortController?.abort();
		const controller = new AbortController();
		this.objectTrackAbortController = controller;
		this.objectTrackProgress = 0;
		this.objectTrackClipId = targetClipId;
		try {
			const startTime = Math.max(0, reference.sourceStart ?? 0);
			const sourceDuration = reference.frozen
				? 1 / Math.max(1, this.frameRate)
				: getClipSourceOffset(reference, reference.duration);
			const duration = Math.max(1 / Math.max(1, this.frameRate), sourceDuration);
			const path = await analyzeVideoMotion(asset.src, {
				startTime,
				duration,
				reversed: reference.reversed === true,
				sampleRate: 8,
				signal: controller.signal,
				onProgress: (progress) => {
					if (this.objectTrackAbortController === controller) {
						this.objectTrackProgress = progress;
					}
				}
			});
			if (!path) {
				if (controller.signal.aborted) return;
				sound.error();
				this.projectNotice = t('objectTrackFailed');
				return;
			}
			if (path.length < 2) {
				sound.error();
				this.projectNotice = t('objectTrackFoundNoMotion');
				return;
			}
			const currentTarget = this.tracks
				.flatMap((track) => track.clips)
				.find((clip) => clip.id === targetClipId);
			if (!currentTarget) return;
			const base = currentTarget.visualTransform;
			const keyframes = buildPositionKeyframes(path, {
				clipDuration: currentTarget.duration,
				baseX: base?.x ?? 50,
				baseY: base?.y ?? 50,
				strength,
				frameRate: this.frameRate,
				idPrefix: this.createEntityId('object-track')
			});
			if (keyframes.length === 0) {
				sound.error();
				this.projectNotice = t('objectTrackFailed');
				return;
			}
			this.flushClipPropertyChange();
			// replacing existing position keyframes keeps the operation to one undo step
			this.clipPropertyChangeRequest = {
				id: this.createEntityId('clip-object-track'),
				clipId: targetClipId,
				updater: (current) => ({
					...current,
					keyframes: [
						...(current.keyframes ?? []).filter(
							(frame) => frame.property !== 'x' && frame.property !== 'y'
						),
						...keyframes
					]
				}),
				historyLabel: 'historyObjectTrack'
			};
			sound.success();
			this.projectNotice = t('objectTrackApplied');
		} catch (error) {
			if (controller.signal.aborted || isAbortError(error)) return;
			sound.error();
			this.projectNotice = t('objectTrackFailed');
		} finally {
			if (this.objectTrackAbortController === controller) {
				this.objectTrackAbortController = null;
				if (this.objectTrackClipId === targetClipId) {
					this.objectTrackClipId = null;
					this.objectTrackProgress = null;
				}
			}
		}
	}

	handleCancelObjectTrack() {
		this.objectTrackAbortController?.abort();
		this.objectTrackAbortController = null;
		this.objectTrackClipId = null;
		this.objectTrackProgress = null;
	}

	handleClipNormalizeTargetChange(targetLufs: number) {
		if (!Number.isFinite(targetLufs)) return;
		const next = normalizeLoudnessTargetLufs(targetLufs);
		if (next === this.clipNormalizeTargetLufs) return;
		this.clipNormalizeTargetLufs = next;
	}

	async handleNormalizeAudio(clipId: string, targetLufs = this.clipNormalizeTargetLufs) {
		if (this.normalizing) return;
		const clip = this.tracks
			.flatMap((track) => track.clips)
			.find((candidate) => candidate.id === clipId);
		const asset = clip?.assetId
			? this.mediaAssets.find((candidate) => candidate.id === clip?.assetId)
			: null;
		if (!clip || !asset) return;
		const target = normalizeLoudnessTargetLufs(targetLufs);
		this.normalizing = true;
		try {
			const plan = await normalizeClipLoudness(clip, asset, target);
			if (plan.status !== 'ok') {
				if (plan.status === 'too-quiet') {
					this.projectNotice = t('normalizeLoudnessTooQuiet', { target: plan.targetLufs });
				} else {
					this.projectNotice = t('normalizeLoudnessUnavailable');
				}
				sound.notification();
				return;
			}
			const gainLabel = `${plan.gainDb > 0 ? '+' : ''}${plan.gainDb.toFixed(1)} dB`;
			this.clipPropertyChangeRequest = {
				id: this.createEntityId('clip-normalize'),
				clipId,
				updater: (currentClip) =>
					Math.abs((currentClip.volume ?? 1) - plan.volume) < 1e-6
						? currentClip
						: { ...currentClip, volume: plan.volume },
				historyLabel: 'historyNormalizeLoudness'
			};
			this.projectNotice = t('normalizeLoudnessApplied', {
				target: plan.targetLufs,
				gain: gainLabel
			});
			sound.success();
		} catch {
			this.projectNotice = t('normalizeLoudnessUnavailable');
			sound.notification();
		} finally {
			this.normalizing = false;
		}
	}

	// clip style edits go through Timeline's request path so each update is
	// committed to the undo/redo history; rapid slider/input changes coalesce
	// into one step per frame
	handleClipStyleChange(
		clipId: string,
		updater: (clip: Clip) => Clip,
		historyLabel?: ClipPropertyChangeRequest['historyLabel']
	) {
		const pending = this.pendingStyleChange;
		this.pendingStyleChange =
			pending?.clipId === clipId
				? {
						clipId,
						updater: (clip) => updater(pending.updater(clip)),
						historyLabel: historyLabel ?? pending.historyLabel
					}
				: { clipId, updater, historyLabel };
		if (this.styleChangeFrame !== null) return;
		this.styleChangeFrame = requestAnimationFrame(() => {
			this.styleChangeFrame = null;
			const change = this.pendingStyleChange;
			this.pendingStyleChange = null;
			if (!change) return;
			this.flushClipPropertyChange();
			this.clipPropertyChangeRequest = {
				id: this.createEntityId('clip-style'),
				clipId: change.clipId,
				updater: change.updater,
				historyLabel: change.historyLabel ?? 'historyStyle'
			};
		});
	}

	// quick fade presets write audioFadeIn/audioFadeOut on every selected clip
	// that carries audio in one batch request, producing a single undo step
	getAudioFadeSelectionIds(): string[] {
		const ids =
			this.selectedClipIds.length > 0
				? this.selectedClipIds
				: this.selectedClipId
					? [this.selectedClipId]
					: [];
		if (ids.length === 0) return [];
		const wanted = new Set(ids);
		const assetKinds = new Map(this.mediaAssets.map((asset) => [asset.id, asset.kind]));
		const clipIds: string[] = [];
		const seen = new Set<string>();
		for (const track of this.tracks) {
			for (const clip of track.clips) {
				if (!wanted.has(clip.id) || seen.has(clip.id)) continue;
				seen.add(clip.id);
				const kind = clip.assetId ? assetKinds.get(clip.assetId) : null;
				if (kind === 'audio' || kind === 'video') clipIds.push(clip.id);
			}
		}
		return clipIds;
	}

	handleApplyAudioFadePreset(edge: AudioFadeEdge, seconds: number) {
		if (!Number.isFinite(seconds)) return;
		const clipIds = this.getAudioFadeSelectionIds();
		if (clipIds.length === 0) return;
		this.flushClipPropertyChange();
		this.clipPropertyBatchRequest = {
			id: this.createEntityId('audio-fade-preset'),
			clipIds,
			updater: (clip) => applyAudioFadePreset(clip, edge, seconds),
			historyLabel: 'historyAudioFade'
		};
	}

	// audio enhancement edits go through Timeline's request path for a single
	// undo step labelled in the history panel; rapid strength drags coalesce
	handleClipAudioEnhanceChange(clipId: string, updater: (clip: Clip) => Clip) {
		const pending = this.pendingAudioEnhanceChange;
		this.pendingAudioEnhanceChange =
			pending?.clipId === clipId
				? { clipId, updater: (clip) => updater(pending.updater(clip)) }
				: { clipId, updater };
		if (this.audioEnhanceChangeFrame !== null) return;
		this.audioEnhanceChangeFrame = requestAnimationFrame(() => {
			this.audioEnhanceChangeFrame = null;
			const change = this.pendingAudioEnhanceChange;
			this.pendingAudioEnhanceChange = null;
			if (!change) return;
			this.flushClipPropertyChange();
			this.clipPropertyChangeRequest = {
				id: this.createEntityId('clip-audio-enhance'),
				clipId: change.clipId,
				updater: change.updater,
				historyLabel: 'historyAudioEnhance'
			};
		});
	}

	// style presets set the complete visual style on every selected visual clip
	// in one batch request, so Timeline commits a single undo step and skips
	// locked tracks through updateClipProperty
	handleApplyClipStylePreset(presetId: ClipStylePresetId) {
		if (!getClipStylePreset(presetId)) return;
		const clipIds = this.selectedVisualClips.map((clip) => clip.id);
		if (clipIds.length === 0) return;
		const style = applyClipStylePreset(presetId);
		this.flushClipPropertyChange();
		this.clipPropertyBatchRequest = {
			id: this.createEntityId('clip-style-preset'),
			clipIds,
			updater: (clip) => ({ ...clip, visualStyle: cloneClipVisualStyle(style) }),
			historyLabel: 'historyStyle'
		};
	}

	getSelectedKenBurnsClips() {
		const selectedIds =
			this.selectedClipIds.length > 0
				? this.selectedClipIds
				: this.selectedClipId
					? [this.selectedClipId]
					: [];
		const wanted = new Set(selectedIds);
		if (wanted.size === 0) {
			return { unlockedClipIds: [] as string[], lockedClipIds: [] as string[] };
		}
		const assetsById = new Map(this.mediaAssets.map((asset) => [asset.id, asset]));
		const unlockedClipIds: string[] = [];
		const lockedClipIds: string[] = [];
		const seen = new Set<string>();
		for (const track of this.tracks) {
			for (const clip of track.clips) {
				if (!wanted.has(clip.id) || seen.has(clip.id)) continue;
				seen.add(clip.id);
				const asset = clip.assetId ? assetsById.get(clip.assetId) : null;
				if (!asset || (asset.kind !== 'video' && asset.kind !== 'image')) continue;
				if (clip.sequence) continue;
				if (track.locked) {
					lockedClipIds.push(clip.id);
					continue;
				}
				unlockedClipIds.push(clip.id);
			}
		}
		return { unlockedClipIds, lockedClipIds };
	}

	handleApplyKenBurns(presetId: KenBurnsPresetId) {
		const preset = getKenBurnsPreset(presetId);
		if (!preset) return;
		const { unlockedClipIds, lockedClipIds } = this.getSelectedKenBurnsClips();
		const selectedMediaCount = unlockedClipIds.length + lockedClipIds.length;
		if (selectedMediaCount === 0) return;
		const clipsById = new Map(this.tracks.flatMap((track) => track.clips.map((clip) => [clip.id, clip] as const)));
		const wantedIds = unlockedClipIds.filter((clipId) => {
			const clip = clipsById.get(clipId);
			return clip && getActiveKenBurnsPresetId(clip, this.frameRate) !== preset.id;
		});
		if (wantedIds.length === 0) {
			if (lockedClipIds.length > 0 && unlockedClipIds.length === 0) {
				this.projectNotice =
					lockedClipIds.length >= selectedMediaCount
						? t('kenBurnsAllLocked')
						: t('kenBurnsLockedSkipped', { count: lockedClipIds.length });
			}
			return;
		}
		this.flushClipPropertyChange();
		const requestId = this.createEntityId('ken-burns');
		this.clipPropertyBatchRequest = {
			id: requestId,
			clipIds: wantedIds,
			updater: (clip) => applyKenBurnsToClip(clip, preset.id, `${requestId}-${clip.id}`, this.frameRate),
			historyLabel: 'historyKenBurns',
			historyCoalesceKey: `ken-burns:${[...wantedIds].sort().join(',')}`
		};
		sound.select();
		const baseNotice =
			wantedIds.length === 1
				? t('kenBurnsApplied')
				: t('kenBurnsAppliedToClips', { count: wantedIds.length });
		this.projectNotice =
			lockedClipIds.length > 0
				? `${baseNotice} · ${t('kenBurnsLockedSkipped', { count: lockedClipIds.length })}`
				: baseNotice;
	}

	handleClearKenBurns() {
		const { unlockedClipIds, lockedClipIds } = this.getSelectedKenBurnsClips();
		const selectedMediaCount = unlockedClipIds.length + lockedClipIds.length;
		if (selectedMediaCount === 0) return;
		const clipsById = new Map(this.tracks.flatMap((track) => track.clips.map((clip) => [clip.id, clip] as const)));
		const wantedIds = unlockedClipIds.filter((clipId) => {
			const clip = clipsById.get(clipId);
			return clip && clearKenBurnsFromClip(clip) !== clip;
		});
		if (wantedIds.length === 0) {
			if (lockedClipIds.length > 0 && unlockedClipIds.length === 0) {
				this.projectNotice =
					lockedClipIds.length >= selectedMediaCount
						? t('kenBurnsAllLocked')
						: t('kenBurnsLockedSkipped', { count: lockedClipIds.length });
			}
			return;
		}
		this.flushClipPropertyChange();
		this.clipPropertyBatchRequest = {
			id: this.createEntityId('ken-burns-clear'),
			clipIds: wantedIds,
			updater: clearKenBurnsFromClip,
			historyLabel: 'historyKenBurns',
			historyCoalesceKey: `ken-burns:${[...wantedIds].sort().join(',')}`
		};
		sound.select();
		const baseNotice =
			wantedIds.length === 1
				? t('kenBurnsCleared')
				: t('kenBurnsClearedFromClips', { count: wantedIds.length });
		this.projectNotice =
			lockedClipIds.length > 0
				? `${baseNotice} · ${t('kenBurnsLockedSkipped', { count: lockedClipIds.length })}`
				: baseNotice;
	}

	getSelectedMotionPresetClips() {
		const selectedIds = new Set(this.selectedVisualClips.map((clip) => clip.id));
		const unlockedClipIds: string[] = [];
		const lockedClipIds: string[] = [];
		if (selectedIds.size === 0) return { unlockedClipIds, lockedClipIds };
		for (const track of this.tracks) {
			for (const clip of track.clips) {
				if (!selectedIds.has(clip.id) || clip.sequence) continue;
				if (track.locked) lockedClipIds.push(clip.id);
				else unlockedClipIds.push(clip.id);
			}
		}
		return { unlockedClipIds, lockedClipIds };
	}

	handleApplyMotionPreset(presetId: MotionPresetId) {
		const preset = getMotionPreset(presetId);
		if (!preset) return;
		const { unlockedClipIds, lockedClipIds } = this.getSelectedMotionPresetClips();
		const selectedCount = unlockedClipIds.length + lockedClipIds.length;
		if (selectedCount === 0) return;
		const clipsById = new Map(
			this.tracks.flatMap((track) => track.clips.map((clip) => [clip.id, clip] as const))
		);
		const wantedIds: string[] = [];
		const conflictClipIds: string[] = [];
		for (const clipId of unlockedClipIds) {
			const clip = clipsById.get(clipId);
			if (!clip) continue;
			const conflict = getMotionPresetConflict(clip, this.frameRate);
			if (conflict.activePresetId === preset.id) continue;
			if (conflict.hasTransformKeyframes) {
				conflictClipIds.push(clipId);
				continue;
			}
			wantedIds.push(clipId);
		}
		if (wantedIds.length === 0) {
			const parts: string[] = [];
			if (conflictClipIds.length > 0) {
				parts.push(
					conflictClipIds.length >= unlockedClipIds.length
						? t('motionPresetAllConflict')
						: t('motionPresetConflictSkipped', { count: conflictClipIds.length })
				);
			}
			if (lockedClipIds.length > 0) {
				parts.push(
					lockedClipIds.length >= selectedCount
						? t('motionPresetAllLocked')
						: t('motionPresetLockedSkipped', { count: lockedClipIds.length })
				);
			}
			if (parts.length > 0) this.projectNotice = parts.join(' · ');
			return;
		}
		this.flushClipPropertyChange();
		const requestId = this.createEntityId('motion-preset');
		this.clipPropertyBatchRequest = {
			id: requestId,
			clipIds: wantedIds,
			updater: (clip) =>
				applyMotionPresetToClip(clip, preset.id, `${requestId}-${clip.id}`, this.frameRate),
			historyLabel: 'historyMotionPreset'
		};
		sound.select();
		const baseNotice =
			wantedIds.length === 1
				? t('motionPresetApplied')
				: t('motionPresetAppliedToClips', { count: wantedIds.length });
		const extraParts: string[] = [];
		if (conflictClipIds.length > 0) {
			extraParts.push(t('motionPresetConflictSkipped', { count: conflictClipIds.length }));
		}
		if (lockedClipIds.length > 0) {
			extraParts.push(t('motionPresetLockedSkipped', { count: lockedClipIds.length }));
		}
		this.projectNotice =
			extraParts.length > 0 ? `${baseNotice} · ${extraParts.join(' · ')}` : baseNotice;
	}

	handleClipPropertyChange(clipId: string, updater: (clip: Clip) => Clip) {
		const pending = this.pendingPropertyChange;
		if (pending && pending.clipId !== clipId) this.flushClipPropertyChange();
		const currentPending = this.pendingPropertyChange;
		this.pendingPropertyChange =
			currentPending?.clipId === clipId
				? { clipId, updater: (clip) => updater(currentPending.updater(clip)) }
				: { clipId, updater };
		if (this.propertyChangeFrame !== null) return;
		this.propertyChangeFrame = requestAnimationFrame(() => this.flushClipPropertyChange());
	}

	handleCopyClipProperties(clipId: string) {
		const clip = this.tracks
			.flatMap((track) => track.clips)
			.find((candidate) => candidate.id === clipId);
		if (!clip) return;
		this.styleClipboard = createClipStylePackage(clip);
		this.projectNotice = t('propertiesCopied');
	}

	setClipStylePasteGroup(group: ClipStyleGroup, enabled: boolean) {
		this.stylePasteGroups = { ...this.stylePasteGroups, [group]: enabled };
	}

	handlePasteClipProperties() {
		const stylePackage = this.styleClipboard;
		if (!stylePackage) return;
		if (!CLIP_STYLE_GROUPS.some((group) => this.stylePasteGroups[group])) return;
		const selectedIds =
			this.selectedClipIds.length > 0
				? this.selectedClipIds
				: this.selectedClipId
					? [this.selectedClipId]
					: [];
		const wanted = new Set(selectedIds);
		if (wanted.size === 0) return;
		const unlockedClipIds: string[] = [];
		const seen = new Set<string>();
		let skippedLocked = 0;
		for (const track of this.tracks) {
			for (const clip of track.clips) {
				if (!wanted.has(clip.id) || seen.has(clip.id)) continue;
				seen.add(clip.id);
				if (track.locked) {
					skippedLocked += 1;
					continue;
				}
				unlockedClipIds.push(clip.id);
			}
		}
		if (unlockedClipIds.length === 0) {
			if (skippedLocked > 0) {
				this.projectNotice = t('propertiesPasteAllLockedSkipped', { skipped: skippedLocked });
			}
			return;
		}
		const groups = { ...this.stylePasteGroups };
		this.flushClipPropertyChange();
		this.clipPropertyBatchRequest = {
			id: this.createEntityId('clip-properties-paste'),
			clipIds: unlockedClipIds,
			updater: (clip) => applyClipStylePackage(clip, stylePackage, groups),
			historyLabel: 'historyStyle'
		};
		this.projectNotice =
			skippedLocked > 0
				? t('propertiesPastedLockedSkipped', {
						count: unlockedClipIds.length,
						skipped: skippedLocked
					})
				: t('propertiesPasted', { count: unlockedClipIds.length });
	}

	applyLayoutPreset(presetId: LayoutPresetId) {
		const clips = this.selectedVisualClips;
		if (clips.length === 0) return;
		const aspect = {
			width: this.playerAspectRatio.width,
			height: this.playerAspectRatio.height
		};
		const contents = clips.map((clip) => {
			const asset = clip.assetId
				? this.mediaAssets.find((candidate) => candidate.id === clip.assetId)
				: null;
			return getClipContentRect(clip, asset, aspect);
		});
		const transforms = computeLayoutTransforms(presetId, aspect, clips.length, contents);
		if (!transforms) return;
		const transformByClipId = new Map(clips.map((clip, index) => [clip.id, transforms[index]]));
		const currentTime = this.currentTime;
		const layoutId = this.createEntityId('layout');
		this.flushClipPropertyChange();
		this.clipPropertyBatchRequest = {
			id: layoutId,
			clipIds: clips.map((clip) => clip.id),
			updater: (clip) => {
				const transform = transformByClipId.get(clip.id);
				if (!transform) return clip;
				const clipTime = Math.min(clip.duration, Math.max(0, currentTime - clip.startTime));
				return applyClipTransformValues(
					clip,
					transform,
					clipTime,
					`${layoutId}-${clip.id}`
				);
			},
			historyLabel: 'historyTransform'
		};
		sound.select();
		this.projectNotice = t('layoutApplied', { count: clips.length });
	}

	alignSelectedVisualClips(anchor: CanvasAlignAnchor) {
		const clips = this.selectedVisualClips;
		if (clips.length === 0) return;
		const aspect = {
			width: this.playerAspectRatio.width,
			height: this.playerAspectRatio.height
		};
		const currentTime = this.currentTime;
		const positions = new Map<string, CanvasAlignPosition>();
		for (const clip of clips) {
			const asset = clip.assetId
				? this.mediaAssets.find((candidate) => candidate.id === clip.assetId)
				: null;
			const content = getClipContentRect(clip, asset, aspect);
			const clipTime = Math.min(clip.duration, Math.max(0, currentTime - clip.startTime));
			const liveTransform = getClipVisualTransform(clip, clipTime);
			positions.set(
				clip.id,
				alignLayerToAnchor(anchor, {
					scale: liveTransform.scale,
					rotation: liveTransform.rotation,
					aspect,
					content
				})
			);
		}
		const alignId = this.createEntityId('align');
		this.flushClipPropertyChange();
		this.clipPropertyBatchRequest = {
			id: alignId,
			clipIds: clips.map((clip) => clip.id),
			updater: (clip) => {
				const position = positions.get(clip.id);
				return position ? applyCanvasAlignToClip(clip, position) : clip;
			},
			historyLabel: 'historyAlign'
		};
		sound.select();
	}

	handleUnlinkClip(clipId: string) {
		const linkedIds = getLinkedClipIds(this.tracks, clipId);
		if (linkedIds.length === 0) return;
		sound.select();
		const unlinkIds = new SvelteSet([clipId, ...linkedIds]);
		const nextTracks = this.tracks.map((track) => ({
			...track,
			clips: track.clips.map((clip) =>
				unlinkIds.has(clip.id) ? { ...clip, sourceInstanceId: undefined } : clip
			)
		}));
		this.tracks = nextTracks;
		this.isSaved = false;
		this.autoSaveBlocked = false;
		this.projectNotice = t('linkedClipsUnlinked');
	}

	handleSequenceEdit(clipId: string) {
		const clip = this.tracks.flatMap((track) => track.clips).find((c) => c.id === clipId);
		if (!clip?.sequence) return;
		sound.select();
		this.editingSequenceClipId = clipId;
		this.sequenceEditorOpen = true;
	}

	handleSequenceEditClose() {
		this.sequenceEditorOpen = false;
		this.editingSequenceClipId = null;
	}

	handleSequenceEditSave(updatedClip: Clip) {
		if (!this.editingSequenceClipId) return;
		sound.success();
		const nextTracks = this.tracks.map((track) => ({
			...track,
			clips: track.clips.map((clip) =>
				clip.id === this.editingSequenceClipId ? updatedClip : clip
			)
		}));
		this.tracks = nextTracks;
		this.isSaved = false;
		this.autoSaveBlocked = false;
		this.sequenceEditorOpen = false;
		this.editingSequenceClipId = null;
	}

	handleAddKeyframe(
		clipId: string,
		property: KeyframeProperty,
		value: number,
		requestedTime?: number
	) {
		this.handleClipPropertyChange(clipId, (clip) => {
			const clipTime = Math.min(clip.duration, Math.max(0, requestedTime ?? this.playerClipTime));
			return upsertClipKeyframes(
				clip,
				clipTime,
				KEYFRAME_PROPERTIES.map((candidate) => ({
					id: this.createEntityId(`keyframe-${candidate}`),
					property: candidate,
					value: candidate === property ? value : getClipKeyframeValue(clip, clipTime, candidate)
				}))
			);
		});
	}

	handleAddKeyframes(clipId: string, properties: KeyframeProperty[], requestedTime: number) {
		this.handleClipPropertyChange(clipId, (clip) => {
			const clipTime = Math.min(clip.duration, Math.max(0, requestedTime));
			return upsertClipKeyframes(
				clip,
				clipTime,
				properties.map((property) => ({
					id: this.createEntityId(`keyframe-${property}`),
					property,
					value: getClipKeyframeValue(clip, clipTime, property)
				}))
			);
		});
	}

	handleSetTransition(clipId: string, presetId: string, duration: number) {
		const nextTracks = applyTransitionToClip(this.tracks, clipId, presetId, duration);
		if (nextTracks === this.tracks) return;
		this.tracks = nextTracks;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	handleRemoveTransition(clipId: string) {
		const nextTracks = removeTransitionFromClips(this.tracks, [clipId]);
		if (nextTracks === this.tracks) return;
		this.tracks = nextTracks;
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	getCrossfadeSelectionIds(): string[] {
		const ids =
			this.selectedClipIds.length > 0
				? this.selectedClipIds
				: this.selectedClipId
					? [this.selectedClipId]
					: [];
		return [...new Set(ids)];
	}

	handleApplyAudioCrossfade(
		duration = DEFAULT_AUDIO_CROSSFADE_DURATION,
		clipIds?: string[]
	) {
		const ids =
			clipIds && clipIds.length > 0 ? [...new Set(clipIds)] : this.getCrossfadeSelectionIds();
		if (ids.length === 0) return;
		this.audioCrossfadeRequest = {
			id: this.createEntityId('audio-crossfade'),
			clipIds: ids,
			action: 'apply',
			duration
		};
	}

	handleRemoveAudioCrossfade(clipIds?: string[]) {
		const ids =
			clipIds && clipIds.length > 0 ? [...new Set(clipIds)] : this.getCrossfadeSelectionIds();
		if (ids.length === 0) return;
		this.audioCrossfadeRequest = {
			id: this.createEntityId('audio-crossfade'),
			clipIds: ids,
			action: 'remove'
		};
	}

	getEffectHistoryLabel(clipId: string, effectId: string): 'historyCustomEffect' | 'historyEffect' {
		const effect = this.tracks
			.flatMap((track) => track.clips)
			.find((clip) => clip.id === clipId)
			?.effects?.find((candidate) => candidate.id === effectId);
		return effect?.custom ? 'historyCustomEffect' : 'historyEffect';
	}

	handleEffectIntensity(clipId: string, effectId: string, intensity: number) {
		this.flushClipPropertyChange();
		this.clipPropertyBatchRequest = {
			id: this.createEntityId('effect-intensity'),
			clipIds: [clipId],
			updater: (clip) => ({
				...clip,
				effects: clip.effects?.map((effect) =>
					effect.id === effectId
						? { ...effect, intensity: Math.min(100, Math.max(0, intensity)) }
						: effect
				)
			}),
			historyLabel: this.getEffectHistoryLabel(clipId, effectId),
			historyCoalesceKey: `effect-intensity:${clipId}:${effectId}`
		};
	}

	handleRemoveEffect(clipId: string, effectId: string) {
		const historyLabel = this.getEffectHistoryLabel(clipId, effectId);
		this.flushClipPropertyChange();
		this.clipPropertyChangeRequest = {
			id: this.createEntityId('effect-remove'),
			clipId,
			updater: (clip) => ({
				...clip,
				effects: clip.effects?.filter((effect) => effect.id !== effectId)
			}),
			historyLabel
		};
	}

	handleRemoveKeyframesAtTime(clipId: string, time: number) {
		this.handleClipPropertyChange(clipId, (clip) => removeClipKeyframesAtTime(clip, time));
	}

	handleUpdateKeyframe(
		clipId: string,
		keyframeId: string,
		update: {
			time?: number;
			value?: number;
			easing?: KeyframeEasing;
			bezier?: BezierControlPoints;
		}
	) {
		this.handleClipPropertyChange(clipId, (clip) => {
			const keyframes = clip.keyframes?.map((keyframe) => {
				if (keyframe.id !== keyframeId || keyframe.property === 'speed') return keyframe;
				const easing = update.easing ?? keyframe.easing;
				const bezier =
					easing === 'bezier'
						? (update.bezier ? clampBezierControlPoints(update.bezier) : keyframe.bezier) ??
							DEFAULT_BEZIER_POINTS
						: undefined;
				return {
					...keyframe,
					time: Math.min(
						clip.duration,
						Math.max(0, roundToFrame(update.time ?? keyframe.time))
					),
					value: clampKeyframeValue(keyframe.property, update.value ?? keyframe.value),
					easing,
					bezier
				};
			});
			if (!keyframes) return clip;
			keyframes.sort((left, right) => left.time - right.time || left.property.localeCompare(right.property));
			return { ...clip, keyframes };
		});
	}

	handleApplyClipColorLabel(colorLabel: ClipColorOptionId) {
		if (!isClipColorOptionId(colorLabel)) return;
		const clipIds =
			this.selectedClipIds.length > 0
				? this.selectedClipIds
				: this.selectedClipId
					? [this.selectedClipId]
					: [];
		if (clipIds.length === 0) return;
		this.flushClipPropertyChange();
		this.clipColorLabelRequest = {
			id: this.createEntityId('clip-color-label'),
			clipIds: [...clipIds],
			colorLabel
		};
	}

	handleApplySpeedPreset(speed: number) {
		if (!Number.isFinite(speed)) return;
		const clipIds =
			this.selectedClipIds.length > 0
				? this.selectedClipIds
				: this.selectedClipId
					? [this.selectedClipId]
					: [];
		if (clipIds.length === 0) return;
		this.flushClipPropertyChange();
		this.speedPresetRequest = {
			id: this.createEntityId('speed-preset'),
			clipIds: [...clipIds],
			speed
		};
	}

	handleApplySpeedRampPreset(presetId: SpeedRampPresetId) {
		const preset = getSpeedRampPreset(presetId);
		if (!preset) return;
		const clipIds =
			this.selectedClipIds.length > 0
				? this.selectedClipIds
				: this.selectedClipId
					? [this.selectedClipId]
					: [];
		if (clipIds.length === 0) return;
		this.flushClipPropertyChange();
		this.speedRampRequest = {
			id: this.createEntityId('speed-ramp'),
			clipIds: [...clipIds],
			points: preset.points.map((point) => ({ at: point.at, speed: point.speed }))
		};
	}

	handleSpeedCurveChange(clipId: string, points: SpeedCurvePoint[]) {
		const sourceClip = this.tracks.flatMap((track) => track.clips).find((clip) => clip.id === clipId);
		if (!sourceClip || sourceClip.sequence) return;
		const linkedIds = getLinkedClipIds(this.tracks, clipId);
		const updated = applySpeedCurve(sourceClip, points);
		const delta = updated.duration - sourceClip.duration;
		const oldEnd = sourceClip.startTime + sourceClip.duration;
		const targetTrackId = this.tracks.find((track) =>
			track.clips.some((clip) => clip.id === clipId)
		)?.id;
		const linkedUpdates = new Map<string, Clip>();
		for (const linkedId of linkedIds) {
			const partner = this.tracks.flatMap((track) => track.clips).find((clip) => clip.id === linkedId);
			if (!partner) continue;
			const partnerUpdated = applySpeedCurve(partner, points);
			linkedUpdates.set(linkedId, { ...partnerUpdated, duration: updated.duration });
		}

		const changedClips = new Map<string, Clip>();
		const nextTracks = this.tracks.map((track) => {
			const isTargetTrack = track.id === targetTrackId;
			let shifted = false;
			const clips = track.clips.map((clip) => {
				if (clip.id === clipId) {
					shifted = true;
					changedClips.set(clip.id, updated);
					return updated;
				}
				const linkedUpdate = linkedUpdates.get(clip.id);
				if (linkedUpdate) {
					shifted = true;
					changedClips.set(clip.id, linkedUpdate);
					return linkedUpdate;
				}
				return clip;
			});
			if (!shifted) return track;
			if (delta !== 0) {
				for (let index = 0; index < clips.length; index += 1) {
					const clip = clips[index];
					if (
						clip.id !== clipId &&
						!linkedUpdates.has(clip.id) &&
						clip.startTime >= oldEnd - 1 / 120
					) {
						const movedClip = {
							...clip,
							startTime: Math.max(0, roundToFrame(clip.startTime + delta))
						};
						clips[index] = movedClip;
						changedClips.set(movedClip.id, movedClip);
					}
				}
			}
			return { ...track, clips };
		});
		if (changedClips.size === 0 || nextTracks === this.tracks) return;
		this.flushClipPropertyChange();
		this.clipPropertyBatchRequest = {
			id: this.createEntityId('speed-curve'),
			clipIds: [...changedClips.keys()],
			updater: (clip) => changedClips.get(clip.id) ?? clip,
			historyLabel: 'historySpeedCurve',
			historyCoalesceKey: `speed-curve:${clipId}`
		};
	}

	// ---- in/out points ----

	handleRippleModeToggle(enabled: boolean) {
		this.rippleMode = enabled;
	}

	handleSetInPoint() {
		this.inOutPoints = { ...this.inOutPoints, in: roundToFrame(this.currentTime) };
	}

	handleSetOutPoint() {
		this.inOutPoints = { ...this.inOutPoints, out: roundToFrame(this.currentTime) };
	}

	handleClearInOutPoints() {
		this.inOutPoints = { in: null, out: null };
	}

	handleInOutPointsChange(points: { in: number | null; out: number | null }) {
		this.inOutPoints = points;
	}

	handleHistoryAvailabilityChange(undoAvailable: boolean, redoAvailable: boolean) {
		this.canUndo = undoAvailable;
		this.canRedo = redoAvailable;
	}

	handleCreateTextAt(trackId: string, startTime: number) {
		this.addTimelineClip(
			TEXT_PRESETS[0].name,
			DEFAULT_ASSET_DURATION,
			trackId,
			startTime,
			undefined,
			'video',
			TEXT_PRESETS[0].textStyle
		);
	}

	// ---- version history ----

	async loadVersionHistory() {
		if (this.versionsLoaded) return;
		this.versionsLoaded = true;
		try {
			const storedVersions = await loadVersions();
			this.versions = storedVersions.flatMap((version) => {
				if (!isVersionRecord(version)) return [];
				const document = parseProjectDocument(version.document);
				if (!document) return [];
				return [
					{
						id: version.id,
						createdAt: document.updatedAt,
						document,
						thumbnail:
							typeof (version as Record<string, unknown>).thumbnail === 'string'
								? ((version as Record<string, unknown>).thumbnail as string)
								: undefined
					}
				];
			});
			void this.backfillVersionThumbnails();
		} catch {
			this.versions = [];
			this.versionsLoaded = false;
		}
	}

	async generateVersionThumbnail(
		version: ProjectVersion,
		tracksList = version.document.tracks,
		assets = version.document.mediaAssets
	): Promise<void> {
		if (this.thumbnailPendingIds.has(version.id)) return;
		const firstTime = getFirstVisualClipTime(tracksList);
		if (firstTime === null) return;
		this.thumbnailPendingIds.add(version.id);
		try {
			const aspect = version.document.aspectRatio;
			const height =
				aspect.width > 0 && aspect.height > 0
					? Math.max(1, Math.round((THUMBNAIL_WIDTH * aspect.height) / aspect.width))
					: Math.round((THUMBNAIL_WIDTH * 9) / 16);
			const blob = await exportFrame({
				tracks: tracksList,
				mediaAssets: assets,
				time: firstTime,
				resolution: { width: THUMBNAIL_WIDTH, height },
				format: 'jpeg',
				quality: 0.8,
				blurFill: getBlurFillSettings(version.document),
				canvasBackground: getCanvasBackgroundSettings(version.document)
			});
			if (!blob) return;
			const dataUrl = await blobToDataUrl(blob);
			this.versions = this.versions.map((candidate) =>
				candidate.id === version.id ? { ...candidate, thumbnail: dataUrl } : candidate
			);
			await saveVersions(this.versions);
		} catch {
			// thumbnails are best-effort; keep the placeholder when rendering fails
		} finally {
			this.thumbnailPendingIds.delete(version.id);
		}
	}

	async backfillVersionThumbnails() {
		for (const version of this.versions) {
			if (version.thumbnail || this.thumbnailPendingIds.has(version.id)) continue;
			if (getFirstVisualClipTime(version.document.tracks) === null) continue;
			const restored = await restoreMediaAssets(version.document.mediaAssets);
			// the restored sources come from the shared media URL cache, which the open
			// project uses too; revoking them here broke export and save after a restore
			await this.generateVersionThumbnail(version, version.document.tracks, restored);
		}
	}

	// ---- event handlers ----

	// ---- autosave snapshots and crash recovery ----

	private saveAutosaveSnapshot() {
		if (this.isRestoringProject || this.autoSaveBlocked) return;
		// a blank project is not worth recovering
		if (this.tracks.every((track) => track.clips.length === 0) && this.captionSegments.length === 0)
			return;
		const document = this.createProjectDocument();
		void saveAutosave(document).then((savedAt) => {
			this.lastAutosaveAt = savedAt;
		});
	}

	// called by timeline, caption and asset delete/cut/split paths
	autosaveAfterDestructiveAction() {
		this.saveAutosaveSnapshot();
	}

	async recoverAutosave() {
		const snapshot = this.pendingRecovery;
		if (!snapshot || this.isRecovering) return;
		this.isRecovering = true;
		try {
			const mediaAssets = await restoreMediaAssets(snapshot.document.mediaAssets);
			this.applyProjectDocument({ ...snapshot.document, mediaAssets });
			this.pendingRecovery = null;
			this.projectNotice = t('recoveredUnsavedProject');
		} catch {
			this.projectNotice = t('couldNotRecoverTheUnsavedProject');
		} finally {
			this.isRecovering = false;
		}
	}

	discardAutosave() {
		this.pendingRecovery = null;
		void clearAutosaves();
	}

	private handleBeforeUnload(e: BeforeUnloadEvent) {
		// also warn while an export is running, so a reload does not silently stop it
		if (this.isSaved && !this.isExporting) return;
		// Chrome and Firefox both need returnValue to show the browser dialog
		e.preventDefault();
		e.returnValue = '';
	}

	// flush a recovery snapshot when the tab is hidden or closed, so a reload
	// during edits or a long export never loses the project
	private handlePageHide() {
		if (!this.isSaved) this.saveAutosaveSnapshot();
	}

	private handleVisibilityChange() {
		if (document.visibilityState === 'hidden' && !this.isSaved) this.saveAutosaveSnapshot();
	}

	private checkMemoryPressure() {
		if (this.memoryWarningDismissed) return;
		const memory = (
			performance as Performance & {
				memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
			}
		).memory;
		let message: string | null = null;
		if (memory && memory.jsHeapSizeLimit > 0) {
			const ratio = memory.usedJSHeapSize / memory.jsHeapSizeLimit;
			if (ratio >= MEMORY_WARNING_HEAP_RATIO) {
				message =
					t('memoryIsAlmostFullSaveTheProjectThenReloadThePageBeforeYouContinueEditing');
			}
		}
		const mediaBytes = this.mediaAssets.reduce((sum, asset) => sum + (asset.size || 0), 0);
		if (mediaBytes >= MEMORY_WARNING_MEDIA_BYTES) {
			message = `This project uses ${(mediaBytes / (1024 * 1024 * 1024)).toFixed(1)} GB of media. The browser may run out of memory.`;
		}
		if (message && message !== this.memoryWarning) {
			this.memoryWarning = message;
			// keep a recovery point before the browser gets unstable
			this.saveAutosaveSnapshot();
		}
	}

	private handleGlobalKeydown(e: KeyboardEvent) {
		if (matchesShortcut(e, key('save'))) {
			e.preventDefault();
			if (!this.isSaved && !this.isSaving) {
				void this.saveProject();
			}
		}
	}

	private handleGlobalMouseDown(e: MouseEvent) {
		if (!this.propertiesPanelOpen) return;
		const target = e.target;
		if (!(target instanceof Element)) return;
		if (target.closest('[data-properties-panel]')) return;
		if (target.closest('[data-timeline-root]')) return;
		if (target.closest('[data-guide-target="toolbar"]')) return;
		if (target.closest('[data-slot="dropdown-menu-content"]')) return;
		if (target.closest('[role="dialog"]')) return;
		this.propertiesPanelOpen = false;
	}

	// ---- lifecycle ----

	init() {
		this.lastProjectName = this.loadLastProjectName();
		this.activeLibraryProjectId = readActiveLibraryProjectId(this.libraryStorage());
		void this.restoreExportQueue();
		void projectBackup.refresh();

		onMount(async () => {
			const loadSequence = this.projectLoadSequence + 1;
			this.projectLoadSequence = loadSequence;
			const [storedProject, autosave, library, storedTemplates] = await Promise.all([
				loadProject().catch(() => null),
				loadLatestAutosave().catch(() => null),
				loadLibraryProjects().catch(() => null),
				getSetting<unknown>(USER_TEMPLATES_SETTING_KEY).catch(() => null)
			]);
			if (library && this.libraryProjects.length === 0 && !this.libraryBusy) {
				this.libraryProjects = sortLibraryProjects(library);
				const storedActive = readActiveLibraryProjectId(this.libraryStorage());
				if (storedActive && library.some((project) => project.id === storedActive)) {
					this.activeLibraryProjectId = storedActive;
				} else {
					this.activeLibraryProjectId = null;
					writeActiveLibraryProjectId(this.libraryStorage(), null);
				}
			}
			this.libraryLoaded = true;
			if (this.userTemplates.length === 0) {
				this.userTemplates = sanitizeUserTemplates(storedTemplates);
			}
			this.userTemplatesLoaded = true;
			if (this.projectLoadSequence !== loadSequence) return;
			// a snapshot newer than the last explicit save means work was lost on close
			if (autosave && autosave.savedAt > (storedProject?.updatedAt ?? 0)) {
				this.pendingRecovery = autosave;
				return;
			}
			if (storedProject) this.pendingRestoreProject = storedProject;
		});

		// starting timeline playback silences the source monitor
		$effect(() => {
			if (this.isPlaying) this.sourceIsPlaying = false;
		});

		// close the panel when its media is removed
		$effect(() => {
			if (this.sourceMonitorOpen && !this.sourceAsset) this.closeSourceMonitor();
		});

		$effect(() => {
			if (this.isSaved || !this.autoSaveEnabled || this.isSaving || this.autoSaveBlocked) return;
			const timer = setTimeout(() => {
				if (!this.isSaved && !this.isSaving) {
					void this.saveProject();
				}
			}, 2000);
			return () => clearTimeout(timer);
		});

		// 30 s snapshot while the project has unsaved edits; the last 3 are kept
		$effect(() => {
			if (this.isRestoringProject) return;
			const timer = setInterval(() => {
				if (!this.isSaved) this.saveAutosaveSnapshot();
			}, AUTOSAVE_INTERVAL_MS);
			return () => clearInterval(timer);
		});

		$effect(() => {
			if (!this.projectNotice) return;
			const timer = setTimeout(() => {
				this.projectNotice = null;
			}, 5000);
			return () => clearTimeout(timer);
		});

		$effect(() => {
			const onBeforeUnload = (event: BeforeUnloadEvent) => this.handleBeforeUnload(event);
			const onPageHide = () => this.handlePageHide();
			const onVisibilityChange = () => this.handleVisibilityChange();
			const onGlobalKeydown = (event: KeyboardEvent) => this.handleGlobalKeydown(event);
			const onGlobalMouseDown = (event: MouseEvent) => this.handleGlobalMouseDown(event);
			window.addEventListener('beforeunload', onBeforeUnload);
			window.addEventListener('pagehide', onPageHide);
			document.addEventListener('visibilitychange', onVisibilityChange);
			window.addEventListener('keydown', onGlobalKeydown);
			window.addEventListener('mousedown', onGlobalMouseDown);
			return () => {
				window.removeEventListener('beforeunload', onBeforeUnload);
				window.removeEventListener('pagehide', onPageHide);
				document.removeEventListener('visibilitychange', onVisibilityChange);
				window.removeEventListener('keydown', onGlobalKeydown);
				window.removeEventListener('mousedown', onGlobalMouseDown);
			};
		});

		// warn before the browser runs out of memory; checking a few times a minute
		// is cheap and does not add work to the playback or timeline render loops
		const memoryTimer = window.setInterval(() => this.checkMemoryPressure(), 5000);
		this.checkMemoryPressure();

		// keep the live engine's track/master settings in sync
		$effect(() => {
			const snapshot = this.tracks;
			for (const track of snapshot) {
				audioEngine.setTrackVolume(track.id, track.volume ?? 1);
				audioEngine.setTrackPan(track.id, track.pan ?? 0);
				const fx = track.effects;
				if (fx) {
					audioEngine.setTrackEq(track.id, fx.eqLow, fx.eqMid, fx.eqHigh);
					audioEngine.setTrackCompressor(track.id, fx.compressorThreshold, fx.compressorRatio);
					audioEngine.setTrackReverb(track.id, fx.reverbAmount);
				} else {
					audioEngine.setTrackEq(
						track.id,
						DEFAULT_TRACK_AUDIO_EFFECTS.eqLow,
						DEFAULT_TRACK_AUDIO_EFFECTS.eqMid,
						DEFAULT_TRACK_AUDIO_EFFECTS.eqHigh
					);
					audioEngine.setTrackCompressor(
						track.id,
						DEFAULT_TRACK_AUDIO_EFFECTS.compressorThreshold,
						DEFAULT_TRACK_AUDIO_EFFECTS.compressorRatio
					);
					audioEngine.setTrackReverb(track.id, DEFAULT_TRACK_AUDIO_EFFECTS.reverbAmount);
				}
			}
			audioEngine.setMasterVolume(this.mixerMasterVolume);
			audioEngine.setLoudnessGain(dbToLinearGain(this.loudnessGainDb));
		});

		// re-measure integrated loudness after audio edits while the mixer is
		// visible or normalization is active, debounced and sequenced
		$effect(() => {
			const active = this.mixerOpen || this.loudnessNormalizationEnabled;
			if (!active) {
				this.cancelScheduledLoudnessMeasurement();
				this.lastLoudnessSignature = null;
				return;
			}
			const signature = this.loudnessAudioSignature();
			if (signature === this.lastLoudnessSignature) return;
			this.lastLoudnessSignature = signature;
			this.scheduleLoudnessMeasurement();
		});

		onDestroy(() => {
			void this.releaseExportWakeLock();
			window.clearInterval(memoryTimer);
			this.loudnessMeasureSequence += 1;
			if (this.loudnessMeasureTimer !== null) {
				clearTimeout(this.loudnessMeasureTimer);
				this.loudnessMeasureTimer = null;
			}
			if (this.propertyChangeFrame !== null) cancelAnimationFrame(this.propertyChangeFrame);
			this.propertyChangeFrame = null;
			this.pendingPropertyChange = null;
			if (this.styleChangeFrame !== null) cancelAnimationFrame(this.styleChangeFrame);
			this.styleChangeFrame = null;
			this.pendingStyleChange = null;
			if (this.audioEnhanceChangeFrame !== null) {
				cancelAnimationFrame(this.audioEnhanceChangeFrame);
			}
			this.audioEnhanceChangeFrame = null;
			this.pendingAudioEnhanceChange = null;
		});
	}

	// re-export for template convenience
	readonly PROJECT_RESOLUTIONS = PROJECT_RESOLUTIONS;
	readonly FRAME_RATE_OPTIONS = FRAME_RATE_OPTIONS;
	readonly EXPORT_QUALITIES = EXPORT_QUALITIES;
	readonly CAPTION_PRESETS = CAPTION_PRESETS;
}
