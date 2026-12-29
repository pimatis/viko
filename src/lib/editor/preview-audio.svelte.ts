import {
	duckPreviewForRecording,
	restorePreviewLevel,
	type PreviewDuckState
} from './preview-audio';

class PreviewAudio {
	muted = $state(false);
	volume = $state(1);
	ducked = $state(false);
	private duckState: PreviewDuckState | null = null;

	toggleMute(): void {
		this.muted = !this.muted;
	}

	duckForRecording(): void {
		if (this.duckState) return;
		const result = duckPreviewForRecording({ muted: this.muted, volume: this.volume });
		this.duckState = result.state;
		if (!result.state) return;
		this.muted = result.level.muted;
		this.volume = result.level.volume;
		this.ducked = true;
	}

	restoreAfterRecording(): void {
		const state = this.duckState;
		this.duckState = null;
		this.ducked = false;
		const restored = restorePreviewLevel(state);
		if (!restored) return;
		this.muted = restored.muted;
		this.volume = restored.volume;
	}
}

export const previewAudio = new PreviewAudio();
