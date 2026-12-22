import { EXAMPLE_TRIP } from '../trip-url.ts';
import { ToolRequest } from './caller.ts';
import { shared } from './shared.ts';

const { from, to } = EXAMPLE_TRIP;

export async function planOneTrip(): Promise<void> {
  try {
    const callTool = await shared().unmeteredTools();
    await callTool(ToolRequest.parse({ tool: 'commute_advice', arguments: { from: { stop_code: from.code }, to: { stop_code: to.code } } }));
  } catch (error) {
    console.error('ottawamcp warm-up failed:', error);
  }
}
