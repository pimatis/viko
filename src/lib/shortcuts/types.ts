export type ShortcutSpec = {
	key: string;
	keys?: string[];
	ctrl?: boolean;
	meta?: boolean;
	ctrlOrMeta?: boolean;
	shift?: boolean;
	alt?: boolean;
};

export type ShortcutBinding = ShortcutSpec & {
	description?: string;
	ignoreWhenTyping?: boolean;
	// plain-key bindings that must not fire while Ctrl/Cmd/Alt/Shift is held,
	// so Shift+Arrow can be a different command from Arrow
	ignoreWithModifiers?: boolean;
	enabled?: () => boolean;
	onKeyDown: (event: KeyboardEvent) => void;
	onKeyUp?: (event: KeyboardEvent) => void;
};
