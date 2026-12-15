<script lang="ts">
	import { Progress } from '$lib/components/ui/progress';
	import { Button } from '$lib/components/ui/button';
	import type { EditorState } from '$lib/editor/state.svelte';

	let { editor }: { editor: EditorState } = $props();

	function formatEta(seconds: number): string {
		if (!Number.isFinite(seconds) || seconds <= 0) return '';
		if (seconds < 10) return 'Less than 10 seconds left';
		if (seconds < 60) return `About ${Math.ceil(seconds)} seconds left`;
		const minutes = Math.floor(seconds / 60);
		const rest = Math.round(seconds % 60);
		return rest > 0 ? `About ${minutes} min ${rest} s left` : `About ${minutes} min left`;
	}
</script>

{#if editor.isExporting}
	<section
		class="fixed right-3 bottom-3 z-[80] w-[min(19rem,calc(100vw-1.5rem))] border border-border bg-card p-4 shadow-xl sm:right-5 sm:bottom-5"
		aria-label="Export progress"
	>
		<div class="mb-3 flex items-center justify-between gap-3">
			<p class="text-sm font-semibold text-foreground">Exporting video</p>
			<span class="text-xs text-muted-foreground tabular-nums">{editor.exportPercent}%</span>
		</div>
		<p class="mb-2 truncate text-xs text-muted-foreground">
			{editor.exportProgress?.message ?? 'Preparing...'}
		</p>
		<Progress value={editor.exportPercent} max={100} />
		{#if editor.exportEtaSeconds !== null && editor.exportEtaSeconds > 0}
			<p class="mt-2 text-xs text-muted-foreground" data-export-eta>
				{formatEta(editor.exportEtaSeconds)}
			</p>
		{/if}
		{#if editor.exportQueue.length > 0}
			<p class="mt-2 text-xs text-muted-foreground">{editor.exportQueue.length} queued</p>
		{/if}
		<div class="mt-3 flex items-center justify-between gap-2">
			<p class="text-[11px] text-muted-foreground">The project is saved while this runs.</p>
			<Button
				variant="secondary"
				size="sm"
				onclick={() => editor.cancelExport()}
				disabled={editor.exportCancelling}
			>
				{editor.exportCancelling ? 'Cancelling...' : 'Cancel'}
			</Button>
		</div>
	</section>
{:else if editor.exportError}
	<section
		class="fixed right-3 bottom-3 z-[80] w-[min(20rem,calc(100vw-1.5rem))] border border-destructive/40 bg-card p-4 shadow-xl sm:right-5 sm:bottom-5"
		aria-label="Export failed"
		role="alert"
	>
		<p class="mb-1 text-sm font-semibold text-foreground">Export failed</p>
		<p class="mb-3 text-xs text-muted-foreground">{editor.exportError.message}</p>
		<div class="flex items-center justify-end gap-2">
			<Button variant="ghost" size="sm" onclick={() => editor.dismissExportError()}>Close</Button>
			<Button size="sm" onclick={() => void editor.retryExport()}>Retry</Button>
		</div>
	</section>
{/if}
