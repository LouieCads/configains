import { describe, expect, it } from 'vitest';
import { syncDue } from './schedule';

const now = new Date('2026-11-10T15:00:00Z');

describe('syncDue', () => {
	it('is due the first time', () => {
		expect(syncDue({ last_attempt_at: null }, now, false)).toBe(true);
	});
	it('waits 15 minutes between automatic syncs and 30 seconds between manual ones', () => {
		const tenMinutes = '2026-11-10T14:50:00Z';
		const twentyMinutes = '2026-11-10T14:40:00Z';
		const tenSeconds = '2026-11-10T14:59:50Z';
		expect(syncDue({ last_attempt_at: tenMinutes }, now, false)).toBe(false);
		expect(syncDue({ last_attempt_at: twentyMinutes }, now, false)).toBe(true);
		expect(syncDue({ last_attempt_at: tenMinutes }, now, true)).toBe(true);
		expect(syncDue({ last_attempt_at: tenSeconds }, now, true)).toBe(false);
	});
	it('treats an unreadable time as due', () => {
		expect(syncDue({ last_attempt_at: 'garbage' }, now, false)).toBe(true);
	});
});
