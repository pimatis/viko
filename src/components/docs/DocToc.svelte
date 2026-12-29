<script lang="ts">
	type TocItem = { id: string; label: string };

	let { items, label }: { items: TocItem[]; label: string } = $props();

	let active = $state('');
	let details: HTMLDetailsElement | null = $state(null);

	// Highlight the section currently under the top bar; the last section wins
	// at the bottom of the page, so short final sections still light up.
	$effect(() => {
		const ids = items.map((item) => item.id);
		if (ids.length === 0) return;

		let frame = 0;
		const update = () => {
			frame = 0;
			const offset = 120;
			let current = ids[0];
			for (const id of ids) {
				const element = document.getElementById(id);
				if (element && element.getBoundingClientRect().top <= offset) current = id;
			}
			if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
				current = ids[ids.length - 1];
			}
			active = current;
		};
		const schedule = () => {
			if (frame) return;
			frame = requestAnimationFrame(update);
		};

		update();
		window.addEventListener('scroll', schedule, { passive: true });
		window.addEventListener('resize', schedule);
		return () => {
			if (frame) cancelAnimationFrame(frame);
			window.removeEventListener('scroll', schedule);
			window.removeEventListener('resize', schedule);
		};
	});
</script>

<!-- Desktop: sticky rail beside the column. -->
<aside class="hidden lg:sticky lg:top-20 lg:block lg:self-start">
	<p class="text-xs font-medium text-muted-foreground">{label}</p>
	<nav class="mt-3 border-l border-border" aria-label={label}>
		<ol class="flex flex-col">
			{#each items as item, index (item.id)}
				<li>
					<a
						href={'#' + item.id}
						aria-current={active === item.id ? 'location' : undefined}
						class="-ml-px flex items-baseline gap-2.5 border-l py-1.5 pl-3 text-[13px] transition-colors {active ===
						item.id
							? 'border-primary font-medium text-foreground'
							: 'border-transparent text-muted-foreground hover:border-border-strong hover:text-foreground'}"
					>
						<span class="timecode text-[11px] text-muted-foreground/70"
							>{String(index + 1).padStart(2, '0')}</span
						>
						<span>{item.label}</span>
					</a>
				</li>
			{/each}
		</ol>
	</nav>
</aside>

<!-- Mobile: collapsible contents above the document. -->
<details bind:this={details} class="group rounded-lg border border-border bg-card lg:hidden">
	<summary
		class="flex cursor-pointer list-none items-center justify-between gap-3 px-3.5 py-2.5 text-[13px] font-medium text-foreground [&::-webkit-details-marker]:hidden"
	>
		<span>{label}</span>
		<svg
			width="12"
			height="12"
			viewBox="0 0 12 12"
			fill="none"
			aria-hidden="true"
			class="text-muted-foreground transition-transform group-open:rotate-90"
		>
			<path
				d="M4 2l4 4-4 4"
				stroke="currentColor"
				stroke-width="1.4"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		</svg>
	</summary>
	<nav class="border-t border-border px-2 py-2" aria-label={label}>
		<ol class="flex flex-col">
			{#each items as item, index (item.id)}
				<li>
					<a
						href={'#' + item.id}
						aria-current={active === item.id ? 'location' : undefined}
						onclick={() => {
							if (details) details.open = false;
						}}
						class="flex items-baseline gap-2.5 rounded-md px-2 py-2 text-[13px] transition-colors {active ===
						item.id
							? 'bg-muted font-medium text-foreground'
							: 'text-muted-foreground hover:bg-muted hover:text-foreground'}"
					>
						<span class="timecode text-[11px] text-muted-foreground/70"
							>{String(index + 1).padStart(2, '0')}</span
						>
						<span>{item.label}</span>
					</a>
				</li>
			{/each}
		</ol>
	</nav>
</details>
