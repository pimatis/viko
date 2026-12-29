<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import ContextHelp from './ContextHelp.svelte';
	import { cn } from '$lib/utils';
	import { formatChapterTime, getChapters } from '$lib/editor/chapters';
	import { t } from '$lib/i18n/index.svelte';
	import type { Marker } from '$lib/editor/timeline';

	type Props = {
		markers: Marker[];
		currentTime?: number;
		onJump: (id: string) => void;
		onRemove: (id: string) => void;
		onClose?: () => void;
	};

	let { markers, currentTime = 0, onJump, onRemove, onClose = () => {} }: Props = $props();

	const chapters = $derived(getChapters(markers, t('chapterFallback')));
</script>

<div
	data-chapters-panel
	class="flex h-56 shrink-0 flex-col border-t border-border bg-card select-none"
>
	<div class="flex h-8 shrink-0 items-center justify-between border-b border-border px-3">
		<span class="text-xs font-medium text-foreground">{t('chaptersPanel')}</span>
		<div class="flex items-center gap-0.5">
			<ContextHelp topic="chapters" align="end" />
			<span class="px-1 font-mono text-[11px] text-muted-foreground tabular-nums">
				{chapters.length}
			</span>
			<button
				class="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
				aria-label={t('closeChaptersPanel')}
				onclick={onClose}
			>
				<Icon icon="X" class="size-4" />
			</button>
		</div>
	</div>

	{#if chapters.length === 0}
		<div class="flex min-h-0 flex-1 items-center justify-center px-4 text-center">
			<p class="text-xs text-muted-foreground">{t('noMarkersYet')}</p>
		</div>
	{:else}
		<ul class="min-h-0 flex-1 overflow-y-auto py-1" data-chapter-list>
			{#each chapters as chapter, index (chapter.id)}
				{@const active = Math.abs(chapter.time - currentTime) < 0.5}
				<li
					class={cn(
						'group flex items-center gap-2 px-2 py-1',
						active ? 'bg-wash' : 'hover:bg-accent'
					)}
					data-chapter-row={formatChapterTime(chapter.time)}
				>
					<button
						class="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-0.5 text-left"
						onclick={() => onJump(chapter.id)}
						title={t('jumpToChapter')}
						aria-label={t('jumpToChapter')}
					>
						<span class="w-4 shrink-0 text-right font-mono text-[11px] text-muted-foreground">
							{index + 1}
						</span>
						<span class="shrink-0 rounded-sm bg-muted px-1 font-mono text-[11px] text-muted-foreground tabular-nums">
							{formatChapterTime(chapter.time)}
						</span>
						<span class="min-w-0 truncate text-xs text-foreground">{chapter.title}</span>
					</button>
					<button
						class="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-destructive"
						onclick={() => onRemove(chapter.id)}
						title={t('removeChapter')}
						aria-label={t('removeChapter')}
					>
						<Icon icon="Trash" class="size-3.5" />
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>
