## Blood

Blood is pre-alpha and its syntax changes between releases, so don't write it from memory. Before touching `.blood` files, a package manifest or a Blood diagnostic, read the skill that ships with the installed compiler, plus the files in its `references/` folder that the task needs:

```
wsl -d FedoraLinux-45 -- bash -c 'cat ~/.blood/default/share/skill/SKILL.md'
```

Blood is installed only in the `FedoraLinux-45` WSL distro (version 0.0.26); run `blood` there.

## Agent skills

### Issue tracker

Issues and specs are tracked in tasklog (`.tasklog/`), through the `tasklog` MCP tools. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage roles, set as tasklog triage states. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context. See `docs/agents/domain.md`.
