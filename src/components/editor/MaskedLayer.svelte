<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { syncMedia, syncMediaAudio } from '$lib/editor/mediaSync';
	import {
		FRAME_RATE,
		type ChromaKeyState,
		type ClipBackgroundRemoval,
		type ClipRegionMask
	} from '$lib/editor/timeline';
	import { DEFAULT_CLIP_FRAMING, type ClipFraming } from '$lib/editor/framing';
	import { drawFramedMedia } from '$lib/editor/framed-layer';
	import { applyChromaKey } from '$lib/chroma';
	import { applyColorGrade, type ColorGrade } from '$lib/grading';
	import {
		isBackgroundRemovalActive,
		loadBackgroundMask,
		type AlphaMask
	} from '$lib/background-removal';

	// preview layer used when the plain <video>/<img> path cannot match the export:
	// regional masks bake into the frame and auto reframe moves the crop window.
	// drawing goes through the same shared composite as the exporter.
	type Props = {
		src: string;
		mediaKind: 'video' | 'image';
		sourceTime?: number;
		isPlaying?: boolean;
		muted?: boolean;
		syncEveryTick?: boolean;
		reversed?: boolean;
		playbackRate?: number;
		volume?: number;
		trackId?: string;
		framing?: ClipFraming;
		mask?: ClipRegionMask;
		grade?: ColorGrade | null;
		chromaConfig?: ChromaKeyState | null;
		backgroundRemoval?: ClipBackgroundRemoval | null;
	};

	let {
		src,
		mediaKind,
		sourceTime = 0,
		isPlaying = false,
		muted = false,
		syncEveryTick = false,
		reversed = false,
		playbackRate = 1,
		volume = 1,
		trackId,
		framing = DEFAULT_CLIP_FRAMING,
		mask,
		grade = null,
		chromaConfig = null,
		backgroundRemoval = null
	}: Props = $props();

	let video = $state<HTMLVideoElement | null>(null);
	let image = $state<HTMLImageElement | null>(null);
	let canvasElement = $state<HTMLCanvasElement | null>(null);
	let canvasContext: CanvasRenderingContext2D | null = null;
	let resizeObserver: ResizeObserver | null = null;
	let frameCallbackId: number | null = null;
	let rafId: number | null = null;
	let lastDrawTime = 0;
	let loadedMask: AlphaMask | null = null;
	let loadedMaskKey = '';
	const PLAYBACK_DRAW_INTERVAL_MS = 66;
	const MAX_CANVAS_EDGE = 1280;

	function getDrawScale(clientWidth: number, clientHeight: number): number {
		const longestEdge = Math.max(clientWidth, clientHeight);
		if (longestEdge <= 0) return 1;
		return Math.min(1, MAX_CANVAS_EDGE / longestEdge);
	}

	function drawFrame() {
		if (!canvasElement) return;
		const source = mediaKind === 'video' ? video : image;
		if (!source) return;
		const ready = mediaKind === 'video' ? (video?.readyState ?? 0) >= 2 : Boolean(image?.complete);
		if (!ready) return;
		const clientWidth = canvasElement.clientWidth;
		const clientHeight = canvasElement.clientHeight;
		if (clientWidth <= 0 || clientHeight <= 0) return;
		const scale = getDrawScale(clientWidth, clientHeight);
		const canvasWidth = Math.max(2, Math.round(clientWidth * scale));
		const canvasHeight = Math.max(2, Math.round(clientHeight * scale));
		if (canvasElement.width !== canvasWidth) canvasElement.width = canvasWidth;
		if (canvasElement.height !== canvasHeight) canvasElement.height = canvasHeight;
		if (!canvasContext) return;

		const sourceWidth =
			source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
		const sourceHeight =
			source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
		if (sourceWidth <= 0 || sourceHeight <= 0) return;

		const backgroundMask =
			backgroundRemoval && isBackgroundRemovalActive(backgroundRemoval) && loadedMask
				? { mask: loadedMask, feather: backgroundRemoval.feather }
				: undefined;
		drawFramedMedia(
			canvasContext,
			source,
			sourceWidth,
			sourceHeight,
			canvasWidth,
			canvasHeight,
			framing,
			mask,
			backgroundMask
		);

		// grading and keying run per pixel, on top of the masked composite
		if (chromaConfig || grade) {
			const imageData = canvasContext.getImageData(0, 0, canvasWidth, canvasHeight);
			if (chromaConfig) applyChromaKey(imageData, chromaConfig);
			if (grade) applyColorGrade(imageData, grade, Math.round(sourceTime * FRAME_RATE));
			canvasContext.putImageData(imageData, 0, 0);
		}
		lastDrawTime = Date.now();
	}

	function scheduleNextVideoFrame() {
		if (!video) return;
		if (typeof video.requestVideoFrameCallback === 'function') {
			frameCallbackId = video.requestVideoFrameCallback(() => {
				frameCallbackId = null;
				if (isPlaying && Date.now() - lastDrawTime < PLAYBACK_DRAW_INTERVAL_MS) {
					if (isPlaying) scheduleNextVideoFrame();
					return;
				}
				drawFrame();
				if (isPlaying) scheduleNextVideoFrame();
			});
			return;
		}
		if (rafId !== null) return;
		const renderLoop = () => {
			rafId = null;
			if (isPlaying && Date.now() - lastDrawTime < PLAYBACK_DRAW_INTERVAL_MS) {
				if (isPlaying) rafId = requestAnimationFrame(renderLoop);
				return;
			}
			drawFrame();
			if (isPlaying) rafId = requestAnimationFrame(renderLoop);
		};
		rafId = requestAnimationFrame(renderLoop);
	}

	$effect(() => {
		if (!isPlaying) {
			if (rafId !== null) {
				cancelAnimationFrame(rafId);
				rafId = null;
			}
			drawFrame();
			return;
		}
		scheduleNextVideoFrame();
	});

	$effect(() => {
		if (mediaKind !== 'video' || !video) return;
		const element = video;
		const handleRedraw = () => drawFrame();
		element.addEventListener('seeked', handleRedraw);
		element.addEventListener('loadeddata', handleRedraw);
		return () => {
			element.removeEventListener('seeked', handleRedraw);
			element.removeEventListener('loadeddata', handleRedraw);
		};
	});

	// decode the stored mask only when its data URL changes; redraws on feather
	// or toggle changes reuse the same alpha buffer
	$effect(() => {
		const dataUrl = backgroundRemoval?.mask?.dataUrl ?? '';
		if (!dataUrl) {
			loadedMask = null;
			loadedMaskKey = '';
			return;
		}
		if (dataUrl === loadedMaskKey && loadedMask) return;
		loadedMaskKey = dataUrl;
		loadedMask = null;
		let cancelled = false;
		loadBackgroundMask(dataUrl)
			.then((decoded) => {
				if (cancelled) return;
				loadedMask = decoded;
				drawFrame();
			})
			.catch(() => {
				if (cancelled) return;
				loadedMask = null;
				drawFrame();
			});
		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		drawFrame();
	});

	onMount(() => {
		if (!canvasElement) return;
		canvasContext = canvasElement.getContext('2d', { willReadFrequently: true });
		resizeObserver = new ResizeObserver(() => {
			drawFrame();
		});
		resizeObserver.observe(canvasElement);
		drawFrame();
	});

	onDestroy(() => {
		canvasContext = null;
		resizeObserver?.disconnect();
		resizeObserver = null;
		if (rafId !== null) {
			cancelAnimationFrame(rafId);
			rafId = null;
		}
		if (frameCallbackId !== null && video && typeof video.cancelVideoFrameCallback === 'function') {
			video.cancelVideoFrameCallback(frameCallbackId);
			frameCallbackId = null;
		}
	});
</script>

{#if mediaKind === 'video'}
	<video
		bind:this={video}
		{src}
		playsinline
		preload="auto"
		class="pointer-events-none absolute size-full opacity-0"
		use:syncMedia={{
			time: sourceTime,
			playing: isPlaying,
			muted,
			playbackRate,
			syncEveryTick,
			reversed
		}}
		use:syncMediaAudio={{ trackId: trackId ?? '', volume }}
	>
		<track kind="captions" />
	</video>
{:else}
	<img
		bind:this={image}
		{src}
		alt=""
		class="pointer-events-none absolute size-full opacity-0"
		onload={drawFrame}
	/>
{/if}
<canvas bind:this={canvasElement} class="absolute inset-0 size-full"></canvas>
