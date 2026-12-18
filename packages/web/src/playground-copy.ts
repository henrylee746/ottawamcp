import type { Language } from './language.ts';

export type PlaygroundCopy = {
  title: string;
  description: string;
  intro: string;
  navLabel: string;
  backToGuide: string;
  otherLanguage: string;
  statusHeading: string;
  toolsHeading: string;
  toolLabel: string;
  argumentsHeading: string;
  required: string;
  optional: string;
  defaultIs: (value: string) => string;
  run: string;
  running: string;
  reset: string;
  resultHeading: string;
  succeeded: (ms: number) => string;
  failed: (ms: number) => string;
  nothingYet: string;
  sentHeading: string;
  fieldErrors: { required: string; number: string; json: string };
  yes: string;
  no: string;
  unset: string;
  note: string;
};

export const PLAYGROUND_COPY: Record<Language, PlaygroundCopy> = {
  en: {
    title: 'Try the tools',
    description: 'Call each ottawamcp tool with your own arguments and see exactly what Claude would get back.',
    intro: 'Pick a tool, change the arguments and run it. This is the same call Claude makes, so the answer is what an AI client receives.',
    navLabel: 'Page navigation',
    backToGuide: 'Connect Claude or other AI tools',
    otherLanguage: 'Français',
    statusHeading: 'Is the data fresh?',
    toolsHeading: 'Tools',
    toolLabel: 'Tool',
    argumentsHeading: 'Arguments',
    required: 'required',
    optional: 'optional',
    defaultIs: (value) => `Default: ${value}`,
    run: 'Run the tool',
    running: 'Running…',
    reset: 'Reset to the example',
    resultHeading: 'Result',
    succeeded: (ms) => `Answered in ${ms} ms`,
    failed: (ms) => `Failed after ${ms} ms`,
    nothingYet: 'Run a tool to see its answer here.',
    sentHeading: 'Arguments sent',
    fieldErrors: { required: 'This is required.', number: 'Enter a number.', json: 'Enter valid JSON, such as {"stop_code":"3009"}.' },
    yes: 'Yes',
    no: 'No',
    unset: 'Not set',
    note: 'Calls go through the same rate limit as the trip planner.',
  },
  fr: {
    title: 'Essayer les outils',
    description: 'Appelez chaque outil d’ottawamcp avec vos propres arguments et voyez exactement ce que recevrait Claude.',
    intro: 'Choisissez un outil, changez les arguments et lancez-le. C’est le même appel que fait Claude, donc la réponse est celle que reçoit un client d’IA.',
    navLabel: 'Navigation de la page',
    backToGuide: 'Connecter Claude ou d’autres outils d’IA',
    otherLanguage: 'English',
    statusHeading: 'Les données sont-elles à jour?',
    toolsHeading: 'Outils',
    toolLabel: 'Outil',
    argumentsHeading: 'Arguments',
    required: 'obligatoire',
    optional: 'facultatif',
    defaultIs: (value) => `Par défaut : ${value}`,
    run: 'Lancer l’outil',
    running: 'En cours…',
    reset: 'Revenir à l’exemple',
    resultHeading: 'Résultat',
    succeeded: (ms) => `Réponse en ${ms} ms`,
    failed: (ms) => `Échec après ${ms} ms`,
    nothingYet: 'Lancez un outil pour voir sa réponse ici.',
    sentHeading: 'Arguments envoyés',
    fieldErrors: { required: 'Ce champ est obligatoire.', number: 'Entrez un nombre.', json: 'Entrez du JSON valide, par exemple {"stop_code":"3009"}.' },
    yes: 'Oui',
    no: 'Non',
    unset: 'Non défini',
    note: 'Les appels passent par la même limite de débit que le planificateur.',
  },
};
