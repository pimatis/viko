<script lang="ts">
	import {
		createEnhancedAudioPlayer,
		type EnhancedAudioPlayer
	} from '$lib/audio/enhanced-preview';
	import type { ClipAudioEnhance } from '$lib/audio/enhance';

	type Props = {
		assetId: string;
		src: string;
		enhance: ClipAudioEnhance;
		reversed?: boolean;
		sourceTime?: number;
		isPlaying?: boolean;
		rate?: number;
		volume?: number;
		trackId: string;
	};

	let {
		assetId,
		src,
		enhance,
		reversed = false,
		sourceTime = 0,
		isPlaying = false,
		rate = 1,
		volume = 1,
		trackId
	}: Props = $props();

	let player = $state<EnhancedAudioPlayer | null>(null);

	$effect(() => {
		let cancelled = false;
		const currentAssetId = assetId;
		const currentSrc = src;
		const currentEnhance: ClipAudioEnhance = { ...enhance };
		const currentReversed = reversed;
		const currentTrackId = trackId;
		void createEnhancedAudioPlayer(
			currentAssetId,
			currentSrc,
			currentEnhance,
			currentReversed,
			currentTrackId
		).then((created) => {
			if (cancelled) {
				created?.destroy();
				return;
			}
			player = created;
		});
		return () => {
			cancelled = true;
			player?.destroy();
			player = null;
		};
	});

	$effect(() => {
		player?.update({ playing: isPlaying, sourceTime, rate, volume, trackId });
	});
</script>
