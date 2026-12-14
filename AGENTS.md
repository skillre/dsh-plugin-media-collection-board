# AGENTS.md — dsh-plugin-media-collection-board

## Identity

- npm: `@skillre/dsh-plugin-media-collection-board`
- GitHub: `skillre/dsh-plugin-media-collection-board`
- Row ID: `skillre-media-collection-board`
- Panel id: `media-collection-board`

## Read the design first

- `docs/自媒体收藏看板-需求与设计-v0.2.md` — product requirements (the source of truth).
- `docs/开发计划-v0.1.md` — architecture, milestones, data model, API, G1–G6 gates.
- `src/types.ts` + `src/actions.ts` — the shared domain/wire contract. Change both sides or neither.

## Building this plugin

Use the official `dsh-doc` skill and live `cordis_inspect_*` tools for every DSH API fact —
Service signatures, Event modes, Slot names, tool registration, theme tokens, manifest fields.
Never take an API from memory or from an older README.

Architecture in one paragraph: the Host (`src/index.ts`) opens a per-profile JSON library
through `LibraryStore` (`src/store.ts`), owns all mutations and the task pipeline in
`CollectionService` (`src/service.ts`), and serves it through the exact Connection route
`POST /api/media-collection` (`src/transport.ts`). The Client (`src/client/index.tsx`) registers
`sidebar.panellist` + `main` slots and calls that route via `ctx.connection.rpc.call`.
`CollectionRuntime` (`src/service.ts`) injects DSH's `llm`, `agentDefaultModel`,
`modelController`, `credentials` and `tools` services; all network/media/LLM work is
mockable in tests.

## Rules

- One DSH profile = one library. Never resolve data under a workspace cwd.
- No `file:` / `link:` / `workspace:` dependency specs.
- Never test-install into the user's own DSH profile. Use a throwaway `DSH_HOME` / isolated profile.
- `package.json#files` must cover `lib/`, `cordis.patch.yml`, `locale/*.json`, `icon.svg`, `docs/DETAIL*.md`, `docs/preview*.svg`.
- Credentials go through `ctx.credentials` only; never write a secret into `library.json`, logs or tool results.
- Temporary media lives under `<dataDir>/tmp/<taskId>` and must be removed in the task's finally block.
- Write tools must go through `tools/pre-execute` → `{kind:'ask'}`; never add a delete/credential tool.
- G4 (creator video list), G5 (top comments), G6 (platform subtitles) are capability-gated: when not
  verified/available, show the explicit unavailable state, never a fake list or "0 comments".
- Shell/scripts may overwrite concurrent edits; keep write scopes disjoint.

## Local checks

```sh
npm install
npm run typecheck   # Host NodeNext + Client Bundler tsconfigs
npm test            # build:client then vitest
npm run check       # typecheck + test + build + publint + npm pack dry-run
```

## Release

A tag is the release: `npm version patch` then `git push --follow-tags` triggers
`.github/workflows/release.yml` → verify → build → publish with npm OIDC Trusted Publishing after one
approval on the `npm-publish` environment → GitHub Release. Pushing to `main` publishes nothing.
Publication is gated by the repository variable `NPM_TRUSTED_PUBLISHING_READY`; it stays `false`
until the one-time manual first publish and `npm trust github` bootstrap have run (see the devkit
`bootstrap-trust.mjs`). A breaking change needs a human to raise the major before pushing.
