<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Progress } from '$lib/components/ui/progress';
	import Icon from '$lib/icons/Icon.svelte';
	import type { EditorState } from '$lib/editor/state.svelte';
	import type { PlayerAspectRatioPresetId } from '$lib/editor/player';
	import { t } from '$lib/i18n/index.svelte';
	import { cn } from '$lib/utils';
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

	$effect(() => {
		if (!editor.projectSettingsOpen || editor.aspectRatioMode !== 'custom') return;
		customWidth = Math.round(editor.playerAspectRatio.width);
		customHeight = Math.round(editor.playerAspectRatio.height);
	});

	$effect(() => {
		if (!editor.projectSettingsOpen) return;
		void refreshStorage();
	});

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
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{t('projectSettings')}</Dialog.Title>
			<Dialog.Description>
				{t('frameRateAndAspectRatioApplyToTheWholePr')}
			</Dialog.Description>
		</Dialog.Header>
		<div class="space-y-5 py-1">
			<div>
				<span class="mb-2 block text-xs font-medium text-foreground">{t('aspectRatio')}</span>
				<div class="grid grid-cols-4 gap-1.5">
					{#each ASPECT_PRESETS as preset (preset.id)}
						<Button
							variant={editor.aspectRatioMode === preset.id ? 'default' : 'outline'}
							size="sm"
							class="flex-col gap-0 py-1.5"
							onclick={() => selectPreset(preset.id)}
						>
							<span class="tabular-nums">{preset.label}</span>
							<span class="text-xs font-normal opacity-70">{preset.hint}</span>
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
							class="h-8 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-xs tabular-nums"
						/>
						<span class="text-xs text-muted-foreground">:</span>
						<input
							type="number"
							min="1"
							max="10000"
							bind:value={customHeight}
							aria-label={t('customFrameHeightRatio')}
							class="h-8 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-xs tabular-nums"
						/>
						<Button size="sm" class="shrink-0" onclick={applyCustom}>{t('apply')}</Button>
					{/if}
				</div>
				<p class="mt-1.5 text-xs text-muted-foreground tabular-nums">
					{t('exportFrame', { width: editor.exportResolution.width, height: editor.exportResolution.height })}
				</p>
			</div>
			<div>
				<span class="mb-2 block text-xs font-medium text-foreground">{t('frameRate')}</span>
				<div class="grid grid-cols-5 gap-1.5">
					{#each editor.FRAME_RATE_OPTIONS as fps (fps)}
						<Button
							variant={fps === editor.frameRate ? 'default' : 'outline'}
							size="sm"
							class="tabular-nums"
							onclick={() => editor.applyProjectFrameRate(fps)}
						>
							{fps} fps
						</Button>
					{/each}
				</div>
			</div>
			<div>
				<span class="mb-2 block text-xs font-medium text-foreground">{t('resolution')}</span>
				<div class="grid grid-cols-2 gap-1.5">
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
							<span>{res.size ? t(res.label, { size: res.size }) : t(res.label)}</span>
							<span class="text-xs tabular-nums opacity-70">{res.width}x{res.height}</span>
						</Button>
					{/each}
				</div>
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
							size="xs"
							onclick={() => void refreshStorage()}
							disabled={storageLoading}
						>
							<Icon icon="RefreshCw" class={cn('size-3.5', storageLoading && 'animate-spin')} />
							{t('storageRefresh')}
						</Button>
					</div>
					<div class="space-y-2.5 rounded-lg border border-border bg-muted/20 p-3">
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
								size="xs"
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
		</div>
		<Dialog.Footer>
			<Button variant="ghost" onclick={() => (editor.projectSettingsOpen = false)}>{t('close')}</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
