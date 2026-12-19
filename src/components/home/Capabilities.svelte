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

	const groups: {
		icon: IconName;
		title: MessageKey;
		body: MessageKey;
		items: MessageKey[];
	}[] = [
		{
			icon: 'Film',
			title: 'homeCapTimelineTitle',
			body: 'homeCapTimelineBody',
			items: ['homeFeatureTimeline', 'homeFeatureKeyframes', 'homeFeatureMarkers', 'homeFeatureHistory']
		},
		{
			icon: 'Palette',
			title: 'homeCapPictureTitle',
			body: 'homeCapPictureBody',
			items: ['homeFeatureColor', 'homeFeatureChroma', 'homeFeatureSpeed', 'homeFeatureStickers']
		},
		{
			icon: 'Captions',
			title: 'homeCapSoundTitle',
			body: 'homeCapSoundBody',
			items: ['homeFeatureCaptions', 'homeFeatureSilence', 'homeFeatureMixer']
		},
		{
			icon: 'ArrowDownToLine',
			title: 'homeCapDeliveryTitle',
			body: 'homeCapDeliveryBody',
			items: ['homeFeatureExport', 'homeFeaturePresets', 'homeFeatureInstall']
		}
	];
</script>

<section id="capabilities" bind:this={section} class="scroll-mt-16 px-4 pt-20 sm:px-6 sm:pt-28">
	<div class="mx-auto max-w-[1040px]">
		<div class="border-b border-border pb-6">
			<h2 class="text-[28px] leading-[1.1] font-medium tracking-[-0.025em] text-foreground sm:text-[36px]">
				{t('homeCapabilitiesTitle')}
			</h2>
			<p class="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
				{t('homeCapabilitiesLead')}
			</p>
		</div>

		<div class="mt-3 grid gap-3 sm:grid-cols-2">
			{#each groups as group (group.title)}
				<article
					data-reveal
					class="rounded-xl border border-border bg-card p-5 transition-colors hover:border-border-strong sm:p-6"
				>
					<div class="flex items-start gap-3.5">
						<span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground/70">
							<Icon icon={group.icon} class="size-4" />
						</span>
						<div class="min-w-0">
							<h3 class="text-[15px] font-medium text-foreground">{t(group.title)}</h3>
							<p class="mt-1 text-[13px] leading-relaxed text-muted-foreground">{t(group.body)}</p>
						</div>
					</div>

					<ul class="mt-5 border-t border-border">
						{#each group.items as item (item)}
							<li class="flex items-start gap-2.5 border-b border-border py-2.5 last:border-b-0 last:pb-0">
								<Icon icon="Check" class="mt-0.5 size-3.5 shrink-0 text-primary" />
								<span class="text-[13px] leading-snug text-foreground/75">{t(item)}</span>
							</li>
						{/each}
					</ul>
				</article>
			{/each}
		</div>
	</div>
</section>
