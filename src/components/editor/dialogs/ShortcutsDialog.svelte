<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import type { EditorState } from '$lib/editor/state.svelte';
	import { keymapGroups, labelFor } from '$lib/editor/keymap';

	let { editor }: { editor: EditorState } = $props();

	// rows come from the keymap, which the timeline also binds from - the list
	// can not drift away from the keys that actually work
	const groups = keymapGroups();
</script>

<Dialog.Root bind:open={editor.shortcutsDialogOpen}>
	<Dialog.Content class="sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>Keyboard shortcuts</Dialog.Title>
			<Dialog.Description>Commands work on the timeline. They do not fire while you type in a text field.</Dialog.Description>
		</Dialog.Header>
		<div class="grid gap-4">
			{#each groups as group (group.group)}
				<div class="grid gap-1.5">
					<span class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase"
						>{group.group}</span
					>
					<div class="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1.5 text-xs">
						{#each group.entries as entry (entry.id)}
							<span class="text-foreground">{entry.label}</span>
							<kbd
								class="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
								>{labelFor(entry)}</kbd
							>
						{/each}
					</div>
				</div>
			{/each}
			<div class="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1.5 text-xs">
				<span class="text-foreground">Snap to edges (hold to drag freely)</span>
				<kbd
					class="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
					>Alt</kbd
				>
				<span class="text-foreground">Zoom timeline at the mouse</span>
				<kbd
					class="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
					>Ctrl + wheel</kbd
				>
			</div>
		</div>
	</Dialog.Content>
</Dialog.Root>
