<script lang="ts">
	import Icon, { type IconName } from '$lib/icons/Icon.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { formatBytes } from '$lib/storage';
	import { t } from '$lib/i18n/index.svelte';
	import type { MediaAsset, MediaKind } from '$lib/editor/sidebar';
	import { totalMediaSize } from '$lib/editor/unused-media';

	let {
		open = $bindable(false),
		assets = [],
		onConfirm = () => {}
	}: {
		open?: boolean;
		assets?: MediaAsset[];
		onConfirm?: (assetIds: string[]) => void | Promise<void>;
	} = $props();

	const KIND_ICONS: Record<MediaKind, IconName> = {
		video: 'FileVideo',
		audio: 'AudioLines',
		image: 'FileImage'
	};

	let selectedIds = $state<string[]>([]);
	let confirming = $state(false);
	let wasOpen = false;

	$effect(() => {
		if (!open) {
			wasOpen = false;
			return;
		}
		if (wasOpen) return;
		wasOpen = true;
		selectedIds = assets.map((asset) => asset.id);
		confirming = false;
	});

	// keep the selection aligned when the unused list changes while open
	$effect(() => {
		if (!open) return;
		const available = new Set(assets.map((asset) => asset.id));
		const filtered = selectedIds.filter((id) => available.has(id));
		if (filtered.length !== selectedIds.length) selectedIds = filtered;
	});

	const totalSize = $derived(totalMediaSize(assets));
	const selectedAssets = $derived(assets.filter((asset) => selectedIds.includes(asset.id)));
	const selectedSize = $derived(totalMediaSize(selectedAssets));
	const allSelected = $derived(assets.length > 0 && selectedAssets.length === assets.length);

	function toggleAll() {
		selectedIds = allSelected ? [] : assets.map((asset) => asset.id);
		confirming = false;
	}

	function toggleAsset(assetId: string) {
		selectedIds = selectedIds.includes(assetId)
			? selectedIds.filter((id) => id !== assetId)
			: [...selectedIds, assetId];
		confirming = false;
	}

	function confirmDelete() {
		if (selectedAssets.length === 0) return;
		void onConfirm(selectedAssets.map((asset) => asset.id));
		open = false;
		confirming = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		data-unused-media-dialog
		class="hw-dialog max-h-[75dvh] sm:max-w-md"
		overlayClass="bg-black/45"
	>
		<Dialog.Header class="hw-dialog-header">
			<Dialog.Title class="text-sm leading-tight font-medium">
				{t('cleanUnusedMedia')}
			</Dialog.Title>
			<Dialog.Description class="text-xs leading-snug">
				{t('unusedMediaHint')}
			</Dialog.Description>
		</Dialog.Header>

		<div class="hw-dialog-body !p-0">
			{#if assets.length === 0}
				<div class="flex flex-col items-center gap-2 px-5 py-8 text-center" data-unused-media-empty>
					<Icon icon="Check" class="size-7 text-muted-foreground" />
					<p class="text-xs leading-relaxed text-muted-foreground">{t('unusedMediaEmpty')}</p>
				</div>
			{:else}
				<div
					class="flex items-center justify-between gap-2 border-b border-border px-4 py-2 text-xs text-muted-foreground"
				>
					<span class="tabular-nums" data-unused-media-total>
						{t('unusedMediaSummary', {
							count: assets.length,
							size: formatBytes(totalSize)
						})}
					</span>
					<button
						type="button"
						class="shrink-0 rounded-sm px-1.5 py-0.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
						onclick={toggleAll}
						data-unused-media-select-all
					>
						{allSelected ? t('deselectAll') : t('selectAll')}
					</button>
				</div>
				<div class="max-h-[42dvh] overflow-y-auto">
					{#each assets as asset (asset.id)}
						<label
							class="flex cursor-pointer items-center gap-2 border-b border-border px-4 py-2 text-xs transition-colors last:border-b-0 hover:bg-accent"
							data-unused-media-row={asset.id}
						>
							<input
								type="checkbox"
								class="size-3.5 shrink-0 accent-primary"
								checked={selectedIds.includes(asset.id)}
								onchange={() => toggleAsset(asset.id)}
								data-unused-media-checkbox={asset.id}
							/>
							<Icon icon={KIND_ICONS[asset.kind]} class="size-4 shrink-0 text-muted-foreground" />
							<span class="min-w-0 flex-1 truncate font-medium text-foreground">
								{asset.name}
							</span>
							<span class="shrink-0 text-[11px] text-muted-foreground tabular-nums">
								{formatBytes(asset.size)}
							</span>
						</label>
					{/each}
				</div>
				{#if confirming}
					<p
						class="mx-4 mt-3 rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-xs leading-snug text-destructive"
						role="alert"
						data-unused-media-confirm-warning
					>
						{t('deleteMediaConfirm', {
							count: selectedAssets.length,
							size: formatBytes(selectedSize)
						})}
					</p>
				{/if}
			{/if}
		</div>

		<Dialog.Footer class="hw-dialog-footer">
			{#if assets.length === 0}
				<Button variant="ghost" onclick={() => (open = false)}>{t('close')}</Button>
			{:else if confirming}
				<Button variant="ghost" onclick={() => (confirming = false)}>{t('cancel')}</Button>
				<Button variant="destructive" onclick={confirmDelete} data-unused-media-confirm>
					{t('deletePermanently')}
				</Button>
			{:else}
				<span class="mr-auto text-xs text-muted-foreground tabular-nums" data-unused-media-selected>
					{t('unusedMediaSelected', {
						count: selectedAssets.length,
						size: formatBytes(selectedSize)
					})}
				</span>
				<Button variant="ghost" onclick={() => (open = false)}>{t('cancel')}</Button>
				<Button
					variant="destructive"
					disabled={selectedAssets.length === 0}
					onclick={() => (confirming = true)}
					data-unused-media-delete
				>
					{t('deleteSelectedMedia')}
				</Button>
			{/if}
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
