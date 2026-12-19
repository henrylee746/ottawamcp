import { ToolError } from '../errors.ts';
import type { Schedule } from '../schedule/schedule.ts';

export function requireSchedule(schedule: Schedule | null): Schedule {
  if (schedule) return schedule;
  throw new ToolError(
    'NO_DATABASE',
    'The OC Transpo schedule database has not been built. A server started with npx downloads it on its first run, which takes about a minute, so retry then. In a checkout of the ottawamcp repository, run `bun run build:gtfs`.',
    'La base de données de l’horaire d’OC Transpo n’a pas été créée. Un serveur lancé avec npx la télécharge à son premier démarrage, ce qui prend environ une minute; réessayez alors. Dans une copie du dépôt ottawamcp, lancez `bun run build:gtfs`.',
  );
}
