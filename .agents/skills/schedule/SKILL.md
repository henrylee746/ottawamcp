---
name: schedule
description: Noodle's orders scheduler. Reads .noodle/mise.json and writes .noodle/orders-next.json.
schedule: "When orders are empty, after backlog changes, or when recent events suggest re-evaluation"
---

# Schedule

Read `.noodle/mise.json`, then write `.noodle/orders-next.json`. Never write `orders.json`. The loop promotes your file into it.

Run without asking questions.

## Choose work

- The backlog is in `backlog`. Each item is an open GitHub issue, and `id` is its number.
- Schedule at most one backlog order at a time. Each order merges into the same branch, so parallel orders conflict.
- Read the issue with `gh api repos/{owner}/{repo}/issues/<id>` before scheduling it.
- Skip an issue that waits on collected data, an outside party or a decision from the maintainer. Say why in `rationale` of the order you pick instead.
- After an order fails twice, leave it unscheduled.
- With nothing to do, write `{"orders": []}`.

## Write orders

Use only task types listed in `task_types`.

```json
{
  "orders": [
    {
      "id": "<issue number>",
      "title": "<short description>",
      "rationale": "<why this one now>",
      "stages": [
        {
          "do": "execute",
          "with": "claude",
          "model": "claude-sonnet-5-6",
          "runtime": "process",
          "prompt": "<the issue number, the problem and what done looks like>"
        }
      ]
    }
  ]
}
```

Take `with` and `model` from `routing.defaults` in `mise.json`. The loop rejects unknown fields, including `status`, `task_key` and `provider`, whatever the Noodle skill's references show.
