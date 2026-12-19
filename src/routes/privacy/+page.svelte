<script lang="ts">
	import LegalPage from '../../components/home/LegalPage.svelte';
	import { t, type MessageKey } from '$lib/i18n/index.svelte';

	const sections: { id: string; heading: MessageKey; body: MessageKey; items?: MessageKey }[] = [
		{ id: 'storage', heading: 'privacyS1Heading', body: 'privacyS1Body', items: 'privacyS1Items' },
		{ id: 'never-collected', heading: 'privacyS2Heading', body: 'privacyS2Body', items: 'privacyS2Items' },
		{ id: 'media', heading: 'privacyS3Heading', body: 'privacyS3Body' },
		{ id: 'clearing', heading: 'privacyS4Heading', body: 'privacyS4Body' },
		{ id: 'links', heading: 'privacyS5Heading', body: 'privacyS5Body' },
		{ id: 'changes', heading: 'privacyS6Heading', body: 'privacyS6Body' }
	];
</script>

<svelte:head>
	<meta
		name="description"
		content="Viko privacy policy: all project data and media stay on your device in IndexedDB and localStorage. No accounts, no tracking, no cloud uploads."
	/>
	<meta property="og:type" content="website" />
	<meta property="og:title" content="Privacy policy - Viko" />
	<meta
		property="og:description"
		content="Viko is local-first: your projects and media never leave your browser. No accounts, no tracking, no cloud uploads."
	/>
	<meta property="og:url" content="https://github.com/pimatis/viko" />
	<meta name="robots" content="index, follow" />
</svelte:head>

<LegalPage
	title={t('privacyPolicy')}
	updated="August 12, 2026"
	lead={t('privacyLead')}
	sections={sections.map((section) => ({
		id: section.id,
		heading: t(section.heading),
		body: t(section.body),
		items: section.items ? t(section.items).split('|') : undefined
	}))}
/>
