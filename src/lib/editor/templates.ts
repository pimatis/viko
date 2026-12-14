import type { PlayerAspectRatio, PlayerAspectRatioPresetId } from './player';
import { PLAYER_ASPECT_RATIOS } from './player';
import { CAPTION_PRESETS } from './captions';
import type { TextStyle } from './text';
import type { TrackType } from './timeline';

export type StarterTemplateId =
	| 'youtube-talking-head'
	| 'vertical-social'
	| 'square-social'
	| 'podcast-captions'
	| 'product-promo'
	| 'photo-slideshow';

export type StarterTemplateTrack = {
	name: string;
	type: TrackType;
};

export type StarterTemplate = {
	id: StarterTemplateId;
	name: string;
	description: string;
	ratioLabel: PlayerAspectRatioPresetId;
	ratio: PlayerAspectRatio;
	// caption preset applied to the template's caption track
	captionPresetId: string;
	titlePlaceholder: string;
	// short label used for the placeholder title clip on the timeline
	titleClipName: string;
	tracks: StarterTemplateTrack[];
};

const ratio = (id: PlayerAspectRatioPresetId): PlayerAspectRatio => ({ ...PLAYER_ASPECT_RATIOS[id] });

export const STARTER_TEMPLATES: StarterTemplate[] = [
	{
		id: 'youtube-talking-head',
		name: 'YouTube talking head',
		description: '16:9 with a title and lower thirds. Best for a person on camera.',
		ratioLabel: '16:9',
		ratio: ratio('16:9'),
		captionPresetId: 'caption-default',
		titlePlaceholder: 'Your title here',
		titleClipName: 'Title',
		tracks: [
			{ name: 'Title', type: 'video' },
			{ name: 'Video', type: 'video' },
			{ name: 'Captions', type: 'subtitle' },
			{ name: 'Audio', type: 'audio' }
		]
	},
	{
		id: 'vertical-social',
		name: 'TikTok / Reels vertical',
		description: '9:16 with bold captions. For phones and short clips.',
		ratioLabel: '9:16',
		ratio: ratio('9:16'),
		captionPresetId: 'caption-pop',
		titlePlaceholder: 'Hook line',
		titleClipName: 'Hook',
		tracks: [
			{ name: 'Hook', type: 'video' },
			{ name: 'Video', type: 'video' },
			{ name: 'Captions', type: 'subtitle' },
			{ name: 'Audio', type: 'audio' }
		]
	},
	{
		id: 'square-social',
		name: 'Square social',
		description: '1:1 for feed posts. A single message, centred.',
		ratioLabel: '1:1',
		ratio: ratio('1:1'),
		captionPresetId: 'caption-minimal',
		titlePlaceholder: 'Post title',
		titleClipName: 'Title',
		tracks: [
			{ name: 'Title', type: 'video' },
			{ name: 'Video', type: 'video' },
			{ name: 'Audio', type: 'audio' }
		]
	},
	{
		id: 'podcast-captions',
		name: 'Podcast clip with captions',
		description: '16:9 with a large caption track and a speaker title.',
		ratioLabel: '16:9',
		ratio: ratio('16:9'),
		captionPresetId: 'caption-pop',
		titlePlaceholder: 'Guest name',
		titleClipName: 'Speaker',
		tracks: [
			{ name: 'Speaker', type: 'video' },
			{ name: 'Video', type: 'video' },
			{ name: 'Captions', type: 'subtitle' },
			{ name: 'Speech', type: 'audio' },
			{ name: 'Music', type: 'audio' }
		]
	},
	{
		id: 'product-promo',
		name: 'Product promo',
		description: '16:9 with a title, product shot and music track.',
		ratioLabel: '16:9',
		ratio: ratio('16:9'),
		captionPresetId: 'caption-default',
		titlePlaceholder: 'Product name',
		titleClipName: 'Headline',
		tracks: [
			{ name: 'Headline', type: 'video' },
			{ name: 'Product', type: 'video' },
			{ name: 'Captions', type: 'subtitle' },
			{ name: 'Music', type: 'audio' }
		]
	},
	{
		id: 'photo-slideshow',
		name: 'Photo slideshow',
		description: '16:9 photo sequence with a soft title and music.',
		ratioLabel: '16:9',
		ratio: ratio('16:9'),
		captionPresetId: 'caption-minimal',
		titlePlaceholder: 'Album title',
		titleClipName: 'Album',
		tracks: [
			{ name: 'Album', type: 'video' },
			{ name: 'Photos', type: 'video' },
			{ name: 'Music', type: 'audio' }
		]
	}
];

export function getStarterTemplate(id: StarterTemplateId): StarterTemplate | null {
	return STARTER_TEMPLATES.find((template) => template.id === id) ?? null;
}

export function getStarterTemplateCaptionStyle(template: StarterTemplate): {
	textStyle: TextStyle;
	positionY: number;
} {
	const preset =
		CAPTION_PRESETS.find((candidate) => candidate.id === template.captionPresetId) ??
		CAPTION_PRESETS[0];
	return { textStyle: { ...preset.textStyle }, positionY: preset.positionY };
}
