# Issue tracker: tasklog

Issues and specs live in `.tasklog/`, managed with the `tasklog` MCP tools. Use the tools rather than editing those files by hand. GitHub Issues is not used.

## Layout

An **effort** is one body of work, with a map (`<effort>/map`), a spec (`<effort>/spec`) and tickets (`<effort>/NN`).

## Operations

- **Start new work**: `create_effort`
- **Publish a spec**: write the sections of `<effort>/spec` with `replace_section`
- **Publish a ticket**: `create_item`, with `blocked_by` for dependencies, then `add_ac` for each acceptance criterion
- **Fetch a ticket**: `get_item`
- **List or search**: `list_items`, `overview`
- **Find the next ticket**: `frontier`
- **Before working on a ticket**: `claim` it; `release` it if you stop
- **Comment**: `append_to_section` under `Comments`
- **Triage**: `triage`
- **Finish**: `resolve` with the answer, or `close` with the reason

## Wayfinding operations

- **Map**: `create_effort`; the map is `<effort>/map`, with no `wayfinder:map` label needed
- **Tickets**: `create_item` with `type` set to `research`, `prototype`, `grilling` or `task` (instead of `wayfinder:` labels), and `blocked_by` for blocking
- **Frontier**: `frontier`
- **Claim**: `claim`, before any work
- **Resolve**: `resolve` with `answer` and a one-line `gist`, which updates the map's Decisions so far
- **Rule out**: `close` with `out_of_scope_gist`

If the tasklog tools are unavailable, say so and stop.
