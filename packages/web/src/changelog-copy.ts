import type { Language } from './language.ts';

export type ChangelogCopy = {
  title: string;
  description: string;
  navLabel: string;
  backToGuide: string;
  otherLanguage: string;
  intro: string;
  /** Names for the commit types. A type without one is shown as it is written. */
  type: Record<string, string>;
  breaking: string;
  empty: string;
};

export const CHANGELOG_COPY: Record<Language, ChangelogCopy> = {
  en: {
    title: 'Changelog',
    description: 'Every change to the Ottawa trip planner and the ottawamcp server, newest first.',
    navLabel: 'Page navigation',
    backToGuide: 'Connect Claude or other AI tools',
    otherLanguage: 'Français',
    intro: 'What changed for riders and for people connecting AI tools, newest first. Open an entry to see the commit message and pull request.',
    type: { feat: 'New', fix: 'Fix', perf: 'Faster', docs: 'Docs', test: 'Tests', ci: 'Automation', chore: 'Upkeep', refactor: 'Cleanup' },
    breaking: 'Breaking',
    empty: 'This copy of the site was built without its commit history. Run “bun run changelog” in packages/web to add it.',
  },
  fr: {
    title: 'Journal des modifications',
    description: 'Toutes les modifications du planificateur de trajets d’Ottawa et du serveur ottawamcp, les plus récentes d’abord.',
    navLabel: 'Navigation de la page',
    backToGuide: 'Connecter Claude ou d’autres outils d’IA',
    otherLanguage: 'English',
    intro: 'Ce qui a changé pour les usagers et pour les personnes qui connectent des outils d’IA, les plus récents d’abord. Ouvrez une entrée pour voir le message de commit et la demande de tirage.',
    type: { feat: 'Nouveau', fix: 'Correctif', perf: 'Plus rapide', docs: 'Docs', test: 'Tests', ci: 'Automatisation', chore: 'Entretien', refactor: 'Nettoyage' },
    breaking: 'Incompatible',
    empty: 'Cette copie du site a été produite sans son historique. Exécutez « bun run changelog » dans packages/web pour l’ajouter.',
  },
};
