<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import type { EditorState } from '$lib/editor/state.svelte';
	import { t } from '$lib/i18n/index.svelte';

	let { editor }: { editor: EditorState } = $props();
</script>

<Dialog.Root bind:open={editor.newProjectDialogOpen}>
	<Dialog.Content class="sm:max-w-sm">
		<Dialog.Header>
			<Dialog.Title>{t('newProject2')}</Dialog.Title>
			<Dialog.Description>
				{t('theTimelineIsClearedAndTheProjectStartsE')}
			</Dialog.Description>
		</Dialog.Header>
		<Dialog.Footer>
			<Button variant="ghost" onclick={() => (editor.newProjectDialogOpen = false)}>{t('cancel')}</Button>
			<Button variant="destructive" onclick={() => editor.createNewProject()}>{t('createProject')}</Button
			>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
