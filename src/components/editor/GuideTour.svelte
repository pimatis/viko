<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { hasCompletedGuide, markGuideCompleted } from '$lib/editor/guide';
	import { guideSteps } from '$lib/editor/guide';
	import { sound } from '$lib/sound';
	import { Sparkles, X, ChevronRight, ChevronLeft, Check, Compass } from '@lucide/svelte';
	import { t } from '$lib/i18n/index.svelte';

	type Props = {
		replayKey?: number;
		onEnsureSidebarOpen?: () => void;
	};
	let { onEnsureSidebarOpen = () => {}, replayKey = 0 }: Props = $props();

	let bannerVisible = $state(false);
	let welcomeDialogOpen = $state(false);
	let tourActive = $state(false);
	let currentStep = $state(0);
	let spotlightRect = $state<{
		top: number;
		left: number;
		width: number;
		height: number;
	} | null>(null);
	let tooltipPos = $state<{ top: number; left: number }>({ top: 0, left: 0 });
	let completionDialogOpen = $state(false);
	let tooltipEl = $state<HTMLElement | null>(null);

	const TOOLTIP_WIDTH = 340;
	const SPOTLIGHT_PADDING = 6;
	const TOOLTIP_GAP = 16;

	function clamp(val: number, min: number, max: number): number {
		return Math.max(min, Math.min(val, max));
	}

	function updateSpotlight() {
		if (!tourActive) return;
		const step = guideSteps[currentStep];
		if (!step) {
			spotlightRect = null;
			return;
		}

		const el = document.querySelector(step.target);
		if (!el || !(el instanceof HTMLElement)) {
			spotlightRect = null;
			return;
		}

		const rect = el.getBoundingClientRect();
		if (rect.width < 10 || rect.height < 10) {
			spotlightRect = null;
			return;
		}

		spotlightRect = {
			top: rect.top - SPOTLIGHT_PADDING,
			left: rect.left - SPOTLIGHT_PADDING,
			width: rect.width + SPOTLIGHT_PADDING * 2,
			height: rect.height + SPOTLIGHT_PADDING * 2
		};
		calculateTooltipPosition(rect);

		// re-measure after DOM reflects new step content
		requestAnimationFrame(() => {
			if (!tourActive || !tooltipEl) return;
			calculateTooltipPosition(rect);
		});
	}

	function calculateTooltipPosition(rect: DOMRect) {
		const vw = window.innerWidth;
		const vh = window.innerHeight;
		const gap = TOOLTIP_GAP;
		const tooltipHeight = tooltipEl?.offsetHeight ?? 220;

		if (rect.bottom + tooltipHeight + gap < vh) {
			const left = clamp(
				rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2,
				16,
				vw - TOOLTIP_WIDTH - 16
			);
			tooltipPos = { top: rect.bottom + gap, left };
		} else if (rect.top - tooltipHeight - gap > 0) {
			const left = clamp(
				rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2,
				16,
				vw - TOOLTIP_WIDTH - 16
			);
			tooltipPos = { top: rect.top - tooltipHeight - gap, left };
		} else if (rect.right + TOOLTIP_WIDTH + gap < vw) {
			const top = clamp(
				rect.top + rect.height / 2 - tooltipHeight / 2,
				16,
				vh - tooltipHeight - 16
			);
			tooltipPos = { top, left: rect.right + gap };
		} else {
			const top = clamp(
				rect.top + rect.height / 2 - tooltipHeight / 2,
				16,
				vh - tooltipHeight - 16
			);
			tooltipPos = { top, left: Math.max(16, rect.left - TOOLTIP_WIDTH - gap) };
		}
	}

	function dismissBanner() {
		sound.select();
		bannerVisible = false;
		markGuideCompleted();
	}

	function startTour() {
		sound.start();
		bannerVisible = false;
		welcomeDialogOpen = true;
	}

	function skipWelcome() {
		sound.pause();
		welcomeDialogOpen = false;
		markGuideCompleted();
	}

	function beginSpotlightTour() {
		sound.select();
		welcomeDialogOpen = false;
		onEnsureSidebarOpen();
		currentStep = 0;
		tourActive = true;
		setTimeout(() => updateSpotlight(), 350);
	}

	function nextStep() {
		sound.select();
		if (currentStep < guideSteps.length - 1) {
			currentStep += 1;
			setTimeout(() => updateSpotlight(), 50);
		} else {
			finishTour();
		}
	}

	function prevStep() {
		sound.undo();
		if (currentStep > 0) {
			currentStep -= 1;
			setTimeout(() => updateSpotlight(), 50);
		}
	}

	function skipTour() {
		sound.pause();
		tourActive = false;
		spotlightRect = null;
		markGuideCompleted();
	}

	function finishTour() {
		sound.complete();
		tourActive = false;
		spotlightRect = null;
		markGuideCompleted();
		completionDialogOpen = true;
	}

	function handleKeydown(e: KeyboardEvent) {
		if (!tourActive) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			skipTour();
		} else if (e.key === 'ArrowRight') {
			e.preventDefault();
			nextStep();
		} else if (e.key === 'ArrowLeft') {
			e.preventDefault();
			prevStep();
		}
	}

	function handleResize() {
		if (tourActive) updateSpotlight();
	}

	onMount(() => {
		bannerVisible = !hasCompletedGuide();
	});

	// the help menu replays the tour by bumping replayKey
	$effect(() => {
		if (replayKey > 0) {
			welcomeDialogOpen = true;
		}
	});

	onDestroy(() => {
		tourActive = false;
	});
</script>

<svelte:window onresize={handleResize} onkeydown={handleKeydown} />

{#if bannerVisible}
	<div
		class="flex shrink-0 items-center gap-2 border-b border-primary/20 bg-primary/10 px-2.5 py-1.5 text-xs sm:h-9 sm:gap-3 sm:px-3 sm:py-0"
	>
		<Compass class="size-4 shrink-0 text-primary" />
		<span class="min-w-0 flex-1 truncate text-foreground">
			{t('newToVikoTakeAQuickTourToLearnTheEditorL')}
		</span>
		<Button variant="default" size="xs" class="shrink-0 gap-1.5 font-semibold" onclick={startTour}>
			<Sparkles class="size-3.5" />
			{t('startTour')}
		</Button>
		<Button
			variant="ghost"
			size="icon-xs"
			class="text-muted-foreground hover:text-foreground"
			onclick={dismissBanner}
			aria-label={t('dismissTour')}
		>
			<X class="size-4" />
		</Button>
	</div>
{/if}

<Dialog.Root bind:open={welcomeDialogOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<div class="flex items-center gap-2">
				<div class="flex size-9 items-center justify-center rounded-lg bg-primary/10">
					<Compass class="size-5 text-primary" />
				</div>
				<Dialog.Title>{t('welcomeToVikoEditor')}</Dialog.Title>
			</div>
			<Dialog.Description>
				Three short steps: add your media, cut on the timeline, then export. You can skip at
				any time.
			</Dialog.Description>
		</Dialog.Header>
		<div
			class="flex items-center gap-3 rounded-lg border border-border bg-secondary/40 p-3 text-xs text-muted-foreground"
		>
			<Check class="size-4 shrink-0 text-emerald-500" />
			<span>{t('takesAbout30Seconds')}</span>
		</div>
		<Dialog.Footer>
			<Button variant="ghost" onclick={skipWelcome}>{t('skip')}</Button>
			<Button variant="default" class="gap-1.5 font-semibold" onclick={beginSpotlightTour}>
				{t('beginTour')}
				<ChevronRight class="size-4" />
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

{#if tourActive && spotlightRect}
	<div class="fixed inset-0 z-40"></div>
	<div
		style="position: fixed; top: {spotlightRect.top}px; left: {spotlightRect.left}px; width: {spotlightRect.width}px; height: {spotlightRect.height}px; border-radius: 10px; box-shadow: 0 0 0 9999px rgba(0,0,0,0.6); pointer-events: none; z-index: 41; transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1); border: 2px solid rgba(255,255,255,0.25);"
	></div>
	<div
		style="position: fixed; top: {tooltipPos.top}px; left: {tooltipPos.left}px; width: {TOOLTIP_WIDTH}px; z-index: 50; transition: top 0.3s ease, left 0.3s ease; max-height: calc(100vh - 32px);"
		class="flex flex-col rounded-xl bg-popover p-4 text-popover-foreground shadow-2xl ring-1 ring-foreground/10"
		bind:this={tooltipEl}
	>
		<div class="mb-3 flex shrink-0 items-center justify-between">
			<span class="text-[10px] font-bold tracking-wider text-primary uppercase">
				{t(guideSteps[currentStep].title)}
			</span>
			<span class="text-[10px] font-medium text-muted-foreground tabular-nums">
				{currentStep + 1} / {guideSteps.length}
			</span>
		</div>
		<div class="mb-3 h-1 shrink-0 overflow-hidden rounded-full bg-secondary">
			<div
				class="h-full rounded-full bg-primary transition-all duration-300"
				style="width: {((currentStep + 1) / guideSteps.length) * 100}%"
			></div>
		</div>
		<div class="min-h-0 flex-1 overflow-y-auto">
			<p class="mb-4 text-xs leading-relaxed text-foreground/90">
				{t(guideSteps[currentStep].description)}
			</p>
		</div>
		<div class="flex shrink-0 items-center justify-between gap-2 pt-1">
			<Button variant="ghost" size="xs" class="text-muted-foreground" onclick={skipTour}>
				{t('skipTour')}
			</Button>
			<div class="flex items-center gap-1.5">
				{#if currentStep > 0}
					<Button variant="outline" size="xs" class="gap-1" onclick={prevStep}>
						<ChevronLeft class="size-3.5" />
						{t('prev')}
					</Button>
				{/if}
				<Button variant="default" size="xs" class="gap-1 font-semibold" onclick={nextStep}>
					{#if currentStep < guideSteps.length - 1}
						Next
						<ChevronRight class="size-3.5" />
					{:else}
						<Check class="size-3.5" />
						Finish
					{/if}
				</Button>
			</div>
		</div>
	</div>
{/if}

<Dialog.Root bind:open={completionDialogOpen}>
	<Dialog.Content class="sm:max-w-sm">
		<Dialog.Header>
			<div class="flex items-center gap-2">
				<div class="flex size-9 items-center justify-center rounded-lg bg-emerald-500/10">
					<Check class="size-5 text-emerald-500" />
				</div>
				<Dialog.Title>{t('youReAllSet')}</Dialog.Title>
			</div>
			<Dialog.Description>
				You now know the key areas of the Viko editor. Press Ctrl+K for the command palette or
				Ctrl+/ for keyboard shortcuts anytime.
			</Dialog.Description>
		</Dialog.Header>
		<Dialog.Footer>
			<Button
				variant="default"
				class="font-semibold"
				onclick={() => (completionDialogOpen = false)}
			>
				{t('startEditing')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
