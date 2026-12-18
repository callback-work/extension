import { extract } from '@/lib/extract';

/** Injected into the open tab when the popup opens (scripting.executeScript): its result is what the popup shows. */
export default defineUnlistedScript({ main: extract });
