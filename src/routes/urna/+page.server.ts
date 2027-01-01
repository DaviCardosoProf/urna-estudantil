import { demoAllowed } from '../../lib/server/rehearsal';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = ({ url }) => ({ local: demoAllowed(url) });
