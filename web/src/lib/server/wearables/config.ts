import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { sampleDevicesEnabled } from '$lib/wearables/providers';

/** Whether sample devices are on: always in development, on a deployed site only with WEARABLES_SAMPLE=true. */
export function sampleEnabled(): boolean {
	return sampleDevicesEnabled(dev, env.WEARABLES_SAMPLE);
}
