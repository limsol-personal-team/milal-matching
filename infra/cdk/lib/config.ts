// Everything the stacks need to know about the Milal App's AWS account and the resources kept outside CDK.
// Values here are not secret. Passwords live in Secrets Manager and private-ish connection details in SSM
// Parameter Store; both were created by hand (see infra/runbook.md) and are only referenced here.

export const ACCOUNT = '491362634851';
export const REGION = 'us-east-1';

export const DOMAIN_NAME = 'milal-app.com';

// Managed by hand, never by CDK (see infra/CLAUDE.md): looked up read-only
export const HOSTED_ZONE_ID = 'Z07716793LSK3YKPNH2G7';
export const CERTIFICATE_ARN = `arn:aws:acm:${REGION}:${ACCOUNT}:certificate/11bcabe7-eb3a-40dc-b147-4e8b382e80e9`;
export const DB_VPC_ID = 'vpc-036bcff69989a8472';
export const DB_PORT = 5432;

export const ECR_REPOSITORY_NAME = 'milal-app-server';
export const APP_RUNNER_SERVICE_NAME = 'milal-app-server';

// Plain server environment variables (safe to commit)
export const SERVER_ENV: Record<string, string> = {
  PROD_ENV: 'true',
  PORT: '8000',
  DEBUG_ENABLE: 'false',
  DB_PORT: String(DB_PORT),
  AUTH0_DOMAIN: 'dev-e8juc47alg10ectl.us.auth0.com',
  AUTH0_AUDIENCE: `https://${DOMAIN_NAME}`,
  EMAIL_HOST_USER: 'saturdayagape@gmail.com',
  DEFAULT_FROM_EMAIL: 'saturdayagape@gmail.com',
};

// Secrets Manager secrets (full ARNs include the random suffix AWS added at creation)
export const SERVER_SECRETS: Record<string, string> = {
  DB_PASSWORD: `arn:aws:secretsmanager:${REGION}:${ACCOUNT}:secret:milal-app/DB_PASSWORD-KpBYPN`,
  EMAIL_HOST_PASSWORD: `arn:aws:secretsmanager:${REGION}:${ACCOUNT}:secret:milal-app/EMAIL_HOST_PASSWORD-1QrvBu`,
  DJANGO_SECRET_KEY: `arn:aws:secretsmanager:${REGION}:${ACCOUNT}:secret:milal-app/DJANGO_SECRET_KEY-Z2oukU`,
};

// SSM Parameter Store strings (free); kept out of the repo since it may be public
export const SERVER_PARAMETERS: Record<string, string> = {
  DB_ENDPOINT: `arn:aws:ssm:${REGION}:${ACCOUNT}:parameter/milal-app/DB_ENDPOINT`,
  DB_USER: `arn:aws:ssm:${REGION}:${ACCOUNT}:parameter/milal-app/DB_USER`,
  DB_NAME: `arn:aws:ssm:${REGION}:${ACCOUNT}:parameter/milal-app/DB_NAME`,
};
