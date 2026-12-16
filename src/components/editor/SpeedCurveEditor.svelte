<script lang="ts">
	import {
		MAX_RAMP_SPEED,
		MIN_RAMP_SPEED,
flatSpeedCurve,
		clampRampSpeed,

		evaluateSpeedCurve,
		type SpeedCurvePoint
	} from '$lib/editor/speed-ramp';
	import { t } from '$lib/i18n/index.svelte';

	type Props = {
		points: SpeedCurvePoint[];
		duration: number;
		onChange: (points: SpeedCurvePoint[]) => void;
	};

	let { points, duration, onChange }: Props = $props();

	const WIDTH = 200;
	const HEIGHT = 84;
	const PAD_X = 6;
	const PAD_Y = 8;

	// log scale in speed: the 0.1x-8x range fits a small graph evenly
	const minLog = Math.log(MIN_RAMP_SPEED);
	const maxLog = Math.log(MAX_RAMP_SPEED);

	function speedToY(speed: number) {
		const ratio = (Math.log(clampRampSpeed(speed)) - minLog) / (maxLog - minLog);
		return PAD_Y + (1 - ratio) * (HEIGHT - PAD_Y * 2);
	}

	function yToSpeed(y: number) {
		const ratio = 1 - (y - PAD_Y) / (HEIGHT - PAD_Y * 2);
		return Math.exp(minLog + Math.min(1, Math.max(0, ratio)) * (maxLog - minLog));
	}

	function atToX(at: number) {
		return PAD_X + Math.min(1, Math.max(0, at)) * (WIDTH - PAD_X * 2);
	}

	function xToAt(x: number) {
		return Math.min(1, Math.max(0, (x - PAD_X) / (WIDTH - PAD_X * 2)));
	}

	const sorted = $derived([...points].sort((left, right) => left.at - right.at));

	const curvePath = $derived.by(() => {
		const steps = 96;
		let path = '';
		for (let step = 0; step <= steps; step += 1) {
			const at = step / steps;
			const x = atToX(at).toFixed(2);
			const y = speedToY(evaluateSpeedCurve(sorted, at)).toFixed(2);
			path += `${step === 0 ? 'M' : 'L'}${x},${y} `;
		}
		return path.trim();
	});

	let draggingId = $state<number | null>(null);
	let svgElement: SVGSVGElement | undefined = $state();

	// pointer coordinates -> graph units; the svg stretches to the panel width
	function toLocal(event: PointerEvent) {
		if (!svgElement) return { x: 0, y: 0 };
		const box = svgElement.getBoundingClientRect();
		const x = ((event.clientX - box.left) / Math.max(1, box.width)) * WIDTH;
		const y = ((event.clientY - box.top) / Math.max(1, box.height)) * HEIGHT;
		return { x, y };
	}

	function commit(next: SpeedCurvePoint[]) {
		const cleaned = next
			.map((point) => ({ at: Math.min(1, Math.max(0, point.at)), speed: clampRampSpeed(point.speed) }))
			.sort((left, right) => left.at - right.at);
		onChange(cleaned);
	}

	function handlePointerDown(event: PointerEvent, index: number) {
		event.stopPropagation();
		draggingId = index;
		(event.currentTarget as Element).setPointerCapture?.(event.pointerId);
	}

	function handlePointerMove(event: PointerEvent) {
		if (draggingId === null) return;
		const { x, y } = toLocal(event);
		const next = sorted.map((point) => ({ ...point }));
		const point = next[draggingId];
		if (!point) return;
		const at = xToAt(x);
		// the first point sits on the left edge, the last on the right edge
		point.at = draggingId === 0 ? 0 : draggingId === next.length - 1 ? 1 : at;
		point.speed = yToSpeed(y);
		commit(next);
	}

	function handlePointerUp() {
		draggingId = null;
	}

	// click on empty graph space adds a control point at that speed
	function handleGraphClick(event: PointerEvent) {
		if (draggingId !== null) return;
		const { x, y } = toLocal(event);
		const at = xToAt(x);
		if (sorted.some((point) => Math.abs(point.at - at) < 0.04)) return;
		commit([...sorted, { at, speed: yToSpeed(y) }]);
	}

	function addPoint() {
		const at = sorted.length === 0 ? 0.5 : 0.5;
		commit([...sorted, { at, speed: evaluateSpeedCurve(sorted, at) }]);
	}

	function removePoint(index: number) {
		if (sorted.length <= 2) return;
		commit(sorted.filter((_, current) => current !== index));
	}

// Reset returns the clip to one constant speed (1x across the whole clip)
	function resetCurve() {
commit(flatSpeedCurve(1));
	}
</script>

<section data-speed-curve>
	<div class="mb-1.5 flex items-center justify-between gap-1">
		<span class="text-[11px] font-semibold text-foreground">{t('speedCurve')}</span>
		<div class="flex items-center gap-0.5">
			<button
				type="button"
				class="rounded-sm px-1 text-[10px] text-muted-foreground hover:text-foreground disabled:opacity-40"
				onclick={addPoint}
				aria-label={t('addSpeedCurvePoint')}
				title={t('addAPointInTheMiddleOfTheClip')}
				data-speed-curve-add>+</button
			>
			<button
				type="button"
				class="rounded-sm px-1 text-[10px] text-muted-foreground hover:text-foreground"
				onclick={resetCurve}
				aria-label={t('resetSpeedCurve')}
				title={t('backToOneConstantSpeed')}
				data-speed-curve-reset>{t('reset')}</button
			>
		</div>
	</div>

	<svg
		bind:this={svgElement}
		viewBox="0 0 {WIDTH} {HEIGHT}"
		class="mb-1 h-16 w-full touch-none rounded-sm bg-secondary"
		role="group"
		aria-label={t('speedCurveGraph')}
		data-speed-curve-graph
		onpointerdown={handleGraphClick}
	>
		<!-- 1x reference line -->
		<line
			x1={PAD_X}
			x2={WIDTH - PAD_X}
			y1={speedToY(1)}
			y2={speedToY(1)}
			class="stroke-border"
			stroke-width="0.6"
			stroke-dasharray="2 2"
		/>
		<path d={curvePath} fill="none" class="stroke-primary" stroke-width="1.6" />
		{#each sorted as point, index (index)}
			<circle
				cx={atToX(point.at)}
				cy={speedToY(point.speed)}
				r="3.2"
				class="cursor-grab fill-primary stroke-background"
				stroke-width="1"
				onpointerdown={(event) => handlePointerDown(event, index)}
				onpointermove={handlePointerMove}
				onpointerup={handlePointerUp}
				onpointercancel={handlePointerUp}
				ondblclick={() => removePoint(index)}
				role="slider"
				tabindex="-1"
				aria-label={t('speedPointAria', { number: index + 1 })}
				aria-valuenow={Number(point.speed.toFixed(2))}
				aria-valuemin={MIN_RAMP_SPEED}
				aria-valuemax={MAX_RAMP_SPEED}
			/>
		{/each}
	</svg>

	<div class="flex items-center justify-between text-[9px] tabular-nums text-muted-foreground">
		<span data-speed-curve-min>{MIN_RAMP_SPEED}x</span>
		<span data-speed-curve-length>{duration.toFixed(2)}s</span>
		<span>{MAX_RAMP_SPEED}x</span>
	</div>
	{#each sorted as point, index (index)}
		<div class="mt-1 flex items-center gap-1">
			<input
				type="number"
				min="0"
				max={duration}
				step="0.033"
				value={Number((point.at * duration).toFixed(2))}
				class="h-5 w-12 rounded-sm border border-border bg-background px-1 text-[10px] tabular-nums"
				onchange={(event) =>
					commit(
						sorted.map((candidate, current) =>
							current === index
								? {
										...candidate,
										at:
											duration > 0
												? Math.min(1, Math.max(0, Number(event.currentTarget.value) / duration))
												: 0
									}
								: candidate
						)
					)}
				aria-label={t('speedPointTime')}
				data-speed-point-time
			/>
			<span class="text-[9px] text-muted-foreground">s</span>
			<input
				type="number"
				min={MIN_RAMP_SPEED}
				max={MAX_RAMP_SPEED}
				step="0.1"
				value={Number(point.speed.toFixed(2))}
				class="ml-auto h-5 w-14 rounded-sm border border-border bg-background px-1 text-[10px] tabular-nums"
				onchange={(event) =>
					commit(
						sorted.map((candidate, current) =>
							current === index
								? { ...candidate, speed: Number(event.currentTarget.value) }
								: candidate
						)
					)}
				aria-label={t('speedPointSpeed')}
				data-speed-point-speed
			/>
			<span class="text-[9px] text-muted-foreground">x</span>
			<button
				type="button"
				class="ml-0.5 text-muted-foreground hover:text-destructive disabled:opacity-40"
				onclick={() => removePoint(index)}
				disabled={sorted.length <= 2}
				aria-label={t('removeSpeedPoint')}
				data-speed-point-remove
			>
				×
			</button>
		</div>
	{/each}
	<p class="mt-1 text-[9px] text-muted-foreground">
		{t('dragPointsOnTheGraphClipLengthFollowsThe')}
	</p>
</section>
