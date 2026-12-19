<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import { Button } from '$lib/components/ui/button';
	import { resolve } from '$app/paths';
	import { Badge } from '$lib/components/ui/badge';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import * as Tooltip from '$lib/components/ui/tooltip';
	import * as Popover from '$lib/components/ui/popover';
	import { EXPORT_PRESETS, type ExportQuality, type ExportResolution } from '$lib/export';
	import { cn } from '$lib/utils';
	import { pwa } from '$lib/pwa.svelte';
	import { audioEngine } from '$lib/audio/engine';
	import { gainToDb, roundDb } from '$lib/editor/timeline';
	import { sound } from '$lib/sound';
	import {
		useShortcuts,
		formatShortcut,
		type ShortcutBinding,
		type ShortcutSpec
	} from '$lib/shortcuts';
	import { t, i18n, setLocale } from '$lib/i18n/index.svelte';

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
		onNewProject?: () => void;
		onOpenProject?: () => void;
		onSave?: () => void;
		onSaveAs?: () => void;
		onAutoSaveToggle?: (enabled: boolean) => void;
		onShowVersionHistory?: () => void;
		onShowShortcuts?: () => void;
		onReplayTour?: () => void;
		lastProjectName?: string | null;
		onProjectNameChange?: (name: string) => void;
		onUndo?: () => void;
		onRedo?: () => void;
		onZoomIn?: (e: Event) => void;
		onZoomOut?: (e: Event) => void;
		onZoomReset?: (e: Event) => void;
		onToggleSidebar?: () => void;
		masterVolume?: number;
		onMasterVolume?: (volume: number) => void;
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
		onNewProject = () => {},
		onOpenProject = () => {},
		onSave = () => {},
		onSaveAs = () => {},
		onAutoSaveToggle = () => {},
		onShowVersionHistory = () => {},
		onShowShortcuts = () => {},
		onReplayTour = () => {},
		lastProjectName = null,
		onProjectNameChange = () => {},
		onUndo = () => {},
		onRedo = () => {},
		onZoomIn = () => {},
		onZoomOut = () => {},
		onZoomReset = () => {},
		onToggleSidebar = () => {},
		masterVolume = 1,
		onMasterVolume = () => {}
	}: Props = $props();

	let isEditingName = $state(false);
	let editValue = $state('');
	let nameInput = $state<HTMLInputElement | null>(null);
	let openMenu = $state<string | null>(null);

	let masterLevel = $state(0);
	let masterDbLabel = $derived(
		masterVolume <= 0 ? '-\u221e dB' : `${roundDb(gainToDb(masterVolume)) > 0 ? '+' : ''}${roundDb(gainToDb(masterVolume)).toFixed(0)} dB`
	);

	$effect(() => {
		let frame = 0;
		const tick = () => {
			frame = requestAnimationFrame(tick);
			const levels = audioEngine.getMasterLevels();
			masterLevel = levels ? Math.max(levels.left, levels.right) : 0;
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

	const sidebarShortcut: ShortcutBinding = {
		key: 'b',
		ctrlOrMeta: true,
		description: 'Toggle Sidebar',
		onKeyDown: () => {
			sound.expand();
			onToggleSidebar();
		}
	};

	const newProjectShortcut: ShortcutSpec = { key: 'n', ctrlOrMeta: true };
	const openProjectShortcut: ShortcutSpec = { key: 'o', ctrlOrMeta: true };
	const saveAsShortcut: ShortcutSpec = { key: 's', ctrlOrMeta: true, shift: true };
	const saveShortcut: ShortcutSpec = { key: 's', ctrlOrMeta: true };
	const exportShortcut: ShortcutSpec = { key: 'e', ctrlOrMeta: true };
	const undoShortcut: ShortcutSpec = { key: 'z', ctrlOrMeta: true };
	const redoShortcut: ShortcutSpec = { key: 'z', ctrlOrMeta: true, shift: true };
	const zoomInShortcut: ShortcutSpec = { key: '+', ctrlOrMeta: true };
	const zoomOutShortcut: ShortcutSpec = { key: '-', ctrlOrMeta: true };
	const fitToScreenShortcut: ShortcutSpec = { key: '0', ctrlOrMeta: true };
	const shortcutsDialogShortcut: ShortcutSpec = { key: '/', ctrlOrMeta: true };

	const shortcuts: ShortcutBinding[] = [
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
	];

	function handleMenuOpenChange(menu: string, open: boolean) {
		if (open) {
			openMenu = menu;
		} else if (openMenu === menu) {
			openMenu = null;
		}
	}

	function handleMenuTriggerHover(menu: string) {
		if (openMenu !== null && openMenu !== menu) {
			openMenu = menu;
		}
	}

	function isMenuTrigger(target: EventTarget | null): boolean {
		if (!target || !(target instanceof Element)) return false;
		return target.closest('[data-menu-trigger]') !== null;
	}

	function handleContentInteractOutside(e: Event) {
		if (isMenuTrigger(e.target)) {
			e.preventDefault();
		}
	}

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
		class="flex h-9 items-center gap-1.5 overflow-hidden border-b border-border bg-background px-2 select-none max-md:h-auto max-md:flex-wrap max-md:gap-y-1 max-md:py-1 sm:gap-2 sm:px-2.5"
	>
		<!-- left: brand + sidebar toggle + menus -->
		<div class="flex shrink-0 items-center gap-1.5">
			<a href={resolve('/')} class="flex shrink-0 items-center gap-2 text-foreground">
				<span class="flex size-6 shrink-0 items-center justify-center rounded-md bg-[#111827]" aria-hidden="true">
					<img src="/assets/logos/logo-mark.png" alt="" class="size-3.5 object-contain" draggable="false" />
				</span>
				<span class="hidden text-base font-medium tracking-tight sm:inline">{t('viko')}</span>
				<Badge
					variant="outline"
					class="ml-1.5 hidden h-5 rounded-lg border-border bg-[#E9EBEF] px-1.5 text-xs font-medium tracking-wide text-[#6B7280] sm:inline-flex"
					>{t('beta')}</Badge
				>
			</a>

			<div class="h-4 w-px shrink-0 bg-border"></div>

			<!-- phones: every desk menu collapses into one list -->
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="xs"
							class="shrink-0 gap-1.5 px-2 text-muted-foreground hover:text-foreground md:hidden"
							aria-label={t('menu')}
						>
							<Icon icon="Menu" class="size-4" />
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="start" class="min-w-56">
					<DropdownMenu.Group>
						<DropdownMenu.Item onSelect={() => { sound.select(); onNewProject(); }}>
							<Icon icon="FileVideo" class="mr-2 size-4" />
							{t('newProject')}
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => { sound.select(); onOpenProject(); }}>
							<Icon icon="FolderOpen" class="mr-2 size-4" />
							{t('openProject')}
						</DropdownMenu.Item>
						<DropdownMenu.Item disabled={isSaved || isSaving} onSelect={() => { sound.select(); onSave(); }}>
							<Icon icon="Save" class="mr-2 size-4" />
							{t('save')}
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => { sound.select(); onSaveAs(); }}>
							<Icon icon="Download" class="mr-2 size-4" />
							{t('saveAs')}
						</DropdownMenu.Item>
					</DropdownMenu.Group>
					<DropdownMenu.Separator />
					<DropdownMenu.Group>
						<DropdownMenu.Item disabled={!canUndo} onSelect={() => { sound.undo(); onUndo(); }}>
							<Icon icon="Undo2" class="mr-2 size-4" />
							{t('undo')}
						</DropdownMenu.Item>
						<DropdownMenu.Item disabled={!canRedo} onSelect={() => { sound.redo(); onRedo(); }}>
							<Icon icon="Redo2" class="mr-2 size-4" />
							{t('redo')}
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => { sound.select(); handleZoomIn(); }}>
							<Icon icon="ZoomIn" class="mr-2 size-4" />
							{t('zoomIn')}
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => { sound.select(); handleZoomOut(); }}>
							<Icon icon="ZoomOut" class="mr-2 size-4" />
							{t('zoomOut')}
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => { sound.select(); handleZoomReset(); }}>
							<Icon icon="Maximize2" class="mr-2 size-4" />
							{t('fitToWindow')}
						</DropdownMenu.Item>
					</DropdownMenu.Group>
					<DropdownMenu.Separator />
					<DropdownMenu.Label class="text-xs text-muted-foreground">
						{t('language')}
					</DropdownMenu.Label>
					{#each i18n.languages as language (language.id)}
						<DropdownMenu.Item data-locale={language.id} onSelect={() => { sound.select(); setLocale(language.id); }}>
							<span class={i18n.locale === language.id ? 'text-foreground' : 'text-muted-foreground'}>
								{language.label}
							</span>
						</DropdownMenu.Item>
					{/each}
					<DropdownMenu.Separator />
					<DropdownMenu.Group>
						<DropdownMenu.Item onSelect={() => { sound.select(); onReplayTour(); }}>
							<Icon icon="Compass" class="mr-2 size-4" />
							{t('replayTour')}
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => { sound.select(); onShowShortcuts(); }}>
							<Icon icon="Keyboard" class="mr-2 size-4" />
							{t('keyboardShortcuts2')}
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => { sound.select(); window.location.href = resolve('/guide'); }}>
							<Icon icon="BookOpen" class="mr-2 size-4" />
							{t('homeReadGuide')}
						</DropdownMenu.Item>
					</DropdownMenu.Group>
				</DropdownMenu.Content>
			</DropdownMenu.Root>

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

			<div class="hidden shrink-0 items-center gap-0.5 md:flex">
				<DropdownMenu.Root
					open={openMenu === 'file'}
					onOpenChange={(open) => handleMenuOpenChange('file', open)}
				>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="xs"
								class={cn(
									'shrink-0 px-2.5 text-muted-foreground hover:text-foreground',
									openMenu === 'file' && 'bg-secondary text-foreground'
								)}
								data-menu-trigger
								onpointermove={() => handleMenuTriggerHover('file')}
							>
								{t('file')}
							</Button>
						{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content class="min-w-56" onInteractOutside={handleContentInteractOutside}>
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
						</DropdownMenu.Group>
						<DropdownMenu.Separator />
						<DropdownMenu.Group>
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
							<DropdownMenu.Separator />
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
						<DropdownMenu.Item
							onSelect={() => {
								sound.select();
								onShowVersionHistory();
							}}
						>
							<Icon icon="History" class="mr-2 size-4" />
							{t('versionHistory')}
						</DropdownMenu.Item>
						<DropdownMenu.Separator />
						<DropdownMenu.Item
							disabled={!isSaved}
							onSelect={() => {
								sound.start();
								onExport();
							}}
						>
							<Icon icon="Download" class="mr-2 size-4" />
							{t('exportProject')}
							<DropdownMenu.Shortcut>{formatShortcut(exportShortcut)}</DropdownMenu.Shortcut>
						</DropdownMenu.Item>
					</DropdownMenu.Content>
				</DropdownMenu.Root>

				<DropdownMenu.Root
					open={openMenu === 'edit'}
					onOpenChange={(open) => handleMenuOpenChange('edit', open)}
				>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="xs"
								class={cn(
									'shrink-0 px-2.5 text-muted-foreground hover:text-foreground',
									openMenu === 'edit' && 'bg-secondary text-foreground'
								)}
								data-menu-trigger
								onpointermove={() => handleMenuTriggerHover('edit')}
							>
								{t('edit')}
							</Button>
						{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content class="min-w-56" onInteractOutside={handleContentInteractOutside}>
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
						<DropdownMenu.Separator />
						<DropdownMenu.Item
							onSelect={() => {
								sound.select();
								onShowShortcuts();
							}}
						>
							<Icon icon="Keyboard" class="mr-2 size-4" />
							{t('keyboardShortcuts')}
							<DropdownMenu.Shortcut
								>{formatShortcut(shortcutsDialogShortcut)}</DropdownMenu.Shortcut
							>
						</DropdownMenu.Item>
					</DropdownMenu.Content>
				</DropdownMenu.Root>

				<DropdownMenu.Root
					open={openMenu === 'view'}
					onOpenChange={(open) => handleMenuOpenChange('view', open)}
				>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="xs"
								class={cn(
									'shrink-0 px-2.5 text-muted-foreground hover:text-foreground',
									openMenu === 'view' && 'bg-secondary text-foreground'
								)}
								data-menu-trigger
								onpointermove={() => handleMenuTriggerHover('view')}
							>
								{t('view')}
							</Button>
						{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content class="min-w-56" onInteractOutside={handleContentInteractOutside}>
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
						<DropdownMenu.Item onSelect={handleZoomReset}>
							<Icon icon="Maximize2" class="mr-2 size-4" />
							{t('fitToScreen')}
							<DropdownMenu.Shortcut>{formatShortcut(fitToScreenShortcut)}</DropdownMenu.Shortcut>
						</DropdownMenu.Item>
						<DropdownMenu.Separator />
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
					</DropdownMenu.Content>
				</DropdownMenu.Root>

				<!-- language (English / Türkçe) -->
				<DropdownMenu.Root>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="xs"
								class="shrink-0 gap-1.5 px-2 text-muted-foreground hover:text-foreground"
								aria-label={t('language')}
							>
								<Icon icon="Languages" class="size-3.5" />
								<span class="hidden text-xs font-medium sm:inline">{i18n.locale}</span>
							</Button>
						{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content align="end" class="min-w-36">
						<DropdownMenu.Label class="text-xs text-muted-foreground"
							>{t('language')}</DropdownMenu.Label
						>
						{#each i18n.languages as language (language.id)}
							<DropdownMenu.Item
								data-locale={language.id}
								onSelect={() => {
									sound.select();
									setLocale(language.id);
								}}
							>
								<span class={i18n.locale === language.id ? 'text-foreground' : 'text-muted-foreground'}>
									{language.label}
								</span>
							</DropdownMenu.Item>
						{/each}
					</DropdownMenu.Content>
				</DropdownMenu.Root>

				<DropdownMenu.Root
					open={openMenu === 'help'}
					onOpenChange={(open) => handleMenuOpenChange('help', open)}
				>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="xs"
								class={cn(
									'shrink-0 px-2.5 text-muted-foreground hover:text-foreground',
									openMenu === 'help' && 'bg-secondary text-foreground'
								)}
								data-menu-trigger
								onpointermove={() => handleMenuTriggerHover('help')}
							>
								{t('help')}
							</Button>
						{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content class="min-w-56" onInteractOutside={handleContentInteractOutside}>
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
							<DropdownMenu.Shortcut
								>{formatShortcut(shortcutsDialogShortcut)}</DropdownMenu.Shortcut
							>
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
							<DropdownMenu.Label class="truncate text-xs text-muted-foreground"
																>{t('lastProjectX', { name: lastProjectName })}</DropdownMenu.Label
							>
						{/if}
					</DropdownMenu.Content>
				</DropdownMenu.Root>
			</div>
		</div>

		<!-- center: project name -->
		<div class="mx-1 flex min-w-0 flex-1 items-center justify-center overflow-hidden max-md:order-last max-md:basis-full sm:mx-2 lg:mx-1">
			{#if isEditingName}
				<input
					bind:this={nameInput}
					bind:value={editValue}
					onblur={finishEditingName}
					onkeydown={handleNameKeydown}
					class="h-7 w-full max-w-56 rounded-lg border border-ring bg-muted px-3 text-center text-xs font-medium text-foreground outline-none"
				/>
			{:else}
				<button
					onclick={startEditingName}
					class="group flex min-w-0 max-w-full items-center gap-2 rounded-lg bg-background/60 px-2 py-1.5 transition-colors hover:bg-muted sm:px-3"
				>
					<span class="truncate text-xs font-medium text-foreground">{projectName}</span>
					<span
						class={cn(
							'size-1.5 rounded-full transition-colors',
							isSaving ? 'bg-amber-400' : isSaved ? 'bg-emerald-400' : 'bg-muted-foreground'
						)}
						title={isSaving ? t('saving') : isSaved ? t('saved') : t('unsaved')}
					></span>
				</button>
			{/if}
		</div>

		<!-- right: undo/redo, zoom, save, export -->
		<div class="flex shrink-0 items-center gap-0.5 sm:gap-1">
			<!-- master volume + level meter -->
			<div
				data-master-audio
				class="hidden shrink-0 items-center gap-1.5 rounded-lg bg-background/60 px-1 py-0.5 lg:flex lg:gap-2 lg:px-1.5"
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
					class="hidden w-11 shrink-0 text-right text-xs font-medium tabular-nums text-muted-foreground xl:inline"
					data-master-volume-db>{masterDbLabel}</span
				>
				<div
					class="flex h-3.5 w-1.5 shrink-0 items-end overflow-hidden rounded-sm bg-muted"
					title={t('masterLevel')}
					aria-hidden="true"
				>
					<span
						data-master-meter
						class="w-full bg-foreground transition-[height] duration-75"
						style={`height:${Math.max(0, Math.min(100, Math.round(masterLevel * 100)))}%`}
					></span>
				</div>
			</div>

			<div class="hidden h-4 w-px shrink-0 bg-border lg:block"></div>

			<!-- undo/redo group -->
			<div class="hidden items-center gap-0.5 rounded-lg bg-background/60 p-0.5 lg:flex">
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
						Undo ({formatShortcut(undoShortcut)})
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
					Redo ({formatShortcut(redoShortcut)})
				</Tooltip.Content>
			</Tooltip.Root>
			</div>

			<div class="hidden h-4 w-px shrink-0 bg-border lg:block"></div>

			<!-- zoom popover -->
			<Popover.Root>
				<Popover.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="xs"
							class="hidden min-w-12 justify-center text-xs text-muted-foreground tabular-nums hover:text-foreground lg:inline-flex"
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
					<Button variant="ghost" size="xs" class="mt-2 w-full text-xs" onclick={handleZoomReset}>
						{t('fitToScreen')}
					</Button>
				</Popover.Content>
			</Popover.Root>

			<div class="h-4 w-px shrink-0 bg-border"></div>

			<!-- save -->
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-xs"
							class="text-muted-foreground hover:text-foreground max-md:hidden"
							disabled={isSaving || isSaved}
							onclick={() => {
								sound.success();
								onSave();
							}}
							aria-label={saveButtonLabel}
						>
							{#if isSaving}
								<Icon icon="Loader2" class="size-4 animate-spin" />
							{:else}
								<Icon icon="Cloud" class="size-4" />
							{/if}
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content side="bottom" sideOffset={6}>
					{saveButtonLabel} ({formatShortcut(saveShortcut)})
				</Tooltip.Content>
			</Tooltip.Root>

			{#if autoSaveEnabled && !isSaving}
				<span class="hidden text-xs text-muted-foreground tabular-nums sm:inline">{t('auto')}</span>
			{/if}

			<!-- project settings (frame rate + resolution) -->
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="xs"
							class="shrink-0 gap-1 px-2.5 text-muted-foreground hover:text-foreground"
							onclick={onOpenProjectSettings}
						>
							<Icon icon="Settings" class="size-3.5" />
							<span class="hidden tabular-nums sm:inline">{frameRate} fps</span>
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{t('projectSettingsFrameRateResolution')}</Tooltip.Content>
			</Tooltip.Root>

			<!-- export quality selector -->
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="xs"
							class="shrink-0 gap-1 px-2.5 text-muted-foreground hover:text-foreground"
							aria-label={t('exportPresets')}
						>
							<Icon icon="Download" class="size-3.5 md:hidden" />
							<span class="hidden tabular-nums md:inline lg:hidden xl:inline">
								{exportPresetLabel ?? exportQuality.label}
								{#if exportResolution}
									<span class="ml-1 hidden text-muted-foreground lg:inline">
										· {exportResolution.width}x{exportResolution.height}
									</span>
								{/if}
							</span>
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" sideOffset={8}>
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
						<DropdownMenu.Item
							onSelect={() => {
								sound.select();
								onOpenExportSettings();
							}}
						>
							<span class="flex-1">{t('exportQueueAndPresets2')}</span>
						</DropdownMenu.Item>
					</DropdownMenu.Group>
				</DropdownMenu.Content>
			</DropdownMenu.Root>

			<!-- install prompt: only while the browser offers one and the app is not installed -->
			{#if pwa.installable && !pwa.installed}
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="sm"
								onclick={() => void pwa.install()}
								class="shrink-0 gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
								aria-label={t('installViko')}
								data-install-button
							>
								<Icon icon="Download" class="size-4" />
								<span class="hidden lg:inline">{t('install')}</span>
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content side="bottom" sideOffset={6}>
						{t('installVikoAndEditOffline')}
					</Tooltip.Content>
				</Tooltip.Root>
			{/if}

			<!-- export button -->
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
							class="shrink-0 gap-1.5 px-2 text-xs font-medium sm:px-2.5"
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
								<span class="text-xs font-normal text-primary-foreground/80 tabular-nums max-lg:hidden">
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

			<!-- capture frame button -->
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="outline"
							size="sm"
							disabled={isCapturingFrame || isExporting}
							class="gap-1.5 text-xs font-medium max-xl:hidden"
						>
							{#if isCapturingFrame}
								<Icon icon="Loader2" class="size-4 animate-spin" />
							{:else}
								<Icon icon="Camera" class="size-4" />
							{/if}
							<span class="hidden sm:inline">{t('frame')}</span>
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" sideOffset={8}>
					<DropdownMenu.Group>
						<DropdownMenu.Label>{t('captureCurrentFrame')}</DropdownMenu.Label>
						<DropdownMenu.Item onSelect={() => onCaptureFrame('png')}>
							<Icon icon="FileImage" class="mr-2 size-4" />
							{t('png')}
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => onCaptureFrame('jpeg')}>
							<Icon icon="FileImage" class="mr-2 size-4" />
							{t('jpg')}
						</DropdownMenu.Item>
						{#if exportResolution}
							<div class="px-2 pt-1 pb-0.5 text-xs text-muted-foreground tabular-nums">
								{exportResolution.width}x{exportResolution.height} at playhead
							</div>
						{/if}
					</DropdownMenu.Group>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		</div>
	</header>
</Tooltip.Provider>
