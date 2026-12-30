<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import type { EditorState } from '$lib/editor/state.svelte';
	import {
		MAX_USER_TEMPLATE_NAME_LENGTH,
		normalizeUserTemplateName
	} from '$lib/editor/user-templates';
	import { t } from '$lib/i18n/index.svelte';

	let { editor }: { editor: EditorState } = $props();

	let name = $state('');
	let error = $state<string | null>(null);
	let saving = $state(false);
	let wasOpen = false;

	$effect(() => {
		if (!editor.saveTemplateDialogOpen) {
			wasOpen = false;
			saving = false;
			return;
		}
		if (wasOpen) return;
		wasOpen = true;
		name = normalizeUserTemplateName(editor.projectName);
		error = null;
		saving = false;
	});

	async function submit() {
		if (saving) return;
		if (!normalizeUserTemplateName(name)) {
			error = t('templateNameRequired');
			return;
		}
		error = null;
		saving = true;
		try {
			const saved = await editor.saveCurrentProjectAsTemplate(name);
			if (saved) {
				editor.saveTemplateDialogOpen = false;
				return;
			}
			error = t('templateCouldNotBeSaved');
		} finally {
			saving = false;
		}
	}
</script>

<Dialog.Root bind:open={editor.saveTemplateDialogOpen}>
	<Dialog.Content data-save-template-dialog class="hw-dialog sm:max-w-sm" overlayClass="bg-black/45">
		<Dialog.Header class="hw-dialog-header">
			<Dialog.Title class="text-sm leading-tight font-medium">
				{t('saveTemplateDialogTitle')}
			</Dialog.Title>
			<Dialog.Description class="text-xs leading-snug">
				{t('saveTemplateDialogDescription')}
			</Dialog.Description>
		</Dialog.Header>
		<div class="hw-dialog-body space-y-1.5">
			<label class="block text-xs font-medium text-foreground" for="save-template-name">
				{t('templateNameLabel')}
			</label>
			<Input
				id="save-template-name"
				type="text"
				maxlength={MAX_USER_TEMPLATE_NAME_LENGTH}
				placeholder={t('templateNamePlaceholder')}
				bind:value={name}
				data-save-template-name
				oninput={() => (error = null)}
				onkeydown={(event) => {
					if (event.key === 'Enter') void submit();
				}}
			/>
			{#if error}
				<p class="text-xs text-destructive" role="alert" data-save-template-error>{error}</p>
			{/if}
		</div>
		<Dialog.Footer class="hw-dialog-footer">
			<Button variant="ghost" onclick={() => (editor.saveTemplateDialogOpen = false)}>
				{t('cancel')}
			</Button>
			<Button onclick={() => void submit()} disabled={saving} data-save-template-confirm>
				{t('saveTemplate')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
