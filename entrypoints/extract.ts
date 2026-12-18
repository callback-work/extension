import { extract } from '@/lib/extract';
import { isResponsesPage, responsesOn } from '@/lib/responses';
import { isResumePage, readResume } from '@/lib/resume';
import type { Extracted } from '@/lib/types';

/** Injected into the open tab when the popup opens (scripting.executeScript): its result is what the popup shows. */
export default defineUnlistedScript({ main: read });

async function read(): Promise<Extracted> {
  const found = await extract();
  const url = new URL(location.href);
  if (found.kind === 'none' && found.board && isResumePage(found.board, url)) {
    return { ...found, resume: readResume(document) };
  }
  if (found.kind === 'none' && found.board && isResponsesPage(url)) {
    return { ...found, responses: responsesOn(found.board, document) };
  }
  return found;
}
