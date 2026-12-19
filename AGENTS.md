# Working in this repository

## Commits and PR titles

Write every commit and PR title as a conventional commit: `type(scope): subject`. The `pr-title` check fails on any other title. PRs are squashed, so the PR title becomes the commit on `main`.

The type decides what is released to npm, so pick it by what changes for the package's users:

- `feat`: they can do something new. Minor release.
- `fix`: something they use was broken. Patch release.
- `feat!` or `fix!`: their setup has to change. Minor release while the package is below 1.0, major after that.
- `docs`, `chore`, `ci`, `test`, `refactor`, `style`, `build`: nothing changes for them. No release.

release-please goes by the files a commit touches, not by the scope. A `feat(web)` commit that also edits `packages/server` releases the server. Put the two in separate PRs when the server change is not a feature of its own.

Do not edit a version or a `CHANGELOG.md` by hand. The release PR does that. See "Releasing" in [README.md](README.md).

Each pull request adds a plain-language changelog note in `packages/web/src/changelog-notes.ts`, keyed by the pull request number once it is known, with English and French. `packages/web` `changelog:check` fails when a commit on the branch has no note. On a pull request it also fails when there is no note under the pull request's own number, so open the pull request first, then add the note.
