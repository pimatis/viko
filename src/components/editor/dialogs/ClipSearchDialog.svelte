<script lang="ts">
	import { tick } from 'svelte';
	import Icon, { type IconName } from '$lib/icons/Icon.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Input } from '$lib/components/ui/input';
	import type { EditorState } from '$lib/editor/state.svelte';
	import {
		searchClips,
		type ClipSearchHit,
		type ClipSearchKind,
		type TextRange
	} from '$lib/editor/clip-search';
	import { formatProjectTimecodeAtTime } from '$lib/editor/start-timecode';
	import { cn } from '$lib/utils';
	import { t } from '$lib/i18n/index.svelte';

	let { editor }: { editor: EditorState } = $props();

	const KIND_ICONS: Record<ClipSearchKind, IconName> = {
		video: 'FileVideo',
		audio: 'AudioLines',
		image: 'Image',
		text: 'Type',
		caption: 'Captions',
		sticker: 'Sticker',
		shape: 'Square',
		clip: 'Layers'
	};

	let query = $state('');
	let activeIndex = $state(0);
	let inputEl = $state<HTMLInputElement | null>(null);
	let wasOpen = false;

	const results = $derived(searchClips(editor.tracks, query, { assets: editor.mediaAssets }));
	const hasQuery = $derived(query.trim().length > 0);

	type HighlightPart = { text: string; match: boolean };

	function highlightParts(text: string, ranges: TextRange[]): HighlightPart[] {
		if (!ranges.length) return [{ text, match: false }];
		const parts: HighlightPart[] = [];
		let cursor = 0;
		for (const range of ranges) {
			const start = Math.max(cursor, Math.min(text.length, range.start));
			const end = Math.max(start, Math.min(text.length, range.end));
			if (start > cursor) parts.push({ text: text.slice(cursor, start), match: false });
			if (end > start) parts.push({ text: text.slice(start, end), match: true });
			cursor = end;
		}
		if (cursor < text.length) parts.push({ text: text.slice(cursor), match: false });
		return parts.length > 0 ? parts : [{ text, match: false }];
	}

	function selectHit(hit: ClipSearchHit) {
		editor.selectClipFromSearch(hit.clipId);
	}

	$effect(() => {
		if (!editor.clipSearchOpen) {
			wasOpen = false;
			return;
		}
		if (wasOpen) return;
		wasOpen = true;
		query = '';
		activeIndex = 0;
		void tick().then(() => inputEl?.focus());
	});

	$effect(() => {
		if (activeIndex >= results.length && activeIndex !== 0) activeIndex = 0;
	});

	// capture the navigation keys while the dialog is open so the timeline's
	// Escape and arrow bindings never see them
	$effect(() => {
		if (!editor.clipSearchOpen) return;
		const handleKeydown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopImmediatePropagation();
				editor.clipSearchOpen = false;
				return;
			}
			if (event.ctrlKey || event.metaKey || event.altKey) return;
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				event.stopImmediatePropagation();
				if (results.length === 0) return;
				const direction = event.key === 'ArrowDown' ? 1 : -1;
				activeIndex = (activeIndex + direction + results.length) % results.length;
				return;
			}
			if (event.key === 'Enter') {
				const hit = results[activeIndex];
				if (!hit) return;
				event.preventDefault();
				event.stopImmediatePropagation();
				selectHit(hit);
			}
		};
		window.addEventListener('keydown', handleKeydown, true);
		return () => window.removeEventListener('keydown', handleKeydown, true);
	});
</script>

<Dialog.Root bind:open={editor.clipSearchOpen}>
	<Dialog.Content
		data-clip-search-dialog
		class="hw-dialog max-h-[70dvh] sm:max-w-md"
		overlayClass="bg-black/45"
	>
		<Dialog.Header class="hw-dialog-header">
			<Dialog.Title class="text-sm leading-tight font-medium">{t('findClip')}</Dialog.Title>
			<Dialog.Description class="text-xs leading-snug">
				{t('findClipHint')}
			</Dialog.Description>
		</Dialog.Header>
		<div class="shrink-0 border-b border-border px-4 py-2.5">
			<div class="relative">
				<Icon
					icon="Search"
					class="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
				/>
				<Input
					bind:ref={inputEl}
					bind:value={query}
					type="search"
					placeholder={t('findClipPlaceholder')}
					aria-label={t('findClipPlaceholder')}
					class="h-8 bg-card pl-8 text-xs"
					data-clip-search-input
					autocomplete="off"
					spellcheck={false}
					oninput={() => (activeIndex = 0)}
				/>
			</div>
		</div>
		<div
			class="hw-dialog-body !p-0"
			role="listbox"
			aria-label={t('findClip')}
			data-clip-search-list
		>
			{#if !hasQuery}
				<p class="px-4 py-6 text-center text-xs text-muted-foreground" data-clip-search-hint>
					{t('findClipKeyboardHint')}
				</p>
			{:else if results.length === 0}
				<p class="px-4 py-6 text-center text-xs text-muted-foreground" data-clip-search-empty>
					{t('findClipNoResults')}
				</p>
			{:else}
				{#each results as hit, index (hit.clipId)}
					<button
						type="button"
						role="option"
						aria-selected={index === activeIndex}
						data-clip-search-result={hit.clipId}
						data-clip-search-index={index}
						data-clip-search-match={hit.matchField}
						class={cn(
							'flex w-full items-center gap-2 border-b border-border px-3 py-2 text-left text-xs transition-colors last:border-b-0',
							index === activeIndex ? 'bg-wash text-foreground' : 'hover:bg-accent'
						)}
						onmouseenter={() => (activeIndex = index)}
						onclick={() => selectHit(hit)}
					>
						<Icon icon={KIND_ICONS[hit.kind]} class="size-4 shrink-0 text-muted-foreground" />
						<span class="min-w-0 flex-1 truncate font-medium text-foreground"
							>{#each highlightParts(hit.label, hit.labelRanges) as part, partIndex (partIndex)}{#if part.match}<mark
										class="rounded-[2px] bg-amber-200/80 px-0 text-foreground dark:bg-amber-400/30"
										data-clip-search-mark>{part.text}</mark
									>{:else}{part.text}{/if}{/each}</span
						>
						<span
							class="max-w-[38%] shrink-0 truncate rounded-sm bg-muted px-1 py-0.5 text-[11px] text-muted-foreground"
							>{#each highlightParts(hit.trackName, hit.trackRanges) as part, partIndex (partIndex)}{#if part.match}<mark
										class="rounded-[2px] bg-amber-200/80 px-0 text-foreground dark:bg-amber-400/30"
										data-clip-search-mark>{part.text}</mark
									>{:else}{part.text}{/if}{/each}</span
						>
						<span class="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
							{formatProjectTimecodeAtTime(
								hit.startTime,
								editor.frameRate,
								editor.startTimecode
							)}
						</span>
					</button>
				{/each}
			{/if}
		</div>
	</Dialog.Content>
</Dialog.Root>
