export const TRANSCRIBE_SAMPLE_RATE = 16_000;
// only the first part of long media is transcribed; the limit keeps the decoded
// buffer (and the model input) small enough for an in-browser session
export const MAX_TRANSCRIBE_DURATION_SECONDS = 5 * 60;

function readMediaDuration(blob: Blob): Promise<number | null> {
	return new Promise((resolve) => {
		const url = URL.createObjectURL(blob);
		const element = document.createElement('audio');
		let settled = false;
		const finish = (duration: number | null) => {
			if (settled) return;
			settled = true;
			URL.revokeObjectURL(url);
			resolve(duration);
		};
		element.preload = 'metadata';
		element.onloadedmetadata = () =>
			finish(Number.isFinite(element.duration) ? element.duration : null);
		element.onerror = () => finish(null);
		element.src = url;
	});
}

// decode a media blob into a mono 16kHz sample buffer for speech models
export async function decodeMediaToMono16k(blob: Blob): Promise<Float32Array> {
	// reject long media before decoding so a 15 minute file cannot exhaust memory
	const knownDuration = await readMediaDuration(blob);
	if (knownDuration !== null && knownDuration > MAX_TRANSCRIBE_DURATION_SECONDS) {
		throw new Error(
			`Media is longer than ${MAX_TRANSCRIBE_DURATION_SECONDS / 60} minutes. Transcription covers the first ${MAX_TRANSCRIBE_DURATION_SECONDS / 60} minutes only, so trim the clip and try again.`
		);
	}
	const arrayBuffer = await blob.arrayBuffer();
	// decode and resample on an offline graph: no live AudioContext, no output
	// device and no extra 48 kHz buffer kept alive during inference
	const decodeContext = new OfflineAudioContext(1, 1, TRANSCRIBE_SAMPLE_RATE);
	let audioBuffer: AudioBuffer;
	try {
		audioBuffer = await decodeContext.decodeAudioData(arrayBuffer);
	} catch {
		throw new Error('This media has no decodable audio track');
	}
	const duration = Math.min(audioBuffer.duration, MAX_TRANSCRIBE_DURATION_SECONDS);
	const frameCount = Math.max(1, Math.ceil(duration * TRANSCRIBE_SAMPLE_RATE));
	const offlineContext = new OfflineAudioContext(1, frameCount, TRANSCRIBE_SAMPLE_RATE);
	const source = offlineContext.createBufferSource();
	source.buffer = audioBuffer;
	source.connect(offlineContext.destination);
	source.start(0);
	const rendered = await offlineContext.startRendering();
	return rendered.getChannelData(0);
}
