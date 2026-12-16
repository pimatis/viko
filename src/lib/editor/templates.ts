import type { MessageKey } from '$lib/i18n/en';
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
	name: MessageKey;
	type: TrackType;
};

export type StarterTemplate = {
	id: StarterTemplateId;
	name: MessageKey;
	description: MessageKey;
	ratioLabel: PlayerAspectRatioPresetId;
	ratio: PlayerAspectRatio;
	// caption preset applied to the template's caption track
	captionPresetId: string;
	titlePlaceholder: MessageKey;
	// short label used for the placeholder title clip on the timeline
	titleClipName: MessageKey;
	tracks: StarterTemplateTrack[];
};

const ratio = (id: PlayerAspectRatioPresetId): PlayerAspectRatio => ({ ...PLAYER_ASPECT_RATIOS[id] });

export const STARTER_TEMPLATES: StarterTemplate[] = [
	{
		id: 'youtube-talking-head',
		name: 'youtubeTalkingHead',
		description: 'a169WithATitleAndLowerThirdsBestForAPersonOnCamera',
		ratioLabel: '16:9',
		ratio: ratio('16:9'),
		captionPresetId: 'caption-default',
		titlePlaceholder: 'yourTitleHere',
		titleClipName: 'title',
		tracks: [
			{ name: 'title', type: 'video' },
			{ name: 'video', type: 'video' },
			{ name: 'captions', type: 'subtitle' },
			{ name: 'audio', type: 'audio' }
		]
	},
	{
		id: 'vertical-social',
		name: 'tiktokReelsVertical',
		description: 'a916WithBoldCaptionsForPhonesAndShortClips',
		ratioLabel: '9:16',
		ratio: ratio('9:16'),
		captionPresetId: 'caption-pop',
		titlePlaceholder: 'hookLine',
		titleClipName: 'hook',
		tracks: [
			{ name: 'hook', type: 'video' },
			{ name: 'video', type: 'video' },
			{ name: 'captions', type: 'subtitle' },
			{ name: 'audio', type: 'audio' }
		]
	},
	{
		id: 'square-social',
		name: 'squareSocial',
		description: 'a11ForFeedPostsASingleMessageCentred',
		ratioLabel: '1:1',
		ratio: ratio('1:1'),
		captionPresetId: 'caption-minimal',
		titlePlaceholder: 'postTitle',
		titleClipName: 'title',
		tracks: [
			{ name: 'title', type: 'video' },
			{ name: 'video', type: 'video' },
			{ name: 'audio', type: 'audio' }
		]
	},
	{
		id: 'podcast-captions',
		name: 'podcastClipWithCaptions',
		description: 'a169WithALargeCaptionTrackAndASpeakerTitle',
		ratioLabel: '16:9',
		ratio: ratio('16:9'),
		captionPresetId: 'caption-pop',
		titlePlaceholder: 'guestName',
		titleClipName: 'speaker',
		tracks: [
			{ name: 'speaker', type: 'video' },
			{ name: 'video', type: 'video' },
			{ name: 'captions', type: 'subtitle' },
			{ name: 'speech', type: 'audio' },
			{ name: 'music', type: 'audio' }
		]
	},
	{
		id: 'product-promo',
		name: 'productPromo',
		description: 'a169WithATitleProductShotAndMusicTrack',
		ratioLabel: '16:9',
		ratio: ratio('16:9'),
		captionPresetId: 'caption-default',
		titlePlaceholder: 'productName',
		titleClipName: 'headline',
		tracks: [
			{ name: 'headline', type: 'video' },
			{ name: 'product', type: 'video' },
			{ name: 'captions', type: 'subtitle' },
			{ name: 'music', type: 'audio' }
		]
	},
	{
		id: 'photo-slideshow',
		name: 'photoSlideshow',
		description: 'a169PhotoSequenceWithASoftTitleAndMusic',
		ratioLabel: '16:9',
		ratio: ratio('16:9'),
		captionPresetId: 'caption-minimal',
		titlePlaceholder: 'albumTitle',
		titleClipName: 'album',
		tracks: [
			{ name: 'album', type: 'video' },
			{ name: 'photos', type: 'video' },
			{ name: 'music', type: 'audio' }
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
