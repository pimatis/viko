<script lang="ts">
	import { resolve } from '$app/paths';
	import Brand from '../home/Brand.svelte';
	import LanguageMenu from '../home/LanguageMenu.svelte';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';
	import { t } from '$lib/i18n/index.svelte';
</script>

<!-- Thin docs bar: brand, editor link, language and theme, and a way back home. -->
<header class="sticky top-0 z-40 border-b border-border bg-background">
	<div
		class="mx-auto flex h-12 max-w-[1040px] items-center justify-between gap-2 px-4 sm:gap-3 sm:px-6"
	>
		<div class="flex min-w-0 items-center gap-2">
			<Brand />
			<span class="hidden h-4 w-px bg-border sm:block" aria-hidden="true"></span>
			<a href={resolve('/')} class="nav-link hidden px-2 sm:inline-flex">{t('backToHome')}</a>
		</div>

		<nav class="flex items-center gap-0 sm:gap-1" aria-label={t('menu')}>
			<a
				href={resolve('/editor')}
				class="inline-flex h-8 items-center rounded-lg px-1.5 text-[13px] font-medium whitespace-nowrap text-primary transition-colors hover:bg-accent sm:px-2.5"
			>
				{t('editorLink')}
			</a>
			<LanguageMenu />
			<ThemeToggle />
			<a
				href={resolve('/')}
				class="flex size-8 shrink-0 items-center justify-center rounded-lg text-foreground/70 transition-colors hover:bg-accent hover:text-foreground sm:hidden"
				aria-label={t('backToHome')}
				title={t('backToHome')}
			>
				<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
					<path
						d="M9.5 3.5 5 8l4.5 4.5"
						stroke="currentColor"
						stroke-width="1.4"
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
				</svg>
			</a>
		</nav>
	</div>
</header>
