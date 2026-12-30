<script lang="ts">
	import type { IconName } from '$lib/icons/Icon.svelte';
	import Icon from '$lib/icons/Icon.svelte';
	import { onDestroy, onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Tooltip from '$lib/components/ui/tooltip';
	import * as Select from '$lib/components/ui/select';
	import { Textarea } from '$lib/components/ui/textarea';
	import { Progress } from '$lib/components/ui/progress';
	import ContextHelp from './ContextHelp.svelte';
	import type { HelpTopicId } from '$lib/editor/help';
	import { nextStep } from '$lib/editor/next-step.svelte';
	import { EFFECT_DRAG_MIME, TRANSITION_DRAG_MIME } from '$lib/effects';
	import {
		createCustomEffectSnapshot,
		customEffectCssFilter,
		serializeCustomEffects,
		type CreateCustomEffectResult,
		type CustomEffectImportOutcome,
		type CustomEffectInput,
		type CustomEffectPreset
	} from '$lib/effects/custom-effects';
	import CustomEffectDialog from './CustomEffectDialog.svelte';
	import UnusedMediaDialog from './dialogs/UnusedMediaDialog.svelte';
	import { findUnusedMediaAssets } from '$lib/editor/unused-media';
	import {
		MEDIA_FILTER_KINDS,
		countMediaAssets,
		filterMediaAssets,
		type MediaFilterKind
	} from '$lib/editor/media-filter';
	import {
		captureVideoThumbnail,
		filterByQuery,
		filterResourcesByQuery,
		formatAssetDuration,
		formatAssetSize,
		importMediaFiles,
		inspectMediaAsset,
		MEDIA_FILE_ACCEPT,
		SIDEBAR_ASSET_MIME,
		SIDEBAR_RESOURCE_MIME,
		type EditorResource,
		type MediaAsset,
		type MediaFolder,
		type MediaImportProgress,
		type SidebarTab
	} from '$lib/editor/sidebar';
	import type { CaptionGeneratePayload, CaptionPreset } from '$lib/editor/captions';
	import {
		formatCommentTime,
		MAX_COMMENT_AUTHOR_LENGTH,
		MAX_COMMENT_TEXT_LENGTH,
		sortComments,
		type ProjectComment
	} from '$lib/editor/comments';
	import {
		TRANSCRIPTION_LANGUAGE_OPTIONS,
		TRANSCRIPTION_MODEL_OPTIONS,
		isTranscriptionLanguageId,
		isTranscriptionModelId,
		type TranscriptionLanguageId,
		type TranscriptionModelId
	} from '$lib/transcription/options';
	import { getSticker, getStickerSvg } from '$lib/editor/stickers';
	import { LOWER_THIRD_PRESETS, type LowerThirdPresetId } from '$lib/editor/lower-third';
	import { transcodeToProxy, isProxyInputTooLarge } from '$lib/media/proxy';
	import { supportsSystemAudio } from '$lib/editor/screen-record';
	import { sound } from '$lib/sound';
	import { cn } from '$lib/utils';
	import { i18n, t } from '$lib/i18n/index.svelte';
	import type { LibraryProject } from '$lib/db/library';
	import type { MessageKey } from '$lib/i18n/en';

	type Props = {
		open?: boolean;
		mediaAssets?: MediaAsset[];
		mediaFolders?: MediaFolder[];
		usedAssetIds?: string[];
		resources?: EditorResource[];
		captionPresets?: CaptionPreset[];
		customEffects?: CustomEffectPreset[];
		onApplyCustomEffect?: (presetId: string) => void;
		onSaveCustomEffect?: (
			id: string | null,
			input: CustomEffectInput
		) => CreateCustomEffectResult;
		onDeleteCustomEffect?: (id: string) => void;
		onImportCustomEffects?: (raw: string) => CustomEffectImportOutcome;
		onToggle?: () => void;
		onMediaAssetsChange?: (assets: MediaAsset[]) => void;
		onDeleteUnusedMedia?: (assetIds: string[]) => Promise<void> | void;
		onImportProgress?: (progress: MediaImportProgress | null) => void;
		onMediaFoldersChange?: (folders: MediaFolder[]) => void;
		onResourceApply?: (resource: EditorResource) => void;
		onAddLowerThird?: (presetId: LowerThirdPresetId) => void;
		onAssetApply?: (asset: MediaAsset) => void;
		onAssetSelect?: (assetId: string | null) => void;
		onCreateText?: () => void;
		onGenerateCaptions?: (payload: CaptionGeneratePayload) => void;
		onTranscribeMedia?: (presetId: string) => void;
		onTranscribeLanguageChange?: (language: TranscriptionLanguageId) => void;
		onTranscribeModelChange?: (model: TranscriptionModelId) => void;
		onRelinkAsset?: (assetId: string) => void;
		onVoiceoverRecord?: () => void;
		onCameraRecord?: () => void;
		onScreenRecord?: () => void;
		screenIncludeSystemAudio?: boolean;
		transcribing?: boolean;
		transcribeProgress?: number;
		transcribeFileName?: string | null;
		transcribeError?: string | null;
		transcribeLanguage?: TranscriptionLanguageId;
		transcribeModel?: TranscriptionModelId;
		onDestructiveAction?: () => void;
		projects?: LibraryProject[];
		comments?: ProjectComment[];
		currentTime?: number;
		onAddComment?: (text: string, author: string) => boolean;
		onUpdateComment?: (id: string, text: string, author: string) => boolean;
		onRemoveComment?: (id: string) => void;
		onJumpToComment?: (id: string) => void;
		activeProjectId?: string | null;
		projectsBusy?: boolean;
		projectsReady?: boolean;
		onSaveActiveProject?: () => void;
		onSaveTemplate?: () => void;
		onOpenLibraryProject?: (id: string) => void;
		onDuplicateLibraryProject?: (id: string) => void;
		onRenameLibraryProject?: (id: string, name: string) => void;
		onDeleteLibraryProject?: (id: string) => void;
		onNewProject?: () => void;
	};

	let {
		open = $bindable(true),
		mediaAssets = $bindable([] as MediaAsset[]),
		mediaFolders = $bindable([] as MediaFolder[]),
		usedAssetIds = [],
		resources = [],
		captionPresets = [],
		customEffects = [],
		onApplyCustomEffect = () => {},
		onSaveCustomEffect = () => ({ ok: false, error: 'name-required' }),
		onDeleteCustomEffect = () => {},
		onImportCustomEffects = () => ({ ok: true, added: 0 }),
		onToggle = () => {},
		onMediaAssetsChange = () => {},
		onDeleteUnusedMedia = async () => {},
		onImportProgress = () => {},
		onMediaFoldersChange = () => {},
		onResourceApply = () => {},
		onAddLowerThird = () => {},
		onAssetApply = () => {},
		onAssetSelect = () => {},
		onCreateText = () => {},
		onGenerateCaptions = () => {},
		onTranscribeMedia = () => {},
		onTranscribeLanguageChange = () => {},
		onTranscribeModelChange = () => {},
		onRelinkAsset = () => {},
		onVoiceoverRecord = () => {},
		onCameraRecord = () => {},
		onScreenRecord = () => {},
		screenIncludeSystemAudio = $bindable(true),
		onDestructiveAction = () => {},
		projects = [],
		comments = [],
		currentTime = 0,
		onAddComment = () => true,
		onUpdateComment = () => true,
		onRemoveComment = () => {},
		onJumpToComment = () => {},
		activeProjectId = null,
		projectsBusy = false,
		projectsReady = true,
		onSaveActiveProject = () => {},
		onSaveTemplate = () => {},
		onOpenLibraryProject = () => {},
		onDuplicateLibraryProject = () => {},
		onRenameLibraryProject = () => {},
		onDeleteLibraryProject = () => {},
		onNewProject = () => {},
		transcribing = false,
		transcribeProgress = 0,
		transcribeFileName = null,
		transcribeError = null,
		transcribeLanguage = 'auto',
		transcribeModel = 'Xenova/whisper-tiny'
	}: Props = $props();

	let activeTab = $state<SidebarTab>('media');
	let searchQuery = $state('');
	let mediaFilter = $state<MediaFilterKind>('all');
	let resourceCategory = $state<MessageKey>('all');
	let selectedAssetId = $state<string | null>(null);
	let selectedFolderId = $state<string | null>(null);
	let expandedFolderIds = $state<string[]>([]);
	let hoveredAssetId = $state<string | null>(null);
	let draggingAssetId = $state<string | null>(null);
	let dragOverFolderId = $state<string | null>(null);
	let dragOverRoot = $state(false);
	let renamingAssetId = $state<string | null>(null);
	let renamingFolderId = $state<string | null>(null);
	let renameValue = $state('');
	let renameInputEl = $state<HTMLInputElement | null>(null);
	let playingAssetId = $state<string | null>(null);
	let previewAudio = $state<HTMLAudioElement | null>(null);
	let fileInput = $state<HTMLInputElement | null>(null);
	let isDraggingFiles = $state(false);
	let importError = $state<string | null>(null);
	let captionTranscript = $state('');
	let captionPresetId = $state('');
	let captionError = $state<string | null>(null);
	let ownedAssetIds: string[] = [];
	let isDestroyed = false;
	type ProxyState = { status: 'running' | 'error'; progress: number };
	let proxyStates = $state<Record<string, ProxyState>>({});
	let renamingProjectId = $state<string | null>(null);
	let projectRenameValue = $state('');
	let projectRenameInputEl = $state<HTMLInputElement | null>(null);
	let pendingDeleteProjectId = $state<string | null>(null);
	let newCommentText = $state('');
	let newCommentAuthor = $state('');
	let commentComposerError = $state(false);
	let editingCommentId = $state<string | null>(null);
	let editCommentText = $state('');
	let editCommentAuthor = $state('');
	let editCommentError = $state(false);
	let screenAudioSupported = $state(true);
	let customEffectDialogOpen = $state(false);
	let unusedMediaDialogOpen = $state(false);
	let editingCustomEffectId = $state<string | null>(null);
	let deletingCustomEffectId = $state<string | null>(null);
	let customEffectError = $state<string | null>(null);
	let customEffectImportInput = $state<HTMLInputElement | null>(null);

	onMount(() => {
		const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
		screenAudioSupported = supportsSystemAudio(mediaDevices);
		if (!screenAudioSupported) screenIncludeSystemAudio = false;
	});

	const tabs: { id: SidebarTab; label: MessageKey; icon: IconName }[] = [
		{ id: 'media', label: 'media', icon: 'Film' },
		{ id: 'audio', label: 'audio', icon: 'Music' },
		{ id: 'text', label: 'text', icon: 'Type' },
		{ id: 'stickers', label: 'stickers', icon: 'Sticker' },
		{ id: 'effects', label: 'effects', icon: 'Sparkles' },
		{ id: 'transitions', label: 'transitions', icon: 'Shuffle' },
		{ id: 'clip-transitions', label: 'clipTransitions', icon: 'ArrowLeftRight' },
		{ id: 'filters', label: 'filters', icon: 'SlidersHorizontal' },
		{ id: 'captions', label: 'captions', icon: 'Captions' },
		{ id: 'comments', label: 'comments', icon: 'MessageCircle' },
		{ id: 'projects', label: 'projects', icon: 'FolderOpen' }
	];

	const activeTabLabel = $derived(t(tabs.find((tab) => tab.id === activeTab)?.label ?? 'media'));
	const activeHelpTopic = $derived<HelpTopicId>(
		activeTab === 'media'
			? 'media'
			: activeTab === 'audio'
				? 'audio'
				: activeTab === 'text'
					? 'text'
					: activeTab === 'stickers'
						? 'stickers'
						: activeTab === 'effects'
							? 'effects'
							: activeTab === 'transitions' || activeTab === 'clip-transitions'
								? 'transitions'
								: activeTab === 'filters'
									? 'filters'
									: activeTab === 'comments'
										? 'comments'
										: activeTab === 'projects'
											? 'projects'
											: 'captions'
	);
	const matchingMediaAssets = $derived(filterMediaAssets(mediaAssets, searchQuery, mediaFilter));
	const mediaFilterCounts = $derived(countMediaAssets(mediaAssets, searchQuery));
	const mediaFilterLabels: Record<MediaFilterKind, MessageKey> = {
		all: 'mediaFilterAll',
		video: 'mediaFilterVideo',
		audio: 'mediaFilterAudio',
		image: 'mediaFilterImage'
	};
	const unusedMediaAssets = $derived(
		findUnusedMediaAssets(
			mediaAssets,
			usedAssetIds,
			projects.map((project) => project.document)
		)
	);
	const folderIds = $derived(mediaFolders.map((folder) => folder.id));
	// assets in a folder that no longer exists (or was never assigned) count as root
	const rootMediaAssets = $derived(
		matchingMediaAssets.filter((asset) => !asset.folderId || !folderIds.includes(asset.folderId))
	);
	const isSearching = $derived(searchQuery.trim().length > 0);
	const isFiltering = $derived(isSearching || mediaFilter !== 'all');
	const visibleFolders = $derived(
		isSearching
			? mediaFolders.filter((folder) => {
					const query = searchQuery.trim().toLocaleLowerCase();
					if (folder.name.toLocaleLowerCase().includes(query)) return true;
					return matchingMediaAssets.some((asset) => asset.folderId === folder.id);
				})
			: mediaFolders
	);
	function getFolderAssets(folderId: string): MediaAsset[] {
		return matchingMediaAssets.filter((asset) => asset.folderId === folderId);
	}
	const visibleAudioAssets = $derived(filterMediaAssets(mediaAssets, searchQuery, 'audio'));
	const resourceTabs = ['effects', 'transitions', 'clip-transitions', 'filters'];
	const activeResources = $derived(resources.filter((resource) => resource.kind === activeTab));
	const resourceCategories = $derived<MessageKey[]>([
		'all',
		...new Set(activeResources.map((resource) => resource.category ?? 'other'))
	]);
	const visibleResources = $derived(
		filterResourcesByQuery(
			activeResources.filter(
				(resource) => resourceCategory === 'all' || resource.category === resourceCategory
			),
			searchQuery
		)
	);
	const editingCustomEffect = $derived(
		customEffects.find((preset) => preset.id === editingCustomEffectId) ?? null
	);
	const visibleProjects = $derived(filterByQuery(projects, searchQuery));
	const sortedComments = $derived(sortComments(comments));
	const visibleComments = $derived.by(() => {
		const query = searchQuery.trim().toLocaleLowerCase();
		if (!query) return sortedComments;
		return sortedComments.filter((comment) =>
			`${comment.text} ${comment.author ?? ''}`.toLocaleLowerCase().includes(query)
		);
	});
	function handleTabClick(tab: SidebarTab) {
		sound.select();
		activeTab = tab;
		searchQuery = '';
		mediaFilter = 'all';
		resourceCategory = 'all';
		renamingProjectId = null;
		pendingDeleteProjectId = null;
		if (open) return;
		open = true;
		onToggle();
	}

	function formatProjectUpdatedAt(timestamp: number): string {
		const date = new Date(timestamp);
		if (Number.isNaN(date.getTime())) return '';
		return date.toLocaleString(i18n.locale === 'tr' ? 'tr-TR' : 'en-US', {
			day: '2-digit',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit'
		});
	}

	function formatCommentTimestamp(timestamp: number): string {
		if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
		return formatProjectUpdatedAt(timestamp);
	}

	function submitComment() {
		if (!newCommentText.trim()) {
			commentComposerError = true;
			return;
		}
		if (onAddComment(newCommentText, newCommentAuthor) === false) return;
		newCommentText = '';
		newCommentAuthor = '';
		commentComposerError = false;
	}

	function handleCommentComposerKeydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.shiftKey) return;
		event.preventDefault();
		submitComment();
	}

	function startCommentEdit(comment: ProjectComment) {
		sound.select();
		editingCommentId = comment.id;
		editCommentText = comment.text;
		editCommentAuthor = comment.author ?? '';
		editCommentError = false;
	}

	function cancelCommentEdit() {
		editingCommentId = null;
		editCommentText = '';
		editCommentAuthor = '';
		editCommentError = false;
	}

	function submitCommentEdit(id: string) {
		if (!editCommentText.trim()) {
			editCommentError = true;
			return;
		}
		if (onUpdateComment(id, editCommentText, editCommentAuthor) === false) return;
		cancelCommentEdit();
	}

	function handleCommentEditKeydown(event: KeyboardEvent, id: string) {
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			submitCommentEdit(id);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			cancelCommentEdit();
		}
	}

	function startProjectRename(project: LibraryProject) {
		sound.select();
		renamingProjectId = project.id;
		pendingDeleteProjectId = null;
		projectRenameValue = project.name;
	}

	function commitProjectRename() {
		if (!renamingProjectId) return;
		const projectId = renamingProjectId;
		const name = projectRenameValue.trim();
		renamingProjectId = null;
		if (!name) return;
		onRenameLibraryProject(projectId, name);
	}

	function cancelProjectRename() {
		renamingProjectId = null;
	}

	function handleProjectRenameKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter') {
			event.preventDefault();
			commitProjectRename();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			cancelProjectRename();
		}
	}

	function confirmDeleteProject(projectId: string) {
		sound.delete();
		pendingDeleteProjectId = null;
		if (renamingProjectId === projectId) renamingProjectId = null;
		onDeleteLibraryProject(projectId);
	}

	const selectedCaptionPreset = $derived(
		captionPresets.find((preset) => preset.id === captionPresetId) ?? captionPresets[0] ?? null
	);

	function generateCaptions() {
		const transcript = captionTranscript.trim();
		if (!transcript) {
			captionError = 'Paste a transcript before generating captions';
			return;
		}
		if (!selectedCaptionPreset) {
			captionError = 'No caption style is available';
			return;
		}
		sound.select();
		captionError = null;
		onGenerateCaptions({ transcript, presetId: selectedCaptionPreset.id });
	}

	function transcribeMedia() {
		if (transcribing) return;
		sound.select();
		captionError = null;
		onTranscribeMedia(selectedCaptionPreset?.id ?? '');
	}

	const selectedTranscriptionLanguageLabel = $derived(
		t(
			TRANSCRIPTION_LANGUAGE_OPTIONS.find((option) => option.id === transcribeLanguage)?.labelKey ??
				'transcriptionLanguageAutoDetect'
		)
	);
	const selectedTranscriptionModelLabel = $derived(
		t(
			TRANSCRIPTION_MODEL_OPTIONS.find((option) => option.id === transcribeModel)?.labelKey ??
				'transcriptionModelFast'
		)
	);

	function changeTranscriptionLanguage(value: string) {
		if (!isTranscriptionLanguageId(value)) return;
		onTranscribeLanguageChange(value);
	}

	function changeTranscriptionModel(value: string) {
		if (!isTranscriptionModelId(value)) return;
		onTranscribeModelChange(value);
	}

	function closeMobile() {
		open = false;
	}

	function requestFileImport() {
		fileInput?.click();
	}

	function selectAsset(assetId: string | null) {
		selectedAssetId = assetId;
		onAssetSelect(assetId);
	}

	async function processFiles(files: File[], targetFolderId: string | null = selectedFolderId) {
		if (files.length === 0) return;
		sound.drop();
		try {
			const result = importMediaFiles(files, mediaAssets, targetFolderId);
			if (result.accepted.length > 0) {
				ownedAssetIds = [...ownedAssetIds, ...result.accepted.map((asset) => asset.id)];
				mediaAssets = [...mediaAssets, ...result.accepted];
				onMediaAssetsChange(mediaAssets);
				selectAsset(result.accepted.at(-1)?.id ?? null);
				const total = result.accepted.length;
				// inspect one file at a time and yield between files so a big import
				// never blocks the page and the progress toast stays in step
				for (const [index, asset] of result.accepted.entries()) {
					if (isDestroyed) return;
					onImportProgress({ name: asset.name, done: index, total });
					await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
					const inspected = await inspectMediaAsset(asset);
					let next = inspected;
					if (inspected.kind === 'video' && inspected.playbackSupported) {
						const thumbnailUrl = await captureVideoThumbnail(inspected).catch(() => null);
						if (thumbnailUrl) next = { ...inspected, thumbnailUrl };
					}
					if (isDestroyed) return;
					mediaAssets = mediaAssets.map((candidate) =>
						candidate.id === next.id ? next : candidate
					);
					onMediaAssetsChange(mediaAssets);
					onImportProgress({ name: asset.name, done: index + 1, total });
				}
			}
			importError = result.rejected[0]?.reason ?? null;
			if (result.accepted.length > 0) {
				nextStep.show('nextStepAfterImport', 'import');
			}
		} catch {
			importError = 'Media files could not be imported';
		} finally {
			onImportProgress(null);
		}
	}

	function handleFileChange(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		void processFiles(Array.from(input.files ?? []));
		input.value = '';
	}

	function handleFileDragOver(event: DragEvent) {
		if (!event.dataTransfer?.types.includes('Files')) return;
		event.preventDefault();
		isDraggingFiles = true;
	}

	function handleFileDragLeave(event: DragEvent) {
		if (event.currentTarget !== event.target) return;
		isDraggingFiles = false;
	}

	function handleFileDrop(event: DragEvent) {
		event.preventDefault();
		isDraggingFiles = false;
		void processFiles(Array.from(event.dataTransfer?.files ?? []));
	}

	function handleAssetDragStart(event: DragEvent, asset: MediaAsset) {
		if (!event.dataTransfer) return;
		draggingAssetId = asset.id;
		// copyMove: the timeline accepts a copy (insert), folders accept a move (reorganize)
		event.dataTransfer.effectAllowed = 'copyMove';
		event.dataTransfer.setData(
			SIDEBAR_ASSET_MIME,
			JSON.stringify({ id: asset.id, kind: asset.kind })
		);
		event.dataTransfer.setData('text/plain', asset.name);
	}

	function handleAssetDragEnd() {
		draggingAssetId = null;
		dragOverFolderId = null;
		dragOverRoot = false;
	}

	function isSidebarAssetDrag(event: DragEvent): boolean {
		return event.dataTransfer?.types.includes(SIDEBAR_ASSET_MIME) ?? Boolean(draggingAssetId);
	}

	function handleFolderDragOver(event: DragEvent, folderId: string) {
		const isFileDrag = event.dataTransfer?.types.includes('Files') ?? false;
		if (!isFileDrag && !isSidebarAssetDrag(event)) return;
		event.preventDefault();
		event.dataTransfer!.dropEffect = isFileDrag ? 'copy' : 'move';
		dragOverFolderId = folderId;
	}

	function handleFolderDragLeave(event: DragEvent) {
		if (event.currentTarget !== event.target) return;
		dragOverFolderId = null;
	}

	function handleFolderDrop(event: DragEvent, folderId: string) {
		event.preventDefault();
		dragOverFolderId = null;
		const files = Array.from(event.dataTransfer?.files ?? []);
		if (files.length > 0) {
			void processFiles(files, folderId);
			return;
		}
		const assetId = getDraggedAssetId(event);
		if (assetId) moveAssetToFolder(assetId, folderId);
	}

	function handleRootDragOver(event: DragEvent) {
		const isFileDrag = event.dataTransfer?.types.includes('Files') ?? false;
		if (!isFileDrag && !isSidebarAssetDrag(event)) return;
		event.preventDefault();
		event.dataTransfer!.dropEffect = isFileDrag ? 'copy' : 'move';
		dragOverRoot = true;
	}

	function handleRootDragLeave(event: DragEvent) {
		if (event.currentTarget !== event.target) return;
		dragOverRoot = false;
	}

	function handleRootDrop(event: DragEvent) {
		event.preventDefault();
		dragOverRoot = false;
		const files = Array.from(event.dataTransfer?.files ?? []);
		if (files.length > 0) {
			void processFiles(files, null);
			return;
		}
		const assetId = getDraggedAssetId(event);
		if (assetId) moveAssetToFolder(assetId, null);
	}

	function getDraggedAssetId(event: DragEvent): string | null {
		const data = event.dataTransfer?.getData(SIDEBAR_ASSET_MIME);
		if (!data) return draggingAssetId;
		try {
			const parsed = JSON.parse(data);
			return typeof parsed.id === 'string' ? parsed.id : null;
		} catch {
			return null;
		}
	}

	function moveAssetToFolder(assetId: string, folderId: string | null) {
		const asset = mediaAssets.find((candidate) => candidate.id === assetId);
		if (!asset || asset.folderId === folderId) return;
		sound.drop();
		mediaAssets = mediaAssets.map((candidate) =>
			candidate.id === assetId ? { ...candidate, folderId } : candidate
		);
		onMediaAssetsChange(mediaAssets);
	}

	function createFolder() {
		sound.select();
		const id = crypto.randomUUID();
		const folder: MediaFolder = { id, name: 'New folder', createdAt: Date.now() };
		mediaFolders = [...mediaFolders, folder];
		onMediaFoldersChange(mediaFolders);
		selectedFolderId = id;
		if (!expandedFolderIds.includes(id)) expandedFolderIds = [...expandedFolderIds, id];
		startFolderRename(id);
	}

	function toggleFolder(folderId: string) {
		sound.select();
		expandedFolderIds = expandedFolderIds.includes(folderId)
			? expandedFolderIds.filter((id) => id !== folderId)
			: [...expandedFolderIds, folderId];
	}

	function selectFolder(folderId: string) {
		sound.select();
		selectedFolderId = folderId;
		if (!expandedFolderIds.includes(folderId)) {
			expandedFolderIds = [...expandedFolderIds, folderId];
		}
	}

	function startFolderRename(folderId: string) {
		const folder = mediaFolders.find((candidate) => candidate.id === folderId);
		if (!folder) return;
		sound.select();
		renamingFolderId = folderId;
		renamingAssetId = null;
		renameValue = folder.name;
	}

	function startAssetRename(assetId: string) {
		const asset = mediaAssets.find((candidate) => candidate.id === assetId);
		if (!asset) return;
		sound.select();
		renamingAssetId = assetId;
		renamingFolderId = null;
		renameValue = asset.name;
	}

	function commitFolderRename() {
		if (!renamingFolderId) return;
		const name = renameValue.trim().slice(0, 120) || 'Untitled folder';
		mediaFolders = mediaFolders.map((folder) =>
			folder.id === renamingFolderId ? { ...folder, name } : folder
		);
		onMediaFoldersChange(mediaFolders);
		renamingFolderId = null;
	}

	function commitAssetRename() {
		if (!renamingAssetId) return;
		const name = renameValue.trim().slice(0, 255) || 'Untitled asset';
		mediaAssets = mediaAssets.map((asset) =>
			asset.id === renamingAssetId ? { ...asset, name } : asset
		);
		onMediaAssetsChange(mediaAssets);
		renamingAssetId = null;
	}

	function commitActiveRename() {
		if (renamingFolderId !== null) commitFolderRename();
		else if (renamingAssetId !== null) commitAssetRename();
	}

	function cancelActiveRename() {
		renamingFolderId = null;
		renamingAssetId = null;
	}

	function handleRenameKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter') {
			event.preventDefault();
			commitActiveRename();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			cancelActiveRename();
		}
	}

	function deleteFolder(folderId: string) {
		sound.delete();
		// assets inside the folder move back to the root instead of being deleted
		mediaAssets = mediaAssets.map((asset) =>
			asset.folderId === folderId ? { ...asset, folderId: null } : asset
		);
		onMediaAssetsChange(mediaAssets);
		mediaFolders = mediaFolders.filter((folder) => folder.id !== folderId);
		onMediaFoldersChange(mediaFolders);
		expandedFolderIds = expandedFolderIds.filter((id) => id !== folderId);
		if (selectedFolderId === folderId) selectedFolderId = null;
		if (renamingFolderId === folderId) renamingFolderId = null;
		onDestructiveAction();
	}

	$effect(() => {
		if (renamingAssetId === null && renamingFolderId === null) return;
		const input = renameInputEl;
		if (!input) return;
		input.focus();
		input.select();
	});

	$effect(() => {
		if (renamingProjectId === null) return;
		const input = projectRenameInputEl;
		if (!input) return;
		input.focus();
		input.select();
	});

	function handleResourceDragStart(event: DragEvent, resource: EditorResource) {
		if (!event.dataTransfer) return;
		event.dataTransfer.effectAllowed = 'copy';
		if (resource.kind === 'text' || resource.kind === 'stickers') {
			event.dataTransfer.setData(
				SIDEBAR_RESOURCE_MIME,
				JSON.stringify({ resourceId: resource.id, kind: resource.kind })
			);
			event.dataTransfer.setData('text/plain', resource.name);
			return;
		}
		if (resource.kind === 'clip-transitions') {
			event.dataTransfer.setData(TRANSITION_DRAG_MIME, JSON.stringify({ presetId: resource.id }));
			event.dataTransfer.setData('text/plain', resource.name);
			return;
		}
		event.dataTransfer.setData(
			EFFECT_DRAG_MIME,
			JSON.stringify({ presetId: resource.id, kind: resource.kind })
		);
		event.dataTransfer.setData('text/plain', resource.name);
	}

	function openCreateCustomEffect() {
		sound.select();
		editingCustomEffectId = null;
		customEffectError = null;
		customEffectDialogOpen = true;
	}

	function openEditCustomEffect(preset: CustomEffectPreset) {
		sound.select();
		editingCustomEffectId = preset.id;
		deletingCustomEffectId = null;
		customEffectError = null;
		customEffectDialogOpen = true;
	}

	function handleSaveCustomEffect(input: CustomEffectInput): { ok: true } | { ok: false; error: string } {
		const result = onSaveCustomEffect(editingCustomEffectId, input);
		if (!result.ok) {
			return {
				ok: false,
				error: result.error === 'name-too-long' ? t('customEffectNameTooLong') : t('customEffectNameRequired')
			};
		}
		sound.success();
		return { ok: true };
	}

	function confirmDeleteCustomEffect(id: string) {
		sound.delete();
		onDeleteCustomEffect(id);
		if (editingCustomEffectId === id) editingCustomEffectId = null;
		deletingCustomEffectId = null;
	}

	function handleCustomEffectDragStart(event: DragEvent, preset: CustomEffectPreset) {
		if (!event.dataTransfer) return;
		event.dataTransfer.effectAllowed = 'copy';
		event.dataTransfer.setData(
			EFFECT_DRAG_MIME,
			JSON.stringify({
				presetId: preset.id,
				kind: 'effects',
				custom: createCustomEffectSnapshot(preset)
			})
		);
		event.dataTransfer.setData('text/plain', preset.name);
	}

	function exportCustomEffects() {
		if (customEffects.length === 0) return;
		sound.select();
		const blob = new Blob([serializeCustomEffects(customEffects)], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = 'viko-custom-effects.json';
		link.click();
		URL.revokeObjectURL(url);
	}

	async function handleCustomEffectImportChange(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		const text = await file.text();
		const result = onImportCustomEffects(text);
		if (result.ok) {
			customEffectError = null;
			sound.success();
			return;
		}
		sound.error();
		const messages: Record<typeof result.error, MessageKey> = {
			'invalid-json': 'customEffectImportInvalidJson',
			'invalid-format': 'customEffectImportInvalidFormat',
			'invalid-preset': 'customEffectImportInvalidPreset',
			empty: 'customEffectImportEmpty'
		};
		customEffectError = t(messages[result.error]);
	}

	function removeAsset(asset: MediaAsset) {
		sound.delete();
		if (usedAssetIds.includes(asset.id)) {
			importError = 'Remove this asset from the timeline before deleting it';
			return;
		}
		if (playingAssetId === asset.id) stopAudioPreview();
		if (asset.src.startsWith('blob:')) URL.revokeObjectURL(asset.src);
		ownedAssetIds = ownedAssetIds.filter((assetId) => assetId !== asset.id);
		mediaAssets = mediaAssets.filter((candidate) => candidate.id !== asset.id);
		if (selectedAssetId === asset.id) selectAsset(null);
		onMediaAssetsChange(mediaAssets);
		onDestructiveAction();
	}

	async function deleteUnusedMedia(assetIds: string[]) {
		const ids = new Set(assetIds);
		if (ids.size === 0) return;
		sound.delete();
		if (playingAssetId && ids.has(playingAssetId)) stopAudioPreview();
		for (const asset of mediaAssets) {
			if (!ids.has(asset.id)) continue;
			if (ownedAssetIds.includes(asset.id) && asset.src.startsWith('blob:')) {
				URL.revokeObjectURL(asset.src);
			}
		}
		ownedAssetIds = ownedAssetIds.filter((assetId) => !ids.has(assetId));
		if (selectedAssetId && ids.has(selectedAssetId)) selectAsset(null);
		await onDeleteUnusedMedia([...ids]);
	}

	function stopAudioPreview() {
		previewAudio?.pause();
		previewAudio = null;
		playingAssetId = null;
	}

	async function toggleAudioPreview(asset: MediaAsset) {
		if (playingAssetId !== asset.id) sound.play();
		else sound.pause();
		try {
			if (playingAssetId === asset.id) {
				stopAudioPreview();
				return;
			}

			stopAudioPreview();
			const audio = new Audio(asset.src);
			audio.onended = stopAudioPreview;
			previewAudio = audio;
			playingAssetId = asset.id;
			await audio.play();
		} catch {
			stopAudioPreview();
			importError = 'Audio preview could not be played';
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape') return;
		closeMobile();
	}

	async function createProxy(asset: MediaAsset) {
		if (asset.kind === 'image') return;
		if (proxyStates[asset.id]?.status === 'running') return;
		sound.start();
		const processingCue = sound.processing();
		proxyStates = { ...proxyStates, [asset.id]: { status: 'running', progress: 0 } };
		try {
			const response = await fetch(asset.src);
			const source = await response.blob();
			const proxyBlob = await transcodeToProxy(source, asset.kind, (ratio) => {
				proxyStates = {
					...proxyStates,
					[asset.id]: { status: 'running', progress: Math.round(ratio * 100) }
				};
			});
			if (isDestroyed) return;
			const previousSrc = asset.src;
			const newSrc = URL.createObjectURL(proxyBlob);
			const inspected = await inspectMediaAsset({
				...asset,
				src: newSrc,
				mimeType: proxyBlob.type,
				size: proxyBlob.size
			});
			if (isDestroyed) {
				URL.revokeObjectURL(newSrc);
				return;
			}
			mediaAssets = mediaAssets.map((candidate) =>
				candidate.id === asset.id
					? { ...inspected, isProxy: true, playbackSupported: true }
					: candidate
			);
			onMediaAssetsChange(mediaAssets);
			// keep previousSrc alive: timeline clips and the saved project may still
			// point at it, and revoking it broke transcription, export and save later
			void previousSrc;
			delete proxyStates[asset.id];
			proxyStates = { ...proxyStates };
		} catch {
			proxyStates = { ...proxyStates, [asset.id]: { status: 'error', progress: 0 } };
		} finally {
			processingCue?.stop();
		}
	}

	onDestroy(() => {
		isDestroyed = true;
		stopAudioPreview();
		for (const asset of mediaAssets) {
			if (ownedAssetIds.includes(asset.id) && asset.src.startsWith('blob:')) {
				URL.revokeObjectURL(asset.src);
			}
		}
	});
</script>

<svelte:window onkeydown={handleKeydown} />

<input
	bind:this={fileInput}
	type="file"
	accept={MEDIA_FILE_ACCEPT}
	multiple
	class="hidden"
	onchange={handleFileChange}
/>

{#snippet assetMenuContent(asset: MediaAsset, withFolderMove: boolean)}
	<ContextMenu.Content>
		<ContextMenu.Item
			onclick={() => {
				sound.drop();
				onAssetApply(asset);
			}}
		>
			<Icon icon="CirclePlus" class="size-4" />
			{t('addToTimeline')}
		</ContextMenu.Item>
		<ContextMenu.Item onclick={() => startAssetRename(asset.id)}>
			<Icon icon="Pencil" class="size-4" />
			{t('rename')}
		</ContextMenu.Item>
		{#if withFolderMove}
			<ContextMenu.Separator />
			<ContextMenu.Sub>
				<ContextMenu.SubTrigger class="gap-2">
					<Icon icon="FolderInput" class="size-4" />
					{t('moveToFolder')}
				</ContextMenu.SubTrigger>
				<ContextMenu.SubContent>
					{#each mediaFolders as folder (folder.id)}
						<ContextMenu.Item
							onclick={() => moveAssetToFolder(asset.id, folder.id)}
							disabled={asset.folderId === folder.id}
						>
							<Icon icon="Folder" class="size-4" />
							{folder.name}
						</ContextMenu.Item>
					{/each}
					<ContextMenu.Item
						onclick={() => moveAssetToFolder(asset.id, null)}
						disabled={!asset.folderId}
					>
						<Icon icon="Film" class="size-4" />
						{t('projectMedia')}
					</ContextMenu.Item>
				</ContextMenu.SubContent>
			</ContextMenu.Sub>
		{/if}
		<ContextMenu.Separator />
		<ContextMenu.Item
			variant="destructive"
			onclick={() => removeAsset(asset)}
			disabled={usedAssetIds.includes(asset.id)}
		>
			<Icon icon="Trash2" class="size-4" />
			{t('delete')}
		</ContextMenu.Item>
	</ContextMenu.Content>
{/snippet}

{#if open}
	<div
		class="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden"
		onclick={closeMobile}
		onkeydown={(event) => event.key === 'Escape' && closeMobile()}
		tabindex="-1"
		role="presentation"
	></div>
{/if}

<aside
	data-guide-target="sidebar"
	class={cn(
		'flex h-full shrink-0 bg-sidebar select-none',
		'fixed inset-y-0 left-0 z-50 md:relative md:z-auto',
		'transition-[width,transform] duration-200 ease-in-out',
		open ? 'w-[min(356px,100vw)] translate-x-0' : 'w-0 -translate-x-full md:w-0 md:translate-x-0',
		'overflow-hidden'
	)}
>
	<!-- icon rail -->
	<div
		class="flex w-12 shrink-0 flex-col gap-1 overflow-y-auto border-r border-sidebar-border bg-sidebar p-1.5"
	>
		<Tooltip.Provider delayDuration={400}>
			{#each tabs as tab (tab.id)}
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class={cn(
									'size-8 shrink-0 rounded-md transition-colors',
									activeTab === tab.id
										? 'bg-wash text-primary'
										: 'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground'
								)}
								onclick={() => handleTabClick(tab.id)}
								aria-label={t(tab.label)}
							>
								<Icon icon={tab.icon} class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content side="right" sideOffset={8}>{t(tab.label)}</Tooltip.Content>
				</Tooltip.Root>
			{/each}
		</Tooltip.Provider>
	</div>

	<!-- content panel -->
	<div class="flex h-full min-w-0 flex-1 flex-col">
		<!-- panel header: tab name on one line, search below -->
		<div
			class="flex h-10 shrink-0 items-center gap-1.5 border-b border-sidebar-border bg-sidebar px-3"
		>
			<span class="min-w-0 flex-1 truncate text-[13px] font-medium text-sidebar-foreground">
				{activeTabLabel}
			</span>
			<ContextHelp topic={activeHelpTopic} />
			<Button
				variant="ghost"
				size="icon-xs"
				class="shrink-0 text-muted-foreground hover:text-sidebar-foreground"
				onclick={closeMobile}
				aria-label={t('close')}
				title={t('close')}
			>
				<Icon icon="X" class="size-3.5" />
			</Button>
		</div>
		<div class="shrink-0 px-3 pt-2.5 pb-1">
			<div class="relative">
				<Icon
					icon="Search"
					class="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
				/>
				<input
					type="search"
					placeholder={t('search')}
					aria-label={t('search')}
					data-sidebar-search
					bind:value={searchQuery}
					class="h-8 w-full rounded-md border border-border bg-muted pr-2 pl-8 text-xs text-sidebar-foreground outline-none placeholder:text-muted-foreground focus:border-ring"
				/>
			</div>
		</div>

		<!-- panel content -->
		<div class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
			{#if activeTab === 'media'}
				<div class="space-y-4 p-4">
					<div
						class="flex flex-wrap gap-1"
						role="group"
						aria-label={t('mediaFilterLabel')}
						data-media-filters
					>
						{#each MEDIA_FILTER_KINDS as kind (kind)}
							<button
								type="button"
								class={cn(
									'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors',
									mediaFilter === kind
										? 'border-primary bg-primary text-primary-foreground'
										: 'border-border bg-muted/50 text-muted-foreground hover:border-sidebar-border hover:text-sidebar-foreground'
								)}
								aria-pressed={mediaFilter === kind}
								data-media-filter={kind}
								onclick={() => {
									sound.select();
									mediaFilter = kind;
								}}
							>
								<span>{t(mediaFilterLabels[kind])}</span>
								<span class="tabular-nums opacity-70" data-media-filter-count={kind}>
									{mediaFilterCounts[kind]}
								</span>
							</button>
						{/each}
					</div>
					<div class="grid grid-cols-2 gap-1.5">
						<Button
							variant="default"
							size="sm"
							class="gap-1.5 text-xs"
							data-camera-record-start
							onclick={() => {
								sound.select();
								onCameraRecord();
							}}
						>
							<Icon icon="Camera" class="size-3.5" />
							{t('cameraRecord')}
						</Button>
						<Button
							variant="default"
							size="sm"
							class="gap-1.5 text-xs"
							data-screen-record-start
							onclick={() => {
								sound.select();
								onScreenRecord();
							}}
						>
							<Icon icon="MonitorPlay" class="size-3.5" />
							{t('screenRecord')}
						</Button>
					</div>
					<div class="space-y-1">
						<label
							class={cn(
								'flex items-center gap-2 text-xs leading-snug text-muted-foreground',
								screenAudioSupported ? 'cursor-pointer' : 'cursor-not-allowed opacity-70'
							)}
						>
							<input
								type="checkbox"
								bind:checked={screenIncludeSystemAudio}
								disabled={!screenAudioSupported}
								class="size-3.5 accent-primary disabled:cursor-not-allowed"
								data-screen-audio-toggle
							/>
							<span>{t('screenIncludeSystemAudio')}</span>
						</label>
						{#if !screenAudioSupported}
							<p
								data-screen-audio-unsupported
								class="text-[11px] leading-snug text-muted-foreground"
							>
								{t('screenSystemAudioUnsupported')}
							</p>
						{/if}
					</div>

					<!-- import drop zone -->
					<button
						class={cn(
							'flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border p-6 transition-all hover:border-muted-foreground/60 hover:bg-sidebar-accent/40',
							isDraggingFiles && 'border-primary bg-sidebar-accent'
						)}
						onclick={requestFileImport}
						ondragover={handleFileDragOver}
						ondragleave={handleFileDragLeave}
						ondrop={handleFileDrop}
					>
						<div class="flex size-9 items-center justify-center rounded-lg bg-sidebar-accent">
							<Icon icon="ImagePlus" class="size-4 text-muted-foreground" />
						</div>
						<span class="text-xs font-medium text-muted-foreground">{t('importMedia')}</span>
					</button>

					<Button
						variant="outline"
						size="sm"
						class="w-full gap-1.5 text-xs"
						data-clean-unused-media
						onclick={() => {
							sound.select();
							unusedMediaDialogOpen = true;
						}}
					>
						<Icon icon="Trash2" class="size-3.5 text-muted-foreground" />
						{t('cleanUnusedMedia')}
						{#if unusedMediaAssets.length > 0}
							<span
								class="ml-auto rounded-sm bg-muted px-1 text-[11px] text-muted-foreground tabular-nums"
							>
								{unusedMediaAssets.length}
							</span>
						{/if}
					</Button>

					{#snippet assetTile(asset: MediaAsset)}
						<ContextMenu.Root>
							<ContextMenu.Trigger oncontextmenu={() => selectAsset(asset.id)}>
								{#snippet child({ props })}
									<div
										{...props}
										role="group"
										draggable="true"
										ondragstart={(event) => handleAssetDragStart(event, asset)}
										ondragend={handleAssetDragEnd}
										onmouseenter={() => (hoveredAssetId = asset.id)}
										onmouseleave={() => (hoveredAssetId = null)}
										class={cn(
											'group relative overflow-hidden rounded-lg border bg-sidebar-accent transition-all',
											selectedAssetId === asset.id
												? 'border-ring'
												: 'border-transparent hover:border-sidebar-border'
										)}
									>
										<button
											class="flex w-full flex-col text-left"
											onclick={() => selectAsset(asset.id)}
											ondblclick={() => {
												sound.drop();
												onAssetApply(asset);
											}}
										>
											<div
												class="flex aspect-video w-full items-center justify-center overflow-hidden bg-muted/40"
											>
												{#if asset.kind === 'image'}
													<img
														src={asset.src}
														alt={asset.name}
														class="size-full object-cover transition-transform duration-200 group-hover:scale-105"
													/>
												{:else if asset.thumbnailUrl}
													<img
														src={asset.thumbnailUrl}
														alt={asset.name}
														loading="lazy"
														class="size-full object-cover"
													/>
												{:else if asset.kind === 'video' && hoveredAssetId === asset.id}
													<video
														src={asset.src}
														class="size-full object-cover"
														autoplay
														muted
														loop
														playsinline
														preload="metadata"
														disablepictureinpicture
														controlslist="nodownload noremoteplayback"
													></video>
												{:else}
													<Icon
														icon={asset.kind === 'audio' ? 'Music' : 'Film'}
														class="size-5 text-muted-foreground/40"
													/>
												{/if}
											</div>
										</button>
										{#if asset.src === ''}
											<div class="w-full px-1.5 pb-1.5">
												<span class="block text-center text-xs font-medium text-destructive">
													{t('mediaFileMissing')}
												</span>
												<button
													class="mt-0.5 flex w-full items-center justify-center gap-1 rounded-sm bg-secondary py-1 text-xs font-medium text-foreground transition-colors hover:bg-secondary/80"
													onclick={() => onRelinkAsset(asset.id)}
												>
													<Icon icon="FolderOpen" class="size-3.5" />
													{t('relinkFile')}
												</button>
											</div>
										{/if}
										{#if asset.playbackSupported === false && asset.kind !== 'image' && asset.src !== ''}
											<div class="w-full px-1.5 pb-1.5">
												{#if proxyStates[asset.id]?.status === 'running'}
													<span
														class="block text-center text-xs font-medium text-muted-foreground"
													>
														{t('creatingProxy', { percent: proxyStates[asset.id].progress })}
													</span>
													<Progress value={proxyStates[asset.id].progress} class="mt-0.5 h-1" />
												{:else if isProxyInputTooLarge(asset.size)}
													<span class="block text-center text-xs text-muted-foreground">
														{t('tooLargeForProxyMax512Mb')}
													</span>
												{:else}
													<button
														class="flex w-full items-center justify-center gap-1 rounded-sm bg-secondary py-1 text-xs font-medium text-foreground transition-colors hover:bg-secondary/80"
														onclick={() => createProxy(asset)}
													>
														<Icon icon="Wand2" class="size-3.5" />
														{#if proxyStates[asset.id]?.status === 'error'}
															{t('retryProxy')}
														{:else}
															{t('createProxy')}
														{/if}
													</button>
													{#if proxyStates[asset.id]?.status === 'error'}
														<span class="block text-center text-xs text-destructive">
															{t('proxyCouldNotBeCreated')}
														</span>
													{/if}
												{/if}
											</div>
										{/if}
										<div class="flex w-full items-center gap-1 px-1.5 py-1.5">
											{#if renamingAssetId === asset.id}
												<input
													bind:this={renameInputEl}
													bind:value={renameValue}
													onkeydown={handleRenameKeydown}
													onblur={commitAssetRename}
													maxlength={255}
													class="h-6 min-w-0 flex-1 rounded border border-ring bg-background px-1 text-xs text-foreground outline-none"
												/>
											{:else}
												<span
													class="min-w-0 flex-1 truncate text-xs font-medium text-sidebar-foreground"
												>
													{asset.name}
												</span>
												<button
													class="hidden size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground group-hover:flex hover:text-foreground"
													onclick={() => startAssetRename(asset.id)}
													aria-label={t('renameX', { name: asset.name })}
												>
													<Icon icon="Pencil" class="size-3.5" />
												</button>
												<span class="shrink-0 text-xs text-muted-foreground tabular-nums">
													{formatAssetDuration(asset.duration) || formatAssetSize(asset.size)}
												</span>
											{/if}
										</div>
										<button
											class="absolute top-1 left-1 hidden size-5 items-center justify-center rounded-lg bg-background text-muted-foreground group-hover:flex hover:text-foreground"
											onclick={() => {
												sound.drop();
												onAssetApply(asset);
											}}
											aria-label={t('addXToTimeline', { name: asset.name })}
										>
											<Icon icon="CirclePlus" class="size-3.5" />
										</button>
										<button
											class="absolute top-1 right-1 hidden size-5 items-center justify-center rounded-lg bg-background text-muted-foreground group-hover:flex hover:text-destructive"
											onclick={() => removeAsset(asset)}
											aria-label={t('removeX', { name: asset.name })}
										>
											<Icon icon="Trash2" class="size-3.5" />
										</button>
									</div>
								{/snippet}
							</ContextMenu.Trigger>
							{@render assetMenuContent(asset, true)}
						</ContextMenu.Root>
					{/snippet}

					{#if isFiltering}
						{#if matchingMediaAssets.length > 0}
							<div class="grid grid-cols-2 gap-1.5" data-media-results>
								{#each matchingMediaAssets as asset (asset.id)}
									{@render assetTile(asset)}
								{/each}
							</div>
						{:else}
							<div
								class="rounded-lg border border-dashed border-border p-5 text-center"
								data-media-empty
							>
								<p class="text-xs font-medium text-sidebar-foreground">{t('mediaNoResults')}</p>
								<p class="mt-1 text-xs text-muted-foreground">{t('mediaNoResultsHint')}</p>
							</div>
						{/if}
					{:else}
						<!-- collections -->
						<div class="flex items-center gap-2">
							<span class="text-xs font-medium text-muted-foreground">
								{t('collections')}
							</span>
							<div class="h-px flex-1 bg-sidebar-border"></div>
							<button
								onclick={createFolder}
								class="flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
								aria-label={t('newFolder')}
								title={t('newFolder')}
							>
								<Icon icon="FolderPlus" class="size-3.5" />
							</button>
						</div>
						<div class="flex flex-col gap-0.5">
							{#each visibleFolders as folder (folder.id)}
								{@const expanded = expandedFolderIds.includes(folder.id)}
								{@const folderAssetCount = getFolderAssets(folder.id).length}
								<ContextMenu.Root>
									<ContextMenu.Trigger oncontextmenu={() => selectFolder(folder.id)}>
										{#snippet child({ props })}
											<div
												{...props}
												role="group"
												class={cn(
													'group/folder rounded-lg border transition-colors',
													dragOverFolderId === folder.id
														? 'border-primary bg-sidebar-accent'
														: 'border-transparent',
													selectedFolderId === folder.id && 'bg-sidebar-accent/70'
												)}
												ondragover={(event) => handleFolderDragOver(event, folder.id)}
												ondragleave={handleFolderDragLeave}
												ondrop={(event) => handleFolderDrop(event, folder.id)}
											>
												<div class="flex items-center gap-1 px-1 py-1">
													<button
														onclick={() => toggleFolder(folder.id)}
														class="flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
														aria-label={expanded
															? `Collapse ${folder.name}`
															: `Expand ${folder.name}`}
													>
														<Icon icon="ChevronRight"
															class={cn('size-3 transition-transform', expanded && 'rotate-90')}
														/>
													</button>
													{#if expanded}
														<Icon icon="FolderOpen" class="size-3.5 shrink-0 text-muted-foreground" />
													{:else}
														<Icon icon="Folder" class="size-3.5 shrink-0 text-muted-foreground" />
													{/if}
													{#if renamingFolderId === folder.id}
														<input
															bind:this={renameInputEl}
															bind:value={renameValue}
															onkeydown={handleRenameKeydown}
															onblur={commitFolderRename}
															maxlength={120}
															class="h-6 min-w-0 flex-1 rounded border border-ring bg-background px-1 text-xs text-foreground outline-none"
														/>
													{:else}
														<button
															onclick={() => selectFolder(folder.id)}
															class="min-w-0 flex-1 truncate text-left text-xs font-medium text-sidebar-foreground transition-colors hover:text-foreground"
														>
															{folder.name}
														</button>
														<span class="shrink-0 text-xs text-muted-foreground tabular-nums">
															{folderAssetCount}
														</span>
														<button
															onclick={() => startFolderRename(folder.id)}
															class="hidden size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors group-hover/folder:flex hover:bg-sidebar-accent hover:text-foreground"
															aria-label={t('renameX', { name: folder.name })}
														>
															<Icon icon="Pencil" class="size-3.5" />
														</button>
														<button
															onclick={() => deleteFolder(folder.id)}
															class="hidden size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors group-hover/folder:flex hover:bg-sidebar-accent hover:text-destructive"
															aria-label={t('deleteX', { name: folder.name })}
														>
															<Icon icon="Trash2" class="size-3.5" />
														</button>
													{/if}
												</div>
												{#if expanded}
													<div class="grid grid-cols-2 gap-1.5 pt-1 pr-1.5 pb-1.5 pl-6">
														{#each getFolderAssets(folder.id) as asset (asset.id)}
															{@render assetTile(asset)}
														{/each}
														{#if folderAssetCount === 0}
															<div class="col-span-2 px-1 text-xs text-muted-foreground">
																{t('emptyFolderDropMediaHere')}
															</div>
														{/if}
													</div>
												{/if}
											</div>
										{/snippet}
									</ContextMenu.Trigger>
									<ContextMenu.Content>
										<ContextMenu.Item onclick={() => startFolderRename(folder.id)}>
											<Icon icon="Pencil" class="size-4" />
											{t('rename')}
										</ContextMenu.Item>
										<ContextMenu.Separator />
										<ContextMenu.Item variant="destructive" onclick={() => deleteFolder(folder.id)}>
											<Icon icon="Trash2" class="size-4" />
											{t('delete')}
										</ContextMenu.Item>
									</ContextMenu.Content>
								</ContextMenu.Root>
							{/each}
							{#if visibleFolders.length === 0}
								<div class="px-1 text-xs text-muted-foreground">
									{t('noCollectionsYetImportMediaOrCreateAFold')}
								</div>
							{/if}
						</div>

						{#if mediaFolders.length > 0 || rootMediaAssets.length > 0}
							<div
								role="group"
								class={cn(
									'flex items-center gap-2 rounded-lg px-1',
									dragOverRoot && 'ring-1 ring-primary'
								)}
								ondragover={handleRootDragOver}
								ondragleave={handleRootDragLeave}
								ondrop={handleRootDrop}
							>
								<span class="text-xs font-medium text-muted-foreground">
									{t('projectMedia')}
								</span>
								<div class="h-px flex-1 bg-sidebar-border"></div>
								{#if rootMediaAssets.length > 0}
									<span class="shrink-0 text-xs text-muted-foreground tabular-nums">
										{rootMediaAssets.length}
									</span>
								{/if}
							</div>
							{#if rootMediaAssets.length > 0}
								<div class="grid grid-cols-2 gap-1.5">
									{#each rootMediaAssets as asset (asset.id)}
										{@render assetTile(asset)}
									{/each}
								</div>
							{:else}
								<div class="px-1 text-xs text-muted-foreground">
									{t('dropMediaHereToMoveItOutOfFolders')}
								</div>
							{/if}
						{/if}
					{/if}
				</div>
			{:else if activeTab === 'comments'}
				<div class="space-y-3 p-3" data-comments-panel>
					<form
						class="space-y-2 rounded-lg border border-sidebar-border bg-sidebar-accent/40 p-2.5"
						onsubmit={(event) => {
							event.preventDefault();
							submitComment();
						}}
					>
						<div class="flex items-center justify-between gap-2">
							<span
								class="flex min-w-0 items-center gap-1.5 text-xs font-medium text-sidebar-foreground"
							>
								<Icon icon="MessageCircle" class="size-3.5 shrink-0 text-amber-500" />
								<span class="truncate">{t('addCommentAtPlayhead')}</span>
							</span>
							<span
								class="shrink-0 rounded-sm bg-muted px-1 font-mono text-[11px] text-muted-foreground tabular-nums"
								data-comment-compose-time
							>
								{formatCommentTime(currentTime)}
							</span>
						</div>
						<Textarea
							bind:value={newCommentText}
							class="min-h-14 text-xs"
							rows={2}
							maxlength={MAX_COMMENT_TEXT_LENGTH}
							placeholder={t('commentPlaceholder')}
							aria-label={t('commentPlaceholder')}
							data-comment-input
							oninput={() => (commentComposerError = false)}
							onkeydown={handleCommentComposerKeydown}
						/>
						<input
							bind:value={newCommentAuthor}
							type="text"
							maxlength={MAX_COMMENT_AUTHOR_LENGTH}
							placeholder={t('commentAuthorPlaceholder')}
							aria-label={t('commentAuthorLabel')}
							class="h-8 w-full rounded-lg border border-input bg-card px-2.5 text-xs text-sidebar-foreground shadow-hw-well outline-none placeholder:text-ink-disabled focus-visible:border-ring"
							data-comment-author-input
							oninput={() => (commentComposerError = false)}
						/>
						{#if commentComposerError}
							<p class="text-xs text-destructive" role="alert">{t('commentTextRequired')}</p>
						{/if}
						<Button
							type="submit"
							variant="default"
							size="sm"
							class="w-full gap-1.5 text-xs"
							data-comment-submit
						>
							<Icon icon="Plus" class="size-3.5" />
							{t('addComment')}
						</Button>
					</form>

					{#if sortedComments.length === 0}
						<div
							class="rounded-lg border border-dashed border-border p-5 text-center"
							data-comments-empty
						>
							<div
								class="mx-auto flex size-9 items-center justify-center rounded-lg bg-sidebar-accent"
							>
								<Icon icon="MessageCircle" class="size-4 text-muted-foreground" />
							</div>
							<p class="mt-2.5 text-xs leading-relaxed text-muted-foreground">
								{t('commentListEmpty')}
							</p>
						</div>
					{:else if visibleComments.length === 0}
						<div class="px-1 py-4 text-center text-xs text-muted-foreground">
							{t('noResultsFound')}
						</div>
					{:else}
						<ul class="space-y-1.5" data-comment-list>
							{#each visibleComments as comment (comment.id)}
								{@const active = Math.abs(comment.time - currentTime) < 0.5}
								<li
									class={cn(
										'rounded-lg border p-2.5 transition-colors',
										active
											? 'border-primary/50 bg-sidebar-accent'
											: 'border-sidebar-border bg-sidebar-accent/40'
									)}
									data-comment-row={comment.time}
									data-comment-id={comment.id}
								>
									{#if editingCommentId === comment.id}
										<form
											class="space-y-2"
											onsubmit={(event) => {
												event.preventDefault();
												submitCommentEdit(comment.id);
											}}
										>
											<div class="flex items-center gap-1.5">
												<span
													class="shrink-0 rounded-sm bg-muted px-1 font-mono text-[11px] text-muted-foreground tabular-nums"
												>
													{formatCommentTime(comment.time)}
												</span>
												<span class="truncate text-[11px] font-medium text-sidebar-foreground">
													{t('editComment')}
												</span>
											</div>
											<Textarea
												bind:value={editCommentText}
												class="min-h-14 text-xs"
												rows={2}
												maxlength={MAX_COMMENT_TEXT_LENGTH}
												placeholder={t('commentPlaceholder')}
												aria-label={t('editComment')}
												data-comment-edit-input
												oninput={() => (editCommentError = false)}
												onkeydown={(event) => handleCommentEditKeydown(event, comment.id)}
											/>
											<input
												bind:value={editCommentAuthor}
												type="text"
												maxlength={MAX_COMMENT_AUTHOR_LENGTH}
												placeholder={t('commentAuthorPlaceholder')}
												aria-label={t('commentAuthorLabel')}
												class="h-8 w-full rounded-lg border border-input bg-card px-2.5 text-xs text-sidebar-foreground shadow-hw-well outline-none placeholder:text-ink-disabled focus-visible:border-ring"
												data-comment-edit-author-input
												oninput={() => (editCommentError = false)}
												onkeydown={(event) => handleCommentEditKeydown(event, comment.id)}
											/>
											{#if editCommentError}
												<p class="text-xs text-destructive" role="alert">
													{t('commentTextRequired')}
												</p>
											{/if}
											<div class="flex items-center justify-end gap-1.5">
												<Button
													type="button"
													variant="ghost"
													size="sm"
													class="h-7 px-2 text-xs"
													onclick={cancelCommentEdit}
												>
													{t('cancel')}
												</Button>
												<Button
													type="submit"
													variant="default"
													size="sm"
													class="h-7 px-2 text-xs"
													data-comment-edit-save
												>
													{t('saveComment')}
												</Button>
											</div>
										</form>
									{:else}
										<div class="flex items-start gap-2">
											<button
												type="button"
												class="min-w-0 flex-1 rounded-md text-left"
												onclick={() => {
													sound.seek();
													onJumpToComment(comment.id);
												}}
												title={t('jumpToComment')}
												aria-label={t('jumpToComment')}
												data-comment-jump
											>
												<span class="flex items-center gap-1.5">
													<span
														class="shrink-0 rounded-sm bg-muted px-1 font-mono text-[11px] text-muted-foreground tabular-nums"
													>
														{formatCommentTime(comment.time)}
													</span>
													{#if comment.author}
														<span class="truncate text-[11px] font-medium text-sidebar-foreground">
															{comment.author}
														</span>
													{/if}
													<span
														class="ml-auto shrink-0 text-[10px] text-muted-foreground tabular-nums"
													>
														{formatCommentTimestamp(comment.createdAt)}
													</span>
												</span>
												<span
													class="mt-1 line-clamp-4 block text-xs break-words whitespace-pre-wrap text-sidebar-foreground"
												>
													{comment.text}
												</span>
											</button>
											<div class="flex shrink-0 flex-col gap-0.5">
												<button
													type="button"
													class="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
													title={t('editComment')}
													aria-label={t('editComment')}
													data-comment-edit
													onclick={() => startCommentEdit(comment)}
												>
													<Icon icon="Pencil" class="size-3.5" />
												</button>
												<button
													type="button"
													class="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
													title={t('deleteComment')}
													aria-label={t('deleteComment')}
													data-comment-delete
													onclick={() => {
														sound.delete();
														if (editingCommentId === comment.id) cancelCommentEdit();
														onRemoveComment(comment.id);
													}}
												>
													<Icon icon="Trash2" class="size-3.5" />
												</button>
											</div>
										</div>
									{/if}
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			{:else if activeTab === 'projects'}
				<div class="space-y-3 p-3">
					<Button
						variant="default"
						size="sm"
						class="w-full gap-1.5 text-xs"
						disabled={projectsBusy || !projectsReady}
						onclick={() => {
							sound.select();
							onSaveActiveProject();
						}}
					>
						<Icon icon="Save" class="size-3.5" />
						{t('saveActiveProject')}
					</Button>
					<Button
						variant="outline"
						size="sm"
						class="w-full gap-1.5 text-xs"
						disabled={projectsBusy || !projectsReady}
						data-save-template
						onclick={() => {
							sound.select();
							onSaveTemplate();
						}}
					>
						<Icon icon="LayoutTemplate" class="size-3.5" />
						{t('saveAsTemplate')}
					</Button>

					{#if projects.length === 0}
						<div
							class="rounded-lg border border-dashed border-border p-5 text-center"
						>
							<div
								class="mx-auto flex size-9 items-center justify-center rounded-lg bg-sidebar-accent"
							>
								<Icon icon="FolderOpen" class="size-4 text-muted-foreground" />
							</div>
							<p class="mt-2.5 text-xs leading-relaxed text-muted-foreground">
								{t('projectsEmpty')}
							</p>
							<button
								type="button"
								class="mt-3 text-xs font-medium text-primary underline-offset-4 hover:underline"
								onclick={() => {
									sound.open();
									onNewProject();
								}}
							>
								{t('newProject')}
							</button>
						</div>
					{:else if visibleProjects.length === 0}
						<div class="px-1 py-4 text-center text-xs text-muted-foreground">
							{t('noResultsFound')}
						</div>
					{:else}
						<ul class="space-y-1.5">
							{#each visibleProjects as project (project.id)}
								<li
									class={cn(
										'rounded-lg border p-2.5 transition-colors',
										activeProjectId === project.id
											? 'border-primary/50 bg-sidebar-accent'
											: 'border-sidebar-border bg-sidebar-accent/40'
									)}
								>
									{#if pendingDeleteProjectId === project.id}
										<div class="space-y-2">
											<p class="text-xs leading-snug text-sidebar-foreground">
												{t('deleteProjectConfirm', { name: project.name })}
											</p>
											<div class="flex items-center justify-end gap-1.5">
												<Button
													variant="ghost"
													size="sm"
													class="h-7 px-2 text-xs"
													onclick={() => (pendingDeleteProjectId = null)}
												>
													{t('cancel')}
												</Button>
												<Button
													variant="destructive"
													size="sm"
													class="h-7 px-2 text-xs"
													onclick={() => confirmDeleteProject(project.id)}
												>
													{t('delete')}
												</Button>
											</div>
										</div>
									{:else if renamingProjectId === project.id}
										<input
											bind:this={projectRenameInputEl}
											bind:value={projectRenameValue}
											type="text"
											maxlength="120"
											aria-label={t('renameX', { name: project.name })}
											class="h-7 w-full rounded-md border border-ring bg-background px-2 text-xs text-sidebar-foreground outline-none"
											onkeydown={handleProjectRenameKeydown}
											onblur={commitProjectRename}
										/>
									{:else}
										<div class="flex items-start gap-2">
											<div class="flex min-w-0 flex-1 items-center gap-1.5">
												<span
													class="truncate text-xs font-medium text-sidebar-foreground"
													>{project.name}</span
												>
												{#if activeProjectId === project.id}
													<span
														class="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary"
														>{t('activeProject')}</span
													>
												{/if}
											</div>
											<div class="flex shrink-0 items-center gap-0.5">
												<button
													type="button"
													title={t('openProject')}
													aria-label={`${t('openProject')}: ${project.name}`}
													disabled={projectsBusy || !projectsReady}
													class="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground disabled:opacity-50"
													onclick={() => {
														sound.open();
														pendingDeleteProjectId = null;
														onOpenLibraryProject(project.id);
													}}
												>
													<Icon icon="FolderOpen" class="size-3.5" />
												</button>
												<button
													type="button"
													title={t('duplicate')}
													aria-label={`${t('duplicate')}: ${project.name}`}
													disabled={projectsBusy || !projectsReady}
													class="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground disabled:opacity-50"
													onclick={() => {
														sound.drop();
														pendingDeleteProjectId = null;
														onDuplicateLibraryProject(project.id);
													}}
												>
													<Icon icon="Copy" class="size-3.5" />
												</button>
												<button
													type="button"
													title={t('rename')}
													aria-label={t('renameX', { name: project.name })}
													disabled={projectsBusy || !projectsReady}
													class="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground disabled:opacity-50"
													onclick={() => startProjectRename(project)}
												>
													<Icon icon="Pencil" class="size-3.5" />
												</button>
												<button
													type="button"
													title={t('delete')}
													aria-label={`${t('delete')}: ${project.name}`}
													disabled={projectsBusy || !projectsReady}
													class="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
													onclick={() => {
														sound.select();
														pendingDeleteProjectId = project.id;
													}}
												>
													<Icon icon="Trash2" class="size-3.5" />
												</button>
											</div>
										</div>
										<div
											class="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] leading-snug text-muted-foreground"
										>
											<span
												>{t('projectClipCount', {
													count: project.summary.clipCount
												})}</span
											>
											<span aria-hidden="true">·</span>
											<span
												>{formatAssetDuration(project.summary.duration) || '0:00'}</span
											>
											<span aria-hidden="true">·</span>
											<span
												>{t('projectUpdatedAt', {
													date: formatProjectUpdatedAt(project.updatedAt)
												})}</span
											>
										</div>
									{/if}
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			{:else if activeTab === 'audio'}
				<div class="space-y-2 p-3">
					<Button
						variant="default"
						size="sm"
						class="w-full gap-1.5 text-xs"
						onclick={() => {
							sound.select();
							onVoiceoverRecord();
						}}
					>
						<Icon icon="Mic" class="size-3.5" />
						{t('voiceoverRecord')}
					</Button>
					<Button
						variant="outline"
						size="sm"
						class="w-full gap-1.5 text-xs"
						onclick={requestFileImport}
					>
						<Icon icon="Upload" class="size-3.5" />
						{t('importAudio')}
					</Button>
					<div class="flex flex-col gap-0.5">
						{#each visibleAudioAssets as asset (asset.id)}
							<ContextMenu.Root>
								<ContextMenu.Trigger oncontextmenu={() => selectAsset(asset.id)}>
									{#snippet child({ props })}
										<div
											{...props}
											role="group"
											draggable="true"
											ondragstart={(event) => handleAssetDragStart(event, asset)}
											class={cn(
												'group flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-sidebar-accent',
												selectedAssetId === asset.id && 'bg-sidebar-accent'
											)}
										>
											<button
												class="flex size-7 shrink-0 items-center justify-center rounded-lg bg-sidebar-accent transition-colors group-hover:bg-background"
												onclick={() => toggleAudioPreview(asset)}
											>
												{#if playingAssetId === asset.id}
													<Icon icon="Pause" class="size-3.5 text-foreground" />
												{:else}
													<Icon icon="Play" class="size-3.5 text-muted-foreground" />
												{/if}
											</button>
											{#if renamingAssetId === asset.id}
												<input
													bind:this={renameInputEl}
													bind:value={renameValue}
													onkeydown={handleRenameKeydown}
													onblur={commitAssetRename}
													maxlength={255}
													class="h-7 min-w-0 flex-1 rounded border border-ring bg-background px-1.5 text-xs text-foreground outline-none"
												/>
											{:else}
												<button
													class="min-w-0 flex-1 text-left"
													onclick={() => selectAsset(asset.id)}
													ondblclick={() => {
														sound.drop();
														onAssetApply(asset);
													}}
												>
													<div class="truncate text-xs font-medium text-sidebar-foreground">
														{asset.name}
													</div>
													<div class="truncate text-xs text-muted-foreground tabular-nums">
														{formatAssetSize(asset.size)}
													</div>
												</button>
												<button
													class="p-1 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-foreground"
													onclick={() => startAssetRename(asset.id)}
													aria-label={t('renameX', { name: asset.name })}
												>
													<Icon icon="Pencil" class="size-3.5" />
												</button>
											{/if}
											<button
												class="p-1 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-foreground"
												onclick={() => {
													sound.drop();
													onAssetApply(asset);
												}}
												aria-label={t('addXToTimeline', { name: asset.name })}
											>
												<Icon icon="CirclePlus" class="size-3.5" />
											</button>
											<button
												class="p-1 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-destructive"
												onclick={() => removeAsset(asset)}
												aria-label={t('removeX', { name: asset.name })}
											>
												<Icon icon="X" class="size-3.5" />
											</button>
											{#if asset.src === ''}
												<div class="w-full px-0 pb-1">
													<span class="block text-center text-xs font-medium text-destructive">
														{t('mediaFileMissing')}
													</span>
													<button
														class="mt-0.5 flex w-full items-center justify-center gap-1 rounded-sm bg-secondary py-1 text-xs font-medium text-foreground transition-colors hover:bg-secondary/80"
														onclick={() => onRelinkAsset(asset.id)}
													>
														<Icon icon="FolderOpen" class="size-3.5" />
														{t('relinkFile')}
													</button>
												</div>
											{/if}
											{#if asset.playbackSupported === false && asset.kind !== 'image' && asset.src !== ''}
												<div class="w-full px-0 pb-1">
													{#if proxyStates[asset.id]?.status === 'running'}
														<span
															class="block text-center text-xs font-medium text-muted-foreground"
														>
															{t('creatingProxy', { percent: proxyStates[asset.id].progress })}
														</span>
														<Progress value={proxyStates[asset.id].progress} class="mt-0.5 h-1" />
													{:else if isProxyInputTooLarge(asset.size)}
														<span class="block text-center text-xs text-muted-foreground">
															{t('tooLargeForProxyMax512Mb')}
														</span>
													{:else}
														<button
															class="flex w-full items-center justify-center gap-1 rounded-sm bg-secondary py-1 text-xs font-medium text-foreground transition-colors hover:bg-secondary/80"
															onclick={() => createProxy(asset)}
														>
															<Icon icon="Wand2" class="size-3.5" />
															{#if proxyStates[asset.id]?.status === 'error'}
																{t('retryProxy')}
															{:else}
																{t('createProxy')}
															{/if}
														</button>
														{#if proxyStates[asset.id]?.status === 'error'}
															<span class="block text-center text-xs text-destructive">
																{t('proxyCouldNotBeCreated')}
															</span>
														{/if}
													{/if}
												</div>
											{/if}
										</div>
									{/snippet}
								</ContextMenu.Trigger>
								{@render assetMenuContent(asset, false)}
							</ContextMenu.Root>
						{/each}
					</div>
				</div>
			{:else if activeTab === 'text'}
				<div class="space-y-4 p-4">
					<Button
						variant="outline"
						size="sm"
						class="w-full gap-1.5 text-xs"
						onclick={() => {
							sound.select();
							onCreateText();
						}}
					>
						<Icon icon="Type" class="size-3.5" />
						{t('addText')}
					</Button>
					<div class="space-y-2" data-lower-third-presets>
						<span class="block text-xs font-medium text-muted-foreground">
							{t('lowerThirdPresets')}
						</span>
						<div class="grid grid-cols-3 gap-1.5">
							{#each LOWER_THIRD_PRESETS as preset (preset.id)}
								<button
									type="button"
									class="flex flex-col gap-1.5 rounded-lg border border-transparent bg-sidebar-accent p-2 transition-all hover:border-border-strong hover:bg-sidebar-accent"
									data-lower-third={preset.id}
									aria-label={t('addLowerThirdX', { name: t(preset.labelKey) })}
									onclick={() => {
										sound.select();
										onAddLowerThird(preset.id);
									}}
								>
									<span
										class="relative block h-9 w-full overflow-hidden rounded bg-muted/50"
										aria-hidden="true"
									>
										<span
											class="absolute inset-x-1 flex h-3.5 items-center justify-center overflow-hidden px-0.5 text-[6px] leading-none font-semibold whitespace-nowrap"
											style:bottom={`${Math.max(4, 100 - preset.position.y - 12)}%`}
											style:background-color={preset.shapeStyle.fill}
											style:opacity={preset.shapeStyle.opacity}
											style:border-radius={`${Math.min(999, (preset.shapeStyle.radius ?? 0) / 8)}px`}
											style:color={preset.textStyle.color}
											style:font-family={preset.textStyle.fontFamily}
											style:text-transform={preset.textStyle.textTransform}
										>
											Name / Title
										</span>
									</span>
									<span class="truncate text-[11px] font-medium text-muted-foreground">
										{t(preset.labelKey)}
									</span>
								</button>
							{/each}
						</div>
					</div>
					<div class="grid grid-cols-2 gap-1.5">
						{#each visibleResources as resource (resource.id)}
							<button
								class="flex flex-col items-center justify-center gap-2 rounded-lg border border-transparent bg-sidebar-accent p-3 transition-all hover:border-border-strong hover:bg-sidebar-accent"
								onclick={() => {
									sound.select();
									onResourceApply(resource);
								}}
							>
								<span
									class="max-w-full truncate text-base text-sidebar-foreground"
									style:font-family={resource.textStyle?.fontFamily}
									style:font-weight={resource.textStyle?.fontWeight}
									style:text-transform={resource.textStyle?.textTransform}
								>
									Aa
								</span>
								<span class="max-w-full truncate text-xs font-medium text-muted-foreground">
									{t(resource.name)}
								</span>
							</button>
						{/each}
					</div>
				</div>
			{:else if activeTab === 'captions'}
				<div class="space-y-4 p-4">
					<p class="text-xs leading-relaxed text-muted-foreground">
						Auto-transcribe the selected media clip, or paste a transcript to generate a subtitle
						track. Timing is distributed over the selected clip or the playhead.
					</p>
					<div class="grid gap-2">
						<div class="grid gap-1 text-xs text-muted-foreground">
							<span>{t('transcriptionLanguage')}</span>
							<Select.Root
								type="single"
								value={transcribeLanguage}
								onValueChange={changeTranscriptionLanguage}
							>
								<Select.Trigger
									size="sm"
									class="h-8 w-full text-xs"
									aria-label={t('transcriptionLanguage')}
								>
									<span class="truncate">{selectedTranscriptionLanguageLabel}</span>
								</Select.Trigger>
								<Select.Content>
									{#each TRANSCRIPTION_LANGUAGE_OPTIONS as option (option.id)}
										<Select.Item value={option.id} label={t(option.labelKey)} />
									{/each}
								</Select.Content>
							</Select.Root>
						</div>
						<div class="grid gap-1 text-xs text-muted-foreground">
							<span>{t('transcriptionModel')}</span>
							<Select.Root
								type="single"
								value={transcribeModel}
								onValueChange={changeTranscriptionModel}
							>
								<Select.Trigger
									size="sm"
									class="h-8 w-full text-xs"
									aria-label={t('transcriptionModel')}
								>
									<span class="truncate">{selectedTranscriptionModelLabel}</span>
								</Select.Trigger>
								<Select.Content>
									{#each TRANSCRIPTION_MODEL_OPTIONS as option (option.id)}
										<Select.Item value={option.id} label={t(option.labelKey)} />
									{/each}
								</Select.Content>
							</Select.Root>
						</div>
					</div>
					<Button
						variant="outline"
						size="sm"
						class="w-full gap-1.5 text-xs"
						onclick={transcribeMedia}
						disabled={transcribing}
					>
						{#if transcribing}
							<Icon icon="Loader2" class="size-3.5 animate-spin" />
						{:else}
							<Icon icon="Mic" class="size-3.5" />
						{/if}
						{transcribing ? t('transcribing') : t('transcribeMedia')}
					</Button>
					{#if transcribing}
						<div class="space-y-1">
							<Progress value={transcribeProgress} class="h-1.5" />
							<div
								class="flex items-center justify-between gap-2 text-xs text-muted-foreground"
							>
								<span class="truncate">
									{transcribeProgress < 100
										? transcribeFileName
											? `Downloading ${transcribeFileName}`
											: 'Downloading speech model'
										: 'Transcribing audio'}
								</span>
								<span class="shrink-0 tabular-nums">{transcribeProgress}%</span>
							</div>
						</div>
					{/if}
					{#if transcribeError}
						<div
							class="space-y-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-xs leading-relaxed text-destructive"
							role="alert"
						>
							<p class="break-words">{transcribeError}</p>
							<Button
								variant="outline"
								size="sm"
								class="h-7 gap-1 text-xs"
								onclick={transcribeMedia}
								disabled={transcribing}
							>
								<Icon icon="RotateCcw" class="size-3.5" />
								{t('retry')}
							</Button>
						</div>
					{/if}
					<div
						class="rounded-lg border border-dashed border-border bg-sidebar-accent p-2 text-xs leading-relaxed text-muted-foreground"
					>
						{t('transcriptionRunsEntirelyInYourBrowserWi')}
					</div>
					<div class="h-px bg-border"></div>
					<label class="grid gap-1 text-xs text-muted-foreground">
						{t('transcript')}
						<Textarea
							bind:value={captionTranscript}
							placeholder={t('pasteTheSpokenTranscriptHere')}
							maxlength={20000}
							class="min-h-40 bg-sidebar-accent text-xs"
						/>
					</label>
					{#if captionPresets.length > 0}
						<div class="grid gap-1 text-xs text-muted-foreground">
							<span>{t('style')}</span>
							<Select.Root
								type="single"
								value={selectedCaptionPreset?.id ?? ''}
								onValueChange={(value) => (captionPresetId = value)}
							>
								<Select.Trigger size="sm" class="h-8 w-full text-xs">
									<span>{selectedCaptionPreset ? t(selectedCaptionPreset.name) : t('selectAStyle')}</span>
								</Select.Trigger>
								<Select.Content>
									{#each captionPresets as preset (preset.id)}
										<Select.Item value={preset.id} label={t(preset.name)} />
									{/each}
								</Select.Content>
							</Select.Root>
						</div>
					{/if}
					<Button
						variant="default"
						size="sm"
						class="w-full gap-1.5 text-xs"
						onclick={generateCaptions}
						disabled={!captionTranscript.trim()}
					>
						<Icon icon="Captions" class="size-3.5" />
						{t('generateCaptions')}
					</Button>
					{#if captionError}
						<div class="text-xs font-medium text-destructive">{captionError}</div>
					{/if}
					<div
						class="rounded-lg border border-dashed border-border bg-sidebar-accent p-2 text-xs leading-relaxed text-muted-foreground"
					>
						Captions are placed on a new "Captions" subtitle track at the playhead. Double-click any
						caption to edit its text, or drag it to reposition.
					</div>
				</div>
			{:else}
				<div class="p-4">
					{#if activeTab === 'effects'}
						<div class="mb-4 space-y-2" data-custom-effects-section>
							<div class="flex items-center justify-between gap-2">
								<span class="text-xs font-medium text-foreground">{t('customEffects')}</span>
								<div class="flex items-center gap-1">
									<button
										type="button"
										class="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
										aria-label={t('importCustomEffectsJson')}
										title={t('importCustomEffectsJson')}
										data-custom-effect-import
										onclick={() => customEffectImportInput?.click()}
									>
										<Icon icon="Upload" class="size-3.5" />
									</button>
									<button
										type="button"
										class="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
										aria-label={t('exportCustomEffectsJson')}
										title={t('exportCustomEffectsJson')}
										disabled={customEffects.length === 0}
										data-custom-effect-export
										onclick={exportCustomEffects}
									>
										<Icon icon="Download" class="size-3.5" />
									</button>
								</div>
							</div>
							<Button
								variant="outline"
								size="sm"
								class="w-full gap-1.5 text-xs"
								data-custom-effect-create
								onclick={openCreateCustomEffect}
							>
								<Icon icon="Plus" class="size-3.5" />
								{t('createCustomEffect')}
							</Button>
							{#if customEffects.length === 0}
								<p class="text-xs leading-relaxed text-muted-foreground">
									{t('customEffectsEmpty')}
								</p>
							{:else}
								<div class="space-y-1" data-custom-effect-list>
									{#each customEffects as preset (preset.id)}
										<div
											class="rounded-lg border border-transparent bg-sidebar-accent p-1.5"
											data-custom-effect-row={preset.id}
										>
											<div class="flex items-center gap-1">
												<button
													type="button"
													draggable="true"
													class="flex min-w-0 flex-1 items-center gap-2 text-left"
													onclick={() => {
														sound.select();
														onApplyCustomEffect(preset.id);
													}}
													ondragstart={(event) => handleCustomEffectDragStart(event, preset)}
													title={customEffectCssFilter(preset.params, 100)}
													data-custom-effect-apply={preset.id}
												>
													<span
														class="relative size-8 shrink-0 overflow-hidden rounded-md border border-border bg-black"
														aria-hidden="true"
													>
														<span
															class="absolute inset-0 block"
															style={`filter: ${customEffectCssFilter(preset.params, 100)}; background: radial-gradient(circle at 25% 30%, #ff9f43 0%, transparent 45%), radial-gradient(circle at 78% 24%, #4dabf7 0%, transparent 45%), radial-gradient(circle at 58% 82%, #d63384 0%, transparent 48%), linear-gradient(135deg, #2b2d42, #8d99ae);`}
														></span>
													</span>
													<span class="min-w-0">
														<span class="block truncate text-xs font-medium text-sidebar-foreground">
															{preset.name}
														</span>
														<span class="block truncate text-[10px] text-muted-foreground">
															{customEffectCssFilter(preset.params, 100) === 'none'
																? t('customEffectNeutral')
																: customEffectCssFilter(preset.params, 100)}
														</span>
													</span>
												</button>
												<button
													type="button"
													class="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
													aria-label={`${t('edit')} ${preset.name}`}
													data-custom-effect-edit={preset.id}
													onclick={() => openEditCustomEffect(preset)}
												>
													<Icon icon="Pencil" class="size-3.5" />
												</button>
												<button
													type="button"
													class="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-destructive"
													aria-label={`${t('delete')} ${preset.name}`}
													data-custom-effect-delete={preset.id}
													onclick={() => {
														sound.select();
														deletingCustomEffectId = preset.id;
													}}
												>
													<Icon icon="Trash" class="size-3.5" />
												</button>
											</div>
											{#if deletingCustomEffectId === preset.id}
												<div class="mt-1.5 flex items-center justify-end gap-1">
													<span class="text-[10px] text-muted-foreground">
														{t('customEffectDeleteConfirm')}
													</span>
													<Button
														variant="destructive"
														size="sm"
														class="h-6 px-2 text-[11px]"
														data-custom-effect-confirm-delete={preset.id}
														onclick={() => confirmDeleteCustomEffect(preset.id)}
													>
														{t('delete')}
													</Button>
													<Button
														variant="ghost"
														size="sm"
														class="h-6 px-2 text-[11px]"
														data-custom-effect-cancel-delete
														onclick={() => (deletingCustomEffectId = null)}
													>
														{t('cancel')}
													</Button>
												</div>
											{/if}
										</div>
									{/each}
								</div>
							{/if}
							{#if customEffectError}
								<p class="text-xs text-destructive" role="alert" data-custom-effect-import-error>
									{customEffectError}
								</p>
							{/if}
							<input
								bind:this={customEffectImportInput}
								type="file"
								accept=".json,application/json"
								class="hidden"
								onchange={handleCustomEffectImportChange}
							/>
						</div>
					{/if}
					{#if resourceTabs.includes(activeTab) && resourceCategories.length > 2}
						<div class="mb-2 flex flex-wrap gap-1">
							{#each resourceCategories as category (category)}
								<button
									type="button"
									class={cn(
										'rounded-full border px-2 py-0.5 text-xs font-medium transition-colors',
										resourceCategory === category
											? 'border-primary bg-primary/15 text-foreground'
											: 'border-border text-muted-foreground hover:text-foreground'
									)}
									onclick={() => (resourceCategory = category)}
								>
									{t(category)}
								</button>
							{/each}
						</div>
					{/if}
					<div class="grid grid-cols-2 gap-1.5">
						{#each visibleResources as resource (resource.id)}
							<button
								draggable="true"
								class="flex flex-col items-center justify-center gap-1.5 overflow-hidden rounded-lg border border-transparent bg-sidebar-accent p-2 transition-all hover:border-border-strong hover:bg-sidebar-accent"
								ondragstart={(event) => handleResourceDragStart(event, resource)}
								onclick={() => {
									sound.select();
									onResourceApply(resource);
								}}
								title={`${t(resource.name)}${resource.category ? ` · ${t(resource.category)}` : ''}`}
							>
								{#if resource.thumbnailUrl}
									<img
										src={resource.thumbnailUrl}
										alt={t(resource.name)}
										class="aspect-video w-full rounded-lg object-cover"
									/>
								{:else if resourceTabs.includes(activeTab)}
									<span
										class="effect-preview aspect-video w-full rounded-lg"
										class:preview-motion={resource.category === 'motion'}
										class:preview-stylize={resource.category === 'stylize'}
										class:preview-lens={resource.category === 'lens'}
										class:preview-color={resource.category === 'color' ||
											resource.category === 'basic'}
										class:preview-bw={resource.category === 'bw' || resource.category === 'film'}
										aria-hidden="true"
									>
										<span></span>
									</span>
								{:else if activeTab === 'stickers' && resource.sticker}
									<span
										class="flex size-12 items-center justify-center text-foreground"
										aria-hidden="true"
									>
										{#if getSticker(resource.sticker).tintable}
											<svg viewBox="0 0 320 320" class="size-10">
												{@html getStickerSvg(resource.sticker)}
											</svg>
										{:else}
											<span class="text-[28px] leading-none">{getSticker(resource.sticker).glyph}</span>
										{/if}
									</span>
								{:else}
									<Icon icon="Sparkles" class="size-5 text-muted-foreground" />
								{/if}
								<span class="max-w-full truncate text-xs font-medium text-sidebar-foreground"
									>{t(resource.name)}</span
								>
								{#if resource.category}
									<span class="max-w-full truncate text-xs text-muted-foreground">
										{t(resource.category)}
									</span>
								{/if}
							</button>
						{/each}
					</div>
				</div>
			{/if}
		</div>

		{#if importError}
			<div
				class="shrink-0 border-t border-destructive/20 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
			>
				{importError}
			</div>
		{/if}
	</div>
	<CustomEffectDialog
		bind:open={customEffectDialogOpen}
		preset={editingCustomEffect}
		onSave={handleSaveCustomEffect}
	/>
	<UnusedMediaDialog
		bind:open={unusedMediaDialogOpen}
		assets={unusedMediaAssets}
		onConfirm={deleteUnusedMedia}
	/>
</aside>

<style>
	.effect-preview {
		position: relative;
		overflow: hidden;
		background: var(--hw-well);
		border: 1px solid var(--hw-border);
	}

	.effect-preview span {
		position: absolute;
		inset: 18%;
		border-radius: 3px;
		background: var(--hw-border-strong);
		animation: preview-drift 2.4s ease-in-out infinite alternate;
	}

	:global(.effect-preview.preview-stylize) {
		background: var(--hw-wash-strong);
		filter: hue-rotate(0deg);
		animation: preview-hue 3s linear infinite;
	}

	:global(.effect-preview.preview-lens) {
		background: var(--hw-hover);
		filter: blur(0.4px);
	}

	:global(.effect-preview.preview-motion span) {
		animation: preview-slide 1.6s ease-in-out infinite alternate;
	}

	:global(.effect-preview.preview-color) {
		background: var(--hw-wash);
	}

	:global(.effect-preview.preview-bw) {
		background: color-mix(in srgb, var(--hw-ink) 24%, var(--hw-well));
	}

	@keyframes preview-drift {
		from {
			transform: translateX(-8%) scale(0.92);
			opacity: 0.6;
		}
		to {
			transform: translateX(8%) scale(1.05);
			opacity: 1;
		}
	}

	@keyframes preview-slide {
		from {
			transform: translateX(-22%);
		}
		to {
			transform: translateX(22%);
		}
	}

	@keyframes preview-hue {
		from {
			filter: hue-rotate(0deg);
		}
		to {
			filter: hue-rotate(360deg);
		}
	}
</style>
