<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import type { EditorState } from '$lib/editor/state.svelte';
	import { formatRelativeTime, getVersionMetadata } from '$lib/editor/versions';
	import { t } from '$lib/i18n/index.svelte';

	let { editor }: { editor: EditorState } = $props();
</script>

<Dialog.Root bind:open={editor.historyDialogOpen}>
	<Dialog.Content class="hw-dialog max-h-[85dvh] sm:max-w-lg" overlayClass="bg-black/45">
		<Dialog.Header class="hw-dialog-header">
			<Dialog.Title class="text-sm leading-tight font-medium">{t('versionHistory')}</Dialog.Title>
			<Dialog.Description class="text-xs leading-snug">
				{t('snapshotsSavedAutomaticallyAndManuallyCl')}
			</Dialog.Description>
		</Dialog.Header>

		<!-- search bar -->
		<div class="shrink-0 border-b border-border px-5 py-3">
			<div class="relative">
				<Icon
					icon="Search"
					class="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
				/>
				<Input
					bind:value={editor.versionSearchQuery}
					type="search"
					placeholder={t('searchVersionsByName')}
					class="h-8 bg-card pl-8 text-xs"
				/>
			</div>
		</div>

		<!-- version list -->
		<div class="hw-dialog-body">
			{#each editor.filteredVersions as version (version.id)}
				{@const meta = getVersionMetadata(version.document)}
				<button
					class="group flex w-full items-start gap-3 border-b border-border py-3 text-left transition-colors last:border-b-0 hover:bg-accent disabled:cursor-wait disabled:opacity-50"
					disabled={editor.isRestoringVersion}
					onclick={() => editor.restoreVersion(version)}
				>
					<!-- first-frame preview thumbnail -->
					{#if version.thumbnail}
						<img
							src={version.thumbnail}
							alt={version.document.name}
							class="size-16 shrink-0 rounded-md border border-border bg-muted object-cover"
							loading="lazy"
						/>
					{:else}
						<div
							class="flex size-16 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground"
						>
							<Icon icon="Film" class="size-4" />
						</div>
					{/if}

					<!-- content -->
					<div class="min-w-0 flex-1">
						<div class="flex items-center justify-between gap-2">
							<span class="truncate text-xs font-medium text-foreground">
								{version.document.name}
							</span>
							<span
								class="flex shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums"
							>
								<Icon icon="Clock" class="size-2.5" />
								{formatRelativeTime(version.createdAt)}
							</span>
						</div>
						<!-- metadata badges -->
						<div class="mt-1.5 flex items-center gap-2.5">
							<span class="flex items-center gap-1 text-xs text-muted-foreground">
								<Icon icon="Layers" class="size-2.5" />
								{meta.tracks}
							</span>
							<span class="flex items-center gap-1 text-xs text-muted-foreground">
								<Icon icon="Film" class="size-2.5" />
								{meta.clips}
							</span>
							{#if meta.markers > 0}
								<span class="flex items-center gap-1 text-xs text-muted-foreground">
									<Icon icon="MapPin" class="size-2.5" />
									{meta.markers}
								</span>
							{/if}
							<span class="ml-auto text-xs text-muted-foreground tabular-nums">
								{new Date(version.createdAt).toLocaleTimeString([], {
									hour: '2-digit',
									minute: '2-digit'
								})}
							</span>
						</div>
					</div>

					<!-- restore icon on hover -->
					<div
						class="flex shrink-0 items-center pt-0.5 text-muted-foreground transition-colors group-hover:text-primary"
					>
						<Icon icon="RotateCcw" class="size-3.5" />
					</div>
				</button>
			{:else}
				<div class="flex flex-col items-center gap-3 py-10">
					<Icon icon="History" class="size-8 text-muted-foreground" />
					<p class="text-center text-xs text-muted-foreground">
						{editor.versions.length > 0 ? 'No versions match your search' : 'No saved versions yet'}
					</p>
					{#if editor.versions.length === 0}
						<p class="text-center text-xs text-muted-foreground">
							{t('saveTheProjectToCreateYourFirstSnapshot')}
						</p>
					{/if}
				</div>
			{/each}
		</div>

		{#if editor.versions.length > 0}
			<Dialog.Footer class="hw-dialog-footer">
				<span class="mr-auto text-xs text-muted-foreground">
					{editor.filteredVersions.length} of {editor.versions.length} versions
				</span>
				<Button variant="ghost" onclick={() => (editor.historyDialogOpen = false)}
					>{t('close')}</Button
				>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
