# Infra — Agent Context

AWS infrastructure for the Milal App: account `491362634851`, region `us-east-1`. Overview, diagram, and
costs: `docs/infrastructure.md`. One-off manual operations: `infra/runbook.md`.

## Rules

- **Never deploy without the user's explicit OK.** Always run `npx cdk diff <Stack>` first and show the diff.
  Infra changes are prod changes; there is no staging environment.
- **Never put secret values in code** (this repo may be public). Passwords live in Secrets Manager and DB
  connection details in SSM Parameter Store; `lib/config.ts` only holds their ARNs.
- **Never bring the RDS database, the Route 53 hosted zone, or the ACM certificate into CDK.** Look them up
  read-only (IDs in `lib/config.ts`). Recreating any of them means data loss or taking the domain offline.
- No console edits to CDK-managed resources — they'd drift from the code. Change the code and deploy.
- Update `docs/infrastructure.md` (and the diagram) when resources change.

## What CDK manages (`infra/cdk`, TypeScript)

| Stack | Resources |
|---|---|
| `MilalImageRepo` | ECR repo `milal-app-server` (keeps last 10 images; retained if the stack is deleted), and App Runner's ECR access + instance roles |
| `MilalApp` | App Runner service `milal-app-server` (1 vCPU / 2 GB, default autoscaling, auto-deploy from `:latest`), log retention (3 months), the RDS security group (TCP 5432 from anywhere), and the weekly announcement trigger (`lib/announcement-trigger.ts`: Scheduler → default bus rule → API destination → `/api/announcements/trigger`) |
| `MilalEdge` | S3 client bucket (private, retained), CloudFront (`/api/*` → App Runner, `/*` → S3, 403 → `/index.html`), `milal-app.com` A-alias in the existing hosted zone |

Dependencies: `MilalApp` uses the repo from `MilalImageRepo`; `MilalEdge` uses the App Runner domain from
`MilalApp` (a CloudFormation export — replacing the App Runner service means updating `MilalEdge` in the
same change).

`MilalEdge` takes a context flag: `-c attachDomain=false` serves CloudFront only on its `*.cloudfront.net`
address (used to test a new distribution before it takes over `milal-app.com`). The default is attached.

## Managed by hand (see `infra/runbook.md`)

- RDS PostgreSQL `milal-app` (db.t3.micro, public, 7-day backups) — its security group is the CDK one,
  attached by CLI.
- Route 53 hosted zone `milal-app.com` and the ACM certificate.
- Secrets Manager `milal-app/DB_PASSWORD`, `milal-app/EMAIL_HOST_PASSWORD`, `milal-app/DJANGO_SECRET_KEY`,
  `milal-app/ANNOUNCEMENT_TRIGGER_TOKEN`
  and SSM parameters `/milal-app/DB_ENDPOINT`, `/milal-app/DB_USER`, `/milal-app/DB_NAME`.
- CDK bootstrap stack `CDKToolkit`.
- External: Auth0, Gmail `saturdayagape@gmail.com`, Google Group `milalagape@googlegroups.com`.

## Commands (from `infra/cdk`)

```bash
npm install                       # once
npx tsc --noEmit -p .             # typecheck
npx cdk diff MilalApp             # ALWAYS before deploy; show the user
npx cdk deploy MilalApp           # only after the user approves
```

App deploys (no CDK needed): `server/deploy_scripts/deploy-to-ecr.js` (push image → App Runner auto-deploys;
needs Docker Desktop running) then `client/deploy_scripts/deploy-to-s3.js` (build → S3 → CloudFront
invalidation). Both read their targets from the stack outputs. Deploy the server before the client.

## Gotchas

- **App Runner is in AWS "maintenance mode" (since 2026-03-31):** it keeps working but gets no new features.
  CDK synth warns about it (W3697). Moving the server elsewhere (e.g. ECS Fargate + ALB) is a future decision.
- App Runner can't be created until an image exists in ECR, which is why the repo is its own stack.
- **App Runner's IAM roles must exist minutes before the service.** A just-created ECR access role makes the
  deploy fail right after the image pull (IAM propagation; diagnosed 2026-11-24 by A/B test services). That's
  why the roles live in `MilalImageRepo`; never move them next to the service.
- Redis runs inside the container, so more than one App Runner instance would split the QR sign-in token and
  caches. **Don't add a custom autoscaling configuration to force max 1:** App Runner accepts it but then fails
  every deploy right after the image pull, with no application logs (diagnosed 2026-11-24 by A/B test
  services). Default autoscaling stays at 1 instance at Milal's traffic; the real fix is a shared cache.
- An App Runner deploy that fails with "Failed to deploy your application image" and no application logs
  means configuration, not code: compare against a minimal CLI-created service to bisect.
- The server image's build context is `server/`; `records/templates/volunteer_report_template.docx` is
  gitignored (`*.docx`), so builds from a fresh clone must copy it in or hour reports break. `server/.dockerignore` keeps
  `.env*`, `.envShell`, `credentials.json` and `*.sqlite3` out of images built from a working checkout.
- The announcement schedule's time is owned by the app (Email page → `UpdateSchedule`), but CDK created it with
  `ANNOUNCEMENT_SCHEDULE.expression`. A deploy that changes the schedule resource resets the time; the Email page
  then shows "doesn't match" with a **Fix** button. Don't add the expression to anything that changes often.
- EventBridge API destinations time out after 5 seconds. A slow send is retried; the server's row lock makes
  the retry a no-op once the first send commits.
- Secret ARNs in `lib/config.ts` include AWS's random suffix; recreating a secret changes its ARN.
