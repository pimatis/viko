<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import type { IconName } from '$lib/icons/Icon.svelte';

	const railTools: IconName[] = [
		'Film',
		'Music',
		'Type',
		'Sticker',
		'Sparkles',
		'Shuffle',
		'SlidersHorizontal',
		'Captions'
	];

	const assets: { name: string; icon: IconName; active?: boolean }[] = [
		{ name: 'intro.mp4', icon: 'Film', active: true },
		{ name: 'b-roll.mp4', icon: 'Film' },
		{ name: 'music.mp3', icon: 'Music2' },
		{ name: 'logo.png', icon: 'Image' },
		{ name: 'title.txt', icon: 'Type' },
		{ name: 'room.wav', icon: 'AudioLines' }
	];

	type Clip = { left: string; width: string; label: string; active?: boolean };
	type TrackMock = { label: string; clips: Clip[] };

	const timelineTracks: TrackMock[] = [
		{
			label: 'V2',
			clips: [{ left: '38%', width: '22%', label: 'b-roll' }]
		},
		{
			label: 'V1',
			clips: [
				{ left: '0%', width: '31%', label: 'intro' },
				{ left: '32.5%', width: '26%', label: 'b-roll', active: true },
				{ left: '60%', width: '29%', label: 'outro' }
			]
		},
		{
			label: 'A1',
			clips: [
				{ left: '0%', width: '55%', label: 'music' },
				{ left: '57%', width: '28%', label: 'room' }
			]
		}
	];
</script>

<!--
	A static drawing of the editor shell: the same geometry and dark tokens as
	/editor, with no interactive controls. Decorative, so hidden from assistive tech.
-->
<div
	class="editor-mock overflow-hidden rounded-xl border border-border bg-[var(--mk-canvas)] shadow-[0_24px_60px_-40px_rgba(0,0,0,0.35)]"
	aria-hidden="true"
>
	<!-- top bar: 47.5px, one line -->
	<div
		class="flex h-[47.5px] items-center gap-2 border-b border-[var(--mk-border)] bg-[var(--mk-panel)] px-2.5 sm:gap-3 sm:px-3"
	>
		<span
			class="flex size-6 shrink-0 items-center justify-center rounded-md border border-[var(--mk-border)] bg-[var(--mk-canvas)]"
		>
			<img
				src="/assets/logos/logo-mark.png"
				alt=""
				class="size-3.5 object-contain"
				draggable="false"
			/>
		</span>
		<span class="text-[13px] font-semibold tracking-tight text-[var(--mk-ink)]">Viko</span>
		<span class="hidden h-4 w-px bg-[var(--mk-border)] sm:block"></span>
		<span class="hidden truncate text-[11px] text-[var(--mk-muted)] sm:block">Untitled project</span
		>
		<span class="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1">
			<Icon icon="Undo" class="hidden size-3.5 text-[var(--mk-muted)] sm:block" />
			<Icon icon="Redo2" class="hidden size-3.5 text-[var(--mk-muted)] sm:block" />
			<span class="mx-1 hidden h-4 w-px bg-[var(--mk-border)] sm:block"></span>
			<span
				class="inline-flex h-6 items-center rounded-md bg-[var(--mk-accent)] px-2 text-[10px] font-semibold text-[#0b0c0e] sm:h-7 sm:px-2.5 sm:text-[11px]"
			>
				Export
			</span>
		</span>
	</div>

	<div class="flex h-[280px] sm:h-[380px] xl:h-[416px]">
		<!-- icon rail: 52px -->
		<div
			class="hidden w-[52px] shrink-0 flex-col items-center gap-1 border-r border-[var(--mk-border)] bg-[var(--mk-panel)] py-2 sm:flex"
		>
			{#each railTools as tool, index (tool)}
				<span
					class="flex size-8 items-center justify-center rounded-md {index === 0
						? 'bg-[var(--mk-wash)] text-[var(--mk-accent)]'
						: 'text-[var(--mk-muted)]'}"
				>
					<Icon icon={tool} class="size-4" />
				</span>
			{/each}
		</div>

		<!-- library panel: 304px -->
		<div
			class="hidden w-[304px] shrink-0 flex-col border-r border-[var(--mk-border)] bg-[var(--mk-panel)] md:flex"
		>
			<div
				class="flex h-10 shrink-0 items-center justify-between border-b border-[var(--mk-border)] px-3"
			>
				<span class="text-[12px] font-medium text-[var(--mk-ink)]">Media</span>
				<Icon icon="Plus" class="size-3.5 text-[var(--mk-muted)]" />
			</div>
			<div class="shrink-0 px-3 pt-2.5 pb-1">
				<div
					class="flex h-8 items-center gap-2 rounded-md border border-[var(--mk-border)] bg-[var(--mk-well)] px-2.5"
				>
					<Icon icon="Search" class="size-3.5 text-[var(--mk-muted)]" />
					<span class="text-[11px] text-[var(--mk-muted)]">Search media</span>
				</div>
			</div>
			<div class="grid min-h-0 flex-1 grid-cols-2 content-start gap-2 overflow-hidden p-3">
				{#each assets as asset (asset.name)}
					<div class="min-w-0">
						<div
							class="flex h-14 items-center justify-center rounded-md border {asset.active
								? 'border-[var(--mk-accent)] bg-[var(--mk-wash)] text-[var(--mk-accent)]'
								: 'border-[var(--mk-border)] bg-[var(--mk-well)] text-[var(--mk-muted)]'}"
						>
							<Icon icon={asset.icon} class="size-4" />
						</div>
						<p
							class="mt-1 truncate text-[10px] {asset.active
								? 'text-[var(--mk-ink)]'
								: 'text-[var(--mk-muted)]'}"
						>
							{asset.name}
						</p>
					</div>
				{/each}
			</div>
		</div>

		<!-- stage and single-line transport bar -->
		<div class="flex min-h-0 min-w-0 flex-1 flex-col">
			<div class="flex min-h-0 flex-1 items-center justify-center bg-[var(--mk-well)] p-4 sm:p-6">
				<div
					class="flex aspect-video max-h-full w-full max-w-[520px] items-center justify-center overflow-hidden rounded-md border border-[var(--mk-border)] bg-[var(--mk-panel)]"
				>
					<span class="flex flex-col items-center gap-2">
						<span
							class="flex size-7 items-center justify-center rounded-md border border-[var(--mk-border)] bg-[var(--mk-canvas)]"
						>
							<img
								src="/assets/logos/logo-mark.png"
								alt=""
								class="size-3.5 object-contain"
								draggable="false"
							/>
						</span>
						<span class="text-[10px] font-medium tracking-[0.24em] text-[var(--mk-muted)]">
							VIKO
						</span>
					</span>
				</div>
			</div>

			<div
				class="flex h-10 shrink-0 items-center gap-2 overflow-hidden border-t border-[var(--mk-border)] bg-[var(--mk-panel)] px-2.5 sm:px-3"
			>
				<span
					class="flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--mk-accent)] text-[#0b0c0e]"
				>
					<Icon icon="Play" class="size-3.5" />
				</span>
				<span
					class="font-mono text-[10px] font-medium text-[var(--mk-ink)] tabular-nums sm:text-[11px]"
				>
					00:00:12:04
				</span>
				<span class="mk-duration font-mono text-[11px] text-[var(--mk-muted)] tabular-nums">
					/ 00:01:38:11
				</span>
				<span class="ml-auto flex shrink-0 items-center gap-2 text-[var(--mk-muted)]">
					<Icon icon="Repeat2" class="hidden size-3.5 sm:block" />
					<span class="hidden text-[10px] sm:inline">1.0x</span>
					<span class="hidden h-3 w-px bg-[var(--mk-border)] sm:block"></span>
					<Icon icon="Volume2" class="hidden size-3.5 sm:block" />
					<span
						class="hidden h-1 w-12 overflow-hidden rounded-full bg-[var(--mk-border-strong)] sm:block"
					>
						<span class="block h-full w-8 rounded-full bg-[var(--mk-muted)]"></span>
					</span>
					<span
						class="hidden rounded border border-[var(--mk-border)] px-1.5 py-0.5 text-[9px] lg:inline"
					>
						16:9
					</span>
				</span>
			</div>
		</div>

		<!-- inspector: 300px -->
		<div
			class="hidden w-[300px] shrink-0 flex-col border-l border-[var(--mk-border)] bg-[var(--mk-panel)] xl:flex"
		>
			<div class="flex h-10 shrink-0 items-center gap-2 border-b border-[var(--mk-border)] px-3">
				<span class="text-[12px] font-medium text-[var(--mk-ink)]">Properties</span>
				<span class="min-w-0 flex-1 truncate text-[11px] text-[var(--mk-muted)]">b-roll.mp4</span>
				<span
					class="shrink-0 rounded border border-[var(--mk-border)] px-1 text-[9px] leading-4 text-[var(--mk-muted)]"
				>
					Video
				</span>
			</div>
			<div class="flex-1 space-y-4 overflow-hidden p-3">
				<div>
					<p class="text-[10px] font-medium tracking-wide text-[var(--mk-muted)] uppercase">
						Transform
					</p>
					<div class="mt-2 grid grid-cols-2 gap-2">
						<span
							class="flex h-7 items-center justify-between rounded-md border border-[var(--mk-border)] bg-[var(--mk-well)] px-2 text-[10px] text-[var(--mk-muted)]"
						>
							<span>X</span>
							<span class="font-mono text-[var(--mk-ink)]">0</span>
						</span>
						<span
							class="flex h-7 items-center justify-between rounded-md border border-[var(--mk-border)] bg-[var(--mk-well)] px-2 text-[10px] text-[var(--mk-muted)]"
						>
							<span>Y</span>
							<span class="font-mono text-[var(--mk-ink)]">0</span>
						</span>
					</div>
					<div class="mt-3 flex items-center justify-between text-[10px]">
						<span class="text-[var(--mk-muted)]">Scale</span>
						<span class="font-mono text-[var(--mk-ink)]">100%</span>
					</div>
					<div class="mt-2 h-1 rounded-full bg-[var(--mk-border-strong)]">
						<div class="h-full w-1/2 rounded-full bg-[var(--mk-accent)]"></div>
					</div>
				</div>

				<div class="border-t border-[var(--mk-border)] pt-3">
					<div class="flex items-center justify-between text-[10px]">
						<span class="font-medium text-[var(--mk-muted)]">Opacity</span>
						<span class="font-mono text-[var(--mk-ink)]">100%</span>
					</div>
					<div class="mt-2 h-1 rounded-full bg-[var(--mk-border-strong)]">
						<div class="h-full w-[92%] rounded-full bg-[var(--mk-accent)]"></div>
					</div>
				</div>

				<div class="border-t border-[var(--mk-border)] pt-3">
					<p class="text-[10px] font-medium tracking-wide text-[var(--mk-muted)] uppercase">Clip</p>
					<dl class="mt-2 space-y-1.5 text-[10px]">
						<div class="flex items-center justify-between">
							<dt class="text-[var(--mk-muted)]">Duration</dt>
							<dd class="font-mono text-[var(--mk-ink)]">00:00:26:04</dd>
						</div>
						<div class="flex items-center justify-between">
							<dt class="text-[var(--mk-muted)]">Speed</dt>
							<dd class="font-mono text-[var(--mk-ink)]">1.0x</dd>
						</div>
						<div class="flex items-center justify-between">
							<dt class="text-[var(--mk-muted)]">Fit</dt>
							<dd class="text-[var(--mk-ink)]">Cover</dd>
						</div>
					</dl>
				</div>
			</div>
		</div>
	</div>

	<!-- timeline: thin toolbar, ruler and three tracks -->
	<div class="border-t border-[var(--mk-border)] bg-[var(--mk-panel)]">
		<div
			class="flex h-8 shrink-0 items-center gap-1 border-b border-[var(--mk-border)] px-2 text-[var(--mk-muted)]"
		>
			<Icon icon="SkipBack" class="size-3.5" />
			<Icon icon="Play" class="size-3.5" />
			<Icon icon="Undo" class="hidden size-3.5 sm:block" />
			<Icon icon="Redo2" class="hidden size-3.5 sm:block" />
			<span class="mx-1 h-4 w-px bg-[var(--mk-border)]"></span>
			<Icon icon="Scissors" class="size-3.5" />
			<Icon icon="Magnet" class="hidden size-3.5 text-[var(--mk-accent)] sm:block" />
			<span
				class="ml-auto hidden font-mono text-[10px] text-[var(--mk-muted)] tabular-nums sm:inline"
			>
				00:00:12:04
			</span>
			<span class="mx-1 hidden h-4 w-px bg-[var(--mk-border)] sm:block"></span>
			<Icon icon="Minus" class="hidden size-3.5 sm:block" />
			<span class="hidden h-1 w-12 rounded-full bg-[var(--mk-border-strong)] sm:block"></span>
			<Icon icon="Plus" class="hidden size-3.5 sm:block" />
		</div>
		<div class="flex">
			<div class="hidden w-10 shrink-0 border-r border-[var(--mk-border)] sm:block">
				<div class="h-5 border-b border-[var(--mk-border)]"></div>
				{#each timelineTracks as track (track.label)}
					<div
						class="flex h-7 items-center justify-center border-b border-[var(--mk-border)] last:border-b-0"
					>
						<span class="font-mono text-[9px] text-[var(--mk-muted)]">{track.label}</span>
					</div>
				{/each}
			</div>
			<div class="relative min-w-0 flex-1">
				<div
					class="flex h-5 items-center justify-between border-b border-[var(--mk-border)] bg-[var(--mk-ruler)] px-2 font-mono text-[8px] text-[var(--mk-muted)]"
				>
					<span>00:00</span>
					<span class="hidden sm:inline">00:05</span>
					<span>00:10</span>
					<span class="hidden sm:inline">00:15</span>
					<span>00:20</span>
				</div>
				{#each timelineTracks as track, index (track.label)}
					<div
						class="relative h-7 border-b border-[var(--mk-border)] last:border-b-0 {index % 2 === 0
							? 'bg-[var(--mk-lane)]'
							: 'bg-[var(--mk-lane-alt)]'}"
					>
						{#each track.clips as clip (clip.left)}
							<div
								class="absolute top-1 bottom-1 flex items-center overflow-hidden rounded-sm border px-1.5 {clip.active
									? 'border-[var(--mk-accent)] bg-[var(--mk-wash)] text-[var(--mk-accent)]'
									: 'border-[var(--mk-border-strong)] bg-[var(--mk-hover)] text-[var(--mk-muted)]'}"
								style:left={clip.left}
								style:width={clip.width}
							>
								<span class="hidden truncate text-[9px] sm:inline">{clip.label}</span>
							</div>
						{/each}
					</div>
				{/each}
				<div
					class="pointer-events-none absolute top-0 bottom-0 left-[32.5%] w-px bg-[var(--mk-accent)]"
				>
					<span class="absolute -top-0 -left-[3px] size-1.5 rounded-full bg-[var(--mk-accent)]"
					></span>
				</div>
			</div>
		</div>
	</div>
</div>

<style>
	.editor-mock {
		--mk-canvas: #0b0c0e;
		--mk-panel: #131417;
		--mk-well: #08090a;
		--mk-hover: #1e2126;
		--mk-border: #26282e;
		--mk-border-strong: #383c44;
		--mk-ink: #f2f3f5;
		--mk-muted: #9aa0a6;
		--mk-accent: #4c8dff;
		--mk-wash: rgb(76 141 255 / 0.14);
		--mk-lane: #0d0e10;
		--mk-lane-alt: #111215;
		--mk-ruler: #101113;
	}

	/* The full duration only fits while the inspector is closed and the library is beside the stage. */
	.mk-duration {
		display: none;
	}

	@media (min-width: 1024px) and (max-width: 1279px) {
		.mk-duration {
			display: inline;
		}
	}
</style>
