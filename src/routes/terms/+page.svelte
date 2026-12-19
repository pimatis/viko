<script lang="ts">
	import LegalPage from '../../components/home/LegalPage.svelte';
	import { t } from '$lib/i18n/index.svelte';

	const sections = [
		{ id: 'license', heading: 'termsS1Heading', body: 'termsS1Body' },
		{ id: 'use', heading: 'termsS2Heading', body: 'termsS2Body' },
		{ id: 'local-processing', heading: 'termsS3Heading', body: 'termsS3Body' },
		{ id: 'warranty', heading: 'termsS4Heading', body: 'termsS4Body' },
		{ id: 'contributions', heading: 'termsS5Heading', body: 'termsS5Body' },
		{ id: 'contact', heading: 'termsS6Heading', body: 'termsS6Body' }
	] as const;
</script>

<svelte:head>
	<meta
		name="description"
		content="Viko terms of service: the editor is free software under the Apache 2.0 license, provided as-is without warranty."
	/>
	<meta property="og:type" content="website" />
	<meta property="og:title" content="Terms of service - Viko" />
	<meta
		property="og:description"
		content="Viko is free, open source software under the Apache 2.0 license, provided as-is without warranty."
	/>
	<meta property="og:url" content="https://github.com/pimatis/viko" />
	<meta name="robots" content="index, follow" />
</svelte:head>

<LegalPage
	title={t('termsOfService')}
	updated="August 12, 2026"
	lead={t('termsLead')}
	sections={sections.map((section) => ({
		id: section.id,
		heading: t(section.heading),
		body: t(section.body)
	}))}
/>
