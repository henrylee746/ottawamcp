import 'react';

declare module 'react' {
  interface CSSProperties {
    /** The colour of the line beside a ride in the itinerary. */
    '--route'?: string;
  }
}
