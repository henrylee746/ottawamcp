# Noodle 0.1.5

- A Claude agent is done only when its process exits, and Noodle leaves its input open. `adapters/noodle/claude` makes task agents exit.
- Keep the scheduler open. Its brief includes recent run history, so a scheduler that exits starts the next one, without end. One `noodle start` therefore schedules one order.
- A finished worktree merges into `main` unless the agent's last `stage_message` blocks it. The wrapper posts that block before the agent starts.
- Test changes to this with real Noodle in a throwaway repo with no remote.
