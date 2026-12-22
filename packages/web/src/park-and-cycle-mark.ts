/** The bicycle of the Park and Cycle marker, as an SVG path in a square of this size. The map and the page draw the same one. */
export const CYCLE_MARK_SIZE = 24;
export const BICYCLE_PATH =
  'M4.6 14.4a3 3 0 1 0 6 0a3 3 0 1 0-6 0M13.4 14.4a3 3 0 1 0 6 0a3 3 0 1 0-6 0M7.6 14.4h3.8l3.2-4.8h-4.8zM9.8 9.6l1.6 4.8M16.4 14.4l-2.2-6.6h1.8M9.8 9.6l-.5-1.6M8.2 8h2.4';

export function paintCycleMark(draw: CanvasRenderingContext2D, colours: { fill: string; edge: string; bicycle: string }) {
  const middle = CYCLE_MARK_SIZE / 2;
  draw.beginPath();
  draw.arc(middle, middle, middle - 2, 0, 2 * Math.PI);
  draw.fillStyle = colours.fill;
  draw.fill();
  draw.strokeStyle = colours.edge;
  draw.lineWidth = 2;
  draw.stroke();
  draw.strokeStyle = colours.bicycle;
  draw.lineWidth = 1.4;
  draw.lineCap = 'round';
  draw.lineJoin = 'round';
  draw.stroke(new Path2D(BICYCLE_PATH));
}
