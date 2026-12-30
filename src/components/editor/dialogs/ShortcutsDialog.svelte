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
		exportActiveShortcutProfile,
		findShortcutConflict,
		groupLabel,
		importShortcutProfile,
		isShortcutModified,
		isShortcutProfileCustomized,
		keymapGroups,
		labelFor,
		labelOf,
		resetShortcut,
		resetShortcutProfile,
		setShortcutProfile
	} from '$lib/editor/keymap.svelte';
	import { shortcutProfileFileName } from '$lib/editor/shortcut-profile-io';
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
	let importInput = $state<HTMLInputElement | null>(null);
	let importMessage = $state<{ tone: 'error' | 'success'; text: string } | null>(null);

	$effect(() => {
		if (!editor.shortcutsDialogOpen) {
			recordingId = null;
			conflictMessage = null;
			importMessage = null;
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
		importMessage = null;
	}

	function resetRow(entryId: string) {
		if (recordingId === entryId) recordingId = null;
		conflictMessage = null;
		importMessage = null;
		resetShortcut(entryId);
	}

	function selectProfile(profileId: ShortcutProfileId) {
		recordingId = null;
		conflictMessage = null;
		importMessage = null;
		setShortcutProfile(profileId);
	}

	function resetActiveProfile() {
		recordingId = null;
		conflictMessage = null;
		importMessage = null;
		resetShortcutProfile();
	}

	function profileLabel(profileId: ShortcutProfileId): string {
		const profile = SHORTCUT_PROFILES.find((candidate) => candidate.id === profileId);
		return profile ? t(profile.label) : profileId;
	}

	function exportProfile() {
		recordingId = null;
		conflictMessage = null;
		importMessage = null;
		const blob = new Blob([exportActiveShortcutProfile()], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = shortcutProfileFileName(activeShortcutProfileId());
		link.click();
		URL.revokeObjectURL(url);
	}

	async function handleImportChange(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		recordingId = null;
		conflictMessage = null;
		importMessage = null;
		if (!file) return;
		let raw: string;
		try {
			raw = await file.text();
		} catch {
			importMessage = { tone: 'error', text: t('shortcutImportReadFailed') };
			return;
		}
		const result = importShortcutProfile(raw);
		if (!result.ok) {
			const messages = {
				'invalid-json': 'shortcutImportInvalidJson',
				'invalid-format': 'shortcutImportInvalidFormat',
				'invalid-override': 'shortcutImportInvalidOverride'
			} as const;
			importMessage = { tone: 'error', text: t(messages[result.error]) };
			return;
		}
		importMessage = {
			tone: 'success',
			text: t('shortcutProfileImported', { profile: profileLabel(result.profileId) })
		};
	}
</script>

<Dialog.Root bind:open={editor.shortcutsDialogOpen}>
	<Dialog.Content class="hw-dialog max-h-[90dvh] sm:max-w-2xl" overlayClass="bg-black/45">
		<Dialog.Header class="hw-dialog-header">
			<Dialog.Title class="text-sm leading-tight font-medium"
				>{t('keyboardShortcuts2')}</Dialog.Title
			>
			<Dialog.Description class="text-xs leading-snug">
				{t('commandsWorkOnTheTimelineTheyDoNotFireWh')}
			</Dialog.Description>
		</Dialog.Header>
		<div class="grid shrink-0 gap-2.5 border-b border-border px-5 py-3">
			<div class="flex items-center justify-between gap-2">
				<span class="text-xs font-medium text-foreground">{t('shortcutProfile')}</span>
				<div class="flex items-center gap-2">
					{#if customized}
						<Badge variant="secondary">{t('shortcutCustomized')}</Badge>
					{/if}
					<Button variant="outline" size="sm" disabled={!customized} onclick={resetActiveProfile}>
						{t('shortcutResetProfile')}
					</Button>
				</div>
			</div>
			<div class="grid grid-cols-2 gap-1 sm:grid-cols-4">
				{#each SHORTCUT_PROFILES as profile (profile.id)}
					<Button
						variant={activeProfile === profile.id ? 'default' : 'outline'}
						size="sm"
						class="justify-center truncate"
						aria-pressed={activeProfile === profile.id}
						data-shortcut-profile={profile.id}
						onclick={() => selectProfile(profile.id)}
					>
						{t(profile.label)}
					</Button>
				{/each}
			</div>
			<p class="text-[11px] leading-relaxed text-muted-foreground">{t('shortcutProfileHint')}</p>
			<div class="flex flex-wrap items-center gap-2">
				<Button
					variant="outline"
					size="sm"
					class="gap-1.5"
					data-shortcut-profile-export
					onclick={exportProfile}
				>
					<Icon icon="Download" class="size-3.5" />
					{t('shortcutExportProfile')}
				</Button>
				<Button
					variant="outline"
					size="sm"
					class="gap-1.5"
					data-shortcut-profile-import
					onclick={() => importInput?.click()}
				>
					<Icon icon="Upload" class="size-3.5" />
					{t('shortcutImportProfile')}
				</Button>
				<input
					bind:this={importInput}
					type="file"
					accept=".json,application/json"
					class="hidden"
					data-shortcut-profile-import-input
					onchange={handleImportChange}
				/>
			</div>
			{#if importMessage}
				<div
					role={importMessage.tone === 'error' ? 'alert' : 'status'}
					data-shortcut-profile-message={importMessage.tone}
					class="rounded-md border px-3 py-2 text-xs {importMessage.tone === 'error'
						? 'border-destructive/40 bg-destructive/10 text-destructive'
						: 'border-primary/40 bg-wash text-foreground'}"
				>
					{importMessage.text}
				</div>
			{/if}
			{#if conflictMessage}
				<div
					role="alert"
					class="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
				>
					{conflictMessage}
				</div>
			{/if}
			{#if recordingId}
				<div
					class="flex items-center gap-2 rounded-md border border-primary/40 bg-wash px-3 py-2 text-xs text-foreground"
				>
					<Icon icon="Keyboard" class="size-4 text-primary" />
					<span>{t('shortcutRecording')}</span>
					<span class="ml-auto text-muted-foreground">{t('shortcutRecordingHint')}</span>
				</div>
			{/if}
		</div>
		<div class="hw-dialog-body space-y-4">
			{#each groups as group (group.group)}
				<div>
					<span class="mb-1.5 block text-xs font-medium text-foreground"
						>{groupLabel(group.group)}</span
					>
					<div class="divide-y divide-border border-t border-border">
						{#each group.entries as entry (entry.id)}
							{@const modified = isShortcutModified(entry.id)}
							{@const recording = recordingId === entry.id}
							<div
								class="flex min-h-10 items-center justify-between gap-3 py-1.5 text-xs hover:bg-accent"
								data-shortcut-row={entry.id}
							>
								<span class="min-w-0 flex-1 truncate text-foreground">{labelOf(entry)}</span>
								<div class="flex shrink-0 items-center gap-1">
									{#if modified}
										<button
											type="button"
											class="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
											title={t('shortcutReset')}
											aria-label="{t('shortcutReset')}: {labelOf(entry)}"
											data-shortcut-reset={entry.id}
											onclick={() => resetRow(entry.id)}
										>
											<Icon icon="RotateCcw" class="size-3.5" />
										</button>
									{/if}
									<button
										type="button"
										class="h-8 min-w-[5.5rem] rounded-lg border border-border bg-muted px-2 text-center font-mono text-xs text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground {recording
											? 'border-primary bg-wash text-primary'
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
			<div
				class="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1.5 border-t border-border pt-3 text-xs"
			>
				<span class="text-foreground">{t('snapToEdgesHoldToDragFreely')}</span>
				<kbd
					class="rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
					>{t('alt')}</kbd
				>
				<span class="text-foreground">{t('zoomTimelineAtTheMouse')}</span>
				<kbd
					class="rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
					>{t('ctrlWheel')}</kbd
				>
			</div>
		</div>
		<Dialog.Footer class="hw-dialog-footer">
			<Button variant="ghost" onclick={() => (editor.shortcutsDialogOpen = false)}
				>{t('close')}</Button
			>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
