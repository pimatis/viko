<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Progress } from '$lib/components/ui/progress';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import * as Switch from '$lib/components/ui/switch';
	import ContextHelp from '../ContextHelp.svelte';
	import {
		EXPORT_PRESETS,
		EXPORT_QUALITIES,
		CUSTOM_EXPORT_PRESET_ID,
		getExportResolution
	} from '$lib/export';
	import {
		CUSTOM_PRESET_ASPECT_RATIOS,
		CUSTOM_PRESET_FRAME_FITS,
		MAX_CUSTOM_PRESET_NAME_LENGTH,
		type CustomExportPreset,
		type CustomPresetAspectRatio,
		type CustomPresetError,
		type CustomPresetFrameFit
	} from '$lib/export/custom-presets';
	import {
		addExportVariant,
		createExportVariantFromPreset,
		getExportVariantKey,
		MAX_EXPORT_VARIANTS,
		removeExportVariant,
		type ExportVariant,
		type ExportVariantError
	} from '$lib/export/variants';
	import { PLAYER_ASPECT_RATIOS, type PlayerAspectRatioPresetId } from '$lib/editor/player';
	import {
		TIMECODE_POSITIONS,
		TIMECODE_SIZES,
		type TimecodePosition,
		type TimecodeSize
	} from '$lib/export/timecode';
	import type { EditorState } from '$lib/editor/state.svelte';
	import { canRestartExportJob } from '$lib/db/export-queue';
	import {
		checkExportPreflight,
		type PreflightWarning,
		type PreflightWarningId
	} from '$lib/export/preflight';
	import { t } from '$lib/i18n/index.svelte';

	let { editor }: { editor: EditorState } = $props();

	let selectedPreset = $state<string>('youtube-1080p');
	let customQualityId = $state('1080p');
	let presetName = $state('');
	let presetAspectRatio = $state<CustomPresetAspectRatio>('16:9');
	let presetQualityId = $state('1080p');
	let presetBitrate = $state('3000k');
	let presetFrameFit = $state<CustomPresetFrameFit>('fit');
	let presetError = $state<string | null>(null);
	let confirmDeleteId = $state<string | null>(null);
	let variantPresetChoice = $state('tiktok-1080x1920');
	let variants = $state<ExportVariant[]>([]);
	let variantError = $state<string | null>(null);
	let wasExportDialogOpen = false;

	// follow the project settings every time the dialog opens
	$effect(() => {
		if (!editor.exportDialogOpen) return;
		selectedPreset = editor.exportPresetId ?? CUSTOM_EXPORT_PRESET_ID;
		customQualityId = editor.exportQuality.id;
		fillPresetForm(selectedPreset);
	});

	$effect(() => {
		if (editor.exportDialogOpen && !wasExportDialogOpen) {
			variants = [];
			variantError = null;
			variantPresetChoice =
				editor.exportPresetId === 'tiktok-1080x1920' ? 'youtube-1080p' : 'tiktok-1080x1920';
		}
		wasExportDialogOpen = editor.exportDialogOpen;
	});

	const variantPresetOptions = $derived([
		...EXPORT_PRESETS.map((preset) => ({
			id: preset.id,
			label: `${preset.label} · ${preset.width}×${preset.height}`
		})),
		...editor.customPresets.map((preset) => ({
			id: preset.id,
			label: `${preset.label} · ${preset.aspectRatio} · ${customPresetResolution(preset)}`
		}))
	]);

	const preflightWarnings = $derived(
		checkExportPreflight({
			tracks: editor.tracks,
			mediaAssets: editor.mediaAssets,
			captionBurnIn: editor.captionBurnIn,
			loudnessNormalizationEnabled: editor.loudnessNormalizationEnabled,
			loudnessMeasuredLufs: editor.loudnessMeasuredLufs
		})
	);

	const PREFLIGHT_COPY: Record<
		PreflightWarningId,
		{ title: Parameters<typeof t>[0]; hint: Parameters<typeof t>[0] }
	> = {
		'empty-timeline': {
			title: 'preflightEmptyTimeline',
			hint: 'preflightEmptyTimelineHint'
		},
		'missing-media': {
			title: 'preflightMissingMedia',
			hint: 'preflightMissingMediaHint'
		},
		'muted-audio': {
			title: 'preflightMutedAudio',
			hint: 'preflightMutedAudioHint'
		},
		'captions-not-burned': {
			title: 'preflightCaptionsNotBurned',
			hint: 'preflightCaptionsNotBurnedHint'
		},
		'loudness-normalization-off': {
			title: 'preflightLoudnessOff',
			hint: 'preflightLoudnessOffHint'
		},
		'loudness-not-measured': {
			title: 'preflightLoudnessNotMeasured',
			hint: 'preflightLoudnessNotMeasuredHint'
		}
	};

	function preflightTitle(warning: PreflightWarning): string {
		return t(PREFLIGHT_COPY[warning.id].title, { count: warning.count ?? 0 });
	}

	const VARIANT_ERROR_KEYS: Record<ExportVariantError, Parameters<typeof t>[0]> = {
		duplicate: 'exportVariantDuplicate',
		'too-many': 'exportVariantsTooMany',
		invalid: 'exportVariantInvalid'
	};

	function addVariant() {
		const preset = editor.resolveExportPreset(variantPresetChoice);
		if (!preset) {
			variantError = t('exportVariantInvalid');
			return;
		}
		const result = addExportVariant(
			variants,
			createExportVariantFromPreset(preset),
			editor.resolveCurrentExportVariant()
		);
		if (!result.ok) {
			variantError = t(VARIANT_ERROR_KEYS[result.error]);
			return;
		}
		variants = result.variants;
		variantError = null;
	}

	function removeVariant(key: string) {
		variants = removeExportVariant(variants, key);
		variantError = null;
	}

	function resolveFormAspect(): CustomPresetAspectRatio {
		const mode = editor.aspectRatioMode;
		return (CUSTOM_PRESET_ASPECT_RATIOS as readonly string[]).includes(mode)
			? (mode as CustomPresetAspectRatio)
			: '16:9';
	}

	function fillPresetForm(id: string) {
		presetError = null;
		const custom = editor.customPresets.find((preset) => preset.id === id);
		if (custom) {
			presetName = custom.label;
			presetAspectRatio = custom.aspectRatio;
			presetQualityId = custom.qualityId;
			presetBitrate = custom.bitrate;
			presetFrameFit = custom.frameFit;
			return;
		}
		const builtIn = EXPORT_PRESETS.find((preset) => preset.id === id);
		if (builtIn) {
			presetName = '';
			presetAspectRatio = builtIn.aspectRatio;
			presetQualityId = builtIn.qualityId;
			presetBitrate = builtIn.bitrate;
			presetFrameFit = builtIn.frameFit;
			return;
		}
		presetName = '';
		presetAspectRatio = resolveFormAspect();
		presetQualityId = editor.exportQuality.id;
		presetBitrate = editor.exportQuality.bitrate;
		presetFrameFit = 'fit';
	}

	function choosePresetAspect(ratio: CustomPresetAspectRatio) {
		presetAspectRatio = ratio;
	}

	function choosePresetQuality(id: string) {
		presetQualityId = id;
		customQualityId = id;
		const quality = EXPORT_QUALITIES.find((item) => item.id === id);
		if (quality) presetBitrate = quality.bitrate;
	}

	function savePreset() {
		const result = editor.saveCustomExportPreset({
			name: presetName,
			aspectRatio: presetAspectRatio,
			qualityId: presetQualityId,
			bitrate: presetBitrate,
			frameFit: presetFrameFit
		});
		if (!result.ok) {
			const keys: Record<CustomPresetError, Parameters<typeof t>[0]> = {
				'name-required': 'presetNameRequired',
				'name-too-long': 'presetNameTooLong',
				'invalid-ratio': 'presetInvalidAspectRatio',
				'invalid-quality': 'presetInvalidQuality',
				'invalid-bitrate': 'presetBitrateInvalid',
				'invalid-frame-fit': 'presetInvalidFrameFit'
			};
			presetError = t(keys[result.error]);
			return;
		}
		selectedPreset = result.preset.id;
		customQualityId = result.preset.qualityId;
		fillPresetForm(result.preset.id);
	}

	function requestDeletePreset(id: string) {
		confirmDeleteId = id;
	}

	function confirmDeletePreset(id: string) {
		const wasSelected = selectedPreset === id || editor.exportPresetId === id;
		editor.deleteCustomExportPreset(id);
		confirmDeleteId = null;
		if (wasSelected) {
			selectedPreset = CUSTOM_EXPORT_PRESET_ID;
			customQualityId = editor.exportQuality.id;
			fillPresetForm(CUSTOM_EXPORT_PRESET_ID);
		}
	}

	function customPresetResolution(preset: CustomExportPreset): string {
		const quality = EXPORT_QUALITIES.find((item) => item.id === preset.qualityId);
		if (!quality) return '';
		const ratio = PLAYER_ASPECT_RATIOS[preset.aspectRatio as PlayerAspectRatioPresetId];
		const resolution = getExportResolution(ratio, quality);
		return `${resolution.width}×${resolution.height}`;
	}

	function formatBitrate(bitrate: string): string {
		if (bitrate.endsWith('m')) return bitrate.replace('m', ' Mb/s');
		if (bitrate.endsWith('k')) return bitrate.replace('k', ' kb/s');
		return bitrate;
	}

	function formatEta(seconds: number | null): string {
		if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return '';
		if (seconds < 10) return 'Less than 10 seconds left';
		if (seconds < 60) return `About ${Math.ceil(seconds)} seconds left`;
		const minutes = Math.floor(seconds / 60);
		const rest = Math.round(seconds % 60);
		return rest > 0 ? `About ${minutes} min ${rest} s left` : `About ${minutes} min left`;
	}

	function choosePreset(id: string) {
		selectedPreset = id;
		if (id === CUSTOM_EXPORT_PRESET_ID) {
			editor.handleExportPresetChange(CUSTOM_EXPORT_PRESET_ID);
			editor.handleExportQualityChange(customQualityId);
			fillPresetForm(CUSTOM_EXPORT_PRESET_ID);
			return;
		}
		editor.handleExportPresetChange(id);
		customQualityId = editor.exportQuality.id;
		fillPresetForm(id);
	}

	function chooseQuality(id: string) {
		customQualityId = id;
		selectedPreset = CUSTOM_EXPORT_PRESET_ID;
		editor.handleExportPresetChange(CUSTOM_EXPORT_PRESET_ID);
		editor.handleExportQualityChange(id);
		fillPresetForm(CUSTOM_EXPORT_PRESET_ID);
		presetQualityId = id;
	}

	const CUSTOM_QUALITIES = EXPORT_QUALITIES;

	const TIMECODE_POSITION_LABELS: Record<TimecodePosition, Parameters<typeof t>[0]> = {
		'top-left': 'timecodeTopLeft',
		'top-right': 'timecodeTopRight',
		'bottom-left': 'timecodeBottomLeft',
		'bottom-right': 'timecodeBottomRight'
	};

	const TIMECODE_SIZE_LABELS: Record<TimecodeSize, Parameters<typeof t>[0]> = {
		small: 'timecodeSizeSmall',
		medium: 'timecodeSizeMedium',
		large: 'timecodeSizeLarge'
	};

	const TIMECODE_PREVIEW_POSITION_CLASS: Record<TimecodePosition, string> = {
		'top-left': 'top-1 left-1',
		'top-right': 'top-1 right-1',
		'bottom-left': 'bottom-1 left-1',
		'bottom-right': 'bottom-1 right-1'
	};

	const TIMECODE_PREVIEW_SIZE_CLASS: Record<TimecodeSize, string> = {
		small: 'text-[8px] px-1 py-0.5 rounded',
		medium: 'text-[10px] px-1.5 py-0.5 rounded',
		large: 'text-xs px-1.5 py-1 rounded'
	};

	function jobStatusLabel(job: EditorState['exportQueue'][number]): string {
		switch (job.status) {
			case 'queued':
				return t('waiting');
			case 'running':
				return `${job.progress}%`;
			case 'interrupted':
				return t('interrupted');
			case 'done':
				return t('finished');
			case 'failed':
				return t('failed');
			case 'cancelled':
				return t('cancelled');
		}
	}
</script>

<Dialog.Root bind:open={editor.exportDialogOpen}>
	<Dialog.Content
		class="hw-dialog max-h-[calc(100dvh-2rem)] sm:max-w-2xl"
		overlayClass="bg-black/45"
	>
		<Dialog.Header class="hw-dialog-header">
			<Dialog.Title class="text-sm leading-tight font-medium">{t('exportVideo')}</Dialog.Title>
			<Dialog.Description class="text-xs leading-snug">
				{t('pickWhereTheVideoGoesEachPresetSetsTheFr')}
				{t('exportsRunInTheBackgroundSoYouCanKeepEd')}
			</Dialog.Description>
		</Dialog.Header>

		<div class="hw-dialog-body space-y-4">
			<div class="space-y-2 border-b border-border pb-3" data-export-preflight>
				<div class="flex items-center justify-between gap-3">
					<div class="min-w-0">
						<span class="block text-xs font-medium text-foreground">{t('exportPreflight')}</span>
						<span class="block text-xs text-muted-foreground">{t('exportPreflightHint')}</span>
					</div>
					{#if preflightWarnings.length > 0}
						<span
							class="shrink-0 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 tabular-nums dark:text-amber-300"
							data-export-preflight-count
						>
							{t('exportPreflightIssueCount', { count: preflightWarnings.length })}
						</span>
					{/if}
				</div>
				{#if preflightWarnings.length === 0}
					<div
						class="flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-2 text-xs text-emerald-700 dark:text-emerald-300"
						data-export-preflight-ready
					>
						<Icon icon="Check" class="size-3.5 shrink-0" />
						<span>{t('exportPreflightReady')}</span>
					</div>
				{:else}
					<ul class="space-y-1.5">
						{#each preflightWarnings as warning (warning.id)}
							<li
								class="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-xs leading-relaxed text-amber-700 dark:text-amber-300"
								data-export-preflight-warning={warning.id}
							>
								<Icon icon="TriangleAlert" class="mt-0.5 size-3.5 shrink-0" />
								<span class="min-w-0">
									<span class="block font-medium">{preflightTitle(warning)}</span>
									<span class="block text-amber-700/80 dark:text-amber-200/80">
										{t(PREFLIGHT_COPY[warning.id].hint)}
									</span>
								</span>
							</li>
						{/each}
					</ul>
				{/if}
			</div>

			<div>
				<span class="mb-1.5 block text-xs font-medium text-foreground">{t('preset')}</span>
				<div class="divide-y divide-border overflow-hidden rounded-lg border border-border">
					{#each EXPORT_PRESETS as preset (preset.id)}
						<button
							type="button"
							class="flex min-h-11 w-full min-w-0 items-center justify-between gap-3 px-3 py-2 text-left transition-colors {selectedPreset ===
							preset.id
								? 'bg-wash'
								: 'hover:bg-accent'}"
							aria-pressed={selectedPreset === preset.id}
							data-export-preset={preset.id}
							onclick={() => choosePreset(preset.id)}
						>
							<span class="min-w-0">
								<span class="block truncate text-xs font-medium text-foreground"
									>{preset.label}</span
								>
								<span class="block truncate text-xs text-muted-foreground tabular-nums">
									{preset.width}×{preset.height} · {preset.bitrate.replace('k', ' kb/s')} · {preset.frameFit ===
									'fill'
										? 'fill frame'
										: 'fit frame'}
								</span>
							</span>
							{#if selectedPreset === preset.id}
								<Icon icon="Check" class="size-4 shrink-0 text-primary" />
							{/if}
						</button>
					{/each}
					{#if editor.customPresets.length > 0}
						<div class="border-t border-border" data-custom-preset-list>
							<span class="block px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground"
								>{t('customPresets')}</span
							>
							<div class="divide-y divide-border border-t border-border">
								{#each editor.customPresets as preset (preset.id)}
									<div
										class="flex min-h-11 w-full min-w-0 items-center gap-2 px-3 py-2 transition-colors {selectedPreset ===
										preset.id
											? 'bg-wash'
											: 'hover:bg-accent'}"
										data-custom-preset-row={preset.id}
									>
										<button
											type="button"
											class="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
											aria-pressed={selectedPreset === preset.id}
											data-custom-preset={preset.id}
											onclick={() => choosePreset(preset.id)}
										>
											<span class="min-w-0">
												<span class="block truncate text-xs font-medium text-foreground"
													>{preset.label}</span
												>
												<span class="block truncate text-xs text-muted-foreground tabular-nums">
													{preset.aspectRatio} · {customPresetResolution(preset)} · {formatBitrate(
														preset.bitrate
													)} · {preset.frameFit === 'fill' ? 'fill frame' : 'fit frame'}
												</span>
											</span>
											{#if selectedPreset === preset.id}
												<Icon icon="Check" class="size-4 shrink-0 text-primary" />
											{/if}
										</button>
										{#if confirmDeleteId === preset.id}
											<div class="flex shrink-0 items-center gap-1">
												<span class="text-xs text-muted-foreground">{t('deletePresetConfirm')}</span
												>
												<Button
													variant="destructive"
													size="sm"
													data-custom-preset-confirm-delete={preset.id}
													onclick={() => confirmDeletePreset(preset.id)}
												>
													{t('delete')}
												</Button>
												<Button
													variant="ghost"
													size="sm"
													data-custom-preset-cancel-delete
													onclick={() => (confirmDeleteId = null)}
												>
													{t('cancel')}
												</Button>
											</div>
										{:else}
											<button
												type="button"
												class="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-destructive"
												aria-label="{t('deletePreset')} {preset.label}"
												data-custom-preset-delete={preset.id}
												onclick={() => requestDeletePreset(preset.id)}
											>
												<Icon icon="Trash" class="size-3.5" />
											</button>
										{/if}
									</div>
								{/each}
							</div>
						</div>
					{/if}
					<button
						type="button"
						class="flex min-h-11 w-full min-w-0 items-center justify-between gap-3 px-3 py-2 text-left transition-colors {selectedPreset ===
						CUSTOM_EXPORT_PRESET_ID
							? 'bg-wash'
							: 'hover:bg-accent'}"
						aria-pressed={selectedPreset === CUSTOM_EXPORT_PRESET_ID}
						data-export-preset={CUSTOM_EXPORT_PRESET_ID}
						onclick={() => choosePreset(CUSTOM_EXPORT_PRESET_ID)}
					>
						<span class="min-w-0">
							<span class="block truncate text-xs font-medium text-foreground">{t('custom')}</span>
							<span class="block truncate text-xs text-muted-foreground tabular-nums">
								{t('usesTheProjectFrame', {
									width: editor.exportResolution.width,
									height: editor.exportResolution.height
								})}
							</span>
						</span>
						{#if selectedPreset === CUSTOM_EXPORT_PRESET_ID}
							<Icon icon="Check" class="size-4 shrink-0 text-primary" />
						{/if}
					</button>
				</div>
				{#if selectedPreset === CUSTOM_EXPORT_PRESET_ID}
					<div class="mt-2 grid grid-cols-5 gap-1">
						{#each CUSTOM_QUALITIES as quality (quality.id)}
							<Button
								variant={customQualityId === quality.id ? 'default' : 'outline'}
								size="sm"
								onclick={() => chooseQuality(quality.id)}
							>
								{quality.label}
							</Button>
						{/each}
					</div>
				{/if}
			</div>

			<div class="space-y-2 border-t border-border pt-3" data-export-variants>
				<div>
					<span class="block text-xs font-medium text-foreground">{t('exportVariants')}</span>
					<span class="block text-xs text-muted-foreground">{t('exportVariantsHint')}</span>
				</div>
				<div class="flex items-center gap-2">
					<select
						bind:value={variantPresetChoice}
						aria-label={t('variantPreset')}
						data-export-variant-select
						class="h-8 min-w-0 flex-1 rounded-lg border border-input bg-card px-2 text-xs text-foreground outline-none focus-visible:border-ring"
					>
						{#each variantPresetOptions as option (option.id)}
							<option value={option.id}>{option.label}</option>
						{/each}
					</select>
					<Button
						size="sm"
						variant="outline"
						data-export-variant-add
						disabled={variants.length >= MAX_EXPORT_VARIANTS - 1}
						onclick={addVariant}
					>
						{t('addVariant')}
					</Button>
				</div>
				{#if variantError}
					<p class="text-xs text-destructive" role="alert" data-export-variant-error>
						{variantError}
					</p>
				{/if}
				{#if variants.length === 0}
					<p class="text-xs text-muted-foreground" data-export-variant-empty>
						{t('noVariantsAdded')}
					</p>
				{:else}
					<ul class="divide-y divide-border overflow-hidden rounded-lg border border-border">
						{#each variants as variant (getExportVariantKey(variant))}
							<li
								class="flex min-h-10 items-center justify-between gap-2 px-2.5 py-2"
								data-export-variant-row={variant.presetId ?? variant.label}
							>
								<span class="min-w-0">
									<span class="block truncate text-xs font-medium text-foreground"
										>{variant.label}</span
									>
									<span class="block truncate text-xs text-muted-foreground tabular-nums">
										{variant.aspectRatio} · {variant.width}×{variant.height} · {formatBitrate(
											variant.bitrate
										)} · {variant.frameFit === 'fill' ? 'fill frame' : 'fit frame'}
									</span>
								</span>
								<button
									type="button"
									class="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-destructive"
									aria-label="{t('removeVariant')} {variant.label}"
									data-export-variant-remove={variant.presetId ?? variant.label}
									onclick={() => removeVariant(getExportVariantKey(variant))}
								>
									<Icon icon="X" class="size-3.5" />
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</div>

			<div class="mt-3 space-y-2 border-t border-border pt-3" data-custom-preset-form>
				<span class="block text-xs font-medium text-foreground">{t('saveAsPreset')}</span>
				<Input
					bind:value={presetName}
					placeholder={t('presetNamePlaceholder')}
					aria-label={t('presetName')}
					maxlength={MAX_CUSTOM_PRESET_NAME_LENGTH}
					data-custom-preset-name
				/>
				<div>
					<span class="mb-1 block text-xs text-muted-foreground">{t('aspectRatio')}</span>
					<div class="grid grid-cols-4 gap-1">
						{#each CUSTOM_PRESET_ASPECT_RATIOS as ratio (ratio)}
							<Button
								variant={presetAspectRatio === ratio ? 'default' : 'outline'}
								size="sm"
								data-custom-preset-ratio={ratio}
								onclick={() => choosePresetAspect(ratio)}
							>
								{ratio}
							</Button>
						{/each}
					</div>
				</div>
				<div>
					<span class="mb-1 block text-xs text-muted-foreground">{t('presetQuality')}</span>
					<div class="grid grid-cols-5 gap-1">
						{#each EXPORT_QUALITIES as quality (quality.id)}
							<Button
								variant={presetQualityId === quality.id ? 'default' : 'outline'}
								size="sm"
								data-custom-preset-quality={quality.id}
								onclick={() => choosePresetQuality(quality.id)}
							>
								{quality.label}
							</Button>
						{/each}
					</div>
				</div>
				<div class="grid gap-2 sm:grid-cols-2">
					<div>
						<span class="mb-1 block text-xs text-muted-foreground">{t('bitrate')}</span>
						<Input
							bind:value={presetBitrate}
							placeholder="8000k"
							aria-label={t('bitrate')}
							data-custom-preset-bitrate
						/>
					</div>
					<div>
						<span class="mb-1 block text-xs text-muted-foreground">{t('frameFit')}</span>
						<div class="grid grid-cols-2 gap-1">
							{#each CUSTOM_PRESET_FRAME_FITS as fit (fit)}
								<Button
									variant={presetFrameFit === fit ? 'default' : 'outline'}
									size="sm"
									data-custom-preset-fit={fit}
									onclick={() => (presetFrameFit = fit)}
								>
									{fit === 'fill' ? t('fill') : t('fit')}
								</Button>
							{/each}
						</div>
					</div>
				</div>
				{#if presetError}
					<p class="text-xs text-destructive" role="alert" data-custom-preset-error>
						{presetError}
					</p>
				{/if}
				<Button size="sm" data-custom-preset-save onclick={savePreset}>{t('savePreset')}</Button>
			</div>

			<div class="border-t border-border pt-3" data-export-timecode-section>
				<div class="flex items-center justify-between gap-3">
					<div class="min-w-0">
						<span class="block text-xs font-medium text-foreground">{t('timecodeBurnIn')}</span>
						<span class="block text-xs text-muted-foreground">{t('timecodeBurnInHint')}</span>
					</div>
					<Switch.Root
						size="sm"
						checked={editor.timecodeBurnIn.enabled}
						onCheckedChange={(checked) => editor.handleTimecodeBurnInChange({ enabled: checked })}
						aria-label={t('timecodeBurnIn')}
						data-export-timecode-toggle
					/>
				</div>
				{#if editor.timecodeBurnIn.enabled}
					<div class="mt-3 space-y-3">
						<div>
							<span class="mb-1.5 block text-xs text-muted-foreground">{t('timecodePosition')}</span
							>
							<div class="grid grid-cols-2 gap-1 sm:grid-cols-4">
								{#each TIMECODE_POSITIONS as position (position)}
									<Button
										variant={editor.timecodeBurnIn.position === position ? 'default' : 'outline'}
										size="sm"
										data-export-timecode-position={position}
										onclick={() => editor.handleTimecodeBurnInChange({ position })}
									>
										{t(TIMECODE_POSITION_LABELS[position])}
									</Button>
								{/each}
							</div>
						</div>
						<div class="grid gap-3 sm:grid-cols-2">
							<div>
								<span class="mb-1.5 block text-xs text-muted-foreground">{t('timecodeSize')}</span>
								<div class="flex gap-1">
									{#each TIMECODE_SIZES as size (size)}
										<Button
											variant={editor.timecodeBurnIn.size === size ? 'default' : 'outline'}
											size="sm"
											data-export-timecode-size={size}
											onclick={() => editor.handleTimecodeBurnInChange({ size })}
										>
											{t(TIMECODE_SIZE_LABELS[size])}
										</Button>
									{/each}
								</div>
							</div>
							<div class="flex items-center justify-between gap-3 sm:justify-end sm:pt-5">
								<span class="text-xs text-muted-foreground">{t('timecodeBackground')}</span>
								<Switch.Root
									size="sm"
									checked={editor.timecodeBurnIn.background}
									onCheckedChange={(checked) =>
										editor.handleTimecodeBurnInChange({ background: checked })}
									aria-label={t('timecodeBackground')}
									data-export-timecode-background
								/>
							</div>
						</div>
						<div>
							<span class="mb-1.5 block text-xs text-muted-foreground">{t('timecodePreview')}</span>
							<div
								class="relative mx-auto w-full max-w-56 overflow-hidden rounded-md border border-border bg-gradient-to-br from-zinc-700 to-zinc-900"
								style="aspect-ratio: {editor.exportResolution.width} / {editor.exportResolution
									.height}"
								data-export-timecode-preview
							>
								<span
									class="absolute font-mono leading-none font-semibold text-white tabular-nums {TIMECODE_PREVIEW_POSITION_CLASS[
										editor.timecodeBurnIn.position
									]} {TIMECODE_PREVIEW_SIZE_CLASS[editor.timecodeBurnIn.size]} {editor
										.timecodeBurnIn.background
										? 'bg-black/60'
										: ''}"
								>
									{editor.startTimecode}
								</span>
							</div>
						</div>
					</div>
				{/if}
			</div>

			<div class="border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
				{t('exportLine')}
				<span class="text-foreground tabular-nums">
					{(editor.inOutPoints.out ?? editor.timelineContentEnd) - (editor.inOutPoints.in ?? 0) > 0
						? `${
								Math.round(
									((editor.inOutPoints.out ?? editor.timelineContentEnd) -
										(editor.inOutPoints.in ?? 0)) *
										10
								) / 10
							} s`
						: 'empty'}
				</span>
				{t('outputFolderYourBrowserDownloads2')}
			</div>

			<div class="border-t border-border">
				<button
					type="button"
					class="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-accent"
					data-export-audio-wav
					onclick={() => {
						editor.exportDialogOpen = false;
						void editor.handleExportAudio();
					}}
				>
					<span class="min-w-0">
						<span class="block text-xs font-medium text-foreground">{t('exportAudioWav')}</span>
						<span class="block text-xs text-muted-foreground">{t('exportAudioWavHint')}</span>
					</span>
					<Icon icon="Download" class="size-4 shrink-0 text-muted-foreground" />
				</button>

				<div
					class="flex items-center justify-between gap-3 border-t border-border py-3"
					data-export-chapters-row
				>
					<div class="min-w-0">
						<span class="block text-xs font-medium text-foreground">{t('exportChapters')}</span>
						<span class="block text-xs text-muted-foreground">
							{editor.markers.length > 0 ? t('exportChaptersHint') : t('chaptersNeedMarkers')}
						</span>
					</div>
					<div class="flex shrink-0 items-center gap-1.5">
						<Button
							variant="outline"
							size="sm"
							disabled={editor.markers.length === 0}
							onclick={() => editor.handleCopyChapters()}
						>
							{t('copyChapters')}
						</Button>
						<Button
							variant="outline"
							size="sm"
							data-export-chapters
							disabled={editor.markers.length === 0}
							onclick={() => editor.handleExportChapters()}
						>
							{t('exportChapters')}
						</Button>
					</div>
				</div>
			</div>
		</div>

		<Dialog.Footer class="hw-dialog-footer">
			<Button variant="ghost" onclick={() => (editor.exportDialogOpen = false)}>{t('close')}</Button
			>
			<Button
				onclick={() => {
					editor.exportDialogOpen = false;
					void editor.handleExportVideo(variants);
				}}
			>
				{t('startExport')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

{#if editor.exportPanelVisible}
	<section
		class="fixed right-2 bottom-2 z-[80] flex max-h-[min(28rem,calc(100dvh-5.5rem))] w-[min(21rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-lg border border-border bg-card shadow-xl sm:right-5 sm:bottom-5"
		aria-label={t('exportQueue')}
		data-export-panel
	>
		<header class="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
			<p class="text-xs font-medium text-foreground">
				Exports
				{#if editor.exportJobCounts.finished > 0}
					<span class="ml-1 font-normal text-muted-foreground"
						>({editor.exportJobCounts.finished} ready)</span
					>
				{/if}
			</p>
			<div class="flex items-center gap-1">
				<ContextHelp topic="exportQueue" side="top" align="end" />
				{#if editor.exportJobCounts.finished > 0}
					<Button variant="ghost" size="xs" onclick={() => void editor.clearFinishedExports()}>
						{t('clear')}
					</Button>
				{/if}
				{#if !editor.isExporting}
					<button
						type="button"
						class="rounded p-1 text-muted-foreground hover:text-foreground"
						aria-label={t('hideExportQueue')}
						onclick={() => void editor.clearFinishedExports()}
					>
						<Icon icon="X" class="size-3.5" />
					</button>
				{/if}
			</div>
		</header>
		<ul class="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
			{#each editor.exportQueue as job (job.id)}
				<li class="px-3 py-2" data-export-job={job.id} data-export-status={job.status}>
					<div class="mb-1 flex items-start justify-between gap-2">
						<div class="min-w-0">
							<p class="truncate text-xs font-medium text-foreground">{job.presetLabel}</p>
							<p class="text-xs text-muted-foreground tabular-nums">
								{#if job.format === 'audio-wav'}
									{t('audioWavFormat')}
								{:else}
									{job.resolution.width}×{job.resolution.height}
								{/if}
								{#if job.status === 'running' || job.status === 'queued'}
									· {job.message}
								{/if}
							</p>
						</div>
						<span
							class="shrink-0 text-xs tabular-nums {job.status === 'failed'
								? 'text-destructive'
								: job.status === 'interrupted'
									? 'text-amber-400'
									: 'text-muted-foreground'}"
						>
							{jobStatusLabel(job)}
						</span>
					</div>
					{#if job.status === 'running'}
						<Progress value={job.progress} max={100} />
						{#if job.etaSeconds !== null && job.etaSeconds > 0}
							<p class="mt-1 text-xs text-muted-foreground" data-export-eta>
								{formatEta(job.etaSeconds)}
							</p>
						{/if}
					{/if}
					{#if job.status === 'interrupted'}
						<p class="text-xs text-amber-400">{t('thePageReloadedWhileThisExportRan')}</p>
					{/if}
					{#if job.status === 'failed' && job.error}
						<p class="text-xs text-destructive">{job.error}</p>
					{/if}
					<div class="mt-1.5 flex items-center gap-1.5">
						{#if job.status === 'done'}
							<Button
								size="xs"
								variant="secondary"
								class="gap-1"
								onclick={() => void editor.downloadExportJob(job.id)}
							>
								<Icon icon="Download" class="size-3.5" />
								{t('download')}
							</Button>
						{/if}
						{#if canRestartExportJob(job)}
							<Button
								size="xs"
								variant="secondary"
								class="gap-1"
								onclick={() => void editor.retryExportJob(job.id)}
							>
								<Icon icon="RotateCcw" class="size-3.5" />
								{t(job.status === 'interrupted' ? 'restart' : 'retry')}
							</Button>
						{/if}
						{#if job.status === 'running'}
							<Button
								size="xs"
								variant="secondary"
								disabled={editor.exportCancelling}
								onclick={() => editor.cancelExportJob(job.id)}
							>
								{editor.exportCancelling ? 'Cancelling...' : 'Cancel'}
							</Button>
						{:else if job.status !== 'done'}
							<Button size="xs" variant="ghost" onclick={() => editor.cancelExportJob(job.id)}>
								{t('remove')}
							</Button>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
		{#if editor.isExporting}
			<footer class="flex items-center justify-between gap-2 border-t border-border px-3 py-2">
				<p class="flex items-center gap-1 text-xs text-muted-foreground">
					<Icon icon="Loader2" class="size-3.5 animate-spin" />
					{t('keepEditingWhileThisRuns')}
				</p>
				<Button
					variant="ghost"
					size="xs"
					onclick={() => editor.cancelExport()}
					disabled={editor.exportCancelling}
				>
					{t('cancelAll')}
				</Button>
			</footer>
		{/if}
	</section>
{:else if editor.exportError}
	<section
		class="fixed right-2 bottom-2 z-[80] w-[min(20rem,calc(100vw-1rem))] rounded-lg border border-destructive/40 bg-card p-4 shadow-xl sm:right-5 sm:bottom-5"
		aria-label={t('exportFailed')}
		role="alert"
	>
		<p class="mb-1 text-[13px] font-medium text-foreground">{t('exportFailed')}</p>
		<p class="mb-3 text-xs text-muted-foreground">{editor.exportError.message}</p>
		<div class="flex items-center justify-end gap-2">
			<Button variant="ghost" size="sm" onclick={() => editor.dismissExportError()}
				>{t('close')}</Button
			>
			<Button size="sm" onclick={() => void editor.retryExport()}>{t('retry')}</Button>
		</div>
	</section>
{/if}
