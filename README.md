# generate-dsl — Dify DSL Generation Skill

[![validate-dsl](https://github.com/xxxxxxx-h/generate-dsl/actions/workflows/ci.yml/badge.svg)](https://github.com/xxxxxxx-h/generate-dsl/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Dify baseline](https://img.shields.io/badge/Dify-1.16.1%20verified-blue)](./references/version-deltas.md)
[![skills.sh](https://img.shields.io/badge/skills.sh-generate--dsl-8A2BE2)](https://skills.sh/xxxxxxx-h/generate-dsl)

**Languages:** English | [简体中文](./README.zh-CN.md)

An agent skill that systematically turns business requirements into import-ready Dify Workflow DSL (YAML) files.
Design-first, generate-later: interactive design docs are written to disk, the user approves each stage, and only then is the final DSL generated. Dify's field-level hard constraints are also encoded in an executable self-check validator.

> Primary entry point: [SKILL.md](./SKILL.md)
> Directory name = skill name: `generate-dsl` (frontmatter `name` must match the directory name)

> Note: The skill instructions and reference docs are currently written in Simplified Chinese. This README provides an English overview.

## Version Anchor and Support Matrix

| Target Dify | DSL schema | Status | Notes |
| --- | --- | --- | --- |
| **1.16.1** | `0.7.0` | ✅ **Verified baseline** | Field structure based on Dify 1.16.1 source and real exports; bundled example passes `validate_dsl.js` with 0 errors / 0 warnings |
| 1.17 – 1.21 (latest community release: **1.21.0**, 2026-12-11) | `0.7.0` expected | ⚠️ **Unverified / pending** | Field changes are possible: export a workflow from your target instance, align against `references/version-deltas.md`, then run `validate_dsl.js`. The baseline is only promoted after a real import regression on that version |
| ≤ 1.15.x | < 0.7.0 | ⚠️ Needs downgrade | Export a sample from your target instance to align the fields first; do not use the default templates as-is |

Field-level constraints live in [dify-dsl-compatibility.md](./dify-dsl-compatibility.md).

### Version Confirmation & Skill Updates

**The target Dify version must be stated by the user at stage 0** (ask first if it is missing). If the target version differs from the skill baseline, or the user asks to adapt the skill to a specific Dify version: invoke the [skill-maintenance](./skill-maintenance/SKILL.md) sub-skill (**can be delegated to an agent**). Using a workflow YAML exported from the target instance as evidence, it updates the version docs, templates, validator and examples, runs `npm test`, and records the change in `references/version-deltas.md`; then the main flow resumes. Never guess fields before a target-version sample is available.

## When to Use

**Use when:** the user asks to "generate a Dify workflow DSL", "export a Dify YAML", or "build a Dify workflow"; converting business requirements into an importable Dify DSL file; regenerating DSL from an existing workflow; bulk-generating Dify templates for a business scenario.

**Do not use for:** Dify UI-only operations · developing custom Dify plugins · writing application code that calls the Dify API.

## Installation (Cross-Agent)

One-liner via the [skills.sh](https://skills.sh) registry (installs into your agent's skills directory):

```bash
npx skills add xxxxxxx-h/generate-dsl
```

Or install manually: this is a file-based skill (Markdown + Node.js scripts) with no platform-specific runtime. Copy the skill directory into the skills folder of your agent, keeping the directory name `generate-dsl`:

| Agent | Install location (project / user) |
| --- | --- |
| CodeBuddy | `<project>/.codebuddy/skills/generate-dsl/` or `~/.codebuddy/skills/generate-dsl/` |
| Claude Code | `<project>/.claude/skills/generate-dsl/` or `~/.claude/skills/generate-dsl/` |
| Cursor | `<project>/.cursor/skills/generate-dsl/` or `~/.cursor/skills/generate-dsl/` |
| Codex / others | Put it in the skills directory expected by your agent (keep internal relative paths unchanged) |

> In the commands below, `<skill_dir>` is the `generate-dsl` skill directory (the directory containing this README).

## Repository Layout

```
generate-dsl/
├── SKILL.md                              # Main entry (9-stage flow + Iron Gate + Lite mode + output layout)
├── README.md                             # English README (this file)
├── README.zh-CN.md                       # Chinese README
├── LICENSE                               # MIT
├── dify-dsl-compatibility.md             # Field-level compatibility constraints (single source of truth)
├── references/version-deltas.md          # DSL version dependencies & upgrade procedure
├── skill-maintenance/SKILL.md            # Stage 0.5 (optional): adapt the skill to a user-specified Dify version (delegable to an agent)
├── requirements-clarification/SKILL.md   # Stage 1 (HI Gate)
├── content-enrichment/SKILL.md           # Stage 1.5 (optional): enrich missing data assets per project requirements
├── brainstorm-design/SKILL.md            # Stage 2 (HI Gate)
├── node-definition/SKILL.md              # Stage 3 (HI Gate)
├── prompt-generation/SKILL.md            # Stage 4 (HI Gate)
├── edge-definition/SKILL.md              # Stage 5 (HI Gate)
├── variable-flow/SKILL.md                # Stage 6 (Verification)
├── loop-iteration/SKILL.md               # Stage 6.5 (optional)
├── failure-retry/SKILL.md                # Stage 7 (Verification)
├── dsl-generation/SKILL.md               # Stage 8 (Final HI Gate)
├── templates/
│   ├── README.md                         # Templates and 30 validator checks
│   ├── node-templates.md                 # YAML templates for 18 node types (v0.7.0+)
│   ├── edge-templates.md                 # YAML templates for edges (v0.7.0+)
│   ├── example-simple-workflow.yml       # Complete importable Chatflow example
│   ├── validate_dsl.js                   # Self-check script (30 checks, also usable as a standalone CLI)
│   ├── make_note_node.js                 # Generator for custom-note annotation nodes
│   └── package.json / package-lock.json  # Node dependency (js-yaml)
└── examples/
    └── 全流程示例-售后工单智能标注.md       # Sanitized, fictional end-to-end walkthrough (learning reference)
```

## Workflow Modes

| Mode | Best for | Confirmations | Notes |
| --- | --- | --- | --- |
| **Standard (default)** | Complex requirements / multiple branches / iteration / external HTTP / full reviewable design docs | 6 HI Gates: stages 1–5 and stage 8 | Stage-by-stage confirmation across 9 stages |
| **Lite** | Clear requirements, single workflow, no nested iteration or external HTTP, simple graph | 1 merged design confirmation + 1 final confirmation | Stages 1–5 merged into `design.md` for one approval; stage 6/7 verification and 0 error / 0 warning remain mandatory |

## 9-Stage Flow (Standard Mode)

```
0. Trigger & project triage (Iron Gate; user states the target Dify version)
0.5 Version alignment (optional; when target version ≠ baseline, invoke skill-maintenance to update the skill)
1. Requirements clarification → 01-requirements.md      [HI Gate]
1.5 Content enrichment (optional; enrich dictionaries / specs / data assets per project needs, written to assets/) [HI Gate]
2. Brainstorming              → 02-brainstorm.md        [HI Gate]
3. Node architecture          → 03-nodes.md             [HI Gate]
4. Prompt design              → 04-prompts.md           [HI Gate]
5. Edge mapping               → 05-edges.md             [HI Gate]
6. Variable-flow consistency  → 06-variables.md         [Verification]
6.5 Loop / iteration (optional) → merged into 03 / 05   [Verification]
7. Failure & retry            → 07-failure-retry.md     [Verification]
8. DSL generation & self-check → <workflow-name>.yml    [Final HI Gate] → import into target Dify
```

All artifacts go into a per-session directory:
`<workspace>/dsl_output/<project_name>_<YYYYMMDD_HHmm>/`
(created right after the stage 0 Iron Gate passes; never overwrite previous session directories).

## Content Enrichment (As Required by the Project)

**Stage 1.5 (optional):** when the actual project depends on dictionaries, label taxonomies, glossaries, rule tables, enums, schemas, or sample records that are missing from the workspace, invoke the [content-enrichment](./content-enrichment/SKILL.md) sub-skill first:

1. Inventory gaps and confirm sources/definitions (user-provided files > existing workspace files > authorized internal/public sources > sample-based inference; external sources must record origin and date)
2. Write structured assets to `assets/` under the session directory, keeping generator scripts and validation commands
3. Run automated checks (syntax / fields / primary keys / hierarchy references) plus sample spot-checks
4. Produce `01.5-content-enrichment.md` and obtain explicit user confirmation before stage 2

Skip when there is no data gap and record "no external data gaps" in `01-requirements.md` or `trigger.md`. Never fabricate business data or sources; sample data must be sanitized.

## Usage Example

```text
Using generate-dsl to generate a workflow DSL for "collect & preprocess data".

Requirement: every day at 08:00, pull incremental data from an upstream API, classify
records by industry, validate fields record by record, route invalid records to a manual
review branch, and write everything to the database when all records succeed.
```

For conversation cadence and a full walkthrough, see [examples/全流程示例-售后工单智能标注.md](./examples/全流程示例-售后工单智能标注.md) (all scenarios, dictionaries, data and IDs are fictional).

## Stage 8 Self-Check

```bash
# First time: install js-yaml dependency (Node.js >= 14)
cd <skill_dir>/templates && npm install

# Validate the final DSL produced in this session
node <skill_dir>/templates/validate_dsl.js \
  <workspace>/dsl_output/<project_name>_<YYYYMMDD_HHmm>/<workflow_name>.yml

# Or use the npm script
cd <skill_dir>/templates
npm run validate -- <workspace>/dsl_output/<project_name>_<YYYYMMDD_HHmm>/<workflow_name>.yml

# Quick self-test against the bundled example (expect 0 errors / 0 warnings)
npm run test
```

The validator can also be used as a standalone npm package: the `templates/` directory declares the `dify-dsl-validator` package with a `dify-dsl-validate` CLI (`npm pack` for local install or publish). The repo ships a GitHub Actions workflow (`.github/workflows/ci.yml`) that runs `npm ci && npm test` on Node 18 and 20.

## Hard Constraints at a Glance

| Constraint | Rule |
| --- | --- |
| Iron Law | Do not advance to the next stage without a stage document on disk and explicit user confirmation (Lite mode follows the merged-confirmation rule) |
| HI Gate | Standard mode: stages 1–5 and stage 8; Lite mode: merged design confirmation and stage 8. Wait for an explicit "confirm / OK" from the user |
| HTTP three-step pattern | External HTTP must use native `http-request` → `code` response validation (outputs `is_valid`) → `if-else` routing; no `import requests` inside `code` nodes; no dangling failure branches |
| No nesting | `iteration-in-iteration` / `loop-in-loop` are hard constraints enforced by the validator; use the flatten pattern instead |
| Edge fields | `data` contains only `isInIteration` / `iteration_id` / `sourceType` / `targetType`; **never** write `isInLoop` / `loop_id` |
| Description & notes | `app.description` holds a one-line summary; long explanations go into `custom-note` annotation nodes |
| Secrets | Leave API keys / passwords / tokens empty; users configure them in the Dify console |
| Data & version evidence | Target Dify version must be stated by the user; if it differs from the baseline, update the skill via `skill-maintenance`; missing data must be written, validated and confirmed via `content-enrichment` |
| Deliverable | The stage 8 `<workflow-name>.yml` is the final deliverable and imports directly into Dify |

## Limitations & Scope

- **Static validation ≠ correct runtime behavior**: `validate_dsl.js` checks known hard constraints such as DSL structure, node/edge envelopes, variable traceability, branch closure, and code-node signature. It **cannot** prove that import will succeed or that runtime output is correct. Import into the target Dify instance and run an end-to-end regression with real inputs (including failure branches).
- **`0 error / 0 warning` only means the known rule set passed**: the rules come from Dify 1.16.1 testing and source checks; fields added or changed in newer versions may not be covered yet.
- **Version tracking requires maintenance**: after a Dify upgrade, the user states the target version and exports a workflow sample from the target instance; invoke the `skill-maintenance` sub-skill (delegable to an agent) to follow the "Version Upgrade Procedure" in `references/version-deltas.md` and update templates, validator and docs.
- **All example data is fictional**: scenarios, dictionaries, place names, and IDs in `examples/` and `templates/` are sanitized or fictional, used only to demonstrate the skill workflow.

## Ideas & Contact

Issues, PRs and new ideas are all welcome. Whether it is a bug report, an adaptation for a newer Dify version, a new stage or data-enrichment idea, or a real workflow this skill helped you build — open an Issue/Discussion here, or just email me directly: **2064640013@qq.com**. Happy to exchange ideas and improve the skill together.

## License

[MIT](./LICENSE)

The only license requirement is to retain `LICENSE` and the copyright notice (standard MIT). Beyond that, attribution is a community courtesy, not a license condition: if you reuse or republish this skill commercially, a link back to https://github.com/xxxxxxx-h/generate-dsl is appreciated. See [NOTICE](./NOTICE).
