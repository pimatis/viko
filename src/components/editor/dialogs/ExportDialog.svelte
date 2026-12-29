<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Progress } from '$lib/components/ui/progress';
	import { Button } from '$lib/components/ui/button';
	import ContextHelp from '../ContextHelp.svelte';
	import { EXPORT_PRESETS, EXPORT_QUALITIES, CUSTOM_EXPORT_PRESET_ID } from '$lib/export';
	import type { EditorState } from '$lib/editor/state.svelte';
	import { t } from '$lib/i18n/index.svelte';

	let { editor }: { editor: EditorState } = $props();

	let selectedPreset = $state<string>('youtube-1080p');
	let customQualityId = $state('1080p');

	// follow the project settings every time the dialog opens
	$effect(() => {
		if (!editor.exportDialogOpen) return;
		selectedPreset = editor.exportPresetId ?? CUSTOM_EXPORT_PRESET_ID;
		customQualityId = editor.exportQuality.id;
	});

	function formatEta(seconds: number | null): string {
		if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return '';
		if (seconds < 10) return 'Less than 10 seconds left';
		if (seconds < 60) return `About ${Math.ceil(seconds)} seconds left`;
		const minutes = Math.floor(seconds / 60);
		const rest = Math.round(seconds % 60);
		return rest > 0 ? `About ${minutes} min ${rest} s left` : `About ${minutes} min left`;
	}

	function choosePreset(id: string) {
		selectedPreset = id;
		if (id === CUSTOM_EXPORT_PRESET_ID) {
			editor.handleExportPresetChange(CUSTOM_EXPORT_PRESET_ID);
			editor.handleExportQualityChange(customQualityId);
			return;
		}
		editor.handleExportPresetChange(id);
	}

	function chooseQuality(id: string) {
		customQualityId = id;
		selectedPreset = CUSTOM_EXPORT_PRESET_ID;
		editor.handleExportPresetChange(CUSTOM_EXPORT_PRESET_ID);
		editor.handleExportQualityChange(id);
	}

	const CUSTOM_QUALITIES = EXPORT_QUALITIES;

	function jobStatusLabel(job: EditorState['exportQueue'][number]): string {
		switch (job.status) {
			case 'queued':
				return 'Waiting';
			case 'running':
				return `${job.progress}%`;
			case 'interrupted':
				return 'Interrupted';
			case 'done':
				return 'Finished';
			case 'failed':
				return 'Failed';
			case 'cancelled':
				return 'Cancelled';
		}
	}
</script>

<Dialog.Root bind:open={editor.exportDialogOpen}>
	<Dialog.Content
		class="hw-dialog max-h-[calc(100dvh-2rem)] sm:max-w-2xl"
		overlayClass="bg-black/45"
	>
		<Dialog.Header class="hw-dialog-header">
			<Dialog.Title class="text-sm leading-tight font-medium">{t('exportVideo')}</Dialog.Title>
			<Dialog.Description class="text-xs leading-snug">
				{t('pickWhereTheVideoGoesEachPresetSetsTheFr')}
				{t('exportsRunInTheBackgroundSoYouCanKeepEd')}
			</Dialog.Description>
		</Dialog.Header>

		<div class="hw-dialog-body space-y-4">
			<div>
				<span class="mb-1.5 block text-xs font-medium text-foreground">{t('preset')}</span>
				<div class="divide-y divide-border overflow-hidden rounded-lg border border-border">
					{#each EXPORT_PRESETS as preset (preset.id)}
						<button
							type="button"
							class="flex min-h-11 w-full min-w-0 items-center justify-between gap-3 px-3 py-2 text-left transition-colors {selectedPreset ===
							preset.id
								? 'bg-wash'
								: 'hover:bg-accent'}"
							aria-pressed={selectedPreset === preset.id}
							data-export-preset={preset.id}
							onclick={() => choosePreset(preset.id)}
						>
							<span class="min-w-0">
								<span class="block truncate text-xs font-medium text-foreground"
									>{preset.label}</span
								>
								<span class="block truncate text-xs text-muted-foreground tabular-nums">
									{preset.width}×{preset.height} · {preset.bitrate.replace('k', ' kb/s')} · {preset.frameFit ===
									'fill'
										? 'fill frame'
										: 'fit frame'}
								</span>
							</span>
							{#if selectedPreset === preset.id}
								<Icon icon="Check" class="size-4 shrink-0 text-primary" />
							{/if}
						</button>
					{/each}
					<button
						type="button"
						class="flex min-h-11 w-full min-w-0 items-center justify-between gap-3 px-3 py-2 text-left transition-colors {selectedPreset ===
						CUSTOM_EXPORT_PRESET_ID
							? 'bg-wash'
							: 'hover:bg-accent'}"
						aria-pressed={selectedPreset === CUSTOM_EXPORT_PRESET_ID}
						data-export-preset={CUSTOM_EXPORT_PRESET_ID}
						onclick={() => choosePreset(CUSTOM_EXPORT_PRESET_ID)}
					>
						<span class="min-w-0">
							<span class="block truncate text-xs font-medium text-foreground">{t('custom')}</span>
							<span class="block truncate text-xs text-muted-foreground tabular-nums">
								{t('usesTheProjectFrame', {
									width: editor.exportResolution.width,
									height: editor.exportResolution.height
								})}
							</span>
						</span>
						{#if selectedPreset === CUSTOM_EXPORT_PRESET_ID}
							<Icon icon="Check" class="size-4 shrink-0 text-primary" />
						{/if}
					</button>
				</div>
				{#if selectedPreset === CUSTOM_EXPORT_PRESET_ID}
					<div class="mt-2 grid grid-cols-5 gap-1">
						{#each CUSTOM_QUALITIES as quality (quality.id)}
							<Button
								variant={customQualityId === quality.id ? 'default' : 'outline'}
								size="sm"
								onclick={() => chooseQuality(quality.id)}
							>
								{quality.label}
							</Button>
						{/each}
					</div>
				{/if}
			</div>

			<div class="border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
				{t('exportLine')}
				<span class="text-foreground tabular-nums">
					{(editor.inOutPoints.out ?? editor.timelineContentEnd) - (editor.inOutPoints.in ?? 0) > 0
						? `${
								Math.round(
									((editor.inOutPoints.out ?? editor.timelineContentEnd) -
										(editor.inOutPoints.in ?? 0)) *
										10
								) / 10
							} s`
						: 'empty'}
				</span>
				{t('outputFolderYourBrowserDownloads2')}
			</div>

			<div class="border-t border-border">
				<button
					type="button"
					class="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-accent"
					data-export-audio-wav
					onclick={() => {
						editor.exportDialogOpen = false;
						void editor.handleExportAudio();
					}}
				>
					<span class="min-w-0">
						<span class="block text-xs font-medium text-foreground">{t('exportAudioWav')}</span>
						<span class="block text-xs text-muted-foreground">{t('exportAudioWavHint')}</span>
					</span>
					<Icon icon="Download" class="size-4 shrink-0 text-muted-foreground" />
				</button>

				<div
					class="flex items-center justify-between gap-3 border-t border-border py-3"
					data-export-chapters-row
				>
					<div class="min-w-0">
						<span class="block text-xs font-medium text-foreground">{t('exportChapters')}</span>
						<span class="block text-xs text-muted-foreground">
							{editor.markers.length > 0 ? t('exportChaptersHint') : t('chaptersNeedMarkers')}
						</span>
					</div>
					<div class="flex shrink-0 items-center gap-1.5">
						<Button
							variant="outline"
							size="sm"
							disabled={editor.markers.length === 0}
							onclick={() => editor.handleCopyChapters()}
						>
							{t('copyChapters')}
						</Button>
						<Button
							variant="outline"
							size="sm"
							data-export-chapters
							disabled={editor.markers.length === 0}
							onclick={() => editor.handleExportChapters()}
						>
							{t('exportChapters')}
						</Button>
					</div>
				</div>
			</div>
		</div>

		<Dialog.Footer class="hw-dialog-footer">
			<Button variant="ghost" onclick={() => (editor.exportDialogOpen = false)}>{t('close')}</Button
			>
			<Button
				onclick={() => {
					editor.exportDialogOpen = false;
					void editor.handleExportVideo();
				}}
			>
				{t('startExport')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

{#if editor.exportPanelVisible}
	<section
		class="fixed right-2 bottom-2 z-[80] flex max-h-[min(28rem,calc(100dvh-5.5rem))] w-[min(21rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-lg border border-border bg-card shadow-xl sm:right-5 sm:bottom-5"
		aria-label={t('exportQueue')}
		data-export-panel
	>
		<header class="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
			<p class="text-xs font-medium text-foreground">
				Exports
				{#if editor.exportJobCounts.finished > 0}
					<span class="ml-1 font-normal text-muted-foreground"
						>({editor.exportJobCounts.finished} ready)</span
					>
				{/if}
			</p>
			<div class="flex items-center gap-1">
				<ContextHelp topic="exportQueue" side="top" align="end" />
				{#if editor.exportJobCounts.finished > 0}
					<Button variant="ghost" size="xs" onclick={() => void editor.clearFinishedExports()}>
						{t('clear')}
					</Button>
				{/if}
				{#if !editor.isExporting}
					<button
						type="button"
						class="rounded p-1 text-muted-foreground hover:text-foreground"
						aria-label={t('hideExportQueue')}
						onclick={() => void editor.clearFinishedExports()}
					>
						<Icon icon="X" class="size-3.5" />
					</button>
				{/if}
			</div>
		</header>
		<ul class="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
			{#each editor.exportQueue as job (job.id)}
				<li class="px-3 py-2" data-export-job={job.id} data-export-status={job.status}>
					<div class="mb-1 flex items-start justify-between gap-2">
						<div class="min-w-0">
							<p class="truncate text-xs font-medium text-foreground">{job.presetLabel}</p>
							<p class="text-xs text-muted-foreground tabular-nums">
								{#if job.format === 'audio-wav'}
									{t('audioWavFormat')}
								{:else}
									{job.resolution.width}×{job.resolution.height}
								{/if}
								{#if job.status === 'running' || job.status === 'queued'}
									· {job.message}
								{/if}
							</p>
						</div>
						<span
							class="shrink-0 text-xs tabular-nums {job.status === 'failed'
								? 'text-destructive'
								: job.status === 'interrupted'
									? 'text-amber-400'
									: 'text-muted-foreground'}"
						>
							{jobStatusLabel(job)}
						</span>
					</div>
					{#if job.status === 'running'}
						<Progress value={job.progress} max={100} />
						{#if job.etaSeconds !== null && job.etaSeconds > 0}
							<p class="mt-1 text-xs text-muted-foreground" data-export-eta>
								{formatEta(job.etaSeconds)}
							</p>
						{/if}
					{/if}
					{#if job.status === 'interrupted'}
						<p class="text-xs text-amber-400">{t('thePageReloadedWhileThisExportRan')}</p>
					{/if}
					{#if job.status === 'failed' && job.error}
						<p class="text-xs text-destructive">{job.error}</p>
					{/if}
					<div class="mt-1.5 flex items-center gap-1.5">
						{#if job.status === 'done'}
							<Button
								size="xs"
								variant="secondary"
								class="gap-1"
								onclick={() => void editor.downloadExportJob(job.id)}
							>
								<Icon icon="Download" class="size-3.5" />
								{t('download')}
							</Button>
						{/if}
						{#if job.status === 'interrupted' || job.status === 'failed' || job.status === 'cancelled'}
							<Button
								size="xs"
								variant="secondary"
								class="gap-1"
								onclick={() => void editor.retryExportJob(job.id)}
							>
								<Icon icon="RotateCcw" class="size-3.5" />
								{t('retry')}
							</Button>
						{/if}
						{#if job.status === 'running'}
							<Button
								size="xs"
								variant="secondary"
								disabled={editor.exportCancelling}
								onclick={() => editor.cancelExportJob(job.id)}
							>
								{editor.exportCancelling ? 'Cancelling...' : 'Cancel'}
							</Button>
						{:else if job.status !== 'done'}
							<Button size="xs" variant="ghost" onclick={() => editor.cancelExportJob(job.id)}>
								{t('remove')}
							</Button>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
		{#if editor.isExporting}
			<footer class="flex items-center justify-between gap-2 border-t border-border px-3 py-2">
				<p class="flex items-center gap-1 text-xs text-muted-foreground">
					<Icon icon="Loader2" class="size-3.5 animate-spin" />
					{t('keepEditingWhileThisRuns')}
				</p>
				<Button
					variant="ghost"
					size="xs"
					onclick={() => editor.cancelExport()}
					disabled={editor.exportCancelling}
				>
					{t('cancelAll')}
				</Button>
			</footer>
		{/if}
	</section>
{:else if editor.exportError}
	<section
		class="fixed right-2 bottom-2 z-[80] w-[min(20rem,calc(100vw-1rem))] rounded-lg border border-destructive/40 bg-card p-4 shadow-xl sm:right-5 sm:bottom-5"
		aria-label={t('exportFailed')}
		role="alert"
	>
		<p class="mb-1 text-[13px] font-medium text-foreground">{t('exportFailed')}</p>
		<p class="mb-3 text-xs text-muted-foreground">{editor.exportError.message}</p>
		<div class="flex items-center justify-end gap-2">
			<Button variant="ghost" size="sm" onclick={() => editor.dismissExportError()}
				>{t('close')}</Button
			>
			<Button size="sm" onclick={() => void editor.retryExport()}>{t('retry')}</Button>
		</div>
	</section>
{/if}
