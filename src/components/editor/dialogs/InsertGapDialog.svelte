<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { t } from '$lib/i18n/index.svelte';
	import {
		DEFAULT_GAP_DURATION,
		MAX_GAP_DURATION,
		MIN_GAP_DURATION,
		sanitizeGapDuration
	} from '$lib/editor/clip-gaps';

	const PRESETS = [0.5, 1, 2] as const;

	let {
		open = $bindable(false),
		onConfirm
	}: {
		open?: boolean;
		onConfirm: (seconds: number) => void;
	} = $props();

	let draft = $state(String(DEFAULT_GAP_DURATION));
	let error = $state<string | null>(null);
	let wasOpen = false;

	$effect(() => {
		if (!open) {
			wasOpen = false;
			return;
		}
		if (wasOpen) return;
		wasOpen = true;
		draft = String(DEFAULT_GAP_DURATION);
		error = null;
	});

	function choosePreset(seconds: number) {
		draft = String(seconds);
		error = null;
	}

	function submit() {
		const text = String(draft).trim();
		const raw = text === '' ? Number.NaN : Number(text);
		const seconds = sanitizeGapDuration(raw);
		if (seconds === null) {
			error = t('insertGapInvalid');
			return;
		}
		onConfirm(seconds);
		open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		data-insert-gap-dialog
		class="hw-dialog sm:max-w-sm"
		overlayClass="bg-black/45"
	>
		<Dialog.Header class="hw-dialog-header">
			<Dialog.Title class="text-sm leading-tight font-medium">
				{t('insertGapAtPlayhead')}
			</Dialog.Title>
			<Dialog.Description class="text-xs leading-snug">
				{t('insertGapDurationHint')}
			</Dialog.Description>
		</Dialog.Header>
		<div class="hw-dialog-body space-y-3">
			<div class="flex flex-wrap gap-2">
				{#each PRESETS as preset (preset)}
					{@const active = Number(draft) === preset}
					<Button
						size="sm"
						variant={active ? 'default' : 'outline'}
						onclick={() => choosePreset(preset)}
						data-gap-preset={preset}
					>
						{t('gapSecondsOption', { seconds: preset })}
					</Button>
				{/each}
			</div>
			<div class="space-y-1.5">
				<label class="block text-xs font-medium text-foreground" for="insert-gap-duration">
					{t('insertGapDuration')}
				</label>
				<Input
					id="insert-gap-duration"
					type="number"
					min={MIN_GAP_DURATION}
					max={MAX_GAP_DURATION}
					step="0.1"
					bind:value={draft}
					data-insert-gap-duration
					oninput={() => (error = null)}
					onkeydown={(event) => {
						if (event.key === 'Enter') submit();
					}}
				/>
			</div>
			{#if error}
				<p class="text-xs text-destructive" role="alert" data-insert-gap-error>{error}</p>
			{/if}
		</div>
		<Dialog.Footer class="hw-dialog-footer">
			<Button variant="ghost" onclick={() => (open = false)}>{t('cancel')}</Button>
			<Button onclick={submit} data-insert-gap-confirm>{t('apply')}</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
