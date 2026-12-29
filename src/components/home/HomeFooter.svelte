<script lang="ts">
	import { resolve } from '$app/paths';
	import Brand from './Brand.svelte';
	import { t } from '$lib/i18n/index.svelte';

	const year = new Date().getFullYear();
</script>

<!-- Thin footer: brand on the left, three grouped link columns on the right. -->
<footer class="border-t border-border px-4 py-10 sm:px-6">
	<div class="mx-auto max-w-[1040px]">
		<div
			class="grid gap-10 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,0.8fr)]"
		>
			<div class="max-w-xs">
				<Brand />
				<p class="mt-3 text-[13px] leading-relaxed text-muted-foreground">
					{t('homeFooterTagline')}
				</p>
				<p class="mt-3 text-xs leading-relaxed text-muted-foreground">
					{t('madeWith')}
					<a
						href="https://github.com/pimatis"
						target="_blank"
						rel="external"
						class="font-medium text-foreground hover:underline">Pimatis</a
					>
				</p>
				<p class="mt-1 text-xs leading-relaxed text-muted-foreground/80">{t('homeFooterNote')}</p>
			</div>

			<div class="grid grid-cols-2 gap-8">
				<div>
					<h2 class="text-xs font-medium text-foreground">{t('footerProduct')}</h2>
					<ul class="mt-3 flex flex-col gap-2.5 text-[13px]">
						<li>
							<a
								href={resolve('/editor')}
								class="text-muted-foreground transition-colors hover:text-foreground"
								>{t('homeStartEditing')}</a
							>
						</li>
						<li>
							<a
								href="/#workflow"
								class="text-muted-foreground transition-colors hover:text-foreground"
								>{t('homeNavHowItWorks')}</a
							>
						</li>
						<li>
							<a
								href="/#capabilities"
								class="text-muted-foreground transition-colors hover:text-foreground"
								>{t('homeNavCapabilities')}</a
							>
						</li>
					</ul>
				</div>

				<div>
					<h2 class="text-xs font-medium text-foreground">{t('footerResources')}</h2>
					<ul class="mt-3 flex flex-col gap-2.5 text-[13px]">
						<li>
							<a href="/guide" class="text-muted-foreground transition-colors hover:text-foreground"
								>{t('homeReadGuide')}</a
							>
						</li>
						<li>
							<a href="/#faq" class="text-muted-foreground transition-colors hover:text-foreground"
								>{t('homeNavFaq')}</a
							>
						</li>
						<li>
							<a
								href="https://github.com/pimatis/viko"
								target="_blank"
								rel="external"
								class="text-muted-foreground transition-colors hover:text-foreground"
								>{t('homeGithub')}</a
							>
						</li>
					</ul>
				</div>
			</div>

			<div>
				<h2 class="text-xs font-medium text-foreground">{t('footerLegal')}</h2>
				<ul class="mt-3 flex flex-col gap-2.5 text-[13px]">
					<li>
						<a
							href={resolve('/privacy')}
							class="text-muted-foreground transition-colors hover:text-foreground"
							>{t('privacyPolicy')}</a
						>
					</li>
					<li>
						<a
							href={resolve('/terms')}
							class="text-muted-foreground transition-colors hover:text-foreground"
							>{t('termsOfService')}</a
						>
					</li>
					<li>
						<a
							href="https://github.com/pimatis/viko/blob/main/LICENSE"
							target="_blank"
							rel="external"
							class="text-muted-foreground transition-colors hover:text-foreground"
							>{t('footerLicense')}</a
						>
					</li>
				</ul>
			</div>
		</div>

		<div
			class="mt-10 flex flex-col gap-2 border-t border-border pt-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between"
		>
			<p>© {year} Viko</p>
			<p class="timecode">v0.1</p>
		</div>
	</div>
</footer>
