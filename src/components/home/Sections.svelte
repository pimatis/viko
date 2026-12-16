<script lang="ts">
	import { t } from '$lib/i18n/index.svelte';

	const sections = [
		{ id: 'local', title: 'homeLocalTitle', body: 'homeLocalBody' },
		{ id: 'offline', title: 'homeOfflineTitle', body: 'homeOfflineBody' },
		{ id: 'transcript', title: 'homeTranscriptTitle', body: 'homeTranscriptBody' },
		{ id: 'export', title: 'homeExportTitle', body: 'homeExportBody' }
	] as const;
</script>

<!-- one idea per block, separated by a hairline, no cards and no colour -->
<div class="px-4 pt-24 sm:px-6 sm:pt-32 lg:px-14 xl:px-16">
	<div class="lg:px-6 xl:px-8">
		{#each sections as section (section.id)}
			<section
				id={section.id}
				class="scroll-mt-20 border-t border-border py-12 sm:py-14"
				
			>
				<div class="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:gap-12">
					<h2 class="text-xl font-semibold tracking-[-0.02em] text-foreground sm:text-2xl">
						{t(section.title)}
					</h2>
					<p class="max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
						{t(section.body)}
					</p>
				</div>
			</section>
		{/each}
	</div>
</div>
