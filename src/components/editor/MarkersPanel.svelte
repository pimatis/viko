<script lang="ts">
	import { tick } from 'svelte';
	import Icon from '$lib/icons/Icon.svelte';
	import ContextHelp from './ContextHelp.svelte';
	import { cn } from '$lib/utils';
	import {
		DEFAULT_START_TIMECODE,
		formatProjectTimecodeAtTime
	} from '$lib/editor/start-timecode';
	import { getMarkerLabel, sortMarkers } from '$lib/editor/markers';
	import { t } from '$lib/i18n/index.svelte';
	import type { Marker } from '$lib/editor/timeline';

	type Props = {
		markers: Marker[];
		currentTime?: number;
		frameRate?: number;
		startTimecode?: string;
		onJump: (id: string) => void;
		onAdd: (label: string) => void;
		onRename: (id: string, label: string) => void;
		onRemove: (id: string) => void;
		onClose?: () => void;
	};

	let {
		markers,
		currentTime = 0,
		frameRate = 30,
		startTimecode = DEFAULT_START_TIMECODE,
		onJump,
		onAdd,
		onRename,
		onRemove,
		onClose = () => {}
	}: Props = $props();

	let newLabel = $state('');
	let editingId = $state<string | null>(null);
	let editValue = $state('');
	let editInput = $state<HTMLInputElement | null>(null);

	const sortedMarkers = $derived(sortMarkers(markers));

	function submitAdd() {
		onAdd(newLabel);
		newLabel = '';
	}

	function startRename(marker: Marker) {
		editingId = marker.id;
		editValue = marker.label;
		void tick().then(() => {
			editInput?.focus();
			editInput?.select();
		});
	}

	function commitRename() {
		const id = editingId;
		if (!id) return;
		editingId = null;
		onRename(id, editValue);
		editValue = '';
	}

	function cancelRename() {
		editingId = null;
		editValue = '';
	}
</script>

<div
	data-markers-panel
	class="flex w-[280px] shrink-0 flex-col border-l border-border bg-sidebar max-xl:absolute max-xl:top-9 max-xl:right-0 max-xl:bottom-0 max-xl:z-40 max-xl:w-[300px] max-xl:safe-bottom max-xl:shadow-2xl"
>
	<div class="flex h-10 shrink-0 items-center justify-between border-b border-border pr-1 pl-3">
		<span class="text-xs font-medium text-foreground">{t('markersPanel')}</span>
		<div class="flex items-center gap-0.5">
			<ContextHelp topic="chapters" align="end" />
			<span class="px-1 font-mono text-[11px] text-muted-foreground tabular-nums">
				{sortedMarkers.length}
			</span>
			<button
				class="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
				aria-label={t('closeMarkersPanel')}
				title={t('closeMarkersPanel')}
				onclick={onClose}
			>
				<Icon icon="X" class="size-4" />
			</button>
		</div>
	</div>

	<form
		class="flex shrink-0 items-center gap-1 border-b border-border p-2"
		onsubmit={(event) => {
			event.preventDefault();
			submitAdd();
		}}
	>
		<input
			class="h-7 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-ring"
			placeholder={t('markerNamePlaceholder')}
			aria-label={t('markerLabel')}
			data-marker-add-input
			bind:value={newLabel}
		/>
		<button
			type="submit"
			class="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground transition-colors hover:bg-primary/90"
			aria-label={t('addMarkerAtPlayhead')}
			title={t('addMarkerAtPlayhead')}
			data-marker-add-submit
		>
			<Icon icon="Plus" class="size-3.5" />
		</button>
	</form>

	{#if sortedMarkers.length === 0}
		<div class="flex min-h-0 flex-1 items-center justify-center px-4 text-center">
			<p class="text-xs text-muted-foreground">{t('markersPanelEmpty')}</p>
		</div>
	{:else}
		<ul class="min-h-0 flex-1 overflow-y-auto py-1" data-marker-list>
			{#each sortedMarkers as marker, index (marker.id)}
				{@const active = Math.abs(marker.time - currentTime) < 0.5}
				{@const displayLabel = getMarkerLabel(marker, index, t('markerBaseName'))}
				<li
					class={cn(
						'group flex items-center gap-1 px-2 py-0.5',
						active ? 'bg-wash' : 'hover:bg-accent'
					)}
					data-marker-row
					data-marker-id={marker.id}
					data-marker-time={marker.time}
					data-marker-label={displayLabel}
				>
					{#if editingId === marker.id}
						<div class="flex min-w-0 flex-1 items-center gap-1.5 px-1">
							<span
								class="shrink-0 rounded-sm bg-muted px-1 font-mono text-[11px] text-muted-foreground tabular-nums"
							>
								{formatProjectTimecodeAtTime(marker.time, frameRate, startTimecode)}
							</span>
							<input
								bind:this={editInput}
								class="h-6 min-w-0 flex-1 rounded-md border border-ring bg-card px-1.5 text-xs text-foreground outline-none"
								aria-label={t('markerLabel')}
								placeholder={t('markerNamePlaceholder')}
								data-marker-rename-input
								bind:value={editValue}
								onblur={commitRename}
								onkeydown={(event) => {
									if (event.key === 'Enter') {
										event.preventDefault();
										commitRename();
									} else if (event.key === 'Escape') {
										event.preventDefault();
										cancelRename();
									}
								}}
							/>
						</div>
					{:else}
						<button
							class="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-0.5 text-left"
							data-marker-jump
							title={t('goToMarker')}
							aria-label={t('goToMarker')}
							onclick={() => onJump(marker.id)}
						>
							<span
								class="shrink-0 rounded-sm bg-muted px-1 font-mono text-[11px] text-muted-foreground tabular-nums"
								data-marker-timecode
							>
								{formatProjectTimecodeAtTime(marker.time, frameRate, startTimecode)}
							</span>
							<span class="min-w-0 truncate text-xs text-foreground" data-marker-row-label
								>{displayLabel}</span
							>
						</button>
						<button
							class="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
							aria-label={t('renameMarker')}
							title={t('renameMarker')}
							data-marker-rename
							onclick={() => startRename(marker)}
						>
							<Icon icon="Pencil" class="size-3.5" />
						</button>
						<button
							class="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-destructive"
							aria-label={t('removeMarker')}
							title={t('removeMarker')}
							data-marker-remove
							onclick={() => onRemove(marker.id)}
						>
							<Icon icon="Trash" class="size-3.5" />
						</button>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>
