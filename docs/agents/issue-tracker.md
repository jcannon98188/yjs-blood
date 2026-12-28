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

If the tasklog tools are unavailable, say so and stop.
