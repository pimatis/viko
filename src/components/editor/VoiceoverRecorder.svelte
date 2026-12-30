<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { browser } from '$app/environment';
	import Icon from '$lib/icons/Icon.svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Switch from '$lib/components/ui/switch';
	import DeviceSelect from './DeviceSelect.svelte';
	import { cn } from '$lib/utils';
	import { t } from '$lib/i18n/index.svelte';
	import {
		type DeviceOption,
		isDeviceUnavailableError,
		isPermissionDeniedError,
		listDeviceOptions,
		mediaErrorName,
		readDevicePreference,
		resolveDeviceSelection,
		withDeviceId,
		writeDevicePreference
	} from '$lib/editor/media-devices';
	import {
		RECORDING_COUNTDOWN_SECONDS,
		readRecordingCountdownPreference,
		writeRecordingCountdownPreference
	} from '$lib/editor/recording-countdown';
	import { readDuckPreviewPreference, writeDuckPreviewPreference } from '$lib/editor/preview-audio';
	import { previewAudio } from '$lib/editor/preview-audio.svelte';

	type RecordedVoiceover = {
		blob: Blob;
		duration: number;
		startTime: number;
	};

	type Phase =
		| 'idle'
		| 'requesting'
		| 'ready'
		| 'countdown'
		| 'recording'
		| 'processing'
		| 'error';

	type Props = {
		recording?: boolean;
		currentTime?: number;
		onRecorded?: (result: RecordedVoiceover) => void | Promise<void>;
	};

	let { recording = $bindable(false), currentTime = 0, onRecorded = () => {} }: Props = $props();

	const MIME_CANDIDATES = [
		'audio/webm;codecs=opus',
		'audio/webm',
		'audio/ogg;codecs=opus',
		'audio/mp4'
	];
	const COUNTDOWN_SECONDS = RECORDING_COUNTDOWN_SECONDS;
	const LEVEL_FLOOR_DB = -60;
	const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
		echoCancellation: true,
		noiseSuppression: true,
		autoGainControl: true
	};

	let phase = $state<Phase>('idle');
	let countdown = $state(0);
	let elapsed = $state(0);
	let level = $state(0);
	let errorMessage = $state<string | null>(null);
	let microphoneOptions = $state<DeviceOption[]>([]);
	let selectedMicrophoneId = $state('');
	let microphoneMissing = $state(false);
	let switching = $state(false);
	let duckPreview = $state(true);
	let countdownEnabled = $state(false);

	let stopDeviceChangeListener: (() => void) | null = null;

	let stream: MediaStream | null = null;
	let mediaRecorder: MediaRecorder | null = null;
	let meterContext: AudioContext | null = null;
	let analyser: AnalyserNode | null = null;
	let meterData: Float32Array<ArrayBuffer> | null = null;
	let rafId: number | null = null;
	let countdownTimer: number | null = null;
	let chunks: BlobPart[] = [];
	let session = 0;
	let recordingStartedAt = 0;
	let recordingStartTime = 0;
	let stoppedDuration = 0;
	let finishing = false;
	let recorderMimeType = 'audio/webm';

	let panelTitle = $derived(
		phase === 'error'
			? t('voiceoverErrorTitle')
			: phase === 'recording'
				? t('voiceoverRecording')
				: t('voiceoverTitle')
	);

	function stopRaf() {
		if (rafId !== null) {
			window.cancelAnimationFrame(rafId);
			rafId = null;
		}
	}

	function clearCountdownTimer() {
		if (countdownTimer !== null) {
			window.clearTimeout(countdownTimer);
			countdownTimer = null;
		}
	}

	function cleanupStream() {
		stopRaf();
		clearCountdownTimer();
		if (mediaRecorder) {
			mediaRecorder.ondataavailable = null;
			mediaRecorder.onstop = null;
			mediaRecorder.onerror = null;
			mediaRecorder = null;
		}
		if (stream) {
			for (const track of stream.getTracks()) track.stop();
			stream = null;
		}
		analyser = null;
		meterData = null;
		if (meterContext) {
			const context = meterContext;
			meterContext = null;
			void context.close().catch(() => {});
		}
	}

	function stopMeterLoop() {
		stopRaf();
		level = 0;
	}

	function wait(ms: number): Promise<void> {
		return new Promise((resolve) => {
			countdownTimer = window.setTimeout(() => {
				countdownTimer = null;
				resolve();
			}, ms);
		});
	}

	function measureLevel() {
		if (!analyser || !meterData) {
			level = 0;
			return;
		}
		analyser.getFloatTimeDomainData(meterData);
		let sum = 0;
		for (let index = 0; index < meterData.length; index += 1) {
			const sample = meterData[index];
			sum += sample * sample;
		}
		const rms = Math.sqrt(sum / meterData.length);
		if (rms <= 0) {
			level = 0;
			return;
		}
		const db = 20 * Math.log10(rms);
		level = Math.min(1, Math.max(0, (db - LEVEL_FLOOR_DB) / -LEVEL_FLOOR_DB));
	}

	function tick() {
		rafId = null;
		if (phase !== 'ready' && phase !== 'countdown' && phase !== 'recording') return;
		measureLevel();
		if (phase === 'recording') {
			elapsed = Math.max(0, (performance.now() - recordingStartedAt) / 1000);
		}
		rafId = window.requestAnimationFrame(tick);
	}

	function startMeterLoop() {
		if (rafId !== null) return;
		rafId = window.requestAnimationFrame(tick);
	}

	function setupMeter(activeStream: MediaStream) {
		try {
			const AudioContextCtor = window.AudioContext;
			if (!AudioContextCtor) return;
			const context = new AudioContextCtor();
			meterContext = context;
			void context.resume().catch(() => {});
			const source = context.createMediaStreamSource(activeStream);
			const node = context.createAnalyser();
			node.fftSize = 1024;
			node.smoothingTimeConstant = 0.2;
			source.connect(node);
			analyser = node;
			meterData = new Float32Array(node.fftSize);
		} catch {
			analyser = null;
			meterData = null;
		}
	}

	function mapMicrophoneError(error: unknown): string {
		const name = mediaErrorName(error);
		if (
			name === 'NotAllowedError' ||
			name === 'PermissionDeniedError' ||
			name === 'SecurityError'
		) {
			return t('voiceoverPermissionDenied');
		}
		if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
			return t('voiceoverNoMicrophone');
		}
		if (name === 'NotReadableError' || name === 'TrackStartError') {
			return t('voiceoverMicBusy');
		}
		return t('voiceoverStartFailed');
	}

	function storage(): Storage | null {
		if (!browser) return null;
		try {
			return window.localStorage;
		} catch {
			return null;
		}
	}

	async function readDeviceLists() {
		let devices: MediaDeviceInfo[] = [];
		try {
			if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
				devices = await navigator.mediaDevices.enumerateDevices();
			}
		} catch {
			devices = [];
		}
		microphoneOptions = listDeviceOptions(devices, 'microphone', (n) =>
			t('deviceMicrophoneName', { n })
		);
		return { microphoneOptions };
	}

	async function refreshDeviceLists(): Promise<{ microphoneMissing: boolean }> {
		const lists = await readDeviceLists();
		let microphoneFellBack = false;
		const microphone = resolveDeviceSelection(lists.microphoneOptions, selectedMicrophoneId);
		if (microphone.missing) {
			selectedMicrophoneId = '';
			microphoneMissing = true;
			writeDevicePreference(storage(), 'microphone', '');
			microphoneFellBack = true;
		}
		return { microphoneMissing: microphoneFellBack };
	}

	async function handleDeviceChange() {
		const refreshed = await refreshDeviceLists();
		if (phase === 'ready' && refreshed.microphoneMissing) {
			await restartPreview();
		}
	}

	async function acquireMicrophoneStream(): Promise<MediaStream> {
		const mediaDevices = navigator.mediaDevices;
		const attempt = (microphoneId: string) =>
			mediaDevices.getUserMedia({ audio: withDeviceId(AUDIO_CONSTRAINTS, microphoneId) });
		try {
			return await attempt(selectedMicrophoneId);
		} catch (error) {
			if (isPermissionDeniedError(error)) throw error;
			if (isDeviceUnavailableError(error) && selectedMicrophoneId) {
				const refreshed = await refreshDeviceLists();
				if (!refreshed.microphoneMissing) {
					selectedMicrophoneId = '';
					microphoneMissing = true;
					writeDevicePreference(storage(), 'microphone', '');
				}
				return attempt(selectedMicrophoneId);
			}
			throw error;
		}
	}

	async function restartPreview() {
		if (phase !== 'ready') return;
		session += 1;
		const activeSession = session;
		switching = true;
		cleanupStream();
		level = 0;
		try {
			const activeStream = await acquireMicrophoneStream();
			if (activeSession !== session) {
				for (const track of activeStream.getTracks()) track.stop();
				return;
			}
			stream = activeStream;
			setupMeter(activeStream);
			startMeterLoop();
			await refreshDeviceLists();
		} catch (error) {
			if (activeSession !== session) return;
			fail(mapMicrophoneError(error));
		} finally {
			if (activeSession === session) switching = false;
		}
	}

	function handleMicrophoneChange(deviceId: string) {
		selectedMicrophoneId = deviceId;
		microphoneMissing = false;
		writeDevicePreference(storage(), 'microphone', deviceId);
		if (phase === 'ready') void restartPreview();
	}

	function handleDuckPreviewChange(enabled: boolean) {
		duckPreview = enabled;
		writeDuckPreviewPreference(storage(), enabled);
		if (phase !== 'recording') return;
		if (enabled) previewAudio.duckForRecording();
		else previewAudio.restoreAfterRecording();
	}

	function handleCountdownChange(enabled: boolean) {
		countdownEnabled = enabled;
		writeRecordingCountdownPreference(storage(), enabled);
	}

	function startRecordingFlow() {
		if (phase !== 'ready' || !stream || switching) return;
		if (countdownEnabled) void startCountdown();
		else beginRecording();
	}

	function fail(message: string) {
		previewAudio.restoreAfterRecording();
		cleanupStream();
		phase = 'error';
		switching = false;
		recording = false;
		errorMessage = message;
		countdown = 0;
		elapsed = 0;
		level = 0;
		finishing = false;
	}

	function pickMimeType(): string {
		if (typeof MediaRecorder === 'undefined') return '';
		const supported = MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type));
		return supported ?? '';
	}

	function beginRecording() {
		if (!stream) {
			fail(t('voiceoverStartFailed'));
			return;
		}
		chunks = [];
		recorderMimeType = pickMimeType() || 'audio/webm';
		let recorder: MediaRecorder;
		try {
			recorder = recorderMimeType
				? new MediaRecorder(stream, { mimeType: recorderMimeType })
				: new MediaRecorder(stream);
		} catch {
			fail(t('voiceoverStartFailed'));
			return;
		}
		recorderMimeType = recorder.mimeType || recorderMimeType;
		mediaRecorder = recorder;
		recorder.ondataavailable = (event) => {
			if (event.data.size > 0) chunks.push(event.data);
		};
		recorder.onerror = () => {
			if (phase === 'recording') fail(t('voiceoverStartFailed'));
		};
		recorder.onstop = () => {
			void finishRecording();
		};

		recordingStartTime = Math.max(0, currentTime);
		recordingStartedAt = performance.now();
		stoppedDuration = 0;
		finishing = false;
		elapsed = 0;
		countdown = 0;
		phase = 'recording';
		recording = true;
		try {
			recorder.start(250);
		} catch {
			fail(t('voiceoverStartFailed'));
			return;
		}
		if (duckPreview) previewAudio.duckForRecording();
		startMeterLoop();
	}

	export async function start() {
		if (
			phase === 'requesting' ||
			phase === 'ready' ||
			phase === 'countdown' ||
			phase === 'recording' ||
			phase === 'processing'
		) {
			return;
		}
		session += 1;
		const activeSession = session;
		cleanupStream();
		errorMessage = null;
		countdown = 0;
		elapsed = 0;
		level = 0;
		finishing = false;
		recording = false;
		switching = false;
		microphoneMissing = false;
		countdownEnabled = readRecordingCountdownPreference(storage());

		if (
			typeof navigator === 'undefined' ||
			!navigator.mediaDevices?.getUserMedia ||
			typeof MediaRecorder === 'undefined'
		) {
			fail(t('voiceoverUnsupported'));
			return;
		}

		phase = 'requesting';
		try {
			const activeStream = await acquireMicrophoneStream();
			if (activeSession !== session) {
				for (const track of activeStream.getTracks()) track.stop();
				return;
			}
			stream = activeStream;
			setupMeter(activeStream);
			phase = 'ready';
			startMeterLoop();
			await refreshDeviceLists();
		} catch (error) {
			if (activeSession !== session) return;
			fail(mapMicrophoneError(error));
		}
	}

	async function startCountdown() {
		if (phase !== 'ready' || !stream || switching) return;
		session += 1;
		const activeSession = session;
		phase = 'countdown';
		countdown = COUNTDOWN_SECONDS;
		startMeterLoop();

		for (let remaining = COUNTDOWN_SECONDS; remaining > 0; remaining -= 1) {
			await wait(1000);
			if (activeSession !== session || phase !== 'countdown') return;
			countdown = remaining - 1;
		}
		if (activeSession !== session || phase !== 'countdown') return;
		beginRecording();
	}

	export function stop() {
		if (phase === 'requesting' || phase === 'countdown') {
			cancel();
			return;
		}
		if (phase !== 'recording' || !mediaRecorder) return;
		if (mediaRecorder.state === 'inactive') return;
		stoppedDuration = Math.max(stoppedDuration, elapsed);
		previewAudio.restoreAfterRecording();
		stopMeterLoop();
		recording = false;
		phase = 'processing';
		try {
			mediaRecorder.stop();
		} catch {
			void finishRecording();
		}
	}

	export function cancel() {
		previewAudio.restoreAfterRecording();
		session += 1;
		cleanupStream();
		chunks = [];
		phase = 'idle';
		switching = false;
		microphoneMissing = false;
		recording = false;
		errorMessage = null;
		countdown = 0;
		elapsed = 0;
		level = 0;
		stoppedDuration = 0;
		finishing = false;
	}

	async function finishRecording() {
		if (finishing) return;
		finishing = true;
		previewAudio.restoreAfterRecording();
		const duration = Math.max(stoppedDuration, elapsed, 0);
		const blobType = recorderMimeType || 'audio/webm';
		const blob = new Blob(chunks, { type: blobType });
		const startTime = recordingStartTime;
		chunks = [];
		cleanupStream();
		level = 0;
		recording = false;

		if (blob.size <= 0 || duration <= 0) {
			fail(t('voiceoverStartFailed'));
			return;
		}

		phase = 'processing';
		try {
			await onRecorded({ blob, duration, startTime });
			if (phase === 'processing') {
				phase = 'idle';
				elapsed = 0;
			}
		} catch {
			fail(t('voiceoverSaveFailed'));
			return;
		}
		finishing = false;
	}

	function closePanel() {
		cancel();
	}

	function formatElapsed(seconds: number): string {
		const safe = Math.max(0, seconds);
		const minutes = Math.floor(safe / 60);
		const wholeSeconds = Math.floor(safe % 60);
		const tenths = Math.floor((safe - Math.floor(safe)) * 10);
		return `${String(minutes).padStart(2, '0')}:${String(wholeSeconds).padStart(2, '0')}.${tenths}`;
	}

	onMount(() => {
		selectedMicrophoneId = readDevicePreference(storage(), 'microphone');
		duckPreview = readDuckPreviewPreference(storage());
		countdownEnabled = readRecordingCountdownPreference(storage());
		void refreshDeviceLists();
		const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
		if (!mediaDevices?.addEventListener) return;
		const onDeviceChange = () => void handleDeviceChange();
		mediaDevices.addEventListener('devicechange', onDeviceChange);
		stopDeviceChangeListener = () => mediaDevices.removeEventListener('devicechange', onDeviceChange);
	});

	onDestroy(() => {
		stopDeviceChangeListener?.();
		stopDeviceChangeListener = null;
		session += 1;
		previewAudio.restoreAfterRecording();
		cleanupStream();
	});
</script>

{#if phase !== 'idle'}
	<section
		data-voiceover-panel
		data-voiceover-phase={phase}
		role={phase === 'error' ? 'alert' : 'status'}
		aria-live="polite"
		class="fixed top-14 left-1/2 z-[96] w-[min(25rem,calc(100vw-1rem))] -translate-x-1/2 rounded-xl border border-border bg-card p-3 shadow-hw-dialog"
	>
		<div class="flex items-start gap-2.5">
			<span
				class={cn(
					'flex size-8 shrink-0 items-center justify-center rounded-lg',
					phase === 'recording'
						? 'bg-destructive/15 text-destructive'
						: phase === 'error'
							? 'bg-destructive/10 text-destructive'
							: 'bg-muted text-muted-foreground'
				)}
			>
				<Icon
					icon={phase === 'error' ? 'TriangleAlert' : 'Mic'}
					class={cn('size-4', phase === 'recording' && 'animate-pulse')}
				/>
			</span>
			<div class="min-w-0 flex-1">
				<div class="flex items-center justify-between gap-2">
					<p class="text-xs font-medium text-foreground">{panelTitle}</p>
					{#if phase === 'countdown' || phase === 'requesting' || phase === 'recording' || phase === 'error'}
						<button
							type="button"
							class="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
							onclick={closePanel}
							aria-label={t('close')}
							title={t('close')}
						>
							<Icon icon="X" class="size-3.5" />
						</button>
					{/if}
				</div>

				{#if phase === 'requesting'}
					<p class="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
						<Icon icon="Loader2" class="size-3.5 animate-spin" />
						{t('voiceoverRequesting')}
					</p>
				{:else if phase === 'ready'}
					<div
						role="meter"
						aria-label={t('voiceoverInputLevel')}
						aria-valuemin={0}
						aria-valuemax={1}
						aria-valuenow={Number(level.toFixed(2))}
						class="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted"
					>
						<div
							data-voiceover-level={level.toFixed(2)}
							class={cn(
								'h-full rounded-full transition-[width] duration-75',
								level > 0.85 ? 'bg-destructive' : 'bg-primary'
							)}
							style="width: {Math.round(level * 100)}%"
						></div>
					</div>
					<div class="mt-2">
						<DeviceSelect
							kind="microphone"
							options={microphoneOptions}
							value={selectedMicrophoneId}
							missing={microphoneMissing}
							disabled={switching}
							onchange={handleMicrophoneChange}
						/>
					</div>
					<div class="mt-2 flex items-center justify-between gap-2">
						<label
							for="voiceover-countdown"
							class="min-w-0 cursor-pointer text-xs leading-snug text-muted-foreground"
						>
							{t('recordingCountdown')}
						</label>
						<Switch.Root
							id="voiceover-countdown"
							size="sm"
							checked={countdownEnabled}
							onCheckedChange={handleCountdownChange}
							aria-label={t('recordingCountdown')}
							data-voiceover-countdown-toggle
						/>
					</div>
					<div class="mt-2.5 flex items-center gap-1.5">
						<Button
							size="sm"
							class="flex-1 gap-1.5 text-xs"
							disabled={switching}
							onclick={startRecordingFlow}
							data-voiceover-start-recording
						>
							<Icon icon="Play" class="size-3 text-current" />
							{t('voiceoverStartRecording')}
						</Button>
						<Button
							variant="outline"
							size="sm"
							class="text-xs"
							disabled={switching}
							onclick={closePanel}
						>
							{t('cancel')}
						</Button>
					</div>
				{:else if phase === 'countdown'}
					<div class="mt-1 flex items-center gap-3">
						<span
							data-voiceover-countdown={countdown}
							class="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-medium text-primary-foreground tabular-nums"
						>
							{countdown}
						</span>
						<p class="text-xs text-muted-foreground">
							{t('voiceoverCountdown', { seconds: countdown })}
						</p>
					</div>
					<Button
						variant="outline"
						size="sm"
						class="mt-2.5 w-full text-xs"
						onclick={closePanel}
						data-voiceover-cancel
					>
						{t('cancel')}
					</Button>
				{:else if phase === 'recording'}
					<div class="mt-1 flex items-center justify-between gap-3">
						<span
							data-voiceover-elapsed={elapsed.toFixed(2)}
							class="text-lg font-medium text-foreground tabular-nums"
						>
							{formatElapsed(elapsed)}
						</span>
						<span class="flex items-center gap-1.5 text-xs font-medium text-destructive">
							<span class="size-2 animate-pulse rounded-full bg-destructive"></span>
							{t('voiceoverLive')}
						</span>
					</div>
					<div
						role="meter"
						aria-label={t('voiceoverInputLevel')}
						aria-valuemin={0}
						aria-valuemax={1}
						aria-valuenow={Number(level.toFixed(2))}
						class="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted"
					>
						<div
							data-voiceover-level={level.toFixed(2)}
							class={cn(
								'h-full rounded-full transition-[width] duration-75',
								level > 0.85 ? 'bg-destructive' : 'bg-primary'
							)}
							style="width: {Math.round(level * 100)}%"
						></div>
					</div>
					<p class="mt-2 flex items-start gap-1.5 text-xs leading-snug text-muted-foreground">
						<Icon icon="VolumeX" class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
						{t('voiceoverHeadphones')}
					</p>
					<Button
						variant="destructive"
						size="sm"
						class="mt-2.5 w-full gap-1.5 text-xs"
						onclick={stop}
					>
						<Icon icon="Square" class="size-3 text-current" />
						{t('voiceoverStop')}
					</Button>
				{:else if phase === 'processing'}
					<p class="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
						<Icon icon="Loader2" class="size-3.5 animate-spin" />
						{t('voiceoverProcessing')}
					</p>
				{:else if phase === 'error'}
					<p class="mt-1 text-xs leading-snug text-destructive">{errorMessage}</p>
					<div class="mt-2.5 flex items-center gap-1.5">
						<Button size="sm" variant="secondary" class="text-xs" onclick={() => void start()}>
							{t('retry')}
						</Button>
						<Button size="sm" variant="ghost" class="text-xs" onclick={closePanel}>
							{t('close')}
						</Button>
					</div>
				{/if}
				{#if phase === 'ready' || phase === 'countdown' || phase === 'recording'}
					<div class="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2">
						<label
							for="voiceover-duck-preview"
							class="min-w-0 cursor-pointer text-xs leading-snug text-muted-foreground"
						>
							{t('voiceoverDuckPreview')}
						</label>
						<Switch.Root
							id="voiceover-duck-preview"
							size="sm"
							checked={duckPreview}
							onCheckedChange={handleDuckPreviewChange}
							aria-label={t('voiceoverDuckPreview')}
							data-voiceover-duck-preview
						/>
					</div>
				{/if}
				{#if phase === 'recording' && previewAudio.ducked}
					<p
						data-voiceover-preview-ducked
						class="mt-2 flex items-start gap-1.5 text-xs leading-snug text-muted-foreground"
					>
						<Icon icon="VolumeX" class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
						{t('voiceoverPreviewDucked')}
					</p>
				{/if}
			</div>
		</div>
	</section>
{/if}
