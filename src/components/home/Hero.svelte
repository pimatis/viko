<script lang="ts">
	import EditorMock from './EditorMock.svelte';
	import { t } from '$lib/i18n/index.svelte';
</script>

<!-- hero: one idea, one type scale, the editor drawing below it -->
<section class="px-4 pt-16 sm:px-6 sm:pt-24 lg:px-14 lg:pt-32 xl:px-16">
	<div class="lg:px-6 xl:px-8">
		<h1
			class="max-w-3xl text-[2.5rem] leading-[1.04] font-semibold tracking-[-0.03em] text-foreground sm:text-6xl lg:text-7xl"
		>
			{t('homeHeroTitle')}
			<span class="block text-muted-foreground">{t('homeHeroAccent')}</span>
		</h1>
		<p class="mt-6 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
			{t('homeHeroBody')}
		</p>
		<div class="mt-8 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
			<a
				href="/editor"
				class="inline-flex h-11 items-center justify-center rounded-full bg-foreground px-6 text-sm font-medium text-background transition-opacity hover:opacity-90"
			>
				{t('homeStartEditing')}
			</a>
			<a
				href="/guide"
				class="inline-flex h-11 items-center justify-center rounded-full border border-border px-6 text-sm font-medium text-foreground transition-colors hover:bg-muted"
			>
				{t('homeReadGuide')}
			</a>
		</div>
	</div>

	<div class="mt-14 sm:mt-20 lg:px-6 xl:px-8">
		<EditorMock />
	</div>
</section>
