import type { ProjectDocument } from './types';
import type { ExportQuality, LoudnessNormalizationOptions, PeakLimiterOptions } from '$lib/export';
import { cloneTracks } from '$lib/editor/timeline';
import type { KaraokeCaptionStyle } from '$lib/editor/karaoke';

// a queued export is stored as plain data (no Svelte proxies, no blob URLs) so
// the list can be written to IndexedDB and read back after a reload
export type ExportJobStatus =
	| 'queued'
	| 'running'
	| 'interrupted'
	| 'done'
	| 'failed'
	| 'cancelled';

export type ExportJobRecord = {
	id: string;
	label: string;
	presetLabel: string;
	quality: ExportQuality;
	resolution: { width: number; height: number };
	/** platform preset id, null for a custom or quality-only export */
	presetId: string | null;
	/** video is the default for jobs stored before audio export existed */
	format?: 'video' | 'audio-wav';
	startTime: number;
	endTime: number;
	duration: number;
	karaoke: KaraokeCaptionStyle | null;
	/** master fader, loudness normalization and limiter active when the job was queued */
	masterVolume?: number;
	loudnessNormalization?: LoudnessNormalizationOptions | null;
	peakLimiter?: PeakLimiterOptions | null;
	document: ProjectDocument;
	status: ExportJobStatus;
	progress: number;
	message: string;
	etaSeconds: number | null;
	error: string | null;
	fileName: string;
	createdAt: number;
	updatedAt: number;
	/** true while the finished file is stored for download */
	hasFile: boolean;
};

export function createJobSnapshot(job: ExportJobRecord): ExportJobRecord {
	return {
		...job,
		quality: { ...job.quality },
		resolution: { ...job.resolution },
		document: {
			...job.document,
			tracks: cloneTracks(job.document.tracks),
			mediaAssets: job.document.mediaAssets.map((asset) => ({ ...asset })),
			mediaFolders: (job.document.mediaFolders ?? []).map((folder) => ({ ...folder })),
			markers: (job.document.markers ?? []).map((marker) => ({ ...marker })),
			...(job.document.timecodeBurnIn
				? { timecodeBurnIn: { ...job.document.timecodeBurnIn } }
				: {}),
			aspectRatio: { ...job.document.aspectRatio }
		}
	};
}
