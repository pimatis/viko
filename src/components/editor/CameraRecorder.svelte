<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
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

	type RecordedCamera = {
		blob: Blob;
		duration: number;
		startTime: number;
		width: number | null;
		height: number | null;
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
		currentTime?: number;
		onRecorded?: (result: RecordedCamera) => void | Promise<void>;
	};

	let { currentTime = 0, onRecorded = () => {} }: Props = $props();

	const MIME_CANDIDATES = [
		'video/webm;codecs=vp9,opus',
		'video/webm;codecs=vp8,opus',
		'video/webm;codecs=vp9',
		'video/webm;codecs=vp8',
		'video/webm',
		'video/mp4'
	];
	const COUNTDOWN_SECONDS = RECORDING_COUNTDOWN_SECONDS;
	const VIDEO_CONSTRAINTS: MediaTrackConstraints = {
		width: { ideal: 1280 },
		height: { ideal: 720 }
	};
	const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
		echoCancellation: true,
		noiseSuppression: true,
		autoGainControl: true
	};

	let phase = $state<Phase>('idle');
	let countdown = $state(0);
	let elapsed = $state(0);
	let errorMessage = $state<string | null>(null);
	let audioFallback = $state(false);
	let previewEl = $state<HTMLVideoElement | null>(null);
	let cameraOptions = $state<DeviceOption[]>([]);
	let microphoneOptions = $state<DeviceOption[]>([]);
	let selectedCameraId = $state('');
	let selectedMicrophoneId = $state('');
	let cameraMissing = $state(false);
	let microphoneMissing = $state(false);
	let switching = $state(false);
	let countdownEnabled = $state(false);

	let stopDeviceChangeListener: (() => void) | null = null;

	let stream: MediaStream | null = null;
	let mediaRecorder: MediaRecorder | null = null;
	let rafId: number | null = null;
	let countdownTimer: number | null = null;
	let countdownResolve: (() => void) | null = null;
	let chunks: BlobPart[] = [];
	let session = 0;
	let recordingStartedAt = 0;
	let recordingStartTime = 0;
	let stoppedDuration = 0;
	let videoWidth: number | null = null;
	let videoHeight: number | null = null;
	let finishing = false;
	let recorderMimeType = 'video/webm';

	let panelTitle = $derived(
		phase === 'error'
			? t('cameraErrorTitle')
			: phase === 'recording'
				? t('cameraRecording')
				: t('cameraTitle')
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
		const resolve = countdownResolve;
		countdownResolve = null;
		resolve?.();
	}

	function detachPreview() {
		if (previewEl) {
			previewEl.pause();
			previewEl.srcObject = null;
		}
	}

	function cleanupStream() {
		stopRaf();
		clearCountdownTimer();
		if (mediaRecorder) {
			const recorder = mediaRecorder;
			mediaRecorder = null;
			recorder.ondataavailable = null;
			recorder.onstop = null;
			recorder.onerror = null;
			if (recorder.state !== 'inactive') {
				try {
					recorder.stop();
				} catch {
					// already stopped
				}
			}
		}
		if (stream) {
			for (const track of stream.getTracks()) track.stop();
			stream = null;
		}
		detachPreview();
	}

	function wait(ms: number): Promise<void> {
		return new Promise((resolve) => {
			countdownResolve = resolve;
			countdownTimer = window.setTimeout(() => {
				countdownTimer = null;
				countdownResolve = null;
				resolve();
			}, ms);
		});
	}

	function tickLoop() {
		rafId = null;
		if (phase !== 'countdown' && phase !== 'recording') return;
		if (phase === 'recording') {
			elapsed = Math.max(0, (performance.now() - recordingStartedAt) / 1000);
		}
		rafId = window.requestAnimationFrame(tickLoop);
	}

	function startTickLoop() {
		if (rafId !== null) return;
		rafId = window.requestAnimationFrame(tickLoop);
	}

	function mapCameraError(error: unknown): string {
		const name = mediaErrorName(error);
		if (
			name === 'NotAllowedError' ||
			name === 'PermissionDeniedError' ||
			name === 'SecurityError'
		) {
			return t('cameraPermissionDenied');
		}
		if (
			name === 'NotFoundError' ||
			name === 'DevicesNotFoundError' ||
			name === 'OverconstrainedError'
		) {
			return t('cameraNotFound');
		}
		if (name === 'NotReadableError' || name === 'TrackStartError') {
			return t('cameraBusy');
		}
		return t('cameraStartFailed');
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
		cameraOptions = listDeviceOptions(devices, 'camera', (n) => t('deviceCameraName', { n }));
		microphoneOptions = listDeviceOptions(devices, 'microphone', (n) =>
			t('deviceMicrophoneName', { n })
		);
		return { cameraOptions, microphoneOptions };
	}

	async function refreshDeviceLists(): Promise<{ cameraMissing: boolean; microphoneMissing: boolean }> {
		const lists = await readDeviceLists();
		let cameraFellBack = false;
		let microphoneFellBack = false;
		const camera = resolveDeviceSelection(lists.cameraOptions, selectedCameraId);
		if (camera.missing) {
			selectedCameraId = '';
			cameraMissing = true;
			writeDevicePreference(storage(), 'camera', '');
			cameraFellBack = true;
		}
		const microphone = resolveDeviceSelection(lists.microphoneOptions, selectedMicrophoneId);
		if (microphone.missing) {
			selectedMicrophoneId = '';
			microphoneMissing = true;
			writeDevicePreference(storage(), 'microphone', '');
			microphoneFellBack = true;
		}
		return { cameraMissing: cameraFellBack, microphoneMissing: microphoneFellBack };
	}

	async function handleDeviceChange() {
		const refreshed = await refreshDeviceLists();
		if (phase === 'ready' && (refreshed.cameraMissing || refreshed.microphoneMissing)) {
			await restartPreview();
		}
	}

	async function acquireCameraStream(): Promise<{ stream: MediaStream; audioUnavailable: boolean }> {
		const mediaDevices = navigator.mediaDevices;
		const attempt = (cameraId: string, microphoneId: string) =>
			mediaDevices.getUserMedia({
				video: withDeviceId(VIDEO_CONSTRAINTS, cameraId),
				audio: withDeviceId(AUDIO_CONSTRAINTS, microphoneId)
			});

		let cameraId = selectedCameraId;
		let microphoneId = selectedMicrophoneId;
		try {
			const activeStream = await attempt(cameraId, microphoneId);
			return { stream: activeStream, audioUnavailable: activeStream.getAudioTracks().length === 0 };
		} catch (error) {
			if (isPermissionDeniedError(error)) throw error;
			if (isDeviceUnavailableError(error) && (cameraId || microphoneId)) {
				const refreshed = await refreshDeviceLists();
				if (!refreshed.cameraMissing && !refreshed.microphoneMissing) {
					// The id is still listed but the exact constraint failed; fall back
					// to the system default instead of leaving the recorder stuck.
					if (cameraId) {
						selectedCameraId = '';
						cameraMissing = true;
						writeDevicePreference(storage(), 'camera', '');
					}
					if (microphoneId) {
						selectedMicrophoneId = '';
						microphoneMissing = true;
						writeDevicePreference(storage(), 'microphone', '');
					}
				}
				cameraId = selectedCameraId;
				microphoneId = selectedMicrophoneId;
				try {
					const activeStream = await attempt(cameraId, microphoneId);
					return {
						stream: activeStream,
						audioUnavailable: activeStream.getAudioTracks().length === 0
					};
				} catch (retryError) {
					if (isPermissionDeniedError(retryError)) throw retryError;
					error = retryError;
				}
			}
			// Existing flow: if the microphone cannot be opened, record video without sound.
			try {
				const activeStream = await mediaDevices.getUserMedia({
					video: withDeviceId(VIDEO_CONSTRAINTS, cameraId)
				});
				return { stream: activeStream, audioUnavailable: true };
			} catch {
				throw error;
			}
		}
	}

	function attachPreview(activeSession: number) {
		if (activeSession !== session || !previewEl || !stream) return;
		previewEl.srcObject = stream;
		void previewEl.play().catch(() => {});
	}

	async function restartPreview() {
		if (phase !== 'ready') return;
		session += 1;
		const activeSession = session;
		switching = true;
		cleanupStream();
		try {
			const acquired = await acquireCameraStream();
			if (activeSession !== session) {
				for (const track of acquired.stream.getTracks()) track.stop();
				return;
			}
			stream = acquired.stream;
			audioFallback = acquired.audioUnavailable || stream.getAudioTracks().length === 0;
			await tick();
			if (activeSession !== session || phase !== 'ready') return;
			attachPreview(activeSession);
			await refreshDeviceLists();
		} catch (error) {
			if (activeSession !== session) return;
			fail(mapCameraError(error));
		} finally {
			if (activeSession === session) switching = false;
		}
	}

	function handleCameraChange(deviceId: string) {
		selectedCameraId = deviceId;
		cameraMissing = false;
		writeDevicePreference(storage(), 'camera', deviceId);
		if (phase === 'ready') void restartPreview();
	}

	function handleMicrophoneChange(deviceId: string) {
		selectedMicrophoneId = deviceId;
		microphoneMissing = false;
		writeDevicePreference(storage(), 'microphone', deviceId);
		if (phase === 'ready') void restartPreview();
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
		cleanupStream();
		phase = 'error';
		switching = false;
		errorMessage = message;
		countdown = 0;
		elapsed = 0;
		audioFallback = false;
		finishing = false;
	}

	function pickMimeType(): string {
		if (typeof MediaRecorder === 'undefined') return '';
		const supported = MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type));
		return supported ?? '';
	}

	function beginRecording() {
		if (!stream) {
			fail(t('cameraStartFailed'));
			return;
		}
		const videoTrack = stream.getVideoTracks()[0];
		const settings = videoTrack?.getSettings();
		videoWidth = settings?.width && settings.width > 0 ? settings.width : null;
		videoHeight = settings?.height && settings.height > 0 ? settings.height : null;
		chunks = [];
		recorderMimeType = pickMimeType();
		let recorder: MediaRecorder;
		try {
			recorder = recorderMimeType
				? new MediaRecorder(stream, { mimeType: recorderMimeType })
				: new MediaRecorder(stream);
		} catch {
			fail(t('cameraStartFailed'));
			return;
		}
		recorderMimeType = recorder.mimeType || recorderMimeType || 'video/webm';
		mediaRecorder = recorder;
		recorder.ondataavailable = (event) => {
			if (event.data.size > 0) chunks.push(event.data);
		};
		recorder.onerror = () => {
			if (phase === 'recording') fail(t('cameraStartFailed'));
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
		try {
			recorder.start(250);
		} catch {
			fail(t('cameraStartFailed'));
			return;
		}
		startTickLoop();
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
		audioFallback = false;
		finishing = false;
		switching = false;
		cameraMissing = false;
		microphoneMissing = false;
		countdownEnabled = readRecordingCountdownPreference(storage());

		if (
			typeof navigator === 'undefined' ||
			!navigator.mediaDevices?.getUserMedia ||
			typeof MediaRecorder === 'undefined'
		) {
			fail(t('cameraUnsupported'));
			return;
		}

		phase = 'requesting';
		try {
			const acquired = await acquireCameraStream();
			if (activeSession !== session) {
				for (const track of acquired.stream.getTracks()) track.stop();
				return;
			}
			stream = acquired.stream;
			audioFallback = acquired.audioUnavailable || stream.getAudioTracks().length === 0;
			phase = 'ready';
			await tick();
			if (activeSession !== session || phase !== 'ready') return;
			attachPreview(activeSession);
			await refreshDeviceLists();
		} catch (error) {
			if (activeSession !== session) return;
			fail(mapCameraError(error));
		}
	}

	async function startCountdown() {
		if (phase !== 'ready' || !stream || switching) return;
		session += 1;
		const activeSession = session;
		phase = 'countdown';
		countdown = COUNTDOWN_SECONDS;
		await tick();
		if (activeSession !== session || phase !== 'countdown') return;
		attachPreview(activeSession);
		startTickLoop();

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
		const measured = Math.max(0, (performance.now() - recordingStartedAt) / 1000);
		stoppedDuration = Math.max(stoppedDuration, elapsed, measured);
		stopRaf();
		phase = 'processing';
		try {
			mediaRecorder.stop();
		} catch {
			void finishRecording();
		}
	}

	export function cancel() {
		session += 1;
		cleanupStream();
		chunks = [];
		phase = 'idle';
		switching = false;
		cameraMissing = false;
		microphoneMissing = false;
		errorMessage = null;
		countdown = 0;
		elapsed = 0;
		audioFallback = false;
		stoppedDuration = 0;
		finishing = false;
	}

	async function finishRecording() {
		if (finishing) return;
		finishing = true;
		const duration = Math.max(stoppedDuration, elapsed, 0);
		const blobType = recorderMimeType || 'video/webm';
		const blob = new Blob(chunks, { type: blobType });
		const startTime = recordingStartTime;
		const width = videoWidth;
		const height = videoHeight;
		chunks = [];
		cleanupStream();

		if (blob.size <= 0 || duration <= 0) {
			fail(t('cameraStartFailed'));
			return;
		}

		phase = 'processing';
		try {
			await onRecorded({ blob, duration, startTime, width, height });
			if (phase === 'processing') {
				phase = 'idle';
				elapsed = 0;
				audioFallback = false;
			}
		} catch {
			fail(t('cameraSaveFailed'));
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
		selectedCameraId = readDevicePreference(storage(), 'camera');
		selectedMicrophoneId = readDevicePreference(storage(), 'microphone');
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
		cleanupStream();
	});
</script>

{#if phase !== 'idle'}
	<section
		data-camera-panel
		data-camera-phase={phase}
		role={phase === 'error' ? 'alert' : 'status'}
		aria-live="polite"
		class="fixed top-14 left-1/2 z-[96] w-[min(28rem,calc(100vw-1rem))] -translate-x-1/2 rounded-xl border border-border bg-card p-3 shadow-hw-dialog"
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
					icon={phase === 'error' ? 'TriangleAlert' : 'Camera'}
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
						{t('cameraRequesting')}
					</p>
				{:else if phase === 'ready' || phase === 'countdown' || phase === 'recording'}
					<div class="mt-2 overflow-hidden rounded-md border border-border bg-background">
						<video
							bind:this={previewEl}
							data-camera-preview
							aria-label={t('cameraPreview')}
							class="aspect-video w-full object-cover"
							autoplay
							muted
							playsinline
						></video>
					</div>
					{#if phase === 'ready'}
						<div class="mt-2 space-y-2">
							<DeviceSelect
								kind="camera"
								options={cameraOptions}
								value={selectedCameraId}
								missing={cameraMissing}
								disabled={switching}
								onchange={handleCameraChange}
							/>
							<DeviceSelect
								kind="microphone"
								options={microphoneOptions}
								value={selectedMicrophoneId}
								missing={microphoneMissing}
								disabled={switching}
								onchange={handleMicrophoneChange}
							/>
							<div class="flex items-center justify-between gap-2">
								<label
									for="camera-countdown"
									class="min-w-0 cursor-pointer text-xs leading-snug text-muted-foreground"
								>
									{t('recordingCountdown')}
								</label>
								<Switch.Root
									id="camera-countdown"
									size="sm"
									checked={countdownEnabled}
									onCheckedChange={handleCountdownChange}
									aria-label={t('recordingCountdown')}
									data-camera-countdown-toggle
								/>
							</div>
						</div>
						{#if audioFallback}
							<p
								data-camera-audio-fallback
								class="mt-2 flex items-start gap-1.5 text-xs leading-snug text-muted-foreground"
							>
								<Icon icon="VolumeX" class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
								{t('cameraNoMicrophoneFallback')}
							</p>
						{/if}
						<div class="mt-2.5 flex items-center gap-1.5">
							<Button
								size="sm"
								class="flex-1 gap-1.5 text-xs"
								disabled={switching}
								onclick={startRecordingFlow}
								data-camera-start-recording
							>
								<Icon icon="Play" class="size-3 text-current" />
								{t('cameraStartRecording')}
							</Button>
							<Button
								variant="outline"
								size="sm"
								class="text-xs"
								disabled={switching}
								onclick={closePanel}
								data-camera-cancel
							>
								{t('cameraCancel')}
							</Button>
						</div>
					{:else if phase === 'countdown'}
						<div class="mt-2 flex items-center gap-3">
							<span
								data-camera-countdown={countdown}
								class="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-medium text-primary-foreground tabular-nums"
							>
								{countdown}
							</span>
							<p class="text-xs text-muted-foreground">
								{t('cameraCountdown', { seconds: countdown })}
							</p>
						</div>
						{#if audioFallback}
							<p
								data-camera-audio-fallback
								class="mt-2 flex items-start gap-1.5 text-xs leading-snug text-muted-foreground"
							>
								<Icon icon="VolumeX" class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
								{t('cameraNoMicrophoneFallback')}
							</p>
						{/if}
						<Button
							variant="outline"
							size="sm"
							class="mt-2.5 w-full text-xs"
							onclick={closePanel}
							data-camera-cancel
						>
							{t('cameraCancel')}
						</Button>
					{:else}
						<div class="mt-2 flex items-center justify-between gap-3">
							<span
								data-camera-elapsed={elapsed.toFixed(2)}
								class="text-lg font-medium text-foreground tabular-nums"
							>
								{formatElapsed(elapsed)}
							</span>
							<span class="flex items-center gap-1.5 text-xs font-medium text-destructive">
								<span class="size-2 animate-pulse rounded-full bg-destructive"></span>
								{t('cameraLive')}
							</span>
						</div>
						{#if audioFallback}
							<p
								data-camera-audio-fallback
								class="mt-2 flex items-start gap-1.5 text-xs leading-snug text-muted-foreground"
							>
								<Icon icon="VolumeX" class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
								{t('cameraNoMicrophoneFallback')}
							</p>
						{/if}
						<div class="mt-2.5 flex items-center gap-1.5">
							<Button
								variant="destructive"
								size="sm"
								class="flex-1 gap-1.5 text-xs"
								onclick={stop}
								data-camera-stop
							>
								<Icon icon="Square" class="size-3 text-current" />
								{t('cameraStop')}
							</Button>
							<Button
								variant="outline"
								size="sm"
								class="text-xs"
								onclick={closePanel}
								data-camera-cancel
							>
								{t('cameraCancel')}
							</Button>
						</div>
					{/if}
				{:else if phase === 'processing'}
					<p class="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
						<Icon icon="Loader2" class="size-3.5 animate-spin" />
						{t('cameraProcessing')}
					</p>
				{:else if phase === 'error'}
					<p data-camera-error class="mt-1 text-xs leading-snug text-destructive">{errorMessage}</p>
					<div class="mt-2.5 flex items-center gap-1.5">
						<Button size="sm" variant="secondary" class="text-xs" onclick={() => void start()}>
							{t('retry')}
						</Button>
						<Button size="sm" variant="ghost" class="text-xs" onclick={closePanel}>
							{t('close')}
						</Button>
					</div>
				{/if}
			</div>
		</div>
	</section>
{/if}
