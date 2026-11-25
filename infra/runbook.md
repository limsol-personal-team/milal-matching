# Infra runbook

Manual operations for things CDK doesn't manage. Every command here changes prod — get the user's OK first.
Region is `us-east-1` throughout.

## Secrets and config (created by hand, referenced by `infra/cdk/lib/config.ts`)

| Name | Store | Used as |
|---|---|---|
| `milal-app/DB_PASSWORD` | Secrets Manager | `DB_PASSWORD` |
| `milal-app/EMAIL_HOST_PASSWORD` | Secrets Manager | `EMAIL_HOST_PASSWORD` (Gmail app password for `saturdayagape@gmail.com`) |
| `milal-app/DJANGO_SECRET_KEY` | Secrets Manager | `DJANGO_SECRET_KEY` |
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

**Rollback** (only while the old resources still exist):
1. `cd infra/cdk && npx cdk deploy MilalEdge -c attachDomain=false` (frees the alias, removes the A record).
2. Re-add `milal-app.com` + ACM cert `11bcabe7-…` (TLSv1.2_2021, sni-only) to `E3N5MYFVJ0YF81`.
3. Recreate the A alias `milal-app.com` → `d3nh3fpzhobi8p.cloudfront.net` (hosted zone `Z2FDTNDATAQYW2`).
4. If the database firewall is the problem, re-attach `sg-09281ce1864e48e00` to RDS.

## Old resources to delete after the cutover is confirmed

| Resource | Delete with |
|---|---|
| CloudFront `E3N5MYFVJ0YF81` | disable, wait until deployed, then `aws cloudfront delete-distribution` |
| App Runner `MilalAppServer` | `aws apprunner delete-service` |
| ECR `milal-app` (54 images, ~19 GB) | `aws ecr delete-repository --repository-name milal-app --force` |
| S3 `milal-react-app` | `aws s3 rb s3://milal-react-app --force` |
| Security group `RDS` `sg-09281ce1864e48e00` | `aws ec2 delete-security-group` (once detached from RDS) |
| IAM role `AppRunnerECRAccessRole` | detach policies, `aws iam delete-role` |
| Old ECS leftovers: task definition `milal-app-fargate-task`, log group `/ecs/milal-app-fargate-task`, failed ACM cert for `MilalAppLoadBalancer-…` | deregister / delete |
| Old App Runner log groups `/aws/apprunner/MilalAppServer/*` | `aws logs delete-log-group` |
