<script lang="ts">
	import { resolve } from '$app/paths';
	import { t } from '$lib/i18n/index.svelte';
</script>

<section class="px-4 pt-20 pb-20 sm:px-6 sm:pt-28 sm:pb-24">
	<div class="mx-auto max-w-[1040px]">
		<div
			class="flex flex-col items-start gap-6 border-t border-border pt-10 sm:flex-row sm:items-end sm:justify-between"
		>
			<div class="max-w-xl">
				<h2
					class="text-[28px] leading-[1.1] font-medium tracking-[-0.025em] text-foreground sm:text-[36px]"
				>
					{t('homeClosingTitle')}
				</h2>
				<p class="mt-3 text-[14px] leading-relaxed text-muted-foreground">{t('homeClosingBody')}</p>
			</div>
			<div class="flex flex-wrap items-center gap-3">
				<a
					href={resolve('/editor')}
					class="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-[13px] font-medium text-primary-foreground transition-colors hover:bg-primary-hover active:bg-primary-active"
				>
					{t('homeStartEditing')}
				</a>
				<a
					href="/guide"
					class="inline-flex h-10 items-center rounded-lg px-3 text-[13px] font-medium text-foreground hover:underline"
				>
					{t('homeReadGuide')}
				</a>
			</div>
		</div>
	</div>
</section>
