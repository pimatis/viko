<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Dialog from '$lib/components/ui/dialog';
	import type { Clip, SequenceClipTrack } from '$lib/editor/timeline';
	import { t } from '$lib/i18n/index.svelte';

	type Props = {
		open?: boolean;
		clip?: Clip | null;
		onClose?: () => void;
		onSave?: (clip: Clip) => void;
		onDestructiveAction?: () => void;
	};

	let {
		open = $bindable(false),
		clip,
		onClose = () => {},
		onSave = () => {},
		onDestructiveAction = () => {}
	}: Props = $props();

	// local state mirrors the sequence tracks
	let tracks = $state<SequenceClipTrack[]>([]);

	$effect(() => {
		if (open && clip?.sequence) {
			// deep clone so edits are non-destructive until save
			tracks = clip.sequence.tracks.map((track) => ({
				...track,
				clips: track.clips.map((c) => ({ ...c }))
			}));
		}
	});

	function addTrack() {
		const colors = ['blue', 'green', 'red', 'yellow', 'purple', 'orange', 'cyan', 'pink'];
		const color = colors[tracks.length % colors.length];
		tracks = [
			...tracks,
			{
				id: crypto.randomUUID(),
				name: `Track ${tracks.length + 1}`,
				type: 'video',
				color,
				muted: false,
				locked: false,
				volume: 1,
				pan: 0,
				clips: []
			}
		];
	}

	function deleteTrack(trackId: string) {
		tracks = tracks.filter((t) => t.id !== trackId);
		onDestructiveAction();
	}

	function updateTrackName(trackId: string, name: string) {
		tracks = tracks.map((t) => (t.id === trackId ? { ...t, name } : t));
	}

	function deleteClip(trackId: string, clipId: string) {
		tracks = tracks.map((track) =>
			track.id === trackId ? { ...track, clips: track.clips.filter((c) => c.id !== clipId) } : track
		);
		onDestructiveAction();
	}

	function handleSave() {
		if (!clip) return;
		onSave({
			...clip,
			sequence: { tracks }
		});
		onClose();
	}

	// compute sequence duration from tracks
	const sequenceDuration = $derived(
		Math.max(
			0,
			...tracks.flatMap((track) => track.clips.map((clip) => clip.startTime + clip.duration))
		)
	);
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="hw-dialog max-h-[90dvh] sm:max-w-4xl" overlayClass="bg-black/45">
		<Dialog.Header class="hw-dialog-header">
			<Dialog.Title class="flex items-center gap-2 text-sm leading-tight font-medium">
				<span>{t('editSequence')}</span>
				{#if clip}
					<span class="text-xs font-normal text-muted-foreground">({clip.name})</span>
				{/if}
			</Dialog.Title>
			<Dialog.Description class="text-xs leading-snug">
				{t('editingNestedSequence')} • {t('xDurationS', { seconds: sequenceDuration.toFixed(1) })} • {tracks.length}
				{tracks.length === 1 ? t('xTrack') : t('xTracks')}
			</Dialog.Description>
		</Dialog.Header>

		<div class="flex min-h-0 flex-1 flex-col gap-3 px-5 py-4">
			<!-- simple track list -->
			<div class="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border bg-card">
				{#if tracks.length === 0}
					<div class="flex h-32 items-center justify-center text-xs text-muted-foreground">
						{t('noTracksClickAddTrackToCreateOne')}
					</div>
				{:else}
					<div class="divide-y divide-border">
						{#each tracks as track (track.id)}
							<div class="flex items-center gap-2 px-3 py-2 hover:bg-accent">
								<div
									class="size-2 shrink-0 rounded-full"
									style="background-color: var(--track-{track.color}, #3b82f6)"
								></div>
								<input
									type="text"
									value={track.name}
									onchange={(e) => updateTrackName(track.id, (e.target as HTMLInputElement).value)}
									class="min-w-0 flex-1 bg-transparent text-xs font-medium outline-none focus:underline"
								/>
								<span class="text-xs text-muted-foreground tabular-nums">
									{track.clips.length} clip{track.clips.length !== 1 ? 's' : ''}
								</span>
								<button
									class="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
									onclick={() => deleteTrack(track.id)}
									title={t('deleteTrack')}
								>
									<Icon icon="X" class="size-3.5" />
								</button>
							</div>

							<!-- clips in this track -->
							{#if track.clips.length > 0}
								<div class="bg-muted/40 px-6 py-2">
									<div class="flex flex-wrap gap-1.5">
										{#each track.clips as seqClip (seqClip.id)}
											<div
												class="flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2 text-xs"
											>
												<span class="max-w-[100px] truncate">{seqClip.name}</span>
												<span class="text-muted-foreground tabular-nums">
													{seqClip.startTime.toFixed(1)}-{seqClip.duration.toFixed(1)}s
												</span>
												<button
													class="text-muted-foreground hover:text-destructive"
													onclick={() => deleteClip(track.id, seqClip.id)}
												>
													<Icon icon="X" class="size-3" />
												</button>
											</div>
										{/each}
									</div>
								</div>
							{/if}
						{/each}
					</div>
				{/if}
			</div>

			<!-- add track button -->
			<div class="flex gap-2">
				<Button variant="outline" size="sm" onclick={addTrack} class="text-xs">
					{t('addTrack3')}
				</Button>
			</div>
		</div>

		<Dialog.Footer class="hw-dialog-footer">
			<Button variant="ghost" onclick={onClose}>{t('cancel')}</Button>
			<Button onclick={handleSave}>{t('saveChanges')}</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
