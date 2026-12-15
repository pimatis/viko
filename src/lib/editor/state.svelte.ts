import { onMount, onDestroy } from 'svelte';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { saveMediaHandle, getMediaHandle } from '$lib/db';
import { clearAutosaves, loadLatestAutosave, saveAutosave } from '$lib/db/autosave';
import { readProjectFileVersion } from '$lib/editor/project-document';
import { sound } from '$lib/sound';
import { audioEngine } from '$lib/audio/engine';
import { formatShortcut, type ShortcutBinding } from '$lib/shortcuts';
import {
	applyTransitionToClip,
	removeTransitionFromClips,
	EFFECT_PRESETS,
	type EffectApplyRequest
} from '$lib/effects';
import {
	createProjectSnapshot,
	disposeRestoredMedia,
	loadMediaBlob,
	loadProject,
	loadVersions,
	restoreMediaAssets,
	saveProject as saveProjectToDb,
	saveVersions,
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
import { normalizeClipAudio } from '$lib/audio/normalize';
import {
	DEFAULT_TITLE_TEXT_STYLE,
	TEXT_PRESETS,
	TITLE_DEFAULT_DURATION,
	type TextAnimation,
	type TextStyle
} from '$lib/editor/text';
import {
	createShapeStyle,
	getShapeLabel,
	SHAPE_KINDS,
	type ShapeKind,
	type ShapeStyle
} from '$lib/editor/shapes';
import {
	buildCaptionClips,
	CAPTION_PRESETS,
	estimateCaptionDuration,
	getCaptionPreset,
	getCaptionPositionFromY,
	splitTranscriptIntoSegments,
	cutCaptionRange,
	transcribeMedia,
	type CaptionGeneratePayload,
	type CaptionPreset,
	type CaptionSegment
} from '$lib/editor/captions';
import {
	analyzeClipSilence,
	DEFAULT_SILENCE_OPTIONS,
	getClipSilenceCutRanges
} from '$lib/editor/silence';
import { DEFAULT_KARAOKE_STYLE, type KaraokeCaptionStyle } from '$lib/editor/karaoke';
import '$lib/transcription';
import type { EditorTool } from '$lib/editor/toolbar';
import { clampTimelineZoom, TIMELINE_ZOOM_STEP } from '$lib/editor/toolbar';
import {
	DEFAULT_FRAME_RATE,
	FRAME_RATE,
	FRAME_RATE_OPTIONS,
	setProjectFrameRate,
	getClipKeyframeValue,
	getLinkedClipIds,
	clampKeyframeValue,
	DEFAULT_BEZIER_POINTS,
	KEYFRAME_PROPERTIES,
	type KeyframeEasing,
	removeClipKeyframesAtTime,
	roundToFrame,
	updateClipProperty,
	upsertClipKeyframes,
	clampTrackAudioEffects,
	DEFAULT_TRACK_AUDIO_EFFECTS,
	type ClipInsertRequest,
	type ClipPropertyChangeRequest,
	type TrackCutRequest,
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
import { deriveSpeedRampClip, type SpeedRampPoint } from '$lib/editor/speed-ramp';
import {
	analyzeClipFraming,
	analyzeClipMaskFollow,
	getAutoReframeSettings
} from '$lib/editor/autoreframe';
import {
	cutClipRange,
	DEFAULT_CLIP_REGION_MASK,
	clampRegionMaskRect
} from '$lib/editor/timeline';
import { cloneColorGrade, DEFAULT_COLOR_GRADE, getLutPreset } from '$lib/grading';
import { computeBandStats } from '$lib/grading/scopes';
import { computeGradeMatch } from '$lib/grading/match';
import {
	exportFrame,
	createFrameRenderer,
	EXPORT_QUALITIES,
	EXPORT_PRESETS,
	DEFAULT_EXPORT_QUALITY,
	getExportPreset,
	getExportResolution,
	type ExportQuality,
	type ExportProgress
} from '$lib/export';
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

export const LAST_PROJECT_NAME_STORAGE_KEY = 'viko:last-project-name';
const LAST_PROJECT_NAME_KEY = LAST_PROJECT_NAME_STORAGE_KEY;
import {
	type PaletteCommand,
	paletteToolOptions,
	stickerIconBySymbol,
	effectIconByPresetId
} from '$lib/editor/palette';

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

import {
	Plus,
	Settings,
	FolderOpen,
	Save,
	Download,
	History,
	Undo2,
	Redo2,
	PanelLeft,
	ZoomIn,
	ZoomOut,
	Maximize2,
	ArrowRightToLine,
	ArrowLeftToLine,
	X,
	Magnet,
	Workflow,
	Type,
	Captions,
	AudioLines,
	Square,
	MonitorPlay,
	Sparkles,
	Star
} from '@lucide/svelte';

const THUMBNAIL_WIDTH = 320;

type ExportJob = {
	document: ProjectDocument;
	karaoke: KaraokeCaptionStyle | null;
	quality: ExportQuality;
	resolution: { width: number; height: number };
	startTime: number;
	endTime: number;
};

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

// plain English for an export failure, so the dialog never shows a bare stack
export function describeExportError(error: unknown): string {
	const raw = error instanceof Error ? error.message : String(error ?? '');
	const text = raw.trim();
	if (/memory|allocat/i.test(text)) return 'The browser ran out of memory while encoding.';
	if (/codec|encoder|not supported|unsupported/i.test(text))
		return 'This browser could not encode the video. Try a lower export quality.';
	if (/decode|media|source|video element/i.test(text))
		return 'A media file could not be read. Check the clips in the timeline.';
	if (/quota|storage/i.test(text)) return 'The browser could not store the exported file.';
	if (!text) return 'The export stopped without a reason.';
	return `Export failed: ${text}`;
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

// track colors offered by the timeline; templates pick from the same list
const TRACK_COLOR_SEQUENCE = ['blue', 'purple', 'green', 'amber', 'rose', 'cyan'];

export class EditorState {
	// ---- state ----
	projectName = $state('Untitled Project');
	// shown in the header next to the name so a returning user sees the last project
	lastProjectName = $state<string | null>(null);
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
	mediaAssets = $state<MediaAsset[]>([]);
	mediaFolders = $state<MediaFolder[]>([]);
	tracks = $state<Track[]>([]);
	activeTool = $state<EditorTool>('select');
	snappingEnabled = $state(true);
	effectRequest = $state<EffectApplyRequest | null>(null);
	clipInsertRequest = $state<ClipInsertRequest | null>(null);
	clipPropertyChangeRequest = $state<ClipPropertyChangeRequest | null>(null);
	trackCutRequest = $state<TrackCutRequest | null>(null);
	visualUpdateRequest = $state<ClipVisualUpdateRequest | null>(null);
	commandRequest = $state<TimelineCommandRequest | null>(null);
	historyEpoch = $state(0);
	playbackRate = $state(1);
	loopEnabled = $state(false);
	openProjectInput = $state<HTMLInputElement | null>(null);
	// hidden picker used by the start panel's "Import media"
	mediaInput = $state<HTMLInputElement | null>(null);
	newProjectDialogOpen = $state(false);
	shortcutsDialogOpen = $state(false);
	historyDialogOpen = $state(false);
	projectNotice = $state<string | null>(null);
	versions = $state<ProjectVersion[]>([]);
	versionsLoaded = false;
	entitySequence = 0;
	exportQuality = $state<ExportQuality>(DEFAULT_EXPORT_QUALITY);
	exportPresetId = $state<string | null>(null);
	playerAspectRatio = $state<{ width: number; height: number }>({ width: 16, height: 9 });
	aspectRatioMode = $state<PlayerAspectRatioMode>('16:9');
	captionBurnIn = $state(true);
	captionKaraoke = $state(false);
	captionHighlightColor = $state(DEFAULT_KARAOKE_STYLE.highlightColor);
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
	private exportAbortController: AbortController | null = null;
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
	inOutPoints = $state<{ in: number | null; out: number | null }>({ in: null, out: null });
	rippleMode = $state(false);
	propertiesPanelOpen = $state(false);
	propertyChangeFrame: number | null = null;
	pendingPropertyChange: { clipId: string; updater: (clip: Clip) => Clip } | null = null;
	isTranscribing = $state(false);
	transcribeProgress = $state(0);
	transcribeFileName = $state<string | null>(null);
	transcribeError = $state<string | null>(null);
	projectLoadSequence = 0;
	mediaRestorePromise: Promise<void> | null = null;
	commandPaletteOpen = $state(false);
	sourceMonitorOpen = $state(false);
	sourceAssetId = $state<string | null>(null);
	sourceTime = $state(0);
	sourceIsPlaying = $state(false);
	sourceInPoint = $state<number | null>(null);
	sourceOutPoint = $state<number | null>(null);
	sourceMonitorRootEl = $state<HTMLElement | null>(null);
	mixerOpen = $state(false);
	mixerMasterVolume = $state(1);
	sequenceEditorOpen = $state(false);
	editingSequenceClipId = $state<string | null>(null);
	frameRate = $state(DEFAULT_FRAME_RATE);
	projectSettingsOpen = $state(false);
	normalizing = $state(false);
	autoLeveling = $state(false);
	// 0-1 while auto reframe analysis runs, null when idle
	autoReframeProgress = $state<number | null>(null);
	autoReframeClipId = $state<string | null>(null);
	maskFollowProgress = $state<number | null>(null);
	maskFollowClipId = $state<string | null>(null);

	// ---- static config ----
	editorResources: EditorResource[] = [...TEXT_PRESETS, ...STICKER_PRESETS, ...EFFECT_PRESETS];

	private thumbnailPendingIds = new SvelteSet<string>();

	paletteCommands: PaletteCommand[] = [
		// file
		{
			id: 'palette-new-project',
			label: 'New Project',
			keywords: 'create clear reset',
			group: 'File',
			icon: Plus,
			run: () => {
				this.newProjectDialogOpen = true;
			}
		},
		{
			id: 'palette-project-settings',
			label: 'Project Settings',
			keywords: 'fps frame rate resolution settings project',
			group: 'File',
			icon: Settings,
			run: () => {
				this.projectSettingsOpen = true;
			}
		},
		{
			id: 'palette-open-project',
			label: 'Open Project',
			keywords: 'import load',
			group: 'File',
			icon: FolderOpen,
			run: () => this.openProjectInput?.click()
		},
		{
			id: 'palette-save',
			label: 'Save',
			keywords: 'store persist',
			group: 'File',
			hint: formatShortcut({ key: 's', ctrlOrMeta: true }),
			icon: Save,
			disabled: () => this.isSaved || this.isSaving,
			run: () => void this.saveProject()
		},
		{
			id: 'palette-save-as',
			label: 'Save As',
			keywords: 'export project file download',
			group: 'File',
			hint: formatShortcut({ key: 's', ctrlOrMeta: true, shift: true }),
			icon: Download,
			run: () => this.downloadProject()
		},
		{
			id: 'palette-export',
			label: 'Export Video',
			keywords: 'render mp4 movie',
			group: 'File',
			hint: formatShortcut({ key: 'e', ctrlOrMeta: true }),
			icon: Download,
			run: () => void this.handleExportVideo()
		},
		{
			id: 'palette-version-history',
			label: 'Version History',
			keywords: 'restore snapshot versions',
			group: 'File',
			icon: History,
			run: () => {
				this.versionSearchQuery = '';
				this.historyDialogOpen = true;
				void this.loadVersionHistory();
			}
		},
		// edit
		{
			id: 'palette-undo',
			label: 'Undo',
			keywords: 'revert back',
			group: 'Edit',
			hint: formatShortcut({ key: 'z', ctrlOrMeta: true }),
			icon: Undo2,
			disabled: () => !this.canUndo,
			run: () => this.requestTimelineCommand('undo')
		},
		{
			id: 'palette-redo',
			label: 'Redo',
			keywords: 'forward repeat',
			group: 'Edit',
			hint: formatShortcut({ key: 'z', ctrlOrMeta: true, shift: true }),
			icon: Redo2,
			disabled: () => !this.canRedo,
			run: () => this.requestTimelineCommand('redo')
		},
		{
			id: 'palette-split',
			label: 'Split at Playhead',
			keywords: 'split cut razor scissors divide clip',
			group: 'Edit',
			hint: formatShortcut({ key: 'b', ctrlOrMeta: true, shift: true }),
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('split')
		},
		{
			id: 'palette-trim-start',
			label: 'Trim Clip Start',
			keywords: 'trim start in point head',
			group: 'Edit',
			hint: 'Q',
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('trim-start')
		},
		{
			id: 'palette-trim-end',
			label: 'Trim Clip End',
			keywords: 'trim end out point tail',
			group: 'Edit',
			hint: 'W',
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('trim-end')
		},
		{
			id: 'palette-delete',
			label: 'Delete Selected Clips',
			keywords: 'delete remove trash erase clip',
			group: 'Edit',
			hint: 'Delete',
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('delete')
		},
		{
			id: 'palette-ripple-delete',
			label: 'Ripple Delete',
			keywords: 'ripple delete remove close gap',
			group: 'Edit',
			hint: 'Shift+Delete',
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('ripple-delete')
		},
		{
			id: 'palette-duplicate',
			label: 'Duplicate Clips',
			keywords: 'duplicate copy clone repeat',
			group: 'Edit',
			hint: formatShortcut({ key: 'd', ctrlOrMeta: true }),
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('duplicate')
		},
		{
			id: 'palette-copy',
			label: 'Copy Clips',
			keywords: 'copy clipboard',
			group: 'Edit',
			hint: formatShortcut({ key: 'c', ctrlOrMeta: true }),
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('copy')
		},
		{
			id: 'palette-paste',
			label: 'Paste Clips',
			keywords: 'paste clipboard insert',
			group: 'Edit',
			hint: formatShortcut({ key: 'v', ctrlOrMeta: true }),
			run: () => this.requestTimelineCommand('paste')
		},
		{
			id: 'palette-add-marker',
			label: 'Add Marker',
			keywords: 'marker timeline pin flag',
			group: 'Edit',
			hint: 'M',
			run: () => this.requestTimelineCommand('marker')
		},
		{
			id: 'palette-add-keyframe',
			label: 'Add Keyframe at Playhead',
			keywords: 'keyframe animation key frame',
			group: 'Edit',
			hint: 'K',
			disabled: () => !this.selectedClipId,
			run: () => this.requestTimelineCommand('keyframe')
		},
		// view
		{
			id: 'palette-toggle-sidebar',
			label: 'Toggle Sidebar',
			keywords: 'panel show hide media',
			group: 'View',
			hint: formatShortcut({ key: 'b', ctrlOrMeta: true }),
			icon: PanelLeft,
			run: () => this.toggleSidebar()
		},
		{
			id: 'palette-toggle-source-monitor',
			label: 'Toggle Source Monitor',
			keywords: 'source preview monitor in out insert',
			group: 'View',
			icon: MonitorPlay,
			run: () => this.toggleSourceMonitor()
		},
		{
			id: 'palette-toggle-mixer',
			label: 'Toggle Audio Mixer',
			keywords: 'audio mixer fader vu pan volume mute levels',
			group: 'View',
			icon: AudioLines,
			run: () => this.toggleMixer()
		},
		{
			id: 'palette-zoom-in',
			label: 'Zoom In',
			keywords: 'timeline magnify',
			group: 'View',
			hint: formatShortcut({ key: '+', ctrlOrMeta: true }),
			icon: ZoomIn,
			run: () => {
				this.zoom = clampTimelineZoom(this.zoom + TIMELINE_ZOOM_STEP);
			}
		},
		{
			id: 'palette-zoom-out',
			label: 'Zoom Out',
			keywords: 'timeline shrink',
			group: 'View',
			hint: formatShortcut({ key: '-', ctrlOrMeta: true }),
			icon: ZoomOut,
			run: () => {
				this.zoom = clampTimelineZoom(this.zoom - TIMELINE_ZOOM_STEP);
			}
		},
		{
			id: 'palette-zoom-reset',
			label: 'Fit to Screen',
			keywords: 'zoom reset 100 percent',
			group: 'View',
			hint: formatShortcut({ key: '0', ctrlOrMeta: true }),
			icon: Maximize2,
			run: () => {
				this.zoom = 100;
			}
		},
		// transport
		{
			id: 'palette-set-in',
			label: 'Set In Point',
			keywords: 'mark range start',
			group: 'Transport',
			hint: 'I',
			icon: ArrowRightToLine,
			run: () => {
				if (this.isSourceMonitorActive()) this.setSourceInPoint();
				else this.handleSetInPoint();
			}
		},
		{
			id: 'palette-set-out',
			label: 'Set Out Point',
			keywords: 'mark range end',
			group: 'Transport',
			hint: 'O',
			icon: ArrowLeftToLine,
			run: () => {
				if (this.isSourceMonitorActive()) this.setSourceOutPoint();
				else this.handleSetOutPoint();
			}
		},
		{
			id: 'palette-clear-in-out',
			label: 'Clear In/Out Points',
			keywords: 'remove range marks',
			group: 'Transport',
			hint: formatShortcut({ key: 'i', ctrlOrMeta: true, shift: true }),
			icon: X,
			run: () => {
				if (this.isSourceMonitorActive()) this.clearSourceInOutPoints();
				else this.handleClearInOutPoints();
			}
		},
		// tools
		...paletteToolOptions.map((tool) => ({
			id: `palette-tool-${tool.id}`,
			label: tool.label,
			keywords: 'tool',
			group: 'Tools',
			hint: tool.id === 'select' ? 'V' : tool.id === 'razor' ? 'B' : tool.id === 'hand' ? 'H' : 'T',
			icon: tool.icon,
			run: () => {
				this.activeTool = tool.id;
			}
		})),
		{
			id: 'palette-toggle-snapping',
			label: 'Toggle Snapping',
			keywords: 'magnet align snap',
			group: 'Tools',
			hint: 'S',
			icon: Magnet,
			run: () => {
				this.snappingEnabled = !this.snappingEnabled;
			}
		},
		{
			id: 'palette-toggle-ripple',
			label: 'Toggle Ripple Mode',
			keywords: 'delete ripple edit',
			group: 'Tools',
			hint: 'R',
			icon: Workflow,
			run: () => {
				this.handleRippleModeToggle(!this.rippleMode);
			}
		},
		// insert (text + stickers)
		...TEXT_PRESETS.map((preset) => ({
			id: `palette-insert-${preset.id}`,
			label: `Add ${preset.name} Text`,
			keywords: `text title insert ${preset.category}`,
			group: 'Insert',
			icon: Type,
			run: () => this.applyResource(preset)
		})),
		...SHAPE_KINDS.map((shape) => ({
			id: `palette-insert-shape-${shape.kind}`,
			label: `Add ${shape.label} Shape`,
			keywords: `shape overlay insert ${shape.kind}`,
			group: 'Insert',
			icon: Square,
			run: () => this.addShape(shape.kind)
		})),
		...STICKER_PRESETS.map((preset) => ({
			id: `palette-insert-${preset.id}`,
			label: `Add ${preset.name} Sticker`,
			keywords: `sticker symbol insert ${preset.category}`,
			group: 'Insert',
			icon: preset.sticker ? (stickerIconBySymbol[preset.sticker] ?? Star) : Star,
			run: () => this.applyResource(preset)
		})),
		// effects
		...EFFECT_PRESETS.map((preset) => ({
			id: `palette-effect-${preset.id}`,
			label: `Apply ${preset.name}`,
			keywords: `${preset.kind} effect filter transition ${preset.category}`,
			group: 'Effects',
			icon: effectIconByPresetId[preset.id] ?? Sparkles,
			run: () => this.applyResource(preset)
		})),
		// captions
		{
			id: 'palette-generate-captions',
			label: 'Generate Captions',
			keywords: 'subtitle captions transcript',
			group: 'Captions',
			icon: Captions,
			run: () => {
				this.handleGenerateCaptions({
					transcript: '',
					presetId: CAPTION_PRESETS[0]?.id ?? ''
				});
			}
		},
		{
			id: 'palette-transcribe-media',
			label: 'Transcribe Media',
			keywords: 'whisper speech to text subtitles auto captions',
			group: 'Captions',
			icon: AudioLines,
			disabled: () => this.isTranscribing,
			run: () => {
				void this.handleTranscribeMedia(CAPTION_PRESETS[0]?.id ?? '');
			}
		}
	];

	openCommandPalette() {
		this.commandPaletteOpen = true;
	}

	paletteBindings = $derived<ShortcutBinding[]>([
		{
			key: 'k',
			ctrlOrMeta: true,
			description: 'Command Palette',
			ignoreWhenTyping: true,
			onKeyDown: () => this.openCommandPalette()
		}
	]);

	// ---- derived ----
	sortedVersions = $derived([...this.versions].sort((a, b) => b.createdAt - a.createdAt));
	exportResolution = $derived(getExportResolution(this.playerAspectRatio, this.exportQuality));
	exportPresetLabel = $derived(getExportPreset(this.exportPresetId)?.label ?? null);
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
	captionSegments = $derived.by(() =>
		this.tracks
			.filter((track) => track.type === 'subtitle')
			.flatMap((track) => track.clips.filter((clip) => clip.caption))
			.sort((a, b) => a.startTime - b.startTime)
			.map((clip) => ({ text: clip.name, startTime: clip.startTime, duration: clip.duration }))
	);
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
	matchSources = $derived(
		this.tracks
			.flatMap((track) => track.clips)
			.filter((clip) => clip.id !== this.selectedClipId && Boolean(clip.assetId))
			.map((clip) => ({ id: clip.id, name: clip.name }))
	);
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
	sourceAsset = $derived(this.mediaAssets.find((asset) => asset.id === this.sourceAssetId) ?? null);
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
	usedAssetIds = $derived(
		this.tracks
			.flatMap((track) => track.clips)
			.reduce<string[]>((assetIds, clip) => {
				if (!clip.assetId || assetIds.includes(clip.assetId)) return assetIds;
				return [...assetIds, clip.assetId];
			}, [])
	);
	paletteVersionCommands = $derived<PaletteCommand[]>(
		this.sortedVersions.slice(0, 5).map((version) => ({
			id: `palette-version-${version.id}`,
			label: version.document.name,
			keywords: 'restore snapshot version',
			group: 'Versions',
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

	// ---- methods ----

	toggleSidebar() {
		this.sidebarOpen = !this.sidebarOpen;
	}

	requestTimelineCommand(command: TimelineCommandRequest['command']) {
		this.commandRequest = { id: this.createEntityId('timeline-command'), command };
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
		const clipId = this.createEntityId('clip');
		const clip: Clip = {
			id: clipId,
			name,
			startTime: roundToFrame(startTime),
			duration,
			assetId,
			sourceInstanceId: clipId,
			sourceDuration,
			textStyle,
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
	}

	applyResource(resource: EditorResource) {
		if (resource.kind === 'text' && resource.textStyle) {
			this.addTimelineClip(
				resource.name,
				DEFAULT_ASSET_DURATION,
				undefined,
				this.currentTime,
				undefined,
				'video',
				resource.textStyle,
				undefined,
				undefined,
				true,
				resource.name,
				resource.textAnimation
			);
			return;
		}
		if (resource.kind === 'stickers' && resource.sticker) {
			this.addTimelineClip(
				resource.name,
				DEFAULT_ASSET_DURATION,
				undefined,
				this.currentTime,
				undefined,
				'video',
				undefined,
				resource.sticker,
				undefined,
				true,
				resource.name
			);
			return;
		}
		if (!this.selectedClipId) {
			this.projectNotice = 'Select an unlocked clip before applying an effect';
			return;
		}
		this.effectRequest = { id: this.createEntityId('effect-request'), presetId: resource.id };
	}

	// an unlocked subtitle track without captions is free for titles
	findTitleTrack() {
		return this.tracks.find(
			(track) => track.type === 'subtitle' && !track.clips.some((clip) => clip.caption)
		);
	}

	// overlay title: starts at the playhead, above the picture, three seconds long
	addTitle(title = 'Your text here') {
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
			track?.name ?? 'Title'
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
			track?.name ?? 'Title',
			undefined,
			createShapeStyle(kind)
		);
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
			preset.name,
			DEFAULT_ASSET_DURATION,
			undefined,
			this.currentTime,
			undefined,
			'video',
			preset.textStyle,
			undefined,
			undefined,
			true,
			preset.name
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

	insertCaptionSegments(segments: CaptionSegment[], preset: CaptionPreset) {
		const clips = buildCaptionClips(segments, preset, (prefix) => this.createEntityId(prefix));
		this.clipInsertRequest = {
			id: this.createEntityId('clip-insert'),
			clips,
			trackType: 'subtitle',
			createTrack: true,
			trackName: 'Captions'
		};
		this.projectNotice = `Captions added (${clips.length} segments)`;
	}

	handleCaptionSegmentsChange(segments: CaptionSegment[]) {
		const captionTracks = this.tracks.filter((track) => track.type === 'subtitle');
		if (captionTracks.length === 0) {
			this.insertCaptionSegments(segments, CAPTION_PRESETS[0]);
			return;
		}
		const existingCaptions = captionTracks.flatMap((track) =>
			track.clips.filter((clip) => clip.caption)
		);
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
		this.tracks = this.tracks.map((track) =>
			track.type === 'subtitle'
				? {
						...track,
						clips: [
							...track.clips.filter((clip) => !captionIds.has(clip.id)),
							...nextCaptions
						].sort((a, b) => a.startTime - b.startTime)
					}
				: track
		);
		this.isSaved = false;
		this.autoSaveBlocked = false;
	}

	// text-based editing: cut the ranges the user deleted from the transcript out
	// of the video clip, ripple the track and keep the caption track in sync
	applyTranscriptCut(ranges: { start: number; end: number }[]) {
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
		if (!first) return;
		const covered = merged.every((range) =>
			mediaClips.some(
				(clip) =>
					clip.startTime <= range.start + 1e-4 && clip.startTime + clip.duration >= range.end - 1e-4
			)
		);
		if (!covered) {
			this.projectNotice = 'No clip under the deleted words';
			return;
		}
		let segments = this.captionSegments;
		for (const range of merged) segments = cutCaptionRange(segments, range.start, range.end);
		this.trackCutRequest = {
			id: this.createEntityId('track-cut'),
			ranges: merged,
			segments
		};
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
							...(clip.visualTransform ?? { x: 50, y, scale: 1, rotation: 0, blendMode: 'normal' }),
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

	silenceThresholdDb = $state(DEFAULT_SILENCE_OPTIONS.thresholdDb);
	silenceMinDuration = $state(DEFAULT_SILENCE_OPTIONS.minDuration);
	isDetectingSilence = $state(false);

	// silence cut: scan the selected clip's audio and cut the quiet stretches
	async applySilenceCut() {
		const clip = this.selectedClip;
		if (!clip || this.isDetectingSilence) return;
		if (clip.caption) {
			this.projectNotice = 'Select a video or audio clip to cut silence';
			return;
		}
		const asset = this.mediaAssets.find((item) => item.id === clip.assetId);
		if (!asset?.src) {
			this.projectNotice = 'This clip has no audio to scan';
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
			this.projectNotice = error instanceof Error ? error.message : 'Could not read the clip audio';
			this.isDetectingSilence = false;
			return;
		}
		this.isDetectingSilence = false;
		const cutRanges = getClipSilenceCutRanges(ranges, clip);
		if (cutRanges.length === 0) {
			this.projectNotice = 'No silence found with these settings';
			return;
		}
		let segments = this.captionSegments;
		let saved = 0;
		for (const range of cutRanges) {
			segments = cutCaptionRange(segments, range.start, range.end);
			saved += range.end - range.start;
		}
		this.trackCutRequest = {
			id: this.createEntityId('track-cut'),
			ranges: cutRanges,
			segments
		};
		this.projectNotice = `Cut ${cutRanges.length} silent range${
			cutRanges.length === 1 ? '' : 's'
		}, saved ${saved.toFixed(2)}s`;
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
			this.projectNotice = 'Paste a transcript before generating captions';
			return;
		}
		const preset = getCaptionPreset(payload.presetId);
		if (!preset) {
			this.projectNotice = 'Caption style is not supported';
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
			this.projectNotice = 'Transcript is empty';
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

	async handleTranscribeMedia(presetId: string) {
		if (this.isTranscribing) return;
		const preset = getCaptionPreset(presetId);
		if (!preset) {
			this.projectNotice = 'Caption style is not supported';
			return;
		}
		const sourceWindow = this.findCaptionSourceWindow();
		if (!sourceWindow) {
			this.projectNotice = 'Select a media clip or position the playhead over one to transcribe';
			return;
		}
		const media = await this.resolveAssetBlob(sourceWindow.assetId);
		if (!media) {
			this.projectNotice = 'Media for this clip is no longer available';
			return;
		}
		this.isTranscribing = true;
		this.transcribeProgress = 0;
		this.transcribeFileName = null;
		this.transcribeError = null;
		const processingCue = sound.processing();
		try {
			this.projectNotice = 'Transcribing media, this may take a moment';
			const segments = await transcribeMedia(
				{ assetId: sourceWindow.assetId, name: sourceWindow.name, media },
				{
					onProgress: (progress, fileName) => {
						this.transcribeProgress = Math.max(0, Math.min(100, Math.round(progress)));
						this.transcribeFileName = fileName;
					}
				}
			);
			if (segments.length === 0) {
				this.projectNotice = 'No speech detected in this clip';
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
			this.insertCaptionSegments(offsetSegments, preset);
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
			this.projectNotice = 'Media is no longer available';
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
				return;
			}
		}
		this.clipInsertRequest = this.buildAssetClipRequest(asset, startTime, trackId, createTrack);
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
		if (request) this.clipInsertRequest = request;
	}

	// ---- mixer ----

	toggleMixer() {
		this.mixerOpen = !this.mixerOpen;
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
			this.projectNotice = 'Media file could not be relinked';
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

	applyExportPreset(id: string) {
		const preset = getExportPreset(id);
		if (!preset) return;
		const quality = EXPORT_QUALITIES.find((q) => q.id === preset.qualityId);
		if (!quality) return;
		this.applyProjectAspectRatio(preset.aspectRatio);
		this.exportQuality = quality;
		this.exportPresetId = preset.id;
		try {
			localStorage.setItem('viko:export-quality', quality.id);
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
			aspectRatio: { width: this.playerAspectRatio.width, height: this.playerAspectRatio.height },
			aspectRatioMode: this.aspectRatioMode,
			captionBurnIn: this.captionBurnIn,
			captionKaraoke: this.captionKaraoke,
			captionHighlightColor: this.captionHighlightColor,
			frameRate: this.frameRate,
			exportQualityId: this.exportQuality.id,
			exportPresetId: this.exportPresetId,
			updatedAt: Date.now()
		};
	}

	// ---- export/capture/match ----

	async handleExportVideo() {
		if (this.timelineContentEnd <= 0) {
			this.projectNotice = 'Timeline is empty - add clips to export';
			return;
		}
		// export uses the saved project document, so save first instead of making
		// the user find out why the button is disabled
		if (!this.isSaved) {
			await this.saveProject();
			if (!this.isSaved) {
				this.projectNotice = 'Save the project before exporting';
				return;
			}
		}
		await this.mediaRestorePromise;
		const startTime = this.inOutPoints.in ?? 0;
		const endTime = this.inOutPoints.out ?? this.timelineContentEnd;
		if (endTime <= startTime) {
			this.projectNotice = 'Out point must be after in point';
			return;
		}
		this.exportQueue = [
			...this.exportQueue,
			{
				document: createProjectSnapshot(this.createProjectDocument()),
				karaoke: this.captionKaraoke && this.captionBurnIn ? this.getKaraokeCaptionStyle() : null,
				quality: { ...this.exportQuality },
				resolution: { ...this.exportResolution },
				startTime,
				endTime
			}
		];
		if (this.isExporting) this.projectNotice = `Export queued (${this.exportQueue.length} waiting)`;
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

	cancelExport() {
		if (!this.isExporting) return;
		this.exportCancelling = true;
		this.exportQueue = [];
		this.projectNotice = 'Cancelling export...';
		this.exportAbortController?.abort();
	}

	dismissMemoryWarning() {
		this.memoryWarning = null;
		this.memoryWarningDismissed = true;
	}

	private async runExportJob(job: ExportJob) {
		const { exportVideo } = await import('$lib/export');
		const controller = new AbortController();
		this.exportAbortController = controller;
		this.exportSamples = [];
		this.exportEtaSeconds = null;
		this.exportCancelling = false;
		let lastAutosaveAt = performance.now();
		const blob = await exportVideo({
			tracks: job.document.tracks,
			mediaAssets: job.document.mediaAssets,
			quality: { ...job.quality, ...job.resolution },
			duration: Math.max(
				...job.document.tracks.flatMap((track) =>
					track.clips.map((clip) => clip.startTime + clip.duration)
				),
				0
			),
			startTime: job.startTime,
			endTime: job.endTime,
			burnInCaptions: job.document.captionBurnIn !== false,
			karaoke: job.karaoke,
			signal: controller.signal,
			onProgress: (progress: ExportProgress) => {
				this.exportProgress = progress;
				this.updateExportEta(progress);
				// keep a recovery snapshot fresh during a long export, so a tab
				// reload or crash never loses edits made while it was running
				if (!this.isSaved && performance.now() - lastAutosaveAt > 10_000) {
					lastAutosaveAt = performance.now();
					this.saveAutosaveSnapshot();
				}
			}
		});
		if (controller.signal.aborted) {
			throw new DOMException('Export cancelled', 'AbortError');
		}
		if (!blob) throw new Error('The encoder stopped before it produced a video');
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = `${job.document.name.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'project'}-${job.quality.label}-${job.resolution.width}x${job.resolution.height}.mp4`;
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 60_000);
		const mutedRampAudio = job.document.tracks.some((track) =>
			track.clips.some(
				(clip) =>
					clip.reversed === true &&
					clip.keyframes?.some((keyframe) => keyframe.property === 'speed')
			)
		);
		this.projectNotice = `Exported as ${job.quality.label} (${job.resolution.width}x${job.resolution.height})`;
		if (mutedRampAudio) {
			this.projectNotice = `Exported as ${job.quality.label} (${job.resolution.width}x${job.resolution.height}) - reversed speed-ramp audio was muted`;
		}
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
		this.exportSamples = [];
	}

	private async processExportQueue() {
		if (this.isExporting) return;
		this.isExporting = true;
		try {
			while (this.exportQueue.length > 0) {
				const [job, ...remainingJobs] = this.exportQueue;
				if (!job) break;
				this.exportQueue = remainingJobs;
				this.resetExportState();
				try {
					await this.runExportJob(job);
				} catch (error) {
					if (isAbortError(error)) {
						this.projectNotice = 'Export cancelled';
						this.exportQueue = [];
						break;
					}
					this.exportError = {
						message: describeExportError(error),
						retry: async () => {
							await this.runExportJobWithState(job);
						}
					};
					this.exportProgress = null;
					this.exportQueue = [];
					sound.error();
					break;
				}
			}
		} finally {
			// always release the progress panel so the editor never stays in "exporting"
			this.resetExportState();
			this.isExporting = false;
		}
	}

	// runs one job while the request is in flight, so Retry shows the same panel
	// and a second press cannot start two encoders at once
	private async runExportJobWithState(job: ExportJob) {
		if (this.isExporting) return;
		this.isExporting = true;
		this.resetExportState();
		try {
			await this.runExportJob(job);
			this.exportError = null;
		} catch (error) {
			if (isAbortError(error)) {
				this.projectNotice = 'Export cancelled';
				return;
			}
			this.exportError = {
				message: describeExportError(error),
				retry: async () => {
					await this.runExportJobWithState(job);
				}
			};
			this.exportProgress = null;
			sound.error();
		} finally {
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
				this.projectNotice = 'Auto-levels applied';
				sound.complete();
			} finally {
				renderer.dispose();
			}
		} catch {
			this.projectNotice = 'Auto-levels failed';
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
			this.projectNotice = 'Both clips need media to match color';
			return;
		}
		if (reference.id === target.id) return;
		this.matchingClipId = target.id;
		try {
			await this.mediaRestorePromise;
			const renderer = createFrameRenderer(this.tracks, this.mediaAssets);
			try {
				const canvas = document.createElement('canvas');
				const safeAspect =
					this.playerAspectRatio.width > 0 && this.playerAspectRatio.height > 0
						? this.playerAspectRatio
						: { width: 16, height: 9 };
				canvas.width = 256;
				canvas.height = Math.max(2, Math.round((256 * safeAspect.height) / safeAspect.width));
				const context = canvas.getContext('2d', { willReadFrequently: true });
				if (!context) return;
				const targetTime = Math.min(
					target.startTime + target.duration - 1 / FRAME_RATE,
					Math.max(target.startTime, this.currentTime)
				);
				const referenceTime = reference.startTime + reference.duration / 2;
				await renderer.render(canvas, targetTime);
				const targetStats = computeBandStats(
					context.getImageData(0, 0, canvas.width, canvas.height)
				);
				await renderer.render(canvas, referenceTime);
				const referenceStats = computeBandStats(
					context.getImageData(0, 0, canvas.width, canvas.height)
				);
				const match = computeGradeMatch(targetStats, referenceStats);
				this.handleClipPropertyChange(target.id, (c) => {
					const grade = c.colorGrade ?? cloneColorGrade(DEFAULT_COLOR_GRADE);
					return {
						...c,
						colorGrade: {
							...grade,
							shadows: { ...match.shadows },
							midtones: { ...match.midtones },
							highlights: { ...match.highlights },
							curves: { ...grade.curves, master: match.masterCurve }
						}
					};
				});
				this.projectNotice = `Color matched to "${reference.name}"`;
				sound.complete();
			} finally {
				renderer.dispose();
			}
		} catch {
			this.projectNotice = 'Color match failed';
			sound.error();
		} finally {
			this.matchingClipId = null;
		}
	}

	async handleCaptureFrame(format: 'png' | 'jpeg') {
		if (this.isCapturingFrame || this.isExporting) return;
		if (this.timelineContentEnd <= 0) {
			this.projectNotice = 'Timeline is empty - nothing to capture';
			return;
		}
		this.isCapturingFrame = true;
		try {
			const blob = await exportFrame({
				tracks: this.tracks,
				mediaAssets: this.mediaAssets,
				time: Math.min(this.currentTime, this.timelineContentEnd),
				resolution: this.exportResolution,
				format
			});
			if (!blob) {
				this.projectNotice = 'Frame could not be captured';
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
			this.projectNotice = 'Frame could not be captured';
			sound.error();
		} finally {
			this.isCapturingFrame = false;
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
			this.projectNotice = isFirstSave ? 'Project saved - auto-save enabled' : 'Project saved';
			sound.success();
		} catch {
			this.autoSaveBlocked = true;
			this.projectNotice = 'Project could not be saved';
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
			this.projectNotice = 'Project file exported';
		} catch {
			this.projectNotice = 'Project file could not be exported';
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
		this.inOutPoints = { in: null, out: null };
		this.currentTime = 0;
		this.isPlaying = false;
		this.selectedClipId = null;
		this.playerAspectRatio = isValidAspectRatio(document.aspectRatio)
			? { width: document.aspectRatio.width, height: document.aspectRatio.height }
			: { width: 16, height: 9 };
		this.aspectRatioMode = document.aspectRatioMode ?? '16:9';
		this.exportPresetId = getExportPreset(document.exportPresetId) ? (document.exportPresetId ?? null) : null;
		this.captionBurnIn = document.captionBurnIn !== false;
		this.captionKaraoke = document.captionKaraoke === true;
		this.captionHighlightColor =
			document.captionHighlightColor ?? DEFAULT_KARAOKE_STYLE.highlightColor;
		this.frameRate = document.frameRate ?? DEFAULT_FRAME_RATE;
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
			this.projectNotice = 'This project file is damaged and cannot be opened';
			return;
		}
		const version = readProjectFileVersion(raw);
		if (version === null) {
			this.projectNotice = 'This is not a viko project file';
			return;
		}
		if (version > PROJECT_VERSION) {
			this.projectNotice = `This project needs a newer viko (file version ${version}). Update viko to open it.`;
			return;
		}
		try {
			const parsed = parseProjectDocument(raw);
			if (!parsed) {
				this.projectNotice = 'This project file is damaged and cannot be opened';
				return;
			}
			this.applyProjectDocument(parsed);
			this.projectNotice = 'Project opened';
		} catch {
			this.projectNotice = 'This project file is damaged and cannot be opened';
		}
	}


	// ---- start panel ----

	// the start panel imports through the same path as the media bin, so a sample
	// clip and a hand-picked file behave the same way afterwards
	async importStartPanelFiles(files: File[]) {
		if (files.length === 0) return;
		const result = importMediaFiles(files, this.mediaAssets);
		if (result.accepted.length === 0) {
			this.projectNotice = result.rejected[0]?.reason ?? 'Media could not be imported';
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
		this.projectLoadSequence += 1;
		this.projectName = template.name;
		this.rememberProjectName(template.name);
		this.markers = [];
		this.inOutPoints = { in: null, out: null };
		this.currentTime = 0;
		this.isPlaying = false;
		this.selectedClipId = null;
		this.exportPresetId = null;
		this.frameRate = DEFAULT_FRAME_RATE;
		setProjectFrameRate(DEFAULT_FRAME_RATE);
		// set the ratio here: applyProjectAspectRatio returns early when nothing changed
		this.playerAspectRatio = { ...template.ratio };
		this.aspectRatioMode = template.ratioLabel;
		this.tracks = template.tracks.map((track, index) => ({
			id: this.createEntityId('track'),
			name: track.name,
			type: track.type,
			color: TRACK_COLOR_SEQUENCE[index % TRACK_COLOR_SEQUENCE.length],
			clips: [],
			muted: false,
			locked: false,
			volume: 1,
			pan: 0
		}));
		this.templateId = id;
		this.startPanelOpen = false;
		this.historyEpoch += 1;
		this.isSaved = false;
		this.autoSaveBlocked = false;
		this.projectNotice = `${template.name} template ready`;
	}

	createNewProject() {
		sound.open();
		this.projectLoadSequence += 1;
		this.projectName = 'Untitled Project';
		this.tracks = [];
		// imported media is kept: only the timeline is reset, so a new project
		// never silently throws away the media bin
		this.markers = [];
		this.inOutPoints = { in: null, out: null };
		this.currentTime = 0;
		this.isPlaying = false;
		this.selectedClipId = null;
		this.playerAspectRatio = { width: 16, height: 9 };
		this.aspectRatioMode = '16:9';
		this.exportPresetId = null;
		this.captionBurnIn = true;
		this.captionKaraoke = false;
		this.captionHighlightColor = DEFAULT_KARAOKE_STYLE.highlightColor;
		this.frameRate = DEFAULT_FRAME_RATE;
		this.exportQuality = DEFAULT_EXPORT_QUALITY;
		setProjectFrameRate(DEFAULT_FRAME_RATE);
		this.historyEpoch += 1;
		this.isSaved = false;
		this.autoSaveBlocked = false;
		this.newProjectDialogOpen = false;
		this.projectNotice = 'New project created - media kept';
	}

	applyProjectFrameRate(fps: number) {
		if (fps === this.frameRate) return;
		this.frameRate = fps;
		setProjectFrameRate(fps);
		this.isSaved = false;
		this.autoSaveBlocked = false;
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
			this.projectNotice = 'Project could not be restored';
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
		this.projectNotice = 'Restoring version...';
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
			this.projectNotice = 'Project version restored';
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
			updater: (clip) => ({ ...clip, reversed: !(clip.reversed === true) })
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
				this.projectNotice = 'Auto reframe found no motion';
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
				})
			};
			sound.success();
			this.projectNotice = 'Auto reframe applied';
		} catch {
			sound.error();
			this.projectNotice = 'Auto reframe failed';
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
				this.projectNotice = 'Mask follow found no motion';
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
				})
			};
			sound.success();
			this.projectNotice = 'Mask follow applied';
		} catch {
			sound.error();
			this.projectNotice = 'Mask follow failed';
		} finally {
			if (this.maskFollowClipId === clipId) {
				this.maskFollowClipId = null;
				this.maskFollowProgress = null;
			}
		}
	}

	async handleNormalizeAudio(clipId: string) {
		const clip = this.tracks
			.flatMap((track) => track.clips)
			.find((candidate) => candidate.id === clipId);
		const asset = clip?.assetId
			? this.mediaAssets.find((candidate) => candidate.id === clip?.assetId)
			: null;
		if (!clip || !asset) return;
		this.normalizing = true;
		try {
			const volume = await normalizeClipAudio(clip, asset);
			if (volume === null) {
				sound.error();
				return;
			}
			sound.success();
			this.clipPropertyChangeRequest = {
				id: this.createEntityId('clip-normalize'),
				clipId,
				updater: (currentClip) => ({ ...currentClip, volume })
			};
		} finally {
			this.normalizing = false;
		}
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
		this.projectNotice = 'Linked clips unlinked';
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

	handleEffectIntensity(clipId: string, effectId: string, intensity: number) {
		this.handleClipPropertyChange(clipId, (clip) => ({
			...clip,
			effects: clip.effects?.map((effect) =>
				effect.id === effectId
					? { ...effect, intensity: Math.min(100, Math.max(0, intensity)) }
					: effect
			)
		}));
	}

	handleRemoveEffect(clipId: string, effectId: string) {
		this.handleClipPropertyChange(clipId, (clip) => ({
			...clip,
			effects: clip.effects?.filter((effect) => effect.id !== effectId)
		}));
	}

	handleRemoveKeyframesAtTime(clipId: string, time: number) {
		this.handleClipPropertyChange(clipId, (clip) => removeClipKeyframesAtTime(clip, time));
	}

	handleUpdateKeyframe(
		clipId: string,
		keyframeId: string,
		update: { time?: number; value?: number; easing?: KeyframeEasing }
	) {
		this.handleClipPropertyChange(clipId, (clip) => {
			const keyframes = clip.keyframes?.map((keyframe) => {
				if (keyframe.id !== keyframeId || keyframe.property === 'speed') return keyframe;
				const easing = update.easing ?? keyframe.easing;
				return {
					...keyframe,
					time: Math.min(
						clip.duration,
						Math.max(0, roundToFrame(update.time ?? keyframe.time))
					),
					value: clampKeyframeValue(keyframe.property, update.value ?? keyframe.value),
					easing,
					bezier:
						easing === 'bezier' ? (keyframe.bezier ?? DEFAULT_BEZIER_POINTS) : undefined
				};
			});
			if (!keyframes) return clip;
			keyframes.sort((left, right) => left.time - right.time || left.property.localeCompare(right.property));
			return { ...clip, keyframes };
		});
	}

	handleSpeedRampChange(clipId: string, points: SpeedRampPoint[]) {
		const sourceClip = this.tracks.flatMap((track) => track.clips).find((clip) => clip.id === clipId);
		if (!sourceClip || sourceClip.sequence) return;
		const linkedIds = getLinkedClipIds(this.tracks, clipId);
		const updated = deriveSpeedRampClip(sourceClip, points);
		const delta = updated.duration - sourceClip.duration;
		const oldEnd = sourceClip.startTime + sourceClip.duration;
		const targetTrackId = this.tracks.find((track) =>
			track.clips.some((clip) => clip.id === clipId)
		)?.id;
		const linkedUpdates = new Map<string, Clip>();
		for (const linkedId of linkedIds) {
			const partner = this.tracks.flatMap((track) => track.clips).find((clip) => clip.id === linkedId);
			if (!partner) continue;
			const partnerPoints = points.map((point) => ({
				...point,
				time:
					(sourceClip.duration > 0 ? point.time / sourceClip.duration : 0) *
					partner.duration
			}));
			const partnerUpdated = deriveSpeedRampClip(partner, partnerPoints);
			linkedUpdates.set(linkedId, { ...partnerUpdated, duration: updated.duration });
		}

		this.tracks = this.tracks.map((track) => {
			const isTargetTrack = track.id === targetTrackId;
			let shifted = false;
			const clips = track.clips.map((clip) => {
				if (clip.id === clipId) {
					shifted = true;
					return updated;
				}
				const linkedUpdate = linkedUpdates.get(clip.id);
				if (linkedUpdate) {
					shifted = true;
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
						clips[index] = {
							...clip,
							startTime: Math.max(0, roundToFrame(clip.startTime + delta))
						};
					}
				}
			}
			return { ...track, clips };
		});
		this.isSaved = false;
		this.autoSaveBlocked = false;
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
				quality: 0.8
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
			this.projectNotice = 'Recovered unsaved project';
		} catch {
			this.projectNotice = 'Could not recover the unsaved project';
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
					'Memory is almost full. Save the project, then reload the page before you continue editing.';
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
		if ((e.metaKey || e.ctrlKey) && e.key === 's') {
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
		this.propertiesPanelOpen = false;
	}

	// ---- lifecycle ----

	init() {
		this.lastProjectName = this.loadLastProjectName();

		onMount(async () => {
			const loadSequence = this.projectLoadSequence + 1;
			this.projectLoadSequence = loadSequence;
			const [storedProject, autosave] = await Promise.all([
				loadProject().catch(() => null),
				loadLatestAutosave().catch(() => null)
			]);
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
			window.addEventListener('beforeunload', this.handleBeforeUnload);
			window.addEventListener('pagehide', this.handlePageHide);
			document.addEventListener('visibilitychange', this.handleVisibilityChange);
			window.addEventListener('keydown', this.handleGlobalKeydown);
			window.addEventListener('mousedown', this.handleGlobalMouseDown);
			return () => {
				window.removeEventListener('beforeunload', this.handleBeforeUnload);
				window.removeEventListener('pagehide', this.handlePageHide);
				document.removeEventListener('visibilitychange', this.handleVisibilityChange);
				window.removeEventListener('keydown', this.handleGlobalKeydown);
				window.removeEventListener('mousedown', this.handleGlobalMouseDown);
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
		});

		onDestroy(() => {
			window.clearInterval(memoryTimer);
			if (this.propertyChangeFrame !== null) cancelAnimationFrame(this.propertyChangeFrame);
			this.propertyChangeFrame = null;
			this.pendingPropertyChange = null;
		});
	}

	// re-export for template convenience
	readonly PROJECT_RESOLUTIONS = PROJECT_RESOLUTIONS;
	readonly FRAME_RATE_OPTIONS = FRAME_RATE_OPTIONS;
	readonly EXPORT_QUALITIES = EXPORT_QUALITIES;
	readonly CAPTION_PRESETS = CAPTION_PRESETS;
}
