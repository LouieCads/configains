// Small text helpers for the wearable screens. Pure, so they are easy to test.

/** 432 becomes "7 h 12 min", 480 "8 h", 45 "45 min". */
export function formatDuration(minutes: number): string {
	const total = Math.round(minutes);
	const hours = Math.floor(total / 60);
	const rest = total % 60;
	if (hours === 0) return `${rest} min`;
	return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** Minutes as hours to one decimal, for charts. */
export function toHours(minutes: number): number {
	return Math.round((minutes / 60) * 10) / 10;
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function formatAgo(iso: string | null, now = new Date()): string {
	const then = iso ? Date.parse(iso) : NaN;
	if (Number.isNaN(then)) return 'never';
	const seconds = Math.max(0, Math.round((now.getTime() - then) / 1000));
	if (seconds < 60) return 'just now';
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return `${minutes} min ago`;
	const hours = Math.round(minutes / 60);
	if (hours < 24) return `${hours} h ago`;
	const days = Math.round(hours / 24);
	return `${days} day${days === 1 ? '' : 's'} ago`;
}

/** "Trending up over the last 8 weeks", or null when there is not enough data to say. */
export function trendSentence(
	direction: 'up' | 'down' | 'steady' | null,
	granularity: 'day' | 'week' | 'month',
	count: number
): string | null {
	if (direction === null) return null;
	const span = `the last ${count} ${granularity}s`;
	if (direction === 'steady') return `Holding steady over ${span}.`;
	return `Trending ${direction} over ${span}.`;
}

/** "+25 min", "−1 h 5 min", "0 min": a signed length of time with a real minus sign. */
export function signedDuration(minutes: number): string {
	if (minutes === 0) return '0 min';
	return `${minutes > 0 ? '+' : '−'}${formatDuration(Math.abs(minutes))}`;
}
