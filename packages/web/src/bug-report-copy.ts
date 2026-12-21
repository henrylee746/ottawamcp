import type { BugReportCategory } from './bug-report.ts';
import type { Language } from './language.ts';

export type BugReportCopy = {
  title: string;
  description: string;
  navLabel: string;
  backToPlanner: string;
  otherLanguage: string;
  intro: string;
  introNoAccount: string;
  introFallback: string;
  categoryLabel: string;
  categories: Record<BugReportCategory, string>;
  summaryLabel: string;
  summaryPlaceholder: string;
  detailsLabel: string;
  detailsPlaceholder: string;
  detailsHint: string;
  contactLabel: string;
  contactPlaceholder: string;
  contactHint: string;
  includeContextLabel: string;
  contextPreviewLabel: string;
  contextPage: (page: string) => string;
  contextScreen: (viewport: string) => string;
  contextLanguage: (lang: Language) => string;
  publicNotice: string;
  submit: string;
  submitting: string;
  continueOnGitHub: string;
  preferGitHub: string;
  openGitHubIssues: string;
  successTitle: string;
  successBody: string;
  successIssueLink: (issueNumber: number) => string;
  successGeneric: string;
  reportAnother: string;
  errors: {
    validation: string;
    rateLimited: (seconds: number) => string;
    unconfigured: string;
    unavailable: string;
    network: string;
  };
  validation: {
    summaryShort: string;
    detailsShort: string;
  };
};

export const BUG_REPORT_COPY: Record<Language, BugReportCopy> = {
  en: {
    title: 'Report a bug',
    description: 'Report a problem with the Ottawa trip planner or live transit data without needing a GitHub account.',
    navLabel: 'Page navigation',
    backToPlanner: 'Back to trip planner',
    otherLanguage: 'Français',
    intro: 'Tell us what went wrong so we can investigate and fix it.',
    introNoAccount: 'No GitHub account required — reports are sent straight to the project issue tracker for triage.',
    introFallback: 'Direct submission is not enabled on this copy of the site. Fill in the details below to open a pre-filled GitHub issue.',
    categoryLabel: 'What kind of issue?',
    categories: {
      'wrong-route': 'Wrong route or transfer',
      'wrong-time': 'Wrong times or live status',
      'map-issue': 'Map display issue',
      'search-issue': 'Search issue',
      'ui-issue': 'Page or layout bug',
      other: 'Something else',
    },
    summaryLabel: 'Short summary',
    summaryPlaceholder: 'e.g. Route 14 transfer looks wrong',
    detailsLabel: 'What happened?',
    detailsPlaceholder: 'Describe what you tried, what you expected, and what happened instead.',
    detailsHint: 'At least 10 characters. Stop numbers or addresses help us reproduce the issue.',
    contactLabel: 'Optional email or handle',
    contactPlaceholder: 'Only if you want a follow-up',
    contactHint: 'Leave blank to stay anonymous.',
    includeContextLabel: 'Include page address and screen size to help reproduce the bug',
    contextPreviewLabel: 'Will attach:',
    contextPage: (page) => `Page: ${page}`,
    contextScreen: (viewport) => `Screen: ${viewport}`,
    contextLanguage: (lang) => (lang === 'fr' ? 'Language: French' : 'Language: English'),
    publicNotice: 'Submitted reports are posted as public GitHub issues. Please do not include passwords, tokens, or private personal information.',
    submit: 'Submit bug report',
    submitting: 'Sending…',
    continueOnGitHub: 'Open pre-filled GitHub issue',
    preferGitHub: 'Prefer using your GitHub account?',
    openGitHubIssues: 'Open this report on GitHub instead',
    successTitle: 'Bug report received',
    successBody: 'Thanks for letting us know. Your report has been filed for triage.',
    successIssueLink: (issueNumber) => `View issue #${issueNumber} on GitHub`,
    successGeneric: 'Thanks for letting us know. Your report has been submitted.',
    reportAnother: 'Report another bug',
    errors: {
      validation: 'Please check the form — add a short summary (at least 5 characters) and a description (at least 10 characters).',
      rateLimited: (seconds) => `Too many reports sent from this connection. Wait ${seconds} seconds and try again.`,
      unconfigured: 'Direct submission is not enabled here yet. Use the button below to open your report on GitHub without losing what you typed.',
      unavailable: 'Could not reach GitHub right now. Try again in a moment, or open your pre-filled report directly on GitHub.',
      network: 'Could not send the report. Check your connection and try again, or open your report directly on GitHub.',
    },
    validation: {
      summaryShort: 'Please enter a short summary (at least 5 characters).',
      detailsShort: 'Please describe what happened (at least 10 characters).',
    },
  },
  fr: {
    title: 'Signaler un bogue',
    description: 'Signalez un problème avec le planificateur de trajets d’Ottawa ou les données en temps réel sans compte GitHub.',
    navLabel: 'Navigation de la page',
    backToPlanner: 'Retour au planificateur',
    otherLanguage: 'English',
    intro: 'Dites-nous ce qui n’a pas fonctionné afin que nous puissions enquêter et corriger le problème.',
    introNoAccount: 'Aucun compte GitHub requis : votre signalement est transmis directement au suivi des problèmes du projet.',
    introFallback: 'L’envoi direct n’est pas activé sur cette copie du site. Remplissez les détails ci-dessous pour ouvrir un ticket GitHub prérempli.',
    categoryLabel: 'Quel type de problème?',
    categories: {
      'wrong-route': 'Mauvais trajet ou correspondance',
      'wrong-time': 'Heures ou état en direct inexacts',
      'map-issue': 'Problème d’affichage de la carte',
      'search-issue': 'Problème de recherche',
      'ui-issue': 'Bogue de page ou de mise en page',
      other: 'Autre problème',
    },
    summaryLabel: 'Résumé court',
    summaryPlaceholder: 'p. ex. Correspondance inexacte, ligne 14',
    detailsLabel: 'Que s’est-il passé?',
    detailsPlaceholder: 'Décrivez ce que vous avez essayé, le résultat attendu et ce qui s’est produit.',
    detailsHint: 'Au moins 10 caractères. Les numéros d’arrêt ou adresses aident à reproduire le bogue.',
    contactLabel: 'Courriel ou identifiant (facultatif)',
    contactPlaceholder: 'Seulement si vous souhaitez un suivi',
    contactHint: 'Laissez vide pour rester anonyme.',
    includeContextLabel: 'Joindre l’adresse de la page et la taille d’écran pour aider à reproduire le bogue',
    contextPreviewLabel: 'Sera joint :',
    contextPage: (page) => `Page : ${page}`,
    contextScreen: (viewport) => `Écran : ${viewport}`,
    contextLanguage: (lang) => (lang === 'fr' ? 'Langue : français' : 'Langue : anglais'),
    publicNotice: 'Les signalements sont publiés comme tickets GitHub publics. N’incluez pas de mot de passe, jeton ou renseignement personnel sensible.',
    submit: 'Envoyer le signalement',
    submitting: 'Envoi…',
    continueOnGitHub: 'Ouvrir un ticket GitHub prérempli',
    preferGitHub: 'Vous préférez utiliser votre compte GitHub?',
    openGitHubIssues: 'Ouvrir ce signalement sur GitHub',
    successTitle: 'Signalement reçu',
    successBody: 'Merci de nous avoir prévenus. Votre signalement a été enregistré pour triage.',
    successIssueLink: (issueNumber) => `Voir le ticket #${issueNumber} sur GitHub`,
    successGeneric: 'Merci de nous avoir prévenus. Votre signalement a été envoyé.',
    reportAnother: 'Signaler un autre bogue',
    errors: {
      validation: 'Vérifiez le formulaire : ajoutez un résumé (au moins 5 caractères) et une description (au moins 10 caractères).',
      rateLimited: (seconds) => `Trop de signalements envoyés depuis cette connexion. Attendez ${seconds} secondes avant de réessayer.`,
      unconfigured: 'L’envoi direct n’est pas encore activé ici. Utilisez le bouton ci-dessous pour ouvrir votre signalement sur GitHub sans perdre votre texte.',
      unavailable: 'Impossible de joindre GitHub pour le moment. Réessayez bientôt ou ouvrez votre signalement prérempli sur GitHub.',
      network: 'Impossible d’envoyer le signalement. Vérifiez votre connexion et réessayez, ou ouvrez-le sur GitHub.',
    },
    validation: {
      summaryShort: 'Veuillez saisir un résumé court (au moins 5 caractères).',
      detailsShort: 'Veuillez décrire ce qui s’est passé (au moins 10 caractères).',
    },
  },
};
