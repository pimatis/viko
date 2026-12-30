/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { ProjectDocument } from '$lib/db/types';
import {
	MAX_USER_TEMPLATE_NAME_LENGTH,
	MAX_USER_TEMPLATES,
	addUserTemplate,
	countUserTemplateClips,
	createUserTemplate,
	hydrateUserTemplate,
	normalizeUserTemplateName,
	removeUserTemplate,
	sanitizeUserTemplates,
	sortUserTemplates,
	uniqueUserTemplateName,
	type UserTemplate
} from './user-templates';

function document(name = 'Current project'): ProjectDocument {
	return {
		format: 'viko-project',
		version: 1,
		name,
		tracks: [
			{
				id: 'track-1',
				name: 'Video',
				type: 'video',
				color: 'blue',
				clips: [
					{
						id: 'clip-1',
						name: 'Clip 1',
						startTime: 0,
						duration: 2,
						assetId: 'asset-1'
					},
					{
						id: 'clip-2',
						name: 'Clip 2',
						startTime: 2,
						duration: 3
					}
				],
				muted: false,
				locked: false,
				volume: 1,
				pan: 0
			}
		],
		mediaAssets: [],
		mediaFolders: [],
		markers: [],
		aspectRatio: { width: 16, height: 9 },
		aspectRatioMode: '16:9',
		frameRate: 30,
		updatedAt: 1
	} as ProjectDocument;
}

function template(id: string, name: string, createdAt: number): UserTemplate {
	return { id, name, document: document(name), createdAt };
}

describe('user template names', () => {
	test('collapses whitespace, trims and truncates to the limit', () => {
		expect(normalizeUserTemplateName('  My   Intro \n template ')).toBe('My Intro template');
		expect(normalizeUserTemplateName('   ')).toBe('');
		expect(normalizeUserTemplateName(null)).toBe('');
		expect(normalizeUserTemplateName('  ', 'Fallback')).toBe('Fallback');
		const long = 'a'.repeat(MAX_USER_TEMPLATE_NAME_LENGTH + 20);
		expect(normalizeUserTemplateName(long)).toHaveLength(MAX_USER_TEMPLATE_NAME_LENGTH);
	});

	test('unique names are case-insensitive and strip trailing space after truncation', () => {
		expect(uniqueUserTemplateName('Intro', ['intro'])).toBe('Intro 2');
		expect(uniqueUserTemplateName('Intro 2', ['Intro', 'Intro 2'])).toBe('Intro 3');
		expect(uniqueUserTemplateName('Intro', ['Other'])).toBe('Intro');
		expect(uniqueUserTemplateName('   ', ['Intro'])).toBe('');

		const long = 'b'.repeat(MAX_USER_TEMPLATE_NAME_LENGTH);
		const next = uniqueUserTemplateName(long, [long]);
		expect(next).toBe(`${'b'.repeat(MAX_USER_TEMPLATE_NAME_LENGTH - 2)} 2`);
		expect(next.length).toBeLessThanOrEqual(MAX_USER_TEMPLATE_NAME_LENGTH);
	});
});

describe('creating user templates', () => {
	test('rejects a blank name', () => {
		expect(
			createUserTemplate({ id: 't1', name: '   ', document: document(), now: 100 })
		).toBeNull();
	});

	test('uses a unique name and stamps it on the template document', () => {
		const created = createUserTemplate({
			id: 't1',
			name: 'My setup',
			document: document('Working copy'),
			now: 1234,
			existingNames: ['my setup']
		});
		expect(created).not.toBeNull();
		expect(created?.name).toBe('My setup 2');
		expect(created?.createdAt).toBe(1234);
		expect(created?.document.name).toBe('My setup 2');
		expect(created?.document.updatedAt).toBe(1234);
		expect(created?.document.tracks).toHaveLength(1);
	});
});

describe('stored user templates', () => {
	test('hydration keeps valid entries and rejects malformed ones', () => {
		expect(hydrateUserTemplate(template('t1', 'Intro', 5))?.name).toBe('Intro');
		expect(hydrateUserTemplate({ ...template('t1', 'Intro', 5), createdAt: Number.NaN })).toEqual({
			...template('t1', 'Intro', 5),
			createdAt: 0
		});
		expect(hydrateUserTemplate(null)).toBeNull();
		expect(hydrateUserTemplate({ id: '', name: 'Intro', document: document() })).toBeNull();
		expect(hydrateUserTemplate({ id: 'x', name: '  ', document: document() })).toBeNull();
		expect(hydrateUserTemplate({ id: 'x', name: 'Intro', document: {} })).toBeNull();
		expect(
			hydrateUserTemplate({
				id: 'x',
				name: 'Intro',
				document: { ...document(), format: 'other' }
			})
		).toBeNull();
	});

	test('sanitize drops duplicates, sorts newest first and caps the list', () => {
		const valid = [template('a', 'Alpha', 10), template('b', 'Beta', 30), template('c', 'Gamma', 20)];
		expect(sanitizeUserTemplates([valid[0], null, valid[1], { ...valid[2], id: 'a' }, valid[2]]).map(
			(entry) => entry.id
		)).toEqual(['b', 'c', 'a']);
		expect(sanitizeUserTemplates('not an array')).toEqual([]);
		expect(sanitizeUserTemplates(null)).toEqual([]);

		const many = Array.from({ length: MAX_USER_TEMPLATES + 5 }, (_, index) =>
			template(`t${index}`, `Template ${index}`, index)
		);
		const capped = sanitizeUserTemplates(many);
		expect(capped).toHaveLength(MAX_USER_TEMPLATES);
		expect(capped[0].id).toBe(`t${MAX_USER_TEMPLATES - 1}`);
		expect(capped.some((entry) => entry.id === `t${MAX_USER_TEMPLATES}`)).toBe(false);
	});

	test('add replaces the same id and remove drops only the requested template', () => {
		const existing = [template('a', 'Alpha', 10), template('b', 'Beta', 20)];
		const added = addUserTemplate(existing, template('a', 'Alpha updated', 30));
		expect(added.map((entry) => entry.name)).toEqual(['Alpha updated', 'Beta']);
		expect(removeUserTemplate(added, 'a').map((entry) => entry.id)).toEqual(['b']);
		expect(removeUserTemplate(added, 'missing')).toHaveLength(2);
	});

	test('sorting uses newest first and name as tie-breaker', () => {
		const sorted = sortUserTemplates([
			template('b', 'Beta', 10),
			template('a', 'Alpha', 10),
			template('c', 'Gamma', 20)
		]);
		expect(sorted.map((entry) => entry.id)).toEqual(['c', 'a', 'b']);
	});

	test('counts clips across all tracks', () => {
		expect(countUserTemplateClips({ document: document() })).toBe(2);
		const empty = document();
		empty.tracks = [];
		expect(countUserTemplateClips({ document: empty })).toBe(0);
	});
});
