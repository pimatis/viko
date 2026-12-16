<script lang="ts">
	import { resolve } from '$app/paths';
	import { t } from '$lib/i18n/index.svelte';
</script>

<footer class="mt-24 px-4 pb-14 sm:mt-32 sm:px-6 lg:px-14 xl:px-16">
	<div class="lg:px-6 xl:px-8">
		<div class="flex flex-col gap-8 border-t border-border pt-10 sm:flex-row sm:justify-between">
			<div class="max-w-xs">
				<p class="flex items-center gap-2 text-base font-semibold tracking-[-0.01em] text-foreground">
					<span
						class="flex size-5 items-center justify-center rounded bg-foreground text-[9px] font-bold text-background"
						aria-hidden="true">V</span
					>
					Viko
				</p>
				<p class="mt-3 text-xs leading-relaxed text-muted-foreground">{t('homeFooterNote')}</p>
			</div>

			<nav class="flex flex-col gap-2.5 text-sm" aria-label="Footer">
				<a href="/guide" class="text-muted-foreground transition-colors hover:text-foreground"
					>{t('homeReadGuide')}</a
				>
				<a
					href="https://github.com/pimatis/viko"
					target="_blank"
					rel="external"
					class="text-muted-foreground transition-colors hover:text-foreground">{t('homeGithub')}</a
				>
				<a href={resolve('/editor')} class="text-muted-foreground transition-colors hover:text-foreground"
					>{t('homeStartEditing')}</a
				>
				<a href={resolve('/privacy')} class="text-muted-foreground transition-colors hover:text-foreground"
					>{t('privacyPolicy')}</a
				>
			</nav>
		</div>

		<p class="mt-10 text-[11px] text-muted-foreground/70">© {new Date().getFullYear()} Viko</p>
	</div>
</footer>
