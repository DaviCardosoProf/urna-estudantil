import { homologation } from '../lib/server/environment';
import type { LayoutServerLoad } from './$types';
export const load: LayoutServerLoad = () => ({ homologation: homologation() });
