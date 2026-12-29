<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import ContextHelp from './ContextHelp.svelte';
	import type { Track } from '$lib/editor/timeline';
	import { DEFAULT_TRACK_AUDIO_EFFECTS, type TrackAudioEffects } from '$lib/editor/timeline';
	import {
		getActiveMixerEffectPresetId,
		getMixerEffectPreset,
		MIXER_EFFECT_PRESETS
	} from '$lib/editor/mixer-presets';
	import type { MediaAsset } from '$lib/editor/sidebar';
	import { audioEngine, MASTER_VOLUME_MAX, TRACK_VOLUME_MAX } from '$lib/audio/engine';
	import { LOUDNESS_PRESETS, type LoudnessMeasurementStatus } from '$lib/audio/loudness';
	import {
		DEFAULT_PEAK_LIMITER_CEILING_DB,
		PEAK_LIMITER_MAX_CEILING_DB,
		PEAK_LIMITER_MIN_CEILING_DB
	} from '$lib/audio/master-limiter';
	import * as Switch from '$lib/components/ui/switch';
	import { cn } from '$lib/utils';
	import MixerFader from './MixerFader.svelte';
	import { t } from '$lib/i18n/index.svelte';

	type Props = {
		tracks: Track[];
		mediaAssets: MediaAsset[];
		masterVolume?: number;
		onMasterVolume?: (volume: number) => void;
		loudnessEnabled?: boolean;
		loudnessTargetLufs?: number;
		loudnessMeasuredLufs?: number | null;
		loudnessGainDb?: number;
		loudnessMeasuring?: boolean;
		loudnessStatus?: LoudnessMeasurementStatus;
		onLoudnessEnabledChange?: (enabled: boolean) => void;
		onLoudnessTargetChange?: (targetLufs: number) => void;
		onMeasureLoudness?: () => void;
		peakLimiterEnabled?: boolean;
		peakLimiterCeilingDb?: number;
		onPeakLimiterEnabledChange?: (enabled: boolean) => void;
		onPeakLimiterCeilingChange?: (ceilingDb: number) => void;
		onTrackVolume?: (trackId: string, volume: number) => void;
		onTrackPan?: (trackId: string, pan: number) => void;
		onTrackEffects?: (trackId: string, patch: Partial<TrackAudioEffects>) => void;
		onToggleMute?: (trackId: string) => void;
		onResetTrack?: (trackId: string) => void;
		onResetMaster?: () => void;
		onClose?: () => void;
	};

	let {
		tracks,
		mediaAssets,
		masterVolume = 1,
		onMasterVolume = () => {},
		loudnessEnabled = false,
		loudnessTargetLufs = -14,
		loudnessMeasuredLufs = null,
		loudnessGainDb = 0,
		loudnessMeasuring = false,
		loudnessStatus = 'idle',
		onLoudnessEnabledChange = () => {},
		onLoudnessTargetChange = () => {},
		onMeasureLoudness = () => {},
		peakLimiterEnabled = true,
		peakLimiterCeilingDb = DEFAULT_PEAK_LIMITER_CEILING_DB,
		onPeakLimiterEnabledChange = () => {},
		onPeakLimiterCeilingChange = () => {},
		onTrackVolume = () => {},
		onTrackPan = () => {},
		onTrackEffects = () => {},
		onToggleMute = () => {},
		onResetTrack = () => {},
		onResetMaster = () => {},
		onClose = () => {}
	}: Props = $props();

	function loudnessPresetLabel(id: (typeof LOUDNESS_PRESETS)[number]['id']): string {
		if (id === 'streaming') return t('loudnessPresetStreaming');
		if (id === 'podcast') return t('loudnessPresetPodcast');
		return t('loudnessPresetBroadcast');
	}

	function formatGainDb(value: number): string {
		const rounded = Math.round(value * 10) / 10;
		return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)} dB`;
	}

	function formatCeilingDb(value: number): string {
		return `${value.toFixed(1)} dBFS`;
	}

	const loudnessStatusLabel = $derived.by(() => {
		if (loudnessMeasuring || loudnessStatus === 'measuring') return t('measuringLoudness');
		if (loudnessStatus === 'empty') return t('loudnessNoAudio');
		if (loudnessStatus === 'silent') return t('loudnessSilent');
		if (loudnessStatus === 'error') return t('loudnessUnavailable');
		if (loudnessMeasuredLufs !== null && Number.isFinite(loudnessMeasuredLufs)) {
			return `${loudnessMeasuredLufs.toFixed(1)} LUFS`;
		}
		return '—';
	});

	const eqBands: {
		key: keyof Pick<TrackAudioEffects, 'eqLow' | 'eqMid' | 'eqHigh'>;
		label: string;
	}[] = [
		{ key: 'eqLow', label: 'L' },
		{ key: 'eqMid', label: 'M' },
		{ key: 'eqHigh', label: 'H' }
	];

	function trackFx(track: Track): TrackAudioEffects {
		return track.effects ?? DEFAULT_TRACK_AUDIO_EFFECTS;
	}

	function formatDb(value: number): string {
		return `${value > 0 ? '+' : ''}${Math.round(value)}dB`;
	}

	function handleEqInput(track: Track, band: (typeof eqBands)[number]['key'], event: Event): void {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		onTrackEffects(track.id, { [band]: value });
	}

	function handleCompInput(
		track: Track,
		field: 'compressorThreshold' | 'compressorRatio',
		event: Event
	): void {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		onTrackEffects(track.id, { [field]: value });
	}

	function handleReverbInput(track: Track, event: Event): void {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(value)) return;
		onTrackEffects(track.id, { reverbAmount: value });
	}

	function handlePresetChange(track: Track, event: Event): void {
		const value = (event.currentTarget as HTMLSelectElement).value;
		const preset = getMixerEffectPreset(value);
		if (!preset) return;
		onTrackEffects(track.id, { ...preset.effects });
	}

	let rootEl = $state<HTMLElement | null>(null);

	// tracks that can carry audio into the mix (mirrors the export collector:
	// linked A/V pairs route their audio through the audio-track clip, so the
	// video track of a pair is not shown as a separate channel)
	function isAudioCapableTrack(track: Track, all: Track[], assets: MediaAsset[]): boolean {
		if (track.type === 'audio') return true;
		if (track.type !== 'video') return false;
		const assetsById = new Map(assets.map((a) => [a.id, a]));
		const audioInstanceIds: string[] = [];
		for (const t of all) {
			if (t.type !== 'audio') continue;
			for (const clip of t.clips) {
				if (clip.sourceInstanceId) audioInstanceIds.push(clip.sourceInstanceId);
			}
		}
		return track.clips.some((clip) => {
			if (!clip.assetId) return false;
			const asset = assetsById.get(clip.assetId);
			if (!asset) return false;
			if (asset.kind !== 'video' && asset.kind !== 'audio') return false;
			if (asset.playbackSupported === false) return false;
			if (clip.sourceInstanceId && audioInstanceIds.includes(clip.sourceInstanceId)) return false;
			return true;
		});
	}

	const audioTracks = $derived(
		tracks.filter((track) => isAudioCapableTrack(track, tracks, mediaAssets))
	);

	function panLabel(pan: number): string {
		if (pan < -0.05) return `${Math.round(pan * 100)}% L`;
		if (pan > 0.05) return `${Math.round(pan * 100)}% R`;
		return 'C';
	}

	let rafId = 0;

	// VU meters: poll the engine analysers once per frame and write the bar
	// heights directly to the DOM so meters stay smooth without re-rendering
	// the panel at 60fps.
	$effect(() => {
		const tick = () => {
			rafId = requestAnimationFrame(tick);
			const root = rootEl;
			if (!root) return;
			const bars = root.querySelectorAll<HTMLElement>('[data-vu]');
			for (const bar of bars) {
				const trackId = bar.dataset.vu;
				const channel = bar.dataset.channel === 'r' ? 'right' : 'left';
				let level = 0;
				if (trackId === '__master__') {
					level = audioEngine.getMasterLevels()?.[channel] ?? 0;
				} else if (trackId) {
					level = audioEngine.getTrackLevels(trackId)?.[channel] ?? 0;
				}
				bar.style.height = level <= 0 ? '0%' : `${Math.max(4, Math.round(level * 100))}%`;
			}
		};
		rafId = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(rafId);
	});
</script>

<div
	data-audio-mixer
	class="absolute top-2 right-2 bottom-2 z-30 flex max-h-[346px] w-[384px] max-w-[calc(100%-16px)] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-hw-dialog select-none"
	bind:this={rootEl}
>
	<div class="flex h-7 shrink-0 items-center justify-between border-b border-border px-3">
		<span class="text-xs font-medium text-foreground">{t('mixer')}</span>
		<div class="flex items-center gap-0.5">
			<ContextHelp topic="mixer" align="end" />
			<button
				class="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
				aria-label={t('closeAudioMixer')}
				onclick={onClose}
			>
				<Icon icon="X" class="size-4" />
			</button>
		</div>
	</div>

	<div class="flex min-h-0 flex-1 items-start divide-x divide-border overflow-auto">
		{#each audioTracks as track (track.id)}
			{@const activePresetId = getActiveMixerEffectPresetId(track.effects)}
			<div class="flex w-36 shrink-0 flex-col items-center gap-0.5 px-2.5 py-0.5">
				<div
					class="w-full shrink-0 truncate text-center text-xs leading-tight font-medium text-foreground"
					title={track.name}
				>
					{track.name}
				</div>

				<label class="flex w-full shrink-0 items-center gap-1">
					<span class="text-[10px] leading-none text-muted-foreground">{t('mixerPreset')}</span>
					<select
						value={activePresetId ?? ''}
						aria-label={t('mixerPresetAria', { track: track.name })}
						title={t('mixerPresetAria', { track: track.name })}
						data-mixer-preset-select={track.id}
						data-mixer-preset-active={activePresetId ?? ''}
						class={cn(
							'h-6 min-w-0 flex-1 rounded-md border bg-background px-1 text-[11px] text-foreground outline-none focus:ring-1 focus:ring-ring',
							activePresetId ? 'border-primary' : 'border-border'
						)}
						onchange={(event) => handlePresetChange(track, event)}
					>
						<option value="" disabled={activePresetId !== null}>
							{t('mixerPresetCustom')}
						</option>
						{#each MIXER_EFFECT_PRESETS as preset (preset.id)}
							<option value={preset.id}>{t(preset.labelKey)}</option>
						{/each}
					</select>
				</label>

				<div class="flex h-6 shrink-0 items-end gap-1">
					<div class="relative h-full w-1.5 overflow-hidden rounded-sm bg-muted">
						<div
							data-vu={track.id}
							data-channel="l"
							class="absolute inset-x-0 bottom-0 bg-primary"
							style="height: 0%"
						></div>
					</div>
					<div class="relative h-full w-1.5 overflow-hidden rounded-sm bg-muted">
						<div
							data-vu={track.id}
							data-channel="r"
							class="absolute inset-x-0 bottom-0 bg-primary"
							style="height: 0%"
						></div>
					</div>
				</div>

				<span class="h-3 shrink-0 text-xs leading-3 text-muted-foreground tabular-nums"
					>{panLabel(track.pan ?? 0)}</span
				>
				<input
					type="range"
					min="-1"
					max="1"
					step="0.01"
					value={track.pan ?? 0}
					aria-label={t('trackPanAria', { track: track.name })}
					class="h-1 w-full shrink-0 cursor-pointer accent-primary"
					oninput={(e) => onTrackPan(track.id, Number((e.currentTarget as HTMLInputElement).value))}
				/>

				<MixerFader
					value={track.volume ?? 1}
					min={0}
					max={TRACK_VOLUME_MAX}
					oninput={(v) => onTrackVolume(track.id, v)}
					ariaLabel={t('trackVolumeAria', { track: track.name })}
				/>

				<div
					class="grid w-full shrink-0 grid-cols-3 gap-1"
					role="group"
					aria-label={t('trackEqualizerAria', { track: track.name })}
				>
					{#each eqBands as band (band.key)}
						<label class="flex flex-col items-center gap-1">
							<span
								class="text-[11px] leading-none font-medium text-muted-foreground tabular-nums"
							>
								{band.label}
								{formatDb(trackFx(track)[band.key])}
							</span>
							<input
								type="range"
								min="-12"
								max="12"
								step="1"
								value={trackFx(track)[band.key]}
								title={t('xBandEqValue', { band: band.label, value: formatDb(trackFx(track)[band.key]) })}
								aria-label={t('bandEq', { track: track.name, band: band.label })}
								class="h-1 w-full cursor-pointer accent-primary"
								oninput={(e) => handleEqInput(track, band.key, e)}
							/>
						</label>
					{/each}
				</div>

				<div
					class="grid w-full shrink-0 grid-cols-2 gap-1 border-t border-border pt-1.5"
					role="group"
					aria-label={t('trackCompressorAria', { track: track.name })}
				>
					<label class="flex flex-col items-center gap-1">
						<span
							class="text-[11px] leading-none font-medium text-muted-foreground tabular-nums"
						>
							Th {Math.round(trackFx(track).compressorThreshold)}dB
						</span>
						<input
							type="range"
							min="-60"
							max="0"
							step="1"
							value={trackFx(track).compressorThreshold}
							title={t('compressorThreshold', { value: Math.round(trackFx(track).compressorThreshold) })}
							aria-label={t('compressorThresholdAria', { track: track.name })}
							class="h-1 w-full cursor-pointer accent-primary"
							oninput={(e) => handleCompInput(track, 'compressorThreshold', e)}
						/>
					</label>
					<label class="flex flex-col items-center gap-1">
						<span
							class="text-[11px] leading-none font-medium text-muted-foreground tabular-nums"
						>
							Ra {trackFx(track).compressorRatio.toFixed(1)}:1
						</span>
						<input
							type="range"
							min="1"
							max="20"
							step="0.5"
							value={trackFx(track).compressorRatio}
							title={t('compressorRatio', { ratio: trackFx(track).compressorRatio })}
							aria-label={t('compressorRatioAria', { track: track.name })}
							class="h-1 w-full cursor-pointer accent-primary"
							oninput={(e) => handleCompInput(track, 'compressorRatio', e)}
						/>
					</label>
				</div>

				<label class="flex w-full shrink-0 flex-col items-center gap-1">
					<span
						class="text-[11px] leading-none font-medium text-muted-foreground tabular-nums"
					>
						Rev {Math.round(trackFx(track).reverbAmount)}%
					</span>
					<input
						type="range"
						min="0"
						max="100"
						step="1"
						value={trackFx(track).reverbAmount}
						title={t('reverb', { value: Math.round(trackFx(track).reverbAmount) })}
						aria-label={t('reverbAmountAria', { track: track.name })}
						class="h-1 w-full cursor-pointer accent-primary"
						oninput={(e) => handleReverbInput(track, e)}
					/>
				</label>

				<div class="flex w-full shrink-0 items-center justify-between gap-1 border-t border-border pt-1.5">
					<div class="flex items-center gap-0.5">
						<button
							class={cn(
								'flex size-6 items-center justify-center rounded-md transition-colors hover:bg-accent',
								track.muted ? 'text-destructive' : 'text-muted-foreground hover:text-foreground'
							)}
							aria-label={track.muted ? t('unmuteX', { name: track.name }) : t('muteX', { name: track.name })}
							onclick={() => onToggleMute(track.id)}
						>
							{#if track.muted}
								<Icon icon="VolumeX" class="size-3.5" />
							{:else}
								<Icon icon="Volume2" class="size-3.5" />
							{/if}
						</button>
						<button
							class="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
							aria-label={t('resetX2', { name: track.name })}
							title={t('resetVolumePanMuteAndEffects')}
							onclick={() => onResetTrack(track.id)}
						>
							<Icon icon="RotateCcw" class="size-3.5" />
						</button>
					</div>
					<span class="text-xs text-muted-foreground tabular-nums"
						>{Math.round((track.volume ?? 1) * 100)}%</span
					>
				</div>
			</div>
		{/each}

		{#if audioTracks.length === 0}
			<div class="flex flex-1 items-center justify-center px-4 text-xs text-muted-foreground">
				{t('noAudioAddAClipWithAudioToSeeMixerChannels')}
			</div>
		{/if}

		<div class="flex w-36 shrink-0 flex-col items-center gap-0.5 px-2.5 py-0.5">
			<div
				class="w-full shrink-0 truncate text-center text-xs leading-tight font-medium text-foreground"
			>
				{t('master')}
			</div>

			<div class="flex h-6 shrink-0 items-end gap-1">
				<div class="relative h-full w-1.5 overflow-hidden rounded-sm bg-muted">
					<div
						data-vu="__master__"
						data-channel="l"
						class="absolute inset-x-0 bottom-0 bg-primary"
						style="height: 0%"
					></div>
				</div>
				<div class="relative h-full w-1.5 overflow-hidden rounded-sm bg-muted">
					<div
						data-vu="__master__"
						data-channel="r"
						class="absolute inset-x-0 bottom-0 bg-primary"
						style="height: 0%"
					></div>
				</div>
			</div>

			<span class="h-3 shrink-0 text-xs leading-3 text-muted-foreground tabular-nums"
				>{Math.round(masterVolume * 100)}%</span
			>
			<MixerFader
				value={masterVolume}
				min={0}
				max={MASTER_VOLUME_MAX}
				oninput={onMasterVolume}
				ariaLabel={t('masterVolume')}
			/>

			<div class="flex w-full shrink-0 items-center justify-between gap-1 border-t border-border pt-1.5">
				<button
					class="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
					aria-label={t('resetMaster')}
					title={t('resetMasterVolume')}
					onclick={onResetMaster}
				>
					<Icon icon="RotateCcw" class="size-3.5" />
				</button>
				<span class="text-xs text-muted-foreground tabular-nums"
					>{Math.round(masterVolume * 100)}%</span
				>
			</div>
		</div>

		<div class="flex w-64 shrink-0 flex-col gap-1.5 px-3 py-1" data-loudness-panel>
			<div class="flex shrink-0 items-center justify-between gap-2">
				<label
					class="text-xs leading-tight font-medium text-foreground"
					for="loudness-normalization"
				>
					{t('loudnessNormalization')}
				</label>
				<Switch.Root
					id="loudness-normalization"
					size="sm"
					checked={loudnessEnabled}
					onCheckedChange={onLoudnessEnabledChange}
					aria-label={t('loudnessNormalization')}
				/>
			</div>

			<label class="flex shrink-0 flex-col gap-1">
				<span class="text-xs leading-none text-muted-foreground">{t('loudnessTarget')}</span>
				<select
					value={loudnessTargetLufs}
					aria-label={t('loudnessTarget')}
					data-loudness-target
					class="h-7 w-full rounded-md border border-border bg-background px-1.5 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
					onchange={(event) => onLoudnessTargetChange(Number(event.currentTarget.value))}
				>
					{#each LOUDNESS_PRESETS as preset (preset.id)}
						<option value={preset.targetLufs}>{loudnessPresetLabel(preset.id)}</option>
					{/each}
				</select>
			</label>

			<div class="flex shrink-0 items-center justify-between gap-2 border-t border-border pt-2 text-xs tabular-nums">
				<span class="text-muted-foreground">{t('measuredLoudness')}</span>
				<span
					class="font-medium text-foreground"
					data-loudness-measured
					data-loudness-status={loudnessStatus}
				>
					{loudnessStatusLabel}
				</span>
			</div>

			<div class="flex shrink-0 items-center justify-between gap-2 text-xs tabular-nums">
				<span class="text-muted-foreground">{t('loudnessGain')}</span>
				<span class="font-medium text-foreground" data-loudness-gain>
					{formatGainDb(loudnessGainDb)}
				</span>
			</div>

			<button
				type="button"
				class="h-7 w-full shrink-0 rounded-md border border-border bg-card px-2 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
				data-loudness-measure
				disabled={loudnessMeasuring}
				onclick={onMeasureLoudness}
			>
				{loudnessMeasuring ? t('measuringLoudness') : t('measureLoudness')}
			</button>
		</div>
		<div class="flex w-64 shrink-0 flex-col gap-1.5 px-3 py-1" data-peak-limiter-panel>
			<div class="flex shrink-0 items-center justify-between gap-2">
				<label class="text-xs leading-tight font-medium text-foreground" for="peak-limiter-enabled">
					{t('peakLimiter')}
				</label>
				<Switch.Root
					id="peak-limiter-enabled"
					size="sm"
					checked={peakLimiterEnabled}
					onCheckedChange={onPeakLimiterEnabledChange}
					aria-label={t('peakLimiter')}
				/>
			</div>

			<label class="flex shrink-0 flex-col gap-1.5 border-t border-border pt-2">
				<span
					class="flex items-center justify-between gap-2 text-xs leading-none text-muted-foreground"
				>
					<span>{t('peakLimiterCeiling')}</span>
					<span class="font-medium text-foreground tabular-nums" data-peak-limiter-ceiling-value>
						{formatCeilingDb(peakLimiterCeilingDb)}
					</span>
				</span>
				<input
					type="range"
					min={PEAK_LIMITER_MIN_CEILING_DB}
					max={PEAK_LIMITER_MAX_CEILING_DB}
					step="0.1"
					value={peakLimiterCeilingDb}
					disabled={!peakLimiterEnabled}
					aria-label={t('peakLimiterCeiling')}
					data-peak-limiter-ceiling
					class="h-1 w-full cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
					oninput={(event) => onPeakLimiterCeilingChange(Number(event.currentTarget.value))}
				/>
			</label>

			<p class="text-[11px] leading-snug text-muted-foreground">{t('peakLimiterHint')}</p>
		</div>
	</div>
</div>
