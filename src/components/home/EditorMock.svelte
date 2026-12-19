<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import type { IconName } from '$lib/icons/Icon.svelte';

	const tools: IconName[] = ['Image', 'Music2', 'Type', 'Sticker', 'Captions'];
</script>

<!-- a quiet drawing of the editor frame: the real thing at /editor, no fake UI behaviour -->
<div
	class="overflow-hidden rounded-xl border border-border bg-white shadow-[0_24px_60px_-40px_rgba(0,0,0,0.22)]"
	aria-hidden="true"
>
	<div class="flex h-8 items-center gap-4 border-b border-border px-3 text-xs text-muted-foreground">
		<div class="flex items-center gap-1.5">
			<span class="size-2 rounded-full border border-border"></span>
			<span class="size-2 rounded-full border border-border"></span>
			<span class="size-2 rounded-full border border-border"></span>
		</div>
		<span class="text-xs font-medium tracking-tight text-foreground">Viko</span>
		<span class="hidden gap-3 sm:flex">
			<span>File</span>
			<span>Edit</span>
			<span>View</span>
		</span>
		<div class="ml-auto flex items-center gap-1.5">
			<span class="h-3.5 w-10 rounded-sm border border-border"></span>
			<span class="h-3.5 w-12 rounded bg-[#111827]"></span>
		</div>
	</div>

	<div class="flex">
		<div class="hidden w-8 shrink-0 flex-col items-center gap-3 border-r border-border py-4 sm:flex">
			{#each tools as Tool, i (i)}
				<Icon icon={Tool} class="size-3 {i === 0 ? 'text-foreground' : 'text-muted-foreground/50'}" />
			{/each}
		</div>

		<div class="flex min-w-0 flex-1 flex-col">
			<div class="flex justify-center bg-[#f6f6f6] px-4 py-4 sm:py-6">
				<div
					class="flex aspect-video w-full max-w-md items-center justify-center rounded-sm border border-border bg-white"
				>
					<span class="text-xs font-medium tracking-[0.2em] text-[#b4b4b4]">VIKO</span>
				</div>
			</div>

			<div
				class="flex h-6 items-center gap-2 border-y border-border px-3 text-xs text-muted-foreground"
			>
				<span class="font-mono tabular-nums text-foreground">00:00:12:04</span>
				<span>/</span>
				<span class="font-mono tabular-nums">00:01:38:11</span>
				<span class="ml-auto size-2 rounded-full border border-border"></span>
			</div>

			<div class="relative space-y-1.5 bg-white px-3 py-3">
				<!-- the editor's playhead is red; it is the only colour on the page -->
				<div class="absolute top-0 bottom-0 left-[34%] w-0.5 bg-[#0E7490]" aria-hidden="true">
					<span class="absolute -top-0 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-[#0E7490]"
					></span>
				</div>
				<div class="flex items-center gap-2">
					<span class="w-8 text-[7px] text-muted-foreground">V1</span>
					<div class="h-4 w-1/3 rounded-[2px] border border-border bg-[#ececec]"></div>
					<div class="h-4 w-1/4 rounded-[2px] border border-border bg-[#f4f4f4]"></div>
					<div class="h-4 flex-1 rounded-[2px] border border-border bg-[#fafafa]"></div>
				</div>
				<div class="flex items-center gap-2">
					<span class="w-8 text-[7px] text-muted-foreground">V2</span>
					<div class="ml-[36%] h-4 w-1/5 rounded-[2px] border border-border bg-[#f4f4f4]"></div>
				</div>
				<div class="flex items-center gap-2">
					<span class="w-8 text-[7px] text-muted-foreground">A1</span>
					<div class="h-3 w-2/5 rounded-[2px] border border-border bg-[#f4f4f4]"></div>
					<div class="h-3 w-1/3 rounded-[2px] border border-border bg-[#fafafa]"></div>
				</div>
				<div class="flex items-center gap-2 pt-1">
					<span class="w-8"></span>
					<span class="h-px flex-1 bg-border"></span>
				</div>
			</div>
		</div>
	</div>
</div>
