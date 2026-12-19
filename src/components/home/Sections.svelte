<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from '$lib/icons/Icon.svelte';
	import type { IconName } from '$lib/icons/Icon.svelte';
	import { revealOnScroll } from '$lib/motion';
	import { t, type MessageKey } from '$lib/i18n/index.svelte';

	let section: HTMLElement | null = $state(null);

	onMount(() => {
		if (section) return revealOnScroll(section, '[data-reveal]');
	});

	const sections: {
		id: string;
		icon: IconName;
		title: MessageKey;
		body: MessageKey;
	}[] = [
		{
			id: 'local',
			icon: 'Lock',
			title: 'homeLocalTitle',
			body: 'homeLocalBody'
		},
		{
			id: 'offline',
			icon: 'Cloud',
			title: 'homeOfflineTitle',
			body: 'homeOfflineBody'
		},
		{
			id: 'transcript',
			icon: 'Captions',
			title: 'homeTranscriptTitle',
			body: 'homeTranscriptBody'
		},
		{
			id: 'export',
			icon: 'Download',
			title: 'homeExportTitle',
			body: 'homeExportBody'
		}
	];
</script>

<!-- product story: four compact cards, each closed by a small spec sheet -->
<section bind:this={section} class="px-4 pt-16 sm:px-6 sm:pt-24">
	<div class="mx-auto max-w-[1040px]">
		<div class="border-b border-border pb-6">
			<h2 class="text-[26px] leading-[1.1] font-medium tracking-[-0.025em] text-foreground sm:text-[32px]">
				{t('homeSectionsTitle')}
			</h2>
			<p class="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
				{t('homeSectionsLead')}
			</p>
		</div>

		<div class="mt-6 grid gap-3 sm:grid-cols-2">
			{#each sections as section, index (section.id)}
				<article
					id={section.id}
					data-reveal
					class="scroll-mt-20 rounded-xl border border-border bg-card p-5 transition-colors hover:border-border-strong sm:p-6"
				>
					<div class="flex items-center justify-between">
						<span class="flex size-7 items-center justify-center rounded-lg bg-muted text-foreground/70">
							<Icon icon={section.icon} class="size-4" />
						</span>
						<span class="timecode text-xs text-muted-foreground"
							>{String(index + 1).padStart(2, '0')}</span
						>
					</div>

					<h3 class="mt-4 text-[20px] leading-[1.15] font-medium tracking-[-0.02em] text-foreground sm:text-[22px]">
						{t(section.title)}
					</h3>
					<p class="mt-2.5 text-[14px] leading-relaxed text-foreground/60">
						{t(section.body)}
					</p>
				</article>
			{/each}
		</div>
	</div>
</section>
