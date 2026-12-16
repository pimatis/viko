<script lang="ts">
	import HomeFooter from '../../components/home/HomeFooter.svelte';
	import { resolve } from '$app/paths';
	import { t, i18n, setLocale } from '$lib/i18n/index.svelte';
	import { keymapGroups, labelFor, labelOf, groupLabel } from '$lib/editor/keymap';
	import type { MessageKey } from '$lib/i18n/en';

	type Section = {
		id: string;
		title: MessageKey;
		intro: MessageKey;
		/** steps joined with "|", one action per line */
		steps: MessageKey;
	};

	const sections: Section[] = [
		{ id: 'import', title: 'guideImportTitle', intro: 'guideImportIntro', steps: 'guideImportSteps' },
		{
			id: 'timeline',
			title: 'guideTimelineTitle',
			intro: 'guideTimelineIntro',
			steps: 'guideTimelineSteps'
		},
		{ id: 'cut', title: 'guideCutTitle', intro: 'guideCutIntro', steps: 'guideCutSteps' },
		{
			id: 'transcript',
			title: 'guideTranscriptTitle',
			intro: 'guideTranscriptIntro',
			steps: 'guideTranscriptSteps'
		},
		{ id: 'colour', title: 'guideColourTitle', intro: 'guideColourIntro', steps: 'guideColourSteps' },
		{ id: 'speed', title: 'guideSpeedTitle', intro: 'guideSpeedIntro', steps: 'guideSpeedSteps' },
		{
			id: 'stickers',
			title: 'guideStickersTitle',
			intro: 'guideStickersIntro',
			steps: 'guideStickersSteps'
		},
		{
			id: 'markers',
			title: 'guideMarkersTitle',
			intro: 'guideMarkersIntro',
			steps: 'guideMarkersSteps'
		},
		{ id: 'export', title: 'guideExportTitle', intro: 'guideExportIntro', steps: 'guideExportSteps' },
		{
			id: 'offline',
			title: 'guideOfflineTitle',
			intro: 'guideOfflineIntro',
			steps: 'guideOfflineSteps'
		},
		{
			id: 'shortcuts',
			title: 'guideShortcutsTitle',
			intro: 'guideShortcutsIntro',
			steps: 'guideShortcutsSteps'
		}
	];

	const groups = keymapGroups();

	function stepsOf(key: MessageKey): string[] {
		return t(key)
			.split('|')
			.map((step) => step.trim())
			.filter(Boolean);
	}
</script>

<svelte:head>
	<title>{t('guideTitle')} - Viko</title>
	<meta name="description" content={t('guideMetaDescription')} />
</svelte:head>

<header class="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md">
	<div class="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
		<a href={resolve('/')} class="flex items-center gap-2 text-foreground">
			<span
				class="flex size-6 items-center justify-center rounded-md bg-foreground text-[10px] font-bold text-background"
				aria-hidden="true">V</span
			>
			<span class="text-base font-semibold tracking-[-0.01em]">Viko</span>
		</a>

		<div class="flex items-center gap-3">
			<div class="flex items-center gap-1 text-xs" role="group" aria-label={t('language')}>
				{#each i18n.languages as language (language.id)}
					<button
						data-locale={language.id}
						class={i18n.locale === language.id
							? 'font-medium text-foreground'
							: 'text-muted-foreground hover:text-foreground'}
						onclick={() => setLocale(language.id)}
					>
						{language.id.toUpperCase()}
					</button>
				{/each}
			</div>
			<a
				href={resolve('/editor')}
				class="inline-flex h-8 items-center rounded-full bg-foreground px-4 text-xs font-medium text-background transition-opacity hover:opacity-90"
			>
				{t('homeStartEditing')}
			</a>
		</div>
	</div>
</header>

<main class="px-4 py-12 sm:px-6 sm:py-16">
	<div class="mx-auto max-w-6xl">
		<header class="max-w-2xl">
			<p class="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
				{t('guideKicker')}
			</p>
			<h1 class="mt-3 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
				{t('guideTitle')}
			</h1>
			<p class="mt-4 text-sm leading-relaxed text-muted-foreground">{t('guideLead')}</p>
		</header>

		<div class="mt-10 grid gap-10 min-[1440px]:grid-cols-[15rem_minmax(0,1fr)] min-[1440px]:gap-16">
			<!-- plain list on small screens, sticky rail from 1440 up -->
			<nav
				class="min-[1440px]:sticky min-[1440px]:top-20 min-[1440px]:self-start"
				aria-label={t('guideContents')}
			>
				<p class="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
					{t('guideContents')}
				</p>
				<ol
					class="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm min-[1440px]:flex-col min-[1440px]:gap-2"
				>
					{#each sections as section, index (section.id)}
						<li>
							<a
								href={'#' + section.id}
								class="text-muted-foreground transition-colors hover:text-foreground"
							>
								<span class="mr-1.5 text-xs tabular-nums text-muted-foreground/60"
									>{String(index + 1).padStart(2, '0')}</span
								>{t(section.title)}
							</a>
						</li>
					{/each}
				</ol>
			</nav>

			<div class="flex max-w-3xl flex-col gap-12">
				{#each sections as section, index (section.id)}
					<section id={section.id} class="scroll-mt-20 border-t border-border pt-8">
						<h2 class="text-lg font-semibold tracking-tight text-foreground">
							<span class="mr-2 text-sm tabular-nums text-muted-foreground"
								>{String(index + 1).padStart(2, '0')}</span
							>{t(section.title)}
						</h2>
						<p class="mt-2 text-sm leading-relaxed text-muted-foreground">{t(section.intro)}</p>
						<ol class="mt-4 flex flex-col gap-1.5">
							{#each stepsOf(section.steps) as step, stepIndex (stepIndex)}
								<li class="flex items-start gap-3 text-sm text-foreground">
									<span
										class="mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border border-border text-[10px] font-medium text-muted-foreground"
										aria-hidden="true">{stepIndex + 1}</span
									>
									<span class="leading-relaxed">{step}</span>
								</li>
							{/each}
						</ol>

						{#if section.id === 'shortcuts'}
							<div class="mt-6 flex flex-col gap-8">
								{#each groups as group (group.group)}
									<div>
										<h3 class="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
											{groupLabel(group.group)}
										</h3>
										<table class="mt-3 w-full border-collapse text-sm">
											<tbody>
												{#each group.entries as entry (entry.id)}
													<tr class="border-b border-border last:border-b-0">
														<td class="py-2 pr-4 text-muted-foreground">{labelOf(entry)}</td>
														<td class="py-2 text-right">
															<kbd
																class="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground"
																>{labelFor(entry)}</kbd
															>
														</td>
													</tr>
												{/each}
											</tbody>
										</table>
									</div>
								{/each}
							</div>
						{/if}
					</section>
				{/each}
			</div>
		</div>
	</div>
</main>

<HomeFooter />
