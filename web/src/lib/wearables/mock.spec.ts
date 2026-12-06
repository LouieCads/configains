import { describe, expect, it } from 'vitest';
import { dayFields } from './types';
import { dayProgress, mockDay, mockRange } from './mock';
import { normalizeDay } from './normalize';

describe('mockDay', () => {
	it('gives the same figures for the same seed and date', () => {
		expect(mockDay('client-a', '2026-11-10')).toEqual(mockDay('client-a', '2026-11-10'));
	});
	it('gives different people different figures', () => {
		const a = mockRange('client-a', '2026-10-01', '2026-10-31', new Date('2026-11-01T12:00:00Z'));
		const b = mockRange('client-b', '2026-10-01', '2026-10-31', new Date('2026-11-01T12:00:00Z'));
		expect(a).not.toEqual(b);
	});
	it('stays within believable ranges over a long run', () => {
		const days = mockRange(
			'client-a',
			'2026-01-01',
			'2026-12-01',
			new Date('2026-12-02T00:00:00Z')
		);
		expect(days.length).toBeGreaterThan(300);
		for (const day of days) expect(normalizeDay(day)).toEqual(day);
	});
	it('leaves some figures out, as a real device sometimes does', () => {
		const days = mockRange(
			'client-a',
			'2026-01-01',
			'2026-12-01',
			new Date('2026-12-02T00:00:00Z')
		);
		// A day the device was not worn at all is left out, so steps are always there on a day that exists.
		for (const field of dayFields.filter((name) => name !== 'steps'))
			expect(days.some((day) => day[field] === null)).toBe(true);
		expect(days.every((day) => day.steps !== null)).toBe(true);
		expect(days.length).toBeLessThan(335);
	});
	it('scales steps by how much of the day has passed', () => {
		const full = mockDay('client-a', '2026-11-10', 1).steps;
		const half = mockDay('client-a', '2026-11-10', 0.5).steps;
		if (full === null || half === null) throw new Error('expected a worn day');
		expect(half).toBeLessThan(full);
		expect(half).toBeGreaterThan(0);
	});
});

describe('mockRange', () => {
	const now = new Date('2026-11-10T14:00:00Z');
	it('never returns a future day, and grows only today', () => {
		const days = mockRange('client-a', '2026-11-05', '2026-11-20', now);
		expect(days.every((day) => day.date <= '2026-11-10')).toBe(true);
		const later = mockRange(
			'client-a',
			'2026-11-05',
			'2026-11-10',
			new Date('2026-11-10T21:00:00Z')
		);
		const past = (list: typeof days) => list.filter((day) => day.date < '2026-11-10');
		expect(past(days)).toEqual(past(later));
		const stepsToday = (list: typeof days) => list.find((day) => day.date === '2026-11-10')?.steps;
		expect(stepsToday(later)).toBeGreaterThan(stepsToday(days) ?? 0);
	});
});

describe('dayProgress', () => {
	it('runs from a small share in the early morning to all of it at night', () => {
		expect(dayProgress(new Date('2026-11-10T03:00:00Z'))).toBe(0.05);
		expect(dayProgress(new Date('2026-11-10T14:00:00Z'))).toBe(0.5);
		expect(dayProgress(new Date('2026-11-10T23:30:00Z'))).toBe(1);
	});
});
