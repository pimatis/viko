<script lang="ts">
	import DocShell from '../docs/DocShell.svelte';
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

	const items = $derived(sections.map((section) => ({ id: section.id, label: section.heading })));
</script>

<DocShell {title} {lead} {updated} {items} tocLabel={t('legalContents')}>
	<div class="flex flex-col">
		{#each sections as section, index (section.id)}
			<section
				id={section.id}
				class="scroll-mt-24 border-b border-border py-7 first:pt-0 last:border-b-0"
			>
				<div class="flex items-baseline gap-3">
					<span class="timecode text-[11px] text-muted-foreground/70"
						>{String(index + 1).padStart(2, '0')}</span
					>
					<h2 class="text-[18px] font-medium tracking-[-0.015em] text-foreground">
						{section.heading}
					</h2>
				</div>
				<p class="mt-3 text-[15px] leading-[1.65] text-muted-foreground sm:text-base">
					{section.body}
				</p>
				{#if section.items}
					<ul class="mt-4 flex flex-col gap-2.5">
						{#each section.items as item (item)}
							<li
								class="flex items-start gap-3 text-[15px] leading-[1.65] text-muted-foreground sm:text-base"
							>
								<span
									class="mt-[0.62em] size-1 shrink-0 rounded-full bg-muted-foreground/50"
									aria-hidden="true"
								></span>
								<span>{item}</span>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/each}

		<aside class="mt-10 rounded-lg border border-border bg-card p-5 sm:p-6">
			<div class="flex items-start gap-3.5">
				<span
					class="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground"
				>
					<svg
						width="16"
						height="16"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path
							d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"
						/>
					</svg>
				</span>
				<div>
					<h2 class="text-[15px] font-medium text-foreground">{t('legalQuestions')}</h2>
					<p class="mt-1 text-[13px] leading-relaxed text-muted-foreground">
						{t('legalQuestionsBody')}
					</p>
					<a
						href="https://github.com/pimatis/viko/issues"
						target="_blank"
						rel="external"
						class="mt-3 inline-flex h-8 items-center rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
					>
						GitHub
					</a>
				</div>
			</div>
		</aside>
	</div>
</DocShell>
