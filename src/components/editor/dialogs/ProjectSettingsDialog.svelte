<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Progress } from '$lib/components/ui/progress';
	import Icon from '$lib/icons/Icon.svelte';
	import type { EditorState } from '$lib/editor/state.svelte';
	import type { PlayerAspectRatioPresetId } from '$lib/editor/player';
	import { i18n, t } from '$lib/i18n/index.svelte';
	import { cn } from '$lib/utils';
	import { projectBackup, projectBackupErrorKey } from '$lib/backup/state.svelte';
	import { sound } from '$lib/sound';
	import { DEFAULT_START_TIMECODE } from '$lib/editor/start-timecode';
	import {
		computeUsagePercent,
		formatBytes,
		formatPercent,
		isHighStorageUsage,
		isStorageStatusSupported,
		readStorageSnapshot,
		requestPersistentStorage,
		STORAGE_WARNING_PERCENT,
		type StorageSnapshot
	} from '$lib/storage';

	const ASPECT_PRESETS: { id: PlayerAspectRatioPresetId; label: string; hint: string }[] = [
		{ id: '16:9', label: '16:9', hint: 'Landscape' },
		{ id: '9:16', label: '9:16', hint: 'Reels / Shorts' },
		{ id: '1:1', label: '1:1', hint: 'Square' },
		{ id: '4:5', label: '4:5', hint: 'Instagram' }
	];

	let { editor }: { editor: EditorState } = $props();

	let customMode = $state(false);
	let customWidth = $state(1080);
	let customHeight = $state(1920);
	let storageSnapshot = $state<StorageSnapshot | null>(null);
	let storageSupported = $state(false);
	let storageLoading = $state(false);
	let storageRequesting = $state(false);
	let storageRequestId = 0;
	let clearConfirming = $state(false);
	let clearInProgress = $state(false);
	let clearError = $state<string | null>(null);
	let startTimecodeDraft = $state(DEFAULT_START_TIMECODE);

	$effect(() => {
		if (!editor.projectSettingsOpen || editor.aspectRatioMode !== 'custom') return;
		customWidth = Math.round(editor.playerAspectRatio.width);
		customHeight = Math.round(editor.playerAspectRatio.height);
	});

	$effect(() => {
		if (!editor.projectSettingsOpen) return;
		startTimecodeDraft = editor.startTimecode;
	});

	function commitStartTimecode() {
		startTimecodeDraft = editor.setProjectStartTimecode(startTimecodeDraft);
	}

	$effect(() => {
		if (!editor.projectSettingsOpen) {
			clearConfirming = false;
			clearInProgress = false;
			clearError = null;
			return;
		}
		void refreshStorage();
		void projectBackup.refresh();
	});

	const backupStatusLabel = $derived(
		projectBackup.status === 'connected'
			? t('projectBackupConnected')
			: projectBackup.status === 'needs-permission'
				? t('projectBackupNeedsPermission')
				: projectBackup.status === 'denied'
					? t('projectBackupPermissionDenied')
					: t('projectBackupNotConnected')
	);
	const backupStatusDotClass = $derived(
		projectBackup.status === 'connected'
			? 'bg-emerald-500'
			: projectBackup.status === 'needs-permission'
				? 'bg-amber-500'
				: projectBackup.status === 'denied'
					? 'bg-red-500'
					: 'bg-muted-foreground'
	);
	const backupStatusTextClass = $derived(
		projectBackup.status === 'connected'
			? 'text-emerald-600 dark:text-emerald-400'
			: projectBackup.status === 'needs-permission'
				? 'text-amber-600 dark:text-amber-400'
				: projectBackup.status === 'denied'
					? 'text-red-600 dark:text-red-400'
					: 'text-muted-foreground'
	);
	const backupErrorText = $derived(
		projectBackup.error ? t(projectBackupErrorKey(projectBackup.error)) : null
	);
	const backupLastLabel = $derived(
		projectBackup.lastBackupAt
			? formatBackupTime(projectBackup.lastBackupAt)
			: t('projectBackupNever')
	);

	function formatBackupTime(timestamp: number): string {
		const date = new Date(timestamp);
		try {
			return new Intl.DateTimeFormat(i18n.locale === 'tr' ? 'tr-TR' : 'en-US', {
				dateStyle: 'medium',
				timeStyle: 'short'
			}).format(date);
		} catch {
			return date.toLocaleString();
		}
	}

	async function chooseBackupFolder() {
		const connected = await projectBackup.chooseFolder();
		if (connected) {
			editor.projectNotice = t('projectBackupFolderSelected', {
				folder: projectBackup.folderName ?? ''
			});
		}
	}

	async function grantBackupPermission() {
		await projectBackup.requestPermission();
	}

	function disconnectBackupFolder() {
		void projectBackup.disconnect();
	}

	function backupNow() {
		void editor.backupProjectNow();
	}

	function openClearConfirmation() {
		clearError = null;
		clearConfirming = true;
	}

	function cancelClearConfirmation() {
		if (clearInProgress) return;
		clearError = null;
		clearConfirming = false;
	}

	async function confirmClearAllData() {
		if (clearInProgress) return;
		clearInProgress = true;
		clearError = null;
		try {
			await editor.clearAllData();
			clearConfirming = false;
			editor.projectSettingsOpen = false;
			editor.projectNotice = t('clearAllDataCleared');
			sound.success();
		} catch {
			clearError = t('clearAllDataFailed');
			sound.error();
		} finally {
			clearInProgress = false;
		}
	}

	const storagePercent = $derived(
		storageSnapshot ? computeUsagePercent(storageSnapshot.usage, storageSnapshot.quota) : 0
	);
	const storageHighUsage = $derived(isHighStorageUsage(storagePercent));
	const persistenceLabel = $derived(
		storageSnapshot?.persistence === 'persisted'
			? t('storagePersisted')
			: storageSnapshot?.persistence === 'not-persisted'
				? t('storageNotPersistent')
				: t('storageUnsupported')
	);
	const persistenceDotClass = $derived(
		storageSnapshot?.persistence === 'persisted'
			? 'bg-emerald-500'
			: storageSnapshot?.persistence === 'not-persisted'
				? 'bg-amber-500'
				: 'bg-muted-foreground'
	);
	const persistenceTextClass = $derived(
		storageSnapshot?.persistence === 'persisted'
			? 'text-emerald-600 dark:text-emerald-400'
			: storageSnapshot?.persistence === 'not-persisted'
				? 'text-amber-600 dark:text-amber-400'
				: 'text-muted-foreground'
	);

	async function refreshStorage() {
		const requestId = ++storageRequestId;
		const supported = isStorageStatusSupported();
		storageSupported = supported;
		if (!supported) {
			storageSnapshot = null;
			storageLoading = false;
			return;
		}
		storageLoading = true;
		try {
			const snapshot = await readStorageSnapshot();
			if (requestId !== storageRequestId) return;
			storageSupported = snapshot !== null;
			storageSnapshot = snapshot;
		} catch {
			if (requestId === storageRequestId) {
				storageSupported = false;
				storageSnapshot = null;
			}
		} finally {
			if (requestId === storageRequestId) storageLoading = false;
		}
	}

	async function requestPersistence() {
		if (storageRequesting) return;
		storageRequesting = true;
		try {
			const persistence = await requestPersistentStorage();
			if (storageSnapshot) storageSnapshot = { ...storageSnapshot, persistence };
			await refreshStorage();
		} finally {
			storageRequesting = false;
		}
	}

	function selectPreset(id: PlayerAspectRatioPresetId) {
		customMode = false;
		editor.applyProjectAspectRatio(id);
	}

	function selectCustom() {
		customMode = true;
		customWidth = Math.round(editor.playerAspectRatio.width);
		customHeight = Math.round(editor.playerAspectRatio.height);
	}

	function applyCustom() {
		editor.applyCustomAspectRatio(customWidth, customHeight);
		customMode = false;
	}
</script>

<Dialog.Root bind:open={editor.projectSettingsOpen}>
	<Dialog.Content class="hw-dialog max-h-[85dvh] sm:max-w-lg" overlayClass="bg-black/45">
		{#if clearConfirming}
			<Dialog.Header class="hw-dialog-header">
				<Dialog.Title class="text-sm leading-tight font-medium">
					{t('clearAllDataConfirmTitle')}
				</Dialog.Title>
				<Dialog.Description class="text-xs leading-snug">
					{t('clearAllDataConfirmDescription')}
				</Dialog.Description>
			</Dialog.Header>
			<div class="hw-dialog-body space-y-3 text-xs">
				<p class="text-muted-foreground">{t('clearAllDataWillDelete')}</p>
				<ul class="list-disc space-y-1 pl-5 text-muted-foreground">
					<li>{t('clearAllDataItemProjects')}</li>
					<li>{t('clearAllDataItemTemplates')}</li>
					<li>{t('clearAllDataItemMedia')}</li>
					<li>{t('clearAllDataItemVersions')}</li>
					<li>{t('clearAllDataItemAutosave')}</li>
					<li>{t('clearAllDataItemHandles')}</li>
				</ul>
				<p class="border-l-2 border-border pl-3 leading-relaxed text-muted-foreground">
					{t('clearAllDataKeepsPreferences')}
				</p>
				{#if clearError}
					<div
						role="alert"
						class="flex items-start gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1.5 leading-relaxed text-destructive"
					>
						<Icon icon="TriangleAlert" class="mt-0.5 size-3.5 shrink-0" />
						<span>{clearError}</span>
					</div>
				{/if}
			</div>
			<Dialog.Footer class="hw-dialog-footer">
				<Button variant="ghost" onclick={cancelClearConfirmation} disabled={clearInProgress}>
					{t('cancel')}
				</Button>
				<Button
					variant="destructive"
					onclick={() => void confirmClearAllData()}
					disabled={clearInProgress}
				>
					{clearInProgress ? t('clearAllDataClearing') : t('clearAllDataConfirmAction')}
				</Button>
			</Dialog.Footer>
		{:else}
			<Dialog.Header class="hw-dialog-header">
				<Dialog.Title class="text-sm leading-tight font-medium">{t('projectSettings')}</Dialog.Title
				>
				<Dialog.Description class="text-xs leading-snug">
					{t('frameRateAndAspectRatioApplyToTheWholePr')}
				</Dialog.Description>
			</Dialog.Header>
			<div class="hw-dialog-body space-y-4">
				<div>
					<span class="mb-2 block text-xs font-medium text-foreground">{t('aspectRatio')}</span>
					<div class="grid grid-cols-4 gap-1">
						{#each ASPECT_PRESETS as preset (preset.id)}
							<Button
								variant={editor.aspectRatioMode === preset.id ? 'default' : 'outline'}
								size="sm"
								class="h-9 flex-col gap-0.5 py-0"
								onclick={() => selectPreset(preset.id)}
							>
								<span class="text-xs leading-none tabular-nums">{preset.label}</span>
								<span class="text-[10px] leading-none font-normal opacity-70">{preset.hint}</span>
							</Button>
						{/each}
					</div>
					<div class="mt-1.5 flex items-center gap-1.5">
						<Button
							variant={editor.aspectRatioMode === 'custom' || customMode ? 'default' : 'outline'}
							size="sm"
							class="shrink-0"
							onclick={selectCustom}
						>
							{t('custom')}
						</Button>
						{#if customMode || editor.aspectRatioMode === 'custom'}
							<input
								type="number"
								min="1"
								max="10000"
								bind:value={customWidth}
								aria-label={t('customFrameWidthRatio')}
								class="h-8 w-full min-w-0 rounded-lg border border-input bg-card px-2 text-xs tabular-nums outline-none focus-visible:border-ring"
							/>
							<span class="text-xs text-muted-foreground">:</span>
							<input
								type="number"
								min="1"
								max="10000"
								bind:value={customHeight}
								aria-label={t('customFrameHeightRatio')}
								class="h-8 w-full min-w-0 rounded-lg border border-input bg-card px-2 text-xs tabular-nums outline-none focus-visible:border-ring"
							/>
							<Button size="sm" class="shrink-0" onclick={applyCustom}>{t('apply')}</Button>
						{/if}
					</div>
					<p class="mt-1.5 text-xs text-muted-foreground tabular-nums">
						{t('exportFrame', {
							width: editor.exportResolution.width,
							height: editor.exportResolution.height
						})}
					</p>
				</div>
				<div>
					<span class="mb-2 block text-xs font-medium text-foreground">{t('frameRate')}</span>
					<div class="grid grid-cols-5 gap-1">
						{#each editor.FRAME_RATE_OPTIONS as fps (fps)}
							<Button
								variant={fps === editor.frameRate ? 'default' : 'outline'}
								size="sm"
								class="px-1 tabular-nums"
								onclick={() => editor.applyProjectFrameRate(fps)}
							>
								{fps} fps
							</Button>
						{/each}
					</div>
				</div>
				<div>
					<span class="mb-2 block text-xs font-medium text-foreground">
						{t('projectStartTimecode')}
					</span>
					<div class="flex items-center gap-2">
						<Icon icon="Clock" class="size-3.5 shrink-0 text-muted-foreground" />
						<input
							type="text"
							inputmode="numeric"
							spellcheck="false"
							placeholder={DEFAULT_START_TIMECODE}
							aria-label={t('projectStartTimecode')}
							data-project-start-timecode
							bind:value={startTimecodeDraft}
							onblur={commitStartTimecode}
							onkeydown={(event) => {
								if (event.key === 'Enter') {
									event.preventDefault();
									commitStartTimecode();
								}
							}}
							class="h-8 w-full min-w-0 rounded-lg border border-input bg-card px-2 font-mono text-xs tabular-nums outline-none focus-visible:border-ring"
						/>
						<span class="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
							{editor.startTimecode}
						</span>
					</div>
					<p class="mt-1.5 text-xs leading-relaxed text-muted-foreground">
						{t('projectStartTimecodeDescription')}
					</p>
					<p class="mt-1 text-[11px] leading-relaxed text-muted-foreground">
						{t('projectStartTimecodeHint')}
					</p>
				</div>
				<div>
					<span class="mb-2 block text-xs font-medium text-foreground">{t('resolution')}</span>
					<div class="grid grid-cols-2 gap-1">
						{#each editor.PROJECT_RESOLUTIONS as res (res.id)}
							<Button
								variant={editor.playerAspectRatio.width === res.width &&
								editor.playerAspectRatio.height === res.height
									? 'default'
									: 'outline'}
								size="sm"
								class="justify-between"
								onclick={() => editor.applyProjectResolution(res.width, res.height)}
							>
								<span class="truncate"
									>{res.size ? t(res.label, { size: res.size }) : t(res.label)}</span
								>
								<span class="text-xs tabular-nums opacity-70">{res.width}x{res.height}</span>
							</Button>
						{/each}
					</div>
				</div>
				<div class="border-t border-border pt-4">
					<div class="mb-2 flex items-center justify-between gap-2">
						<span class="flex items-center gap-1.5 text-xs font-medium text-foreground">
							<Icon icon="Palette" class="size-3.5 text-muted-foreground" />
							{t('canvasBackground')}
						</span>
						<label class="flex items-center gap-2">
							<input
								type="color"
								value={editor.canvasBackgroundColor}
								oninput={(event) =>
									editor.setCanvasBackgroundColor(event.currentTarget.value)}
								aria-label={t('canvasBackgroundColor')}
								class="h-7 w-10 cursor-pointer rounded-md border border-input bg-card p-0.5"
							/>
							<span class="text-xs text-muted-foreground tabular-nums">
								{editor.canvasBackgroundColor}
							</span>
						</label>
					</div>
					<p class="text-xs leading-relaxed text-muted-foreground">
						{t('canvasBackgroundDescription')}
					</p>
					<div class="mt-2.5 flex items-center justify-between gap-2">
						<span class="text-xs text-muted-foreground">{t('canvasBackgroundGapsOnly')}</span>
						<Button
							variant={editor.canvasBackgroundGapsOnly ? 'default' : 'outline'}
							size="sm"
							role="switch"
							aria-checked={editor.canvasBackgroundGapsOnly}
							aria-label={t('canvasBackgroundGapsOnly')}
							onclick={() =>
								editor.setCanvasBackgroundGapsOnly(!editor.canvasBackgroundGapsOnly)}
						>
							{editor.canvasBackgroundGapsOnly ? t('blurFillOn') : t('blurFillOff')}
						</Button>
					</div>
					<p class="mt-1.5 text-xs leading-relaxed text-muted-foreground">
						{t('canvasBackgroundGapsOnlyHint')}
					</p>
				</div>
				<div class="border-t border-border pt-4">
					<div class="mb-2 flex items-center justify-between gap-2">
						<span class="flex items-center gap-1.5 text-xs font-medium text-foreground">
							<Icon icon="Layers" class="size-3.5 text-muted-foreground" />
							{t('blurFill')}
						</span>
						<Button
							variant={editor.blurFillEnabled ? 'default' : 'outline'}
							size="sm"
							role="switch"
							aria-checked={editor.blurFillEnabled}
							aria-label={t('blurFill')}
							onclick={() => editor.setBlurFillEnabled(!editor.blurFillEnabled)}
						>
							{editor.blurFillEnabled ? t('blurFillOn') : t('blurFillOff')}
						</Button>
					</div>
					<p class="text-xs leading-relaxed text-muted-foreground">
						{t('blurFillDescription')}
					</p>
					{#if editor.blurFillEnabled}
						<div class="mt-2.5">
							<div class="mb-1.5 flex items-center justify-between gap-2 text-xs">
								<span class="text-muted-foreground">{t('blurFillStrength')}</span>
								<span class="text-foreground tabular-nums">
									{Math.round(editor.blurFillStrength)}%
								</span>
							</div>
							<input
								type="range"
								min="0"
								max="100"
								step="1"
								value={editor.blurFillStrength}
								oninput={(event) => editor.setBlurFillStrength(Number(event.currentTarget.value))}
								class="w-full accent-primary"
								aria-label={t('blurFillStrength')}
							/>
						</div>
					{/if}
				</div>
				{#if storageSupported && storageSnapshot}
					<div class="border-t border-border pt-4">
						<div class="mb-2 flex items-center justify-between gap-2">
							<span class="flex items-center gap-1.5 text-xs font-medium text-foreground">
								<Icon icon="Save" class="size-3.5 text-muted-foreground" />
								{t('browserStorage')}
							</span>
							<Button
								variant="ghost"
								size="sm"
								onclick={() => void refreshStorage()}
								disabled={storageLoading}
							>
								<Icon icon="RefreshCw" class={cn('size-3.5', storageLoading && 'animate-spin')} />
								{t('storageRefresh')}
							</Button>
						</div>
						<div class="space-y-3">
							<div class="flex items-center justify-between gap-2 text-xs">
								<span class="text-muted-foreground">{t('persistentStorage')}</span>
								<span
									class={cn('inline-flex items-center gap-1.5 font-medium', persistenceTextClass)}
								>
									<span class={cn('size-1.5 rounded-full', persistenceDotClass)}></span>
									{persistenceLabel}
								</span>
							</div>
							{#if storageSnapshot.persistence === 'not-persisted'}
								<Button
									size="sm"
									variant="outline"
									class="w-full"
									onclick={() => void requestPersistence()}
									disabled={storageRequesting}
								>
									{storageRequesting ? t('storageRequesting') : t('storageRequestPersistent')}
								</Button>
							{/if}
							<div class="space-y-1.5">
								<div class="flex items-center justify-between gap-2 text-xs">
									<span class="text-muted-foreground">{t('storageUsed')}</span>
									<span class="text-foreground tabular-nums">
										{formatBytes(storageSnapshot.usage)} / {formatBytes(storageSnapshot.quota)} ({formatPercent(
											storagePercent
										)})
									</span>
								</div>
								<Progress
									value={storagePercent}
									max={100}
									aria-label={t('storageUsage')}
									class={cn(
										'h-1.5',
										storageHighUsage && '[&>[data-slot=progress-indicator]]:bg-amber-500'
									)}
								/>
							</div>
							{#if storageHighUsage}
								<div
									class="flex items-start gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-xs leading-relaxed text-amber-700 dark:text-amber-300"
								>
									<Icon icon="TriangleAlert" class="mt-0.5 size-3.5 shrink-0" />
									<span>{t('storageUsageWarning', { percent: STORAGE_WARNING_PERCENT })}</span>
								</div>
							{/if}
						</div>
					</div>
				{/if}
				<div class="border-t border-border pt-4" data-project-backup>
					<div class="mb-2 flex items-center justify-between gap-2">
						<span class="flex items-center gap-1.5 text-xs font-medium text-foreground">
							<Icon icon="FolderOpen" class="size-3.5 text-muted-foreground" />
							{t('projectBackup')}
						</span>
					</div>
					{#if !projectBackup.supported}
						<p class="text-xs text-muted-foreground">{t('projectBackupUnsupported')}</p>
					{:else}
						<div class="space-y-3">
							<p class="text-xs leading-relaxed text-muted-foreground">
								{t('projectBackupDescription')}
							</p>
							{#if projectBackup.folderName}
								<div class="space-y-1.5 text-xs">
									<div class="flex items-center justify-between gap-2">
										<span class="text-muted-foreground">{t('projectBackupStatus')}</span>
										<span
											class={cn(
												'inline-flex items-center gap-1.5 font-medium',
												backupStatusTextClass
											)}
										>
											<span class={cn('size-1.5 rounded-full', backupStatusDotClass)}></span>
											{backupStatusLabel}
										</span>
									</div>
									<div class="flex items-center justify-between gap-2">
										<span class="text-muted-foreground">{t('projectBackupFolder')}</span>
										<span class="truncate text-foreground" title={projectBackup.folderName}
											>{projectBackup.folderName}</span
										>
									</div>
									<div class="flex items-center justify-between gap-2">
										<span class="text-muted-foreground">{t('projectBackupLastBackup')}</span>
										<span class="text-foreground tabular-nums">{backupLastLabel}</span>
									</div>
								</div>
							{/if}
							{#if backupErrorText}
								<div
									role="alert"
									class="flex items-start gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-xs leading-relaxed text-amber-700 dark:text-amber-300"
								>
									<Icon icon="TriangleAlert" class="mt-0.5 size-3.5 shrink-0" />
									<span>{backupErrorText}</span>
								</div>
							{:else if projectBackup.status === 'needs-permission' || projectBackup.status === 'denied'}
								<div
									role="alert"
									class="flex items-start gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-xs leading-relaxed text-amber-700 dark:text-amber-300"
								>
									<Icon icon="TriangleAlert" class="mt-0.5 size-3.5 shrink-0" />
									<span>
										{projectBackup.status === 'denied'
											? t('projectBackupPermissionDeniedError')
											: t('projectBackupPermissionRequired')}
									</span>
								</div>
							{/if}
							{#if projectBackup.folderName}
								{#if projectBackup.status !== 'connected'}
									<Button
										size="sm"
										class="w-full"
										onclick={() => void grantBackupPermission()}
										disabled={projectBackup.requestingPermission || projectBackup.choosing}
									>
										{projectBackup.requestingPermission
											? t('projectBackupRequestingPermission')
											: t('projectBackupGrantPermission')}
									</Button>
								{/if}
								<Button
									size="sm"
									variant={projectBackup.status === 'connected' ? 'default' : 'outline'}
									class="w-full"
									onclick={backupNow}
									disabled={projectBackup.saving || projectBackup.requestingPermission}
								>
									{projectBackup.saving ? t('projectBackupSaving') : t('projectBackupNow')}
								</Button>
								<div class="flex gap-1.5">
									<Button
										size="sm"
										variant="outline"
										class="flex-1"
										onclick={() => void chooseBackupFolder()}
										disabled={projectBackup.choosing}
									>
										{t('projectBackupChangeFolder')}
									</Button>
									<Button size="sm" variant="ghost" class="flex-1" onclick={disconnectBackupFolder}>
										{t('projectBackupDisconnect')}
									</Button>
								</div>
							{:else}
								<Button
									size="sm"
									class="w-full"
									onclick={() => void chooseBackupFolder()}
									disabled={projectBackup.choosing}
								>
									<Icon icon="FolderOpen" class="size-3.5" />
									{projectBackup.choosing
										? t('projectBackupChoosing')
										: t('projectBackupChooseFolder')}
								</Button>
							{/if}
						</div>
					{/if}
				</div>
				<div class="border-t border-destructive/30 pt-4" data-clear-all-data>
					<div class="mb-2 flex items-center gap-1.5 text-xs font-medium text-destructive">
						<Icon icon="Trash2" class="size-3.5" />
						{t('dangerZone')}
					</div>
					<div class="space-y-2.5">
						<p class="text-xs leading-relaxed text-muted-foreground">
							{t('clearAllDataDescription')}
						</p>
						<Button size="sm" variant="destructive" class="w-full" onclick={openClearConfirmation}>
							<Icon icon="Trash2" class="size-3.5" />
							{t('clearAllData')}
						</Button>
					</div>
				</div>
			</div>
			<Dialog.Footer class="hw-dialog-footer">
				<Button variant="ghost" onclick={() => (editor.projectSettingsOpen = false)}
					>{t('close')}</Button
				>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
