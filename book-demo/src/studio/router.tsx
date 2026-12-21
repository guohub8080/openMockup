/**
 * Type-safe Studio URL Search-Param Router powered by `@tanstack/react-router`.
 *
 * Syncs workspace mode (`preview | photo | blender`), Left Dock tab, Right Dock tab,
 * and active Productivity Modal into validated URL search params so browser Back/Forward
 * and deep-links work seamlessly WITHOUT ever unmounting the persistent WebGL `<canvas>`.
 */
import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { ResponsiveShellRouter } from '../components/ResponsiveShellRouter';
import { LeftPanelTab, RightPanelTab, StudioModalTab, StudioMode } from './studioStore';

export interface StudioSearchParams {
  mode: StudioMode;
  left: LeftPanelTab;
  right: RightPanelTab;
  modal?: StudioModalTab;
}

const VALID_MODES: StudioMode[] = ['preview', 'photo', 'blender'];
const VALID_LEFT: LeftPanelTab[] = ['shapes', 'tree', 'snapshots'];
const VALID_RIGHT: RightPanelTab[] = [
  'shape',
  'materials',
  'decals',
  'transform',
  'tools',
  'lighting',
  'shadow',
  'scene',
  'camera',
];
const VALID_MODAL: StudioModalTab[] = ['images', 'script', 'jobs', 'mcp'];

export function validateStudioSearch(search: Record<string, unknown>): StudioSearchParams {
  const rawMode = String(search.mode ?? 'preview') as StudioMode;
  const rawLeft = String(search.left ?? 'shapes') as LeftPanelTab;
  const rawRight = String(search.right ?? 'shape') as RightPanelTab;
  const rawModal = search.modal ? (String(search.modal) as StudioModalTab) : undefined;

  return {
    mode: VALID_MODES.includes(rawMode) ? rawMode : 'preview',
    left: VALID_LEFT.includes(rawLeft) ? rawLeft : 'shapes',
    right: VALID_RIGHT.includes(rawRight) ? rawRight : 'shape',
    modal: rawModal && VALID_MODAL.includes(rawModal) ? rawModal : undefined,
  };
}

const rootRoute = createRootRoute({
  validateSearch: validateStudioSearch,
  component: ResponsiveShellRouter,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
});

const routeTree = rootRoute.addChildren([indexRoute]);

// Hash history keeps Vite static hosting & dev reloads 100% immune to 404s while supporting full URL deep-links!
export const studioRouter = createRouter({
  routeTree,
  history: createHashHistory(),
  defaultPreload: 'intent',
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof studioRouter;
  }
}
