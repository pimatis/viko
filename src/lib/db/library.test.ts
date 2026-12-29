/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { StorageLike } from '$lib/editor/media-devices';
import type { ProjectDocument } from './types';
import {
	ACTIVE_LIBRARY_PROJECT_KEY,
	createLibraryProject,
	duplicateLibraryProject,
	normalizeProjectName,
	readActiveLibraryProjectId,
	renameLibraryProject,
	sortLibraryProjects,
	summarizeProjectDocument,
	uniqueProjectName,
	updateLibraryProject,
	writeActiveLibraryProjectId,
	MAX_PROJECT_NAME_LENGTH,
	type LibraryProject
} from './library';

function document(name: string, clips: { startTime: number; duration: number }[]): ProjectDocument {
	return {
		format: 'viko-project',
		version: 1,
		name,
		tracks: clips.length
			? [
					{
						id: 'track-1',
						name: 'Video',
						type: 'video',
						color: 'blue',
						clips: clips.map((clip, index) => ({
							id: `clip-${index}`,
							name: `Clip ${index}`,
							startTime: clip.startTime,
							duration: clip.duration
						}))
					}
				]
			: [],
		mediaAssets: [],
		mediaFolders: [],
		markers: [],
		aspectRatio: { width: 16, height: 9 },
		aspectRatioMode: '16:9',
		frameRate: 30,
		updatedAt: 1
	} as unknown as ProjectDocument;
}

function entry(id: string, name: string, updatedAt: number): LibraryProject {
	return createLibraryProject({ id, name, document: document(name, []), now: updatedAt });
}

function memoryStorage(): StorageLike & { values: Map<string, string> } {
	const values = new Map<string, string>();
	return {
		values,
		getItem: (key) => values.get(key) ?? null,
		setItem: (key, value) => void values.set(key, value),
		removeItem: (key) => void values.delete(key)
	};
}

describe('project library summaries', () => {
	test('counts every clip across tracks and measures the latest clip end', () => {
		const summary = summarizeProjectDocument({
			tracks: [
				{
					id: 'v1',
					clips: [
						{ startTime: 0, duration: 4 },
						{ startTime: 10, duration: 2.5 }
					]
				},
				{ id: 'a1', clips: [{ startTime: 3, duration: 5 }] }
			]
		} as unknown as ProjectDocument);
		expect(summary).toEqual({ clipCount: 3, duration: 12.5 });
	});

	test('returns zeroes for an empty timeline', () => {
		expect(summarizeProjectDocument({ tracks: [] } as unknown as ProjectDocument)).toEqual({
			clipCount: 0,
			duration: 0
		});
	});
});

describe('project names', () => {
	test('normalizes whitespace, empty names and length', () => {
		expect(normalizeProjectName('  My   Project  ')).toBe('My Project');
		expect(normalizeProjectName('   ', 'Fallback')).toBe('Fallback');
		expect(normalizeProjectName(null, 'Fallback')).toBe('Fallback');
		expect(normalizeProjectName('x'.repeat(200)).length).toBe(MAX_PROJECT_NAME_LENGTH);
	});

	test('keeps a free name and suffixes collisions', () => {
		expect(uniqueProjectName('Proje', ['Başka'])).toBe('Proje');
		expect(uniqueProjectName('Proje', ['Proje'])).toBe('Proje 2');
		expect(uniqueProjectName('Proje', ['Proje', 'Proje 2'])).toBe('Proje 3');
		// Case-insensitive collision, and an already numbered copy advances instead of stacking.
		expect(uniqueProjectName('proje', ['PROJE'])).toBe('proje 2');
		expect(uniqueProjectName('Proje 2', ['Proje 2', 'Proje 3'])).toBe('Proje 4');
	});

	test('never produces an overlong or looping candidate', () => {
		const base = 'a'.repeat(MAX_PROJECT_NAME_LENGTH);
		const candidate = uniqueProjectName(base, [base]);
		expect(candidate.length).toBeLessThanOrEqual(MAX_PROJECT_NAME_LENGTH);
		expect(candidate).not.toBe(base);
	});
});

describe('project library collection', () => {
	test('sorts by most recent update without mutating the input', () => {
		const projects = [entry('a', 'Alpha', 100), entry('b', 'Beta', 300), entry('c', 'Gamma', 200)];
		expect(sortLibraryProjects(projects).map((project) => project.id)).toEqual(['b', 'c', 'a']);
		expect(projects.map((project) => project.id)).toEqual(['a', 'b', 'c']);
	});

	test('creates, updates, duplicates and renames snapshots with summaries', () => {
		const original = createLibraryProject({
			id: 'one',
			name: '  Proje  ',
			document: document('Proje', [{ startTime: 0, duration: 3 }]),
			now: 1000
		});
		expect(original.name).toBe('Proje');
		expect(original.summary).toEqual({ clipCount: 1, duration: 3 });
		expect(original.document.name).toBe('Proje');
		expect(original.document.updatedAt).toBe(1000);

		const updated = updateLibraryProject(
			original,
			document('Proje', [
				{ startTime: 0, duration: 3 },
				{ startTime: 4, duration: 1 }
			]),
			2000
		);
		expect(updated.id).toBe('one');
		expect(updated.createdAt).toBe(1000);
		expect(updated.updatedAt).toBe(2000);
		expect(updated.summary).toEqual({ clipCount: 2, duration: 5 });
		expect(original.summary).toEqual({ clipCount: 1, duration: 3 });

		const duplicate = duplicateLibraryProject(original, ['Proje'], 3000, 'two');
		expect(duplicate.id).toBe('two');
		expect(duplicate.name).toBe('Proje 2');
		expect(duplicate.document.name).toBe('Proje 2');
		expect(duplicate.createdAt).toBe(3000);
		expect(duplicate.summary).toEqual(original.summary);
		expect(original.name).toBe('Proje');

		const renamed = renameLibraryProject(duplicate, '  Yeni   Ad  ', 4000);
		expect(renamed.id).toBe('two');
		expect(renamed.name).toBe('Yeni Ad');
		expect(renamed.document.name).toBe('Yeni Ad');
		expect(renamed.createdAt).toBe(3000);
		expect(renamed.updatedAt).toBe(4000);
		expect(duplicate.name).toBe('Proje 2');
	});
});

describe('active project id storage', () => {
	test('stores and clears the active id', () => {
		const storage = memoryStorage();
		expect(readActiveLibraryProjectId(storage)).toBeNull();
		writeActiveLibraryProjectId(storage, 'project-1');
		expect(storage.values.get(ACTIVE_LIBRARY_PROJECT_KEY)).toBe('project-1');
		expect(readActiveLibraryProjectId(storage)).toBe('project-1');
		writeActiveLibraryProjectId(storage, null);
		expect(readActiveLibraryProjectId(storage)).toBeNull();
	});

	test('tolerates missing and throwing storage', () => {
		expect(readActiveLibraryProjectId(null)).toBeNull();
		expect(() => writeActiveLibraryProjectId(undefined, 'x')).not.toThrow();
		const broken: StorageLike = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('blocked');
			},
			removeItem: () => {
				throw new Error('blocked');
			}
		};
		expect(readActiveLibraryProjectId(broken)).toBeNull();
		expect(() => writeActiveLibraryProjectId(broken, 'x')).not.toThrow();
		expect(() => writeActiveLibraryProjectId(broken, null)).not.toThrow();
	});
});
