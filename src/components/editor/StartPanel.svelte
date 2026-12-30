<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import { Button } from '$lib/components/ui/button';
	import { STARTER_TEMPLATES } from '$lib/editor/templates';
	import type { StarterTemplateId } from '$lib/editor/templates';
	import { countUserTemplateClips, type UserTemplate } from '$lib/editor/user-templates';
	import { createSampleClipFile } from '$lib/editor/sample-clip';
	import { t } from '$lib/i18n/index.svelte';

	type Props = {
		open: boolean;
		lastProjectName?: string | null;
		userTemplates?: UserTemplate[];
		userTemplatesBusy?: boolean;
		userTemplatesReady?: boolean;
		onImportMedia: () => void;
		onOpenProject: () => void;
		onTemplate: (id: StarterTemplateId) => void;
		onUserTemplate?: (id: string) => void;
		onDeleteUserTemplate?: (id: string) => void;
		onSampleClip: (file: File) => void;
		onSkip: () => void;
	};

	let {
		open,
		lastProjectName = null,
		userTemplates = [],
		userTemplatesBusy = false,
		userTemplatesReady = true,
		onImportMedia,
		onOpenProject,
		onTemplate,
		onUserTemplate = () => {},
		onDeleteUserTemplate = () => {},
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
	<div class="fixed inset-0 z-50 overflow-y-auto bg-background/85 backdrop-blur-sm" data-start-panel>
		<div class="flex min-h-full items-center justify-center p-4 sm:p-8">
			<div
				class="w-full max-w-xl rounded-xl border border-border bg-card p-5 text-[13px] shadow-hw-dialog sm:p-6"
			>
				<div class="flex items-start justify-between gap-4">
					<div class="min-w-0">
						<h1 class="text-base font-medium text-foreground">{t('startAProject')}</h1>
						<p class="mt-1 text-xs leading-relaxed text-muted-foreground">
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
					<Button
						variant="default"
						class="h-9 justify-start gap-2 px-3"
						onclick={onImportMedia}
						data-start-action="import"
					>
						<Icon icon="Upload" class="size-4" />
						<span class="min-w-0 text-left">
							<span class="block text-[13px] font-medium">{t('importMedia')}</span>
							<span class="block truncate text-[11px] font-normal opacity-80"
								>{t('videoAudioOrImages')}</span
							>
						</span>
					</Button>
					<Button
						variant="outline"
						class="h-9 justify-start gap-2 px-3"
						onclick={onOpenProject}
						data-start-action="open"
					>
						<Icon icon="FolderOpen" class="size-4 text-muted-foreground" />
						<span class="min-w-0 text-left">
							<span class="block text-[13px] font-medium text-foreground">{t('openProject2')}</span>
							<span class="block truncate text-[11px] text-muted-foreground"
								>{t('aVikoFileFromThisDevice')}</span
							>
						</span>
					</Button>
				</div>

				<p class="mt-6 text-xs font-medium text-muted-foreground">{t('newFromTemplate')}</p>
				<div class="mt-2 grid gap-2 sm:grid-cols-2">
					{#each STARTER_TEMPLATES as template (template.id)}
						<button
							type="button"
							class="rounded-lg border border-border bg-background p-3 text-left transition-colors hover:border-border-strong hover:bg-accent"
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

				<p class="mt-6 text-xs font-medium text-muted-foreground">{t('myTemplates')}</p>
				{#if userTemplates.length === 0}
					<div
						class="mt-2 rounded-lg border border-dashed border-border p-3 text-xs leading-relaxed text-muted-foreground"
						data-start-user-templates-empty
					>
						{t('userTemplatesEmpty')}
					</div>
				{:else}
					<div class="mt-2 grid gap-2 sm:grid-cols-2">
						{#each userTemplates as template (template.id)}
							<div class="relative" data-start-user-template={template.id}>
								<button
									type="button"
									class="w-full rounded-lg border border-border bg-background p-3 pr-9 text-left transition-colors hover:border-border-strong hover:bg-accent disabled:opacity-50"
									disabled={userTemplatesBusy || !userTemplatesReady}
									onclick={() => onUserTemplate(template.id)}
								>
									<span class="block truncate text-[13px] font-medium text-foreground"
										>{template.name}</span
									>
									<span class="mt-0.5 block text-xs leading-snug text-muted-foreground">
										{t('projectClipCount', {
											count: countUserTemplateClips(template)
										})}
									</span>
								</button>
								<button
									type="button"
									class="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
									disabled={userTemplatesBusy || !userTemplatesReady}
									title={t('deleteTemplate')}
									aria-label={t('deleteTemplateX', { name: template.name })}
									data-start-user-template-delete={template.id}
									onclick={() => onDeleteUserTemplate(template.id)}
								>
									<Icon icon="Trash2" class="size-3.5" />
								</button>
							</div>
						{/each}
					</div>
				{/if}

				<div class="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-4">
					<Button variant="secondary" size="sm" onclick={loadSample} disabled={sampleBusy}>
						<Icon icon="Play" class="size-3.5" />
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
