<script lang="ts">
	import { onMount } from 'svelte';
	import EditorMock from './EditorMock.svelte';
	import { heroIntro } from '$lib/motion';
	import { t } from '$lib/i18n/index.svelte';

	let section: HTMLElement | null = $state(null);

	onMount(() => {
		if (section) heroIntro(section);
	});
</script>

<!-- Apple-style hero: centred type, one clear promise, the product below -->
<section bind:this={section} class="px-4 pt-12 pb-4 text-center sm:pt-24">
	<h1
		data-hero-item
		class="mx-auto max-w-4xl text-[34px] leading-[1.06] font-medium tracking-[-0.03em] text-foreground min-[420px]:text-[44px] sm:text-[64px] lg:text-[80px]"
	>
		{t('homeHeroTitle')}
	</h1>
	<p
		data-hero-item
		class="mx-auto mt-4 max-w-2xl text-[19px] leading-[1.4] font-medium tracking-[-0.01em] text-foreground/50 sm:text-[24px]"
	>
		{t('homeHeroAccent')}
	</p>
	<p data-hero-item class="mx-auto mt-5 max-w-xl text-[15px] leading-relaxed text-foreground/60 sm:text-base">
		{t('homeHeroBody')}
	</p>

	<div data-hero-item class="mt-8 flex flex-wrap items-center justify-center gap-x-7 gap-y-3">
		<a
			href="/editor"
			class="inline-flex h-9 items-center rounded-lg bg-[#0E7490] px-5 text-[13px] font-medium text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.4),0_1px_2px_rgba(0,0,0,0.06)] transition-colors hover:bg-[#155E75] active:bg-[#164E63]"
		>
			{t('homeStartEditing')}
		</a>
		<a
			href="/guide"
			class="group inline-flex items-center gap-1 text-[15px] font-medium text-[#0E7490] hover:underline"
		>
			{t('homeReadGuide')}
			<svg
				width="7"
				height="12"
				viewBox="0 0 7 12"
				fill="none"
				aria-hidden="true"
				class="transition-transform group-hover:translate-x-0.5"
			>
				<path
					d="M1 1l5 5-5 5"
					stroke="currentColor"
					stroke-width="1.6"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
		</a>
	</div>

	<div data-hero-mock class="mx-auto mt-14 max-w-[1040px] sm:mt-20">
		<EditorMock />
	</div>
</section>
