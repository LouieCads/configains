import { describe, expect, it } from 'vitest';
import { availabilityMessage, metricAvailability } from './availability';
import type { DailyMetrics } from './types';

const empty: DailyMetrics[] = [];
const withSteps: DailyMetrics[] = [
	{ date: '2026-11-10', steps: 5000, sleep_minutes: null, sleep_score: null, avg_heart_rate: null }
];
const all = ['steps', 'sleep', 'heart_rate'] as const;

describe('metricAvailability', () => {
	it('is ok when there is data', () => {
		expect(metricAvailability('steps', { connections: [], days: withSteps })).toEqual({
			status: 'ok'
		});
	});

	it('says no device when nothing is connected', () => {
		expect(metricAvailability('steps', { connections: [], days: empty })).toEqual({
			status: 'no_device'
		});
	});

	it('names the devices that never report a metric', () => {
		expect(
			metricAvailability('heart_rate', {
				connections: [{ provider: 'demo_band', permissions: all }],
				days: withSteps
			})
		).toEqual({ status: 'not_provided', providers: ['Demo band'] });
	});

	it('notices when the client turned a metric off', () => {
		expect(
			metricAvailability('sleep', {
				connections: [{ provider: 'demo_watch', permissions: ['steps'] }],
				days: withSteps
			})
		).toEqual({ status: 'not_shared' });
	});

	it('waits when a device could report it but nothing has arrived', () => {
		expect(
			metricAvailability('heart_rate', {
				connections: [{ provider: 'demo_watch', permissions: all }],
				days: withSteps
			})
		).toEqual({ status: 'waiting' });
	});

	it('is satisfied by any one capable device that is sharing', () => {
		expect(
			metricAvailability('heart_rate', {
				connections: [
					{ provider: 'demo_watch', permissions: ['steps'] },
					{ provider: 'demo_band', permissions: all }
				],
				days: withSteps
			}).status
		).toBe('not_shared');
	});
});

describe('availabilityMessage', () => {
	it('has no message when there is data', () => {
		expect(availabilityMessage('steps', { status: 'ok' })).toBeNull();
	});
	it('words each reason for the client', () => {
		expect(availabilityMessage('heart_rate', { status: 'no_device' })).toMatch(/Connect a device/);
		expect(
			availabilityMessage('heart_rate', { status: 'not_provided', providers: ['Demo band'] })
		).toBe("Demo band doesn't report heart rate.");
		expect(
			availabilityMessage('heart_rate', { status: 'not_provided', providers: ['A', 'B'] })
		).toBe("A and B don't report heart rate.");
		expect(availabilityMessage('sleep', { status: 'not_shared' })).toMatch(/not sharing sleep/);
		expect(availabilityMessage('sleep', { status: 'waiting' })).toBe('No sleep readings yet.');
	});
	it('speaks to the coach as a fact, not an instruction', () => {
		expect(availabilityMessage('sleep', { status: 'no_device' }, 'coach')).toBe(
			'No device connected.'
		);
		expect(availabilityMessage('sleep', { status: 'not_shared' }, 'coach')).toBe(
			'The client is not sharing sleep.'
		);
		expect(availabilityMessage('sleep', { status: 'waiting' }, 'coach')).toBe(
			'No sleep readings yet.'
		);
	});
});
