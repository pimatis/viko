<script lang="ts">
	import { resolve } from '$app/paths';
	import { t } from '$lib/i18n/index.svelte';

	/** The brand lockup: the white mark from the editor on a near-black tile, then the wordmark. */
	let { size = 'sm', href = true }: { size?: 'sm' | 'md'; href?: boolean } = $props();

	const tile = $derived(size === 'md' ? 'size-7 rounded-lg' : 'size-6 rounded-md');
	const mark = $derived(size === 'md' ? 'size-4' : 'size-3.5');
	const word = $derived(size === 'md' ? 'text-[17px]' : 'text-[15px]');
</script>

{#if href}
	<a href={resolve('/')} class="flex items-center gap-2 text-foreground">
		<span class="flex {tile} items-center justify-center bg-[#111827] ring-1 ring-transparent dark:ring-white/15" aria-hidden="true">
			<img src="/assets/logos/logo-mark.png" alt="" class="{mark} object-contain" draggable="false" />
		</span>
		<span class="{word} font-medium tracking-[-0.01em]">{t('viko')}</span>
	</a>
{:else}
	<span class="flex items-center gap-2 text-foreground">
		<span class="flex {tile} items-center justify-center bg-[#111827] ring-1 ring-transparent dark:ring-white/15" aria-hidden="true">
			<img src="/assets/logos/logo-mark.png" alt="" class="{mark} object-contain" draggable="false" />
		</span>
		<span class="{word} font-medium tracking-[-0.01em]">{t('viko')}</span>
	</span>
{/if}
