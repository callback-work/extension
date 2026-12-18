import { extract } from '@/lib/extract';
import { isResponsesPage, responsesOn } from '@/lib/responses';
import type { Extracted } from '@/lib/types';

/** Injected into the open tab when the popup opens (scripting.executeScript): its result is what the popup shows. */
export default defineUnlistedScript({ main: read });

async function read(): Promise<Extracted> {
  const found = await extract();
  if (found.kind === 'none' && found.board && isResponsesPage(new URL(location.href))) {
    return { ...found, responses: responsesOn(found.board, document) };
  }
  return found;
}
