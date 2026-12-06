import { demoBand, demoWatch } from './demo';
import type { WearableAdapter } from './types';

// Providers that are `ready` in the registry. A planned provider has no adapter on purpose.
const adapters: readonly WearableAdapter[] = [demoWatch, demoBand];

export function adapterFor(providerId: string): WearableAdapter | undefined {
	return adapters.find((adapter) => adapter.id === providerId);
}

export const adapterIds = adapters.map((adapter) => adapter.id);
