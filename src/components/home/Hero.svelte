<script lang="ts">
	import EditorMock from './EditorMock.svelte';
	import { t } from '$lib/i18n/index.svelte';
</script>

<!-- Hero: one clear promise, two actions, and the editor itself below. -->
<section class="px-4 pt-14 pb-6 text-center sm:px-6 sm:pt-24">
	<h1
		class="mx-auto max-w-3xl text-[34px] leading-[1.05] font-medium tracking-[-0.035em] text-foreground min-[420px]:text-[44px] sm:text-[58px] lg:text-[68px]"
	>
		{t('homeHeroTitle')}
		<span class="mt-1 block text-muted-foreground">{t('homeHeroAccent')}</span>
	</h1>
	<p class="mx-auto mt-5 max-w-xl text-[15px] leading-relaxed text-muted-foreground sm:text-base">
		{t('homeHeroBody')}
	</p>

	<div class="mt-8 flex flex-wrap items-center justify-center gap-3">
		<a
			href="/editor"
			class="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-[13px] font-medium text-primary-foreground transition-colors hover:bg-primary-hover active:bg-primary-active"
		>
			{t('homeStartEditing')}
		</a>
		<a
			href="/guide"
			class="group inline-flex h-10 items-center gap-1.5 rounded-lg border border-border px-4 text-[13px] font-medium text-foreground transition-colors hover:bg-accent"
		>
			{t('homeReadGuide')}
			<svg
				width="7"
				height="12"
				viewBox="0 0 7 12"
				fill="none"
				aria-hidden="true"
				class="text-muted-foreground transition-transform group-hover:translate-x-0.5"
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

	<div class="mx-auto mt-12 max-w-[1040px] text-left sm:mt-16">
		<EditorMock />
	</div>
</section>
