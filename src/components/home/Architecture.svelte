<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from '$lib/icons/Icon.svelte';
	import type { IconName } from '$lib/icons/Icon.svelte';
	import { revealOnScroll } from '$lib/motion';
	import { t, type MessageKey } from '$lib/i18n/index.svelte';

	let section: HTMLElement | null = $state(null);

	onMount(() => {
		if (section) return revealOnScroll(section, '[data-reveal]');
	});

	const flow: { icon: IconName; label: MessageKey; value: MessageKey }[] = [
		{ icon: 'FolderOpen', label: 'homeArchMediaLabel', value: 'homeArchMediaValue' },
		{ icon: 'Layers', label: 'homeArchProjectLabel', value: 'homeArchProjectValue' },
		{ icon: 'ArrowDownToLine', label: 'homeArchExportLabel', value: 'homeArchExportValue' }
	];

	const compare: { label: MessageKey; viko: MessageKey; cloud: MessageKey }[] = [
		{ label: 'homeCompareAccount', viko: 'homeCompareAccountViko', cloud: 'homeCompareAccountCloud' },
		{ label: 'homeCompareUpload', viko: 'homeCompareUploadViko', cloud: 'homeCompareUploadCloud' },
		{ label: 'homeCompareOffline', viko: 'homeCompareOfflineViko', cloud: 'homeCompareOfflineCloud' },
		{ label: 'homeCompareSource', viko: 'homeCompareSourceViko', cloud: 'homeCompareSourceCloud' },
		{ label: 'homeComparePrice', viko: 'homeComparePriceViko', cloud: 'homeComparePriceCloud' }
	];
</script>

<section id="privacy" bind:this={section} class="scroll-mt-16 px-4 pt-20 sm:px-6 sm:pt-28">
	<div class="mx-auto grid max-w-[1040px] items-start gap-3 lg:grid-cols-2">
		<!-- architecture: where the work happens -->
		<article
			data-reveal
			class="rounded-xl border border-border bg-card p-5 sm:p-7"
		>
			<div class="flex items-start gap-3.5">
				<span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground/70">
					<Icon icon="MonitorPlay" class="size-4" />
				</span>
				<div class="min-w-0">
					<h2 class="text-[20px] leading-tight font-medium tracking-[-0.02em] text-foreground">
						{t('homeArchTitle')}
					</h2>
					<p class="mt-2 text-[13px] leading-relaxed text-muted-foreground">{t('homeArchBody')}</p>
				</div>
			</div>

			<ol class="mt-6 flex flex-col">
				{#each flow as node (node.label)}
					<li class="flex items-center gap-3 border-t border-border py-3 first:border-t-0 first:pt-0">
						<span class="flex size-7 items-center justify-center rounded-md border border-border bg-background">
							<Icon icon={node.icon} class="size-3.5 text-muted-foreground" />
						</span>
						<span class="text-[13px] font-medium text-foreground">{t(node.label)}</span>
						<span class="timecode ml-auto text-xs text-muted-foreground">{t(node.value)}</span>
					</li>
				{/each}
				<li class="flex items-center gap-3 border-t border-border pt-3">
					<span class="flex size-7 items-center justify-center rounded-md border border-border bg-background">
						<Icon icon="Cloud" class="size-3.5 text-muted-foreground" />
					</span>
					<span class="text-[13px] font-medium text-foreground">{t('homeArchServerLabel')}</span>
					<span class="timecode ml-auto text-xs text-muted-foreground">{t('homeArchServerValue')}</span>
				</li>
			</ol>
		</article>

		<!-- comparison: the same promise, measured -->
		<article data-reveal class="rounded-xl border border-border bg-card p-5 sm:p-7">
			<h2 class="text-[20px] leading-tight font-medium tracking-[-0.02em] text-foreground">
				{t('homeCompareTitle')}
			</h2>
			<p class="mt-2 text-[13px] leading-relaxed text-muted-foreground">{t('homeCompareLead')}</p>

			<table class="mt-6 w-full border-collapse text-left">
				<thead>
					<tr class="border-y border-border">
						<th class="py-2 pr-3 text-xs font-medium text-muted-foreground" scope="col"></th>
						<th class="py-2 pr-3 text-xs font-medium text-foreground" scope="col">{t('homeCompareViko')}</th>
						<th class="py-2 text-xs font-medium text-muted-foreground" scope="col">{t('homeCompareCloud')}</th>
					</tr>
				</thead>
				<tbody>
					{#each compare as row (row.label)}
						<tr class="border-b border-border last:border-b-0">
							<th class="py-2.5 pr-3 text-[13px] font-medium text-muted-foreground" scope="row">
								{t(row.label)}
							</th>
							<td class="py-2.5 pr-3 text-[13px] font-medium text-foreground">{t(row.viko)}</td>
							<td class="py-2.5 text-[13px] text-muted-foreground">{t(row.cloud)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</article>
	</div>
</section>
