<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import type { IconName } from '$lib/icons/Icon.svelte';
	import { t, type MessageKey } from '$lib/i18n/index.svelte';

	const flow: { icon: IconName; label: MessageKey; value: MessageKey }[] = [
		{ icon: 'FolderOpen', label: 'homeArchMediaLabel', value: 'homeArchMediaValue' },
		{ icon: 'Layers', label: 'homeArchProjectLabel', value: 'homeArchProjectValue' },
		{ icon: 'ArrowDownToLine', label: 'homeArchExportLabel', value: 'homeArchExportValue' }
	];

	const compare: { label: MessageKey; viko: MessageKey; cloud: MessageKey }[] = [
		{
			label: 'homeCompareAccount',
			viko: 'homeCompareAccountViko',
			cloud: 'homeCompareAccountCloud'
		},
		{ label: 'homeCompareUpload', viko: 'homeCompareUploadViko', cloud: 'homeCompareUploadCloud' },
		{
			label: 'homeCompareOffline',
			viko: 'homeCompareOfflineViko',
			cloud: 'homeCompareOfflineCloud'
		},
		{ label: 'homeComparePrice', viko: 'homeComparePriceViko', cloud: 'homeComparePriceCloud' }
	];
</script>

<section id="privacy" class="scroll-mt-20 px-4 pt-20 sm:px-6 sm:pt-28">
	<div class="mx-auto max-w-[1040px]">
		<div
			class="grid items-start gap-10 border-t border-border pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16"
		>
			<!-- local architecture: where the work happens -->
			<div>
				<div class="flex items-start gap-3.5">
					<span
						class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground/70"
					>
						<Icon icon="MonitorPlay" class="size-4" />
					</span>
					<div class="min-w-0">
						<h2
							class="text-[24px] leading-tight font-medium tracking-[-0.025em] text-foreground sm:text-[28px]"
						>
							{t('homeArchTitle')}
						</h2>
						<p class="mt-3 text-[14px] leading-relaxed text-muted-foreground">
							{t('homeArchBody')}
						</p>
					</div>
				</div>

				<ol class="mt-8 flex flex-col">
					{#each flow as node (node.label)}
						<li class="flex items-center gap-3 border-t border-border py-3">
							<Icon icon={node.icon} class="size-3.5 shrink-0 text-muted-foreground" />
							<span class="text-[13px] font-medium text-foreground">{t(node.label)}</span>
							<span class="timecode ml-auto text-xs text-muted-foreground">{t(node.value)}</span>
						</li>
					{/each}
				</ol>
			</div>

			<!-- comparison: the same promise, measured -->
			<div>
				<h2
					class="text-[24px] leading-tight font-medium tracking-[-0.025em] text-foreground sm:text-[28px]"
				>
					{t('homeCompareTitle')}
				</h2>
				<p class="mt-3 text-[14px] leading-relaxed text-muted-foreground">
					{t('homeCompareLead')}
				</p>

				<table class="mt-8 w-full border-collapse text-left">
					<thead>
						<tr class="border-b border-border">
							<th class="py-2 pr-3 text-xs font-medium text-muted-foreground" scope="col"
								><span class="sr-only">{t('features')}</span></th
							>
							<th class="py-2 pr-3 text-xs font-medium text-foreground" scope="col"
								>{t('homeCompareViko')}</th
							>
							<th class="py-2 text-xs font-medium text-muted-foreground" scope="col"
								>{t('homeCompareCloud')}</th
							>
						</tr>
					</thead>
					<tbody>
						{#each compare as row (row.label)}
							<tr class="border-b border-border last:border-b-0">
								<th class="py-3 pr-3 text-[13px] font-medium text-muted-foreground" scope="row">
									{t(row.label)}
								</th>
								<td class="py-3 pr-3 text-[13px] font-medium text-foreground">{t(row.viko)}</td>
								<td class="py-3 text-[13px] text-muted-foreground">{t(row.cloud)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	</div>
</section>
