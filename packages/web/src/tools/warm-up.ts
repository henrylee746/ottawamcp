import { EXAMPLE_TRIP } from '../trip-url.ts';
import { ToolRequest } from './caller.ts';
import { sharedUnmeteredTools } from './shared.ts';

const { from, to } = EXAMPLE_TRIP;

/** Loads the timetable and the street map, which the first trip after a start would otherwise wait for. */
export async function planOneTrip(): Promise<void> {
  try {
    const callTool = await sharedUnmeteredTools();
    await callTool(ToolRequest.parse({ tool: 'commute_advice', arguments: { from: { stop_code: from.code }, to: { stop_code: to.code } } }));
  } catch (error) {
    console.error('ottawamcp warm-up failed:', error);
  }
}
