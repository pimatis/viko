<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import type { IconName } from '$lib/icons/Icon.svelte';
	import { t, type MessageKey } from '$lib/i18n/index.svelte';

	const features: { icon: IconName; label: MessageKey }[] = [
		{ icon: 'Film', label: 'homeFeatureTimeline' },
		{ icon: 'Diamond', label: 'homeFeatureKeyframes' },
		{ icon: 'Palette', label: 'homeFeatureColor' },
		{ icon: 'Contrast', label: 'homeFeatureChroma' },
		{ icon: 'Captions', label: 'homeFeatureCaptions' },
		{ icon: 'Scissors', label: 'homeFeatureSilence' },
		{ icon: 'SlidersHorizontal', label: 'homeFeatureMixer' },
		{ icon: 'ArrowDownToLine', label: 'homeFeatureExport' }
	];
</script>

<section id="capabilities" class="scroll-mt-20 px-4 pt-20 sm:px-6 sm:pt-28">
	<div class="mx-auto max-w-[1040px]">
		<div class="max-w-2xl">
			<h2
				class="text-[28px] leading-[1.1] font-medium tracking-[-0.025em] text-foreground sm:text-[36px]"
			>
				{t('homeCapabilitiesTitle')}
			</h2>
			<p class="mt-3 text-[15px] leading-relaxed text-muted-foreground">
				{t('homeCapabilitiesLead')}
			</p>
		</div>

		<ul class="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
			{#each features as feature (feature.label)}
				<li class="flex items-start gap-2.5 border-t border-border pt-3">
					<Icon icon={feature.icon} class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
					<span class="text-[13px] leading-snug text-foreground/80">{t(feature.label)}</span>
				</li>
			{/each}
		</ul>
	</div>
</section>
