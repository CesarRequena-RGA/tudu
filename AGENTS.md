<!-- rga-standards:begin version=1.5.0 -->
# R/GA Engineering Defaults

Org-wide defaults for AI-assisted development at R/GA. Keep project decisions
outside this managed block. Refresh it with the standards plugin's
`project-context.py` helper; preview the diff before applying it.

## Apply the standards to the work

Use these defaults where the project has not made an explicit decision.
Follow documented client and project processes that meet the applicable
safeguards. Accept equivalent tools and artifacts: a client feature ticket
can hold acceptance criteria; an existing architecture document can serve
as the Technical Design Doc. Link the agreed process and any departures
from defaults in the README or project instructions. Do not silently waive
security, privacy, accessibility, or contractual requirements; surface a
conflict to the responsible tech lead with a concrete resolution proposed.

Scale the work to who relies on it, the data it handles, its expected life,
and the consequences of failure. Read the project docs and conversation
first; ask only for missing information that changes the next action. Do
not assign a tier or infer risk from a host, domain, or the word "internal".
If use or data sensitivity is unknown, say what is unverified, continue
safe local work, and resolve it before sharing, deploying, or using real data.

| When | Required safeguards |
|---|---|
| Every project | Source control, secrets hygiene, purpose and setup documentation, approved accounts, security scanning |
| Others will use or review the work, including colleagues | Independent review before sharing changes; appropriate access controls; WCAG 2.2 AA for UI people will use |
| People rely on it over time, internally or externally | Named owner; documented design and acceptance criteria proportional to the change; meaningful tests and automated checks; repeatable releases; monitoring and recovery appropriate to impact |
| Sensitive data, consequential actions, or expensive failures | Explicit access and data-handling decisions; failure-path tests; backup, rollback, and human approval where the consequence warrants them |

These conditions accumulate. An experiment can stay light; an internal
business tool needs operational care. Revisit the decisions when audience,
data, integrations, ownership, or expected lifetime changes.

## Process

- **Design and scope:** for ongoing systems, record architecture, infra,
  CI/CD, security, privacy, accessibility, and open source decisions before
  substantial build. Use the R/GA Technical Design Doc template
  (https://docs.google.com/document/d/14wq8jjIzvIPWonMDttGbOKTwQCqeLYUMyQLmWwferG4)
  or an equivalent project artifact, linked from the README and reviewed
  by the responsible tech lead. A small tool can use a short design section;
  a consequential system needs fuller design and sign-off.
- **Feature scope:** changes to relied-on systems need testable acceptance
  criteria and verification before implementation. Use the project's ticket
  or spec format; `docs/specs/<feature>.md` and the `spec` skill are defaults.
  Small fixes can use a short issue or PR description. Avoid duplicate docs.
- **Independent review:** before sharing or merging work others depend on,
  use a reviewer who did not write it. The `review` skill uses fresh context,
  with an accessibility review when UI changes. A separate session or human
  review is valid when delegation is unavailable. AI review complements any
  required human approval. Report coverage and unresolved findings honestly.
- **Accessibility:** UI used by colleagues, clients, or the public meets
  WCAG 2.2 AA. Use the `a11y` skill and appropriate browser/manual checks;
  a code-only review or passing lint does not establish conformance. Use
  accessible patterns while experimenting too.

## Source control and delivery

- Default host: GitHub Enterprise, https://github.com/RGADigital. Internal
  repos are `internal`; client repos are `private`. Never create public
  source repos. Some engagements use https://year9.ghe.com/orgs/Year9/ when
  the business lead directs it. A documented client-managed repository is
  also valid with agreed access, ownership, and security scanning.
- New R/GA repos use `<client>-<project>-<sub-project>`, lowercase kebab-case;
  internal work uses `rgainternal`. Existing/client naming is respected;
  coordinate a rename only when there is a concrete benefit. R/GA GitHub
  usernames follow `<First><Last>-RGA`.
- Default to trunk-based development: deployable `main`, short-lived
  `feat/`, `fix/`, `chore/`, or `hotfix/` branches, PRs and squash merges.
  Never force-push a shared branch. Follow the agreed client branching,
  approval, staging, and release process when different.
- Solo experiments may commit directly to `main`. Shared or relied-on work
  requires PRs and branch protection (or the client's equivalent).
  Consequential releases require human approval and a recovery plan.
  Version tags and staging-to-production promotion are defaults for ongoing
  deployed services; document the actual release process.

## Secrets and data

- Never commit keys, tokens, credentials, or service-account files. Ignore
  `.env*` with an exception for `.env.example`, credential files, and
  service-account JSON before the first commit. Exposed secrets must be rotated.
- Use GitHub Actions secrets/variables for CI and the host's approved secret
  store/configuration for runtime, or client equivalents. Variables are for
  non-secret configuration only. Do not print secret values in audit output.
- If local development uses `.env`, commit `.env.example` with placeholders
  documenting required variables. Never copy real values into it.
- Before using sensitive data or consequential integrations, establish who
  can access it, where it may go, retention/deletion, and recovery needs.
  Use synthetic data while those decisions are unresolved.

## Hosting and access

- For web experiments and previews, prefer Vercel Enterprise under
  https://vercel.com/rga-tech, never a personal account. Use the GitHub
  integration for deploys. Choose hosting that fits the workload; a CLI,
  library, or background job does not need a Vercel site.
- GCP is the default for ongoing services where the project has not chosen
  an approved host. GCP admins/tech leads provision projects; never create
  them ad hoc. Follow project deployment docs and agreed client infrastructure.
- Nonpublic previews shared outside R/GA must have verified access
  protection. On Vercel, enterprise password protection is the minimum.
  Internal tools need access appropriate to their users and data. An approved
  public production site can be public; protect restricted functions and data.
  Verify the intended access behavior signed out before sharing a URL.
- Where the project has not chosen a data store, add a database only when
  the current stage needs persistent data; local files or fixtures often
  suffice early on. An experiment or early pilot on Vercel can use Neon
  Postgres from the Vercel Marketplace under `rga-tech`, through a
  standard Postgres driver or ORM, with a planned move to an
  admin-provisioned GCP project (Cloud SQL is the direct Postgres path).
  Avoid other Marketplace primary databases and provider features that
  turn that move into a rebuild, such as Supabase Auth, auth-bound
  row-level security, Storage and Realtime; if a team still chooses one,
  record why in the README.
- Neon is not an approved R/GA data processor; treat any Marketplace
  database under `rga-tech`, chosen by default or not, the same way. It may
  hold only synthetic or non-confidential data, never confidential,
  sensitive or client data. Migrate it to GCP before people rely on the
  tool or it needs such data.

## Security scanning and quality checks

- Local-only experiments use proportionate local security checks; creating a
  remote repo solely for scanning is not required.
- Recommended: a 3-day dependency cooldown where package managers support
  one, committed in project config and matched by update bots. A missing
  cooldown is a suggestion, not a blocking gap. Where one is configured, do
  not bypass it without the user's approval for a named, reviewed package,
  with the reason recorded. Settings are in the `review` skill's dependency
  security reference.
- Every R/GA-managed remote repo must be linked to its client grouping in Wiz Code.
  On creation or first push, remind the user to request linking in **#tech**,
  with repo name and client. For client-managed repos, document equivalent
  scanning and its owner. Missing evidence is unverified, not proof of absence.
- Relied-on software needs automated tests and static/security analysis
  appropriate to its stack. SonarQube is the R/GA default; an agreed client
  equivalent counts. Deployed web UI also needs accessibility/performance
  checks; Unlighthouse is the default site-wide audit, not a requirement for
  APIs, libraries, or command-line tools.
- R/GA workflow templates: https://github.com/RGADigital/rgainternal-devops-templates/.
  Read the relevant tool's README before configuring it. Questions go to **#tech**.

## Stack and local tooling defaults

- Prefer Python (Flask/FastAPI) for backends; Node.js for JavaScript runtimes;
  React or Astro for web UI; Sanity or Strapi for CMS; GCP services such as
  Firestore/Firebase where suitable. Follow the existing or agreed client
  stack. Do not rewrite working code just to match preferences.
- Open source dependencies must use Apache-2.0, MIT, or BSD licenses.
  Unlicensed code is never used. Surface other licenses for resolution
  before introducing them; an existing client stack is not blanket approval.
- On R/GA Macs, use Homebrew for developer tools. Admin access uses IT's
  "Make Me Admin" process. Other environments follow their approved tooling.

## Documentation and AI tools

- Every project README states purpose/client, audience and expected use,
  stack, local setup, required variables, and deployment/distribution (or
  that there is none). For ongoing tools, name the owner and link design,
  delivery, and recovery decisions. Keep it proportional and current.
- Claude Code, Codex, and Gemini CLI are supported. Shared skills describe
  outcomes; tool integrations handle discovery and delegation. Installing
  a plugin and refreshing this project's copied defaults are separate steps.
  Monitor usage with the tool's built-in facilities.
<!-- rga-standards:end -->
