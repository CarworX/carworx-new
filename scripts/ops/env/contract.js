export function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

// Agent trailers are an agreed same-account convention, not cryptographic identity.
// Ignore examples in fenced code and quotations; the last standalone trailer wins.
function lastTrailer(body, pattern) {
  let fence;
  let value;
  for (const line of (body ?? "").split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length)
        fence = undefined;
      continue;
    }
    if (fence) continue;
    const match = pattern.exec(line);
    if (match) value = match[1].toLowerCase();
  }
  return value;
}

export function authorAgent(body) {
  return lastTrailer(body, /^ {0,3}Agent:[ \t]*(claude|codex)[ \t]*$/i);
}

// The last standalone REVIEW line decides; quoted or inline approvals do not.
function reviewVerdict(body) {
  return lastTrailer(body, /^ {0,3}REVIEW:[ \t]*(\S.*?)[ \t]*$/i)?.replace(
    /[ \t]*@/,
    " @",
  );
}

export function reviewSession(body) {
  return lastTrailer(
    body,
    /^ {0,3}Session:[ \t]*(?:https:\/\/claude\.ai\/code\/)?(session_[a-z0-9]{20,})[ \t]*$/i,
  );
}

// Every Claude session named in the PR body or its commits counts as an author.
// Real IDs are long, so words such as session_id never count as one.
function authorSessions(pr, commits) {
  const text = [pr.body, ...commits.map((c) => c.commit?.message)].join("\n");
  return new Set(
    (text.match(/session_[a-z0-9]{20,}/gi) ?? []).map((id) => id.toLowerCase()),
  );
}

export function validateRequest({ sha, pr, run }) {
  requireCondition(
    /^[a-f0-9]{40}$/.test(sha),
    "A full reviewed SHA is required",
  );
  for (const value of [pr, run]) {
    requireCondition(
      /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value)),
      "Invalid PR or CI run identifier",
    );
  }
  return { sha, pr: Number(pr), run: Number(run) };
}

export function validateEvidence(
  request,
  repository,
  pr,
  run,
  jobs,
  reviews,
  contract,
  comparison,
  commits,
) {
  requireCondition(
    pr.merged_at &&
      /^[a-f0-9]{40}$/.test(pr.merge_commit_sha ?? "") &&
      pr.base?.ref === "main" &&
      pr.base?.repo?.full_name === repository &&
      pr.head?.repo?.full_name === repository &&
      pr.head?.sha === request.sha,
    "Source must be the exact head of a merged main PR",
  );
  requireCondition(
    comparison?.merge_base_commit?.sha === request.sha,
    "Reviewed source must be in main history",
  );
  requireCondition(
    run.head_sha === request.sha &&
      run.event === "pull_request" &&
      run.status === "completed" &&
      run.conclusion === "success" &&
      run.path === ".github/workflows/ci.yml" &&
      run.head_repository?.full_name === repository &&
      Array.isArray(run.pull_requests) &&
      (run.pull_requests.length === 0 ||
        run.pull_requests.some((p) => p.number === request.pr)),
    "Successful matching K1 PR run required",
  );
  requireCondition(
    jobs.length === 3 &&
      ["checks", "secrets", "ci"].every((name) =>
        jobs.some(
          (j) =>
            j.name === name &&
            j.status === "completed" &&
            j.conclusion === "success",
        ),
      ),
    "All three latest K1 jobs must succeed",
  );
  requireCondition(
    contract.version === 1 &&
      contract.rls === true &&
      contract.integration === true,
    "Phase 1 RLS and Auth suites must be required",
  );
  const author = authorAgent(pr.body);
  // D-101: Claude may review Claude's work, but only from a separate session.
  const reviewers =
    author === "claude"
      ? ["claude", "codex"]
      : author === "codex"
        ? ["claude"]
        : [];
  const latestReview = reviews
    .filter(
      (r) =>
        r.commit_id === request.sha &&
        ["COMMENTED", "APPROVED", "CHANGES_REQUESTED"].includes(r.state) &&
        reviewers.includes(authorAgent(r.body)),
    )
    .at(-1);
  const reviewer = authorAgent(latestReview?.body);
  const approves =
    latestReview &&
    latestReview.state !== "CHANGES_REQUESTED" &&
    reviewVerdict(latestReview.body) === `approve @${request.sha}`;
  requireCondition(approves, "Exact-head independent review record required");
  const sameAgent = reviewer === author;
  const session = reviewSession(latestReview.body);
  if (reviewer === "claude") {
    requireCondition(
      Array.isArray(commits) &&
        commits.length > 0 &&
        commits.length === pr.commits,
      "Complete PR commit list required",
    );
    // Codex may have started a PR that a Claude session later changed.
    const authors = authorSessions(pr, commits);
    requireCondition(
      authors.size > 0 ? session && !authors.has(session) : !sameAgent,
      "Claude review must come from a session that did not write the change",
    );
  }
  return {
    reviewed_sha: request.sha,
    main_merge_sha: pr.merge_commit_sha,
    pr: request.pr,
    ci_run: request.run,
    required_suites: { rls: true, integration: true },
    jobs: "passed",
    review_mode: sameAgent ? "separate-session" : "reciprocal",
    review_record: reviewer,
    review_session: session,
  };
}

export function validatePolicy(policy, dryRun) {
  requireCondition(
    policy.version === 2 &&
      policy.environment === "staging" &&
      policy.worker === "carworx-web-staging" &&
      policy.supabase_project_ref === "gdiyrdqfkthtcglgqnts",
    "Unexpected staging target",
  );
  requireCondition(
    Array.isArray(policy.blockers) &&
      ["blocked", "ready"].includes(policy.promotion),
    "Invalid promotion policy",
  );
  if (!dryRun)
    requireCondition(
      policy.promotion === "ready" && policy.blockers.length === 0,
      "K2 promotion blocked: recipient controls and owner setup need reviewed evidence",
    );
}

export function validateBuild(config, policy) {
  requireCondition(
    config.name === policy.worker &&
      config.workers_dev === false &&
      config.preview_urls === false &&
      config.vars?.CARWORX_DEV_PAGES === "1" &&
      config.vars?.CARWORX_ENV === "staging",
    "Build did not select the isolated staging environment",
  );
}

export function stagingOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Missing or invalid STAGING_APP_ORIGIN");
  }
  requireCondition(
    url.protocol === "https:" &&
      url.origin === value &&
      !["carworx.app", "www.carworx.app", "localhost", "127.0.0.1"].includes(
        url.hostname,
      ),
    "STAGING_APP_ORIGIN must be a dedicated HTTPS origin",
  );
  return url.origin;
}
