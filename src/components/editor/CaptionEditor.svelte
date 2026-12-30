<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Dialog from '$lib/components/ui/dialog';
	import ContextHelp from './ContextHelp.svelte';
	import { Input } from '$lib/components/ui/input';
	import { Progress } from '$lib/components/ui/progress';
	import { cn } from '$lib/utils';
	import {
		isTranslationLanguageId,
		TRANSLATION_LANGUAGE_OPTIONS,
		type TranslationLanguageId
	} from '$lib/translation/options';
	import {
		CAPTION_PRESETS,
		getCaptionPositionFromY,
		getCaptionPositionY,
		parseCaptionFile,
		serializeCaptionSegments,
		type CaptionFileFormat,
		type CaptionPosition,
		type CaptionSegment
	} from '$lib/editor/captions';
	import {
		detectFillerCandidates,
		summarizeFillerCandidates,
		type FillerCandidate,
		type FillerCleanupPayload
	} from '$lib/editor/filler';
	import { isCaptionSearchEmpty, planCaptionReplace } from '$lib/editor/caption-replace';
	import { suggestChapters, type SuggestedChapter } from '$lib/editor/chapters-auto';
	import { formatChapterTime } from '$lib/editor/chapters';
	import { onMount } from 'svelte';
	import { matchesShortcut } from '$lib/shortcuts';
	import { key } from '$lib/editor/keymap.svelte';
	import { nextStep } from '$lib/editor/next-step.svelte';
	import type { TextStyle } from '$lib/editor/text';
	import { t } from '$lib/i18n/index.svelte';

	type Props = {
		open?: boolean;
		segments?: CaptionSegment[];
		captionStyle?: { textStyle: TextStyle; positionY: number };
		burnIn?: boolean;
		karaoke?: boolean;
		highlightColor?: string;
		onChange?: (segments: CaptionSegment[]) => void;
		onStyleChange?: (textStyle: TextStyle, positionY: number) => void;
		onBurnInChange?: (enabled: boolean) => void;
		onKaraokeChange?: (enabled: boolean) => void;
		onHighlightColorChange?: (color: string) => void;
		onSeek?: (time: number) => void;
		onDeleteWords?: (ranges: { start: number; end: number }[]) => void;
		onCleanFillers?: (payload: FillerCleanupPayload) => boolean;
		onBalanceCaptions?: () => void;
		onReplaceCaptions?: (search: string, replacement: string) => void;
		onCreateChapters?: (chapters: SuggestedChapter[]) => void;
		onDestructiveAction?: () => void;
		captionTracks?: { id: string; name: string; visible: boolean; offset: number }[];
		activeCaptionTrackId?: string | null;
		onCaptionTrackChange?: (trackId: string) => void;
		onCaptionVisibilityChange?: (trackId: string, visible: boolean) => void;
		onCaptionOffsetChange?: (trackId: string, offset: number) => void;
		translationTarget?: TranslationLanguageId;
		onTranslationTargetChange?: (language: TranslationLanguageId) => void;
		translating?: boolean;
		translateProgress?: number;
		translateFileName?: string | null;
		translateError?: string | null;
		translatePhase?: 'loading' | 'translating';
		translateCompleted?: number;
		translateTotal?: number;
		onTranslate?: () => void;
		onCancelTranslate?: () => void;
	};

	let {
		open = $bindable(false),
		segments = [],
		captionStyle = { textStyle: CAPTION_PRESETS[0].textStyle, positionY: 88 },
		burnIn = true,
		karaoke = false,
		highlightColor = '#ffd400',
		onChange = () => {},
		onStyleChange = () => {},
		onBurnInChange = () => {},
		onKaraokeChange = () => {},
		onHighlightColorChange = () => {},
		onSeek = () => {},
		onDeleteWords = () => {},
		onCleanFillers = () => true,
		onBalanceCaptions = () => {},
		onReplaceCaptions = () => {},
		onCreateChapters = () => {},
		onDestructiveAction = () => {},
		captionTracks = [],
		activeCaptionTrackId = null,
		onCaptionTrackChange = () => {},
		onCaptionVisibilityChange = () => {},
		onCaptionOffsetChange = () => {},
		translationTarget = 'en',
		onTranslationTargetChange = () => {},
		translating = false,
		translateProgress = 0,
		translateFileName = null,
		translateError = null,
		translatePhase = 'loading',
		translateCompleted = 0,
		translateTotal = 0,
		onTranslate = () => {},
		onCancelTranslate = () => {}
	}: Props = $props();

	onMount(() => {
		window.addEventListener('keydown', handleKeydown);
		return () => window.removeEventListener('keydown', handleKeydown);
	});
	let fileInput = $state<HTMLInputElement | null>(null);
	let error = $state<string | null>(null);
	// text-based editing: selected words as `segmentIndex:wordIndex` keys
	let selectedWords = $state(new Set<string>());
	let selectionAnchor = $state<string | null>(null);
	// filler cleanup preview: nothing is cut until the user confirms here
	let fillerDialogOpen = $state(false);
	let fillerCandidates = $state<FillerCandidate[]>([]);
	let chapterDialogOpen = $state(false);
	let chapterSuggestions = $state<SuggestedChapter[]>([]);
	let selectedFillerIds = $state(new Set<string>());
	let replaceSearch = $state('');
	let replaceWith = $state('');
	const replacePlan = $derived(
		planCaptionReplace(
			segments.map((segment) => segment.text),
			replaceSearch,
			replaceWith
		)
	);
	const canReplaceCaptions = $derived(
		!isCaptionSearchEmpty(replaceSearch) && replacePlan.changedLines > 0
	);
	const fillerGroups = $derived({
		filler: fillerCandidates.filter((candidate) => candidate.kind === 'filler'),
		stutter: fillerCandidates.filter((candidate) => candidate.kind === 'stutter')
	});
	const allFillerSummary = $derived(summarizeFillerCandidates(fillerCandidates));
	const selectedFillerCandidates = $derived(
		fillerCandidates.filter((candidate) => selectedFillerIds.has(candidate.id))
	);
	const selectedFillerSummary = $derived(summarizeFillerCandidates(selectedFillerCandidates));

	// Phones show the editor as a bottom sheet, so it starts collapsed. It also
	// closes when the viewport shrinks to phone size, so it never covers the
	// preview and timeline after a resize.
	onMount(() => {
		const query = window.matchMedia('(max-width: 767px)');
		let wasPhone = false;
		const apply = () => {
			const phone = query.matches;
			if (phone && !wasPhone) open = false;
			wasPhone = phone;
		};
		apply();
		query.addEventListener('change', apply);
		return () => query.removeEventListener('change', apply);
	});

	const MIN_DURATION = 1 / 30;
	const position = $derived(getCaptionPositionFromY(captionStyle.positionY));

	function updateSegment(index: number, update: Partial<CaptionSegment>) {
		const next = segments.map((segment, segmentIndex) => {
			if (segmentIndex !== index) return segment;
			const startTime = Math.max(
				0,
				Number(update.startTime ?? segment.startTime) || 0
			);
			const duration = Math.max(
				MIN_DURATION,
				Number(update.duration ?? segment.duration) || MIN_DURATION
			);
			return {
				...segment,
				...update,
				startTime: Math.round(startTime * 30) / 30,
				duration: Math.max(MIN_DURATION, Math.round(duration * 30) / 30)
			};
		});
		onChange(next);
	}

	function updateEnd(index: number, rawEnd: number) {
		const segment = segments[index];
		if (!segment) return;
		const end = Math.max(segment.startTime + MIN_DURATION, Number(rawEnd) || 0);
		updateSegment(index, { duration: end - segment.startTime });
	}

	function addSegment() {
		const last = segments.at(-1);
		const startTime = last ? last.startTime + last.duration : 0;
		onChange([...segments, { text: 'New caption', startTime, duration: 2 }]);
		onSeek(startTime);
	}

	function segmentWords(segment: CaptionSegment): string[] {
		return segment.text.trim().split(/\s+/).filter(Boolean);
	}

	function wordRange(segment: CaptionSegment, from: number, to: number) {
		const words = segmentWords(segment);
		if (words.length === 0) return null;
		const total = words.reduce((sum, word) => sum + word.length, 0) || 1;
		const weight = (start: number, end: number) =>
			words.slice(start, end).reduce((sum, word) => sum + word.length, 0) / total;
		const startTime = segment.startTime + segment.duration * weight(0, from);
		const endTime = segment.startTime + segment.duration * weight(0, to);
		return endTime > startTime ? { start: startTime, end: endTime } : null;
	}

	function toggleWord(index: number, wordIndex: number, additive: boolean) {
		const key = `${index}:${wordIndex}`;
		if (additive && selectionAnchor) {
			const [anchorSegment, anchorWord] = selectionAnchor.split(':').map(Number);
			if (anchorSegment === index) {
				const from = Math.min(anchorWord, wordIndex);
				const to = Math.max(anchorWord, wordIndex);
				const next = new Set(selectedWords);
				for (let word = from; word <= to; word += 1) next.add(`${index}:${word}`);
				selectedWords = next;
				return;
			}
		}
		const next = new Set(selectedWords);
		if (next.has(key)) next.delete(key);
		else next.add(key);
		selectedWords = next;
		selectionAnchor = key;
	}

	const hasSelection = $derived(selectedWords.size > 0);

	function handleKeydown(event: KeyboardEvent) {
		if (!matchesShortcut(event, key('delete')) && event.key !== 'Backspace') return;
		if (!hasSelection) return;
		const target = event.target as HTMLElement | null;
		const tag = target?.tagName;
		if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;
		event.preventDefault();
		event.stopPropagation();
		deleteSelectedWords();
	}

	function deleteSelectedWords() {
		if (selectedWords.size === 0) return;
		const ranges = new Map<number, { from: number; to: number }>();
		for (const key of selectedWords) {
			const [segmentIndex, wordIndex] = key.split(':').map(Number);
			const current = ranges.get(segmentIndex);
			if (!current) ranges.set(segmentIndex, { from: wordIndex, to: wordIndex + 1 });
			else {
				current.from = Math.min(current.from, wordIndex);
				current.to = Math.max(current.to, wordIndex + 1);
			}
		}
		const times: { start: number; end: number }[] = [];
		for (const [segmentIndex, { from, to }] of ranges) {
			const segment = segments[segmentIndex];
			if (!segment) continue;
			const range = wordRange(segment, from, to);
			if (range) times.push(range);
		}
		if (times.length === 0) return;
		times.sort((a, b) => a.start - b.start);
		onDeleteWords(times);
		onDestructiveAction();
		selectedWords = new Set();
		selectionAnchor = null;
	}

	function removeSegment(index: number) {
		onChange(segments.filter((_, segmentIndex) => segmentIndex !== index));
		onDestructiveAction();
	}

	function openFillerCleanup() {
		const found = detectFillerCandidates(segments);
		fillerCandidates = found;
		selectedFillerIds = new Set(found.map((candidate) => candidate.id));
		fillerDialogOpen = true;
	}

	function openChapterSuggestions() {
		chapterSuggestions = suggestChapters(segments);
		chapterDialogOpen = true;
	}

	function closeChapterSuggestions() {
		chapterDialogOpen = false;
		chapterSuggestions = [];
	}

	function confirmChapterSuggestions() {
		if (chapterSuggestions.length === 0) return;
		onCreateChapters(chapterSuggestions);
		chapterDialogOpen = false;
		chapterSuggestions = [];
	}

	function toggleFillerCandidate(id: string, checked: boolean) {
		const next = new Set(selectedFillerIds);
		if (checked) next.add(id);
		else next.delete(id);
		selectedFillerIds = next;
	}

	function selectAllFillers() {
		selectedFillerIds = new Set(fillerCandidates.map((candidate) => candidate.id));
	}

	function clearFillerSelection() {
		selectedFillerIds = new Set();
	}

	function confirmFillerCleanup() {
		if (selectedFillerCandidates.length === 0) return;
		const applied = onCleanFillers({
			ranges: selectedFillerCandidates.map((candidate) => ({
				start: candidate.startTime,
				end: candidate.endTime
			})),
			wordCount: selectedFillerSummary.wordCount
		});
		if (!applied) return;
		fillerDialogOpen = false;
		fillerCandidates = [];
		selectedFillerIds = new Set();
		onDestructiveAction();
	}

	function mergeWithNext(index: number) {
		const current = segments[index];
		const next = segments[index + 1];
		if (!current || !next) return;
		const end = Math.max(current.startTime + current.duration, next.startTime + next.duration);
		const merged: CaptionSegment = {
			text: `${current.text} ${next.text}`.trim(),
			startTime: current.startTime,
			duration: end - current.startTime
		};
		onChange([...segments.slice(0, index), merged, ...segments.slice(index + 2)]);
	}

	function splitSegment(index: number) {
		const segment = segments[index];
		if (!segment) return;
		const words = segment.text.trim().split(/\s+/);
		const firstWords = words.slice(0, Math.max(1, Math.ceil(words.length / 2)));
		const secondWords = words.slice(firstWords.length);
		const firstDuration = Math.max(MIN_DURATION, Math.round((segment.duration / 2) * 30) / 30);
		const secondDuration = Math.max(MIN_DURATION, segment.duration - firstDuration);
		const first: CaptionSegment = {
			text: firstWords.join(' '),
			startTime: segment.startTime,
			duration: firstDuration
		};
		const second: CaptionSegment = {
			text: (secondWords.join(' ') || firstWords.join(' ')).trim(),
			startTime: segment.startTime + firstDuration,
			duration: secondDuration
		};
		onChange([...segments.slice(0, index), first, second, ...segments.slice(index + 1)]);
	}

	function handleReplaceAll() {
		if (!canReplaceCaptions) return;
		onReplaceCaptions(replaceSearch, replaceWith);
		selectedWords = new Set();
		selectionAnchor = null;
	}

	function applyPreset(presetId: string) {
		const preset = CAPTION_PRESETS.find((item) => item.id === presetId);
		if (!preset) return;
		onStyleChange({ ...preset.textStyle }, preset.positionY);
	}

	function updateStyle(update: Partial<TextStyle>) {
		onStyleChange({ ...captionStyle.textStyle, ...update }, captionStyle.positionY);
	}

	function updatePosition(nextPosition: CaptionPosition) {
		onStyleChange({ ...captionStyle.textStyle }, getCaptionPositionY(nextPosition));
	}

	function handleImport(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		void file.text().then((content) => {
			const imported = parseCaptionFile(content);
			if (imported.length === 0) {
				error = 'No valid SRT/VTT cues found';
				return;
			}
			error = null;
			onChange(imported);
			nextStep.show('nextStepAfterCaptions', 'transcript');
		});
	}

	function exportFile(format: CaptionFileFormat) {
		if (segments.length === 0) return;
		const blob = new Blob([serializeCaptionSegments(segments, format)], {
			type: format === 'srt' ? 'application/x-subrip' : 'text/vtt'
		});
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = `captions.${format}`;
		link.click();
		URL.revokeObjectURL(url);
	}

	function toHex(color: string | undefined, fallback: string): string {
		if (!color) return fallback;
		if (/^#[0-9a-f]{6}$/i.test(color)) return color;
		if (/^#[0-9a-f]{3}$/i.test(color)) {
			return `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}`;
		}
		if (/^#[0-9a-f]{8}$/i.test(color)) return color.slice(0, 7);
		return fallback;
	}

	function formatTime(seconds: number): string {
		const total = Math.max(0, seconds);
		const minutes = Math.floor(total / 60);
		const rest = (total % 60).toFixed(2).padStart(5, '0');
		return `${minutes}:${rest}`;
	}

	function changeCaptionTrack(event: Event) {
		const value = (event.currentTarget as HTMLSelectElement).value;
		if (value) onCaptionTrackChange(value);
	}

	function changeTranslationTarget(event: Event) {
		const value = (event.currentTarget as HTMLSelectElement).value;
		if (isTranslationLanguageId(value)) onTranslationTargetChange(value);
	}

	const activePresetId = $derived(
		CAPTION_PRESETS.find(
			(preset) =>
				preset.textStyle.fontFamily === captionStyle.textStyle.fontFamily &&
				preset.textStyle.fontSize === captionStyle.textStyle.fontSize &&
				preset.textStyle.fontWeight === captionStyle.textStyle.fontWeight &&
				preset.textStyle.outlineWidth === captionStyle.textStyle.outlineWidth
		)?.id ?? ''
	);
</script>

{#if open}
	<button
		type="button"
		class="fixed inset-0 z-[94] bg-black/50 md:hidden"
		aria-label={t('closeCaptionEditor')}
		onclick={() => (open = false)}
	></button>
{/if}
<section
		class="flex shrink-0 flex-col overflow-x-hidden border-t border-border bg-card max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-[95] max-md:w-full max-md:rounded-t-xl max-md:shadow-hw-dialog max-md:safe-bottom {open
		? 'max-md:max-h-[calc(100dvh-5rem)] max-md:h-[60dvh] md:h-64'
		: 'h-9 max-md:h-auto'}"
>
	{#if open}
		<div
			class="mx-auto mt-1.5 h-1 w-10 shrink-0 rounded-full bg-border-strong md:hidden"
			aria-hidden="true"
		></div>
	{/if}
	<div
		class={cn(
			'flex h-auto shrink-0 flex-wrap items-center gap-2 px-3 py-1 md:h-9 md:flex-nowrap md:py-0',
			open && 'border-b border-border'
		)}
	>
		<button
			type="button"
			class="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-foreground transition-colors hover:bg-accent max-md:min-h-9"
			onclick={() => (open = !open)}
			aria-expanded={open}
		>
			<Icon icon="Captions" class="size-3.5 text-muted-foreground" />
			{t('captionEditor2')}
			{#if open}<Icon icon="ChevronDown" class="size-3.5 text-muted-foreground" />{:else}<Icon
					icon="ChevronUp"
					class="size-3.5 text-muted-foreground"
				/>{/if}
		</button>
		<span class="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground tabular-nums"
			>{t('xCues', { count: segments.length })}</span
		>
		<ContextHelp topic="captionEditor" side="top" align="start" />
		<div class="ml-auto flex items-center gap-0.5 max-md:basis-full max-md:justify-end">
			{#if open}
				<Button
					variant="ghost"
					size="xs"
					class="h-7 gap-1 text-xs max-md:min-h-9 max-md:px-2"
					onclick={onBalanceCaptions}
					disabled={segments.length === 0}
					aria-label={t('balanceCaptionLines')}
					title={t('balanceCaptionLines')}
				>
					<Icon icon="AlignCenter" class="size-3.5" />
					<span class="max-xl:sr-only">{t('balanceCaptionLines')}</span>
				</Button>
				<Button
					variant="ghost"
					size="xs"
					class="h-7 gap-1 text-xs max-md:min-h-9 max-md:px-2"
					onclick={openChapterSuggestions}
					disabled={segments.length === 0}
					aria-label={t('suggestChapters')}
					title={t('suggestChapters')}
					data-suggest-chapters
				>
					<Icon icon="BookMarked" class="size-3.5" />
					<span class="max-xl:sr-only">{t('suggestChapters')}</span>
				</Button>
				<Button
					variant="ghost"
					size="xs"
					class="h-7 gap-1 text-xs max-md:min-h-9 max-md:px-2"
					onclick={openFillerCleanup}
					disabled={segments.length === 0}
					aria-label={t('cleanFillerWords')}
					title={t('cleanFillerWords')}
				>
					<Icon icon="Sparkles" class="size-3.5" />
					<span class="max-xl:sr-only">{t('cleanFillerWords')}</span>
				</Button>
				<input
					bind:this={fileInput}
					type="file"
					accept=".srt,.vtt,text/vtt,application/x-subrip"
					class="hidden"
					onchange={handleImport}
				/>
				<Button
					variant="ghost"
					size="icon-xs"
					onclick={() => fileInput?.click()}
					class="size-7 max-md:min-h-9 max-md:min-w-11"
					aria-label={t('importCaptions')}><Icon icon="Upload" class="size-3.5" /></Button
				>
				<Button
					variant="ghost"
					size="icon-xs"
					onclick={() => exportFile('srt')}
					disabled={segments.length === 0}
					class="size-7 max-md:min-h-9 max-md:min-w-11"
					aria-label={t('exportSrt')}>
					<span class="max-md:flex max-md:min-h-9 max-md:items-center max-md:px-1.5">{t('srt')}</span></Button
				>
				<Button
					variant="ghost"
					size="icon-xs"
					onclick={() => exportFile('vtt')}
					disabled={segments.length === 0}
					class="size-7 max-md:min-h-9 max-md:min-w-11"
					aria-label={t('exportVtt')}>
					<span class="max-md:flex max-md:min-h-9 max-md:items-center max-md:px-1.5">{t('vtt')}</span></Button
				>
				<Button
					variant="ghost"
					size="icon-xs"
					class="size-7 max-md:min-h-9 max-md:min-w-11"
					onclick={addSegment}
					aria-label={t('addCaption')}><Icon icon="Plus" class="size-3.5" /></Button
				>
				<Button
					variant="ghost"
					size="icon-xs"
					class="size-7 max-md:min-h-9 max-md:min-w-11"
					onclick={() => (open = false)}
					aria-label={t('closeCaptionEditor')}><Icon icon="X" class="size-3.5" /></Button
				>
			{/if}
		</div>
	</div>
	{#if open}
		{#if error}<div class="px-3 py-1 text-xs text-destructive">{error}</div>{/if}

		<!-- caption find and replace -->
		<div
			class="flex flex-wrap items-center gap-1.5 border-b border-border px-3 py-1.5 text-xs"
			data-caption-replace
		>
			<label class="flex items-center gap-1 text-muted-foreground max-md:min-h-9">
				<Icon icon="MagnifyingGlass" class="size-3.5" />
				<span class="sr-only">{t('captionFind')}</span>
				<Input
					type="text"
					value={replaceSearch}
					oninput={(event) => (replaceSearch = event.currentTarget.value)}
					onkeydown={(event) => {
						if (event.key === 'Enter') handleReplaceAll();
					}}
					placeholder={t('captionFindPlaceholder')}
					class="h-7 w-36 rounded-md border-border bg-background px-1.5 text-xs max-md:min-h-9 md:w-44"
					aria-label={t('captionFind')}
					data-caption-replace-search
				/>
			</label>
			<label class="flex items-center gap-1 text-muted-foreground max-md:min-h-9">
				<span class="sr-only">{t('captionReplace')}</span>
				<Input
					type="text"
					value={replaceWith}
					oninput={(event) => (replaceWith = event.currentTarget.value)}
					onkeydown={(event) => {
						if (event.key === 'Enter') handleReplaceAll();
					}}
					placeholder={t('captionReplacePlaceholder')}
					class="h-7 w-36 rounded-md border-border bg-background px-1.5 text-xs max-md:min-h-9 md:w-44"
					aria-label={t('captionReplace')}
					data-caption-replace-with
				/>
			</label>
			<Button
				variant="outline"
				size="xs"
				class="h-7 gap-1.5 text-xs max-md:min-h-9"
				onclick={handleReplaceAll}
				disabled={!canReplaceCaptions}
				data-caption-replace-all
			>
				{t('replaceAllCaptions')}
			</Button>
			<span
				class="min-w-0 text-[11px] text-muted-foreground tabular-nums"
				data-caption-replace-preview
				aria-live="polite"
			>
				{#if !isCaptionSearchEmpty(replaceSearch)}
					{#if replacePlan.matches === 0}
						{t('captionReplaceNoMatches')}
					{:else if replacePlan.changedLines === 0}
						{t('captionReplaceNoChanges')}
					{:else}
						{t('captionReplacePreview', {
							matches: replacePlan.matches,
							lines: replacePlan.changedLines
						})}
					{/if}
				{/if}
			</span>
		</div>

		<!-- caption style controls -->
		<div
			class="grid grid-cols-2 items-center gap-2 border-b border-border px-3 py-2 md:flex md:flex-wrap md:gap-x-3 md:gap-y-1.5 md:py-1.5"
		>
			<div class="col-span-2 flex flex-wrap items-center gap-1 md:col-auto md:flex-nowrap">
				{#each CAPTION_PRESETS as preset (preset.id)}
					<button
						type="button"
						class="h-7 rounded-md border px-2 text-xs font-medium transition-colors max-md:min-h-9 max-md:px-2.5 {activePresetId ===
						preset.id
							? 'border-primary bg-wash text-foreground'
							: 'border-border text-muted-foreground hover:bg-accent hover:text-foreground'}"
						onclick={() => applyPreset(preset.id)}
						aria-label={t('captionPresetX', { name: t(preset.name) })}>{t(preset.name)}</button
					>
				{/each}
			</div>

			<label class="flex items-center gap-1 text-xs text-muted-foreground max-md:min-h-9">
				{t('size')}
				<Input
					type="number"
					min="12"
					max="160"
					value={captionStyle.textStyle.fontSize}
					class="h-7 w-14 rounded-md border-border bg-background px-1.5 text-xs tabular-nums max-md:min-h-9"
					onchange={(event) =>
						updateStyle({ fontSize: Math.max(12, Math.min(160, Number(event.currentTarget.value) || 40)) })}
				/>
			</label>

			<label class="flex items-center gap-1 text-xs text-muted-foreground max-md:min-h-9">
				{t('color')}
				<input
					type="color"
					class="h-7 w-7 cursor-pointer rounded-md border border-border bg-background"
					value={toHex(captionStyle.textStyle.color, '#ffffff')}
					oninput={(event) => updateStyle({ color: event.currentTarget.value })}
					aria-label={t('captionColor')}
				/>
			</label>

			<label class="flex items-center gap-1 text-xs text-muted-foreground max-md:min-h-9">
				{t('background')}
				<input
					type="color"
					class="h-7 w-7 cursor-pointer rounded-md border border-border bg-background"
					value={toHex(captionStyle.textStyle.backgroundColor, '#000000')}
					oninput={(event) => updateStyle({ backgroundColor: event.currentTarget.value })}
					aria-label={t('captionBackgroundColor')}
				/>
				<button
					type="button"
					class="text-xs text-muted-foreground underline decoration-dotted underline-offset-2 hover:text-foreground max-md:min-h-9 max-md:px-2"
					onclick={() => updateStyle({ backgroundColor: 'transparent' })}
					aria-label={t('captionBackgroundNone')}>{t('none')}</button
				>
			</label>

			<label class="flex items-center gap-1 text-xs text-muted-foreground max-md:min-h-9">
				{t('outline')}
				<input
					type="color"
					class="h-7 w-7 cursor-pointer rounded-md border border-border bg-background"
					value={toHex(captionStyle.textStyle.outlineColor, '#000000')}
					oninput={(event) => updateStyle({ outlineColor: event.currentTarget.value })}
					aria-label={t('captionOutlineColor')}
				/>
				<Input
					type="number"
					min="0"
					max="40"
					value={captionStyle.textStyle.outlineWidth ?? 0}
					class="h-7 w-12 rounded-md border-border bg-background px-1.5 text-xs tabular-nums max-md:min-h-9"
					onchange={(event) =>
						updateStyle({ outlineWidth: Math.max(0, Math.min(40, Number(event.currentTarget.value) || 0)) })}
				/>
			</label>

			<label class="flex items-center gap-1 text-xs text-muted-foreground max-md:min-h-9">
				{t('position')}
				<select
					class="h-7 rounded-md border border-border bg-background px-1.5 text-xs text-foreground max-md:min-h-9"
					value={position}
					onchange={(event) => updatePosition(event.currentTarget.value as CaptionPosition)}
					aria-label={t('captionPosition')}
				>
					<option value="top">{t('top')}</option>
					<option value="middle">{t('middle')}</option>
					<option value="bottom">{t('bottom')}</option>
				</select>
			</label>

			<label class="flex items-center gap-1 text-xs text-muted-foreground max-md:min-h-9">
				{t('align')}
				<select
					class="h-7 rounded-md border border-border bg-background px-1.5 text-xs text-foreground max-md:min-h-9"
					value={captionStyle.textStyle.textAlign}
					onchange={(event) =>
						updateStyle({ textAlign: event.currentTarget.value as TextStyle['textAlign'] })}
					aria-label={t('captionAlignment')}
				>
					<option value="left">{t('left')}</option>
					<option value="center">{t('center')}</option>
					<option value="right">{t('right')}</option>
				</select>
			</label>

			<label
				class="flex items-center gap-1 text-xs text-muted-foreground max-md:min-h-9"
			>
				{t('highlight')}
				<input
					type="color"
					class="h-7 w-7 cursor-pointer rounded-md border border-border bg-background disabled:opacity-40"
					value={toHex(highlightColor, '#ffd400')}
					oninput={(event) => onHighlightColorChange(event.currentTarget.value)}
					disabled={!karaoke}
					aria-label={t('karaokeHighlightColor')}
				/>
			</label>

			<label
				class="flex items-center gap-1.5 text-xs font-medium text-muted-foreground max-md:min-h-9"
			>
				<input
					type="checkbox"
					checked={karaoke}
					onchange={(event) => onKaraokeChange(event.currentTarget.checked)}
					class="size-3.5 accent-primary"
					aria-label={t('karaokeSubtitles')}
				/>
				{t('karaoke')}
			</label>

			<label
				class="col-span-2 flex min-h-9 items-center gap-1.5 text-xs font-medium text-muted-foreground md:col-auto md:ml-auto md:min-h-0"
			>
				<input
					type="checkbox"
					checked={burnIn}
					onchange={(event) => onBurnInChange(event.currentTarget.checked)}
					class="size-3.5 accent-primary"
					aria-label={t('burnCaptionsIntoExport')}
				/>
				{t('burnInExport')}
			</label>
		</div>

		<!-- caption translation controls -->
		<div
			class="flex flex-wrap items-center gap-2 border-b border-border px-3 py-1.5 text-xs"
		>
			{#if captionTracks.length > 1}
				<label class="flex items-center gap-1 text-muted-foreground max-md:min-h-9">
					{t('captionTrack')}
					<select
						class="h-7 max-w-40 rounded-md border border-border bg-background px-1.5 text-xs text-foreground max-md:min-h-9"
						value={activeCaptionTrackId ?? ''}
						onchange={changeCaptionTrack}
						aria-label={t('captionTrack')}
					>
						{#each captionTracks as track (track.id)}
							<option value={track.id}>{track.name}</option>
						{/each}
					</select>
				</label>
			{/if}
			<label class="flex items-center gap-1 text-muted-foreground max-md:min-h-9">
				<Icon icon="Languages" class="size-3.5" />
				{t('translationTargetLanguage')}
				<select
					class="h-7 rounded-md border border-border bg-background px-1.5 text-xs text-foreground disabled:opacity-50 max-md:min-h-9"
					value={translationTarget}
					onchange={changeTranslationTarget}
					disabled={translating}
					aria-label={t('translationTargetLanguage')}
				>
					{#each TRANSLATION_LANGUAGE_OPTIONS as option (option.id)}
						<option value={option.id}>{t(option.labelKey)}</option>
					{/each}
				</select>
			</label>
			<Button
				variant="outline"
				size="xs"
				class="h-7 gap-1.5 text-xs max-md:min-h-9"
				onclick={onTranslate}
				disabled={translating || segments.length === 0}
			>
				{#if translating}
					<Icon icon="Loader2" class="size-3.5 animate-spin" />
				{:else}
					<Icon icon="Languages" class="size-3.5" />
				{/if}
				{translating ? t('translatingCaptions') : t('translateCaptions')}
			</Button>
			<p class="min-w-0 flex-1 text-[11px] leading-snug text-muted-foreground max-md:basis-full">
				{t('translationRunsEntirelyInYourBrowserWi')}
			</p>
		</div>

		{#if captionTracks.length > 1}
			<div
				class="flex flex-wrap items-center gap-2 border-b border-border px-3 py-1.5 text-xs"
				data-caption-palettes
			>
				<span class="text-muted-foreground">{t('captionPalettes')}</span>
				{#each captionTracks as track (track.id)}
					<div
						class="flex items-center gap-1.5 rounded-md border border-border bg-background px-1.5 py-0.5"
					>
						<label class="flex items-center gap-1 text-foreground">
							<input
								type="checkbox"
								checked={track.visible}
								onchange={(event) =>
									onCaptionVisibilityChange(track.id, event.currentTarget.checked)}
								class="size-3.5 accent-primary"
								aria-label={t('showCaptionPaletteX', { name: track.name })}
								data-caption-palette-visibility={track.id}
							/>
							<span class="max-w-32 truncate">{track.name}</span>
						</label>
						<label class="flex items-center gap-1 text-muted-foreground" title={t('captionPaletteStackHint')}>
							<Input
								type="number"
								min="-50"
								max="50"
								step="1"
								value={track.offset}
								class="h-6 w-14 rounded-md border-border bg-background px-1.5 text-xs tabular-nums max-md:min-h-9"
								onchange={(event) =>
									onCaptionOffsetChange(track.id, Number(event.currentTarget.value) || 0)}
								aria-label={t('captionPaletteOffsetX', { name: track.name })}
								data-caption-palette-offset={track.id}
							/>
							<span aria-hidden="true">%</span>
						</label>
					</div>
				{/each}
			</div>
		{/if}

		{#if translating}
			<div class="space-y-1 border-b border-border px-3 py-2">
				<Progress value={translateProgress} class="h-1.5" />
				<div
					class="flex items-center justify-between gap-2 text-xs text-muted-foreground"
				>
					<span class="min-w-0 truncate">
						{#if translatePhase === 'loading'}
							{translateFileName
								? t('translationDownloadingModelFile', { file: translateFileName })
								: t('translationDownloadingModel')}
						{:else if translateTotal > 0}
							{t('translationProgress', {
								done: translateCompleted,
								total: translateTotal
							})}
						{:else}
							{t('translatingCaptions')}
						{/if}
					</span>
					<span class="shrink-0 tabular-nums">{translateProgress}%</span>
					<Button
						variant="ghost"
						size="xs"
						class="h-6 shrink-0 px-2 text-xs max-md:min-h-9"
						onclick={onCancelTranslate}>{t('cancel')}</Button
					>
				</div>
			</div>
		{/if}
		{#if translateError}
			<div
				class="border-b border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-relaxed text-destructive"
				role="alert"
			>
				{translateError}
			</div>
		{/if}

		<div class="min-h-0 flex-1 overflow-auto">
			{#if segments.length === 0}
				<div
					class="flex h-full items-center justify-center px-4 text-center text-xs text-muted-foreground"
				>
					{t('importSrtGenerateCaptionsOrAddACaptionTo')}
				</div>
			{:else}
				<div class="divide-y divide-border/60 md:min-w-[640px]">
					<div
						class="hidden gap-2 px-3 py-1 text-xs font-medium text-muted-foreground md:grid md:grid-cols-[2rem_minmax(12rem,1fr)_4.5rem_4.5rem_5.5rem]"
					>
						<span>#</span><span>{t('text')}</span><span>{t('start')}</span><span>{t('end')}</span><span
						></span>
					</div>
					{#each segments as segment, index (index)}
						<div
							class="grid grid-cols-[1.25rem_minmax(0,1fr)_3.25rem_3.25rem_auto] items-center gap-1.5 px-2 py-1 md:grid-cols-[2rem_minmax(12rem,1fr)_4.5rem_4.5rem_5.5rem] md:gap-2 md:px-3"
						>
							<button
								class="text-left text-xs text-muted-foreground tabular-nums hover:text-foreground max-md:min-h-9 max-md:min-w-11"
								onclick={() => onSeek(segment.startTime)}
								title={formatTime(segment.startTime)}>{index + 1}</button
							>
							<div
								class="flex min-h-7 flex-wrap items-center gap-0.5 rounded-md border border-border bg-background px-1.5 py-1 text-xs max-md:min-h-9"
								role="group"
								aria-label={t('captionXWords', { number: index + 1 })}
							>
								{#each segmentWords(segment) as word, wordIndex (wordIndex)}
									<button
										type="button"
										class={cn(
											'rounded px-0.5 text-left transition-colors',
											selectedWords.has(`${index}:${wordIndex}`)
												? 'bg-wash-strong text-foreground'
												: 'hover:bg-accent'
										)}
										data-caption-word={`${index}:${wordIndex}`}
										data-selected={selectedWords.has(`${index}:${wordIndex}`)}
										onclick={(event) => toggleWord(index, wordIndex, event.shiftKey)}
										title={t('clickToSelectShiftClickToExtendDeleteToC')}
										>{word}</button
									>
								{/each}
								{#if segmentWords(segment).length === 0}
									<span class="px-1 text-muted-foreground">{t('emptyCaption')}</span>
								{/if}
							</div>
							<Input
								type="number"
								min="0"
								step="0.033"
								value={Number(segment.startTime.toFixed(2))}
								class="h-7 rounded-md border-border bg-background px-1.5 text-xs tabular-nums max-md:h-9 max-md:px-0.5"
								onchange={(event) =>
									updateSegment(index, { startTime: Number(event.currentTarget.value) })}
								aria-label={t('captionStartTimeAria', { number: index + 1 })}
							/>
							<Input
								type="number"
								min="0"
								step="0.033"
								value={Number((segment.startTime + segment.duration).toFixed(2))}
								class="h-7 rounded-md border-border bg-background px-1.5 text-xs tabular-nums max-md:h-9 max-md:px-0.5"
								onchange={(event) => updateEnd(index, Number(event.currentTarget.value))}
								aria-label={t('captionEndTimeAria', { number: index + 1 })}
							/>
							<div class="flex items-center gap-0.5">
								<Button
									variant="ghost"
									size="icon-xs"
									class="size-7 text-muted-foreground hover:text-destructive max-md:min-h-9 max-md:min-w-11"
									onclick={deleteSelectedWords}
									disabled={!hasSelection}
									aria-label={t('deleteSelectedWordsAndCutThemFromTheVide')}
									title={t('deleteSelectedWordsDelete')}><Icon icon="Scissors" class="size-3.5" /></Button
								>
								<Button
									variant="ghost"
									size="icon-xs"
									class="size-7 text-muted-foreground hover:text-foreground max-md:min-h-9 max-md:min-w-11"
									onclick={() => splitSegment(index)}
									disabled={!segment.text.trim()}
									aria-label={t('splitCaptionAria', { number: index + 1 })}
									title={t('splitCaption')}><Icon icon="Scissors" class="size-3.5" /></Button
								>
								<Button
									variant="ghost"
									size="icon-xs"
									class="size-7 text-muted-foreground hover:text-foreground max-md:min-h-9 max-md:min-w-11"
									onclick={() => mergeWithNext(index)}
									disabled={index >= segments.length - 1}
									aria-label={t('mergeCaptionAria', { number: index + 1 })}
									title={t('mergeWithNext')}><Icon icon="Merge" class="size-3.5" /></Button
								>
								<Button
									variant="ghost"
									size="icon-xs"
									class="size-7 text-muted-foreground hover:text-destructive max-md:min-h-9 max-md:min-w-11"
									onclick={() => removeSegment(index)}
									aria-label={t('deleteCaptionAria', { number: index + 1 })}><Icon icon="Trash2" class="size-3.5" /></Button
								>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</section>

{#snippet fillerCandidateRow(candidate: FillerCandidate)}
	<label
		class="flex cursor-pointer items-start gap-2 rounded-md border border-border bg-background px-2.5 py-2 text-xs transition-colors hover:bg-accent"
	>
		<input
			type="checkbox"
			class="mt-0.5 size-3.5 shrink-0 accent-primary"
			checked={selectedFillerIds.has(candidate.id)}
			onchange={(event) => toggleFillerCandidate(candidate.id, event.currentTarget.checked)}
			aria-label={t('fillerWordCandidateAria', {
				text: candidate.text,
				time: formatTime(candidate.startTime)
			})}
		/>
		<span class="min-w-0 flex-1">
			<span class="block break-words leading-relaxed">
				{#if candidate.contextBefore}<span class="text-muted-foreground"
						>{candidate.contextBefore}
					</span>
				{/if}<span
					class="font-medium text-foreground underline decoration-destructive decoration-2 underline-offset-2"
					>{candidate.text}</span
				>{#if candidate.contextAfter}<span class="text-muted-foreground">
						{candidate.contextAfter}</span
					>{/if}
			</span>
			<span class="mt-0.5 block text-[11px] text-muted-foreground tabular-nums">
				{formatTime(candidate.startTime)}
			</span>
		</span>
	</label>
{/snippet}

<Dialog.Root bind:open={fillerDialogOpen}>
	<Dialog.Content class="hw-dialog max-h-[calc(100dvh-2rem)] sm:max-w-lg" overlayClass="bg-black/45">
		<Dialog.Header class="hw-dialog-header">
			<Dialog.Title class="text-sm leading-tight font-medium">{t('cleanFillerWords')}</Dialog.Title>
			<Dialog.Description class="text-xs leading-snug">
				{t('cleanFillerWordsDescription')}
			</Dialog.Description>
		</Dialog.Header>
		<div class="hw-dialog-body text-xs">
		{#if fillerCandidates.length === 0}
			<p class="text-xs leading-relaxed text-muted-foreground">
				{t('fillerWordsEmpty')}
			</p>
		{:else}
			<div class="space-y-3">
				<div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
					<span>
						{t('fillerWordsSummary', {
							count: fillerCandidates.length,
							words: allFillerSummary.wordCount,
							seconds: allFillerSummary.seconds.toFixed(2)
						})}
					</span>
					<div class="flex items-center gap-1">
						<button
							type="button"
							class="rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-accent"
							onclick={selectAllFillers}
						>
							{t('fillerWordsSelectAll')}
						</button>
						<button
							type="button"
							class="rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
							onclick={clearFillerSelection}
						>
							{t('fillerWordsSelectNone')}
						</button>
					</div>
				</div>
				<div class="max-h-[50vh] space-y-3 overflow-y-auto pr-1">
					{#if fillerGroups.filler.length > 0}
						<div class="space-y-1">
							<p class="text-xs font-medium text-foreground">
								{t('fillerWordsSection')} · {fillerGroups.filler.length}
							</p>
							{#each fillerGroups.filler as candidate (candidate.id)}
								{@render fillerCandidateRow(candidate)}
							{/each}
						</div>
					{/if}
					{#if fillerGroups.stutter.length > 0}
						<div class="space-y-1">
							<p class="text-xs font-medium text-foreground">
								{t('repeatedWordsSection')} · {fillerGroups.stutter.length}
							</p>
							{#each fillerGroups.stutter as candidate (candidate.id)}
								{@render fillerCandidateRow(candidate)}
							{/each}
						</div>
					{/if}
				</div>
			</div>
		{/if}
		</div>
		<Dialog.Footer class="hw-dialog-footer">
			<span class="mr-auto text-xs text-muted-foreground tabular-nums">
				{t('fillerWordsSelected', {
					words: selectedFillerSummary.wordCount,
					seconds: selectedFillerSummary.seconds.toFixed(2)
				})}
			</span>
			<Button variant="ghost" onclick={() => (fillerDialogOpen = false)}>{t('cancel')}</Button>
			<Button
				variant="destructive"
				onclick={confirmFillerCleanup}
				disabled={selectedFillerCandidates.length === 0}
			>
				{t('fillerWordsCutSelected')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={chapterDialogOpen}>
	<Dialog.Content
		class="hw-dialog max-h-[calc(100dvh-2rem)] sm:max-w-md"
		overlayClass="bg-black/45"
	>
		<Dialog.Header class="hw-dialog-header">
			<Dialog.Title class="text-sm leading-tight font-medium">{t('suggestChapters')}</Dialog.Title>
			<Dialog.Description class="text-xs leading-snug">
				{t('suggestChaptersDescription')}
			</Dialog.Description>
		</Dialog.Header>
		<div class="hw-dialog-body text-xs">
			{#if chapterSuggestions.length === 0}
				<p class="text-xs leading-relaxed text-muted-foreground">
					{t('noChapterSuggestions')}
				</p>
			{:else}
				<ul class="max-h-[50vh] space-y-1 overflow-y-auto pr-1" data-chapter-suggestions>
					{#each chapterSuggestions as chapter, index (index)}
						<li
							class="flex items-center gap-2 rounded-md border border-border bg-background px-2.5 py-2"
							data-chapter-suggestion
						>
							<span class="w-4 shrink-0 text-right font-mono text-[11px] text-muted-foreground"
								>{index + 1}</span
							>
							<span
								class="shrink-0 rounded-sm bg-muted px-1 font-mono text-[11px] text-muted-foreground tabular-nums"
								>{formatChapterTime(chapter.start)}</span
							>
							<span class="min-w-0 flex-1 truncate text-xs text-foreground"
								>{chapter.title || t('chapterFallback')}</span
							>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
		<Dialog.Footer class="hw-dialog-footer">
			<Button variant="ghost" onclick={closeChapterSuggestions} data-cancel-chapters>
				{t('cancel')}
			</Button>
			<Button
				onclick={confirmChapterSuggestions}
				disabled={chapterSuggestions.length === 0}
				data-create-chapters
			>
				{t('createChapters')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
