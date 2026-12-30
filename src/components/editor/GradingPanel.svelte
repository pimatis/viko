<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Select from '$lib/components/ui/select';
	import * as Switch from '$lib/components/ui/switch';
	import {
		IDENTITY_CURVE,
		LUT_PRESETS,
		clampFinishValue,
		clampGradeIntensity,
		clampWheelHue,
		clampWheelSaturation,
		clampWheelStrength,
		clampSecondaryHue,
		clampSecondaryRange,
		clampSecondaryPercent,
		cloneColorGrade,
		DEFAULT_COLOR_GRADE,
		DEFAULT_HDR_TONE_MAP,
		getLutPreset,
		isNeutralGrade,
		listCubeLuts,
		registerCubeLut,
		removeCubeLut,
		getCubeLut,
		type ColorCurvePoint,
		type ColorGrade,
		type ColorWheel as ColorWheelGrade,
		type CubeLut,
		type CurveChannel,
		type FinishFilters,
		type HdrToneMapMode,
		type SecondaryCorrection,
		type SecondaryPowerWindow
	} from '$lib/grading';
	import { sound } from '$lib/sound';
	import { cn } from '$lib/utils';
	import ColorWheel from './ColorWheel.svelte';
	import CurveEditor from './CurveEditor.svelte';
	import { t, type MessageKey } from '$lib/i18n/index.svelte';

	type Props = {
		grade?: ColorGrade;
		onGradeChange: (
			updater: (grade: ColorGrade) => ColorGrade,
			historyLabel?: MessageKey
		) => void;
		allowLut?: boolean;
		matchSources?: { id: string; name: string }[];
		onMatchColor?: (sourceClipId: string) => void;
		onAutoLevels?: () => void;
		autoLeveling?: boolean;
		onLutPreview?: (lutId: string | null, canvas: HTMLCanvasElement) => void;
		matching?: boolean;
	};

	let {
		grade,
		onGradeChange,
		allowLut = true,
		matchSources = [],
		onMatchColor,
		onAutoLevels,
		autoLeveling = false,
		onLutPreview,
		matching = false
	}: Props = $props();

	type GradingTab = 'wheels' | 'curves' | 'lut' | 'secondary' | 'finish';
	type WheelKey = 'master' | 'shadows' | 'midtones' | 'highlights';

	let activeTab = $state<GradingTab>('wheels');
	let activeCurveChannel = $state<CurveChannel>('master');
	let matchSourceId = $state('');
	let lutFileInput = $state<HTMLInputElement | null>(null);
	let hueStripCanvas = $state<HTMLCanvasElement | null>(null);
	let customLuts = $state<CubeLut[]>(listCubeLuts());

	const currentGrade = $derived(grade ?? cloneColorGrade(DEFAULT_COLOR_GRADE));
	const hdrToneMap = $derived(currentGrade.hdrToneMap ?? DEFAULT_HDR_TONE_MAP);
	const isReset = $derived(grade ? isNeutralGrade(grade) : true);
	const selectedMatchSource = $derived(
		matchSources.find((source) => source.id === matchSourceId) ?? null
	);

	$effect(() => {
		if (matchSources.length === 0) {
			if (matchSourceId !== '') matchSourceId = '';
			return;
		}
		if (!matchSources.some((source) => source.id === matchSourceId)) {
			matchSourceId = matchSources[0].id;
		}
	});

	const tabs = $derived.by((): { id: GradingTab; label: MessageKey }[] => {
		const allTabs: { id: GradingTab; label: MessageKey }[] = [
			{ id: 'wheels', label: 'wheels' },
			{ id: 'curves', label: 'curves' },
			{ id: 'lut', label: 'lut' },
			{ id: 'secondary', label: 'secondary' },
			{ id: 'finish', label: 'finish' }
		];
		return allowLut ? allTabs : allTabs.filter((tab) => tab.id !== 'lut' && tab.id !== 'secondary');
	});

	$effect(() => {
		if (!tabs.some((tab) => tab.id === activeTab)) activeTab = tabs[0].id;
	});

	const wheelRows: { key: WheelKey; label: MessageKey }[] = [
		{ key: 'master', label: 'master' },
		{ key: 'shadows', label: 'shadows' },
		{ key: 'midtones', label: 'midtones' },
		{ key: 'highlights', label: 'highlights' }
	];

	const curveChannels: { key: CurveChannel; label: MessageKey; color: string }[] = [
		{ key: 'master', label: 'master', color: '#ffffff' },
		{ key: 'red', label: 'red', color: '#f87171' },
		{ key: 'green', label: 'green', color: '#4ade80' },
		{ key: 'blue', label: 'blue', color: '#60a5fa' }
	];

	const activeChannel = $derived(
		curveChannels.find((channel) => channel.key === activeCurveChannel) ?? curveChannels[0]
	);
	const activeChannelPoints = $derived(currentGrade.curves[activeCurveChannel]);

	const secondary = $derived(currentGrade.secondary);
	const windowType = $derived(secondary.window.type);

	function updateWheel(wheelKey: WheelKey, field: keyof ColorWheelGrade, value: number) {
		onGradeChange((current) => {
			const wheel = { ...current[wheelKey] };
			if (field === 'hue') wheel.hue = clampWheelHue(value);
			if (field === 'saturation') wheel.saturation = clampWheelSaturation(value);
			if (field === 'strength') wheel.strength = clampWheelStrength(value);
			return { ...current, [wheelKey]: wheel };
		});
	}

	function handleWheelHueChange(wheelKey: WheelKey, value: number) {
		updateWheel(wheelKey, 'hue', value);
	}

	function handleSaturationChange(wheelKey: WheelKey, event: Event) {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		updateWheel(wheelKey, 'saturation', value);
	}

	function handleStrengthChange(wheelKey: WheelKey, event: Event) {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		updateWheel(wheelKey, 'strength', value);
	}

	function handleIntensityChange(event: Event) {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		onGradeChange((current) => ({ ...current, intensity: clampGradeIntensity(value) }));
	}

	function toggleHdrToneMap(enabled: boolean) {
		if (enabled) sound.toggleOn();
		if (!enabled) sound.toggleOff();
		onGradeChange(
			(current) => ({
				...current,
				hdrToneMap: { ...(current.hdrToneMap ?? DEFAULT_HDR_TONE_MAP), enabled }
			}),
			'historyHdrToneMap'
		);
	}

	function handleHdrToneMapModeChange(value: string) {
		if (value !== 'hlg' && value !== 'pq') return;
		sound.select();
		onGradeChange(
			(current) => ({
				...current,
				hdrToneMap: {
					...(current.hdrToneMap ?? DEFAULT_HDR_TONE_MAP),
					mode: value as HdrToneMapMode
				}
			}),
			'historyHdrToneMap'
		);
	}

	// ----- finish filters (vignette / grain / sharpen / denoise) -----

	function handleFinishSlider(field: keyof FinishFilters, event: Event) {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		onGradeChange((current) => ({
			...current,
			finish: { ...current.finish, [field]: clampFinishValue(value) }
		}));
	}

	function handleCurvePointsChange(points: ColorCurvePoint[]) {
		onGradeChange((current) => ({
			...current,
			curves: { ...current.curves, [activeCurveChannel]: points }
		}));
	}

	function resetCurve() {
		sound.select();
		onGradeChange((current) => ({
			...current,
			curves: { ...current.curves, [activeCurveChannel]: [...IDENTITY_CURVE] }
		}));
	}

	// ----- secondary correction -----

	function updateSecondary(updater: (current: SecondaryCorrection) => SecondaryCorrection) {
		onGradeChange((current) => ({
			...current,
			secondary: updater(current.secondary)
		}));
	}

	function handleSecondarySlider(
		field: keyof SecondaryCorrection,
		event: Event,
		clamp: (value: number) => number = (value) => value
	) {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		updateSecondary((current) => ({ ...current, [field]: clamp(value) }));
	}

	function handleWindowChange(
		field: keyof SecondaryPowerWindow,
		event: Event,
		clamp: (value: number) => number = (value) => value
	) {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		updateSecondary((current) => ({
			...current,
			window: { ...current.window, [field]: clamp(value) }
		}));
	}

	function toggleSecondary() {
		const nextEnabled = !secondary.enabled;
		if (nextEnabled) sound.toggleOn();
		if (!nextEnabled) sound.toggleOff();
		updateSecondary((current) => ({ ...current, enabled: nextEnabled }));
	}

	function resetSecondary() {
		sound.select();
		onGradeChange((current) => ({
			...current,
			secondary: {
				...cloneColorGrade(DEFAULT_COLOR_GRADE).secondary,
				enabled: current.secondary?.enabled === true
			}
		}));
	}

	function handleWindowTypeChange(value: string) {
		if (value !== 'full' && value !== 'ellipse' && value !== 'rect') return;
		sound.select();
		updateSecondary((current) => ({
			...current,
			window: { ...current.window, type: value }
		}));
	}

	function drawHueStrip() {
		const canvas = hueStripCanvas;
		if (!canvas) return;
		const context = canvas.getContext('2d');
		if (!context) return;
		const width = canvas.clientWidth;
		const height = canvas.clientHeight;
		if (width <= 0 || height <= 0) return;
		const pixelRatio = Math.min(2, window.devicePixelRatio || 1);
		if (canvas.width !== Math.round(width * pixelRatio))
			canvas.width = Math.round(width * pixelRatio);
		if (canvas.height !== Math.round(height * pixelRatio))
			canvas.height = Math.round(height * pixelRatio);
		context.save();
		context.scale(pixelRatio, pixelRatio);
		const gradient = context.createLinearGradient(0, 0, width, 0);
		gradient.addColorStop(0, 'hsl(0 100% 55%)');
		gradient.addColorStop(0.167, 'hsl(60 100% 55%)');
		gradient.addColorStop(0.333, 'hsl(120 100% 55%)');
		gradient.addColorStop(0.5, 'hsl(180 100% 55%)');
		gradient.addColorStop(0.667, 'hsl(240 100% 55%)');
		gradient.addColorStop(0.833, 'hsl(300 100% 55%)');
		gradient.addColorStop(1, 'hsl(0 100% 55%)');
		context.fillStyle = gradient;
		context.fillRect(0, 0, width, height);

		// dim the area outside the selected hue range
		const centerX = (secondary.hue / 360) * width;
		const halfRange = Math.min(180, secondary.hueRange) / 360;
		context.fillStyle = 'rgba(0, 0, 0, 0.65)';
		const leftEnd = centerX - halfRange * width;
		const rightStart = centerX + halfRange * width;
		if (leftEnd > 0) context.fillRect(0, 0, leftEnd, height);
		if (rightStart < width) context.fillRect(rightStart, 0, width - rightStart, height);

		context.fillStyle = 'rgba(255, 255, 255, 0.9)';
		context.fillRect(centerX - 1, 0, 2, height);
		context.restore();
	}

	$effect(() => {
		drawHueStrip();
	});

	$effect(() => {
		if (!hueStripCanvas) return;
		const resizeObserver = new ResizeObserver(() => drawHueStrip());
		resizeObserver.observe(hueStripCanvas);
		return () => resizeObserver.disconnect();
	});

	// ----- lut selection -----

	function selectLut(lutId: string | null) {
		sound.select();
		if (!lutId) {
			onGradeChange((current) => ({ ...current, lutId: null, customLut: null }));
			return;
		}
		const preset = getLutPreset(lutId);
		if (preset) {
			onGradeChange((current) => ({ ...current, lutId, customLut: null }));
			return;
		}
		const custom = getCubeLut(lutId);
		if (custom) {
			onGradeChange((current) => ({
				...current,
				lutId: null,
				customLut: { id: custom.id, name: custom.name, source: custom.source }
			}));
		}
	}

	async function handleLutFile(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		try {
			const text = await file.text();
			if (text.length > 400_000) {
				sound.error();
				return;
			}
			const lut = registerCubeLut(file.name.replace(/\.cube$/i, ''), text);
			customLuts = listCubeLuts();
			sound.complete();
			selectLut(lut.id);
		} catch {
			sound.error();
		} finally {
			input.value = '';
		}
	}

	function handleRemoveCustomLut(lutId: string) {
		sound.delete();
		removeCubeLut(lutId);
		customLuts = listCubeLuts();
		if (currentGrade.customLut?.id === lutId) {
			onGradeChange((current) => ({ ...current, customLut: null }));
		}
	}

	// ----- match color -----

	function handleMatchSourceChange(sourceId: string) {
		matchSourceId = sourceId;
	}

	function handleMatchRun() {
		if (!matchSourceId || matching) return;
		sound.select();
		onMatchColor?.(matchSourceId);
	}

	onMount(() => {
		customLuts = listCubeLuts();
	});

	function resetGrade() {
		sound.select();
		onGradeChange(() => cloneColorGrade(DEFAULT_COLOR_GRADE));
	}
</script>

<section class="space-y-2.5">
	<div class="flex items-center justify-between">
		<span class="text-xs font-medium text-foreground">{t('colorGrading')}</span>
		<div class="flex items-center gap-1.5">
			<button
				class="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
				onclick={resetGrade}
				disabled={isReset}
				title={t('resetColorGrading')}
			>
				<Icon icon="RotateCcw" class="size-2.5" />
				{t('reset')}
			</button>
		</div>
	</div>

	{#if matchSources.length > 0 && onMatchColor}
		<div class="space-y-1" data-color-match>
			<span class="text-[11px] text-muted-foreground">{t('colorMatchReference')}</span>
			<div class="flex items-center gap-1.5">
				<Select.Root type="single" value={matchSourceId} onValueChange={handleMatchSourceChange}>
					<Select.Trigger size="sm" class="min-w-0 flex-1" aria-label={t('colorMatchReference')}>
						<span class="truncate">
							{selectedMatchSource?.name ?? t('colorMatchPickReference')}
						</span>
					</Select.Trigger>
					<Select.Content>
						{#each matchSources as source (source.id)}
							<Select.Item value={source.id} label={source.name} />
						{/each}
					</Select.Content>
				</Select.Root>
				<Button
					variant="outline"
					size="sm"
					class="shrink-0"
					onclick={handleMatchRun}
					disabled={!matchSourceId || matching}
					aria-label={t('matchColorToAnotherClip')}
					data-color-match-run
				>
					{#if matching}
						<Icon icon="Loader2" class="size-3.5 animate-spin" />
					{:else}
						<Icon icon="Wand2" class="size-3.5" />
					{/if}
					{t('matchColor')}
				</Button>
			</div>
			<p class="text-[11px] leading-snug text-muted-foreground">{t('colorMatchHint')}</p>
		</div>
	{/if}

	<div class="flex items-center justify-between gap-2">
		<span class="text-xs text-muted-foreground">{t('intensity')}</span>
		<span class="text-xs text-muted-foreground tabular-nums"
			>{Math.round(currentGrade.intensity)}%</span
		>
	</div>
	<input
		type="range"
		min="0"
		max="100"
		step="1"
		value={currentGrade.intensity}
		oninput={handleIntensityChange}
		class="h-1 w-full cursor-pointer accent-primary"
		aria-label={t('colorGradingIntensity')}
	/>

	<div class="space-y-2 rounded-lg border border-border/70 p-2" data-hdr-tone-map>
		<div class="flex items-center justify-between gap-2">
			<span class="text-xs font-medium text-foreground">{t('hdrToSdrToneMap')}</span>
			<Switch.Root
				size="sm"
				checked={hdrToneMap.enabled}
				onCheckedChange={toggleHdrToneMap}
				aria-label={t('toggleHdrToneMap')}
			/>
		</div>
		{#if hdrToneMap.enabled}
			<div class="space-y-1">
				<span class="text-xs text-muted-foreground">{t('hdrToneMapMode')}</span>
				<Select.Root
					type="single"
					value={hdrToneMap.mode}
					onValueChange={handleHdrToneMapModeChange}
				>
					<Select.Trigger size="sm" class="w-full" aria-label={t('hdrToneMapMode')}>
						<span>
							{hdrToneMap.mode === 'pq' ? t('hdrToneMapPq') : t('hdrToneMapHlg')}
						</span>
					</Select.Trigger>
					<Select.Content>
						<Select.Item value="hlg" label={t('hdrToneMapHlg')} />
						<Select.Item value="pq" label={t('hdrToneMapPq')} />
					</Select.Content>
				</Select.Root>
			</div>
		{/if}
		<p class="text-xs leading-snug text-muted-foreground">{t('hdrToneMapHint')}</p>
	</div>

	<div class="flex rounded-lg bg-muted p-0.5">
		{#each tabs as tab (tab.id)}
			<button
				class={cn(
					'flex-1 rounded-sm px-2 py-1 text-xs font-medium text-muted-foreground transition-colors',
					activeTab === tab.id && 'bg-background text-foreground shadow-sm'
				)}
				onclick={() => {
					sound.select();
					activeTab = tab.id;
				}}
			>
				{t(tab.label)}
			</button>
		{/each}
	</div>

	{#if activeTab === 'wheels'}
		<div class="space-y-2.5">
			{#each wheelRows as row (row.key)}
				<div class="flex items-start gap-2">
					<div class="pt-1">
						<ColorWheel
							hue={currentGrade[row.key].hue}
							onHueChange={(value) => handleWheelHueChange(row.key, value)}
							size={30}
							label={t('xHue', { label: t(row.label) })}
						/>
					</div>
					<div class="min-w-0 flex-1 space-y-1">
						<div class="flex items-center justify-between">
							<span class="text-xs font-medium text-foreground">{t(row.label)}</span>
							<span class="text-xs text-muted-foreground tabular-nums">
								{currentGrade[row.key].hue > 0 ? '+' : ''}{Math.round(currentGrade[row.key].hue)}°
							</span>
						</div>
						<div class="flex items-center gap-2">
							<span class="w-6 shrink-0 text-xs text-muted-foreground">{t('sat')}</span>
							<input
								type="range"
								min="-100"
								max="100"
								step="1"
								value={currentGrade[row.key].saturation}
								oninput={(event) => handleSaturationChange(row.key, event)}
								class="h-1 min-w-0 flex-1 cursor-pointer accent-primary"
								aria-label={t('xSaturation', { label: t(row.label) })}
							/>
							<span class="w-7 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
								{Math.round(currentGrade[row.key].saturation)}
							</span>
						</div>
						<div class="flex items-center gap-2">
							<span class="w-6 shrink-0 text-xs text-muted-foreground">{t('mix')}</span>
							<input
								type="range"
								min="0"
								max="100"
								step="1"
								value={currentGrade[row.key].strength}
								oninput={(event) => handleStrengthChange(row.key, event)}
								class="h-1 min-w-0 flex-1 cursor-pointer accent-primary"
								aria-label={t('xStrength', { label: t(row.label) })}
							/>
							<span class="w-7 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
								{Math.round(currentGrade[row.key].strength)}
							</span>
						</div>
					</div>
				</div>
			{/each}
		</div>
	{:else if activeTab === 'curves'}
		<div class="space-y-2">
			<div class="flex items-center justify-between gap-1.5">
				<div class="flex items-center gap-1">
					{#each curveChannels as channel (channel.key)}
						<button
							class={cn(
								'rounded-sm px-2 py-0.5 text-xs font-medium transition-colors',
								activeCurveChannel === channel.key
									? 'bg-secondary text-foreground'
									: 'text-muted-foreground hover:text-foreground'
							)}
							style:color={activeCurveChannel === channel.key ? undefined : channel.color}
							onclick={() => {
								sound.select();
								activeCurveChannel = channel.key;
							}}
						>
							{t(channel.label)}
						</button>
					{/each}
				</div>
				<Button
					variant="ghost"
					size="icon-xs"
					class="size-5 shrink-0 text-muted-foreground"
					onclick={resetCurve}
					aria-label={t('resetXCurve', { label: t(activeChannel.label) })}
					title={t('resetXCurve', { label: t(activeChannel.label) })}
				>
					<Icon icon="RotateCcw" class="size-3.5" />
				</Button>
			</div>
			<CurveEditor
				points={activeChannelPoints}
				onPointsChange={handleCurvePointsChange}
				color={activeChannel.color}
				label={t('xCurve', { label: t(activeChannel.label) })}
			/>
			<p class="text-xs text-muted-foreground">
				{t('clickToAddDragToMoveDoubleClickToRemoveA')}
			</p>
		</div>
	{:else if activeTab === 'finish'}
		{@const finishRows = [
			{ field: 'vignette', label: 'vignette', hint: 'vignetteHint' },
			{ field: 'grain', label: 'filmGrain', hint: 'filmGrainHint' },
			{ field: 'sharpen', label: 'sharpen', hint: 'sharpenHint' },
			{ field: 'denoise', label: 'denoise', hint: 'denoiseHint' }
		] as { field: keyof FinishFilters; label: MessageKey; hint: MessageKey }[]}
		<div class="space-y-2">
			<p class="text-xs text-muted-foreground">
				{t('spatialLastTouchFiltersSharpenAndDenoise2')}
			</p>
			{#each finishRows as row (row.field)}
				{@const rawValue = currentGrade.finish[row.field]}
				<div>
					<div class="mb-1 flex items-center justify-between">
						<div class="flex items-center gap-1.5">
							<span class="text-xs font-medium text-foreground">{t(row.label)}</span>
						</div>
						<span class="text-xs text-muted-foreground tabular-nums"
							>{Math.round(rawValue)}%</span
						>
					</div>
					<input
						type="range"
						min="0"
						max="100"
						step="1"
						value={rawValue}
						oninput={(event) => handleFinishSlider(row.field, event)}
						class="h-1 w-full cursor-pointer accent-primary"
						aria-label={t('xStrength', { label: t(row.label) })}
						title={t(row.hint)}
					/>
					<div class="mt-0.5 flex justify-between">
						<span class="text-xs text-muted-foreground/70">{t(row.hint)}</span>
					</div>
				</div>
			{/each}
		</div>
	{:else if activeTab === 'lut'}
		<div class="space-y-1">
			<button
				class={cn(
					'flex w-full items-center gap-2 rounded-lg border border-border px-2 py-1.5 text-left transition-colors',
					currentGrade.lutId === null && currentGrade.customLut === null
						? 'bg-secondary'
						: 'hover:bg-secondary/60'
				)}
				onclick={() => selectLut(null)}
			>
				<span class="size-6 shrink-0 rounded-sm bg-muted"></span>
				<span class="flex-1 text-xs font-medium text-foreground">{t('none2')}</span>
				{#if currentGrade.lutId === null && currentGrade.customLut === null}
					<Icon icon="Check" class="size-3.5 text-primary" />
				{/if}
			</button>
			{#each LUT_PRESETS as lut (lut.id)}
				<button
					class={cn(
						'group relative flex w-full items-center gap-2 rounded-lg border border-border px-2 py-1.5 text-left transition-colors',
						currentGrade.lutId === lut.id ? 'bg-secondary' : 'hover:bg-secondary/60'
					)}
					onmouseenter={(event) => {
						const canvas = event.currentTarget.querySelector('canvas');
						if (canvas instanceof HTMLCanvasElement) onLutPreview?.(lut.id, canvas);
					}}
					onclick={() => selectLut(lut.id)}
				>
					<canvas
						class="size-10 shrink-0 rounded-sm bg-muted"
						aria-label={t('lutPreviewAria', { name: lut.name })}
					></canvas>
					<span class="flex-1 text-xs font-medium text-foreground">{lut.name}</span>
					{#if currentGrade.lutId === lut.id}<Icon icon="Check" class="size-3.5 text-primary" />{/if}
				</button>
			{/each}

			{#if onAutoLevels}
				<Button
					variant="outline"
					size="sm"
					class="mt-2 w-full"
					onclick={onAutoLevels}
					disabled={autoLeveling}
				>
					<Icon icon="Wand2" class="size-3.5" />
					{autoLeveling ? 'Analyzing frame…' : 'Auto-levels'}
				</Button>
			{/if}

			<div class="flex items-center gap-2 pt-2">
				<div class="h-px flex-1 bg-border"></div>
				<span class="text-xs text-muted-foreground">{t('importCube')}</span>
				<div class="h-px flex-1 bg-border"></div>
			</div>

			<button
				class="flex w-full items-center gap-2 rounded-lg border border-dashed border-border px-2 py-1.5 text-left transition-colors hover:bg-secondary/40"
				onclick={() => lutFileInput?.click()}
			>
				<Icon icon="Upload" class="size-3.5 text-muted-foreground" />
				<span class="flex-1 text-xs font-medium text-foreground">{t('loadLutFile2')}</span>
			</button>
			<input
				bind:this={lutFileInput}
				type="file"
				accept=".cube,application/octet-stream"
				class="hidden"
				onchange={handleLutFile}
			/>

			{#if customLuts.length > 0}
				{#each customLuts as lut (lut.id)}
					<div
						class={cn(
							'flex w-full items-center gap-2 rounded-lg border border-border px-2 py-1.5',
							currentGrade.customLut?.id === lut.id ? 'bg-secondary' : ''
						)}
					>
						<button
							class="flex min-w-0 flex-1 items-center gap-2 text-left"
							onclick={() => selectLut(lut.id)}
						>
							<span class="size-6 shrink-0 rounded-sm bg-[linear-gradient(135deg,#ff6a00,#00b3ff)]"
							></span>
							<span class="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
								{lut.name}
							</span>
							{#if currentGrade.customLut?.id === lut.id}
								<Icon icon="Check" class="size-3.5 shrink-0 text-primary" />
							{/if}
						</button>
						<button
							class="shrink-0 rounded-sm p-0.5 text-muted-foreground transition-colors hover:text-destructive"
							onclick={() => handleRemoveCustomLut(lut.id)}
							aria-label={t('removeLutX', { name: lut.name })}
							title={t('removeX', { name: lut.name })}
						>
							<Icon icon="Trash2" class="size-3.5" />
						</button>
					</div>
				{/each}
			{/if}
			{#if customLuts.length > 0}
				<p class="text-xs text-muted-foreground">
					{t('importedLutsAreStoredInsideTheProjectAnd')}
				</p>
			{/if}
		</div>
	{:else}
		<div class="space-y-2">
			<div class="flex items-center justify-between">
				<span class="text-xs font-medium text-foreground">{t('secondaryCorrection')}</span>
				<Switch.Root
					size="sm"
					checked={secondary.enabled}
					onCheckedChange={toggleSecondary}
					aria-label={t('toggleSecondaryCorrection')}
				/>
			</div>
			{#if secondary.enabled}
				<p class="text-xs text-muted-foreground">
					{t('selectAColorRangeWithTheQualifierThenCor')}
				</p>

				<div class="space-y-1.5">
					<div class="flex items-center justify-between">
						<span class="text-xs text-muted-foreground">{t('hue')}</span>
						<span class="text-xs text-muted-foreground tabular-nums">
							{Math.round(secondary.hue)}° ± {Math.round(secondary.hueRange)}°
						</span>
					</div>
					<canvas
						bind:this={hueStripCanvas}
						class="h-4 w-full cursor-pointer rounded-sm"
						style="touch-action: none"
						onclick={(event) => {
							const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
							if (rect.width <= 0) return;
							updateSecondary((current) => ({
								...current,
								hue: clampSecondaryHue(((event.clientX - rect.left) / rect.width) * 360)
							}));
						}}
						aria-label={t('secondaryHueSelection')}
					></canvas>
					<input
						type="range"
						min="1"
						max="180"
						step="1"
						value={secondary.hueRange}
						oninput={(event) => handleSecondarySlider('hueRange', event, clampSecondaryRange)}
						class="h-1 w-full cursor-pointer accent-primary"
						aria-label={t('secondaryHueRange')}
					/>
				</div>

				{@const sliderRows = [
					{ field: 'satCenter', label: 'satCenter', min: 0, max: 100 },
					{ field: 'satRange', label: 'satRange', min: 1, max: 100 },
					{ field: 'lumaCenter', label: 'lumaCenter', min: 0, max: 100 },
					{ field: 'lumaRange', label: 'lumaRange', min: 1, max: 100 },
					{ field: 'lumaWeight', label: 'lumaWeight', min: 0, max: 100 },
					{ field: 'softness', label: 'softness', min: 0, max: 100 }
				] as { field: keyof SecondaryCorrection; label: MessageKey; min: number; max: number }[]}
				{#each sliderRows as row (row.field)}
					{@const rawValue = secondary[row.field] as number}
					<div>
						<div class="mb-1 flex justify-between text-xs text-muted-foreground">
							<span>{t(row.label)}</span>
							<span class="tabular-nums">{Math.round(rawValue)}</span>
						</div>
						<input
							type="range"
							min={row.min}
							max={row.max}
							step="1"
							value={rawValue}
							oninput={(event) => handleSecondarySlider(row.field, event, clampSecondaryPercent)}
							class="h-1 w-full cursor-pointer accent-primary"
							aria-label={t(row.label)}
						/>
					</div>
				{/each}

				<div class="my-1 flex items-center gap-2">
					<div class="h-px flex-1 bg-border"></div>
					<span class="text-xs text-muted-foreground">{t('correction')}</span>
					<div class="h-px flex-1 bg-border"></div>
				</div>

				{@const correctionRows = [
					{ field: 'hueShift', label: 'hueShift', min: -180, max: 180 },
					{ field: 'saturation', label: 'saturation', min: -100, max: 100 },
					{ field: 'brightness', label: 'brightness', min: -100, max: 100 },
					{ field: 'contrast', label: 'contrast', min: -100, max: 100 },
					{ field: 'amount', label: 'amount', min: 0, max: 100 }
				] as { field: keyof SecondaryCorrection; label: MessageKey; min: number; max: number }[]}
				{#each correctionRows as row (row.field)}
					{@const rawValue = secondary[row.field] as number}
					<div>
						<div class="mb-1 flex justify-between text-xs text-muted-foreground">
							<span>{t(row.label)}</span>
							<span class="tabular-nums">
								{rawValue > 0 && row.min < 0 ? '+' : ''}{Math.round(rawValue)}
							</span>
						</div>
						<input
							type="range"
							min={row.min}
							max={row.max}
							step="1"
							value={rawValue}
							oninput={(event) =>
								handleSecondarySlider(
									row.field,
									event,
									row.field === 'hueShift'
										? clampWheelHue
										: row.field === 'saturation' ||
											  row.field === 'brightness' ||
											  row.field === 'contrast'
											? clampWheelSaturation
											: clampSecondaryPercent
								)}
							class="h-1 w-full cursor-pointer accent-primary"
							aria-label={t(row.label)}
						/>
					</div>
				{/each}

				<div class="my-1 flex items-center gap-2">
					<div class="h-px flex-1 bg-border"></div>
					<span class="text-xs text-muted-foreground">{t('powerWindow')}</span>
					<div class="h-px flex-1 bg-border"></div>
				</div>

				<div class="flex items-center justify-between gap-1.5">
					<span class="text-xs text-muted-foreground">{t('type')}</span>
					<div class="flex gap-0.5">
						{#each ['full', 'ellipse', 'rect'] as type (type)}
							<button
								class={cn(
									'rounded-sm px-2 py-0.5 text-xs font-medium capitalize transition-colors',
									windowType === type
										? 'bg-secondary text-foreground'
										: 'text-muted-foreground hover:text-foreground'
								)}
								onclick={() => handleWindowTypeChange(type)}
							>
								{type}
							</button>
						{/each}
					</div>
				</div>

				{#if windowType !== 'full'}
					{@const windowRows = [
						{ field: 'cx', label: 'centerX', min: 0, max: 100 },
						{ field: 'cy', label: 'centerY', min: 0, max: 100 },
						{ field: 'width', label: 'width', min: 5, max: 100 },
						{ field: 'height', label: 'height', min: 5, max: 100 },
						{ field: 'feather', label: 'feather', min: 0, max: 100 }
					] as { field: keyof SecondaryPowerWindow; label: MessageKey; min: number; max: number }[]}
					{#each windowRows as row (row.field)}
						{@const rawValue = secondary.window[row.field] as number}
						<div>
							<div class="mb-1 flex justify-between text-xs text-muted-foreground">
								<span>{t(row.label)}</span>
								<span class="tabular-nums">{Math.round(rawValue)}</span>
							</div>
							<input
								type="range"
								min={row.min}
								max={row.max}
								step="1"
								value={rawValue}
								oninput={(event) => handleWindowChange(row.field, event, clampSecondaryPercent)}
								class="h-1 w-full cursor-pointer accent-primary"
								aria-label={t('powerWindowX', { label: t(row.label) })}
							/>
						</div>
					{/each}
				{/if}

				<Button
					variant="ghost"
					size="icon-xs"
					class="size-5 shrink-0 text-muted-foreground"
					onclick={resetSecondary}
					aria-label={t('resetSecondaryCorrection')}
					title={t('resetSecondaryCorrection')}
				>
					<Icon icon="RotateCcw" class="size-3.5" />
					<span class="ml-1 text-xs">{t('reset')}</span>
				</Button>
			{/if}
		</div>
	{/if}
</section>
