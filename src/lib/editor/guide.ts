export type GuideStep = {
	target: string;
	title: string;
	description: string;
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
		title: '1. Add your media',
		description: 'Import video, audio or images here, then drag them onto the timeline.'
	},
	{
		target: '[data-guide-target="timeline"]',
		title: '2. Cut on the timeline',
		description: 'Drag clips to move them, drag an edge to trim. Press Space to play and S to split.'
	},
	{
		target: '[data-guide-target="navbar"]',
		title: '3. Export your video',
		description: 'Your work saves itself. Press Export when you are ready to download the video.'
	}
];
