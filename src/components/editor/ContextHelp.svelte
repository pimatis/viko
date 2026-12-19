<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '$lib/icons/Icon.svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Popover from '$lib/components/ui/popover';
	import { HELP_TOPICS, type HelpTopicId } from '$lib/editor/help';
	import { cn } from '$lib/utils';
	import { t } from '$lib/i18n/index.svelte';

	type Props = {
		topic: HelpTopicId;
		side?: 'top' | 'right' | 'bottom' | 'left';
		align?: 'start' | 'center' | 'end';
		class?: string;
		stepLimit?: number;
	};

	let {
		topic,
		side = 'bottom',
		align = 'start',
		class: className,
		stepLimit = 3
	}: Props = $props();

	let open = $state(false);
	const help = $derived(HELP_TOPICS[topic]);
	const steps = $derived(
		t(help.steps)
			.split('|')
			.map((step) => step.trim())
			.filter(Boolean)
			.slice(0, stepLimit)
	);
	const guideHref = $derived(`${resolve('/guide')}#${help.section}`);
</script>

<Popover.Root bind:open>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="icon-xs"
				data-context-help={topic}
				class={cn(
					'size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground',
					className
				)}
				aria-label={t('whatDoesThisDo')}
				title={t('whatDoesThisDo')}
			>
				<Icon icon="HelpCircle" class="size-4" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content
		{side}
		{align}
		sideOffset={6}
		class="z-[110] w-[min(20rem,calc(100vw-1.5rem))] rounded-xl border border-border bg-popover p-3.5 text-popover-foreground shadow-xl"
	>
		<div class="flex items-start justify-between gap-3">
			<div class="flex min-w-0 items-start gap-2.5">
				<span
					class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
				>
					<Icon icon="Lightbulb" class="size-4" />
				</span>
				<div class="min-w-0">
					<p class="text-xs font-medium text-muted-foreground">{t('quickHelp')}</p>
					<p class="mt-0.5 text-[13px] leading-snug font-medium text-foreground">
						{t(help.title)}
					</p>
				</div>
			</div>
			<button
				type="button"
				class="-mt-1 -mr-1 flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
				aria-label={t('close')}
				onclick={() => (open = false)}
			>
				<Icon icon="X" class="size-3.5" />
			</button>
		</div>

		<p class="mt-2.5 text-xs leading-relaxed text-muted-foreground">
			{t(help.intro)}
		</p>

		{#if steps.length > 0}
			<div class="mt-3 rounded-lg border border-border bg-background/70 p-2.5">
				<p class="text-xs font-medium text-muted-foreground">{t('quickSteps')}</p>
				<ol class="mt-1.5 flex flex-col gap-1.5">
					{#each steps as step, index (index)}
						<li class="flex items-start gap-2 text-xs leading-relaxed text-foreground">
							<span
								class="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-border text-[11px] font-medium text-muted-foreground tabular-nums"
								aria-hidden="true">{index + 1}</span
							>
							<span>{step}</span>
						</li>
					{/each}
				</ol>
			</div>
		{/if}

		<a
			href={guideHref}
			class="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary transition-colors hover:text-primary-hover"
		>
			{t('openFullGuide')}
			<Icon icon="ArrowRight" class="size-3.5" />
		</a>
	</Popover.Content>
</Popover.Root>
