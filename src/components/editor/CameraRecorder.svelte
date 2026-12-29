<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import Icon from '$lib/icons/Icon.svelte';
	import { Button } from '$lib/components/ui/button';
	import { cn } from '$lib/utils';
	import { t } from '$lib/i18n/index.svelte';

	type RecordedCamera = {
		blob: Blob;
		duration: number;
		startTime: number;
		width: number | null;
		height: number | null;
	};

	type Phase = 'idle' | 'requesting' | 'countdown' | 'recording' | 'processing' | 'error';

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
	const COUNTDOWN_SECONDS = 3;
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
		const name = error instanceof DOMException ? error.name : '';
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

	function isPermissionError(error: unknown): boolean {
		const name = error instanceof DOMException ? error.name : '';
		return (
			name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError'
		);
	}

	function fail(message: string) {
		cleanupStream();
		phase = 'error';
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

		if (
			typeof navigator === 'undefined' ||
			!navigator.mediaDevices?.getUserMedia ||
			typeof MediaRecorder === 'undefined'
		) {
			fail(t('cameraUnsupported'));
			return;
		}

		phase = 'requesting';
		let activeStream: MediaStream;
		let audioUnavailable = false;
		try {
			activeStream = await navigator.mediaDevices.getUserMedia({
				video: VIDEO_CONSTRAINTS,
				audio: AUDIO_CONSTRAINTS
			});
		} catch (error) {
			if (activeSession !== session) return;
			if (isPermissionError(error)) {
				fail(mapCameraError(error));
				return;
			}
			try {
				activeStream = await navigator.mediaDevices.getUserMedia({
					video: VIDEO_CONSTRAINTS
				});
				audioUnavailable = true;
			} catch (videoError) {
				if (activeSession !== session) return;
				fail(mapCameraError(videoError));
				return;
			}
		}
		if (activeSession !== session) {
			for (const track of activeStream.getTracks()) track.stop();
			return;
		}

		stream = activeStream;
		audioFallback = audioUnavailable || activeStream.getAudioTracks().length === 0;
		phase = 'countdown';
		countdown = COUNTDOWN_SECONDS;
		await tick();
		if (activeSession !== session || phase !== 'countdown') return;
		if (previewEl) {
			previewEl.srcObject = activeStream;
			void previewEl.play().catch(() => {});
		}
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

	onDestroy(() => {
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
		class="fixed top-14 left-1/2 z-[96] w-[min(28rem,calc(100vw-1rem))] -translate-x-1/2 rounded-xl border border-border bg-card p-3 shadow-2xl"
	>
		<div class="flex items-start gap-2.5">
			<span
				class={cn(
					'flex size-8 shrink-0 items-center justify-center rounded-lg',
					phase === 'recording'
						? 'bg-destructive/15 text-destructive'
						: phase === 'error'
							? 'bg-destructive/10 text-destructive'
							: 'bg-primary/10 text-primary'
				)}
			>
				<Icon
					icon={phase === 'error' ? 'TriangleAlert' : 'Camera'}
					class={cn('size-4', phase === 'recording' && 'animate-pulse')}
				/>
			</span>
			<div class="min-w-0 flex-1">
				<div class="flex items-center justify-between gap-2">
					<p class="text-xs font-semibold text-foreground">{panelTitle}</p>
					{#if phase === 'countdown' || phase === 'requesting' || phase === 'recording' || phase === 'error'}
						<button
							type="button"
							class="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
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
				{:else if phase === 'countdown' || phase === 'recording'}
					<div class="mt-2 overflow-hidden rounded-lg border border-border bg-black">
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
					{#if phase === 'countdown'}
						<div class="mt-2 flex items-center gap-3">
							<span
								data-camera-countdown={countdown}
								class="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-semibold text-primary-foreground tabular-nums"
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
								<Icon icon="VolumeX" class="mt-0.5 size-3.5 shrink-0 text-amber-400" />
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
								class="text-lg font-semibold text-foreground tabular-nums"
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
								<Icon icon="VolumeX" class="mt-0.5 size-3.5 shrink-0 text-amber-400" />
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
