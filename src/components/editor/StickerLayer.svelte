<script lang="ts">
	import { tick } from 'svelte';
	import { drawStickerGlyph } from '$lib/editor/stickers';

	let {
		value,
		color,
		clipId
	}: { value: string; color: string; clipId: string } = $props();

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
		const ratio = Math.min(2, window.devicePixelRatio || 1);
		element.width = Math.round(width * ratio);
		element.height = Math.round(height * ratio);
		const ctx = element.getContext('2d');
		if (!ctx) return;
		ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
		ctx.clearRect(0, 0, width, height);
		drawStickerGlyph(ctx, value, color, width, height);
	}

	$effect(() => {
		// read the props so a new sticker or colour redraws
		value;
		color;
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
