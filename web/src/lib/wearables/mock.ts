// Repeatable made-up wearable data, so the integration and its screens can be built and tested
// without a physical device. The same seed and date always give the same figures, so a re-sync of
// past days never changes them; only "today" moves, as steps build up through the day.
import { daysBetween, shiftDays } from '$lib/coaching/progress';
import type { DailyMetrics } from './types';

/** 32-bit FNV-1a hash of a string. */
function hash(text: string): number {
	let value = 0x811c9dc5;
	for (let index = 0; index < text.length; index++) {
		value ^= text.charCodeAt(index);
		value = Math.imul(value, 0x01000193);
	}
	return value >>> 0;
}

/** A small seeded generator: the same seed always produces the same sequence in [0, 1). */
function generator(seed: number) {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * One day of sample data for the person identified by `seed`.
 * `progress` is how much of the day's steps have happened so far (1 for a finished day).
 * Some days leave a figure out, as a real device does when it was not worn or not charged.
 */
export function mockDay(seed: string, date: string, progress = 1): DailyMetrics {
	const person = generator(hash(seed));
	const baseSteps = 7500 + person() * 4000;
	const restingHeartRate = 58 + person() * 10;
	const phase = person() * Math.PI * 2;

	const rng = generator(hash(`${seed}|${date}`));
	const dayIndex = daysBetween('2026-01-01', date);
	const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
	const weekend = weekday === 0 || weekday === 6;
	// Slow waves over weeks, so the charts have a trend to show rather than pure noise.
	const wave = 1 + 0.14 * Math.sin(dayIndex / 17 + phase) + 0.07 * Math.sin(dayIndex / 5.5);

	const notWorn = rng() < 0.03;
	const noSleep = rng() < 0.05;
	const noHeartRate = rng() < 0.06;

	const fullSteps = clamp(
		baseSteps * (weekend ? 0.85 : 1) * wave * (0.7 + rng() * 0.6),
		1500,
		24000
	);
	const sleepMinutes = clamp(
		420 + (weekend ? 30 : 0) + (rng() + rng() + rng() - 1.5) * 70 + 10 * Math.sin(dayIndex / 9),
		270,
		600
	);
	const sleepScore = clamp(
		50 + (Math.min(sleepMinutes, 480) / 480) * 35 + (rng() - 0.5) * 14,
		40,
		98
	);
	const heartRate = clamp(
		restingHeartRate + 4 + (fullSteps - 8000) / 2500 + (rng() - 0.5) * 4,
		52,
		95
	);

	if (notWorn)
		return { date, steps: null, sleep_minutes: null, sleep_score: null, avg_heart_rate: null };
	return {
		date,
		steps: Math.round(fullSteps * clamp(progress, 0, 1)),
		sleep_minutes: noSleep ? null : Math.round(sleepMinutes),
		sleep_score: noSleep ? null : Math.round(sleepScore),
		avg_heart_rate: noHeartRate ? null : Math.round(heartRate)
	};
}

/** Share of today's steps taken by this time: nothing before 6am, all of it by 10pm. */
export function dayProgress(now: Date): number {
	const hours = now.getUTCHours() + now.getUTCMinutes() / 60;
	return clamp((hours - 6) / 16, 0.05, 1);
}

/** Sample days from `from` to `to` inclusive, never past today. Days a device skipped are left out. */
export function mockRange(
	seed: string,
	from: string,
	to: string,
	now = new Date()
): DailyMetrics[] {
	const today = now.toISOString().slice(0, 10);
	const last = to < today ? to : today;
	const days: DailyMetrics[] = [];
	for (let date = from; date <= last; date = shiftDays(date, 1)) {
		const day = mockDay(seed, date, date === today ? dayProgress(now) : 1);
		if (day.steps !== null || day.sleep_minutes !== null || day.avg_heart_rate !== null)
			days.push(day);
	}
	return days;
}
