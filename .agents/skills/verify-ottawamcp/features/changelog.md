# Changelog

`/en/changelog` and `/fr/changelog` list the public changes that built the site in a flat hairline editorial layout, newest month and day first, with a sticky month rail on desktop and scope filter pills (`All`, `Web`, `Server`). Each entry is a plain-language bullet disclosure without a box or chevron. Opening it shows the English commit message and a link to its pull request or commit on GitHub. Docs, tests, CI, and other developer-only commits stay off the page. The trip planner links here from its footer, and the navigation's `Plan` tab leads back.

## How to get to it (user POV)

- On `/en`, click `Changelog` in the footer (`Journal des modifications` on `/fr`).
- Visit `/en/changelog` or `/fr/changelog` directly.
- From the changelog, click the `Plan` tab to return to `/en` (`Trajet` on `/fr/changelog`).

## Driving it with control-ottawamcp

Preconditions:

- Workspace built (`bun run build`) and run is healthy (`doctor --run <id>` reports `"healthy": true`). Any database mode works.
- The filled list needs `bun run changelog` inside `packages/web` before that build, in a clone with full history. In a shallow clone, run `git fetch --unshallow` first, or older rows are missing. The page is static, so a changelog written after the build does not appear until the next build.

- **Open from the planner.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en --run <id>`, `browser click --role link --name "Changelog" --run <id>`, and `browser wait --url "/en/changelog" --text "What’s new" --run <id>`. With a generated history the hero notes that clicking any update reveals its commit message and pull request, the meta strip shows `All updates` and the update count, the sticky month rail lists each month and count, a public row such as the `service_status` change reads `You can ask which OC Transpo routes have detours or disruptions`, and a docs row such as the README screenshots is absent. Capture `browser screenshot --path changelog/en.png --run <id>`.
- **Filter by scope.** Run `browser click --role button --name "Server" --run <id>` and confirm the meta strip updates to `Server` with a smaller count and hides web-only rows. Switch back with `All`.
- **Open a drawer.** Each bullet row is a disclosure, so run `browser click --role button --name "which OC Transpo routes have detours or disruptions" --run <id>` and wait for `feat(server): add service_status tool for live alerts by route` and `#75`. Capture `browser screenshot --path changelog/en-open.png --run <id>`.
- **Return to the planner.** Run `browser click --role link --name "Plan" --exact --run <id>` and `browser wait --url "/en" --text "Plan an Ottawa trip" --run <id>`. No tab is the current one on the changelog itself.
- **French.** Run `browser click --role link --name "Français" --run <id>` and `browser wait --url "/fr/changelog" --text "Quoi de neuf" --run <id>`. The filter pills read `Tous`, `Web`, `Serveur`, the month rail and update counts follow French grammar (singular for 0 and 1), the commit message stays in English, and the planner tab reads `Trajet`.

## Gotchas

- A build without `changelog.txt` shows `This copy of the site was built without its commit history` and no filter bar, month rail, or commit rows. That is the empty state, not a failed page.
- A row with no plain-language note shows its English commit title, on `/fr` too.
- Commit messages stay English on both languages. The heading, filter pills, group labels, intro, and plain-language notes follow the page language.
- On narrow viewports (below `960px`), the month rail stacks above its days instead of sticking beside them.
