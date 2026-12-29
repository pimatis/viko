<script lang="ts">
	import { onMount } from 'svelte';
	import DocShell from '../../components/docs/DocShell.svelte';
	import { t } from '$lib/i18n/index.svelte';
	import { keymapGroups, labelFor, labelOf, groupLabel } from '$lib/editor/keymap.svelte';
	import type { MessageKey } from '$lib/i18n/en';

	type Section = {
		id: string;
		title: MessageKey;
		intro: MessageKey;
		/** steps joined with "|", one action per line */
		steps: MessageKey;
	};

	const sections: Section[] = [
		{
			id: 'import',
			title: 'guideImportTitle',
			intro: 'guideImportIntro',
			steps: 'guideImportSteps'
		},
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
		{
			id: 'colour',
			title: 'guideColourTitle',
			intro: 'guideColourIntro',
			steps: 'guideColourSteps'
		},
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
		{
			id: 'export',
			title: 'guideExportTitle',
			intro: 'guideExportIntro',
			steps: 'guideExportSteps'
		},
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

	let ready = $state(false);
	onMount(() => {
		ready = true;
	});

	const groups = $derived.by(() => {
		ready;
		return keymapGroups().map((group) => ({
			group: group.group,
			entries: group.entries.map((entry) => ({
				id: entry.id,
				label: labelOf(entry),
				shortcut: labelFor(entry)
			}))
		}));
	});

	const items = $derived(sections.map((section) => ({ id: section.id, label: t(section.title) })));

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

<DocShell
	title={t('guideTitle')}
	kicker={t('guideKicker')}
	lead={t('guideLead')}
	{items}
	tocLabel={t('guideContents')}
>
	<div class="flex flex-col gap-10">
		{#each sections as section, index (section.id)}
			<section
				id={section.id}
				class="scroll-mt-24 border-t border-border pt-8 first:border-t-0 first:pt-0"
			>
				<div class="flex items-baseline gap-3">
					<span class="timecode text-[11px] text-muted-foreground/70"
						>{String(index + 1).padStart(2, '0')}</span
					>
					<h2 class="text-[19px] font-medium tracking-[-0.02em] text-foreground sm:text-[21px]">
						{t(section.title)}
					</h2>
				</div>

				{#if section.id === 'shortcuts'}
					<p
						class="mt-3 border-l-2 border-border-strong bg-card py-2.5 pr-3 pl-3.5 text-[14px] leading-[1.6] text-muted-foreground"
					>
						{t(section.intro)}
					</p>
				{:else}
					<p class="mt-2.5 text-[15px] leading-[1.65] text-muted-foreground sm:text-base">
						{t(section.intro)}
					</p>
				{/if}

				<ol class="mt-5 flex flex-col gap-2.5">
					{#each stepsOf(section.steps) as step, stepIndex (stepIndex)}
						<li
							class="flex items-start gap-3 text-[15px] leading-[1.6] text-foreground sm:text-base"
						>
							<span
								class="timecode mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-border bg-card text-[11px] text-muted-foreground"
								aria-hidden="true">{stepIndex + 1}</span
							>
							<span>{step}</span>
						</li>
					{/each}
				</ol>

				{#if section.id === 'shortcuts'}
					<div class="mt-7 flex flex-col gap-7">
						{#each groups as group (group.group)}
							<div>
								<h3 class="text-[13px] font-medium text-foreground">
									{groupLabel(group.group)}
								</h3>
								<div class="mt-3 overflow-hidden rounded-lg border border-border bg-card">
									<table class="w-full border-collapse text-[14px]">
										<tbody>
											{#each group.entries as entry (entry.id)}
												<tr class="border-b border-border last:border-b-0">
													<td class="py-2.5 pr-3 pl-3.5 align-middle text-muted-foreground sm:pl-4">
														{entry.label}
													</td>
													<td class="py-2.5 pr-3.5 text-right align-middle sm:pr-4">
														<kbd
															class="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground"
															>{entry.shortcut}</kbd
														>
													</td>
												</tr>
											{/each}
										</tbody>
									</table>
								</div>
							</div>
						{/each}
					</div>
				{/if}
			</section>
		{/each}
	</div>
</DocShell>
