# Infra runbook

Manual operations for things CDK doesn't manage. Every command here changes prod — get the user's OK first.
Region is `us-east-1` throughout.

## Secrets and config (created by hand, referenced by `infra/cdk/lib/config.ts`)

| Name | Store | Used as |
|---|---|---|
| `milal-app/DB_PASSWORD` | Secrets Manager | `DB_PASSWORD` |
| `milal-app/EMAIL_HOST_PASSWORD` | Secrets Manager | `EMAIL_HOST_PASSWORD` (Gmail app password for `saturdayagape@gmail.com`) |
| `milal-app/DJANGO_SECRET_KEY` | Secrets Manager | `DJANGO_SECRET_KEY` |
| `milal-app/ANNOUNCEMENT_TRIGGER_TOKEN` | Secrets Manager | `ANNOUNCEMENT_TRIGGER_TOKEN`, and the EventBridge connection's API-key header. Random; rotating it means a value change + redeploying both the server and `MilalApp` (the connection copies it at deploy) |
| `/milal-app/DB_ENDPOINT`, `/milal-app/DB_USER`, `/milal-app/DB_NAME` | SSM Parameter Store (String) | same-named env vars |

Change a value (never paste it into a command line others can see; this reads it from stdin):

```bash
aws secretsmanager put-secret-value --secret-id milal-app/EMAIL_HOST_PASSWORD --secret-string file:///dev/stdin
aws ssm put-parameter --name /milal-app/DB_ENDPOINT --type String --overwrite --value file:///dev/stdin
```

App Runner reads them at deploy time, so redeploy afterwards: push a server image, or
`aws apprunner start-deployment --service-arn <MilalApp ServiceArn output>`.

## RDS security group

The database stays outside CDK, but its security group is CDK's (`MilalApp` output `DbSecurityGroupId`).
Attaching it is a metadata change; no restart, no data impact:

```bash
aws rds modify-db-instance --db-instance-identifier milal-app \
  --vpc-security-group-ids <DbSecurityGroupId> --apply-immediately
```

## Cutover from hand-built to CDK resources — done 2026-11-24

Done at ~01:15–01:20 ET (about 4 minutes of downtime): the old CloudFront `E3N5MYFVJ0YF81` gave up the
`milal-app.com` alias, `MilalEdge` attached it to `E2Q5VWMPCNPJIO` and replaced the A record, and RDS was
switched to the CDK security group `sg-070033102b72870d5`. Verified: pages, deep links, API auth, POSTs,
Authorization forwarding, server startup DB connection, and a read-only prod query over 5432.

The old resources were deleted on 2026-11-25, so the old setup can no longer be restored. To recover from a
broken stack, fix the CDK code and redeploy; the database, zone and certificate are outside CDK and unaffected.

**Don't delete** IAM role `service-role/AppRunnerECRAccessRole`: Thankful Wall's App Runner service uses it.

## Database snapshots

Manual snapshot before a risky migration (kept until deleted; free within the DB's backup allowance):

```bash
aws rds create-db-snapshot --db-instance-identifier milal-app --db-snapshot-identifier milal-app-pre-<change>-<yyyymmdd>
```

Existing: `milal-app-pre-0004-20261125`.
