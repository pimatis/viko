import type { MessageKey } from '$lib/i18n/en';

export type GuideSectionId =
	| 'import'
	| 'timeline'
	| 'cut'
	| 'transcript'
	| 'colour'
	| 'speed'
	| 'stickers'
	| 'markers'
	| 'export'
	| 'offline'
	| 'shortcuts';

export type HelpTopicId =
	| 'media'
	| 'audio'
	| 'text'
	| 'stickers'
	| 'effects'
	| 'transitions'
	| 'filters'
	| 'captions'
	| 'comments'
	| 'toolbar'
	| 'preview'
	| 'timeline'
	| 'properties'
	| 'captionEditor'
	| 'mixer'
	| 'chapters'
	| 'scopes'
	| 'exportQueue'
	| 'sourceMonitor'
	| 'projects';

export type HelpTopic = {
	title: MessageKey;
	intro: MessageKey;
	steps: MessageKey;
	section: GuideSectionId;
};

// Panel help points at the same guide copy the guide page renders, plus a
// handful of panel-specific intros where the guide has no matching section.
export const HELP_TOPICS: Record<HelpTopicId, HelpTopic> = {
	media: {
		title: 'guideImportTitle',
		intro: 'guideImportIntro',
		steps: 'guideImportSteps',
		section: 'import'
	},
	audio: {
		title: 'helpAudioTitle',
		intro: 'helpAudioIntro',
		steps: 'helpAudioSteps',
		section: 'import'
	},
	text: {
		title: 'helpTextTitle',
		intro: 'helpTextIntro',
		steps: 'helpTextSteps',
		section: 'stickers'
	},
	stickers: {
		title: 'guideStickersTitle',
		intro: 'guideStickersIntro',
		steps: 'guideStickersSteps',
		section: 'stickers'
	},
	effects: {
		title: 'helpEffectsTitle',
		intro: 'helpEffectsIntro',
		steps: 'helpEffectsSteps',
		section: 'colour'
	},
	transitions: {
		title: 'helpTransitionsTitle',
		intro: 'helpTransitionsIntro',
		steps: 'helpTransitionsSteps',
		section: 'timeline'
	},
	filters: {
		title: 'helpFiltersTitle',
		intro: 'helpFiltersIntro',
		steps: 'helpFiltersSteps',
		section: 'colour'
	},
	captions: {
		title: 'guideTranscriptTitle',
		intro: 'guideTranscriptIntro',
		steps: 'guideTranscriptSteps',
		section: 'transcript'
	},
	comments: {
		title: 'helpCommentsTitle',
		intro: 'helpCommentsIntro',
		steps: 'helpCommentsSteps',
		section: 'timeline'
	},
	toolbar: {
		title: 'helpToolbarTitle',
		intro: 'helpToolbarIntro',
		steps: 'helpToolbarSteps',
		section: 'timeline'
	},
	preview: {
		title: 'helpPreviewTitle',
		intro: 'helpPreviewIntro',
		steps: 'helpPreviewSteps',
		section: 'timeline'
	},
	timeline: {
		title: 'guideTimelineTitle',
		intro: 'guideTimelineIntro',
		steps: 'guideTimelineSteps',
		section: 'timeline'
	},
	properties: {
		title: 'properties',
		intro: 'helpPropertiesIntro',
		steps: 'helpPropertiesSteps',
		section: 'colour'
	},
	captionEditor: {
		title: 'guideTranscriptTitle',
		intro: 'guideTranscriptIntro',
		steps: 'guideTranscriptSteps',
		section: 'transcript'
	},
	mixer: {
		title: 'helpMixerTitle',
		intro: 'helpMixerIntro',
		steps: 'helpMixerSteps',
		section: 'timeline'
	},
	chapters: {
		title: 'guideMarkersTitle',
		intro: 'guideMarkersIntro',
		steps: 'guideMarkersSteps',
		section: 'markers'
	},
	scopes: {
		title: 'helpScopesTitle',
		intro: 'helpScopesIntro',
		steps: 'helpScopesSteps',
		section: 'colour'
	},
	exportQueue: {
		title: 'exportQueue',
		intro: 'guideExportIntro',
		steps: 'helpExportQueueSteps',
		section: 'export'
	},
	sourceMonitor: {
		title: 'sourceMonitor',
		intro: 'helpSourceMonitorIntro',
		steps: 'helpSourceMonitorSteps',
		section: 'import'
	},
	projects: {
		title: 'projects',
		intro: 'helpProjectsIntro',
		steps: 'helpProjectsSteps',
		section: 'import'
	}
};
