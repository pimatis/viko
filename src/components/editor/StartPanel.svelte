<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { STARTER_TEMPLATES } from '$lib/editor/templates';
	import type { StarterTemplateId } from '$lib/editor/templates';
	import { createSampleClipFile } from '$lib/editor/sample-clip';
	import { t } from '$lib/i18n/index.svelte';

	type Props = {
		open: boolean;
		lastProjectName?: string | null;
		onImportMedia: () => void;
		onOpenProject: () => void;
		onTemplate: (id: StarterTemplateId) => void;
		onSampleClip: (file: File) => void;
		onSkip: () => void;
	};

	let {
		open,
		lastProjectName = null,
		onImportMedia,
		onOpenProject,
		onTemplate,
		onSampleClip,
		onSkip
	}: Props = $props();

	let sampleBusy = $state(false);
	let sampleError = $state<string | null>(null);

	async function loadSample() {
		if (sampleBusy) return;
		sampleBusy = true;
		sampleError = null;
		try {
			const file = await createSampleClipFile();
			if (file) onSampleClip(file);
			else sampleError = t('thisBrowserCannotRecordTheSampleClip');
		} catch {
			sampleError = t('thisBrowserCannotRecordTheSampleClip');
		} finally {
			sampleBusy = false;
		}
	}
</script>

{#if open}
	<!-- centred in the viewport on both axes; tall content scrolls instead of sticking to the top -->
	<div class="fixed inset-0 z-50 overflow-y-auto bg-background/90 backdrop-blur-sm" data-start-panel>
		<div class="flex min-h-full items-center justify-center p-4 sm:p-8">
			<div class="w-full max-w-2xl rounded-xl border border-border bg-card p-4 shadow-[0_16px_40px_rgba(17,24,39,0.10)] sm:p-6">
			<div class="flex items-start justify-between gap-4">
				<div>
					<h1 class="text-base font-medium text-foreground sm:text-lg">{t('startAProject')}</h1>
					<p class="mt-1 text-xs text-muted-foreground">
						{#if lastProjectName}
							{t('lastProjectXPickHowToBegin', { name: lastProjectName })}
						{:else}
							{t('importYourOwnMediaStartFromATemplateOrOpenASavedProject')}
						{/if}
					</p>
				</div>
				<Button variant="ghost" size="sm" onclick={onSkip}>{t('skip')}</Button>
			</div>

			<div class="mt-5 grid gap-2 sm:grid-cols-2">
				<button
					type="button"
					class="flex items-start gap-3 rounded-xl border border-border bg-background p-3 text-left transition hover:border-foreground/40"
					onclick={onImportMedia}
					data-start-action="import"
				>
					<span class="mt-0.5 text-base">⌘</span>
					<span>
						<span class="block text-[13px] font-medium text-foreground">{t('importMedia')}</span>
						<span class="block text-xs text-muted-foreground">{t('videoAudioOrImages')}</span>
					</span>
				</button>
				<button
					type="button"
					class="flex items-start gap-3 rounded-xl border border-border bg-background p-3 text-left transition hover:border-foreground/40"
					onclick={onOpenProject}
					data-start-action="open"
				>
					<span class="mt-0.5 text-base">↥</span>
					<span>
						<span class="block text-[13px] font-medium text-foreground">{t('openProject2')}</span>
						<span class="block text-xs text-muted-foreground">{t('aVikoFileFromThisDevice')}</span>
					</span>
				</button>
			</div>

			<h2 class="mt-6 text-[13px] font-medium text-foreground">
				{t('newFromTemplate')}
			</h2>
			<div class="mt-2 grid gap-2 sm:grid-cols-2">
				{#each STARTER_TEMPLATES as template (template.id)}
					<button
						type="button"
						class="rounded-xl border border-border bg-background p-3 text-left transition hover:border-foreground/40"
						onclick={() => onTemplate(template.id)}
						data-start-template={template.id}
					>
						<span class="block text-[13px] font-medium text-foreground">{t(template.name)}</span>
						<span class="mt-0.5 block text-xs leading-snug text-muted-foreground">
							{t(template.description)}
						</span>
					</button>
				{/each}
			</div>

			<div class="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-4">
				<Button variant="secondary" size="sm" onclick={loadSample} disabled={sampleBusy}>
					{sampleBusy ? t('recordingSample') : t('tryWithSampleClip')}
				</Button>
				{#if sampleError}
					<span class="text-xs text-destructive">{sampleError}</span>
				{/if}
			</div>
			</div>
		</div>
	</div>
{/if}
