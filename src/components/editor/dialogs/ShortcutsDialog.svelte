<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import type { EditorState } from '$lib/editor/state.svelte';
	import { groupLabel, keymapGroups, labelFor, labelOf } from '$lib/editor/keymap';
	import { t } from '$lib/i18n/index.svelte';

	let { editor }: { editor: EditorState } = $props();

	// rows come from the keymap, which the timeline also binds from - the list
	// can not drift away from the keys that actually work
	const groups = keymapGroups();
</script>

<Dialog.Root bind:open={editor.shortcutsDialogOpen}>
	<Dialog.Content class="sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>{t('keyboardShortcuts2')}</Dialog.Title>
			<Dialog.Description>{t('commandsWorkOnTheTimelineTheyDoNotFireWh')}</Dialog.Description>
		</Dialog.Header>
		<div class="grid gap-4">
			{#each groups as group (group.group)}
				<div class="grid gap-1.5">
					<span class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase"
						>{groupLabel(group.group)}</span
					>
					<div class="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1.5 text-xs">
						{#each group.entries as entry (entry.id)}
							<span class="text-foreground">{labelOf(entry)}</span>
							<kbd
								class="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
								>{labelFor(entry)}</kbd
							>
						{/each}
					</div>
				</div>
			{/each}
			<div class="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1.5 text-xs">
				<span class="text-foreground">{t('snapToEdgesHoldToDragFreely')}</span>
				<kbd
					class="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
					>{t('alt')}</kbd
				>
				<span class="text-foreground">{t('zoomTimelineAtTheMouse')}</span>
				<kbd
					class="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
					>{t('ctrlWheel')}</kbd
				>
			</div>
		</div>
	</Dialog.Content>
</Dialog.Root>
