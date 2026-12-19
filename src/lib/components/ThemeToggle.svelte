<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import { t } from '$lib/i18n/index.svelte';
	import { theme, toggleTheme } from '$lib/theme.svelte';

	let { class: className = '' }: { class?: string } = $props();
	let button: HTMLButtonElement | null = $state(null);

	const label = $derived(
		theme.current === 'dark' ? t('switchToLightTheme') : t('switchToDarkTheme')
	);
</script>

<button
	bind:this={button}
	type="button"
	onclick={() => toggleTheme(button ?? undefined)}
	class={[
		'flex size-8 shrink-0 items-center justify-center rounded-lg text-foreground/70 transition-colors hover:bg-accent hover:text-foreground',
		className
	]}
	aria-label={label}
	aria-pressed={theme.current === 'dark'}
	title={label}
	data-theme-toggle
>
	<span data-theme-icon class="relative flex size-4 items-center justify-center">
		<Icon icon="Moon" class="size-4 dark:hidden" />
		<Icon icon="SunMedium" class="hidden size-4 dark:block" />
	</span>
</button>
