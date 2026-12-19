<script lang="ts">
	import { resolve } from '$app/paths';
	import Brand from './Brand.svelte';
	import Icon from '$lib/icons/Icon.svelte';
	import LanguageMenu from './LanguageMenu.svelte';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';
	import { t, i18n, setLocale } from '$lib/i18n/index.svelte';

	let mobileOpen = $state(false);

	const sections = [
		{ id: 'workflow', title: 'homeNavHowItWorks' },
		{ id: 'capabilities', title: 'homeNavCapabilities' },
		{ id: 'privacy', title: 'homeNavPrivacy' },
		{ id: 'faq', title: 'homeNavFaq' }
	] as const;

	// lock body scroll while the full-screen menu is open, and let Escape close it
	$effect(() => {
		if (!mobileOpen) return;
		const previous = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		const onKeydown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') mobileOpen = false;
		};
		window.addEventListener('keydown', onKeydown);
		return () => {
			document.body.style.overflow = previous;
			window.removeEventListener('keydown', onKeydown);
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
		<!-- header row matches the bar underneath, so the menu reads as one sheet -->
		<div class="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
			<div onclick={() => (mobileOpen = false)} role="presentation">
				<Brand />
			</div>
			<div class="flex items-center gap-1">
				<ThemeToggle />
				<button
					class="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
					aria-label={t('closeMenu')}
					onclick={() => (mobileOpen = false)}
				>
					<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
						<path
							d="M3.5 3.5l9 9m0-9l-9 9"
							stroke="currentColor"
							stroke-width="1.4"
							stroke-linecap="round"
						/>
					</svg>
				</button>
			</div>
		</div>

		<nav class="flex-1 overflow-y-auto px-4 py-6" aria-label={t('menu')}>
			<!-- product sections -->
			<ul class="flex flex-col">
				{#each sections as section (section.id)}
					<li>
						<a
							href={'#' + section.id}
							class="flex items-center justify-between border-b border-border py-3.5 text-[15px] font-medium text-foreground last:border-b-0"
							onclick={() => (mobileOpen = false)}
						>
							{t(section.title)}
							<svg
								width="6"
								height="10"
								viewBox="0 0 6 10"
								fill="none"
								aria-hidden="true"
								class="text-muted-foreground"
							>
								<path
									d="M1 1l4 4-4 4"
									stroke="currentColor"
									stroke-width="1.4"
									stroke-linecap="round"
									stroke-linejoin="round"
								/>
							</svg>
						</a>
					</li>
				{/each}
			</ul>

			<!-- pages -->
			<ul class="mt-8 flex flex-col border-t border-border pt-2">
				<li>
					<a
						href="/guide"
						class="flex items-center justify-between border-b border-border py-3.5 text-[15px] font-medium text-foreground"
						onclick={() => (mobileOpen = false)}
					>
						{t('homeReadGuide')}
					</a>
				</li>
				<li>
					<a
						href="https://github.com/pimatis/viko"
						target="_blank"
						rel="external"
						class="flex items-center justify-between border-b border-border py-3.5 text-[15px] font-medium text-foreground"
						onclick={() => (mobileOpen = false)}
					>
						{t('homeGithub')}
					</a>
				</li>
				<li>
					<a
						href={resolve('/privacy')}
						class="flex items-center justify-between py-3.5 text-[15px] font-medium text-foreground"
						onclick={() => (mobileOpen = false)}
					>
						{t('privacyPolicy')}
					</a>
				</li>
			</ul>
		</nav>

		<!-- language and the one primary action stay pinned above the safe area -->
		<div class="shrink-0 border-t border-border px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
			<div class="flex items-center justify-between gap-3">
				<div class="flex items-center gap-1 rounded-lg bg-muted p-1" role="group" aria-label={t('language')}>
					{#each i18n.languages as language (language.id)}
						<button
							data-locale={language.id}
							class={i18n.locale === language.id
								? 'h-7 rounded-md bg-card px-2.5 text-xs font-medium text-foreground shadow-hw-control'
								: 'h-7 rounded-md px-2.5 text-xs font-medium text-muted-foreground'}
							onclick={() => setLocale(language.id)}
						>
							{language.id.toUpperCase()}
						</button>
					{/each}
				</div>
				<a
					href={resolve('/editor')}
					class="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-[13px] font-medium text-primary-foreground shadow-hw-primary transition-colors hover:bg-primary-hover active:bg-primary-active"
					onclick={() => (mobileOpen = false)}
				>
					{t('homeStartEditing')}
				</a>
			</div>
		</div>
	</div>
{/if}

<!-- Apple-style chrome: one thin bar, small links, translucent surface over the page -->
<header
	class="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-xl backdrop-saturate-150"
>
	<div class="mx-auto flex h-12 max-w-[1040px] items-center justify-between gap-4 px-4 sm:px-6">
		<Brand />

		<nav class="hidden items-center gap-1 md:flex" aria-label={t('menu')}>
			{#each sections as section (section.id)}
				<a href={'#' + section.id} class="nav-link">{t(section.title)}</a>
			{/each}
			<a href="/guide" class="nav-link">{t('guideKicker')}</a>
			<a
				href="https://github.com/pimatis/viko"
				target="_blank"
				rel="external"
				class="nav-link gap-1.5"
			>
				GitHub
				<Icon icon="ArrowRight" class="size-3.5 text-muted-foreground" />
			</a>
		</nav>

		<div class="flex items-center gap-1.5 sm:gap-2">
			<ThemeToggle />
			<div class="hidden sm:block"><LanguageMenu /></div>
			<span class="hidden h-4 w-px bg-border sm:block" aria-hidden="true"></span>
			<a
				href={resolve('/editor')}
				class="hidden h-8 items-center whitespace-nowrap rounded-lg bg-primary px-3.5 text-[13px] font-medium text-primary-foreground shadow-hw-primary transition-colors hover:bg-primary-hover active:bg-primary-active sm:inline-flex"
			>
				{t('homeStartEditing')}
			</a>
			<button
				class="text-foreground md:hidden"
				aria-label={mobileOpen ? t('closeMenu') : t('menu')}
				aria-expanded={mobileOpen}
				onclick={() => (mobileOpen = !mobileOpen)}
			>
				<svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
					<path d="M2 5h14M2 13h14" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
				</svg>
			</button>
		</div>
	</div>
</header>
