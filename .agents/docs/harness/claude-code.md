# pstack in Claude Code (local adapter)

This repo vendors only part of pstack: the `no-comments` and `why` skills and the `comment-sicko` agent. Upstream's full adapter is `pstack/docs/harness/claude-code.md` in `cursor/plugins`. This one covers what is vendored here.

| pstack name                                                                 | Here                                                                                                          |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `Task`                                                                      | `Agent`                                                                                                       |
| `subagent_type: "comment-sicko"`                                            | `subagent_type: "comment-sicko"`, defined in `.claude/agents/comment-sicko.md`. There is no `pstack:` prefix. |
| `/why`, the **why** skill                                                   | The `why` skill.                                                                                              |
| The **poteto-mode** skill (subagent reasoning levels)                       | Not vendored. Omit `effort`.                                                                                  |
| `/architect`                                                                | Not vendored. Write the shape sketch yourself and stop there.                                                 |
| **principle-fix-root-causes**, **principle-redesign-from-first-principles** | Not vendored. Take the intent from their names and skip the read.                                             |

Bare ADR reference lines are valid keeps in this repo (see `comment-sicko`). They are not refuted keeps, and step 2 must not delete them.
