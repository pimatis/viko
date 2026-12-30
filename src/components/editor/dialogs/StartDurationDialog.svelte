<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { t } from '$lib/i18n/index.svelte';
	import type { MessageKey } from '$lib/i18n/en';
	import type { Clip } from '$lib/editor/timeline';
	import {
		formatTimingInput,
		parseTimingInput,
		TIMING_FORMATS,
		type ClipTimingError,
		type TimingFormat
	} from '$lib/editor/clip-timing';

	const TIMING_FORMAT_KEYS: Record<TimingFormat, MessageKey> = {
		seconds: 'clipTimingFormatSeconds',
		timecode: 'clipTimingFormatTimecode'
	};

	const TIMING_ERROR_KEYS: Record<ClipTimingError, MessageKey> = {
		'not-found': 'clipTimingNotFound',
		locked: 'clipTimingLocked',
		'invalid-start': 'clipTimingInvalidStart',
		'invalid-duration': 'clipTimingInvalidDuration',
		'min-duration': 'clipTimingMinDuration',
		'source-limit': 'clipTimingSourceLimit'
	};

	let {
		open = $bindable(false),
		clip = null,
		frameRate = 30,
		locked = false,
		onConfirm
	}: {
		open?: boolean;
		clip?: Clip | null;
		frameRate?: number;
		locked?: boolean;
		onConfirm: (start: string, duration: string, format: TimingFormat) => ClipTimingError | null;
	} = $props();

	let format = $state<TimingFormat>('seconds');
	let startDraft = $state('');
	let durationDraft = $state('');
	let error = $state<ClipTimingError | null>(null);
	let wasOpen = false;
	let initializedClipId: string | null = null;

	$effect(() => {
		if (!open) {
			wasOpen = false;
			initializedClipId = null;
			return;
		}
		const clipId = clip?.id ?? null;
		if (wasOpen && initializedClipId === clipId) return;
		wasOpen = true;
		initializedClipId = clipId;
		format = 'seconds';
		startDraft = clip ? formatTimingInput(clip.startTime, 'seconds', frameRate) : '';
		durationDraft = clip ? formatTimingInput(clip.duration, 'seconds', frameRate) : '';
		error = null;
	});

	function chooseFormat(next: TimingFormat) {
		if (next === format) return;
		const startSeconds = parseTimingInput(startDraft, format, frameRate);
		const durationSeconds = parseTimingInput(durationDraft, format, frameRate);
		startDraft = formatTimingInput(startSeconds ?? clip?.startTime ?? 0, next, frameRate);
		durationDraft = formatTimingInput(durationSeconds ?? clip?.duration ?? 0, next, frameRate);
		format = next;
		error = null;
	}

	function submit() {
		if (!clip || locked) return;
		const result = onConfirm(startDraft, durationDraft, format);
		if (result) {
			error = result;
			return;
		}
		open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		data-start-duration-dialog
		class="hw-dialog sm:max-w-sm"
		overlayClass="bg-black/45"
	>
		<Dialog.Header class="hw-dialog-header">
			<Dialog.Title class="text-sm leading-tight font-medium">{t('clipTiming')}</Dialog.Title>
			<Dialog.Description class="text-xs leading-snug">{t('clipTimingHint')}</Dialog.Description>
		</Dialog.Header>
		<div class="hw-dialog-body space-y-3">
			<div class="flex flex-wrap gap-2" role="group" aria-label={t('clipTimingFormat')}>
				{#each TIMING_FORMATS as option (option)}
					<Button
						size="sm"
						variant={format === option ? 'default' : 'outline'}
						onclick={() => chooseFormat(option)}
						data-timing-format={option}
					>
						{t(TIMING_FORMAT_KEYS[option])}
					</Button>
				{/each}
			</div>
			<div class="grid grid-cols-2 gap-2">
				<div class="space-y-1.5">
					<label class="block text-xs font-medium text-foreground" for="start-duration-start">
						{t('clipTimingStart')}
					</label>
					<Input
						id="start-duration-start"
						type="text"
						inputmode={format === 'seconds' ? 'decimal' : 'numeric'}
						placeholder={format === 'seconds' ? '0.0' : '00:00:00:00'}
						bind:value={startDraft}
						disabled={locked || !clip}
						data-timing-start
						oninput={() => (error = null)}
						onkeydown={(event) => {
							if (event.key === 'Enter') submit();
						}}
					/>
				</div>
				<div class="space-y-1.5">
					<label class="block text-xs font-medium text-foreground" for="start-duration-duration">
						{t('clipTimingDuration')}
					</label>
					<Input
						id="start-duration-duration"
						type="text"
						inputmode={format === 'seconds' ? 'decimal' : 'numeric'}
						placeholder={format === 'seconds' ? '0.0' : '00:00:00:00'}
						bind:value={durationDraft}
						disabled={locked || !clip}
						data-timing-duration
						oninput={() => (error = null)}
						onkeydown={(event) => {
							if (event.key === 'Enter') submit();
						}}
					/>
				</div>
			</div>
			{#if locked}
				<p class="text-xs text-destructive" role="alert" data-timing-locked-message>
					{t('clipTimingLocked')}
				</p>
			{/if}
			{#if error}
				<p class="text-xs text-destructive" role="alert" data-timing-error>
					{t(TIMING_ERROR_KEYS[error])}
				</p>
			{/if}
		</div>
		<Dialog.Footer class="hw-dialog-footer">
			<Button variant="ghost" onclick={() => (open = false)}>{t('cancel')}</Button>
			<Button onclick={submit} disabled={locked || !clip} data-timing-confirm>
				{t('clipTimingApply')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
