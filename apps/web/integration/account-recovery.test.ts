import { createDecipheriv, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  asUser,
  attr,
  Browser,
  createConfirmedUser,
  createOrganisation,
  jwtClaims,
  makePlatformAdmin,
  PASSWORD,
  setMembership,
  signIn,
  sql,
  sqlRows,
  stack,
  totp,
  workerEnv,
} from "./harness";

/** C4: backup codes, the email code, the admin reset and the team rule. */
const STEP = "/sign-in/security-code";
const SEED_FIXED_PAGE = "/business/highveld-spur-auto-works-gauteng";

async function enrol(browser: Browser, returnTo = "/account/security") {
  await browser.send(`${STEP}?returnTo=${encodeURIComponent(returnTo)}`);
  const started = await browser.send(STEP, {
    form: { intent: "enrol", returnTo },
  });
  const secret = attr(started.body, "data-totp-secret") ?? "";
  const factorId =
    /name="factorId" value="([^"]+)"/.exec(started.body)?.[1] ?? "";
  const done = await browser.send(STEP, {
    form: { intent: "verify", factorId, code: totp(secret), returnTo },
  });
  expect(done.status).toBe(302);
  return { secret, factorId };
}
const codesIn = (body: string) =>
  [...body.matchAll(/<li>([A-Z0-9]{4}(?:-[A-Z0-9]{4}){3})<\/li>/g)].map(
    (m) => m[1] ?? "",
  );
const factors = (id: string) =>
  sqlRows(
    `select count(*) from auth.mfa_factors where user_id = '${id}' and status = 'verified'`,
  )[0];
const problem = (body: string) => attr(body, "data-problem");

describe("backup codes", () => {
  it("get somebody back in, once, and never raise the session", async () => {
    const user = await createConfirmedUser("codes");
    const phone = await signIn(user.email);
    // No app yet: the page asks for one first.
    expect((await phone.send("/account/backup-codes")).location).toBe(
      `${STEP}?returnTo=%2Faccount%2Fbackup-codes`,
    );
    await enrol(phone);
    expect((await phone.send("/account/security")).body).toContain(
      'data-backup-codes="0"',
    );
    await phone.send("/account/backup-codes");
    const made = await phone.send("/account/backup-codes", { form: {} });
    expect(made.headers.get("Cache-Control")).toBe("private, no-store");
    const codes = codesIn(made.body);
    expect(new Set(codes).size).toBe(8);
    // Shown once.
    expect(codesIn((await phone.send("/account/backup-codes")).body)).toEqual(
      [],
    );
    expect((await phone.send("/account/security")).body).toContain(
      'data-backup-codes="8"',
    );

    const lost = await signIn(user.email);
    // Only the password so far: no new codes, on the page or the API.
    expect((await lost.send("/account/backup-codes")).status).toBe(302);
    const api = asUser(lost.session().access_token);
    expect((await api.rpc("create_recovery_codes")).error?.code).toBe("PT403");
    expect((await lost.send(STEP)).body).toContain("/sign-in/backup-code");
    expect((await lost.send("/sign-in/backup-code")).status).toBe(200);
    const use = (password: string, code: string) =>
      lost.send("/sign-in/backup-code", {
        form: { intent: "use", password, code },
      });
    const wrongPassword = await use("not-the-password", codes[0] ?? "");
    const wrongCode = await use(PASSWORD, "AAAA-AAAA-AAAA-AAAA");
    expect([wrongPassword.status, wrongCode.status]).toEqual([400, 400]);
    expect(problem(wrongPassword.body)).toBe("wrong");
    expect(problem(wrongCode.body)).toBe("wrong");
    expect(factors(user.id)).toBe("1");

    // Typed without dashes and in small letters.
    const used = await use(
      PASSWORD,
      (codes[0] ?? "").replaceAll("-", "").toLowerCase(),
    );
    expect(used.location).toBe(
      `${STEP}?reset=1&returnTo=%2Faccount%2Fsecurity`,
    );
    expect(jwtClaims(lost.session().access_token)["aal"]).toBe("aal1");
    expect(factors(user.id)).toBe("0");
    expect((await lost.send(used.location ?? "")).body).toContain(
      'data-state="reset"',
    );
    // The other device is out, and the rest of the set is gone.
    expect((await phone.send("/account/security")).status).toBe(302);
    expect((await use(PASSWORD, codes[1] ?? "")).status).toBe(400);
    expect(
      sqlRows(
        `select event from private.security_notices where user_id = '${user.id}' order by created_at`,
      ),
    ).toEqual(["codes_created", "code_used"]);
    await enrol(lost);
  });
});

describe("every sign-in for someone with an authenticator app", () => {
  // Business pages are read with the catalogue login.
  const password = randomBytes(24).toString("hex");
  const url = new URL(stack.dbUrl);
  url.username = "catalogue_server";
  url.password = password;
  beforeAll(() => {
    const until = new Date(Date.now() + 10 * 60_000).toISOString();
    sql(
      `alter role catalogue_server password '${password}' valid until '${until}'`,
    );
  });
  afterAll(() => {
    sql("alter role catalogue_server password null");
  });

  it("asks for the code before any page or API read, then goes where they were heading", async () => {
    const user = await createConfirmedUser("everytime");
    const first = await signIn(user.email);
    const { secret, factorId } = await enrol(first);

    const next = new Browser({
      ...workerEnv,
      CATALOGUE_DB: { connectionString: url.toString() },
    });
    await next.send("/sign-in");
    const signedIn = await next.send("/sign-in", {
      form: { intent: "password", email: user.email, password: PASSWORD },
    });
    expect(signedIn.location).toBe(`${STEP}?returnTo=`);
    for (const path of ["/account", "/account/saved", "/my-business"]) {
      expect((await next.send(path)).location).toBe(
        `${STEP}?returnTo=${encodeURIComponent(path)}`,
      );
    }
    // The sign-in page sends them on to the code, not round in a circle.
    expect((await next.send("/sign-in")).location).toBe(`${STEP}?returnTo=`);
    expect((await next.send("/")).body).not.toContain('href="/account"');
    const api = asUser(next.session().access_token);
    const read = await api.from("profiles").select("id");
    expect([read.status, read.error?.message]).toEqual([
      403,
      "two_step_required",
    ]);

    // Half signed in, a business page shows its reviews as to any visitor.
    const businessPage = await next.send(SEED_FIXED_PAGE);
    expect(businessPage.status).toBe(200);
    expect(businessPage.body).not.toContain("load the reviews");
    // Google sign-in records the accepted terms before the code page.
    const terms = await api.rpc("accept_account_terms", {
      p_version: "account-terms-v1",
    });
    expect(terms.error).toBeNull();
    expect((await next.send(STEP)).status).toBe(200);
    const done = await next.send(STEP, {
      form: { intent: "verify", factorId, code: totp(secret), returnTo: "" },
    });
    expect(done.location).toBe("/");
    expect((await next.send("/account")).status).toBe(200);
    const after = asUser(next.session().access_token);
    expect((await after.from("profiles").select("id")).error).toBeNull();
    // Signing out from the half-way point works too.
    const half = await signIn(user.email);
    expect((await half.send("/sign-out", { form: {} })).status).toBe(302);
  });
});

describe("a business that asks its team for two-step sign-in", () => {
  it("is set by the owner, closes the business until they use their app, and can't be turned off", async () => {
    const boss = await createConfirmedUser("rule-owner");
    const staff = await createConfirmedUser("rule-staff");
    const org = await createOrganisation("Rule Motors");
    await setMembership(org, boss.id, "active");
    sql(
      `update public.memberships set role = 'owner' where user_id = '${boss.id}'`,
    );
    await setMembership(org, staff.id, "active");
    const owner = await signIn(boss.email);
    const page = `/my-business/setup/security/start?org=${org}`;
    expect((await owner.send(page)).body).toContain("Managers and staff");
    const saved = await owner.send(page, {
      form: { intent: "save", teamSecurity: "everyone" },
    });
    expect(saved.status).toBe(302);
    const member = await signIn(staff.email);
    // Still their business, though the rule hides it.
    const again = new Browser();
    await again.send("/sign-in");
    expect(
      (
        await again.send("/sign-in", {
          form: {
            intent: "password",
            email: staff.email,
            password: PASSWORD,
            returnTo: "",
          },
        })
      ).location,
    ).toBe("/my-business");
    const home = await member.send("/my-business");
    expect(home.body).toContain("data-needs-two-step");
    expect(home.body).not.toContain("Rule Motors");
    expect((await member.send(page)).status).not.toBe(200);

    const { factorId } = await enrol(member, "/my-business");
    const open = await member.send("/my-business");
    expect(open.body).not.toContain("data-needs-two-step");
    expect(open.body).toContain("Rule Motors");

    const security = await member.send("/account/security");
    expect(security.body).toContain("Required by Rule Motors (synthetic)");
    const off = await member.send("/account/security", {
      form: { intent: "remove-factor", factorId },
    });
    expect(off.status).not.toBe(200);
    expect(factors(staff.id)).toBe("1");
    // The owner isn't covered by their own rule.
    expect((await owner.send("/account/security")).body).not.toContain(
      "Required by",
    );
  });
});

describe("an admin reset", () => {
  it("needs a listed admin with their app, a reason and somebody else's account", async () => {
    const lost = await createConfirmedUser("reset-lost");
    const boss = await createConfirmedUser("reset-admin");
    makePlatformAdmin(boss.id);
    const theirs = await signIn(lost.email);
    await enrol(theirs);
    expect((await theirs.send("/admin/two-step")).status).toBe(404);

    const admin = await signIn(boss.email);
    expect((await admin.send("/admin/two-step")).status).toBe(302);
    await enrol(admin, "/admin");
    await admin.send("/admin/two-step");
    const find = (email: string) =>
      admin.send("/admin/two-step", { form: { intent: "find", email } });
    expect(problem((await find("nobody@example.test")).body)).toBe("not_found");
    expect((await find(boss.email)).body).toContain("This is your own account");
    const found = await find(lost.email.toUpperCase());
    expect(attr(found.body, "data-account")).toBe(lost.id);
    const reset = (form: Record<string, string>) =>
      admin.send("/admin/two-step", {
        form: { intent: "reset", user: lost.id, ...form },
      });
    const reason = "Called the number on the account";
    expect((await reset({ reason })).status).toBe(400);
    expect((await reset({ reason: "x", checked: "on" })).status).toBe(400);
    expect((await reset({ user: boss.id, reason, checked: "on" })).status).toBe(
      400,
    );
    expect(factors(lost.id)).toBe("1");
    expect((await reset({ reason, checked: "on" })).location).toBe(
      "/admin/two-step?done=1",
    );
    expect(factors(lost.id)).toBe("0");
    expect((await theirs.send("/account/security")).status).toBe(302);
    expect((await admin.send("/admin/audit?table=two_step")).body).toContain(
      "two_step",
    );
  });
});

describe("a code by email", () => {
  const password = randomBytes(24).toString("hex");
  const key = randomBytes(32);
  beforeAll(() => {
    const until = new Date(Date.now() + 10 * 60_000).toISOString();
    sql(
      `alter role auth_security_server password '${password}' valid until '${until}'`,
    );
  });
  afterAll(() => {
    sql("alter role auth_security_server password null");
    // The database tests count what waits in the outbox.
    sql(
      "delete from private.mail_outbox where logical_key like 'mfa%' or logical_key like 'security/%'",
    );
  });

  /** A browser on a Worker with the emailed code set up for this address. */
  function codeBrowser(email: string) {
    const url = new URL(stack.dbUrl);
    url.username = "auth_security_server";
    url.password = password;
    return new Browser({
      ...workerEnv,
      CARWORX_ENV: "staging",
      APP_ORIGIN: "https://staging.example.test",
      STAGING_APPROVED_RECIPIENTS_JSON: JSON.stringify([email]),
      MAIL_ENABLED: "1",
      MAIL_ENCRYPTION_KEY: key.toString("base64url"),
      AUTH_SECURITY_ENABLED: "1",
      AUTH_CODE_PEPPER: randomBytes(32).toString("base64url"),
      AUTH_SECURITY_DB: { connectionString: url.toString() },
    });
  }
  const codeFor = (challenge: string) => {
    const row = sqlRows(
      `select logical_key || '|' || encrypted_payload from private.mail_outbox where logical_key = 'mfa/${challenge}'`,
    )[0];
    const [logical = "", sealed = ""] = (row ?? "").split("|");
    const [, iv = "", body = ""] = sealed.split(".");
    const bytes = Buffer.from(body, "base64url");
    const open = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(iv, "base64url"),
    );
    open.setAAD(Buffer.from(`${logical}:security_code`));
    open.setAuthTag(bytes.subarray(-16));
    const { code } = JSON.parse(
      Buffer.concat([
        open.update(bytes.subarray(0, -16)),
        open.final(),
      ]).toString(),
    ) as { code: string };
    return code;
  };

  it("opens the team's business for this device, and nothing else", async () => {
    const staff = await createConfirmedUser("mailcode");
    const org = await createOrganisation("Mail Code Motors");
    await setMembership(org, staff.id, "active");
    await enrol(await signIn(staff.email));
    const browser = codeBrowser(staff.email);
    await browser.send("/sign-in");
    const signedIn = await browser.send("/sign-in", {
      form: {
        intent: "password",
        email: staff.email,
        password: PASSWORD,
        returnTo: "",
      },
    });
    expect(signedIn.status).toBe(302);
    // In a business, so their emailed code is a way past the app (D-089).
    expect((await browser.send("/my-business")).location).toBe(
      `${STEP}?returnTo=%2Fmy-business`,
    );
    expect((await browser.send(STEP)).body).toContain("Email me a code");
    expect((await browser.send("/sign-in/email-code")).status).toBe(200);
    sql(
      `update public.organisations set team_mfa_policy = 'everyone' where id = '${org}'`,
    );
    const send = (form: Record<string, string>) =>
      browser.send("/sign-in/email-code", { form });
    expect(
      problem((await send({ intent: "send", password: "wrong-one" })).body),
    ).toBe("invalid");
    const sent = await send({ intent: "send", password: PASSWORD });
    expect(sent.status).toBe(200);
    const challenge =
      /name="challenge" value="([^"]+)"/.exec(sent.body)?.[1] ?? "";
    const code = codeFor(challenge);
    const verify = (digits: string) =>
      send({
        intent: "verify",
        challenge,
        code: digits,
        returnTo: "/my-business",
      });
    const wrong = await verify(code === "000000" ? "111111" : "000000");
    expect(problem(wrong.body)).toBe("wrong_code");
    const ok = await verify(code);
    expect(ok.location).toBe("/my-business");
    expect((await browser.send("/my-business")).body).toContain(
      "Mail Code Motors",
    );
    // Team access only: security settings still want the app.
    expect(jwtClaims(browser.session().access_token)["aal"]).toBe("aal1");
    expect((await browser.send("/account/backup-codes")).status).toBe(302);
  });

  it("is there for a customer with no business too, and signs them in", async () => {
    const customer = await createConfirmedUser("mailcust");
    await enrol(await signIn(customer.email));
    const browser = codeBrowser(customer.email);
    await browser.send("/sign-in");
    await browser.send("/sign-in", {
      form: {
        intent: "password",
        email: customer.email,
        password: PASSWORD,
        returnTo: "/account/saved",
      },
    });
    expect((await browser.send(STEP)).body).toContain("Email me a code");
    const send = (form: Record<string, string>) =>
      browser.send("/sign-in/email-code", { form });
    expect((await browser.send("/sign-in/email-code")).status).toBe(200);
    const sent = await send({ intent: "send", password: PASSWORD });
    const challenge =
      /name="challenge" value="([^"]+)"/.exec(sent.body)?.[1] ?? "";
    const done = await send({
      intent: "verify",
      challenge,
      code: codeFor(challenge),
      returnTo: "/account/saved",
    });
    expect(done.location).toBe("/account/saved");
    expect((await browser.send("/account/saved")).status).toBe(200);
    // A new password still needs the app's own code.
    const reset = await browser.send("/sign-in/new-password", {
      form: { password: PASSWORD + "x", confirm: PASSWORD + "x" },
    });
    expect(reset.location).toBe(`${STEP}?returnTo=%2Fsign-in%2Fnew-password`);
  });
});
