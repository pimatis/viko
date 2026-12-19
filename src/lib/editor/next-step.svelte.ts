import type { MessageKey } from '$lib/i18n/en';
import type { GuideSectionId } from '$lib/editor/help';

export type NextStepHint = {
	id: number;
	message: MessageKey;
	section: GuideSectionId;
	params?: Record<string, string | number>;
};

const HINT_DURATION_MS = 10_000;

class NextStepStore {
	current = $state<NextStepHint | null>(null);
	private sequence = 0;
	private timer: ReturnType<typeof setTimeout> | null = null;

	show(message: MessageKey, section: GuideSectionId, params?: Record<string, string | number>) {
		this.clearTimer();
		this.sequence += 1;
		this.current = { id: this.sequence, message, section, params };
		this.timer = setTimeout(() => {
			this.current = null;
			this.timer = null;
		}, HINT_DURATION_MS);
	}

	dismiss() {
		this.clearTimer();
		this.current = null;
	}

	private clearTimer() {
		if (this.timer === null) return;
		clearTimeout(this.timer);
		this.timer = null;
	}
}

export const nextStep = new NextStepStore();
