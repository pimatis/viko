<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import Navbar from '../../components/editor/Navbar.svelte';
	import Player from '../../components/editor/Player.svelte';
	import PropertiesPanel from '../../components/editor/PropertiesPanel.svelte';
	import Sidebar from '../../components/editor/Sidebar.svelte';
	import AudioMixer from '../../components/editor/AudioMixer.svelte';
	import SourceMonitor from '../../components/editor/SourceMonitor.svelte';
	import Timeline from '../../components/editor/Timeline.svelte';
	import CaptionEditor from '../../components/editor/CaptionEditor.svelte';
	import Toolbar from '../../components/editor/Toolbar.svelte';
	import GuideTour from '../../components/editor/GuideTour.svelte';
	import StartPanel from '../../components/editor/StartPanel.svelte';
	import CommandPalette from '../../components/editor/CommandPalette.svelte';
	import ProjectNotice from '../../components/editor/ProjectNotice.svelte';
	import ContextHelp from '../../components/editor/ContextHelp.svelte';
	import NextStepHint from '../../components/editor/NextStepHint.svelte';
	import BrandKitDialog from '../../components/editor/BrandKitDialog.svelte';
	import PwaNotices from '../../components/editor/PwaNotices.svelte';
	import RestoreProjectPrompt from '../../components/editor/RestoreProjectPrompt.svelte';
	import NewProjectDialog from '../../components/editor/dialogs/NewProjectDialog.svelte';
	import SaveTemplateDialog from '../../components/editor/dialogs/SaveTemplateDialog.svelte';
	import NestedSequenceEditor from '../../components/editor/NestedSequenceEditor.svelte';
	import ProjectSettingsDialog from '../../components/editor/dialogs/ProjectSettingsDialog.svelte';
	import ShortcutsDialog from '../../components/editor/dialogs/ShortcutsDialog.svelte';
	import ClipSearchDialog from '../../components/editor/dialogs/ClipSearchDialog.svelte';
	import VersionHistoryDialog from '../../components/editor/dialogs/VersionHistoryDialog.svelte';
	import ExportDialog from '../../components/editor/dialogs/ExportDialog.svelte';
	import ChaptersPanel from '../../components/editor/ChaptersPanel.svelte';
	import MarkersPanel from '../../components/editor/MarkersPanel.svelte';
	import QuickEditWizard from '../../components/editor/QuickEditWizard.svelte';
	import VoiceoverRecorder from '../../components/editor/VoiceoverRecorder.svelte';
	import CameraRecorder from '../../components/editor/CameraRecorder.svelte';
	import ScreenRecorder from '../../components/editor/ScreenRecorder.svelte';
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { Progress } from '$lib/components/ui/progress';
	import { useShortcuts } from '$lib/shortcuts';
	import { EditorState } from '$lib/editor/state.svelte';
	import { brand } from '$lib/editor/brand.svelte';
	import { nextStep } from '$lib/editor/next-step.svelte';
	import { t } from '$lib/i18n/index.svelte';

	const editor = new EditorState();
	editor.init();

	const selectedClipKind = $derived.by(() => {
		const clip = editor.selectedClip;
		if (!clip) return '';
		if (editor.selectedClipIsAudio) return t('audio');
		if (clip.caption) return t('caption');
		if (clip.textStyle) return t('text');
		if (clip.shapeStyle) return t('shape');
		if (clip.sticker) return t('sticker');
		return t('video');
	});

	// bumping this key replays the welcome tour from the help menu
	let replayKey = $state(0);
	// caption editor starts folded into a slim bar and opens on demand
	let captionEditorOpen = $state(false);
	let lastCaptionCount = editor.captionSegments.length;
	let voiceoverRecording = $state(false);
	let voiceoverRecorder = $state<{ start: () => void } | null>(null);
	let cameraRecorder = $state<{ start: () => void } | null>(null);
	let screenRecorder = $state<{ start: () => void } | null>(null);
	let screenIncludeSystemAudio = $state(true);

	function startVoiceoverRecording() {
		voiceoverRecorder?.start();
	}

	function startCameraRecording() {
		cameraRecorder?.start();
	}

	function startScreenRecording() {
		screenRecorder?.start();
	}

	$effect(() => {
		const count = editor.captionSegments.length;
		if (count > lastCaptionCount) captionEditorOpen = true;
		lastCaptionCount = count;
	});

	function replayTour() {
		replayKey += 1;
	}

	// Phones start with the workspace visible; the sidebar opens on demand.
	onMount(() => {
		if (window.innerWidth < 768) editor.sidebarOpen = false;
		void brand.load();
		// pull the lazy export chunks into the service worker cache now, so an
		// export still works after the network is gone
		void import('$lib/export').then((mod) => mod.warmOfflineExport());
	});
</script>

<div
	class="flex h-[100dvh] w-full flex-col overflow-hidden bg-background max-md:pb-[calc(4rem+env(safe-area-inset-bottom,0px))]"
	use:useShortcuts={editor.paletteBindings}
>
	<input
		bind:this={editor.openProjectInput}
		type="file"
		accept=".viko,.json,application/json"
		class="hidden"
		onchange={(e) => editor.handleProjectFileChange(e)}
	/>
	<input
		bind:this={editor.mediaInput}
		type="file"
		accept="video/*,audio/*,image/*"
		multiple
		class="hidden"
		onchange={(e) => {
			const files = Array.from(e.currentTarget.files ?? []);
			e.currentTarget.value = '';
			void editor.importStartPanelFiles(files);
		}}
	/>
	<GuideTour onEnsureSidebarOpen={() => (editor.sidebarOpen = true)} {replayKey} />
	<PwaNotices />
	{#if editor.memoryWarning}
		<div
			role="alert"
			class="fixed top-14 left-1/2 z-[98] flex w-[min(38rem,calc(100vw-1rem))] -translate-x-1/2 items-start gap-2.5 rounded-lg border border-amber-500/60 bg-card px-3 py-2.5 shadow-xl"
		>
			<Icon icon="TriangleAlert" class="mt-0.5 size-4 shrink-0 text-amber-400" />
			<div class="min-w-0 flex-1">
				<p class="text-xs font-medium text-foreground">{t('lowMemory')}</p>
				<p class="mt-0.5 text-xs text-muted-foreground">{editor.memoryWarning}</p>
			</div>
			<div class="flex shrink-0 items-center gap-1">
				<Button size="sm" variant="secondary" onclick={() => void editor.saveProject()}>{t('saveNow')}</Button>
				<button
					type="button"
					class="rounded p-1 text-muted-foreground hover:text-foreground"
					onclick={() => editor.dismissMemoryWarning()}
					aria-label={t('dismissMemoryWarning')}
				>
					<Icon icon="X" class="size-3.5" />
				</button>
			</div>
		</div>
	{/if}
	{#if editor.isSyncingClips}
		<section
			class="fixed top-16 left-1/2 z-[97] w-[min(22rem,calc(100vw-1.5rem))] -translate-x-1/2 rounded-lg border border-border bg-card px-4 py-3 shadow-xl"
			role="status"
			aria-live="polite"
			aria-label={t('syncingClips')}
			data-clip-sync-progress={editor.clipSyncProgress}
		>
			<div class="mb-1.5 flex items-center justify-between gap-3 text-xs">
				<span class="truncate font-medium text-foreground">{t('syncingClips')}</span>
				<span class="shrink-0 text-muted-foreground tabular-nums">{editor.clipSyncProgress}%</span>
			</div>
			<Progress value={editor.clipSyncProgress} max={100} />
			<div class="mt-2 flex justify-end">
				<Button size="sm" variant="secondary" onclick={() => editor.cancelClipSync()}>
					{t('cancel')}
				</Button>
			</div>
		</section>
	{/if}
	{#if editor.importProgress}
		<section
			class="fixed top-16 left-1/2 z-[97] w-[min(22rem,calc(100vw-1.5rem))] -translate-x-1/2 rounded-lg border border-border bg-card px-4 py-3 shadow-xl"
			role="status"
			aria-live="polite"
			aria-label={t('mediaImportProgress')}
		>
			<div class="mb-1.5 flex items-center justify-between gap-3 text-xs">
				<span class="truncate font-medium text-foreground">{t('xLoadingName', { name: editor.importProgress.name })}</span>
				<span class="shrink-0 text-muted-foreground tabular-nums">
					{t('xOfTotal', { done: Math.min(editor.importProgress.done + 1, editor.importProgress.total), total: editor.importProgress.total })}
				</span>
			</div>
			<Progress
				value={editor.importProgress.total > 0
					? Math.round(((editor.importProgress.done + 0.5) / editor.importProgress.total) * 100)
					: 0}
				max={100}
			/>
			<p class="mt-1.5 text-xs text-muted-foreground">
				{t('readingFileInfoAndPreviewYouCanKeepWorking')}
			</p>
		</section>
	{/if}
	<Navbar
		bind:projectName={editor.projectName}
		bind:zoom={editor.zoom}
		canUndo={editor.canUndo}
		canRedo={editor.canRedo}
		isSaved={editor.isSaved}
		isSaving={editor.isSaving}
		autoSaveEnabled={editor.autoSaveEnabled}
		bind:exportQuality={editor.exportQuality}
		exportResolution={editor.exportResolution}
		isExporting={editor.isExporting}
		exportQualities={editor.EXPORT_QUALITIES}
		exportPresetLabel={editor.exportPresetLabel}
		onExportQualityChange={(id) => editor.handleExportQualityChange(id)}
		onExportPresetChange={(id) => editor.handleExportPresetChange(id)}
		exportPresetId={editor.exportPresetId}
		exportPercent={editor.exportPercent}
		exportEtaSeconds={editor.exportEtaSeconds}
		exportQueueCount={editor.exportJobCounts.pending}
		onOpenExportSettings={() => editor.openExportDialog()}
		onCancelExport={() => editor.cancelExport()}
		onExport={() => void editor.handleExportVideo()}
		isCapturingFrame={editor.isCapturingFrame}
		onCaptureFrame={(fmt) => editor.handleCaptureFrame(fmt)}
		onAddFrameToMediaBin={() => editor.handleAddFrameToMediaBin()}
		onNewProject={() => (editor.newProjectDialogOpen = true)}
		onOpenProject={() => editor.openProjectInput?.click()}
		onSave={() => void editor.saveProject()}
		onSaveAs={() => editor.downloadProject()}
		onAutoSaveToggle={(enabled) => (editor.autoSaveEnabled = enabled)}
		onShowVersionHistory={() => {
			editor.versionSearchQuery = '';
			editor.historyDialogOpen = true;
			void editor.loadVersionHistory();
		}}
		onShowShortcuts={() => (editor.shortcutsDialogOpen = true)}
		onProjectNameChange={() => (editor.isSaved = false)}
		onUndo={() => editor.requestTimelineCommand('undo')}
		onRedo={() => editor.requestTimelineCommand('redo')}
		onFitTimeline={() => editor.requestTimelineCommand('fit-timeline')}
		fitTimelineLabel={editor.timelineFitLabel}
		onToggleSidebar={() => editor.toggleSidebar()}
		masterVolume={editor.mixerMasterVolume}
		onMasterVolume={(volume) => editor.handleMixerMasterVolume(volume)}
		frameRate={editor.frameRate}
		onOpenProjectSettings={() => (editor.projectSettingsOpen = true)}
		lastProjectName={editor.lastProjectName}
		onReplayTour={replayTour}
		onOpenQuickEdit={() => (editor.quickEditOpen = true)}
		onOpenBrandKit={() => (editor.brandKitOpen = true)}
		sourceMonitorOpen={editor.sourceMonitorOpen}
		onToggleSourceMonitor={() => editor.toggleSourceMonitor()}
		isPlaying={editor.isPlaying}
	/>

	<div class="relative flex min-h-0 flex-1">
		<Sidebar
			bind:open={editor.sidebarOpen}
			bind:mediaAssets={editor.mediaAssets}
			bind:mediaFolders={editor.mediaFolders}
			usedAssetIds={editor.usedAssetIds}
			resources={editor.editorResources}
			captionPresets={editor.CAPTION_PRESETS}
			customEffects={editor.customEffects}
			onApplyCustomEffect={(presetId) => editor.applyCustomEffect(presetId)}
			onSaveCustomEffect={(id, input) => editor.saveCustomEffect(id, input)}
			onDeleteCustomEffect={(id) => editor.deleteCustomEffect(id)}
			onImportCustomEffects={(raw) => editor.importCustomEffects(raw)}
			onToggle={() => editor.toggleSidebar()}
			onMediaAssetsChange={(assets) => editor.handleMediaAssetsChange(assets)}
			onDeleteUnusedMedia={(assetIds) => editor.deleteUnusedMediaAssets(assetIds)}
			onImportProgress={(progress) => {
				editor.importProgress = progress;
			}}
			onMediaFoldersChange={(folders) => editor.handleMediaFoldersChange(folders)}
			onAssetApply={(asset) => editor.dropMediaAsset(asset.id, '', editor.currentTime, true)}
			onAssetSelect={(id) => editor.openSourceMonitor(id)}
			onResourceApply={(resource) => editor.applyResource(resource)}
			onAddLowerThird={(presetId) => editor.addLowerThird(presetId)}
			onCreateText={() => editor.createDefaultText()}
			onGenerateCaptions={(payload) => {
				captionEditorOpen = true;
				editor.handleGenerateCaptions(payload);
			}}
			onTranscribeMedia={(presetId) => void editor.handleTranscribeMedia(presetId)}
			onTranscribeLanguageChange={(language) => editor.handleTranscribeLanguageChange(language)}
			onTranscribeModelChange={(model) => editor.handleTranscribeModelChange(model)}
			onRelinkAsset={(assetId) => editor.handleRelinkAsset(assetId)}
			onVoiceoverRecord={startVoiceoverRecording}
			onCameraRecord={startCameraRecording}
			onScreenRecord={startScreenRecording}
			bind:screenIncludeSystemAudio
			onDestructiveAction={() => editor.autosaveAfterDestructiveAction()}
			comments={editor.comments}
			currentTime={editor.currentTime}
			onAddComment={(text, author) => editor.handleAddComment(text, author)}
			onUpdateComment={(id, text, author) => editor.handleUpdateComment(id, text, author)}
			onRemoveComment={(id) => editor.handleRemoveComment(id)}
			onJumpToComment={(id) => editor.handleJumpToComment(id)}
			projects={editor.libraryProjects}
			activeProjectId={editor.activeLibraryProjectId}
			projectsBusy={editor.libraryBusy}
			projectsReady={editor.libraryLoaded}
			onSaveActiveProject={() => void editor.saveCurrentProjectToLibrary()}
			onSaveTemplate={() => (editor.saveTemplateDialogOpen = true)}
			onOpenLibraryProject={(id) => void editor.openLibraryProject(id)}
			onDuplicateLibraryProject={(id) => void editor.duplicateLibraryProjectById(id)}
			onRenameLibraryProject={(id, name) => void editor.renameLibraryProjectById(id, name)}
			onDeleteLibraryProject={(id) => void editor.deleteLibraryProjectById(id)}
			onNewProject={() => (editor.newProjectDialogOpen = true)}
			transcribing={editor.isTranscribing}
			transcribeProgress={editor.transcribeProgress}
			transcribeFileName={editor.transcribeFileName}
			transcribeError={editor.transcribeError}
			transcribeLanguage={editor.transcribeLanguage}
			transcribeModel={editor.transcribeModel}
		/>

		<div class="relative flex min-h-0 min-w-0 flex-1 flex-col">
			<Toolbar
				bind:activeTool={editor.activeTool}
				bind:snappingEnabled={editor.snappingEnabled}
				bind:zoom={editor.zoom}
				rippleMode={editor.rippleMode}
				onRippleModeToggle={(enabled) => editor.handleRippleModeToggle(enabled)}
				hasInOutPoints={editor.playbackRange.hasRange}
				onSetInPoint={() => editor.handleSetInPoint()}
				onSetOutPoint={() => editor.handleSetOutPoint()}
				onClearInOutPoints={() => editor.handleClearInOutPoints()}
				sourceMonitorOpen={editor.sourceMonitorOpen}
				onSourceMonitorToggle={() => editor.toggleSourceMonitor()}
				mixerOpen={editor.mixerOpen}
				chaptersOpen={editor.chaptersPanelOpen}
				onChaptersToggle={() => editor.toggleChaptersPanel()}
				markersOpen={editor.markersPanelOpen}
				onMarkersToggle={() => editor.toggleMarkersPanel()}
				onMixerToggle={() => editor.toggleMixer()}
				onOpenQuickEdit={() => (editor.quickEditOpen = true)}
				onOpenBrandKit={() => (editor.brandKitOpen = true)}
				onOpenClipSearch={() => editor.openClipSearch()}
				{voiceoverRecording}
				onVoiceoverRecord={startVoiceoverRecording}
				fitTimelineLabel={editor.timelineFitLabel}
				onFitTimeline={() => editor.requestTimelineCommand('fit-timeline')}
				onZoomToSelection={() => editor.requestTimelineCommand('zoom-to-selection')}
				canZoomToSelection={editor.selectedClipIds.length > 0 || Boolean(editor.selectedClipId)}
				/>
			<SourceMonitor
				bind:open={editor.sourceMonitorOpen}
				asset={editor.sourceAsset}
				bind:currentTime={editor.sourceTime}
				bind:isPlaying={editor.sourceIsPlaying}
				bind:inPoint={editor.sourceInPoint}
				bind:outPoint={editor.sourceOutPoint}
				bind:root={editor.sourceMonitorRootEl}
				onClose={() => editor.closeSourceMonitor()}
				onPlaybackChange={(playing) => (editor.sourceIsPlaying = playing)}
				onSetInPoint={() => editor.setSourceInPoint()}
				onSetOutPoint={() => editor.setSourceOutPoint()}
				onClearInOut={() => editor.clearSourceInOutPoints()}
				onInsert={() => editor.insertFromSourceMonitor()}
			/>
			<div class="relative flex min-h-0 min-w-0 flex-1 flex-col">
				<Player
					bind:currentTime={editor.currentTime}
					bind:isPlaying={editor.isPlaying}
					bind:selectedClipId={editor.selectedClipId}
					bind:aspectRatio={editor.playerAspectRatio}
					bind:aspectRatioMode={editor.aspectRatioMode}
					onAspectSettingsChange={() => editor.handleAspectSettingsChange()}
					frameRate={editor.frameRate}
					startTimecode={editor.startTimecode}
					duration={editor.timelineContentEnd}
					tracks={editor.tracks}
					mediaAssets={editor.mediaAssets}
					burnIn={editor.captionBurnIn}
					karaokeStyle={editor.captionKaraoke && editor.captionBurnIn
						? editor.getKaraokeCaptionStyle()
						: null}
					blurFillEnabled={editor.blurFillEnabled}
					blurFillStrength={editor.blurFillStrength}
					canvasBackgroundColor={editor.canvasBackgroundColor}
					canvasBackgroundGapsOnly={editor.canvasBackgroundGapsOnly}
					bind:playbackRate={editor.playbackRate}
					bind:loopEnabled={editor.loopEnabled}
					playbackRange={editor.playbackRange}
					onVisualUpdate={(clipId, update) => editor.requestVisualUpdate(clipId, update)}
					onTitleTextChange={(clipId, text) => editor.updateTitleText(clipId, text)}
					onNotice={(message) => (editor.projectNotice = message)}
				/>
				{#if editor.mixerOpen}
					<AudioMixer
						tracks={editor.tracks}
						mediaAssets={editor.mediaAssets}
						masterVolume={editor.mixerMasterVolume}
						onMasterVolume={(vol) => editor.handleMixerMasterVolume(vol)}
						loudnessEnabled={editor.loudnessNormalizationEnabled}
						loudnessTargetLufs={editor.loudnessTargetLufs}
						loudnessMeasuredLufs={editor.loudnessMeasuredLufs}
						loudnessGainDb={editor.loudnessGainDb}
						loudnessMeasuring={editor.loudnessMeasuring}
						loudnessStatus={editor.loudnessMeasurementStatus}
						onLoudnessEnabledChange={(enabled) => editor.handleLoudnessNormalizationEnabled(enabled)}
						onLoudnessTargetChange={(target) => editor.handleLoudnessTargetChange(target)}
						onMeasureLoudness={() => void editor.measureTimelineLoudness()}
						peakLimiterEnabled={editor.peakLimiterEnabled}
						peakLimiterCeilingDb={editor.peakLimiterCeilingDb}
						onPeakLimiterEnabledChange={(enabled) => editor.handlePeakLimiterEnabled(enabled)}
						onPeakLimiterCeilingChange={(ceilingDb) => editor.handlePeakLimiterCeilingChange(ceilingDb)}
						onTrackVolume={(trackId, vol) => editor.handleMixerTrackVolume(trackId, vol)}
						onTrackPan={(trackId, pan) => editor.handleMixerTrackPan(trackId, pan)}
						onTrackEffects={(trackId, patch) => editor.handleMixerTrackEffects(trackId, patch)}
						onToggleMute={(trackId) => editor.handleMixerToggleMute(trackId)}
						onResetTrack={(trackId) => editor.handleMixerResetTrack(trackId)}
						onResetMaster={() => editor.handleMixerResetMaster()}
						onClose={() => (editor.mixerOpen = false)}
					/>
				{/if}
			</div>
			<CaptionEditor
				bind:open={captionEditorOpen}
				segments={editor.captionSegments}
				captionStyle={editor.captionStyle}
				burnIn={editor.captionBurnIn}
				onChange={(segments) => editor.handleCaptionSegmentsChange(segments)}
				onStyleChange={(style, positionY) => editor.applyCaptionStyle(style, positionY)}
				onBurnInChange={(enabled) => editor.setCaptionBurnIn(enabled)}
				karaoke={editor.captionKaraoke}
				highlightColor={editor.captionHighlightColor}
				onKaraokeChange={(enabled) => editor.setCaptionKaraoke(enabled)}
				onHighlightColorChange={(color) => editor.setCaptionHighlightColor(color)}
				onSeek={(time) => (editor.currentTime = time)}
				onDeleteWords={(ranges) => editor.applyTranscriptCut(ranges)}
				onCleanFillers={(payload) => editor.applyFillerCleanup(payload)}
				onBalanceCaptions={() => editor.handleBalanceCaptionLines()}
				onReplaceCaptions={(search, replacement) =>
					editor.handleReplaceCaptionText(search, replacement)}
				onCreateChapters={(chapters) => editor.addChapterMarkers(chapters)}
				onDestructiveAction={() => editor.autosaveAfterDestructiveAction()}
				captionTracks={editor.captionTrackOptions}
				activeCaptionTrackId={editor.activeCaptionTrackId}
				onCaptionTrackChange={(trackId) => editor.setCaptionTrack(trackId)}
				onCaptionVisibilityChange={(trackId, visible) =>
					editor.setCaptionTrackVisible(trackId, visible)}
				onCaptionOffsetChange={(trackId, offset) => editor.setCaptionTrackOffset(trackId, offset)}
				translationTarget={editor.translateTargetLanguage}
				onTranslationTargetChange={(language) => editor.handleTranslateTargetChange(language)}
				translating={editor.isTranslatingCaptions}
				translateProgress={editor.translateProgress}
				translateFileName={editor.translateFileName}
				translateError={editor.translateError}
				translatePhase={editor.translatePhase}
				translateCompleted={editor.translateCompleted}
				translateTotal={editor.translateTotal}
				onTranslate={() => void editor.handleTranslateCaptions()}
				onCancelTranslate={() => editor.handleCancelTranslation()}
			/>
		</div>

		{#if editor.propertiesPanelOpen}
			<div
				data-properties-panel
				class="flex w-[300px] shrink-0 flex-col border-l border-border bg-sidebar max-xl:absolute max-xl:top-9 max-xl:right-0 max-xl:bottom-0 max-xl:z-40 max-xl:w-[320px] max-xl:safe-bottom max-xl:shadow-2xl"
			>
				<div
					class="flex h-10 shrink-0 items-center gap-1 border-b border-border bg-sidebar pr-1 pl-3"
				>
					<span class="shrink-0 text-xs font-medium text-foreground">{t('properties')}</span>
					{#if editor.selectedClip}
						<span
							class="min-w-0 flex-1 truncate text-xs text-muted-foreground"
							title={editor.selectedClip.name}
						>
							{editor.selectedClip.name}
						</span>
						<span
							class="shrink-0 rounded border border-border px-1 text-[10px] leading-4 font-medium text-muted-foreground"
						>
							{selectedClipKind}
						</span>
					{:else}
						<span class="flex-1"></span>
					{/if}
					<ContextHelp topic="properties" align="end" />
					<Button
						variant="ghost"
						size="icon-xs"
						class="text-muted-foreground hover:text-foreground"
						onclick={() => (editor.propertiesPanelOpen = false)}
						aria-label={t('closeProperties')}
						title={t('closeProperties')}
					>
						<Icon icon="X" class="size-3.5" />
					</Button>
				</div>
				<PropertiesPanel
					clip={editor.selectedClip}
					isAudioClip={editor.selectedClipIsAudio}
					clipTime={editor.playerClipTime}
					projectAspectRatio={editor.playerAspectRatio}
					projectFrameRate={editor.frameRate}
					projectResolution={editor.exportResolution}
					selectedVisualClipCount={editor.selectedVisualClips.length}
					onApplyLayout={(presetId) => editor.applyLayoutPreset(presetId)}
					onAlignVisual={(anchor) => editor.alignSelectedVisualClips(anchor)}
					onPropertyChange={(clipId, updater, historyLabel) =>
						editor.handleClipStyleChange(clipId, updater, historyLabel)}
					onClipStyleChange={(clipId, updater) => editor.handleClipStyleChange(clipId, updater)}
					onApplyClipStylePreset={(presetId) => editor.handleApplyClipStylePreset(presetId)}
					onVisualUpdate={(clipId, update) => editor.requestVisualUpdate(clipId, update)}
					onToggleReverse={(clipId) => editor.handleToggleClipReversed(clipId)}
					onSlipClip={(direction, step) => editor.handleSlipClip(direction, step)}
					rollTarget={editor.selectedClipRoll}
					onRollClip={(direction, step) => editor.handleRollClip(direction, step)}
					timingLocked={editor.selectedClipTrackLocked}
					onOpenTiming={(clipId) => editor.handleOpenClipTiming(clipId)}
					onOpenReplaceMedia={(clipId) => editor.handleOpenClipReplaceMedia(clipId)}
					onAddKeyframe={(clipId, prop, val, time) =>
						editor.handleAddKeyframe(clipId, prop, val, time)}
					onAddKeyframes={(clipId, props, time) => editor.handleAddKeyframes(clipId, props, time)}
					onRemoveKeyframesAtTime={(clipId, time) =>
						editor.handleRemoveKeyframesAtTime(clipId, time)}
					onUpdateKeyframe={(clipId, keyframeId, update) =>
						editor.handleUpdateKeyframe(clipId, keyframeId, update)}
					onSpeedCurveChange={(clipId, points) => editor.handleSpeedCurveChange(clipId, points)}
					onApplySpeedPreset={(speed) => editor.handleApplySpeedPreset(speed)}
					onApplySpeedRampPreset={(presetId) => editor.handleApplySpeedRampPreset(presetId)}
					onApplyKenBurns={(presetId) => editor.handleApplyKenBurns(presetId)}
					onClearKenBurns={() => editor.handleClearKenBurns()}
					onApplyMotionPreset={(presetId) => editor.handleApplyMotionPreset(presetId)}
					onApplyClipColorLabel={(colorLabel) => editor.handleApplyClipColorLabel(colorLabel)}
					onSetTransition={(clipId, presetId, duration) =>
						editor.handleSetTransition(clipId, presetId, duration)}
					onRemoveTransition={(clipId) => editor.handleRemoveTransition(clipId)}
					onEffectIntensity={(clipId, effectId, intensity) =>
						editor.handleEffectIntensity(clipId, effectId, intensity)}
					onRemoveEffect={(clipId, effectId) => editor.handleRemoveEffect(clipId, effectId)}
					matchSources={editor.matchSources}
					onMatchColor={(refId) => void editor.handleMatchColor(refId)}
					onAutoLevels={() => void editor.handleAutoLevels()}
					autoLeveling={editor.autoLeveling}
					onLutPreview={(lutId, canvas) => void editor.handleLutPreview(lutId, canvas)}
					matching={editor.matchingClipId === editor.selectedClipId}
					canNormalizeAudio={editor.selectedClipHasAudio}
					normalizing={editor.normalizing}
					clipNormalizeTargetLufs={editor.clipNormalizeTargetLufs}
					onClipNormalizeTargetChange={(targetLufs) =>
						editor.handleClipNormalizeTargetChange(targetLufs)}
					onNormalizeAudio={(clipId, targetLufs) =>
						void editor.handleNormalizeAudio(clipId, targetLufs)}
					onApplyAudioFadePreset={(edge, seconds) =>
						editor.handleApplyAudioFadePreset(edge, seconds)}
					onAudioEnhanceChange={(clipId, updater) =>
						editor.handleClipAudioEnhanceChange(clipId, updater)}
					audioCrossfade={editor.selectedClipAudioCrossfade}
					onApplyAudioCrossfade={(clipId, duration) =>
						editor.handleApplyAudioCrossfade(duration, [clipId])}
					onRemoveAudioCrossfade={(clipId) => editor.handleRemoveAudioCrossfade([clipId])}
					silenceThresholdDb={editor.silenceThresholdDb}
					silenceMinDuration={editor.silenceMinDuration}
					detectingSilence={editor.isDetectingSilence}
					onSilenceThresholdChange={(value) => (editor.silenceThresholdDb = value)}
					onSilenceMinDurationChange={(value) => (editor.silenceMinDuration = value)}
					onCutSilence={() => void editor.applySilenceCut()}
					onMarkSilences={() => void editor.applySilenceMarkers()}
					beatBpm={editor.activeBeatResult?.bpm ?? null}
					beatCount={editor.activeBeatResult?.beats.length ?? 0}
					detectingBeats={editor.isDetectingBeats}
					onDetectBeats={() => void editor.detectClipBeats()}
					onAddBeatMarkers={() => editor.addBeatMarkers()}
					onSplitAtBeats={() => editor.splitAtBeats()}
					canDetectScenes={editor.sceneTargetClipIds.length > 0}
					sceneThreshold={editor.sceneThreshold}
					detectingScenes={editor.isDetectingScenes}
					sceneProgress={editor.sceneDetectProgress}
					sceneCutCount={editor.scenePreview?.cuts.length ?? 0}
					onSceneThresholdChange={(value) => (editor.sceneThreshold = value)}
					onDetectScenes={() => void editor.detectScenes()}
					onCancelSceneDetection={() => editor.cancelSceneDetection()}
					onConfirmSceneSplits={() => editor.confirmSceneSplits()}
					onClearScenePreview={() => editor.clearScenePreview()}
					canDetectBlackFrames={editor.sceneTargetClipIds.length > 0}
					blackThreshold={editor.blackThreshold}
					blackMinDuration={editor.blackMinDuration}
					detectingBlackFrames={editor.isDetectingBlackFrames}
					blackProgress={editor.blackDetectProgress}
					blackFrameRanges={editor.blackFramePreviewRanges}
					onBlackThresholdChange={(value) => (editor.blackThreshold = value)}
					onBlackMinDurationChange={(value) => (editor.blackMinDuration = value)}
					onDetectBlackFrames={() => void editor.detectBlackFrames()}
					onCancelBlackFrameDetection={() => editor.cancelBlackFrameDetection()}
					linked={editor.selectedClipLinked}
					maskShape={editor.selectedClip?.mask?.shape}
					onToggleMask={(clipId) =>
						editor.handleToggleRegionMask(clipId, editor.selectedClip?.mask?.shape ?? 'rect')}
					onUpdateMask={(clipId, patch) => editor.handleUpdateRegionMask(clipId, patch)}
					onRemoveMask={(clipId) => editor.handleRemoveRegionMask(clipId)}
					onAutoReframeChange={(clipId, settings) =>
						void editor.handleAutoReframeChange(clipId, settings)}
					autoReframeProgress={
						editor.autoReframeClipId === editor.selectedClipId ? editor.autoReframeProgress : null
					}
					onMaskFollowChange={(clipId, follow) => void editor.handleMaskFollowChange(clipId, follow)}
					maskFollowProgress={
						editor.maskFollowClipId === editor.selectedClipId ? editor.maskFollowProgress : null
					}
					objectTrackSources={editor.objectTrackSources}
					onObjectTrackStart={(clipId, referenceClipId, strength) =>
						void editor.handleObjectTrackStart(clipId, referenceClipId, strength)}
					onObjectTrackCancel={() => editor.handleCancelObjectTrack()}
					objectTrackProgress={
						editor.objectTrackClipId === editor.selectedClipId ? editor.objectTrackProgress : null
					}
					backgroundRemovalBusy={editor.isRemovingBackground &&
						editor.backgroundRemovalClipId === editor.selectedClipId}
					backgroundRemovalProgress={editor.backgroundRemovalProgress}
					backgroundRemovalFileName={editor.backgroundRemovalFileName}
					backgroundRemovalPhase={editor.backgroundRemovalPhase}
					backgroundRemovalError={editor.backgroundRemovalClipId === editor.selectedClipId
						? editor.backgroundRemovalError
						: null}
					onGenerateBackgroundMask={(clipId) => void editor.handleGenerateBackgroundMask(clipId)}
					onCancelBackgroundRemoval={() => editor.handleCancelBackgroundRemoval()}
					selectedClipIds={editor.selectedClipIds}
					onColorPaste={(count) =>
						(editor.projectNotice = `Color pasted to ${count} clip${count === 1 ? '' : 's'}`)}
					hasStyleClipboard={editor.styleClipboard !== null}
					stylePasteGroups={editor.stylePasteGroups}
					onCopyProperties={(clipId) => editor.handleCopyClipProperties(clipId)}
					onPasteProperties={() => editor.handlePasteClipProperties()}
					onStylePasteGroupChange={(group, enabled) =>
						editor.setClipStylePasteGroup(group, enabled)}
					onUnlink={() => editor.selectedClip && editor.handleUnlinkClip(editor.selectedClip.id)}
				/>
			</div>
		{/if}
		{#if editor.markersPanelOpen}
			<MarkersPanel
				markers={editor.markers}
				currentTime={editor.currentTime}
				frameRate={editor.frameRate}
				startTimecode={editor.startTimecode}
				onJump={(id) => editor.handleJumpToMarker(id)}
				onAdd={(label) => editor.handleAddMarker(label)}
				onRename={(id, label) => editor.handleRenameMarker(id, label)}
				onRemove={(id) => editor.handleRemoveMarker(id)}
				onClose={() => editor.toggleMarkersPanel()}
			/>
		{/if}
	</div>

	<Timeline
		frameRate={editor.frameRate}
		startTimecode={editor.startTimecode}
		bind:currentTime={editor.currentTime}
		bind:zoom={editor.zoom}
		bind:selectedClipId={editor.selectedClipId}
		bind:tracks={editor.tracks}
		bind:isPlaying={editor.isPlaying}
		activeTool={editor.activeTool}
		snappingEnabled={editor.snappingEnabled}
		rippleMode={editor.rippleMode}
		markers={editor.markers}
		inOutPoints={editor.inOutPoints}
		playbackRange={editor.playbackRange}
		effectRequest={editor.effectRequest}
		clipInsertRequest={editor.clipInsertRequest}
		clipPropertyChangeRequest={editor.clipPropertyChangeRequest}
		clipPropertyBatchRequest={editor.clipPropertyBatchRequest}
		audioCrossfadeRequest={editor.audioCrossfadeRequest}
		clipColorLabelRequest={editor.clipColorLabelRequest}
		speedPresetRequest={editor.speedPresetRequest}
		speedRampRequest={editor.speedRampRequest}
		clipSplitRequest={editor.clipSplitRequest}
		trackCutRequest={editor.trackCutRequest}
		silenceCutRequest={editor.silenceCutRequest}
		sceneCutPreview={editor.scenePreviewTimes}
		blackRangePreview={editor.blackFramePreviewRanges}
		visualUpdateRequest={editor.visualUpdateRequest}
		commandRequest={editor.commandRequest}
		onEffectApplied={(label) => {
			editor.projectNotice = `${label} applied`;
			nextStep.show('nextStepAfterEffect', 'colour');
		}}
		onClipSelectionChange={(clipIds) => (editor.selectedClipIds = clipIds)}
		historyEpoch={editor.historyEpoch}
		bind:playbackRate={editor.playbackRate}
		loopEnabled={editor.loopEnabled}
		mediaAssets={editor.mediaAssets}
		onAddKeyframes={(clipId, props, time) => editor.handleAddKeyframes(clipId, props, time)}
		onRemoveKeyframesAtTime={(clipId, time) => editor.handleRemoveKeyframesAtTime(clipId, time)}
		onPropertiesOpen={() => (editor.propertiesPanelOpen = true)}
		duration={editor.timelineDuration}
		playbackEnd={editor.timelineContentEnd}
		onAssetDrop={(assetId, trackId, time) => editor.dropMediaAsset(assetId, trackId, time)}
		onResourceDrop={(resId, trackId, time) => editor.dropEditorResource(resId, trackId, time)}
		onTracksChange={(tracks) => editor.handleTracksChange(tracks)}
		onMarkersChange={(markers) => editor.handleMarkersChange(markers)}
		comments={editor.comments}
		onJumpToComment={(id) => editor.handleJumpToComment(id)}
		onInOutPointsChange={(points) => editor.handleInOutPointsChange(points)}
		onSetInPoint={() => editor.handleSetInPoint()}
		onSetOutPoint={() => editor.handleSetOutPoint()}
		onClearInOutPoints={() => editor.handleClearInOutPoints()}
		onHistoryAvailabilityChange={(undo, redo) => editor.handleHistoryAvailabilityChange(undo, redo)}
		onCreateTextAt={(trackId, time) => editor.handleCreateTextAt(trackId, time)}
		onAddTitle={() => editor.addTitle()}
		onAddShape={(kind) => editor.addShape(kind)}
		onSequenceEdit={(clipId) => editor.handleSequenceEdit(clipId)}
		onDestructiveAction={() => editor.autosaveAfterDestructiveAction()}
		onSyncClipsByAudio={() => void editor.syncSelectedClipsByAudio()}
		onNotice={(message) => (editor.projectNotice = message)}
	/>

	<VoiceoverRecorder
		bind:this={voiceoverRecorder}
		bind:recording={voiceoverRecording}
		currentTime={editor.currentTime}
		onRecorded={(payload) =>
			editor.addVoiceoverClip(payload.blob, payload.startTime, payload.duration)}
	/>

	<CameraRecorder
		bind:this={cameraRecorder}
		currentTime={editor.currentTime}
		onRecorded={(payload) =>
			editor.addCameraRecording(
				payload.blob,
				payload.startTime,
				payload.duration,
				payload.width,
				payload.height
			)}
	/>

	<ScreenRecorder
		bind:this={screenRecorder}
		currentTime={editor.currentTime}
		includeSystemAudio={screenIncludeSystemAudio}
		onRecorded={(payload) =>
			editor.addScreenRecording(
				payload.blob,
				payload.startTime,
				payload.duration,
				payload.width,
				payload.height
			)}
	/>

	<StartPanel
		open={editor.startPanelOpen}
		lastProjectName={editor.lastProjectName}
		userTemplates={editor.userTemplates}
		userTemplatesBusy={editor.userTemplatesBusy}
		userTemplatesReady={editor.userTemplatesLoaded}
		onImportMedia={() => editor.mediaInput?.click()}
		onOpenProject={() => editor.openProjectInput?.click()}
		onTemplate={(id) => void editor.applyTemplate(id)}
		onUserTemplate={(id) => void editor.applyUserTemplate(id)}
		onDeleteUserTemplate={(id) => void editor.deleteUserTemplate(id)}
		onSampleClip={(file) => void editor.importStartPanelFiles([file])}
		onSkip={() => editor.closeStartPanel()}
	/>
	<RestoreProjectPrompt {editor} />
	<ProjectNotice {editor} />
	<NextStepHint />
	<BrandKitDialog {editor} />
	<QuickEditWizard {editor} onOpenCaptionEditor={() => (captionEditorOpen = true)} />
	<NewProjectDialog {editor} />
	<SaveTemplateDialog {editor} />
	<ProjectSettingsDialog {editor} />
	<ShortcutsDialog {editor} />
	<ClipSearchDialog {editor} />
	<VersionHistoryDialog {editor} />
	{#if editor.chaptersPanelOpen}
		<ChaptersPanel
			markers={editor.markers}
			currentTime={editor.currentTime}
			onJump={(id) => editor.handleJumpToMarker(id)}
			onRemove={(id) => editor.handleRemoveMarker(id)}
			onClose={() => editor.toggleChaptersPanel()}
		/>
	{/if}

	<ExportDialog {editor} />
	<CommandPalette {editor} />
	<NestedSequenceEditor
		bind:open={editor.sequenceEditorOpen}
		clip={editor.editingSequenceClip}
		onClose={() => editor.handleSequenceEditClose()}
		onSave={(clip) => editor.handleSequenceEditSave(clip)}
		onDestructiveAction={() => editor.autosaveAfterDestructiveAction()}
	/>
</div>
