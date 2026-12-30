# Direct staging update from Claude's cloud environment

For Claude, under D-102, while the staging deploy workflow is blocked. Staging only: Worker `carworx-web-staging`, Cloudflare account `96cd418b32bd2e7f95b59c2bab8d7512`. Never production.

**Why the extra steps:** the cloud proxy replaces the `Authorization` header, so Wrangler's asset uploads fail. The missing files go up through the Cloudflare connector first; Wrangler then finds nothing left to upload.

1. **Migrations first.** Apply any new ones to staging Supabase `gdiyrdqfkthtcglgqnts`, using the connector labelled "CarworX New".
2. **Build** on a clean checkout of the exact `main`: `rm -rf apps/web/build`, then `CLOUDFLARE_ENV=staging pnpm run build`. `apps/web/build/server/wrangler.json` must name `carworx-web-staging`.
3. **List the files:** `node scripts/ops/deploy/assets.js apps/web/build/client`.
4. **Ask what is missing:** POST `{"manifest": …}` to `/accounts/{account}/workers/scripts/carworx-web-staging/assets-upload-session` on `api.cloudflare.com`, with a placeholder bearer token. `result.buckets` lists the missing hashes. If it is empty, go to step 6.
5. **Upload the missing files:**
   - PUT them and the manifest to R2 bucket `carworx-media-staging`, under `tmp-deploy-<short sha>/`.
   - In the connector's `execute` tool, read them back 12 at a time. Stop if a size differs.
   - Open an upload session there, then POST each bucket to `/accounts/{account}/workers/assets/upload?base64=true` with `Authorization: Bearer <session jwt>`. The body is FormData: one base64 `File` per hash, with its content type (`text/javascript; charset=utf-8`, `text/css; charset=utf-8`, `image/svg+xml`, …).
6. **Deploy** from `apps/web`, with `CLOUDFLARE_API_TOKEN` set to a placeholder, `CLOUDFLARE_ACCOUNT_ID`, `WRANGLER_SEND_METRICS=false` and `CI=true`: `npx wrangler deploy --config build/server/wrangler.json --tag <sha> --message "main <short sha>, direct staging deploy"`.
7. **Clean up:** delete your own `tmp-deploy-<short sha>/` objects and confirm none are left.
8. **Check:** `/healthz` on `staging.carworx.app`, sending the Access headers (`CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`) to that host only and never printing them; `carworx.app` still returns 200. Wait 1 to 2 minutes, then tour the pages.
9. **Record** the commit, Worker version and previous version (the rollback) in `planning/HISTORY.md` and `planning/STATUS.md`.
