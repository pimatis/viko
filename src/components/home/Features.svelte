<script lang="ts">
	import {
		ArrowDownToLine,
		Captions,
		Film,
		Gauge,
		KeyRound,
		Palette,
		Pipette,
		Scissors,
		Sticker,
		BookMarked,
		History
	} from '@lucide/svelte';
	import { t } from '$lib/i18n/index.svelte';

	const items = [
		{ icon: Film, key: 'homeFeatureTimeline' },
		{ icon: KeyRound, key: 'homeFeatureKeyframes' },
		{ icon: Palette, key: 'homeFeatureColor' },
		{ icon: Pipette, key: 'homeFeatureChroma' },
		{ icon: Captions, key: 'homeFeatureCaptions' },
		{ icon: Gauge, key: 'homeFeatureSpeed' },
		{ icon: Sticker, key: 'homeFeatureStickers' },
		{ icon: BookMarked, key: 'homeFeatureMarkers' },
		{ icon: History, key: 'homeFeatureHistory' },
		{ icon: Scissors, key: 'homeFeatureSilence' },
		{ icon: ArrowDownToLine, key: 'homeFeaturePresets' }
	] as const;
</script>

<section class="px-4 pt-24 sm:px-6 sm:pt-32 lg:px-14 xl:px-16">
	<div class="border-t border-border pt-14 lg:px-6 xl:px-8">
		<h2 class="text-2xl font-semibold tracking-[-0.02em] text-foreground sm:text-3xl">
			{t('homeFeaturesTitle')}
		</h2>
		<ul class="mt-8 grid gap-x-10 gap-y-4 sm:grid-cols-2">
			{#each items as item (item.key)}
				<li class="flex items-center gap-3 text-sm text-foreground">
					<item.icon class="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
					<span>{t(item.key)}</span>
				</li>
			{/each}
		</ul>
	</div>
</section>
