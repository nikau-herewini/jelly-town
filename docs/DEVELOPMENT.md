# Development conventions

Design for a small team working on one polished movie street. [AGENTS.md](../AGENTS.md), [PRD §2](../PRD.md), the [current roadmap](ROADMAP.md) and the [technical decision log](TECHNICAL_DECISIONS.md) are the starting points. Do not scaffold a future milestone or invent a production service to make a local task easier.

## Local workflow

For the current `build:client`, `build:p01`, type, unit and browser commands see [the media checkpoint recipe](foundation/B-media/REPRODUCE.md). The following are the Phase 2 workflow principles:

1. Use the pinned build-time Node/tool versions and a frozen dependency lockfile. Install development dependencies locally; no package registry, dev server or Node runtime is required by the installed Jelly Town client.
2. Choose the entry for the task: `apps/workshop/` for synthetic generator fixtures and visual review; `apps/client/` for the production shell, SDK adapter and accessible media flows. One private package shares source directly. Do not copy generator code into either entry. The future Demo Town entry has separate licensed fixtures; do not add it for P0.
3. Use Vite's local development server for iteration. Use deterministic fixtures for routine work; run real-account integration only with an authorised disposable test installation. Never make a dev proxy, test server or Workshop part of production. Validate real prefix and administration routing on Jellyfin itself, not just on Vite.
4. Run strict type-checking, automated unit/browser checks for the change, and separate static builds. Inspect the built outputs. Only `dist/client/` is the Jelly Town web payload; `dist/workshop/` remains internal. Copy-on-build public directories must not contain private files, test assets or Workshop fixtures. [Testing](TESTING.md) defines evidence; validated commands belong here when they actually exist.

## Ownership and dependency rules

| Area | Change here | Do not place here |
| --- | --- | --- |
| `apps/client/` | Wire concrete session, UI, player and optional exploration | Family rules, SDK DTOs in views, a global persistent store |
| `apps/workshop/` | Fixture manifests, inspectable cases, gallery and diagnostics | A fork of production generators, login or private media |
| `src/media/`, `src/jellyfin/` | Plain contracts; separate SDK implementation, auth boundary and authorised projections | Graphics objects, component lifecycles or general storage utilities |
| `src/playback/` | Session-owned media element, transport negotiation and normal reports via injected interfaces | React panel ownership, saved independent history |
| `src/generation/` | Pure layout and family functions, versioned descriptors, part compatibility | Time/network/DOM/GPU dependencies, raw server responses or uncontrolled RNG |
| `src/rendering/` | Optional Three.js conversion, resource leases, view lifecycle | Media permissions, persistent asset caches or canonical placement decisions |
| `src/ui/` | Semantic React components, responsive CSS and accessible commands | SDK instances, per-frame scene state or dependence on successful renderer init |

App entries may import source modules, never the reverse. Prefer a small explicit function/interface at a real boundary over generic service locators, broad barrel exports, entity frameworks or speculative packages. Keep cross-module types free of tool-specific objects. Reconsider workspace packages for an independent release/consumer or measured build problem, not simply because more files exist.

## Example: iterate on one cinema family

1. Name the visual intent, affected family/part, supported plot class and expected changes to the descriptor. Pick a fixed fixture plus narrow, missing-art and long-title neighbours.
2. Change the family composer or compatible part, not the renderer's identity rules. Preserve entrance clearance, poster anchor and disallowed intersection checks. If a versioned rule intentionally changes existing output, record which version changes and why.
3. Run automated descriptor/geometry tests and the representative batch. Inspect silhouettes with posters hidden, then street-level identification and signage with posters visible. Include failures and unexpected fallback counts. Changing one roof must not perturb unrelated choices or placement.
4. Provide a targeted diff, fixture IDs, visual evidence and checks run/not run. A human reviews composition; one screenshot or an AI preference is not acceptance. Keep reviewed development baselines as ordinary source/test files, never as runtime storage.

## Parallel work and review

Use narrow tasks with one owning module, explicit inputs/outputs, acceptance IDs, non-goals and a named validation method. Use a branch or [Git worktree](https://git-scm.com/docs/git-worktree) per independent change. Agree a shared contract before two tasks edit both sides. Integrate small changes and recheck consumers; do not rely on agents changing a shared tree in parallel. Escalate actual conflicts with the PRD; do not repeatedly reopen alternatives already recorded as rejected.

A review must answer:

- Does the change belong to the current milestone and preserve Decision 00? Does browse/play still work without walking or WebGL?
- Who owns resources, cancellation and stale-response rejection? Is there a new storage mechanism, network origin, token/URL exposure, eager renderer import or official-client coupling?
- Are tests connected to an automated command or CI job? Are real-server/hardware claims backed by named evidence rather than mocks? What was not tested?
- Are new dependencies necessary, pinned and licence-compatible? Are source, permission/licence and required notices recorded for fonts, art, audio, models, sample media and content packs? Bundled official Jellyfin components retain their own licences.
- Are baseline or generator-version changes intentional, reviewed and limited? Are redacted diagnostics useful without private titles, server addresses, tokens or passwords?

Development-time AI may assist with rules, tests, licensed assets and review. Use public/synthetic inputs for external tools. Never provide credentials, private libraries or unredacted traces. Human accountability remains for visual direction, licensing, permissions and release claims. No production AI dependency, autonomous deployment or runtime extension mechanism. See [validation boundaries](VALIDATION_PLAN.md) before starting any prototype.
