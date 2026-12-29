<script lang="ts">
	import type { EditorState } from '$lib/editor/state.svelte';

	let { editor }: { editor: EditorState } = $props();
</script>

{#if editor.projectNotice}
	<button
		class="fixed right-5 bottom-5 z-[80] flex max-w-sm items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-xs text-foreground shadow-hw-dialog"
		onclick={() => (editor.projectNotice = null)}
	>
		<div class="size-1.5 shrink-0 rounded-full bg-muted-foreground"></div>
		<span class="font-medium">{editor.projectNotice}</span>
	</button>
{/if}
