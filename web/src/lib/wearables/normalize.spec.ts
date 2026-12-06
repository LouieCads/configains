import { describe, expect, it } from 'vitest';
import { cleanFigure, isValidDate, normalizeDay, restrictDay } from './normalize';

describe('isValidDate', () => {
	it('accepts real calendar dates only', () => {
		expect(isValidDate('2026-11-10')).toBe(true);
		expect(isValidDate('2026-02-31')).toBe(false);
		expect(isValidDate('10/11/2026')).toBe(false);
		expect(isValidDate(20261110)).toBe(false);
	});
});

describe('cleanFigure', () => {
	it('rounds to a whole number', () => {
		expect(cleanFigure('steps', 8123.6)).toBe(8124);
		expect(cleanFigure('avg_heart_rate', '61.2')).toBe(61);
	});
	it('treats missing and unreadable values as not available, never as zero', () => {
		for (const value of [null, undefined, '', 'abc', NaN, Infinity])
			expect(cleanFigure('steps', value)).toBeNull();
	});
	it('drops readings outside what a person can produce', () => {
		expect(cleanFigure('steps', -1)).toBeNull();
		expect(cleanFigure('steps', 250_000)).toBeNull();
		expect(cleanFigure('avg_heart_rate', 12)).toBeNull();
		expect(cleanFigure('sleep_score', 101)).toBeNull();
		expect(cleanFigure('sleep_minutes', 0)).toBeNull();
	});
	it('keeps a real zero step count', () => {
		expect(cleanFigure('steps', 0)).toBe(0);
	});
});

describe('normalizeDay', () => {
	it('keeps good figures and nulls the bad ones instead of failing the day', () => {
		expect(
			normalizeDay({ date: '2026-11-10', steps: 9000, sleep_minutes: 5000, avg_heart_rate: 64 })
		).toEqual({
			date: '2026-11-10',
			steps: 9000,
			sleep_minutes: null,
			sleep_score: null,
			avg_heart_rate: 64
		});
	});
	it('drops a day with a bad date or nothing in it', () => {
		expect(normalizeDay({ date: 'yesterday', steps: 100 })).toBeNull();
		expect(normalizeDay({ date: '2026-11-10' })).toBeNull();
		expect(normalizeDay({ date: '2026-11-10', steps: 999_999 })).toBeNull();
	});
});

describe('restrictDay', () => {
	const day = {
		date: '2026-11-10',
		steps: 9000,
		sleep_minutes: 430,
		sleep_score: 82,
		avg_heart_rate: 64
	};
	it('removes figures the provider does not report', () => {
		expect(
			restrictDay(day, {
				provides: ['steps', 'sleep_minutes'],
				permissions: ['steps', 'sleep', 'heart_rate']
			})
		).toEqual({ ...day, sleep_score: null, avg_heart_rate: null });
	});
	it('removes a whole metric the client did not share, including the sleep score', () => {
		expect(
			restrictDay(day, {
				provides: ['steps', 'sleep_minutes', 'sleep_score', 'avg_heart_rate'],
				permissions: ['steps']
			})
		).toEqual({ ...day, sleep_minutes: null, sleep_score: null, avg_heart_rate: null });
	});
	it('returns null when nothing is left to store', () => {
		expect(restrictDay(day, { provides: ['steps'], permissions: ['sleep'] })).toBeNull();
		expect(restrictDay(day, { provides: [], permissions: ['steps'] })).toBeNull();
	});
});
