<script lang="ts">
	import { resolve } from '$app/paths';
	import { t } from '$lib/i18n/index.svelte';

	/** The brand lockup: the white mark from the editor on a dark tile, then the wordmark. */
	let { size = 'sm', href = true }: { size?: 'sm' | 'md'; href?: boolean } = $props();

	const tile = $derived(size === 'md' ? 'size-7 rounded-lg' : 'size-6 rounded-md');
	const mark = $derived(size === 'md' ? 'size-4' : 'size-3.5');
	const word = $derived(size === 'md' ? 'text-[17px]' : 'text-[15px]');
</script>

{#snippet lockup()}
	<span class="flex items-center gap-2 text-foreground">
		<span
			class="flex {tile} shrink-0 items-center justify-center border border-transparent bg-foreground dark:border-border dark:bg-card"
			aria-hidden="true"
		>
			<img
				src="/assets/logos/logo-mark.png"
				alt=""
				class="{mark} object-contain"
				draggable="false"
			/>
		</span>
		<span class="{word} font-semibold tracking-[-0.01em]">{t('viko')}</span>
	</span>
{/snippet}

{#if href}
	<a href={resolve('/')} class="rounded-md">
		{@render lockup()}
	</a>
{:else}
	{@render lockup()}
{/if}
