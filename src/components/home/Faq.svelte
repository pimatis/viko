<script lang="ts">
	import { onMount } from 'svelte';
	import { revealOnScroll } from '$lib/motion';
	import { t, type MessageKey } from '$lib/i18n/index.svelte';

	let section: HTMLElement | null = $state(null);

	onMount(() => {
		if (section) return revealOnScroll(section, '[data-reveal]');
	});

	const faqs: { q: MessageKey; a: MessageKey }[] = [
		{ q: 'homeFaqQ1', a: 'homeFaqA1' },
		{ q: 'homeFaqQ2', a: 'homeFaqA2' },
		{ q: 'homeFaqQ3', a: 'homeFaqA3' },
		{ q: 'homeFaqQ4', a: 'homeFaqA4' },
		{ q: 'homeFaqQ5', a: 'homeFaqA5' },
		{ q: 'homeFaqQ6', a: 'homeFaqA6' }
	];
</script>

<section id="faq" bind:this={section} class="scroll-mt-16 px-4 pt-20 sm:px-6 sm:pt-28">
	<div class="mx-auto max-w-[1040px]">
		<div class="max-w-2xl">
			<h2 class="text-[28px] leading-[1.1] font-medium tracking-[-0.025em] text-foreground sm:text-[36px]">
				{t('homeFaqTitle')}
			</h2>
			<p class="mt-3 text-[15px] leading-relaxed text-muted-foreground">{t('homeFaqLead')}</p>
		</div>

		<div class="mt-8 grid gap-3 sm:grid-cols-2">
			{#each faqs as faq (faq.q)}
				<details
					data-reveal
					class="group rounded-xl border border-border bg-card px-5 py-4 transition-colors open:border-border-strong sm:px-6"
				>
					<summary
						class="flex cursor-pointer list-none items-center justify-between gap-4 text-[14px] font-medium text-foreground [&::-webkit-details-marker]:hidden"
					>
						{t(faq.q)}
						<svg
							width="12"
							height="12"
							viewBox="0 0 12 12"
							fill="none"
							aria-hidden="true"
							class="shrink-0 text-muted-foreground transition-transform group-open:rotate-45"
						>
							<path
								d="M6 1v10M1 6h10"
								stroke="currentColor"
								stroke-width="1.4"
								stroke-linecap="round"
							/>
						</svg>
					</summary>
					<p class="mt-2.5 text-[13px] leading-relaxed text-muted-foreground">{t(faq.a)}</p>
				</details>
			{/each}
		</div>
	</div>
</section>
