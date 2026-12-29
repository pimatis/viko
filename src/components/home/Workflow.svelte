<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import type { IconName } from '$lib/icons/Icon.svelte';
	import { t, type MessageKey } from '$lib/i18n/index.svelte';

	const steps: { icon: IconName; title: MessageKey; body: MessageKey }[] = [
		{ icon: 'FolderOpen', title: 'homeWorkflowStep1Title', body: 'homeWorkflowStep1Body' },
		{ icon: 'Scissors', title: 'homeWorkflowStep2Title', body: 'homeWorkflowStep2Body' },
		{ icon: 'ArrowDownToLine', title: 'homeWorkflowStep3Title', body: 'homeWorkflowStep3Body' }
	];
</script>

<section id="workflow" class="scroll-mt-20 px-4 pt-20 sm:px-6 sm:pt-28">
	<div class="mx-auto max-w-[1040px]">
		<div class="max-w-2xl">
			<h2
				class="text-[28px] leading-[1.1] font-medium tracking-[-0.025em] text-foreground sm:text-[36px]"
			>
				{t('homeWorkflowTitle')}
			</h2>
			<p class="mt-3 text-[15px] leading-relaxed text-muted-foreground">{t('homeWorkflowLead')}</p>
		</div>

		<ol class="mt-10 grid gap-8 sm:grid-cols-3 sm:gap-10">
			{#each steps as step, index (step.title)}
				<li class="border-t border-border pt-4">
					<div class="flex items-center gap-2 text-muted-foreground">
						<span class="timecode text-[11px]">{String(index + 1).padStart(2, '0')}</span>
						<span class="h-3 w-px bg-border" aria-hidden="true"></span>
						<Icon icon={step.icon} class="size-3.5" />
					</div>
					<h3 class="mt-3 text-[16px] font-medium text-foreground">{t(step.title)}</h3>
					<p class="mt-2 text-[13px] leading-relaxed text-muted-foreground">{t(step.body)}</p>
				</li>
			{/each}
		</ol>
	</div>
</section>
