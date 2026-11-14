# review-gate

The pull request review gate. Claude reviews a pull request against the shared policy in `laprasdev/agent-rules`, then a GitHub App posts the findings as one review and sets the `claude review` status on the head commit, which fails on any blocker or major finding. Branch protection decides whether a merge waits on that status.

## When it runs

| Event | Review |
| --- | --- |
| A pull request into `main` opens, reopens or leaves draft | yes |
| Someone adds the `review` label | yes, and the run takes the label off |
| A push to the pull request | no |
| A draft | no |
| A fork whose author isn't `OWNER`, `MEMBER` or `COLLABORATOR` | skipped, no status |

## Add it to a repository

1. Copy `caller.yml` to `.github/workflows/review.yml`.
2. Give the repository a `review-gate` environment that only `main` may deploy from, holding `CLAUDE_CODE_OAUTH_TOKEN`, `AGENT_RULES_TOKEN` (read access to `laprasdev/agent-rules`), `REVIEW_APP_CLIENT_ID` and `REVIEW_APP_PRIVATE_KEY`, and install the review app on it.
3. Create the label: `gh label create review --repo <owner>/<repo> --description "Run the code review again"`.

## What it runs

- `.github/workflows/review.yml`, the reusable workflow. It reads its own commit from the job's OIDC token and checks out `src/` at that commit.
- `src/findings.ts`: the findings schema, which holds the reviewer's output and validates it before posting, and the checks a schema can't make.
- `src/report.ts`: writes the review body and the verdict. `src/render.ts` formats it, `src/execution.ts` names the models that served it.

## Develop

```sh
npm install
npm run check   # types, and the TypeScript-only rule
npm test
```
