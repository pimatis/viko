<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { revealOnScroll } from '$lib/motion';
	import { t } from '$lib/i18n/index.svelte';

	let section: HTMLElement | null = $state(null);

	onMount(() => {
		if (section) return revealOnScroll(section, '[data-reveal]');
	});
</script>

<section bind:this={section} class="px-4 pt-20 pb-20 sm:px-6 sm:pt-28 sm:pb-28">
	<div class="mx-auto max-w-[1040px]">
		<div
			data-reveal
			class="flex flex-col items-start gap-6 rounded-xl border border-border bg-card p-6 sm:flex-row sm:items-center sm:justify-between sm:p-10"
		>
			<div class="max-w-lg">
				<h2 class="text-[26px] leading-[1.1] font-medium tracking-[-0.025em] text-foreground sm:text-[32px]">
					{t('homeClosingTitle')}
				</h2>
				<p class="mt-2.5 text-[14px] leading-relaxed text-muted-foreground">{t('homeClosingBody')}</p>
			</div>
			<div class="flex flex-wrap items-center gap-x-6 gap-y-3">
				<a
					href={resolve('/editor')}
					class="inline-flex h-9 items-center rounded-lg bg-[#0E7490] px-5 text-[13px] font-medium text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.4),0_1px_2px_rgba(0,0,0,0.06)] transition-colors hover:bg-[#155E75] active:bg-[#164E63]"
				>
					{t('homeStartEditing')}
				</a>
				<a href="/guide" class="text-[13px] font-medium text-foreground hover:underline">
					{t('homeReadGuide')}
				</a>
			</div>
		</div>
	</div>
</section>
