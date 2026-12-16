// A clip that ships with the app so a new user can edit at once without
// importing a file. It is drawn in the browser: no network, no asset download.
import { t } from '$lib/i18n/index.svelte';
const SAMPLE_WIDTH = 1280;
const SAMPLE_HEIGHT = 720;
const SAMPLE_SECONDS = 6;
const SAMPLE_FPS = 30;

/**
 * Renders a short animated clip and returns it as a WebM file, or null when the
 * browser cannot record a canvas stream.
 */
export async function createSampleClipFile(): Promise<File | null> {
	if (typeof MediaRecorder === 'undefined') return null;
	const canvas = document.createElement('canvas');
	canvas.width = SAMPLE_WIDTH;
	canvas.height = SAMPLE_HEIGHT;
	const context = canvas.getContext('2d');
	if (!context) return null;

	const stream = canvas.captureStream(SAMPLE_FPS);
	const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((type) =>
		MediaRecorder.isTypeSupported(type)
	);
	if (!mimeType) {
		stream.getTracks().forEach((track) => track.stop());
		return null;
	}

	const chunks: BlobPart[] = [];
	const recorder = new MediaRecorder(stream, { mimeType });
	const recorded = new Promise<Blob | null>((resolve) => {
		recorder.addEventListener('dataavailable', (event) => {
			if (event.data.size > 0) chunks.push(event.data);
		});
		recorder.addEventListener('stop', () => resolve(new Blob(chunks, { type: 'video/webm' })));
	});

	const startedAt = performance.now();
	const drawFrame = () => {
		const elapsed = (performance.now() - startedAt) / 1000;
		drawSampleFrame(context, elapsed);
	};

	drawFrame();
	recorder.start();
	const timer = window.setInterval(drawFrame, 1000 / SAMPLE_FPS);
	await new Promise((resolve) => window.setTimeout(resolve, SAMPLE_SECONDS * 1000));
	window.clearInterval(timer);
	recorder.stop();
	stream.getTracks().forEach((track) => track.stop());

	const blob = await recorded;
	if (!blob || blob.size === 0) return null;
	return new File([blob], 'sample-clip.webm', { type: 'video/webm' });
}

function drawSampleFrame(context: CanvasRenderingContext2D, seconds: number) {
	const { width, height } = context.canvas;
	const hue = (200 + seconds * 18) % 360;
	const gradient = context.createLinearGradient(0, 0, width, height);
	gradient.addColorStop(0, `hsl(${hue} 80% 62%)`);
	gradient.addColorStop(1, `hsl(${(hue + 60) % 360} 72% 44%)`);
	context.fillStyle = gradient;
	context.fillRect(0, 0, width, height);

	// moving circle, so a trim or a cut is visible in the preview
	const x = width * (0.2 + 0.6 * ((seconds % SAMPLE_SECONDS) / SAMPLE_SECONDS));
	context.beginPath();
	context.arc(x, height * 0.62, 110, 0, Math.PI * 2);
	context.fillStyle = 'rgba(255, 255, 255, 0.9)';
	context.fill();

	context.fillStyle = '#ffffff';
	context.font = '700 84px Inter, system-ui, sans-serif';
	context.textAlign = 'center';
	context.fillText(t('sampleClip'), width / 2, height * 0.3);
	context.font = '500 40px Inter, system-ui, sans-serif';
	context.fillText(`${seconds.toFixed(1)}s`, width / 2, height * 0.9);
}
