<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { pwa } from '$lib/pwa.svelte';
	import { t } from '$lib/i18n/index.svelte';

	onMount(() => {
		void pwa.start();
	});
</script>

{#if pwa.updateReady}
	<div
		role="status"
		data-update-toast
		class="fixed inset-x-0 bottom-[calc(2.25rem+env(safe-area-inset-bottom,0px))] z-[99] mx-auto flex w-[min(20rem,calc(100vw-1.5rem))] items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2.5 shadow-hw-dialog md:bottom-6"
	>
		<div class="size-1.5 shrink-0 rounded-full bg-primary"></div>
		<p class="min-w-0 flex-1 text-xs font-medium text-foreground">{t('aNewVersionIsReady')}</p>
		<Button size="sm" variant="secondary" onclick={() => pwa.reloadForUpdate()}>{t('reload')}</Button>
		<button
			onclick={() => pwa.dismissUpdate()}
			class="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
			aria-label={t('dismissUpdateNotice')}
		>
			<Icon icon="X" class="size-3.5" />
		</button>
	</div>
{:else if pwa.iosHint}
	<div
		role="status"
		data-ios-install-hint
		class="fixed inset-x-0 bottom-[calc(2.25rem+env(safe-area-inset-bottom,0px))] z-[99] mx-auto flex w-[min(20rem,calc(100vw-1.5rem))] items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2.5 shadow-hw-dialog md:bottom-6"
	>
		<Icon icon="Share" class="size-3.5 shrink-0 text-muted-foreground" />
		<p class="min-w-0 flex-1 text-xs text-foreground">
			{t('installTapShareThenAddToHomeScreen')}
		</p>
		<button
			onclick={() => pwa.dismissIosHint()}
			class="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
			aria-label={t('dismissInstallHint')}
		>
			<Icon icon="X" class="size-3.5" />
		</button>
	</div>
{/if}
