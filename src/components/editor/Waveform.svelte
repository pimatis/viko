<script lang="ts">
	import { decodeAudioBuffer, getWaveformPeaks, renderWaveform } from '$lib/audio/waveform';

	type Props = {
		src: string;
		pixelsPerSecond: number;
		volume?: number;
		color?: string;
		background?: string;
		/** seconds into the source where this drawing starts */
		sourceStart?: number;
		/** seconds of source drawn here; 0/undefined draws to the end */
		sourceDuration?: number;
		/** fade in / fade out seconds, drawn as a curve over the waveform */
		fadeIn?: number;
		fadeOut?: number;
		fadeColor?: string;
		/** silence overlay while the clip is muted */
		muted?: boolean;
	};

	let {
		src,
		pixelsPerSecond,
		volume = 1,
		color = 'rgba(255,255,255,0.42)',
		background = 'rgba(0,0,0,0.22)',
		sourceStart = 0,
		sourceDuration = 0,
		fadeIn = 0,
		fadeOut = 0,
		fadeColor = 'rgba(255,255,255,0.85)',
		muted = false
	}: Props = $props();

	let canvas = $state<HTMLCanvasElement | null>(null);
	let decoded = $state<AudioBuffer | null>(null);
	// peak count of the last draw, exposed for tests and debugging
	let drawnPeaks = $state(0);
	let peakBucket = $state(0);

	function draw() {
		if (!canvas || !decoded) return;
		const width = canvas.clientWidth;
		const height = canvas.clientHeight;
		if (width <= 0 || height <= 0) return;
		const dpr = Math.min(2, window.devicePixelRatio || 1);
		const targetWidth = Math.round(width * dpr);
		const targetHeight = Math.round(height * dpr);
		if (canvas.width !== targetWidth) canvas.width = targetWidth;
		if (canvas.height !== targetHeight) canvas.height = targetHeight;
		const context = canvas.getContext('2d');
		if (!context) return;
		context.setTransform(dpr, 0, 0, dpr, 0, 0);
		context.clearRect(0, 0, width, height);
		context.fillStyle = background;
		context.fillRect(0, 0, width, height);

		const scale = Math.max(1, pixelsPerSecond);
		const startSample = Math.max(0, Math.round(sourceStart * decoded.sampleRate));
		const endSample =
			sourceDuration > 0
				? Math.min(decoded.length, startSample + Math.round(sourceDuration * decoded.sampleRate))
				: decoded.length;
		const samplesPerPixel = decoded.sampleRate / scale;
		const { peaks, bucket } = getWaveformPeaks(src, decoded, samplesPerPixel);
		peakBucket = bucket;

		// offset into the cached peak array for this clip's source window
		const peakOffset = Math.floor(startSample / bucket);
		const peakCount = Math.max(1, Math.ceil((endSample - startSample) / bucket));
		const visible = Math.min(peakCount, Math.max(0, peaks.length / 2 - peakOffset));
		drawnPeaks = Math.max(0, visible);
		const slice = peaks.subarray(peakOffset * 2, (peakOffset + visible) * 2);

		renderWaveform(context, slice, Math.min(width, visible), height, color, muted ? 0.18 : volume);

		if (muted) {
			context.fillStyle = 'rgba(0,0,0,0.35)';
			context.fillRect(0, 0, width, height);
		}

		if (fadeIn > 0 || fadeOut > 0) {
			context.save();
			context.strokeStyle = fadeColor;
			context.lineWidth = 1.25;
			context.beginPath();
			const top = 1.5;
			const bottom = height - 1.5;
			if (fadeIn > 0) {
				const fadeWidth = Math.min(width, fadeIn * scale);
				context.moveTo(0, bottom);
				for (let x = 0; x <= fadeWidth; x += 1) {
					const t = fadeWidth > 0 ? x / fadeWidth : 1;
					// equal-power curve, same shape the mixer applies
					const level = Math.sin((t * Math.PI) / 2);
					context.lineTo(x, bottom - level * (bottom - top));
				}
			} else {
				context.moveTo(0, top);
			}
			if (fadeOut > 0) {
				const fadeWidth = Math.min(width, fadeOut * scale);
				const startX = width - fadeWidth;
				if (fadeIn <= 0) context.lineTo(startX, top);
				else context.lineTo(Math.max(startX, 0), top);
				for (let x = 0; x <= fadeWidth; x += 1) {
					const t = fadeWidth > 0 ? x / fadeWidth : 1;
					const level = Math.cos((t * Math.PI) / 2);
					context.lineTo(startX + x, bottom - level * (bottom - top));
				}
			} else {
				context.lineTo(width, bottom);
			}
			context.stroke();
			context.restore();
		}
	}

	$effect(() => {
		const currentSrc = src;
		decoded = null;
		let cancelled = false;
		decodeAudioBuffer(currentSrc)
			.then((buffer) => {
				if (cancelled) return;
				decoded = buffer;
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		// read every drawing input so any change repaints
		void pixelsPerSecond;
		void volume;
		void color;
		void background;
		void sourceStart;
		void sourceDuration;
		void fadeIn;
		void fadeOut;
		void muted;
		if (!decoded || !canvas) return;
		draw();
	});
</script>

<div
	class="pointer-events-none absolute inset-0 overflow-hidden"
	aria-hidden="true"
	data-waveform
	data-peaks={drawnPeaks}
	data-bucket={peakBucket}
>
	<canvas bind:this={canvas} class="size-full"></canvas>
</div>
