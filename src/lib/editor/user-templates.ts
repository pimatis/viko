import type { ProjectDocument } from '$lib/db/types';

export const USER_TEMPLATES_SETTING_KEY = 'viko:user-templates';
export const MAX_USER_TEMPLATE_NAME_LENGTH = 80;
export const MAX_USER_TEMPLATES = 50;

export type UserTemplate = {
	id: string;
	name: string;
	document: ProjectDocument;
	createdAt: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeUserTemplateName(
	name: string | null | undefined,
	fallback = ''
): string {
	const normalized = (typeof name === 'string' ? name : '')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, MAX_USER_TEMPLATE_NAME_LENGTH)
		.trim();
	return normalized || fallback;
}

export function uniqueUserTemplateName(
	baseName: string,
	existingNames: Iterable<string>,
	fallback = ''
): string {
	const base = normalizeUserTemplateName(baseName, fallback);
	if (!base) return '';
	const taken = new Set(
		Array.from(existingNames, (name) => normalizeUserTemplateName(name).toLocaleLowerCase()).filter(
			Boolean
		)
	);
	if (!taken.has(base.toLocaleLowerCase())) return base;

	const suffixMatch = /^(.*\S)\s+(\d+)$/.exec(base);
	const hasNumberedSuffix = suffixMatch !== null && Number(suffixMatch[2]) >= 2;
	const stem = hasNumberedSuffix ? suffixMatch[1].trim() : base;
	let index = hasNumberedSuffix ? Number(suffixMatch[2]) + 1 : 2;

	while (true) {
		const suffix = ` ${index}`;
		const maxStemLength = Math.max(1, MAX_USER_TEMPLATE_NAME_LENGTH - suffix.length);
		const candidate = `${stem.slice(0, maxStemLength).trimEnd()}${suffix}`;
		if (!taken.has(candidate.toLocaleLowerCase())) return candidate;
		index += 1;
	}
}

export function createUserTemplate(input: {
	id: string;
	name: string;
	document: ProjectDocument;
	now?: number;
	existingNames?: Iterable<string>;
}): UserTemplate | null {
	const baseName = normalizeUserTemplateName(input.name);
	if (!baseName) return null;
	const now =
		typeof input.now === 'number' && Number.isFinite(input.now) ? input.now : Date.now();
	const name = uniqueUserTemplateName(baseName, input.existingNames ?? []);
	return {
		id: input.id,
		name,
		createdAt: now,
		document: { ...input.document, name, updatedAt: now }
	};
}

export function hydrateUserTemplate(value: unknown): UserTemplate | null {
	if (!isRecord(value) || typeof value.id !== 'string' || !value.id.trim()) return null;
	const name = normalizeUserTemplateName(typeof value.name === 'string' ? value.name : '');
	if (!name) return null;
	if (!isRecord(value.document) || !Array.isArray(value.document.tracks)) return null;
	if (value.document.format !== 'viko-project') return null;
	const createdAt =
		typeof value.createdAt === 'number' && Number.isFinite(value.createdAt) ? value.createdAt : 0;
	return {
		id: value.id,
		name,
		document: value.document as unknown as ProjectDocument,
		createdAt
	};
}

export function sortUserTemplates(templates: readonly UserTemplate[]): UserTemplate[] {
	return [...templates].sort(
		(a, b) =>
			b.createdAt - a.createdAt || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
	);
}

export function sanitizeUserTemplates(value: unknown): UserTemplate[] {
	if (!Array.isArray(value)) return [];
	const seen = new Set<string>();
	const templates: UserTemplate[] = [];
	for (const entry of value) {
		const template = hydrateUserTemplate(entry);
		if (!template || seen.has(template.id)) continue;
		seen.add(template.id);
		templates.push(template);
		if (templates.length >= MAX_USER_TEMPLATES) break;
	}
	return sortUserTemplates(templates);
}

export function addUserTemplate(
	templates: readonly UserTemplate[],
	template: UserTemplate
): UserTemplate[] {
	return sortUserTemplates([
		template,
		...templates.filter((candidate) => candidate.id !== template.id)
	]).slice(0, MAX_USER_TEMPLATES);
}

export function removeUserTemplate(
	templates: readonly UserTemplate[],
	id: string
): UserTemplate[] {
	return templates.filter((template) => template.id !== id);
}

export function countUserTemplateClips(template: Pick<UserTemplate, 'document'>): number {
	let count = 0;
	for (const track of template.document.tracks ?? []) {
		count += track.clips?.length ?? 0;
	}
	return count;
}
