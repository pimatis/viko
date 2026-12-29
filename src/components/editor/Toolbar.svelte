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
		onOpenQuickEdit?: () => void;
		onOpenBrandKit?: () => void;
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
		onOpenQuickEdit = () => {},
		onOpenBrandKit = () => {},
		voiceoverRecording = false,
		onVoiceoverRecord = () => {},
		fitTimelineLabel = '',
		onFitTimeline = () => {},
		onZoomToSelection = () => {},
		canZoomToSelection = false
	}: Props = $props();

	const fitLabel = $derived(fitTimelineLabel || t('fitTimelineToWindow'));
	const inShortcut = $derived(key('in'));
	const outShortcut = $derived(key('out'));
	const clearInOutShortcut = $derived(key('clear-in-out'));
	let toolbarWidth = $state(0);
	const compactTools = $derived(toolbarWidth > 0 && toolbarWidth < 800);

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
	bind:clientWidth={toolbarWidth}
	class="@container flex h-9 shrink-0 items-center gap-1 overflow-hidden border-b border-border bg-card px-2 sm:px-2.5"
>
	<!-- tool group -->
	<div class="no-scrollbar flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-lg bg-background/60 p-0.5">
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
								<Icon icon={tool.icon} class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content
						>{t(tool.label)} ({formatShortcut(key(tool.keymapId))})</Tooltip.Content
					>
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
							<Icon icon="Workflow" class="size-4" />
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
								'text-muted-foreground transition-all @max-[800px]:hidden',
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
							<Icon icon="MonitorPlay" class="size-4" />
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
								'text-muted-foreground transition-all @max-[800px]:hidden',
								mixerOpen ? 'bg-secondary text-foreground shadow-sm' : 'hover:text-foreground'
							)}
							onclick={onMixerToggle}
							aria-label={t('toggleAudioMixer')}
						>
							<Icon icon="AudioLines" class="size-4" />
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
								'text-muted-foreground transition-all @max-[800px]:hidden',
								chaptersOpen ? 'bg-secondary text-foreground shadow-sm' : 'hover:text-foreground'
							)}
							onclick={onChaptersToggle}
							aria-label={t('chaptersPanel')}
						>
							<Icon icon="BookMarked" class="size-4" />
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
							class="text-muted-foreground transition-all hover:text-foreground @max-[800px]:hidden"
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
							class="text-muted-foreground transition-all hover:text-foreground @max-[800px]:hidden"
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
								class="text-muted-foreground transition-all hover:text-foreground @max-[800px]:hidden"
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
		</Tooltip.Provider>

		{#if compactTools}
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class={cn(
								'shrink-0 text-muted-foreground transition-all hover:text-foreground',
								(sourceMonitorOpen || mixerOpen || chaptersOpen) &&
									'bg-secondary text-foreground shadow-sm'
							)}
							aria-label={t('moreTools')}
						>
							<Icon icon="ChevronDown" class="size-4" />
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="start" sideOffset={6} class="min-w-52">
					<DropdownMenu.Group>
						<DropdownMenu.Item
							onSelect={() => {
								if (sourceMonitorOpen) sound.pause();
								onSourceMonitorToggle();
							}}
						>
							<Icon icon="MonitorPlay" class="mr-2 size-4" />
							{t('sourceMonitor')}
							{#if sourceMonitorOpen}
								<Icon icon="Check" class="ml-auto size-3.5" />
							{/if}
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={onMixerToggle}>
							<Icon icon="AudioLines" class="mr-2 size-4" />
							{t('audioMixer')}
							{#if mixerOpen}
								<Icon icon="Check" class="ml-auto size-3.5" />
							{/if}
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={onChaptersToggle}>
							<Icon icon="BookMarked" class="mr-2 size-4" />
							{t('chaptersPanel')}
							{#if chaptersOpen}
								<Icon icon="Check" class="ml-auto size-3.5" />
							{/if}
						</DropdownMenu.Item>
					</DropdownMenu.Group>
					<DropdownMenu.Separator />
					<DropdownMenu.Group>
						<DropdownMenu.Item onSelect={onSetInPoint}>
							<Icon icon="ArrowRightToLine" class="mr-2 size-4" />
							{t('setInPoint')}
							<DropdownMenu.Shortcut>{formatShortcut(inShortcut)}</DropdownMenu.Shortcut>
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={onSetOutPoint}>
							<Icon icon="ArrowLeftToLine" class="mr-2 size-4" />
							{t('setOutPoint')}
							<DropdownMenu.Shortcut>{formatShortcut(outShortcut)}</DropdownMenu.Shortcut>
						</DropdownMenu.Item>
						{#if hasInOutPoints}
							<DropdownMenu.Item onSelect={onClearInOutPoints}>
								<Icon icon="X" class="mr-2 size-4" />
								{t('clearInOutPoints')}
								<DropdownMenu.Shortcut>{formatShortcut(clearInOutShortcut)}</DropdownMenu.Shortcut>
							</DropdownMenu.Item>
						{/if}
					</DropdownMenu.Group>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		{/if}
	</div>

	<div class="flex min-w-0 flex-1 items-center justify-end gap-1">
		<Button
			variant="outline"
			size="xs"
			class={cn(
				'shrink-0 gap-1.5 px-2.5 text-xs font-medium @max-[1040px]:gap-0 @max-[1040px]:px-1.5',
				voiceoverRecording && 'border-destructive text-destructive'
			)}
			onclick={() => {
				sound.select();
				onVoiceoverRecord();
			}}
			aria-label={voiceoverRecording ? t('voiceoverRecording') : t('voiceoverRecord')}
		>
			<Icon
				icon="Mic"
				class={cn(
					'size-3.5',
					voiceoverRecording ? 'animate-pulse text-destructive' : 'text-primary'
				)}
			/>
			<span class="@max-[1040px]:hidden">
				{voiceoverRecording ? t('voiceoverRecording') : t('voiceoverRecord')}
			</span>
		</Button>
		<Button
			variant="outline"
			size="xs"
			class="shrink-0 gap-1.5 px-2.5 text-xs font-medium max-md:hidden @max-[1040px]:gap-0 @max-[1040px]:px-1.5"
			onclick={() => {
				sound.select();
				onOpenBrandKit();
			}}
			aria-label={t('brandKit')}
		>
			<Icon icon="Palette" class="size-3.5 text-primary" />
			<span class="@max-[1040px]:hidden">{t('brandKit')}</span>
		</Button>
		<Button
			variant="outline"
			size="xs"
			class="shrink-0 gap-1.5 px-2.5 text-xs font-medium max-sm:hidden @max-[1040px]:gap-0 @max-[1040px]:px-1.5"
			onclick={() => {
				sound.select();
				onOpenQuickEdit();
			}}
			aria-label={t('quickEdit')}
		>
			<Icon icon="Sparkles" class="size-3.5 text-primary" />
			<span class="@max-[1040px]:hidden">{t('quickEdit')}</span>
		</Button>
		<ContextHelp topic="toolbar" align="end" />
	</div>

	<!-- zoom group -->
	<div class="hidden shrink-0 items-center gap-0.5 rounded-lg bg-background/60 p-0.5 sm:flex">
		<Button
			variant="ghost"
			size="icon-xs"
			class="text-muted-foreground hover:text-foreground"
			onclick={zoomOut}
			aria-label={t('zoomOutTimeline')}
		>
			<Icon icon="Minus" class="size-4" />
		</Button>
		<button
			class="min-w-10 rounded-sm px-1 text-center text-xs font-medium text-muted-foreground tabular-nums transition-colors hover:text-foreground"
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
			<Icon icon="Plus" class="size-4" />
		</Button>
		<Tooltip.Provider delayDuration={400}>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="xs"
							class="gap-1 px-1.5 text-muted-foreground hover:text-foreground"
							onclick={onFitTimeline}
							aria-label={fitLabel}
							data-fit-timeline
						>
							<Icon icon="Maximize" class="size-4" />
							<span class="hidden @min-[1040px]:inline">{t('fit')}</span>
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{fitLabel} ({formatShortcut(key('fit-timeline'))})</Tooltip.Content>
			</Tooltip.Root>
		</Tooltip.Provider>
		<Tooltip.Provider delayDuration={400}>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class="text-muted-foreground hover:text-foreground"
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
</div>
