<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import * as Command from '$lib/components/ui/command';
	import type { EditorState } from '$lib/editor/state.svelte';
	import type { PaletteCommand } from '$lib/editor/palette';
	import { t } from '$lib/i18n/index.svelte';

	let { editor }: { editor: EditorState } = $props();

	let query = $state('');

	const allCommands = $derived<PaletteCommand[]>([
		...editor.paletteCommands,
		...editor.paletteVersionCommands
	]);

	type Ranked = { command: PaletteCommand; score: number };

	// every query word must appear; word starts rank above mid-word matches and
	// the word order in the query does not matter ("paste copy" == "copy paste")
	function matchScore(command: PaletteCommand, words: string[]): number {
		const label = command.label.toLowerCase();
		const haystack = `${label} ${(command.keywords ?? '').toLowerCase()}`;
		let score = 0;
		for (const word of words) {
			const index = haystack.indexOf(word);
			if (index === -1) return -1;
			if (label.startsWith(word) || label.includes(` ${word}`)) score += 6;
			else if (haystack.startsWith(word) || haystack.includes(` ${word}`)) score += 3;
			else score += 1;
		}
		if (label === words.join(' ')) score += 20;
		else if (label.startsWith(words[0] ?? '')) score += 4;
		return score;
	}

	const ranked = $derived.by(() => {
		const words = query
			.trim()
			.toLowerCase()
			.split(/\s+/)
			.filter(Boolean);
		if (words.length === 0) return [] as Ranked[];
		return allCommands
			.map((command) => ({ command, score: matchScore(command, words) }))
			.filter((entry) => entry.score >= 0)
			.sort(
				(left, right) =>
					right.score - left.score || left.command.label.localeCompare(right.command.label)
			);
	});
</script>

<Command.Dialog
	bind:open={editor.commandPaletteOpen}
	shouldFilter={false}
	title={t('commandPalette')}
	description={t('searchForACommandToRun')}
	class="top-[18%] gap-0 border-border bg-card shadow-hw-dialog sm:max-w-lg"
	onOpenChange={(open) => {
		editor.commandPaletteOpen = open;
		if (open) void editor.loadVersionHistory();
		else query = '';
	}}
>
	<Command.Input bind:value={query} placeholder={t('typeACommandOrSearch')} />
	<Command.List>
		{#if query.trim()}
			{#if ranked.length === 0}
				<Command.Empty>{t('noResultsFound')}</Command.Empty>
			{/if}
			<Command.Group heading={t('results')}>
				{#each ranked as entry (entry.command.id)}
					<Command.Item
						value={entry.command.id}
						disabled={entry.command.disabled?.()}
						onSelect={() => editor.runPaletteCommand(entry.command)}
					>
						{#if entry.command.icon}
							<Icon icon={entry.command.icon} class="size-4" />
						{/if}
						<span>{entry.command.label}</span>
						{#if entry.command.hint}
							<Command.Shortcut>{entry.command.hint}</Command.Shortcut>
						{/if}
					</Command.Item>
				{/each}
			</Command.Group>
		{:else}
			{#each editor.paletteGroups as group (group.group)}
				<Command.Group heading={group.group}>
					{#each group.items as cmd (cmd.id)}
						<Command.Item
							value={cmd.id}
							disabled={cmd.disabled?.()}
							onSelect={() => editor.runPaletteCommand(cmd)}
						>
							{#if cmd.icon}
								<Icon icon={cmd.icon} class="size-4" />
							{/if}
							<span>{cmd.label}</span>
							{#if cmd.hint}
								<Command.Shortcut>{cmd.hint}</Command.Shortcut>
							{/if}
						</Command.Item>
					{/each}
				</Command.Group>
			{/each}
		{/if}
	</Command.List>
</Command.Dialog>
