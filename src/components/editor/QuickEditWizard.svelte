<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import type { IconName } from '$lib/icons/Icon.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Progress } from '$lib/components/ui/progress';
	import { CAPTION_PRESETS } from '$lib/editor/captions';
	import { roundToFrame, type Clip } from '$lib/editor/timeline';
	import type { EditorState } from '$lib/editor/state.svelte';
	import { nextStep } from '$lib/editor/next-step.svelte';
	import type { MediaKind } from '$lib/editor/sidebar';
	import { cn } from '$lib/utils';
	import { sound } from '$lib/sound';
	import { t, type MessageKey } from '$lib/i18n/index.svelte';

	type RecipeId = 'silence' | 'shorts' | 'captions' | 'shortClip';
	type Recipe = {
		id: RecipeId;
		icon: IconName;
		title: MessageKey;
		description: MessageKey;
	};

	let {
		editor,
		onOpenCaptionEditor = () => {}
	}: { editor: EditorState; onOpenCaptionEditor?: () => void } = $props();

	const recipes: Recipe[] = [
		{
			id: 'silence',
			icon: 'Scissors',
			title: 'quickEditCleanSilenceTitle',
			description: 'quickEditCleanSilenceBody'
		},
		{
			id: 'shorts',
			icon: 'Smartphone',
			title: 'quickEditVerticalTitle',
			description: 'quickEditVerticalBody'
		},
		{
			id: 'captions',
			icon: 'Captions',
			title: 'quickEditCaptionsTitle',
			description: 'quickEditCaptionsBody'
		},
		{
			id: 'shortClip',
			icon: 'Slice',
			title: 'quickEditShortClipTitle',
			description: 'quickEditShortClipBody'
		}
	];

	let running = $state<RecipeId | null>(null);
	let message = $state<string | null>(null);
	let dialogRef = $state<HTMLDivElement | null>(null);

	const assetsById = $derived(
		new Map(editor.mediaAssets.map((asset) => [asset.id, asset] as const))
	);
	const mediaClips = $derived(
		editor.tracks
			.flatMap((track) => track.clips)
			.filter((clip) => Boolean(clip.assetId) && !clip.caption)
	);

	function findTarget(kinds: readonly MediaKind[]): Clip | null {
		const candidates = mediaClips.filter((clip) => {
			const asset = clip.assetId ? assetsById.get(clip.assetId) : null;
			if (!asset?.src) return false;
			return kinds.includes(asset.kind);
		});
		if (candidates.length === 0) return null;
		const selected = editor.selectedClip;
		if (selected && candidates.some((clip) => clip.id === selected.id)) return selected;
		return (
			candidates.find((clip) => {
				const asset = clip.assetId ? assetsById.get(clip.assetId) : null;
				return asset?.kind === 'video';
			}) ?? candidates[0]
		);
	}

	const targets = $derived<Record<RecipeId, Clip | null>>({
		silence: findTarget(['video', 'audio']),
		shorts: findTarget(['video', 'image']),
		captions: findTarget(['video', 'audio']),
		shortClip: findTarget(['video', 'audio', 'image'])
	});

	$effect(() => {
		if (editor.quickEditOpen) message = null;
	});

	function handleOpenAutoFocus(event: Event) {
		event.preventDefault();
		requestAnimationFrame(() => {
			dialogRef?.scrollTo({ top: 0 });
			dialogRef?.querySelector<HTMLElement>('[data-quick-edit-title]')?.focus({ preventScroll: true });
		});
	}

	function progressFor(id: RecipeId): number | null {
		if (running !== id) return null;
		if (id === 'shorts') {
			return editor.autoReframeProgress === null
				? null
				: Math.round(editor.autoReframeProgress * 100);
		}
		if (id === 'captions') {
			return editor.isTranscribing ? Math.round(editor.transcribeProgress) : null;
		}
		return null;
	}

	function runningLabel(id: RecipeId): MessageKey {
		if (id === 'shorts') return 'quickEditFramingSubject';
		if (id === 'captions') return 'quickEditTranscribing';
		return 'quickEditScanningSilence';
	}

	function applyShortClipRange(target: Clip) {
		const desired = Math.min(30, target.duration);
		const clipEnd = target.startTime + target.duration;
		let start = target.startTime;
		if (editor.currentTime > target.startTime && editor.currentTime < clipEnd) {
			start = Math.max(
				target.startTime,
				Math.min(clipEnd - desired, editor.currentTime - desired / 2)
			);
		}
		const inPoint = roundToFrame(start);
		const outPoint = roundToFrame(Math.min(clipEnd, inPoint + desired));
		editor.selectedClipId = target.id;
		editor.inOutPoints = { in: inPoint, out: outPoint };
		editor.currentTime = inPoint;
		editor.projectNotice = t('quickEditShortRangeSet', {
			seconds: Math.max(1, Math.round(outPoint - inPoint))
		});
		sound.success();
		editor.quickEditOpen = false;
		editor.openExportDialog();
	}

	async function runRecipe(id: RecipeId) {
		if (running || editor.isTranscribing) return;
		const target = targets[id];
		if (!target) return;
		message = null;
		sound.select();
		if (id === 'shortClip') {
			applyShortClipRange(target);
			return;
		}

		editor.selectedClipId = target.id;
		running = id;
		try {
			if (id === 'silence') {
				sound.start();
				await editor.applySilenceCut();
				editor.quickEditOpen = false;
				return;
			}

			if (id === 'shorts') {
				sound.start();
				editor.applyExportPreset('tiktok-1080x1920');
				const asset = target.assetId ? assetsById.get(target.assetId) : null;
				if (asset?.kind === 'video') {
					await editor.handleAutoReframeChange(target.id, { enabled: true, strength: 0.8 });
				} else {
					editor.projectNotice = t('quickEditVerticalReady');
					nextStep.show('nextStepAfterVertical', 'export');
				}
				editor.quickEditOpen = false;
				return;
			}

			if (id === 'captions') {
				sound.start();
				if (editor.captionSegments.length > 0) {
					editor.setCaptionBurnIn(true);
					editor.projectNotice = t('quickEditCaptionsReady');
					onOpenCaptionEditor();
					editor.quickEditOpen = false;
					return;
				}
				await editor.handleTranscribeMedia(CAPTION_PRESETS[0]?.id ?? '');
				if (editor.captionSegments.length > 0) {
					editor.setCaptionBurnIn(true);
					onOpenCaptionEditor();
					editor.quickEditOpen = false;
				} else {
					message = editor.transcribeError ?? editor.projectNotice ?? t('quickEditNoCaptionsYet');
				}
			}
		} finally {
			running = null;
		}
	}
</script>

<Dialog.Root bind:open={editor.quickEditOpen}>
	<Dialog.Content
		bind:ref={dialogRef}
		data-quick-edit-dialog
		overlayClass="z-[120]"
		class="z-[121] max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl"
		onOpenAutoFocus={handleOpenAutoFocus}
	>
		<Dialog.Header>
			<div class="flex items-start gap-3 pr-7">
				<div
					class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
				>
					<Icon icon="Sparkles" class="size-5" />
				</div>
				<div class="min-w-0">
					<Dialog.Title
						data-quick-edit-title
						tabindex={-1}
						class="text-base leading-tight font-medium outline-none"
					>
						{t('quickEditTitle')}
					</Dialog.Title>
					<Dialog.Description class="mt-1.5 text-xs leading-relaxed text-muted-foreground">
						{t('quickEditDescription')}
					</Dialog.Description>
				</div>
			</div>
		</Dialog.Header>

		<div class="grid gap-2 sm:grid-cols-2" data-quick-edit-cards>
			{#each recipes as recipe (recipe.id)}
				{@const target = targets[recipe.id]}
				{@const isRunning = running === recipe.id}
				{@const progress = progressFor(recipe.id)}
				{@const disabled = running !== null || !target || (editor.isTranscribing && recipe.id === 'captions')}
				<button
					type="button"
					data-quick-recipe={recipe.id}
					disabled={disabled}
					onclick={() => void runRecipe(recipe.id)}
					class={cn(
						'group flex min-h-44 flex-col items-start gap-2 rounded-xl border border-border bg-background p-4 text-left transition-colors',
						!isRunning && 'disabled:cursor-not-allowed disabled:opacity-50',
						target && running === null && 'hover:border-primary/50 hover:bg-accent/40'
					)}
				>
					<span class="flex w-full items-start justify-between gap-2">
						<span
							class={cn(
								'flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground/70 transition-colors',
								target && running === null && 'group-hover:bg-primary/10 group-hover:text-primary'
							)}
						>
							{#if isRunning}
								<Icon icon="Loader2" class="size-4 animate-spin text-primary" />
							{:else}
								<Icon icon={recipe.icon} class="size-4" />
							{/if}
						</span>
						{#if isRunning && progress !== null}
							<span class="rounded-md bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary tabular-nums">
								{progress}%
							</span>
						{/if}
					</span>

					<span class="text-[13px] leading-snug font-medium text-foreground">
						{t(recipe.title)}
					</span>
					<span class="text-xs leading-relaxed text-muted-foreground">
						{t(recipe.description)}
					</span>

					<span class="mt-auto flex w-full flex-col gap-1.5 pt-1">
						{#if isRunning}
							{#if progress !== null}
								<Progress value={progress} class="h-1" />
							{/if}
							<span class="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
								{t(runningLabel(recipe.id))}
							</span>
						{:else if !target}
							<span class="text-xs leading-relaxed text-muted-foreground">
								{recipe.id === 'shorts'
									? t('quickEditNeedsVisualClip')
									: t('quickEditNeedsClip')}
							</span>
						{:else}
							<span class="flex w-full items-center justify-between gap-2 border-t border-border pt-2">
								<span class="min-w-0 truncate text-xs text-muted-foreground">
									{t('quickEditUsesClip', { name: target.name })}
								</span>
								<span class="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
									{t('quickEditRun')}
									<Icon icon="ArrowRight" class="size-3.5" />
								</span>
							</span>
						{/if}
					</span>
				</button>
			{/each}
		</div>

		{#if message}
			<div
				data-quick-edit-message
				class="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-relaxed text-destructive"
				role="status"
			>
				{message}
			</div>
		{/if}

		<Dialog.Footer class="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
			<span class="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
				<Icon icon="History" class="size-3.5" />
				{t('quickEditUndoHint')}
			</span>
			<Button variant="outline" size="sm" onclick={() => (editor.quickEditOpen = false)}>
				{t('close')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
