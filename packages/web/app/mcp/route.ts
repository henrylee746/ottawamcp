import { sharedMcp } from '../../src/tools/shared.ts';

const serve = (request: Request) => sharedMcp().fetch(request);

export { serve as DELETE, serve as GET, serve as POST };
