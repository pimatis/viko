import type { MessageKey } from '$lib/i18n/en';

export type GuideStep = {
	target: string;
	title: MessageKey;
	description: MessageKey;
};

// one localStorage flag replaces the old DB-backed dismissed/completed pair:
// the tour runs once for a new user and can be replayed from the help menu
export const GUIDE_COMPLETED_KEY = 'viko:guide-completed';

export function hasCompletedGuide(): boolean {
	try {
		return localStorage.getItem(GUIDE_COMPLETED_KEY) === '1';
	} catch {
		return false;
	}
}

export function markGuideCompleted() {
	try {
		localStorage.setItem(GUIDE_COMPLETED_KEY, '1');
	} catch {
		// storage disabled: the tour shows again next visit, nothing breaks
	}
}

export const guideSteps: GuideStep[] = [
	{
		target: '[data-guide-target="sidebar"]',
		title: 'x1AddYourMedia',
		description: 'importVideoAudioOrImagesHereThenDragThemOntoTheTimeline'
	},
	{
		target: '[data-guide-target="timeline"]',
		title: 'x2CutOnTheTimeline',
		description: 'dragClipsToMoveThemDragAnEdgeToTrimPressSpaceToPlayAndSToSplit'
	},
	{
		target: '[data-guide-target="navbar"]',
		title: 'x3ExportYourVideo',
		description: 'yourWorkSavesItselfPressExportWhenYouAreReadyToDownloadTheVideo'
	}
];
