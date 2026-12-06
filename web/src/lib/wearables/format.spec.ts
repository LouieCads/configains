import { describe, expect, it } from 'vitest';
import { formatAgo, formatDuration, signedDuration, toHours, trendSentence } from './format';

describe('formatDuration', () => {
	it('writes hours and minutes', () => {
		expect(formatDuration(432)).toBe('7 h 12 min');
		expect(formatDuration(480)).toBe('8 h');
		expect(formatDuration(45)).toBe('45 min');
	});
});

describe('toHours', () => {
	it('rounds to one decimal', () => {
		expect(toHours(432)).toBe(7.2);
		expect(toHours(450)).toBe(7.5);
	});
});

describe('formatAgo', () => {
	const now = new Date('2026-11-10T12:00:00Z');
	it('uses the most natural unit', () => {
		expect(formatAgo('2026-11-10T11:59:40Z', now)).toBe('just now');
		expect(formatAgo('2026-11-10T11:55:00Z', now)).toBe('5 min ago');
		expect(formatAgo('2026-11-10T09:00:00Z', now)).toBe('3 h ago');
		expect(formatAgo('2026-11-08T12:00:00Z', now)).toBe('2 days ago');
		expect(formatAgo('2026-11-09T12:00:00Z', now)).toBe('1 day ago');
	});
	it('says never without a time', () => {
		expect(formatAgo(null, now)).toBe('never');
		expect(formatAgo('not a date', now)).toBe('never');
	});
});

describe('trendSentence', () => {
	it('words each direction for the span shown', () => {
		expect(trendSentence('up', 'week', 8)).toBe('Trending up over the last 8 weeks.');
		expect(trendSentence('down', 'month', 6)).toBe('Trending down over the last 6 months.');
		expect(trendSentence('steady', 'day', 14)).toBe('Holding steady over the last 14 days.');
	});
	it('says nothing without a trend', () => {
		expect(trendSentence(null, 'week', 8)).toBeNull();
	});
});

describe('signedDuration', () => {
	it('keeps the sign and uses hours and minutes', () => {
		expect(signedDuration(25)).toBe('+25 min');
		expect(signedDuration(-65)).toBe('−1 h 5 min');
		expect(signedDuration(0)).toBe('0 min');
	});
});
