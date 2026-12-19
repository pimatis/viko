<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import type { EditorState } from '$lib/editor/state.svelte';
	import { t } from '$lib/i18n/index.svelte';

	let { editor }: { editor: EditorState } = $props();

	function formatRecoveryTime(timestamp: number): string {
		return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	}

	const recoveryTime = $derived(
		editor.pendingRecovery ? formatRecoveryTime(editor.pendingRecovery.savedAt) : ''
	);
</script>

{#if editor.pendingRecovery}
	<section
		class="fixed inset-x-0 bottom-[calc(2.25rem+env(safe-area-inset-bottom,0px))] z-[90] mx-auto flex w-full max-w-xl flex-col gap-3 border border-border bg-card px-4 py-3 shadow-xl md:bottom-6 md:rounded-lg"
		aria-label={t('recoverUnsavedProject')}
	>
		<div class="min-w-0">
			<p class="text-[13px] font-medium text-foreground">
				Recover unsaved project from {recoveryTime}?
			</p>
			<p class="truncate text-xs text-muted-foreground">
				{editor.pendingRecovery.document.name} · autosaved, not saved by you
			</p>
		</div>
		<div class="flex items-center justify-end gap-2">
			<Button
				variant="ghost"
				size="sm"
				disabled={editor.isRecovering}
				onclick={() => editor.discardAutosave()}
			>
				{t('discard')}
			</Button>
			<Button
				size="sm"
				disabled={editor.isRecovering}
				onclick={() => void editor.recoverAutosave()}
			>
				{editor.isRecovering ? 'Recovering...' : 'Recover'}
			</Button>
		</div>
	</section>
{:else if editor.pendingRestoreProject}
	<section
		class="fixed inset-x-0 bottom-[calc(2.25rem+env(safe-area-inset-bottom,0px))] z-[90] mx-auto flex w-full max-w-xl items-center gap-3 border border-border bg-card px-4 py-3 shadow-xl md:bottom-6 md:rounded-lg"
		aria-label={t('restoreProject')}
	>
		<div class="min-w-0 flex-1">
			<p class="text-[13px] font-medium text-foreground">{t('continueWhereYouLeftOff')}</p>
			<p class="truncate text-xs text-muted-foreground">{editor.pendingRestoreProject.name}</p>
		</div>
		<Button variant="ghost" size="sm" onclick={() => editor.dismissPendingProject()}
			>{t('newProject2')}</Button
		>
		<Button
			size="sm"
			disabled={editor.isRestoringProject}
			onclick={() => void editor.restorePendingProject()}
		>
			{t('continue')}
		</Button>
	</section>
{/if}
