# Milal App — Infrastructure

AWS account `491362634851`, region `us-east-1`. Since the 2026-11-24 migration, everything except the
database, the hosted zone, and the certificate is defined in CDK (`infra/cdk`); working rules are in
`infra/CLAUDE.md` and manual operations in `infra/runbook.md`. The same account also hosts the separate
**Thankful Wall** project (its own App Runner service, CloudFront distribution, S3 bucket, and Route 53 zone),
which isn't covered here.

## System diagram

Rendered copy: [`infrastructure.png`](infrastructure.png) (regenerate with
`npx @mermaid-js/mermaid-cli -i <diagram>.mmd -o docs/infrastructure.png -w 1800 -b white` after editing).

```mermaid
flowchart LR
    subgraph Users
        staff["Staff (phones / laptops)<br/>/ops/* admin pages"]
        vol["Volunteers<br/>scan Saturday QR → /checkin"]
    end

    subgraph AWS["AWS account 491362634851 · us-east-1"]
        subgraph Manual["Managed by hand"]
            r53["Route 53 zone milal-app.com"]
            acm["ACM certificate<br/>milal-app.com"]
            rds[("RDS PostgreSQL 15.17<br/>milal-app · db.t3.micro · 20 GB<br/>public · 7-day backups")]
            sm["Secrets Manager (3) +<br/>SSM Parameter Store (3)"]
        end
        subgraph Edge["CDK: MilalEdge"]
            arec["A alias milal-app.com"]
            cf["CloudFront E2Q5VWMPCNPJIO<br/>d3iwaz3ntdkjw2.cloudfront.net"]
            s3["S3 client bucket<br/>(private, OAC)"]
        end
        subgraph App["CDK: MilalApp"]
            app["App Runner milal-app-server<br/>Django + gunicorn :8000<br/>+ in-container Redis"]
            sg["Security group<br/>TCP 5432 only"]
            logs["CloudWatch Logs<br/>90-day retention"]
        end
        subgraph Repo["CDK: MilalImageRepo"]
            ecr["ECR milal-app-server<br/>keeps last 10 images"]
            roles["App Runner roles<br/>(ECR access, instance)"]
        end
        eb["EventBridge Scheduler → API destination<br/>(PLANNED: weekly announcements)"]
    end

    subgraph External["External services"]
        auth0["Auth0<br/>login + 'admin' permission"]
        gmail["Gmail SMTP<br/>saturdayagape@gmail.com"]
        group["Google Group<br/>milalagape@googlegroups.com"]
    end

    dev["Developer laptop<br/>deploy-to-ecr.js · deploy-to-s3.js · cdk deploy"]

    staff & vol -->|https://milal-app.com| r53 --> arec --> cf
    acm -.TLS.- cf
    cf -->|"/* (403 → /index.html)"| s3
    cf -->|"/api/*"| app
    app -->|"Postgres :5432"| sg -.- rds
    roles -.- app
    sm -->|secrets at start| app
    app -->|JWT verify| auth0
    staff -->|login| auth0
    app -->|"hour reports, (planned) announcements"| gmail --> group
    app --> logs
    ecr -->|auto-deploy on push| app
    dev -->|image push| ecr
    dev -->|aws s3 sync + invalidation| s3
    eb -.->|"(planned) POST /api/... + secret"| cf
```

## Request paths

| Path | Route |
|---|---|
| Web app | Browser → Route 53 → CloudFront `E2Q5VWMPCNPJIO` → S3 client bucket. 403s become `/index.html` (200) so React Router deep links work. |
| API | Browser → CloudFront `/api/*` (all methods, no caching, Host header rewritten) → App Runner `6gt4a4yu7y.us-east-1.awsapprunner.com` → RDS |
| Health check | App Runner → `GET /ping`. `https://milal-app.com/ping` returns the SPA (only `/api/*` reaches the server); use the App Runner URL. |
| Login | Browser ↔ Auth0; the server verifies tokens against Auth0's JWKS |
| Email | Server → Gmail SMTP as `saturdayagape@gmail.com` (hour reports; planned weekly announcements to the Google Group) |

## Resources

| Owner | Resource | Key settings |
|---|---|---|
| CDK `MilalImageRepo` | ECR `milal-app-server` | Lifecycle: keep last 10 images; retained if the stack is deleted |
| CDK `MilalImageRepo` | IAM roles for App Runner | ECR access role (`AWSAppRunnerServicePolicyForECRAccess`); instance role allowed to read only the 3 secrets + 3 parameters. Live here so they exist well before the service (see `infra/CLAUDE.md`). |
| CDK `MilalApp` | App Runner `milal-app-server` | 1 vCPU / 2 GB, default autoscaling (1–25), auto-deploy from `:latest`, health check `/ping`. Plain env: `PROD_ENV`, `PORT`, `DEBUG_ENABLE`, `DB_PORT`, `AUTH0_DOMAIN`, `AUTH0_AUDIENCE`, `EMAIL_HOST_USER`, `DEFAULT_FROM_EMAIL`. From Secrets Manager: `DB_PASSWORD`, `EMAIL_HOST_PASSWORD`, `DJANGO_SECRET_KEY`. From SSM: `DB_ENDPOINT`, `DB_USER`, `DB_NAME`. |
| CDK `MilalApp` | Security group `sg-070033102b72870d5` | TCP 5432 from anywhere (App Runner has no fixed egress IP); attached to RDS by CLI |
| CDK `MilalApp` | Log retention | 90 days on the App Runner application/service log groups |
| CDK `MilalEdge` | S3 client bucket | Private, Block Public Access on, SSE-S3, TLS-only; CloudFront reads via OAC; retained if the stack is deleted |
| CDK `MilalEdge` | CloudFront `E2Q5VWMPCNPJIO` | Alias `milal-app.com` + ACM cert; `/api/*` → App Runner (CachingDisabled, AllViewerExceptHostHeader); `/*` → S3 (CachingOptimized); HTTP→HTTPS; PriceClass_100 |
| CDK `MilalEdge` | Route 53 A alias `milal-app.com` | → the CloudFront distribution |
| Hand | RDS `milal-app` | PostgreSQL 15.17, db.t3.micro, 20 GB, single-AZ, publicly accessible, 7-day automated backups |
| Hand | Route 53 zone `milal-app.com`, ACM certificate | Looked up read-only by CDK |
| Hand | Secrets Manager `milal-app/*`, SSM `/milal-app/*` | Values copied from the old App Runner config on 2026-11-24 |
| Hand | CDK bootstrap stack `CDKToolkit` | CDK's asset bucket and deploy roles |
| External | Auth0, Gmail, Google Group | Consumer Google Group, so members are added by hand (Volunteers → Emails) |

## Deploys

| What | Command | Effect |
|---|---|---|
| Infrastructure | `cd infra/cdk && npx cdk diff <Stack>` then `npx cdk deploy <Stack>` | Only with the user's OK (see `infra/CLAUDE.md`) |
| Server (first) | Docker Desktop running, then `cd server && node deploy_scripts/deploy-to-ecr.js` | Pushes `milal-app-server:latest`; App Runner auto-deploys (~5 min), runs `migrate`, then gunicorn |
| Client (second) | `cd client && node deploy_scripts/deploy-to-s3.js` | Builds with `client/.env.production.local`, syncs to the S3 bucket, invalidates CloudFront |

Both deploy scripts read their targets from the CDK stack outputs.

## Old resources (pre-migration, still present, pending deletion)

Kept so the cutover can be rolled back; delete once the new setup has been confirmed in real use. Commands
are in `infra/runbook.md`.

| Resource | State |
|---|---|
| App Runner `MilalAppServer` (`2yypjvydpv…`) | Still running (~$10–15/month) but receives no traffic |
| CloudFront `E3N5MYFVJ0YF81` (`d3nh3fpzhobi8p…`) | Alias removed; still serves its default domain |
| ECR `milal-app` (54 images, ~19 GB), S3 `milal-react-app` | Unused |
| Security group `RDS` `sg-09281ce1864e48e00` (all ports open) | Detached from RDS |
| IAM role `AppRunnerECRAccessRole` | Used only by the old service |
| ECS leftovers: task definition `milal-app-fargate-task`, log group `/ecs/milal-app-fargate-task` (~870 MB), failed ACM cert for `MilalAppLoadBalancer-…` | Unused |

## Known issues and follow-ups

1. **App Runner is in AWS maintenance mode** (since 2026-03-31): it works but gets no new features. A move to
   Lightsail containers (~$15/month, small) or ECS Fargate is a future option.
2. **In-container Redis.** Default autoscaling allows up to 25 instances; more than one would split the QR
   sign-in token and caches. Traffic keeps it at 1. A custom max-1 autoscaling configuration breaks App Runner
   deploys, so the real fix is a shared cache.
3. **The database is publicly reachable** on port 5432 (password-protected). Making it private needs an App
   Runner VPC connector plus a NAT gateway (~$32/month).

## Rough monthly cost (list prices, approximate — check the AWS bill)

| Item | After old resources are deleted |
|---|---|
| App Runner (1 instance × 2 GB provisioned, plus vCPU while serving) | ~$10–15 |
| RDS db.t3.micro + 20 GB + public IPv4 | ~$18 |
| Secrets Manager (3 secrets) | $1.20 |
| ECR (≤10 images), Route 53 zone, CloudFront, S3, logs, CDK bootstrap | ~$2 |
| **Total** | **~$31–36** |

Until the old App Runner service is deleted it adds another ~$10–15.
