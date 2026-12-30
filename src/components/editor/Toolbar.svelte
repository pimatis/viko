<script lang="ts">
	import type { IconName } from '$lib/icons/Icon.svelte';
	import Icon from '$lib/icons/Icon.svelte';
	import { Button } from '$lib/components/ui/button';
	import ContextHelp from './ContextHelp.svelte';
	import * as Tooltip from '$lib/components/ui/tooltip';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import { clampTimelineZoom, TIMELINE_ZOOM_STEP, type EditorTool } from '$lib/editor/toolbar';
	import { formatShortcut, matchesShortcut } from '$lib/shortcuts';
	import { key } from '$lib/editor/keymap.svelte';
	import { cn } from '$lib/utils';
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
		markersOpen?: boolean;
		onMarkersToggle?: () => void;
		onOpenQuickEdit?: () => void;
		onOpenBrandKit?: () => void;
		onOpenClipSearch?: () => void;
		voiceoverRecording?: boolean;
		onVoiceoverRecord?: () => void;
		fitTimelineLabel?: string;
		onFitTimeline?: () => void;
		onZoomToSelection?: () => void;
		canZoomToSelection?: boolean;
	};

	type ToolOption = {
		id: EditorTool;
		label: MessageKey;
		keymapId: string;
		icon: IconName;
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
		onChaptersToggle = () => {},
		markersOpen = false,
		onMarkersToggle = () => {},
		onOpenQuickEdit = () => {},
		onOpenBrandKit = () => {},
		onOpenClipSearch = () => {},
		voiceoverRecording = false,
		onVoiceoverRecord = () => {},
		fitTimelineLabel = '',
		onFitTimeline = () => {},
		onZoomToSelection = () => {},
		canZoomToSelection = false
	}: Props = $props();

	const fitLabel = $derived(fitTimelineLabel || t('fitTimelineToWindow'));
	const secondaryActive = $derived(
		sourceMonitorOpen || mixerOpen || chaptersOpen || markersOpen || voiceoverRecording
	);
	const iconButtonClass =
		'size-6 shrink-0 rounded-md p-0 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground @min-[700px]:size-7';
	const activeButtonClass = 'bg-wash text-primary hover:bg-wash hover:text-primary';
	const textButtonClass =
		'h-7 shrink-0 gap-1 rounded-md px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground';

	const tools: ToolOption[] = [
		{ id: 'select', label: 'selectionTool', keymapId: 'tool-select', icon: 'MousePointer2' },
		{ id: 'razor', label: 'razorTool', keymapId: 'tool-razor', icon: 'Scissors' },
		{ id: 'hand', label: 'handTool', keymapId: 'tool-hand', icon: 'Hand' },
		{ id: 'text', label: 'textTool', keymapId: 'tool-text', icon: 'Type' },
		{
			id: 'slip',
			label: 'slipTool',
			keymapId: 'tool-slip',
			icon: 'AlignHorizontalDistributeCenter'
		},
		{
			id: 'rolling',
			label: 'rollingEditTool',
			keymapId: 'tool-rolling',
			icon: 'BetweenHorizontalStart'
		},
		{ id: 'slide', label: 'slideTool', keymapId: 'tool-slide', icon: 'ArrowLeftRight' }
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

	function toggleSourceMonitor() {
		if (sourceMonitorOpen) sound.pause();
		onSourceMonitorToggle();
	}

	function toggleVoiceover() {
		sound.select();
		onVoiceoverRecord();
	}

	function openBrandKit() {
		sound.select();
		onOpenBrandKit();
	}

	function openQuickEdit() {
		sound.select();
		onOpenQuickEdit();
	}

	function openClipSearch() {
		sound.select();
		onOpenClipSearch();
	}

	function handleKeydown(event: KeyboardEvent) {
		if (
			event.target instanceof HTMLInputElement ||
			event.target instanceof HTMLTextAreaElement ||
			(event.target instanceof HTMLElement && event.target.isContentEditable)
		) {
			return;
		}

		const tool = tools.find((option) => matchesShortcut(event, key(option.keymapId)));
		if (tool) {
			event.preventDefault();
			setTool(tool.id);
			return;
		}
		if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
		const pressed = event.key.toLocaleLowerCase();
		if (pressed === 's') {
			snappingEnabled = !snappingEnabled;
			if (snappingEnabled) sound.toggleOn();
			else sound.toggleOff();
			return;
		}
		if (pressed === 'r') {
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
	class="@container flex h-9 shrink-0 items-center gap-1.5 overflow-hidden border-b border-border bg-card px-2 sm:px-2.5"
>
	<!-- primary tools -->
	<div class="no-scrollbar flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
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
									iconButtonClass,
									activeTool === tool.id && activeButtonClass
								)}
								onclick={() => setTool(tool.id)}
								aria-label={t(tool.label)}
								aria-pressed={activeTool === tool.id}
							>
								<Icon icon={tool.icon} class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>{t(tool.label)} ({formatShortcut(key(tool.keymapId))})</Tooltip.Content>
				</Tooltip.Root>
			{/each}
		</Tooltip.Provider>
	</div>

	<!-- in/out, snap, ripple -->
	<Tooltip.Provider delayDuration={400}>
		<div class="flex shrink-0 items-center gap-0.5">
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={iconButtonClass}
							onclick={onSetInPoint}
							aria-label={t('setInPoint')}
						>
							<Icon icon="ArrowRightToLine" class="size-4" />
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
							class={iconButtonClass}
							onclick={onSetOutPoint}
							aria-label={t('setOutPoint')}
						>
							<Icon icon="ArrowLeftToLine" class="size-4" />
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
								class={iconButtonClass}
								onclick={onClearInOutPoints}
								aria-label={t('clearInOutPoints')}
							>
								<Icon icon="X" class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>{t('clearInOutCtrlShiftI')}</Tooltip.Content>
				</Tooltip.Root>
			{/if}

			<div class="mx-1 h-4 w-px shrink-0 bg-border"></div>

			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={cn(iconButtonClass, snappingEnabled && activeButtonClass)}
							onclick={() => {
								snappingEnabled = !snappingEnabled;
								if (snappingEnabled) sound.toggleOn();
								else sound.toggleOff();
							}}
							aria-label={t('toggleSnapping')}
							aria-pressed={snappingEnabled}
						>
							<Icon icon="Magnet" class="size-4" />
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
							class={cn(iconButtonClass, rippleMode && activeButtonClass)}
							onclick={() => {
								rippleMode = !rippleMode;
								if (rippleMode) sound.toggleOn();
								else sound.toggleOff();
								onRippleModeToggle(rippleMode);
							}}
							aria-label={t('toggleRippleMode')}
							aria-pressed={rippleMode}
						>
							<Icon icon="Workflow" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{t('rippleModeR')}</Tooltip.Content>
			</Tooltip.Root>
		</div>
	</Tooltip.Provider>

	<div class="mx-0.5 h-4 w-px shrink-0 bg-border"></div>

	<!-- clip search -->
	<Tooltip.Provider delayDuration={400}>
		<Tooltip.Root>
			<Tooltip.Trigger>
				{#snippet child({ props })}
					<Button
						{...props}
						variant="ghost"
						size="icon-xs"
						class={iconButtonClass}
						onclick={openClipSearch}
						aria-label={t('findClip')}
						data-clip-search-open
					>
						<Icon icon="Search" class="size-4" />
					</Button>
				{/snippet}
			</Tooltip.Trigger>
			<Tooltip.Content>{t('findClip')} ({formatShortcut(key('find-clip'))})</Tooltip.Content>
		</Tooltip.Root>
	</Tooltip.Provider>

	<div class="mx-0.5 h-4 w-px shrink-0 bg-border"></div>

	<!-- zoom and fit -->
	<div class="flex shrink-0 items-center gap-0.5">
		<Tooltip.Provider delayDuration={400}>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={iconButtonClass}
							onclick={zoomOut}
							aria-label={t('zoomOutTimeline')}
						>
							<Icon icon="Minus" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{t('zoomOutTimeline')}</Tooltip.Content>
			</Tooltip.Root>
		</Tooltip.Provider>
		<button
			class="hidden h-7 min-w-10 rounded-md px-1 text-center text-xs font-medium text-muted-foreground tabular-nums transition-colors hover:bg-accent hover:text-foreground sm:inline-block"
			onclick={resetZoom}
			title={t('resetTimelineZoom')}
			aria-label={t('resetTimelineZoom')}
		>
			{Math.round(zoom)}%
		</button>
		<Tooltip.Provider delayDuration={400}>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={iconButtonClass}
							onclick={zoomIn}
							aria-label={t('zoomInTimeline')}
						>
							<Icon icon="Plus" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{t('zoomInTimeline')}</Tooltip.Content>
			</Tooltip.Root>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="xs"
							class={textButtonClass}
							onclick={onFitTimeline}
							aria-label={fitLabel}
							data-fit-timeline
						>
							<Icon icon="Maximize" class="size-4" />
							<span class="hidden @min-[900px]:inline">{t('fit')}</span>
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{fitLabel} ({formatShortcut(key('fit-timeline'))})</Tooltip.Content>
			</Tooltip.Root>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={iconButtonClass}
							onclick={onZoomToSelection}
							disabled={!canZoomToSelection}
							aria-label={t('zoomToSelection')}
							data-zoom-to-selection
						>
							<Icon icon="Scan" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{t('zoomToSelection')}</Tooltip.Content>
			</Tooltip.Root>
		</Tooltip.Provider>
	</div>

	<!-- secondary controls -->
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="ghost"
					size="icon-xs"
					class={cn(iconButtonClass, secondaryActive && activeButtonClass)}
					aria-label={t('moreTools')}
					title={t('moreTools')}
				>
					<Icon icon="SlidersHorizontal" class="size-4" />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" sideOffset={8} class="min-w-56">
			<DropdownMenu.Group>
				<DropdownMenu.Label>{t('view')}</DropdownMenu.Label>
				<DropdownMenu.Item onSelect={toggleSourceMonitor} aria-label={t('toggleSourceMonitor')}>
					<Icon icon="MonitorPlay" class="mr-2 size-4" />
					{t('sourceMonitor')}
					{#if sourceMonitorOpen}
						<Icon icon="Check" class="ml-auto size-3.5" />
					{/if}
				</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={onMixerToggle} aria-label={t('toggleAudioMixer')}>
					<Icon icon="AudioLines" class="mr-2 size-4" />
					{t('audioMixer')}
					{#if mixerOpen}
						<Icon icon="Check" class="ml-auto size-3.5" />
					{/if}
				</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={onChaptersToggle} aria-label={t('chaptersPanel')}>
					<Icon icon="BookMarked" class="mr-2 size-4" />
					{t('chaptersPanel')}
					{#if chaptersOpen}
						<Icon icon="Check" class="ml-auto size-3.5" />
					{/if}
				</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={onMarkersToggle} aria-label={t('markersPanel')}>
					<Icon icon="MapPin" class="mr-2 size-4" />
					{t('markersPanel')}
					{#if markersOpen}
						<Icon icon="Check" class="ml-auto size-3.5" />
					{/if}
				</DropdownMenu.Item>
			</DropdownMenu.Group>
			<DropdownMenu.Separator />
			<DropdownMenu.Group>
				<DropdownMenu.Label>{t('edit')}</DropdownMenu.Label>
				<DropdownMenu.Item onSelect={openBrandKit} aria-label={t('brandKit')}>
					<Icon icon="Palette" class="mr-2 size-4" />
					{t('brandKit')}
				</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={openQuickEdit} aria-label={t('quickEdit')}>
					<Icon icon="Sparkles" class="mr-2 size-4" />
					{t('quickEdit')}
				</DropdownMenu.Item>
				<DropdownMenu.Item
					onSelect={toggleVoiceover}
					aria-label={voiceoverRecording ? t('voiceoverRecording') : t('voiceoverRecord')}
					class={voiceoverRecording ? 'text-destructive' : undefined}
				>
					<Icon
						icon="Mic"
						class={cn('mr-2 size-4', voiceoverRecording && 'animate-pulse text-destructive')}
					/>
					{voiceoverRecording ? t('voiceoverRecording') : t('voiceoverRecord')}
				</DropdownMenu.Item>
			</DropdownMenu.Group>
		</DropdownMenu.Content>
	</DropdownMenu.Root>

	<ContextHelp topic="toolbar" align="end" />
</div>
