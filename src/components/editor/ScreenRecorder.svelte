<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import Icon from '$lib/icons/Icon.svelte';
	import { Button } from '$lib/components/ui/button';
	import { cn } from '$lib/utils';
	import { t } from '$lib/i18n/index.svelte';
	import {
		buildDisplayConstraints,
		isScreenAudioConstraintError,
		isScreenRecordCancelError,
		pickScreenRecorderMimeType,
		screenRecordErrorKey,
		supportsScreenRecording,
		supportsSystemAudio
	} from '$lib/editor/screen-record';

	type RecordedScreen = {
		blob: Blob;
		duration: number;
		startTime: number;
		width: number | null;
		height: number | null;
	};

	type Phase = 'idle' | 'requesting' | 'recording' | 'processing' | 'error';

	type Props = {
		currentTime?: number;
		includeSystemAudio?: boolean;
		onRecorded?: (result: RecordedScreen) => void | Promise<void>;
	};

	let { currentTime = 0, includeSystemAudio = true, onRecorded = () => {} }: Props = $props();

	let phase = $state<Phase>('idle');
	let elapsed = $state(0);
	let errorMessage = $state<string | null>(null);
	let audioUnavailable = $state(false);
	let previewEl = $state<HTMLVideoElement | null>(null);

	let stream: MediaStream | null = null;
	let videoTrack: MediaStreamTrack | null = null;
	let mediaRecorder: MediaRecorder | null = null;
	let rafId: number | null = null;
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
			? t('screenErrorTitle')
			: phase === 'recording'
				? t('screenRecording')
				: t('screenTitle')
	);

	function stopRaf() {
		if (rafId !== null) {
			window.cancelAnimationFrame(rafId);
			rafId = null;
		}
	}

	function detachPreview() {
		if (previewEl) {
			previewEl.pause();
			previewEl.srcObject = null;
		}
	}

	function handleTrackEnded() {
		if (phase === 'recording') stop();
	}

	function cleanupStream() {
		stopRaf();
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
		if (videoTrack) {
			videoTrack.removeEventListener('ended', handleTrackEnded);
			videoTrack = null;
		}
		if (stream) {
			for (const track of stream.getTracks()) track.stop();
			stream = null;
		}
		detachPreview();
	}

	function tickLoop() {
		rafId = null;
		if (phase !== 'recording') return;
		elapsed = Math.max(0, (performance.now() - recordingStartedAt) / 1000);
		rafId = window.requestAnimationFrame(tickLoop);
	}

	function startTickLoop() {
		if (rafId !== null) return;
		rafId = window.requestAnimationFrame(tickLoop);
	}

	function attachPreview() {
		if (!previewEl || !stream) return;
		previewEl.srcObject = stream;
		void previewEl.play().catch(() => {});
	}

	function fail(message: string) {
		cleanupStream();
		phase = 'error';
		errorMessage = message;
		elapsed = 0;
		audioUnavailable = false;
		finishing = false;
	}

	function beginRecording(): boolean {
		if (!stream) {
			fail(t('screenStartFailed'));
			return false;
		}
		const track = stream.getVideoTracks()[0];
		if (!track) {
			fail(t('screenStartFailed'));
			return false;
		}
		videoTrack = track;
		const settings = track.getSettings();
		videoWidth = settings?.width && settings.width > 0 ? settings.width : null;
		videoHeight = settings?.height && settings.height > 0 ? settings.height : null;
		track.addEventListener('ended', handleTrackEnded);

		chunks = [];
		recorderMimeType = pickScreenRecorderMimeType();
		let recorder: MediaRecorder;
		try {
			recorder = recorderMimeType
				? new MediaRecorder(stream, { mimeType: recorderMimeType })
				: new MediaRecorder(stream);
		} catch {
			try {
				recorder = new MediaRecorder(stream);
			} catch {
				fail(t('screenStartFailed'));
				return false;
			}
		}
		recorderMimeType = recorder.mimeType || recorderMimeType || 'video/webm';
		mediaRecorder = recorder;
		recorder.ondataavailable = (event) => {
			if (event.data.size > 0) chunks.push(event.data);
		};
		recorder.onerror = () => {
			if (phase === 'recording') fail(t('screenStartFailed'));
		};
		recorder.onstop = () => {
			void finishRecording();
		};

		recordingStartTime = Math.max(0, currentTime);
		recordingStartedAt = performance.now();
		stoppedDuration = 0;
		finishing = false;
		elapsed = 0;
		phase = 'recording';
		try {
			recorder.start(250);
		} catch {
			fail(t('screenStartFailed'));
			return false;
		}
		startTickLoop();
		return true;
	}

	function isRecording(): boolean {
		return phase === 'recording';
	}

	export async function start() {
		if (phase === 'requesting' || phase === 'recording' || phase === 'processing') return;
		session += 1;
		const activeSession = session;
		cleanupStream();
		errorMessage = null;
		elapsed = 0;
		audioUnavailable = false;
		finishing = false;
		stoppedDuration = 0;

		const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
		if (
			typeof MediaRecorder === 'undefined' ||
			!supportsScreenRecording(mediaDevices) ||
			!mediaDevices
		) {
			fail(t('screenUnsupported'));
			return;
		}

		phase = 'requesting';
		try {
			const wantSystemAudio = includeSystemAudio && supportsSystemAudio(mediaDevices);
			let includeAudio = wantSystemAudio;
			let activeStream: MediaStream;
			try {
				activeStream = await mediaDevices.getDisplayMedia(buildDisplayConstraints(wantSystemAudio));
			} catch (error) {
				if (wantSystemAudio && isScreenAudioConstraintError(error)) {
					// The browser rejected the audio constraint; retry video-only.
					includeAudio = false;
					audioUnavailable = true;
					activeStream = await mediaDevices.getDisplayMedia(buildDisplayConstraints(false));
				} else {
					throw error;
				}
			}
			if (activeSession !== session) {
				for (const track of activeStream.getTracks()) track.stop();
				return;
			}
			stream = activeStream;
			if (includeAudio && stream.getAudioTracks().length === 0) audioUnavailable = true;
			if (!beginRecording()) return;
			await tick();
			if (activeSession !== session || !isRecording()) return;
			attachPreview();
		} catch (error) {
			if (activeSession !== session) return;
			if (isScreenRecordCancelError(error)) {
				cleanupStream();
				phase = 'idle';
				elapsed = 0;
				audioUnavailable = false;
				finishing = false;
				stoppedDuration = 0;
				return;
			}
			fail(t(screenRecordErrorKey(error)));
		}
	}

	export function stop() {
		if (phase === 'requesting') {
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
		elapsed = 0;
		audioUnavailable = false;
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
			fail(t('screenStartFailed'));
			return;
		}

		phase = 'processing';
		try {
			await onRecorded({ blob, duration, startTime, width, height });
			if (phase === 'processing') {
				phase = 'idle';
				elapsed = 0;
				audioUnavailable = false;
			}
		} catch {
			fail(t('screenSaveFailed'));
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
		data-screen-panel
		data-screen-phase={phase}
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
					icon={phase === 'error' ? 'TriangleAlert' : 'MonitorPlay'}
					class={cn('size-4', phase === 'recording' && 'animate-pulse')}
				/>
			</span>
			<div class="min-w-0 flex-1">
				<div class="flex items-center justify-between gap-2">
					<p class="text-xs font-medium text-foreground">{panelTitle}</p>
					{#if phase === 'requesting' || phase === 'recording' || phase === 'error'}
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
						{t('screenRequesting')}
					</p>
				{:else if phase === 'recording'}
					<div class="mt-2 overflow-hidden rounded-md border border-border bg-background">
						<video
							bind:this={previewEl}
							data-screen-preview
							aria-label={t('screenPreview')}
							class="aspect-video w-full object-contain"
							autoplay
							muted
							playsinline
						></video>
					</div>
					<div class="mt-2 flex items-center justify-between gap-3">
						<span
							data-screen-elapsed={elapsed.toFixed(2)}
							class="text-lg font-medium text-foreground tabular-nums"
						>
							{formatElapsed(elapsed)}
						</span>
						<span class="flex items-center gap-1.5 text-xs font-medium text-destructive">
							<span class="size-2 animate-pulse rounded-full bg-destructive"></span>
							{t('screenLive')}
						</span>
					</div>
					{#if audioUnavailable}
						<p
							data-screen-audio-fallback
							class="mt-2 flex items-start gap-1.5 text-xs leading-snug text-muted-foreground"
						>
							<Icon icon="VolumeX" class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
							{t('screenNoSystemAudio')}
						</p>
					{/if}
					<div class="mt-2.5 flex items-center gap-1.5">
						<Button
							variant="destructive"
							size="sm"
							class="flex-1 gap-1.5 text-xs"
							onclick={stop}
							data-screen-stop
						>
							<Icon icon="Square" class="size-3 text-current" />
							{t('screenStop')}
						</Button>
						<Button
							variant="outline"
							size="sm"
							class="text-xs"
							onclick={closePanel}
							data-screen-cancel
						>
							{t('cancel')}
						</Button>
					</div>
				{:else if phase === 'processing'}
					<p class="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
						<Icon icon="Loader2" class="size-3.5 animate-spin" />
						{t('screenProcessing')}
					</p>
				{:else if phase === 'error'}
					<p data-screen-error class="mt-1 text-xs leading-snug text-destructive">
						{errorMessage}
					</p>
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
