import { lazyPanel } from './lazyPanel';

export const ResetPanel = lazyPanel(() => import('./ResetPanel').then((m) => m.ResetPanel));
