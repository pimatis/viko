<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import type { EditorState } from '$lib/editor/state.svelte';

	let { editor }: { editor: EditorState } = $props();
</script>

{#if editor.pendingRestoreProject}
	<section
		class="fixed inset-x-0 bottom-[calc(2.25rem+env(safe-area-inset-bottom,0px))] z-[90] mx-auto flex w-full max-w-xl items-center gap-3 border border-border bg-card px-4 py-3 shadow-xl md:bottom-6 md:rounded-lg"
		aria-label="Restore project"
	>
		<div class="min-w-0 flex-1">
			<p class="text-sm font-semibold text-foreground">Continue where you left off</p>
			<p class="truncate text-xs text-muted-foreground">{editor.pendingRestoreProject.name}</p>
		</div>
		<Button variant="ghost" size="sm" onclick={() => editor.dismissPendingProject()}
			>New project</Button
		>
		<Button
			size="sm"
			disabled={editor.isRestoringProject}
			onclick={() => void editor.restorePendingProject()}
		>
			Continue
		</Button>
	</section>
{/if}
