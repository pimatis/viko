<script lang="ts">
	import { resolve } from '$app/paths';
	import Brand from './Brand.svelte';
	import HomeFooter from './HomeFooter.svelte';
	import LanguageMenu from './LanguageMenu.svelte';
	import { t } from '$lib/i18n/index.svelte';

	type LegalSection = {
		id: string;
		heading: string;
		body: string;
		items?: string[];
	};

	let {
		title,
		updated,
		lead,
		sections
	}: {
		title: string;
		updated: string;
		lead: string;
		sections: LegalSection[];
	} = $props();
</script>

<div class="flex min-h-screen flex-col bg-background text-foreground">
	<header class="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-xl">
		<div class="mx-auto flex h-12 max-w-[1040px] items-center justify-between gap-4 px-4 sm:px-6">
			<Brand />
			<nav class="flex items-center gap-2 sm:gap-3" aria-label={t('menu')}>
				<a href={resolve('/')} class="hidden text-[13px] text-muted-foreground transition-colors hover:text-foreground sm:block"
					>{t('backToHome')}</a
				>
				<span class="hidden h-4 w-px bg-border sm:block" aria-hidden="true"></span>
				<LanguageMenu />
				<a
					href={resolve('/editor')}
					class="inline-flex h-8 items-center rounded-lg bg-[#0E7490] px-3.5 text-[13px] font-medium text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.4),0_1px_2px_rgba(0,0,0,0.06)] transition-colors hover:bg-[#155E75] active:bg-[#164E63]"
				>
					{t('homeStartEditing')}
				</a>
			</nav>
		</div>
	</header>

	<main class="flex-1 px-4 py-12 sm:px-6 sm:py-16">
		<div class="mx-auto max-w-[1040px]">
			<header class="max-w-3xl border-b border-border pb-8">
				<p class="timecode text-xs text-muted-foreground">{t('lastUpdated')}: {updated}</p>
				<h1 class="mt-3 text-[32px] leading-[1.1] font-medium tracking-[-0.025em] text-foreground sm:text-[44px]">
					{title}
				</h1>
				<p class="mt-4 text-[15px] leading-relaxed text-muted-foreground">{lead}</p>
			</header>

			<div class="mt-10 grid gap-10 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-14">
				<!-- contents stays in view on a long document -->
				<aside class="lg:sticky lg:top-24 lg:self-start">
					<h2 class="text-xs font-medium text-muted-foreground">{t('legalContents')}</h2>
					<nav class="mt-3 border-l border-border">
						<ol class="flex flex-col">
							{#each sections as section, index (section.id)}
								<li>
									<a
										href={'#' + section.id}
										class="flex items-baseline gap-2.5 border-l border-transparent py-1.5 pl-3 text-[13px] text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
									>
										<span class="timecode text-xs text-muted-foreground/70"
											>{String(index + 1).padStart(2, '0')}</span
										>
										{section.heading}
									</a>
								</li>
							{/each}
						</ol>
					</nav>
				</aside>

				<div class="max-w-3xl">
					{#each sections as section (section.id)}
						<section id={section.id} class="scroll-mt-20 border-b border-border py-7 first:pt-0 last:border-b-0">
							<h2 class="text-[17px] font-medium text-foreground">{section.heading}</h2>
							<p class="mt-2.5 text-[14px] leading-relaxed text-muted-foreground">{section.body}</p>
							{#if section.items}
								<ul class="mt-4 flex flex-col gap-2">
									{#each section.items as item (item)}
										<li class="flex items-start gap-2.5 text-[14px] text-muted-foreground">
											<span class="mt-2 size-1 shrink-0 rounded-full bg-primary/50" aria-hidden="true"></span>
											<span class="leading-relaxed">{item}</span>
										</li>
									{/each}
								</ul>
							{/if}
						</section>
					{/each}

					<aside class="mt-10 rounded-xl border border-border bg-card p-5 sm:p-6">
						<div class="flex items-start gap-3.5">
							<span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground/70">
								<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
									<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
								</svg>
							</span>
							<div>
								<h2 class="text-[15px] font-medium text-foreground">{t('legalQuestions')}</h2>
								<p class="mt-1 text-[13px] leading-relaxed text-muted-foreground">{t('legalQuestionsBody')}</p>
								<a
									href="https://github.com/pimatis/viko/issues"
									target="_blank"
									rel="external"
									class="mt-3 inline-flex h-8 items-center rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground shadow-[inset_0_1px_0_0_rgba(255,255,255,0.8),0_1px_1px_rgba(0,0,0,0.03)] transition-colors hover:bg-accent"
								>
									GitHub
								</a>
							</div>
						</div>
					</aside>
				</div>
			</div>
		</div>
	</main>

	<HomeFooter />
</div>
