import { createMockServices } from '../adapters/mock/createMockServices';
import { createLiveHubRepository } from '../adapters/hub/liveHubRepository';
export function createServices(mode = import.meta.env.VITE_DATA_MODE || 'mock') {
  if (mode !== 'mock') throw new Error(`Data adapter "${mode}" is not installed. Phase 1 supports mock only.`);
  const services = createMockServices();
  const hubMode = import.meta.env.VITE_HUB_MODE || 'mock';
  if (hubMode === 'mock') return services;
  if (hubMode !== 'live') throw new Error(`Unknown Hub mode: ${hubMode}`);
  return { ...services, hubMode: 'live' as const, hub: createLiveHubRepository() };
}
