<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import type { EditorState } from '$lib/editor/state.svelte';
	import type { PlayerAspectRatioPresetId } from '$lib/editor/player';
	import { t } from '$lib/i18n/index.svelte';

	const ASPECT_PRESETS: { id: PlayerAspectRatioPresetId; label: string; hint: string }[] = [
		{ id: '16:9', label: '16:9', hint: 'Landscape' },
		{ id: '9:16', label: '9:16', hint: 'Reels / Shorts' },
		{ id: '1:1', label: '1:1', hint: 'Square' },
		{ id: '4:5', label: '4:5', hint: 'Instagram' }
	];

	let { editor }: { editor: EditorState } = $props();

	let customMode = $state(false);
	let customWidth = $state(1080);
	let customHeight = $state(1920);

	$effect(() => {
		if (!editor.projectSettingsOpen || editor.aspectRatioMode !== 'custom') return;
		customWidth = Math.round(editor.playerAspectRatio.width);
		customHeight = Math.round(editor.playerAspectRatio.height);
	});

	function selectPreset(id: PlayerAspectRatioPresetId) {
		customMode = false;
		editor.applyProjectAspectRatio(id);
	}

	function selectCustom() {
		customMode = true;
		customWidth = Math.round(editor.playerAspectRatio.width);
		customHeight = Math.round(editor.playerAspectRatio.height);
	}

	function applyCustom() {
		editor.applyCustomAspectRatio(customWidth, customHeight);
		customMode = false;
	}
</script>

<Dialog.Root bind:open={editor.projectSettingsOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{t('projectSettings')}</Dialog.Title>
			<Dialog.Description>
				{t('frameRateAndAspectRatioApplyToTheWholePr')}
			</Dialog.Description>
		</Dialog.Header>
		<div class="space-y-5 py-1">
			<div>
				<span class="mb-2 block text-xs font-medium text-foreground">{t('aspectRatio')}</span>
				<div class="grid grid-cols-4 gap-1.5">
					{#each ASPECT_PRESETS as preset (preset.id)}
						<Button
							variant={editor.aspectRatioMode === preset.id ? 'default' : 'outline'}
							size="sm"
							class="flex-col gap-0 py-1.5"
							onclick={() => selectPreset(preset.id)}
						>
							<span class="tabular-nums">{preset.label}</span>
							<span class="text-[9px] font-normal opacity-70">{preset.hint}</span>
						</Button>
					{/each}
				</div>
				<div class="mt-1.5 flex items-center gap-1.5">
					<Button
						variant={editor.aspectRatioMode === 'custom' || customMode ? 'default' : 'outline'}
						size="sm"
						class="shrink-0"
						onclick={selectCustom}
					>
						{t('custom')}
					</Button>
					{#if customMode || editor.aspectRatioMode === 'custom'}
						<input
							type="number"
							min="1"
							max="10000"
							bind:value={customWidth}
							aria-label={t('customFrameWidthRatio')}
							class="h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-xs tabular-nums"
						/>
						<span class="text-xs text-muted-foreground">:</span>
						<input
							type="number"
							min="1"
							max="10000"
							bind:value={customHeight}
							aria-label={t('customFrameHeightRatio')}
							class="h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-xs tabular-nums"
						/>
						<Button size="sm" class="shrink-0" onclick={applyCustom}>{t('apply')}</Button>
					{/if}
				</div>
				<p class="mt-1.5 text-[10px] text-muted-foreground tabular-nums">
					{t('exportFrame', { width: editor.exportResolution.width, height: editor.exportResolution.height })}
				</p>
			</div>
			<div>
				<span class="mb-2 block text-xs font-medium text-foreground">{t('frameRate')}</span>
				<div class="grid grid-cols-5 gap-1.5">
					{#each editor.FRAME_RATE_OPTIONS as fps (fps)}
						<Button
							variant={fps === editor.frameRate ? 'default' : 'outline'}
							size="sm"
							class="tabular-nums"
							onclick={() => editor.applyProjectFrameRate(fps)}
						>
							{fps} fps
						</Button>
					{/each}
				</div>
			</div>
			<div>
				<span class="mb-2 block text-xs font-medium text-foreground">{t('resolution')}</span>
				<div class="grid grid-cols-2 gap-1.5">
					{#each editor.PROJECT_RESOLUTIONS as res (res.id)}
						<Button
							variant={editor.playerAspectRatio.width === res.width &&
							editor.playerAspectRatio.height === res.height
								? 'default'
								: 'outline'}
							size="sm"
							class="justify-between"
							onclick={() => editor.applyProjectResolution(res.width, res.height)}
						>
							<span>{res.size ? t(res.label, { size: res.size }) : t(res.label)}</span>
							<span class="text-[10px] tabular-nums opacity-70">{res.width}x{res.height}</span>
						</Button>
					{/each}
				</div>
			</div>
		</div>
		<Dialog.Footer>
			<Button variant="ghost" onclick={() => (editor.projectSettingsOpen = false)}>{t('close')}</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
