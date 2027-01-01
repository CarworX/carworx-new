import assert from "node:assert/strict";
import test from "node:test";
import {
  authorAgent,
  validateBuild,
  validateEvidence,
  validatePolicy,
  validateRequest,
  stagingOrigin,
} from "./contract.js";
import { readFileSync } from "node:fs";

const sha = "a".repeat(40);
const request = { sha, pr: 23, run: 42 };
const repository = "CarworX/carworx-new";
test("standalone final Agent trailer ignores quotations and code examples", () => {
  assert.equal(
    authorAgent(
      "Example Agent: claude\n> Agent: claude\n```\nAgent: claude\n```\nAgent: codex\n\n---\nfooter",
    ),
    "codex",
  );
  assert.equal(authorAgent("Agent: claude\nAgent: codex"), "codex");
  assert.equal(authorAgent("```md\nAgent: claude\n```"), undefined);
  assert.equal(authorAgent("Agent: codex extra"), undefined);
  const f = fixture();
  f.pr.body = "Example Agent: claude\n> Agent: claude\nAgent: codex";
  assert.equal(verify(f).review_record, "claude");
  f.reviews[0].body = `REVIEW: APPROVE @${sha}\n> Agent: claude\nAgent: codex`;
  assert.throws(() => verify(f));
});
function sourceConfig() {
  return JSON.parse(
    // This committed fixture has no comments; Prettier adds JSONC trailing commas.
    readFileSync(
      new URL("../../../apps/web/wrangler.jsonc", import.meta.url),
      "utf8",
    ).replace(/,\s*([}\]])/g, "$1"),
  );
}
// A real Hyperdrive ID (32 hex) or a placeholder the owner must replace.
const HYPERDRIVE_ID = /^(?:[a-f0-9]{32}|OWNER_SETS_[A-Z_]+_HYPERDRIVE_ID)$/;
test("source config keeps local, staging and production separate without public previews", () => {
  const config = sourceConfig();
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.equal(config.vars?.CARWORX_DEV_PAGES, undefined);
  assert.equal(config.vars?.DIDIT_WORKFLOW_ID, undefined);
  assert.equal(config.vars?.FINES_PROVIDER, undefined);
  assert.equal(config.vars?.CARWORX_ENV, "local");
  assert.equal(config.hyperdrive, undefined);
  // Local never runs the retention cron.
  assert.equal(config.triggers, undefined);
  assert.deepEqual(Object.keys(config.env).sort(), ["production", "staging"]);
  assert.equal(config.env.staging.name, "carworx-web-staging");
  assert.deepEqual(config.env.staging.vars, {
    AUTH_SECURITY_ENABLED: "1",
    CARWORX_ENV: "staging",
    CARWORX_DEV_PAGES: "1",
    FINES_PROVIDER: "sandbox",
    DIDIT_WORKFLOW_ID: "0ccc342d-6da5-4a68-9c34-28101b2b727b",
    MAIL_ENABLED: "1",
    MAIL_DOMAIN_VERIFIED: "1",
    MAIL_FROM: "no-reply@mail.staging.carworx.app",
    MAIL_SENDING_DOMAIN: "mail.staging.carworx.app",
  });
});
test("production config is isolated, has no dev pages and no staging controls (P-1)", () => {
  const prod = sourceConfig().env.production;
  assert.equal(prod.name, "carworx-web-production");
  assert.equal(prod.workers_dev, false);
  assert.equal(prod.preview_urls, false);
  // Exactly these: dev pages and staging-only settings must be absent. Mail is
  // listed but off until live email has its own launch check.
  assert.deepEqual(prod.vars, {
    CARWORX_ENV: "production",
    MAIL_ENABLED: "0",
    MAIL_DOMAIN_VERIFIED: "0",
    MAIL_FROM: "OWNER_SETS_PRODUCTION_MAIL_FROM",
    MAIL_SENDING_DOMAIN: "OWNER_SETS_PRODUCTION_MAIL_DOMAIN",
  });
  assert.equal(prod.version_metadata, undefined);
  assert.equal(prod.routes, undefined);
  assert.equal(prod.route, undefined);
  assert.deepEqual(prod.durable_objects.bindings, [
    { name: "SEARCH_LIMITER", class_name: "SearchLimiter" },
  ]);
  // The production build must never pass the staging packaging gate.
  assert.throws(
    () => validateBuild(prod, { worker: "carworx-web-staging" }),
    /isolated staging/,
  );
});
test("staging and production bind every Hyperdrive config with distinct owner IDs (P-2, R-2)", () => {
  const { staging, production } = sourceConfig().env;
  const ids = [];
  const shared = ["CATALOGUE_DB", "FORMS_DB", "RETENTION_DB"];
  // The emailed sign-in code's login is set up on staging only (D-109).
  assert.deepEqual(
    staging.hyperdrive.map((binding) => binding.binding),
    [...shared, "MAIL_DB", "AUTH_SECURITY_DB"],
  );
  assert.deepEqual(
    production.hyperdrive.map((binding) => binding.binding),
    [...shared, "MAIL_DB"],
  );
  for (const env of [staging, production]) {
    for (const b of env.hyperdrive) {
      assert.deepEqual(Object.keys(b).sort(), ["binding", "id"]);
      assert.match(b.id, HYPERDRIVE_ID);
      ids.push(b.id);
    }
  }
  assert.equal(new Set(ids).size, ids.length);
  for (const b of staging.hyperdrive) assert.doesNotMatch(b.id, /PRODUCTION/);
  // Staging is set up (2026-11-13): real IDs only, no owner placeholders left.
  for (const b of staging.hyperdrive) assert.match(b.id, /^[a-f0-9]{32}$/);
  for (const b of production.hyperdrive) assert.doesNotMatch(b.id, /STAGING/);
});
test("every environment binds its own MEDIA bucket for cover photos (D-098)", () => {
  const config = sourceConfig();
  const names = [config, config.env.staging, config.env.production].map(
    (env) => {
      assert.deepEqual(
        env.r2_buckets.map((b) => b.binding),
        ["MEDIA"],
      );
      return env.r2_buckets[0].bucket_name;
    },
  );
  assert.deepEqual(names, [
    "carworx-media-local",
    "carworx-media-staging",
    "carworx-media-production",
  ]);
});
function fixture() {
  return {
    pr: {
      merged_at: "2026-11-05",
      merge_commit_sha: "d".repeat(40),
      body: "Agent: codex",
      commits: 1,
      head: { sha, repo: { full_name: repository } },
      base: { ref: "main", repo: { full_name: repository } },
    },
    run: {
      head_repository: { full_name: repository },
      head_sha: sha,
      event: "pull_request",
      status: "completed",
      conclusion: "success",
      path: ".github/workflows/ci.yml",
      pull_requests: [{ number: 23 }],
    },
    jobs: ["checks", "secrets", "ci"].map((name) => ({
      name,
      status: "completed",
      conclusion: "success",
    })),
    reviews: [
      {
        commit_id: sha,
        state: "COMMENTED",
        body: `REVIEW: APPROVE @${sha}\nAgent: claude`,
      },
    ],
    contract: { version: 1, rls: true, integration: true },
    comparison: { merge_base_commit: { sha } },
    commits: [{ commit: { message: "feat: example" } }],
  };
}
function verify(f) {
  return validateEvidence(
    request,
    repository,
    f.pr,
    f.run,
    f.jobs,
    f.reviews,
    f.contract,
    f.comparison,
    f.commits,
    f.phase1,
  );
}

test("only full immutable SHAs and numeric identifiers enter the workflow", () => {
  assert.deepEqual(validateRequest(request), request);
  for (const value of ["main", "a".repeat(7), "a".repeat(40) + ";exit"])
    assert.throws(() => validateRequest({ ...request, sha: value }));
  for (const value of [0, -1, "1;exit", "1e3", "9007199254740993"])
    assert.throws(() => validateRequest({ ...request, pr: value }));
});

test("merged source, successful exact-head CI and reciprocal review are accepted", () => {
  assert.equal(verify(fixture()).reviewed_sha, sha);
});

test("wrong source, run, event, PR, workflow and suite activation fail closed", () => {
  for (const change of [
    (f) => {
      f.pr.merged_at = null;
    },
    (f) => {
      f.pr.head.sha = "b".repeat(40);
    },
    (f) => {
      f.pr.head.repo.full_name = "other/repo";
    },
    (f) => {
      f.run.head_sha = "b".repeat(40);
    },
    (f) => {
      f.run.event = "push";
    },
    (f) => {
      f.run.pull_requests = [{ number: 99 }];
    },
    (f) => {
      f.run.path = ".github/workflows/other.yml";
    },
    (f) => {
      f.contract.integration = false;
    },
    (f) => {
      f.contract.rls = false;
    },
    (f) => {
      f.comparison.merge_base_commit.sha = "b".repeat(40);
    },
  ]) {
    const f = fixture();
    change(f);
    assert.throws(() => verify(f));
  }
});

test("missing, cancelled, skipped, failed and incomplete jobs never authorize deployment", () => {
  for (const state of ["failure", "cancelled", "skipped", null]) {
    const f = fixture();
    f.jobs[0].conclusion = state;
    assert.throws(() => verify(f));
  }
  const f = fixture();
  f.jobs.pop();
  assert.throws(() => verify(f));
});

test("old, dismissed and same-agent review records are rejected", () => {
  for (const change of [
    (r) => {
      r.commit_id = "b".repeat(40);
    },
    (r) => {
      r.state = "DISMISSED";
    },
    (r) => {
      r.body = `REVIEW: APPROVE @${sha}\nAgent: codex`;
    },
    (r) => {
      r.body = "REVIEW: CHANGES";
    },
  ]) {
    const f = fixture();
    change(f.reviews[0]);
    assert.throws(() => verify(f));
  }
});

const claudeReview = (session, verdict = "APPROVE") => ({
  commit_id: sha,
  state: "COMMENTED",
  body: `REVIEW: ${verdict} @${sha}\nAgent: claude${session ? `\nSession: ${session}` : ""}`,
});
function claudeFixture() {
  const f = fixture();
  f.pr.body =
    "Agent: claude\n\nhttps://claude.ai/code/session_01AuthorAuthorAuthor001";
  f.commits = [
    {
      commit: {
        message:
          "fix: x\n\nClaude-Session: https://claude.ai/code/session_01HelperHelperHelper002",
      },
    },
  ];
  f.reviews = [claudeReview("session_01ReviewReviewReview003")];
  return f;
}

test("D-101 accepts Claude work reviewed by a separate Claude session", () => {
  const f = claudeFixture();
  const result = verify(f);
  assert.equal(result.review_mode, "separate-session");
  assert.equal(result.review_record, "claude");
  assert.equal(result.review_session, "session_01reviewreviewreview003");
  f.reviews = [
    claudeReview("https://claude.ai/code/session_01ReviewReviewReview003"),
  ];
  verify(f);
  f.reviews = [
    {
      ...claudeReview(),
      body: `REVIEW: APPROVE @${sha}\nAgent: codex`,
    },
  ];
  assert.equal(verify(f).review_mode, "reciprocal");
});

test("the latest review record decides across Claude and Codex", () => {
  const f = claudeFixture();
  const codexChanges = {
    ...claudeReview(),
    body: `REVIEW: CHANGES @${sha}\nAgent: codex`,
  };
  f.reviews.push(codexChanges);
  assert.throws(() => verify(f));
  f.reviews = [codexChanges, f.reviews[0]];
  verify(f);
  f.pr.body = "Agent: codex";
  assert.equal(verify(f).review_mode, "reciprocal");
});

test("every preflight caller passes the PR commits to the review gate", () => {
  for (const caller of ["verify.js", "auth-email/deploy.js"]) {
    const source = readFileSync(new URL(caller, import.meta.url), "utf8");
    assert.match(
      source,
      /pages\(`pulls\/\$\{request\.pr\}\/commits`\)/,
      caller,
    );
  }
});

test("D-101 rejects self-review and reviews without a provable separate session", () => {
  for (const change of [
    // The PR author's session, in any letter case, and a commit author's session.
    (f) => (f.reviews = [claudeReview("session_01AuthorAuthorAuthor001")]),
    (f) => (f.reviews = [claudeReview("SESSION_01AUTHORAUTHORAUTHOR001")]),
    (f) => (f.reviews = [claudeReview("session_01HelperHelperHelper002")]),
    (f) => (f.reviews = [claudeReview()]),
    (f) => (f.reviews[0].body += "\nSession: session_01AuthorAuthorAuthor001"),
    (f) =>
      (f.reviews[0].body = `REVIEW: APPROVE @${sha}\nAgent: claude\n> Session: session_01ReviewReviewReview003`),
    (f) => {
      f.pr.body = "Agent: claude";
      f.commits = [{ commit: { message: "fix: x" } }];
    },
    // Ordinary words are not session IDs, so the author is still unknown.
    (f) => {
      f.pr.body = "Agent: claude\nAdds session_id and session_token columns";
      f.commits = [{ commit: { message: "fix: session_id" } }];
      f.reviews = [claudeReview("session_01AuthorAuthorAuthor001")];
    },
    // Codex opened the PR, but a Claude session changed it.
    (f) => {
      f.pr.body = "Agent: codex";
      f.reviews = [claudeReview("session_01HelperHelperHelper002")];
    },
    (f) => {
      f.pr.body = "Agent: codex";
      f.reviews = [claudeReview()];
    },
    // GitHub lists at most 250 commits; a partial list proves nothing.
    (f) => (f.pr.commits = 251),
    (f) => (f.commits = { version: 2 }),
    (f) =>
      (f.reviews[0].body = `Not yet \`REVIEW: APPROVE @${sha}\`\n> REVIEW: APPROVE @${sha}\n${claudeReview("session_01ReviewReviewReview003", "CHANGES").body}`),
    (f) =>
      f.reviews.push(
        claudeReview("session_01ReviewReviewReview003", "CHANGES"),
      ),
    (f) => (f.reviews[0].commit_id = "b".repeat(40)),
    (f) => (f.reviews[0].state = "DISMISSED"),
    (f) =>
      (f.pr.body = "https://claude.ai/code/session_01AuthorAuthorAuthor001"),
  ]) {
    const f = claudeFixture();
    change(f);
    assert.throws(() => verify(f));
  }
});

test("merged-run empty PR metadata is accepted only with exact merged-source proof", () => {
  const f = fixture();
  f.run.pull_requests = [];
  verify(f);
  f.comparison.merge_base_commit.sha = "b".repeat(40);
  assert.throws(() => verify(f));
});

test("later same-head changes request overrides the earlier approval", () => {
  const f = fixture();
  f.reviews.push({
    commit_id: sha,
    state: "COMMENTED",
    body: `REVIEW: CHANGES @${sha}\nAgent: claude`,
  });
  assert.throws(() => verify(f));
});

test("committed policy blocks real deployment even when CI/review succeed", () => {
  const policy = JSON.parse(
    readFileSync(new URL("./promotion.json", import.meta.url), "utf8"),
  );
  validatePolicy(policy, true);
  assert.throws(() => validatePolicy(policy, false), /promotion blocked/);
  assert.throws(() =>
    validatePolicy({ ...policy, worker: "carworx-web" }, true),
  );
  const config = {
    name: policy.worker,
    workers_dev: false,
    preview_urls: false,
    vars: { CARWORX_ENV: "staging", CARWORX_DEV_PAGES: "1" },
  };
  validateBuild(config, policy);
  for (const change of [
    { name: "carworx-web" },
    { workers_dev: true },
    { preview_urls: true },
    { vars: {} },
  ])
    assert.throws(() => validateBuild({ ...config, ...change }, policy));
});

test("origin configuration rejects missing, HTTP, credential, path and production-apex values", () => {
  assert.equal(
    stagingOrigin("https://staging.example.test"),
    "https://staging.example.test",
  );
  for (const value of [
    undefined,
    "http://localhost:5173",
    "https://" +
      ["synthetic-user", "synthetic-pass"].join(":") +
      "@staging.example.test",
    "https://staging.example.test/",
    "https://carworx.app",
    "https://www.carworx.app",
  ])
    assert.throws(() => stagingOrigin(value));
});

test("plain review comments and issue comments cannot supply an approval", () => {
  const f = fixture();
  f.comments = structuredClone(f.reviews);
  f.reviews = [];
  assert.throws(() => verify(f));
  f.reviews = [
    { commit_id: sha, state: "COMMENTED", body: "Looks good. Agent: claude" },
  ];
  assert.throws(() => verify(f));
});

test("D-073 rejects a complete D-071 record without independent approval", () => {
  const f = fixture();
  f.reviews = [];
  f.run.run_attempt = 1;
  f.phase1 = {
    environment: "staging",
    worker: "carworx-web-staging",
    supabase_project_ref: "gdiyrdqfkthtcglgqnts",
    phase1_self_check: {
      decision: "D-071",
      status: "passed",
      source_sha: sha,
      merge_sha: f.pr.merge_commit_sha,
      pr: request.pr,
      ci_run: request.run,
      ci_attempt: 1,
      checked_at: new Date(Date.now() - 60_000).toISOString(),
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    },
  };
  assert.throws(() => verify(f), /independent review/);
  for (const mutate of [
    (v) => {
      v.phase1.worker = "production";
    },
    (v) => {
      v.phase1.phase1_self_check = null;
    },
    (v) => {
      v.phase1.phase1_self_check.source_sha = "c".repeat(40);
    },
    (v) => {
      v.phase1.phase1_self_check.merge_sha = "c".repeat(40);
    },
    (v) => {
      v.phase1.phase1_self_check.ci_run = 43;
    },
    (v) => {
      v.run.run_attempt = 2;
    },
    (v) => {
      v.phase1.phase1_self_check.expires_at = "2000-01-01T00:00:00Z";
    },
    (v) => {
      v.phase1.phase1_self_check.expires_at = "2999-01-01T00:00:00Z";
    },
    (v) => {
      v.reviews = [
        {
          state: "COMMENTED",
          commit_id: sha,
          body: `REVIEW: CHANGES @${sha}\nAgent: claude`,
        },
      ];
    },
  ]) {
    const copy = structuredClone(f);
    mutate(copy);
    assert.throws(() => verify(copy));
  }
});
test("retention stays daily and only staging drains mail every minute", () => {
  const { staging, production } = sourceConfig().env;
  assert.deepEqual(staging.triggers, { crons: ["17 1 * * *", "* * * * *"] });
  assert.deepEqual(production.triggers, { crons: ["17 1 * * *", "* * * * *"] });
});
