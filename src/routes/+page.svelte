<script lang="ts">
	import HomeNavbar from '../components/home/HomeNavbar.svelte';
	import Hero from '../components/home/Hero.svelte';
	import Sections from '../components/home/Sections.svelte';
	import Workflow from '../components/home/Workflow.svelte';
	import Capabilities from '../components/home/Capabilities.svelte';
	import Architecture from '../components/home/Architecture.svelte';
	import Faq from '../components/home/Faq.svelte';
	import ClosingCta from '../components/home/ClosingCta.svelte';
	import HomeFooter from '../components/home/HomeFooter.svelte';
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
	<main class="flex-1">
		<Hero />
		<Sections />
		<Workflow />
		<Capabilities />
		<Architecture />
		<Faq />
		<ClosingCta />
	</main>
	<HomeFooter />
</div>
