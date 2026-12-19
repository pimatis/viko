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

	const steps: { icon: IconName; title: MessageKey; body: MessageKey }[] = [
		{ icon: 'FolderOpen', title: 'homeWorkflowStep1Title', body: 'homeWorkflowStep1Body' },
		{ icon: 'Scissors', title: 'homeWorkflowStep2Title', body: 'homeWorkflowStep2Body' },
		{ icon: 'ArrowDownToLine', title: 'homeWorkflowStep3Title', body: 'homeWorkflowStep3Body' }
	];
</script>

<section id="workflow" bind:this={section} class="scroll-mt-16 px-4 pt-20 sm:px-6 sm:pt-28">
	<div class="mx-auto max-w-[1040px]">
		<div class="max-w-2xl">
			<h2 class="text-[28px] leading-[1.1] font-medium tracking-[-0.025em] text-foreground sm:text-[36px]">
				{t('homeWorkflowTitle')}
			</h2>
			<p class="mt-3 text-[15px] leading-relaxed text-muted-foreground">{t('homeWorkflowLead')}</p>
		</div>

		<ol class="mt-10 grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3">
			{#each steps as step, index (step.title)}
				<li data-reveal class="bg-card p-6 sm:p-7">
					<div class="flex items-center justify-between">
						<span class="flex size-8 items-center justify-center rounded-lg bg-muted text-foreground/70">
							<Icon icon={step.icon} class="size-4" />
						</span>
						<span class="timecode text-xs text-muted-foreground"
							>{String(index + 1).padStart(2, '0')}</span
						>
					</div>
					<h3 class="mt-5 text-[15px] font-medium text-foreground">{t(step.title)}</h3>
					<p class="mt-2 text-[13px] leading-relaxed text-muted-foreground">{t(step.body)}</p>
				</li>
			{/each}
		</ol>
	</div>
</section>
