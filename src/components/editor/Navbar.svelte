<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import { Button } from '$lib/components/ui/button';
	import { resolve } from '$app/paths';
	import { Badge } from '$lib/components/ui/badge';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import * as Tooltip from '$lib/components/ui/tooltip';
	import * as Popover from '$lib/components/ui/popover';
	import { EXPORT_PRESETS, type ExportQuality, type ExportResolution } from '$lib/export';
	import { cn } from '$lib/utils';
	import { pwa } from '$lib/pwa.svelte';
	import { audioEngine } from '$lib/audio/engine';
	import { formatMeterDb, type MeterReading } from '$lib/audio/meter';
	import { gainToDb, roundDb } from '$lib/editor/timeline';
	import { sound } from '$lib/sound';
	import {
		useShortcuts,
		formatShortcut,
		type ShortcutBinding
	} from '$lib/shortcuts';
	import { key } from '$lib/editor/keymap.svelte';
	import { t } from '$lib/i18n/index.svelte';

	type Props = {
		projectName?: string;
		zoom?: number;
		canUndo?: boolean;
		canRedo?: boolean;
		isSaved?: boolean;
		isSaving?: boolean;
		autoSaveEnabled?: boolean;
		exportQuality?: ExportQuality;
		exportResolution?: ExportResolution | null;
		frameRate?: number;
		onOpenProjectSettings?: () => void;
		isExporting?: boolean;
		isCapturingFrame?: boolean;
		exportQualities?: ExportQuality[];
		exportPresetLabel?: string | null;
		exportPresetId?: string | null;
		exportPercent?: number;
		exportEtaSeconds?: number | null;
		exportQueueCount?: number;
		onExportQualityChange?: (qualityId: string) => void;
		onOpenExportSettings?: () => void;
		onCancelExport?: () => void;
		onExportPresetChange?: (presetId: string) => void;
		onExport?: () => void;
		onCaptureFrame?: (format: 'png' | 'jpeg') => void;
		onAddFrameToMediaBin?: () => void;
		onNewProject?: () => void;
		onOpenProject?: () => void;
		onSave?: () => void;
		onSaveAs?: () => void;
		onAutoSaveToggle?: (enabled: boolean) => void;
		onShowVersionHistory?: () => void;
		onShowShortcuts?: () => void;
		onReplayTour?: () => void;
		onOpenQuickEdit?: () => void;
		onOpenBrandKit?: () => void;
		onToggleSourceMonitor?: () => void;
		sourceMonitorOpen?: boolean;
		lastProjectName?: string | null;
		onProjectNameChange?: (name: string) => void;
		onUndo?: () => void;
		onRedo?: () => void;
		onZoomIn?: (e: Event) => void;
		onZoomOut?: (e: Event) => void;
		onZoomReset?: (e: Event) => void;
		onFitTimeline?: () => void;
		fitTimelineLabel?: string;
		onToggleSidebar?: () => void;
		masterVolume?: number;
		onMasterVolume?: (volume: number) => void;
		isPlaying?: boolean;
	};

	let {
		projectName = $bindable(t('untitledProject')),
		zoom = $bindable(100),
		canUndo = false,
		canRedo = false,
		isSaved = true,
		isSaving = false,
		autoSaveEnabled = false,
		exportQuality = $bindable({
			id: '720p',
			label: '720p',
			width: 1280,
			height: 720,
			bitrate: '3000k'
		} as ExportQuality),
		isExporting = false,
		isCapturingFrame = false,
		exportQualities = [],
		exportPresetLabel = null,
		exportPresetId = null,
		exportPercent = 0,
		exportEtaSeconds = null,
		exportQueueCount = 0,
		exportResolution = null,
		frameRate = 30,
		onOpenProjectSettings = () => {},
		onExportQualityChange = () => {},
		onExportPresetChange = () => {},
		onOpenExportSettings = () => {},
		onCancelExport = () => {},
		onExport = () => {},
		onCaptureFrame = () => {},
		onAddFrameToMediaBin = () => {},
		onNewProject = () => {},
		onOpenProject = () => {},
		onSave = () => {},
		onSaveAs = () => {},
		onAutoSaveToggle = () => {},
		onShowVersionHistory = () => {},
		onShowShortcuts = () => {},
		onReplayTour = () => {},
		onOpenQuickEdit = () => {},
		onOpenBrandKit = () => {},
		onToggleSourceMonitor = () => {},
		sourceMonitorOpen = false,
		lastProjectName = null,
		onProjectNameChange = () => {},
		onUndo = () => {},
		onRedo = () => {},
		onZoomIn = () => {},
		onZoomOut = () => {},
		onZoomReset = () => {},
		onFitTimeline = () => {},
		fitTimelineLabel = '',
		onToggleSidebar = () => {},
		masterVolume = 1,
		onMasterVolume = () => {},
		isPlaying = false
	}: Props = $props();

	let isEditingName = $state(false);
	let editValue = $state('');
	let nameInput = $state<HTMLInputElement | null>(null);

	const EMPTY_MASTER_METER: MeterReading = {
		rmsDb: -Infinity,
		peakDb: -Infinity,
		rmsFraction: 0,
		peakFraction: 0,
		clipping: false
	};
	const CLIP_HOLD_MS = 1200;

	let masterMeter = $state<MeterReading>({ ...EMPTY_MASTER_METER });
	let clipHoldUntil = 0;
	let masterDbLabel = $derived(
		masterVolume <= 0 ? '-\u221e dB' : `${roundDb(gainToDb(masterVolume)) > 0 ? '+' : ''}${roundDb(gainToDb(masterVolume)).toFixed(0)} dB`
	);
	let masterMeterTitle = $derived(
		t('masterMeterTitle', {
			rms: formatMeterDb(masterMeter.rmsDb),
			peak: formatMeterDb(masterMeter.peakDb)
		})
	);
	let masterMeterValue = $derived(
		Number.isFinite(masterMeter.peakDb)
			? Math.max(-60, Math.min(0, Math.round(masterMeter.peakDb * 10) / 10))
			: -60
	);

	$effect(() => {
		if (!isPlaying) {
			clipHoldUntil = 0;
			masterMeter = { ...EMPTY_MASTER_METER };
			return;
		}
		let frame = 0;
		const tick = (now: number) => {
			frame = requestAnimationFrame(tick);
			const reading = audioEngine.getMasterMeter();
			if (!reading) {
				masterMeter = { ...EMPTY_MASTER_METER };
				return;
			}
			if (reading.clipping) clipHoldUntil = now + CLIP_HOLD_MS;
			masterMeter = { ...reading, clipping: reading.clipping || now < clipHoldUntil };
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	});

	let saveButtonLabel = $derived(
		isSaving
			? t('savingProject')
			: isSaved
				? autoSaveEnabled
					? t('autoSaveEnabled')
					: t('projectSaved')
				: t('saveProject')
	);

	const ZOOM_MIN = 10;
	const ZOOM_MAX = 400;
	const ZOOM_STEP = 10;

	const sidebarShortcut = $derived<ShortcutBinding>({
		...key('toggle-sidebar'),
		description: 'Toggle Sidebar',
		onKeyDown: () => {
			sound.expand();
			onToggleSidebar();
		}
	});

	const newProjectShortcut = $derived(key('new-project'));
	const openProjectShortcut = $derived(key('open-project'));
	const saveAsShortcut = $derived(key('save-as'));
	const saveShortcut = $derived(key('save'));
	const exportShortcut = $derived(key('export'));
	const undoShortcut = $derived(key('undo'));
	const redoShortcut = $derived(key('redo'));
	const zoomInShortcut = $derived(key('zoom-in'));
	const zoomOutShortcut = $derived(key('zoom-out'));
	const fitTimelineShortcut = $derived(key('fit-timeline'));
	const fitToScreenShortcut = $derived(key('fit-preview'));
	const shortcutsDialogShortcut = $derived(key('shortcuts'));

	const shortcuts = $derived<ShortcutBinding[]>([
		sidebarShortcut,
		{
			...newProjectShortcut,
			description: 'New Project',
			onKeyDown: () => {
				sound.select();
				onNewProject();
			}
		},
		{
			...openProjectShortcut,
			description: 'Open Project',
			onKeyDown: () => {
				sound.select();
				onOpenProject();
			}
		},
		{
			...saveAsShortcut,
			description: 'Save As',
			onKeyDown: () => {
				sound.select();
				onSaveAs();
			}
		},
		{
			...saveShortcut,
			description: 'Save',
			onKeyDown: () => {
				sound.success();
				onSave();
			}
		},
		{
			...exportShortcut,
			description: 'Export',
			enabled: () => isSaved && !isExporting,
			onKeyDown: () => {
				sound.start();
				onExport();
			}
		},
		{
			...fitToScreenShortcut,
			description: 'Fit to Screen',
			onKeyDown: handleZoomReset
		},
		{
			...shortcutsDialogShortcut,
			description: 'Keyboard Shortcuts',
			onKeyDown: () => {
				sound.select();
				onShowShortcuts();
			}
		}
	]);

	function handleZoomIn() {
		sound.select();
		zoom = Math.min(ZOOM_MAX, zoom + ZOOM_STEP);
		onZoomIn(new Event('zoomin'));
	}

	function handleZoomOut() {
		sound.select();
		zoom = Math.max(ZOOM_MIN, zoom - ZOOM_STEP);
		onZoomOut(new Event('zoomout'));
	}

	function handleZoomReset() {
		sound.select();
		zoom = 100;
		onZoomReset(new Event('zoomreset'));
	}

	function handleFitTimeline() {
		sound.select();
		onFitTimeline();
	}

	function handleRangeZoom(e: Event) {
		zoom = Number((e.target as HTMLInputElement).value);
	}

	function startEditingName() {
		editValue = projectName;
		isEditingName = true;
		setTimeout(() => nameInput?.select(), 0);
	}

	function finishEditingName() {
		const trimmed = editValue.trim();
		if (trimmed && trimmed !== projectName) {
			projectName = trimmed;
			onProjectNameChange(trimmed);
		}
		isEditingName = false;
	}

	function handleNameKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			finishEditingName();
			return;
		}
		if (e.key === 'Escape') {
			isEditingName = false;
		}
	}
</script>

<Tooltip.Provider delayDuration={300}>
	<header
		data-guide-target="navbar"
		use:useShortcuts={shortcuts}
		class="@container/navbar flex h-11 items-center gap-2 overflow-hidden border-b border-border bg-background px-2 select-none sm:gap-3 sm:px-3"
	>
		<!-- left: brand, sidebar toggle, project name and save status -->
		<div class="flex min-w-0 flex-1 items-center gap-1.5">
			<a
				href={resolve('/')}
				class="flex shrink-0 items-center gap-2 text-foreground"
				aria-label={t('viko')}
			>
				<span
					class="flex size-6 shrink-0 items-center justify-center rounded-md border border-border bg-foreground dark:bg-card"
					aria-hidden="true"
				>
					<img
						src="/assets/logos/logo-mark.png"
						alt=""
						class="size-3.5 object-contain dark:invert"
						draggable="false"
					/>
				</span>
				<span class="hidden text-[13px] font-semibold tracking-tight sm:inline">{t('viko')}</span>
				<Badge
					variant="outline"
					class="hidden h-5 rounded-md border-border bg-muted px-1.5 text-[11px] font-medium tracking-wide text-muted-foreground lg:inline-flex"
					>{t('beta')}</Badge
				>
			</a>

			<div class="h-4 w-px shrink-0 bg-border"></div>

			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class="shrink-0 text-muted-foreground hover:text-foreground"
							onclick={() => {
								sound.expand();
								onToggleSidebar();
							}}
							aria-label={t('toggleSidebar')}
						>
							<Icon icon="PanelLeft" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content side="bottom" sideOffset={6}>
					{t('toggleSidebar')} ({formatShortcut(sidebarShortcut)})
				</Tooltip.Content>
			</Tooltip.Root>

			<div class="h-4 w-px shrink-0 bg-border"></div>

			<!-- editable project name -->
			<div class="flex min-w-0 flex-1 items-center gap-1">
				{#if isEditingName}
					<input
						bind:this={nameInput}
						bind:value={editValue}
						onblur={finishEditingName}
						onkeydown={handleNameKeydown}
						class="h-7 w-full max-w-56 rounded-md border border-ring bg-muted px-2.5 text-xs font-medium text-foreground outline-none"
					/>
				{:else}
					<button
						onclick={startEditingName}
						class="group flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1.5 transition-colors hover:bg-accent"
					>
						<span class="truncate text-[13px] font-medium text-foreground">{projectName}</span>
					</button>
				{/if}

				<!-- save status / manual save -->
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="xs"
								class="shrink-0 gap-1.5 px-1.5 text-muted-foreground hover:text-foreground"
								disabled={isSaving || isSaved}
								onclick={() => {
									sound.success();
									onSave();
								}}
								aria-label={saveButtonLabel}
							>
								{#if isSaving}
									<Icon icon="Loader2" class="size-3.5 animate-spin" />
								{:else if isSaved}
									<Icon icon="Cloud" class="size-3.5" />
								{:else}
									<Icon icon="Save" class="size-3.5" />
								{/if}
								<span class="hidden text-[11px] font-normal tabular-nums sm:inline"
									>{saveButtonLabel}</span
								>
								<span
									class={cn(
										'size-1.5 shrink-0 rounded-full',
										isSaving
											? 'animate-pulse bg-primary'
											: isSaved
												? 'bg-muted-foreground'
												: 'bg-primary'
									)}
									aria-hidden="true"
								></span>
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content side="bottom" sideOffset={6}>
						{saveButtonLabel} ({formatShortcut(saveShortcut)})
					</Tooltip.Content>
				</Tooltip.Root>

				{#if autoSaveEnabled && !isSaving}
					<span class="hidden text-[11px] text-muted-foreground tabular-nums sm:inline"
						>{t('auto')}</span
					>
				{/if}
			</div>
		</div>

		<!-- center: undo / redo and zoom -->
		<div class="flex shrink-0 items-center gap-0.5">
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							disabled={!canUndo}
							onclick={() => {
								sound.undo();
								onUndo();
							}}
							class="text-muted-foreground hover:text-foreground"
							aria-label={t('undo')}
						>
							<Icon icon="Undo2" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content side="bottom" sideOffset={6}>
					{t('undo')} ({formatShortcut(undoShortcut)})
				</Tooltip.Content>
			</Tooltip.Root>
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							disabled={!canRedo}
							onclick={() => {
								sound.redo();
								onRedo();
							}}
							class="text-muted-foreground hover:text-foreground"
							aria-label={t('redo')}
						>
							<Icon icon="Redo2" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content side="bottom" sideOffset={6}>
					{t('redo')} ({formatShortcut(redoShortcut)})
				</Tooltip.Content>
			</Tooltip.Root>

			<div class="mx-0.5 hidden h-4 w-px shrink-0 bg-border sm:block"></div>

			<!-- zoom popover -->
			<Popover.Root>
				<Popover.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="xs"
							class="hidden min-w-12 justify-center text-xs text-muted-foreground tabular-nums hover:text-foreground sm:inline-flex"
							aria-label={t('zoom')}
						>
							{Math.round(zoom)}%
						</Button>
					{/snippet}
				</Popover.Trigger>
				<Popover.Content class="w-56" align="center" sideOffset={8}>
					<div class="flex items-center gap-2">
						<Button variant="outline" size="icon-xs" onclick={handleZoomOut}>
							<Icon icon="ZoomOut" class="size-3.5" />
						</Button>
						<input
							type="range"
							min="10"
							max="400"
							value={zoom}
							oninput={handleRangeZoom}
							class="h-1 flex-1 cursor-pointer accent-primary"
						/>
						<Button variant="outline" size="icon-xs" onclick={handleZoomIn}>
							<Icon icon="ZoomIn" class="size-3.5" />
						</Button>
					</div>
					<div class="mt-2 grid gap-1">
						<Button variant="ghost" size="xs" class="w-full text-xs" onclick={handleFitTimeline}>
							{t('fitTimelineToWindow')}
						</Button>
						<Button variant="ghost" size="xs" class="w-full text-xs" onclick={handleZoomReset}>
							{t('fitToScreen')}
						</Button>
					</div>
				</Popover.Content>
			</Popover.Root>
		</div>

		<!-- right: master audio, theme, help, more menu, settings, export -->
		<div class="flex shrink-0 items-center justify-end gap-0.5 sm:gap-1">
			<!-- master volume + level meter -->
			<div
				data-master-audio
				class="hidden shrink-0 items-center gap-1.5 px-1 py-0.5 min-[1360px]:flex min-[1360px]:gap-2 min-[1360px]:px-1.5"
			>
				<input
					type="range"
					min="0"
					max="1.6"
					step="0.01"
					value={masterVolume}
					oninput={(e) => onMasterVolume(Number((e.currentTarget as HTMLInputElement).value))}
					class="h-1 w-14 cursor-pointer accent-foreground sm:w-20"
					aria-label={t('masterVolume')}
					data-master-volume
				/>
				<span
					class="hidden w-11 shrink-0 text-right text-[11px] font-medium tabular-nums text-muted-foreground xl:inline"
					data-master-volume-db>{masterDbLabel}</span
				>
				<div
					data-master-meter
					data-master-playing={isPlaying ? 'true' : 'false'}
					data-master-clip={masterMeter.clipping ? 'true' : 'false'}
					data-master-rms-db={formatMeterDb(masterMeter.rmsDb)}
					data-master-peak-db={formatMeterDb(masterMeter.peakDb)}
					role="meter"
					aria-label={masterMeterTitle}
					aria-valuemin={-60}
					aria-valuemax={0}
					aria-valuenow={masterMeterValue}
					title={masterMeterTitle}
					class={cn(
						'flex h-3.5 w-12 shrink-0 flex-col justify-center gap-0.5 transition-opacity duration-150',
						isPlaying ? 'opacity-100' : 'opacity-35'
					)}
				>
					<span class="block h-[3px] w-full overflow-hidden rounded-full bg-muted">
						<span
							data-master-rms
							class="block h-full rounded-full bg-primary transition-[width] duration-75"
							style={`width:${Math.round(masterMeter.rmsFraction * 100)}%`}
						></span>
					</span>
					<span class="block h-[3px] w-full overflow-hidden rounded-full bg-muted">
						<span
							data-master-peak-bar
							class={cn(
								'block h-full rounded-full transition-[width] duration-75',
								masterMeter.clipping ? 'bg-destructive' : 'bg-foreground/70'
							)}
							style={`width:${Math.round(masterMeter.peakFraction * 100)}%`}
						></span>
					</span>
				</div>
				<span
					data-master-clip-indicator
					class={cn(
						'w-6 shrink-0 text-[9px] font-semibold tracking-wide text-destructive transition-opacity duration-150',
						masterMeter.clipping ? 'opacity-100' : 'opacity-0'
					)}
					aria-hidden={!masterMeter.clipping}
					title={t('masterClipping')}>{t('masterClipBadge')}</span
				>
			</div>

			<div class="hidden h-4 w-px shrink-0 bg-border min-[1360px]:block"></div>

			<ThemeToggle />

			<!-- help: tour, shortcuts, guide -->
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class="text-muted-foreground hover:text-foreground max-sm:hidden"
							aria-label={t('help')}
						>
							<Icon icon="HelpCircle" class="size-4" />
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" sideOffset={8} class="min-w-56">
					<DropdownMenu.Item
						onSelect={() => {
							sound.select();
							onReplayTour();
						}}
					>
						<Icon icon="Compass" class="mr-2 size-4" />
						{t('replayTour')}
					</DropdownMenu.Item>
					<DropdownMenu.Item
						onSelect={() => {
							sound.select();
							onShowShortcuts();
						}}
					>
						<Icon icon="Keyboard" class="mr-2 size-4" />
						{t('keyboardShortcuts2')}
						<DropdownMenu.Shortcut>{formatShortcut(shortcutsDialogShortcut)}</DropdownMenu.Shortcut>
					</DropdownMenu.Item>
					<DropdownMenu.Item
						onSelect={() => {
							sound.select();
							window.location.href = resolve('/guide');
						}}
					>
						<Icon icon="BookOpen" class="mr-2 size-4" />
						{t('homeReadGuide')}
					</DropdownMenu.Item>
					{#if lastProjectName}
						<DropdownMenu.Separator />
						<DropdownMenu.Label class="truncate text-xs text-muted-foreground">
							{t('lastProjectX', { name: lastProjectName })}
						</DropdownMenu.Label>
					{/if}
				</DropdownMenu.Content>
			</DropdownMenu.Root>

			<!-- more: secondary tools and commands -->
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class="text-muted-foreground hover:text-foreground"
							aria-label={t('menu')}
						>
							<Icon icon="Menu" class="size-4" />
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" sideOffset={8} class="min-w-64">
					<DropdownMenu.Group>
						<DropdownMenu.Item
							onSelect={() => {
								sound.select();
								onOpenQuickEdit();
							}}
						>
							<Icon icon="Sparkles" class="mr-2 size-4" />
							{t('quickEdit')}
						</DropdownMenu.Item>
						<DropdownMenu.Item
							onSelect={() => {
								sound.select();
								onOpenBrandKit();
							}}
						>
							<Icon icon="Palette" class="mr-2 size-4" />
							{t('brandKit')}
						</DropdownMenu.Item>
						<DropdownMenu.Item
							onSelect={() => {
								sound.select();
								onToggleSourceMonitor();
							}}
						>
							<Icon icon="MonitorPlay" class="mr-2 size-4" />
							{t('sourceMonitor')}
							{#if sourceMonitorOpen}
								<Icon icon="Check" class="ml-auto size-3.5" />
							{/if}
						</DropdownMenu.Item>
						<DropdownMenu.Item
							onSelect={() => {
								sound.select();
								onShowVersionHistory();
							}}
						>
							<Icon icon="History" class="mr-2 size-4" />
							{t('versionHistory')}
						</DropdownMenu.Item>
						<DropdownMenu.Item
							onSelect={() => {
								sound.select();
								onOpenProjectSettings();
							}}
						>
							<Icon icon="Settings" class="mr-2 size-4" />
							{t('projectSettings')}
						</DropdownMenu.Item>
						{#if pwa.installable && !pwa.installed}
							<DropdownMenu.Item
								onSelect={() => void pwa.install()}
								data-install-button
								aria-label={t('installVikoAndEditOffline')}
							>
								<Icon icon="Download" class="mr-2 size-4" />
								{t('installViko')}
							</DropdownMenu.Item>
						{/if}
					</DropdownMenu.Group>
					<DropdownMenu.Separator />
					<DropdownMenu.Group>
						<DropdownMenu.Item
							onSelect={() => {
								sound.select();
								onNewProject();
							}}
						>
							<Icon icon="FileVideo" class="mr-2 size-4" />
							{t('newProject')}
							<DropdownMenu.Shortcut>{formatShortcut(newProjectShortcut)}</DropdownMenu.Shortcut>
						</DropdownMenu.Item>
						<DropdownMenu.Item
							onSelect={() => {
								sound.select();
								onOpenProject();
							}}
						>
							<Icon icon="FolderOpen" class="mr-2 size-4" />
							{t('openProject')}
							<DropdownMenu.Shortcut>{formatShortcut(openProjectShortcut)}</DropdownMenu.Shortcut>
						</DropdownMenu.Item>
						<DropdownMenu.Item
							disabled={isSaved || isSaving}
							onSelect={() => {
								sound.select();
								onSave();
							}}
						>
							<Icon icon="Save" class="mr-2 size-4" />
							{t('save')}
							<DropdownMenu.Shortcut>{formatShortcut(saveShortcut)}</DropdownMenu.Shortcut>
						</DropdownMenu.Item>
						<DropdownMenu.Item
							onSelect={() => {
								sound.select();
								onSaveAs();
							}}
						>
							<Icon icon="Save" class="mr-2 size-4" />
							{t('saveAs')}
							<DropdownMenu.Shortcut>{formatShortcut(saveAsShortcut)}</DropdownMenu.Shortcut>
						</DropdownMenu.Item>
						<DropdownMenu.Item
							onSelect={() => {
								if (!autoSaveEnabled) sound.toggleOn();
								else sound.toggleOff();
								onAutoSaveToggle(!autoSaveEnabled);
							}}
						>
							{#if autoSaveEnabled}
								<Icon icon="Check" class="mr-2 size-4" />
							{:else}
								<div class="mr-2 size-4"></div>
							{/if}
							Auto-save
						</DropdownMenu.Item>
					</DropdownMenu.Group>
					<DropdownMenu.Separator />
					<DropdownMenu.Group>
						<DropdownMenu.Item
							disabled={!canUndo}
							onSelect={() => {
								sound.undo();
								onUndo();
							}}
						>
							<Icon icon="Undo2" class="mr-2 size-4" />
							{t('undo')}
							<DropdownMenu.Shortcut>{formatShortcut(undoShortcut)}</DropdownMenu.Shortcut>
						</DropdownMenu.Item>
						<DropdownMenu.Item
							disabled={!canRedo}
							onSelect={() => {
								sound.redo();
								onRedo();
							}}
						>
							<Icon icon="Redo2" class="mr-2 size-4" />
							{t('redo')}
							<DropdownMenu.Shortcut>{formatShortcut(redoShortcut)}</DropdownMenu.Shortcut>
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={handleZoomIn}>
							<Icon icon="ZoomIn" class="mr-2 size-4" />
							{t('zoomIn')}
							<DropdownMenu.Shortcut>{formatShortcut(zoomInShortcut)}</DropdownMenu.Shortcut>
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={handleZoomOut}>
							<Icon icon="ZoomOut" class="mr-2 size-4" />
							{t('zoomOut')}
							<DropdownMenu.Shortcut>{formatShortcut(zoomOutShortcut)}</DropdownMenu.Shortcut>
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={handleFitTimeline}>
							<Icon icon="Maximize" class="mr-2 size-4" />
							{fitTimelineLabel || t('fitTimelineToWindow')}
							<DropdownMenu.Shortcut>{formatShortcut(fitTimelineShortcut)}</DropdownMenu.Shortcut>
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={handleZoomReset}>
							<Icon icon="Maximize2" class="mr-2 size-4" />
							{t('fitToScreen')}
							<DropdownMenu.Shortcut>{formatShortcut(fitToScreenShortcut)}</DropdownMenu.Shortcut>
						</DropdownMenu.Item>
						<DropdownMenu.Item
							onSelect={() => {
								sound.expand();
								onToggleSidebar();
							}}
						>
							<Icon icon="PanelLeftClose" class="mr-2 size-4" />
							{t('toggleSidebar2')}
							<DropdownMenu.Shortcut>{formatShortcut(sidebarShortcut)}</DropdownMenu.Shortcut>
						</DropdownMenu.Item>
					</DropdownMenu.Group>
					<DropdownMenu.Separator />
					<DropdownMenu.Group>
						<DropdownMenu.Label>{t('captureCurrentFrame')}</DropdownMenu.Label>
						<DropdownMenu.Item
							disabled={isCapturingFrame || isExporting}
							onSelect={() => onAddFrameToMediaBin()}
						>
							<Icon icon="ImagePlus" class="mr-2 size-4" />
							{t('addFrameToMediaBin')}
						</DropdownMenu.Item>
						<DropdownMenu.Separator />
						<DropdownMenu.Item
							disabled={isCapturingFrame || isExporting}
							onSelect={() => onCaptureFrame('png')}
						>
							<Icon icon="FileImage" class="mr-2 size-4" />
							{t('png')}
						</DropdownMenu.Item>
						<DropdownMenu.Item
							disabled={isCapturingFrame || isExporting}
							onSelect={() => onCaptureFrame('jpeg')}
						>
							<Icon icon="FileImage" class="mr-2 size-4" />
							{t('jpg')}
						</DropdownMenu.Item>
						{#if exportResolution}
							<div class="px-2 pt-1 pb-0.5 text-xs text-muted-foreground tabular-nums">
								{exportResolution.width}x{exportResolution.height} at playhead
							</div>
						{/if}
					</DropdownMenu.Group>
					<DropdownMenu.Separator />
					<DropdownMenu.Group class="sm:hidden">
						<DropdownMenu.Item
							onSelect={() => {
								sound.select();
								onReplayTour();
							}}
						>
							<Icon icon="Compass" class="mr-2 size-4" />
							{t('replayTour')}
						</DropdownMenu.Item>
						<DropdownMenu.Item
							onSelect={() => {
								sound.select();
								onShowShortcuts();
							}}
						>
							<Icon icon="Keyboard" class="mr-2 size-4" />
							{t('keyboardShortcuts2')}
						</DropdownMenu.Item>
						<DropdownMenu.Item
							onSelect={() => {
								sound.select();
								window.location.href = resolve('/guide');
							}}
						>
							<Icon icon="BookOpen" class="mr-2 size-4" />
							{t('homeReadGuide')}
						</DropdownMenu.Item>
						{#if lastProjectName}
							<DropdownMenu.Label class="truncate text-xs text-muted-foreground">
								{t('lastProjectX', { name: lastProjectName })}
							</DropdownMenu.Label>
						{/if}
					</DropdownMenu.Group>
				</DropdownMenu.Content>
			</DropdownMenu.Root>

			<!-- project settings (frame rate + resolution) -->
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class="shrink-0 text-muted-foreground hover:text-foreground max-sm:hidden"
							onclick={onOpenProjectSettings}
							aria-label={t('projectSettings')}
						>
							<Icon icon="Settings" class="size-4" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content side="bottom" sideOffset={6}>
					{t('projectSettingsFrameRateResolution')} · {frameRate} fps
				</Tooltip.Content>
			</Tooltip.Root>

			<!-- install prompt: only while the browser offers one and the app is not installed -->
			{#if pwa.installable && !pwa.installed}
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								onclick={() => void pwa.install()}
								class="max-sm:hidden text-muted-foreground hover:text-foreground"
								aria-label={t('installViko')}
							>
								<Icon icon="Download" class="size-4" />
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content side="bottom" sideOffset={6}>
						{t('installVikoAndEditOffline')}
					</Tooltip.Content>
				</Tooltip.Root>
			{/if}

			<!-- export: primary action + export settings menu -->
			<div class="flex shrink-0 items-center">
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="default"
								size="sm"
								onclick={() => {
									sound.start();
									onExport();
								}}
								class="shrink-0 gap-1.5 rounded-r-none px-2 text-xs font-medium sm:px-2.5"
								aria-label={isExporting ? `${exportPercent}%` : t('export')}
							>
								{#if isExporting}
									<Icon icon="Loader2" class="size-4 animate-spin" />
								{:else}
									<Icon icon="Share2" class="size-4" />
								{/if}
								<span class="hidden sm:inline">
									{#if isExporting}
										<span class="tabular-nums">{exportPercent}%</span>
									{:else}
										{t('export')}
									{/if}
								</span>
								{#if isExporting}
									<span
										class="text-xs font-normal text-primary-foreground/80 tabular-nums max-lg:hidden"
									>
										{#if exportQueueCount > 0}{t('xWaitingCount', { count: exportQueueCount })}{/if}
									</span>
								{/if}
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content side="bottom" sideOffset={6}>
						{#if isExporting}
							{t('xExported', { percent: exportPercent })}{#if exportEtaSeconds !== null && exportEtaSeconds > 0}
								· {t('xAboutSLeft', { seconds: Math.ceil(exportEtaSeconds) })}{/if} ({formatShortcut(exportShortcut)})
						{:else}
							{isSaved ? t('export') : t('saveTheProjectThenExport')} ({formatShortcut(exportShortcut)})
						{/if}
					</Tooltip.Content>
				</Tooltip.Root>

				<DropdownMenu.Root>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="default"
								size="sm"
								class="shrink-0 rounded-l-none border-l border-primary-foreground/25 px-1.5"
								aria-label={t('exportPresets')}
							>
								<Icon icon="ChevronDown" class="size-3.5" />
							</Button>
						{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content align="end" sideOffset={8} class="min-w-56">
						<DropdownMenu.Group>
							<DropdownMenu.Label>{t('exportPresets2')}</DropdownMenu.Label>
							{#each EXPORT_PRESETS as preset (preset.id)}
								<DropdownMenu.Item
									onSelect={() => {
										sound.select();
										onExportPresetChange(preset.id);
									}}
								>
									<span class="flex-1">{preset.label}</span>
									<span class="ml-3 text-xs text-muted-foreground tabular-nums">
										{preset.width}×{preset.height}
									</span>
									{#if exportPresetId === preset.id}
										<Icon icon="Check" class="ml-2 size-3.5" />
									{/if}
								</DropdownMenu.Item>
							{/each}
							<DropdownMenu.Item
								onSelect={() => {
									sound.select();
									onExportPresetChange('custom');
								}}
							>
								<span class="flex-1">{t('custom')}</span>
								{#if !exportPresetId}
									<Icon icon="Check" class="ml-2 size-3.5" />
								{/if}
							</DropdownMenu.Item>
						</DropdownMenu.Group>
						<DropdownMenu.Separator />
						<DropdownMenu.Group>
							<DropdownMenu.Label>{t('resolution')}</DropdownMenu.Label>
							{#each exportQualities as quality (quality.id)}
								<DropdownMenu.Item
									onSelect={() => {
										sound.select();
										onExportQualityChange(quality.id);
									}}
								>
									<span class="flex-1">{quality.label}</span>
									{#if exportQuality.id === quality.id}
										<Icon icon="Check" class="ml-2 size-3.5" />
									{/if}
								</DropdownMenu.Item>
							{/each}
						</DropdownMenu.Group>
						<DropdownMenu.Separator />
						<DropdownMenu.Group>
							<DropdownMenu.Label class="truncate text-xs text-muted-foreground">
								{exportPresetLabel ?? exportQuality.label}
								{#if exportResolution}
									· {exportResolution.width}x{exportResolution.height}
								{/if}
							</DropdownMenu.Label>
							<DropdownMenu.Item
								onSelect={() => {
									sound.select();
									onOpenExportSettings();
								}}
							>
								<Icon icon="Settings" class="mr-2 size-4" />
								<span class="flex-1">{t('exportQueueAndPresets2')}</span>
							</DropdownMenu.Item>
						</DropdownMenu.Group>
					</DropdownMenu.Content>
				</DropdownMenu.Root>
			</div>

			{#if isExporting}
				<Button
					variant="outline"
					size="sm"
					class="shrink-0 gap-1.5 text-xs font-medium"
					onclick={() => onCancelExport()}
					aria-label={t('cancelExport')}
					data-cancel-export
				>
					<Icon icon="Square" class="size-3.5" />
					<span class="hidden sm:inline">{t('cancel')}</span>
				</Button>
			{/if}
		</div>
	</header>
</Tooltip.Provider>
