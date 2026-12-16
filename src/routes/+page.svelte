<script lang="ts">
	import HomeNavbar from '../components/home/HomeNavbar.svelte';
	import Hero from '../components/home/Hero.svelte';
	import Sections from '../components/home/Sections.svelte';
	import Features from '../components/home/Features.svelte';
	import HomeFooter from '../components/home/HomeFooter.svelte';
	import { t } from '$lib/i18n/index.svelte';
</script>

<svelte:head>
	<title>Viko</title>
	<meta
		name="description"
		content="Viko is a video editor that runs in your browser tab. Your clips stay on your device: no upload, no account."
	/>
	<meta name="robots" content="index, follow" />
</svelte:head>

<div class="flex min-h-screen flex-col bg-background text-foreground">
	<HomeNavbar />
	<main class="mx-auto w-full max-w-6xl flex-1">
		<Hero />
		<Sections />
		<Features />
		<section class="px-4 pt-24 sm:px-6 sm:pt-32 lg:px-14 xl:px-16">
			<div class="lg:px-6 xl:px-8">
				<div
					class="flex flex-col gap-6 border-t border-border pt-10 sm:flex-row sm:items-center sm:justify-between"
				>
					<p class="max-w-md text-sm leading-relaxed text-muted-foreground">
						{t('homeGuideBlurb')}
					</p>
					<div class="flex items-center gap-3">
						<a
							href="/guide"
							class="inline-flex h-10 items-center rounded-full border border-border px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
						>
							{t('homeReadGuide')}
						</a>
						<a
							href="/editor"
							class="inline-flex h-10 items-center rounded-full bg-foreground px-5 text-sm font-medium text-background transition-opacity hover:opacity-90"
						>
							{t('homeStartEditing')}
						</a>
					</div>
				</div>
			</div>
		</section>
		<HomeFooter />
	</main>
</div>
