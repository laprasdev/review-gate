# review-gate

Shared policy: `/Users/lap/Development/agent-rules/AGENTS.md`. This file holds only this repository's facts.

The pull request review gate, a public repository: the reusable workflow `.github/workflows/review.yml`, its report scripts in `src/` and their tests. `README.md` owns when it runs and how a repository adds it. `caller.yml` is the one caller every repository copies.

- **Callers:** design-suite, workbench, model_factory and agent-rules pin `review.yml` to a commit of this repository, so a change to the gate reaches a repository only when its pin is bumped. The workflow checks out `src/` at the commit its OIDC token names.
- **Dependencies:** `@looms/checks` pinned by commit, and `ajv`, which validates the reviewer's output against `findingsSchema`.
- **Before pushing,** run `npm run check` and `npm test`; CI runs each as its own status.
- **TypeScript:** 0 JavaScript modules. `npm run check:typescript-only`, inside `npm run check`, refuses any tracked `.js`, `.mjs`, `.cjs` or `.jsx` file.
