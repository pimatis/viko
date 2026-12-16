<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import * as Tooltip from '$lib/components/ui/tooltip';
	import { clampTimelineZoom, TIMELINE_ZOOM_STEP, type EditorTool } from '$lib/editor/toolbar';
	import { cn } from '$lib/utils';
	import {
		AudioLines,
		BookMarked,
		Hand,
		Magnet,
		Minus,
		MonitorPlay,
		MousePointer2,
		Plus,
		Scissors,
		Type,
		Workflow,
		ArrowRightToLine,
		ArrowLeftToLine,
		X,
		AlignHorizontalDistributeCenter,
		BetweenHorizontalStart,
		ArrowLeftRight
	} from '@lucide/svelte';
	import { sound } from '$lib/sound';
	import { t } from '$lib/i18n/index.svelte';
import type { MessageKey } from '$lib/i18n/en';

	type Props = {
		activeTool?: EditorTool;
		snappingEnabled?: boolean;
		zoom?: number;
		rippleMode?: boolean;
		onRippleModeToggle?: (enabled: boolean) => void;
		hasInOutPoints?: boolean;
		onSetInPoint?: () => void;
		onSetOutPoint?: () => void;
		onClearInOutPoints?: () => void;
		sourceMonitorOpen?: boolean;
		onSourceMonitorToggle?: () => void;
		mixerOpen?: boolean;
		onMixerToggle?: () => void;
		chaptersOpen?: boolean;
		onChaptersToggle?: () => void;
	};

	type ToolOption = {
		id: EditorTool;
		label: MessageKey;
		shortcut: string;
		icon: typeof MousePointer2;
	};

	let {
		activeTool = $bindable('select'),
		snappingEnabled = $bindable(true),
		zoom = $bindable(100),
		rippleMode = $bindable(false),
		onRippleModeToggle = () => {},
		hasInOutPoints = false,
		onSetInPoint = () => {},
		onSetOutPoint = () => {},
		onClearInOutPoints = () => {},
		sourceMonitorOpen = false,
		onSourceMonitorToggle = () => {},
		mixerOpen = false,
		onMixerToggle = () => {},
		chaptersOpen = false,
		onChaptersToggle = () => {}
	}: Props = $props();

	const tools: ToolOption[] = [
		{ id: 'select', label: 'selectionTool', shortcut: 'V', icon: MousePointer2 },
		{ id: 'razor', label: 'razorTool', shortcut: 'B', icon: Scissors },
		{ id: 'hand', label: 'handTool', shortcut: 'H', icon: Hand },
		{ id: 'text', label: 'textTool', shortcut: 'T', icon: Type },
		{ id: 'slip', label: 'slipTool', shortcut: 'Y', icon: AlignHorizontalDistributeCenter },
		{ id: 'rolling', label: 'rollingEditTool', shortcut: 'N', icon: BetweenHorizontalStart },
		{ id: 'slide', label: 'slideTool', shortcut: 'U', icon: ArrowLeftRight }
	];

	function setTool(tool: EditorTool) {
		sound.select();
		activeTool = tool;
	}

	function zoomIn() {
		sound.select();
		zoom = clampTimelineZoom(zoom + TIMELINE_ZOOM_STEP);
	}

	function zoomOut() {
		sound.select();
		zoom = clampTimelineZoom(zoom - TIMELINE_ZOOM_STEP);
	}

	function resetZoom() {
		sound.select();
		zoom = 100;
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
		if (
			event.target instanceof HTMLInputElement ||
			event.target instanceof HTMLTextAreaElement ||
			(event.target instanceof HTMLElement && event.target.isContentEditable)
		) {
			return;
		}

		const key = event.key.toLocaleLowerCase();
		const tool = tools.find((option) => option.shortcut.toLocaleLowerCase() === key);
		if (tool) {
			setTool(tool.id);
			return;
		}
		if (key === 's') {
			snappingEnabled = !snappingEnabled;
			if (snappingEnabled) sound.toggleOn();
			else sound.toggleOff();
			return;
		}
		if (key === 'r') {
			rippleMode = !rippleMode;
			if (rippleMode) sound.toggleOn();
			else sound.toggleOff();
			onRippleModeToggle(rippleMode);
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<div
	data-guide-target="toolbar"
	class="flex h-10 shrink-0 items-center gap-1 overflow-hidden border-b border-border bg-card px-2 sm:px-2.5"
>
	<!-- tool group -->
	<div class="no-scrollbar flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-md bg-background/60 p-0.5">
		<Tooltip.Provider delayDuration={400}>
			{#each tools as tool (tool.id)}
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class={cn(
									'text-muted-foreground transition-all',
									activeTool === tool.id
										? 'bg-secondary text-foreground shadow-sm'
										: 'hover:text-foreground'
								)}
								onclick={() => setTool(tool.id)}
								aria-label={t(tool.label)}
							>
								<tool.icon class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>{t(tool.label)} ({tool.shortcut})</Tooltip.Content>
				</Tooltip.Root>
			{/each}

			<div class="mx-1 h-4 w-px bg-border"></div>

			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={cn(
								'text-muted-foreground transition-all',
								snappingEnabled ? 'bg-secondary text-foreground shadow-sm' : 'hover:text-foreground'
							)}
							onclick={() => {
								snappingEnabled = !snappingEnabled;
								if (snappingEnabled) sound.toggleOn();
								else sound.toggleOff();
							}}
							aria-label={t('toggleSnapping')}
						>
							<Magnet class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{t('snappingS')}</Tooltip.Content>
			</Tooltip.Root>

			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={cn(
								'text-muted-foreground transition-all',
								rippleMode ? 'bg-secondary text-foreground shadow-sm' : 'hover:text-foreground'
							)}
							onclick={() => {
								rippleMode = !rippleMode;
								if (rippleMode) sound.toggleOn();
								else sound.toggleOff();
								onRippleModeToggle(rippleMode);
							}}
							aria-label={t('toggleRippleMode')}
						>
							<Workflow class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{t('rippleModeR')}</Tooltip.Content>
			</Tooltip.Root>

			<div class="mx-1 h-4 w-px bg-border"></div>

			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={cn(
								'text-muted-foreground transition-all',
								sourceMonitorOpen
									? 'bg-secondary text-foreground shadow-sm'
									: 'hover:text-foreground'
							)}
							onclick={() => {
								if (sourceMonitorOpen) sound.pause();
								onSourceMonitorToggle();
							}}
							aria-label={t('toggleSourceMonitor')}
						>
							<MonitorPlay class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{t('sourceMonitor')}</Tooltip.Content>
			</Tooltip.Root>

			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={cn(
								'text-muted-foreground transition-all',
								mixerOpen ? 'bg-secondary text-foreground shadow-sm' : 'hover:text-foreground'
							)}
							onclick={onMixerToggle}
							aria-label={t('toggleAudioMixer')}
						>
							<AudioLines class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{t('audioMixer')}</Tooltip.Content>
			</Tooltip.Root>

			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={cn(
								'text-muted-foreground transition-all',
								chaptersOpen ? 'bg-secondary text-foreground shadow-sm' : 'hover:text-foreground'
							)}
							onclick={onChaptersToggle}
							aria-label={t('chaptersPanel')}
						>
							<BookMarked class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{t('chaptersPanel')}</Tooltip.Content>
			</Tooltip.Root>

			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class="text-muted-foreground transition-all hover:text-foreground"
							onclick={onSetInPoint}
							aria-label={t('setInPoint')}
						>
							<ArrowRightToLine class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{t('setInPointI')}</Tooltip.Content>
			</Tooltip.Root>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class="text-muted-foreground transition-all hover:text-foreground"
							onclick={onSetOutPoint}
							aria-label={t('setOutPoint')}
						>
							<ArrowLeftToLine class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{t('setOutPointO')}</Tooltip.Content>
			</Tooltip.Root>
			{#if hasInOutPoints}
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class="text-muted-foreground transition-all hover:text-foreground"
								onclick={onClearInOutPoints}
								aria-label={t('clearInOutPoints')}
							>
								<X class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>{t('clearInOutCtrlShiftI')}</Tooltip.Content>
				</Tooltip.Root>
			{/if}
		</Tooltip.Provider>
	</div>

	<div class="hidden flex-1 sm:block"></div>

	<!-- zoom group -->
	<div class="hidden shrink-0 items-center gap-0.5 rounded-md bg-background/60 p-0.5 sm:flex">
		<Button
			variant="ghost"
			size="icon-xs"
			class="text-muted-foreground hover:text-foreground"
			onclick={zoomOut}
			aria-label={t('zoomOutTimeline')}
		>
			<Minus class="size-4" />
		</Button>
		<button
			class="min-w-10 rounded-sm px-1 text-center text-[11px] font-medium text-muted-foreground tabular-nums transition-colors hover:text-foreground"
			onclick={resetZoom}
			title={t('resetTimelineZoom')}
		>
			{Math.round(zoom)}%
		</button>
		<Button
			variant="ghost"
			size="icon-xs"
			class="text-muted-foreground hover:text-foreground"
			onclick={zoomIn}
			aria-label={t('zoomInTimeline')}
		>
			<Plus class="size-4" />
		</Button>
	</div>
</div>
