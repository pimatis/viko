import type { MediaAsset, MediaFolder } from '$lib/editor/sidebar';
import type { Track, Marker } from '$lib/editor/timeline';
import type { ProjectComment } from '$lib/editor/comments';
import type { PlayerAspectRatio, PlayerAspectRatioMode } from '$lib/editor/player';
import type { BrandKit } from '$lib/editor/brand';
import type { TimecodeBurnInSettings } from '$lib/export/timecode';

export type ProjectDocument = {
	format: 'viko-project';
	version: 1;
	name: string;
	tracks: Track[];
	mediaAssets: MediaAsset[];
	mediaFolders: MediaFolder[];
	markers: Marker[];
	// timecoded review comments; absent in older projects (defaults empty)
	comments?: ProjectComment[];
	aspectRatio: PlayerAspectRatio;
	aspectRatioMode: PlayerAspectRatioMode;
	// draw subtitle clips into the exported video (preview is always live)
	captionBurnIn?: boolean;
	// karaoke subtitles: highlight each word as it is spoken
	captionKaraoke?: boolean;
	// blurred background fill behind fit-mode clips; absent in older projects
	blurFillEnabled?: boolean;
	blurFillStrength?: number;
	// flat canvas background colour; absent in older projects (defaults black)
	canvasBackgroundColor?: string;
	// restrict the background colour to timeline gaps; absent in older projects
	canvasBackgroundGapsOnly?: boolean;
	// colour of the spoken word in karaoke mode
	captionHighlightColor?: string;
	// brand kit applied to the project's text and caption defaults
	brand?: BrandKit;
	// export timecode burn-in overlay; absent in older projects (defaults off)
	timecodeBurnIn?: TimecodeBurnInSettings;
	// project start timecode HH:MM:SS:FF; absent in older projects (defaults 00:00:00:00)
	startTimecode?: string;
	// timeline frame rate (24/25/30/50/60); drives frame rounding, timecode and
	// the exported video's framerate
	frameRate: number;
	// export quality preset id (480p/720p/1080p/4k); absent in older projects
	exportQualityId?: string;
	// one-click output preset id (YouTube, TikTok, ...); null for manual settings
	exportPresetId?: string | null;
	// loudness normalization preferences; absent in older projects
	loudnessNormalizationEnabled?: boolean;
	loudnessTargetLufs?: number;
	// master peak limiter preferences; absent in older projects (defaults on)
	peakLimiterEnabled?: boolean;
	peakLimiterCeilingDb?: number;
	updatedAt: number;
};

export type ProjectVersion = {
	id: string;
	createdAt: number;
	document: ProjectDocument;
	/** data URL of the first-frame preview rendered at snapshot time */
	thumbnail?: string;
};
