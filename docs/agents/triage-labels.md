# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the tasklog triage states, set with the `triage` tool.

| Label in mattpocock/skills | State in tasklog  | Meaning                                  |
| -------------------------- | ----------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`    | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`      | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent` | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human` | Requires human implementation            |
| `wontfix`                  | `wontfix`         | Will not be actioned (closes the ticket) |

The category tags are `bug` and `enhancement`.
