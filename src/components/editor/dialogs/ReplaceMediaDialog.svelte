<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import Icon, { type IconName } from '$lib/icons/Icon.svelte';
	import { cn } from '$lib/utils';
	import { t } from '$lib/i18n/index.svelte';
	import type { MessageKey } from '$lib/i18n/en';
	import type { Clip, Track } from '$lib/editor/timeline';
	import type { MediaAsset, MediaKind } from '$lib/editor/sidebar';
	import { isMediaCompatibleWithTrack, type ReplaceMediaError } from '$lib/editor/clip-replace';

	const KIND_ICONS: Record<MediaKind, IconName> = {
		video: 'FileVideo',
		audio: 'AudioLines',
		image: 'FileImage'
	};

	const KIND_LABEL_KEYS: Record<MediaKind, MessageKey> = {
		video: 'mediaFilterVideo',
		audio: 'mediaFilterAudio',
		image: 'mediaFilterImage'
	};

	const ERROR_KEYS: Record<ReplaceMediaError, MessageKey> = {
		'not-found': 'clipReplaceNotFound',
		locked: 'clipReplaceLocked',
		'not-media': 'clipReplaceNotMedia',
		'same-asset': 'clipReplaceSameAsset',
		'type-mismatch': 'clipReplaceTypeMismatch'
	};

	let {
		open = $bindable(false),
		clip = null,
		assets = [],
		trackType = 'video',
		locked = false,
		onConfirm
	}: {
		open?: boolean;
		clip?: Clip | null;
		assets?: MediaAsset[];
		trackType?: Track['type'];
		locked?: boolean;
		onConfirm: (asset: MediaAsset) => ReplaceMediaError | null;
	} = $props();

	let selectedId = $state<string | null>(null);
	let error = $state<ReplaceMediaError | null>(null);
	let wasOpen = false;
	let initializedClipId: string | null = null;

	$effect(() => {
		if (!open) {
			wasOpen = false;
			initializedClipId = null;
			return;
		}
		const clipId = clip?.id ?? null;
		if (wasOpen && initializedClipId === clipId) return;
		wasOpen = true;
		initializedClipId = clipId;
		selectedId = null;
		error = null;
	});

	const selectedAsset = $derived(
		selectedId ? (assets.find((asset) => asset.id === selectedId) ?? null) : null
	);
	const restrictionKey = $derived<MessageKey>(
		trackType === 'audio' ? 'clipReplaceAudioRestriction' : 'clipReplaceVideoRestriction'
	);

	function choose(asset: MediaAsset) {
		if (locked) return;
		const current = asset.id === clip?.assetId;
		if (current || !isMediaCompatibleWithTrack(trackType, asset.kind)) return;
		selectedId = asset.id;
		error = null;
	}

	function submit() {
		if (!selectedAsset || locked) return;
		const result = onConfirm(selectedAsset);
		if (result) {
			error = result;
			return;
		}
		open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		data-replace-media-dialog
		class="hw-dialog max-h-[75dvh] sm:max-w-md"
		overlayClass="bg-black/45"
	>
		<Dialog.Header class="hw-dialog-header">
			<Dialog.Title class="text-sm leading-tight font-medium">{t('clipReplace')}</Dialog.Title>
			<Dialog.Description class="text-xs leading-snug">{t('clipReplaceHint')}</Dialog.Description>
		</Dialog.Header>
		<div class="hw-dialog-body space-y-3">
			{#if clip}
				<div class="hw-label-row">
					<span>{t('clipReplaceCurrentClip')}</span>
					<span class="max-w-[65%] truncate font-medium text-foreground" data-replace-current-clip>
						{clip.name}
					</span>
				</div>
			{/if}
			{#if locked}
				<p class="text-xs text-destructive" role="alert" data-replace-locked>
					{t('clipReplaceLocked')}
				</p>
			{/if}
			<p
				class="rounded-md border border-border bg-muted/40 px-2.5 py-2 text-[11px] leading-snug text-muted-foreground"
				data-replace-type-hint
			>
				{t(restrictionKey)}
			</p>
			{#if assets.length === 0}
				<p class="py-4 text-center text-xs text-muted-foreground" data-replace-empty>
					{t('clipReplaceEmpty')}
				</p>
			{:else}
				<div
					class="max-h-[40dvh] overflow-y-auto rounded-md border border-border"
					role="listbox"
					aria-label={t('clipReplace')}
					data-replace-asset-list
				>
					{#each assets as asset (asset.id)}
						{@const current = asset.id === clip?.assetId}
						{@const compatible = isMediaCompatibleWithTrack(trackType, asset.kind)}
						{@const selectable = compatible && !current && !locked}
						{@const selected = selectedId === asset.id}
						<button
							type="button"
							role="option"
							aria-selected={selected}
							disabled={!selectable}
							class={cn(
								'flex w-full items-center gap-2.5 border-b border-border px-3 py-2 text-left text-xs transition-colors last:border-b-0',
								selectable ? 'cursor-pointer hover:bg-accent' : 'cursor-not-allowed opacity-55',
								selected && 'bg-primary/10'
							)}
							onclick={() => choose(asset)}
							data-replace-asset={asset.id}
							data-replace-asset-state={current
								? 'current'
								: compatible
									? 'compatible'
									: 'incompatible'}
						>
							<span
								class="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted"
							>
								{#if asset.thumbnailUrl}
									<img src={asset.thumbnailUrl} alt="" class="size-full object-cover" />
								{:else}
									<Icon icon={KIND_ICONS[asset.kind]} class="size-4 text-muted-foreground" />
								{/if}
							</span>
							<span class="min-w-0 flex-1">
								<span class="block truncate font-medium text-foreground">{asset.name}</span>
								<span class="flex items-center gap-1 text-[11px] text-muted-foreground">
									<span>{t(KIND_LABEL_KEYS[asset.kind])}</span>
									{#if typeof asset.duration === 'number' && asset.duration > 0}
										<span class="tabular-nums">· {asset.duration.toFixed(1)}s</span>
									{/if}
								</span>
							</span>
							{#if current}
								<span
									class="shrink-0 rounded-full border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground"
								>
									{t('clipReplaceCurrent')}
								</span>
							{:else if !compatible}
								<span
									class="shrink-0 rounded-full border border-destructive/40 px-1.5 py-0.5 text-[10px] text-destructive"
									data-replace-incompatible
								>
									{t('clipReplaceIncompatible')}
								</span>
							{:else if selected}
								<Icon icon="Check" class="size-4 shrink-0 text-primary" />
							{/if}
						</button>
					{/each}
				</div>
			{/if}
			{#if error}
				<p class="text-xs text-destructive" role="alert" data-replace-error>
					{t(ERROR_KEYS[error])}
				</p>
			{/if}
		</div>
		<Dialog.Footer class="hw-dialog-footer">
			<Button variant="ghost" onclick={() => (open = false)}>{t('cancel')}</Button>
			<Button onclick={submit} disabled={locked || !selectedAsset} data-replace-confirm>
				{t('clipReplaceApply')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
