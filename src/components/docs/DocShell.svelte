<script lang="ts">
	import type { Snippet } from 'svelte';
	import DocHeader from './DocHeader.svelte';
	import DocToc from './DocToc.svelte';
	import HomeFooter from '../home/HomeFooter.svelte';
	import { t } from '$lib/i18n/index.svelte';

	type TocItem = { id: string; label: string };

	let {
		title,
		lead,
		updated,
		kicker,
		items,
		tocLabel,
		children
	}: {
		title: string;
		lead: string;
		updated?: string;
		kicker?: string;
		items: TocItem[];
		tocLabel: string;
		children: Snippet;
	} = $props();
</script>

<div class="flex min-h-screen flex-col bg-background text-foreground">
	<DocHeader />

	<main class="flex-1 px-4 py-10 sm:px-6 sm:py-14">
		<div class="mx-auto max-w-[1040px]">
			<header class="max-w-[70ch] border-b border-border pb-8">
				{#if kicker}
					<p class="timecode text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
						{kicker}
					</p>
				{/if}
				<h1
					class="mt-2 text-[32px] leading-[1.08] font-medium tracking-[-0.03em] text-foreground sm:text-[42px]"
				>
					{title}
				</h1>
				{#if updated}
					<p class="timecode mt-3 text-xs text-muted-foreground">{t('lastUpdated')}: {updated}</p>
				{/if}
				<p class="mt-4 text-[15px] leading-[1.65] text-muted-foreground sm:text-base">{lead}</p>
			</header>

			<div class="mt-8 grid gap-8 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-14">
				<DocToc {items} label={tocLabel} />
				<div class="max-w-[70ch] min-w-0">
					{@render children()}
				</div>
			</div>
		</div>
	</main>

	<HomeFooter />
</div>
