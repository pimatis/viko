<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import * as Dialog from '$lib/components/ui/dialog';
	import type { EditorState } from '$lib/editor/state.svelte';
	import { SHORTCUT_PROFILES, type ShortcutProfileId } from '$lib/editor/keymap';
	import {
		activeShortcutProfileId,
		assignShortcut,
		findShortcutConflict,
		groupLabel,
		isShortcutModified,
		isShortcutProfileCustomized,
		keymapGroups,
		labelFor,
		labelOf,
		resetShortcut,
		resetShortcutProfile,
		setShortcutProfile
	} from '$lib/editor/keymap.svelte';
	import { shortcutFromEvent } from '$lib/shortcuts';
	import { t } from '$lib/i18n/index.svelte';

	let { editor }: { editor: EditorState } = $props();

	// rows come from the keymap, which the editor binds from - the list can
	// not drift away from the keys that actually work
	const groups = $derived(keymapGroups());
	const activeProfile = $derived(activeShortcutProfileId());
	const customized = $derived(isShortcutProfileCustomized());

	let recordingId = $state<string | null>(null);
	let conflictMessage = $state<string | null>(null);

	$effect(() => {
		if (!editor.shortcutsDialogOpen) {
			recordingId = null;
			conflictMessage = null;
		}
	});

	// the timeline also binds Escape; capture it here so Escape closes the
	// dialog while not recording a combination
	$effect(() => {
		if (!editor.shortcutsDialogOpen || recordingId) return;
		const handleEscape = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			event.stopImmediatePropagation();
			editor.shortcutsDialogOpen = false;
		};
		window.addEventListener('keydown', handleEscape, true);
		return () => window.removeEventListener('keydown', handleEscape, true);
	});

	// capture phase so the editor shortcut bindings never see the keys while
	// the user records a new combination
	$effect(() => {
		const targetId = recordingId;
		if (!targetId) return;
		const handleKeydown = (event: KeyboardEvent) => {
			event.preventDefault();
			event.stopImmediatePropagation();
			if (event.key === 'Escape') {
				recordingId = null;
				conflictMessage = null;
				return;
			}
			const spec = shortcutFromEvent(event);
			if (!spec) return;
			const conflict = findShortcutConflict(targetId, spec);
			if (conflict) {
				conflictMessage = t('shortcutConflict', { action: labelOf(conflict) });
				return;
			}
			assignShortcut(targetId, spec);
			recordingId = null;
			conflictMessage = null;
		};
		window.addEventListener('keydown', handleKeydown, true);
		return () => window.removeEventListener('keydown', handleKeydown, true);
	});

	function startRecording(entryId: string) {
		recordingId = recordingId === entryId ? null : entryId;
		conflictMessage = null;
	}

	function resetRow(entryId: string) {
		if (recordingId === entryId) recordingId = null;
		conflictMessage = null;
		resetShortcut(entryId);
	}

	function selectProfile(profileId: ShortcutProfileId) {
		recordingId = null;
		conflictMessage = null;
		setShortcutProfile(profileId);
	}

	function resetActiveProfile() {
		recordingId = null;
		conflictMessage = null;
		resetShortcutProfile();
	}
</script>

<Dialog.Root bind:open={editor.shortcutsDialogOpen}>
	<Dialog.Content class="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-2xl">
		<Dialog.Header class="shrink-0">
			<Dialog.Title>{t('keyboardShortcuts2')}</Dialog.Title>
			<Dialog.Description>{t('commandsWorkOnTheTimelineTheyDoNotFireWh')}</Dialog.Description>
		</Dialog.Header>
		<div class="grid shrink-0 gap-2">
			<div class="grid gap-2 rounded-lg border border-border bg-card/60 p-3">
				<div class="flex items-center justify-between gap-2">
					<span class="text-xs font-medium text-foreground">{t('shortcutProfile')}</span>
					<div class="flex items-center gap-2">
						{#if customized}
							<Badge variant="secondary">{t('shortcutCustomized')}</Badge>
						{/if}
						<Button
							variant="outline"
							size="xs"
							disabled={!customized}
							onclick={resetActiveProfile}
						>
							{t('shortcutResetProfile')}
						</Button>
					</div>
				</div>
				<div class="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
					{#each SHORTCUT_PROFILES as profile (profile.id)}
						<Button
							variant={activeProfile === profile.id ? 'default' : 'outline'}
							size="xs"
							class="justify-center truncate"
							aria-pressed={activeProfile === profile.id}
							data-shortcut-profile={profile.id}
							onclick={() => selectProfile(profile.id)}
						>
							{t(profile.label)}
						</Button>
					{/each}
				</div>
				<p class="text-[11px] text-muted-foreground">{t('shortcutProfileHint')}</p>
			</div>
			{#if conflictMessage}
				<div
					role="alert"
					class="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
				>
					{conflictMessage}
				</div>
			{/if}
			{#if recordingId}
				<div
					class="flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-foreground"
				>
					<Icon icon="Keyboard" class="size-4 text-primary" />
					<span>{t('shortcutRecording')}</span>
					<span class="ml-auto text-muted-foreground">{t('shortcutRecordingHint')}</span>
				</div>
			{/if}
		</div>
		<div class="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto pr-1">
			{#each groups as group (group.group)}
				<div class="grid gap-1.5">
					<span class="text-xs font-medium text-muted-foreground">{groupLabel(group.group)}</span>
					<div class="grid gap-1">
						{#each group.entries as entry (entry.id)}
							{@const modified = isShortcutModified(entry.id)}
							{@const recording = recordingId === entry.id}
							<div
								class="flex items-center justify-between gap-3 rounded-md px-1.5 py-1 text-xs hover:bg-muted/50"
								data-shortcut-row={entry.id}
							>
								<span class="min-w-0 flex-1 text-foreground">{labelOf(entry)}</span>
								<div class="flex shrink-0 items-center gap-1">
									{#if modified}
										<button
											type="button"
											class="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
											title={t('shortcutReset')}
											aria-label="{t('shortcutReset')}: {labelOf(entry)}"
											data-shortcut-reset={entry.id}
											onclick={() => resetRow(entry.id)}
										>
											<Icon icon="RotateCcw" class="size-3" />
										</button>
									{/if}
									<button
										type="button"
										class="min-w-[5.5rem] rounded border border-border bg-muted px-1.5 py-0.5 text-center font-mono text-xs text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground {recording
											? 'border-primary bg-primary/10 text-primary'
											: ''}"
										aria-label={recording
											? t('shortcutRecordingAria', { action: labelOf(entry) })
											: t('shortcutChangeAria', { action: labelOf(entry) })}
										data-shortcut-key={entry.id}
										data-recording={recording ? 'true' : 'false'}
										onclick={() => startRecording(entry.id)}
									>
										{#if recording}
											<span class="font-sans">{t('shortcutRecording')}</span>
										{:else}
											{labelFor(entry)}
										{/if}
									</button>
								</div>
							</div>
						{/each}
					</div>
				</div>
			{/each}
			<div class="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1.5 text-xs">
				<span class="text-foreground">{t('snapToEdgesHoldToDragFreely')}</span>
				<kbd
					class="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
					>{t('alt')}</kbd
				>
				<span class="text-foreground">{t('zoomTimelineAtTheMouse')}</span>
				<kbd
					class="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
					>{t('ctrlWheel')}</kbd
				>
			</div>
		</div>
	</Dialog.Content>
</Dialog.Root>
