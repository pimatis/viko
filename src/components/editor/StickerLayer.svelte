<script lang="ts">
	import { tick } from 'svelte';
	import { drawStickerGlyph } from '$lib/editor/stickers';
	import { getPreviewQualityScale, type PreviewQualityId } from '$lib/editor/preview-quality';

	let {
		value,
		color,
		clipId,
		previewQuality = 'full'
	}: { value: string; color: string; clipId: string; previewQuality?: PreviewQualityId } = $props();

	let host = $state<HTMLDivElement | null>(null);
	let canvas = $state<HTMLCanvasElement | null>(null);

	// the preview paints the sticker with the same draw function the export uses,
	// so the glyph box, the badge plate and the fill colour match frame for frame
	function paint() {
		const element = canvas;
		const frame = host;
		if (!element || !frame) return;
		const width = Math.max(1, frame.clientWidth);
		const height = Math.max(1, frame.clientHeight);
		const ratio =
			Math.min(2, window.devicePixelRatio || 1) * getPreviewQualityScale(previewQuality);
		element.width = Math.round(width * ratio);
		element.height = Math.round(height * ratio);
		const ctx = element.getContext('2d');
		if (!ctx) return;
		ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
		ctx.clearRect(0, 0, width, height);
		drawStickerGlyph(ctx, value, color, width, height);
	}

	$effect(() => {
		// read the props so a new sticker, colour or preview quality redraws
		value;
		color;
		previewQuality;
		void tick().then(() => {
			void document.fonts.ready.then(paint);
		});
	});

	$effect(() => {
		const frame = host;
		if (!frame) return;
		const observer = new ResizeObserver(() => paint());
		observer.observe(frame);
		return () => observer.disconnect();
	});
</script>

<div
	class="pointer-events-none absolute inset-0"
	data-sticker-layer={clipId}
	bind:this={host}
>
	<canvas bind:this={canvas} class="size-full" aria-hidden="true"></canvas>
</div>
