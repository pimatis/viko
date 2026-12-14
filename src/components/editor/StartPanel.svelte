<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { STARTER_TEMPLATES } from '$lib/editor/templates';
	import type { StarterTemplateId } from '$lib/editor/templates';
	import { createSampleClipFile } from '$lib/editor/sample-clip';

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
			else sampleError = 'This browser cannot record the sample clip';
		} catch {
			sampleError = 'This browser cannot record the sample clip';
		} finally {
			sampleBusy = false;
		}
	}
</script>

{#if open}
	<div
		class="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-background/90 px-4 py-8 backdrop-blur-sm"
		data-start-panel
	>
		<div class="w-full max-w-2xl rounded-2xl border border-border bg-card p-6 shadow-xl">
			<div class="flex items-start justify-between gap-4">
				<div>
					<h1 class="text-lg font-semibold text-foreground">Start a project</h1>
					<p class="mt-1 text-xs text-muted-foreground">
						{#if lastProjectName}
							Last project: {lastProjectName}. Pick how to begin.
						{:else}
							Import your own media, start from a template, or open a saved project.
						{/if}
					</p>
				</div>
				<Button variant="ghost" size="sm" onclick={onSkip}>Skip</Button>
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
						<span class="block text-sm font-medium text-foreground">Import media</span>
						<span class="block text-[11px] text-muted-foreground">Video, audio or images</span>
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
						<span class="block text-sm font-medium text-foreground">Open project</span>
						<span class="block text-[11px] text-muted-foreground">A .viko file from this device</span>
					</span>
				</button>
			</div>

			<h2 class="mt-6 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
				New from template
			</h2>
			<div class="mt-2 grid gap-2 sm:grid-cols-2">
				{#each STARTER_TEMPLATES as template (template.id)}
					<button
						type="button"
						class="rounded-xl border border-border bg-background p-3 text-left transition hover:border-foreground/40"
						onclick={() => onTemplate(template.id)}
						data-start-template={template.id}
					>
						<span class="block text-sm font-medium text-foreground">{template.name}</span>
						<span class="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
							{template.description}
						</span>
					</button>
				{/each}
			</div>

			<div class="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-4">
				<Button variant="secondary" size="sm" onclick={loadSample} disabled={sampleBusy}>
					{sampleBusy ? 'Recording sample…' : 'Try with sample clip'}
				</Button>
				{#if sampleError}
					<span class="text-[11px] text-destructive">{sampleError}</span>
				{/if}
			</div>
		</div>
	</div>
{/if}
