<script lang="ts">
	import { resolve } from '$app/paths';
	import { t, i18n, setLocale } from '$lib/i18n/index.svelte';

	let mobileOpen = $state(false);

	const sections = [
		{ id: 'local', title: 'homeLocalTitle' },
		{ id: 'offline', title: 'homeOfflineTitle' },
		{ id: 'transcript', title: 'homeTranscriptTitle' },
		{ id: 'export', title: 'homeExportTitle' }
	] as const;

	// lock body scroll while the full-screen menu is open
	$effect(() => {
		if (!mobileOpen) return;
		const previous = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		return () => {
			document.body.style.overflow = previous;
		};
	});
</script>

{#if mobileOpen}
	<div
		class="fixed inset-0 z-50 flex flex-col bg-background md:hidden"
		role="dialog"
		aria-modal="true"
		aria-label={t('menu')}
	>
		<div class="flex h-14 items-center justify-between px-4">
			<a href={resolve('/')} class="text-base font-semibold tracking-tight text-foreground">Viko</a>
			<button
				class="text-sm text-muted-foreground"
				aria-label={t('closeMenu')}
				onclick={() => (mobileOpen = false)}>{t('close')}</button
			>
		</div>
		<nav class="flex flex-1 flex-col justify-center gap-6 px-4" aria-label={t('menu')}>
			{#each sections as section (section.id)}
				<a
					href={'#' + section.id}
					class="text-2xl font-semibold tracking-[-0.01em] text-foreground"
					onclick={() => (mobileOpen = false)}>{t(section.title)}</a
				>
			{/each}
			<a
				href="/guide"
				class="text-2xl font-semibold tracking-[-0.01em] text-foreground"
				onclick={() => (mobileOpen = false)}>{t('homeReadGuide')}</a
			>
		</nav>
	</div>
{/if}

<!-- the white logo mark disappears on a white page, so the wordmark carries the brand -->
<header class="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md">
	<div class="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
		<a href={resolve('/')} class="flex items-center gap-2 text-foreground">
			<span
				class="flex size-6 items-center justify-center rounded-md bg-foreground text-[10px] font-bold text-background"
				aria-hidden="true">V</span
			>
			<span class="text-base font-semibold tracking-[-0.01em]">Viko</span>
		</a>

		<nav class="hidden items-center gap-6 md:flex" aria-label={t('menu')}>
			<a href="#local" class="text-sm text-muted-foreground transition-colors hover:text-foreground"
				>{t('homeLocalTitle')}</a
			>
			<a
				href="#transcript"
				class="text-sm text-muted-foreground transition-colors hover:text-foreground"
				>{t('homeTranscriptTitle')}</a
			>
			<a href="/guide" class="text-sm text-muted-foreground transition-colors hover:text-foreground"
				>{t('homeReadGuide')}</a
			>
			<a
				href="https://github.com/pimatis/viko"
				target="_blank"
				rel="external"
				class="text-sm text-muted-foreground transition-colors hover:text-foreground">GitHub</a
			>
		</nav>

		<div class="flex items-center gap-3">
			<div class="flex items-center gap-1 text-xs" role="group" aria-label={t('language')}>
				{#each i18n.languages as language (language.id)}
					<button
						data-locale={language.id}
						class={i18n.locale === language.id
							? 'font-medium text-foreground'
							: 'text-muted-foreground hover:text-foreground'}
						onclick={() => setLocale(language.id)}
					>
						{language.id.toUpperCase()}
					</button>
				{/each}
			</div>
			<a
				href={resolve('/editor')}
				class="hidden h-8 items-center rounded-full bg-foreground px-4 text-xs font-medium text-background transition-opacity hover:opacity-90 sm:inline-flex"
			>
				{t('homeStartEditing')}
			</a>
			<button
				class="text-sm text-foreground md:hidden"
				aria-label={mobileOpen ? t('closeMenu') : t('menu')}
				aria-expanded={mobileOpen}
				onclick={() => (mobileOpen = !mobileOpen)}
			>
				{t('menu')}
			</button>
		</div>
	</div>
</header>
