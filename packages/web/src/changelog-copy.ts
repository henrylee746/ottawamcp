import type { ChangeGroup, ChangeScope } from './changelog.ts';
import type { Language } from './language.ts';

export type ChangelogCopy = {
  title: string;
  description: string;
  navLabel: string;
  backToPlanner: string;
  otherLanguage: string;
  eyebrow: string;
  heroLine1: string;
  heroLine2: string;
  updatedPrefix: string;
  intro: string;
  filtersLabel: string;
  filter: Record<ChangeScope, string>;
  filterArea: Record<ChangeScope, string>;
  updateCount: (count: number) => string;
  links: { mcp: string; github: string };
  group: Record<ChangeGroup, string>;
  /** Names for the commit types. A type without one is shown as it is written. */
  type: Record<string, string>;
  breaking: string;
  empty: string;
  emptyFilter: string;
};

export const CHANGELOG_COPY: Record<Language, ChangelogCopy> = {
  en: {
    title: 'Changelog',
    description: 'Every change to the Ottawa trip planner and the ottawamcp server, newest first.',
    navLabel: 'Page navigation',
    backToPlanner: 'Back to trip planner',
    otherLanguage: 'Français',
    eyebrow: 'Release notes',
    heroLine1: 'What’s new',
    heroLine2: 'in ottawamcp.',
    updatedPrefix: 'Updated',
    intro: 'Changes for riders and people connecting AI tools. Click any update to reveal its commit message and pull request.',
    filtersLabel: 'Filter updates by area',
    filter: { all: 'All', web: 'Web', server: 'Server' },
    filterArea: { all: 'All updates', web: 'Web', server: 'Server' },
    updateCount: (count) => (count === 1 ? '1 update' : `${count} updates`),
    links: { mcp: 'Use with AI', github: 'GitHub' },
    group: { new: 'New', improved: 'Improved', fixed: 'Fixed' },
    type: { feat: 'New', fix: 'Fix', perf: 'Faster', docs: 'Docs', test: 'Tests', ci: 'Automation', chore: 'Upkeep', refactor: 'Cleanup' },
    breaking: 'Breaking',
    empty: 'This copy of the site was built without its commit history. Run “bun run changelog” in packages/web to add it.',
    emptyFilter: 'No updates match this filter.',
  },
  fr: {
    title: 'Journal des modifications',
    description: 'Toutes les modifications du planificateur de trajets d’Ottawa et du serveur ottawamcp, les plus récentes d’abord.',
    navLabel: 'Navigation de la page',
    backToPlanner: 'Retour au planificateur',
    otherLanguage: 'English',
    eyebrow: 'Notes de version',
    heroLine1: 'Quoi de neuf',
    heroLine2: 'dans ottawamcp.',
    updatedPrefix: 'Mis à jour le',
    intro: 'Ce qui a changé pour les usagers et les personnes qui connectent des outils d’IA. Cliquez sur une mise à jour pour voir son message de commit et sa demande de tirage.',
    filtersLabel: 'Filtrer les mises à jour par domaine',
    filter: { all: 'Tous', web: 'Web', server: 'Serveur' },
    filterArea: { all: 'Toutes les mises à jour', web: 'Web', server: 'Serveur' },
    updateCount: (count) => (count <= 1 ? `${count} mise à jour` : `${count} mises à jour`),
    links: { mcp: 'Utiliser avec l’IA', github: 'GitHub' },
    group: { new: 'Nouveau', improved: 'Amélioré', fixed: 'Corrigé' },
    type: { feat: 'Nouveau', fix: 'Correctif', perf: 'Plus rapide', docs: 'Docs', test: 'Tests', ci: 'Automatisation', chore: 'Entretien', refactor: 'Nettoyage' },
    breaking: 'Incompatible',
    empty: 'Cette copie du site a été produite sans son historique. Exécutez « bun run changelog » dans packages/web pour l’ajouter.',
    emptyFilter: 'Aucune mise à jour ne correspond à ce filtre.',
  },
};
