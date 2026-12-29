<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '$lib/icons/Icon.svelte';
	import { nextStep } from '$lib/editor/next-step.svelte';
	import { t } from '$lib/i18n/index.svelte';

	const hint = $derived(nextStep.current);
	const guideHref = $derived(hint ? `${resolve('/guide')}#${hint.section}` : resolve('/guide'));
</script>

{#if hint}
	<div
		class="pointer-events-none fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-[85] flex justify-center md:inset-x-auto md:bottom-5 md:left-5 md:w-80 md:justify-start"
	>
		<div
			data-next-step-hint
			role="status"
			aria-live="polite"
			class="pointer-events-auto flex w-full items-start gap-2.5 rounded-xl border border-border bg-card p-3 text-left shadow-hw-dialog"
		>
			<span
				class="flex size-7 shrink-0 items-center justify-center rounded-md bg-wash text-primary"
			>
				<Icon icon="Lightbulb" class="size-4" />
			</span>
			<div class="min-w-0 flex-1">
				<p class="text-[11px] font-medium text-muted-foreground">{t('nextStepLabel')}</p>
				<p class="mt-0.5 text-xs leading-relaxed text-foreground">
					{t(hint.message, hint.params)}
				</p>
				<a
					href={guideHref}
					class="mt-1 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
				>
					{t('homeReadGuide')}
					<Icon icon="ArrowRight" class="size-3.5" />
				</a>
			</div>
			<button
				type="button"
				class="-mt-1 -mr-1 flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
				aria-label={t('dismissHint')}
				onclick={() => nextStep.dismiss()}
			>
				<Icon icon="X" class="size-3.5" />
			</button>
		</div>
	</div>
{/if}
