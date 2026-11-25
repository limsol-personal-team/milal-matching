import { CfnOutput, Stack, StackProps } from 'aws-cdk-lib';
import * as apprunner from 'aws-cdk-lib/aws-apprunner';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import { AnnouncementTrigger } from './announcement-trigger';
import {
  APP_RUNNER_SERVICE_NAME, DB_PORT, DB_VPC_ID, SERVER_ENV, SERVER_PARAMETERS, SERVER_SECRETS,
} from './config';

interface AppStackProps extends StackProps {
  repository: ecr.IRepository;
  // Created in MilalImageRepo so they've propagated before App Runner uses them (see image-repo-stack.ts)
  accessRole: iam.IRole;
  instanceRole: iam.IRole;
}

// The Django API on App Runner, plus the firewall rule that lets it reach the (hand-managed) RDS database
export class AppStack extends Stack {
  readonly serviceDomain: string;

  constructor(scope: Construct, id: string, props: AppStackProps) {
    super(scope, id, props);

    const service = new apprunner.CfnService(this, 'Server', {
      serviceName: APP_RUNNER_SERVICE_NAME,
      sourceConfiguration: {
        authenticationConfiguration: { accessRoleArn: props.accessRole.roleArn },
        // Pushing a new :latest image deploys it
        autoDeploymentsEnabled: true,
        imageRepository: {
          imageIdentifier: `${props.repository.repositoryUri}:latest`,
          imageRepositoryType: 'ECR',
          imageConfiguration: {
            port: SERVER_ENV.PORT,
            runtimeEnvironmentVariables: Object.entries(SERVER_ENV).map(([name, value]) => ({ name, value })),
            runtimeEnvironmentSecrets: Object.entries({ ...SERVER_SECRETS, ...SERVER_PARAMETERS })
              .map(([name, value]) => ({ name, value })),
          },
        },
      },
      instanceConfiguration: {
        cpu: '1 vCPU',
        memory: '2 GB',
        instanceRoleArn: props.instanceRole.roleArn,
      },
      healthCheckConfiguration: {
        protocol: 'HTTP',
        path: '/ping',
        interval: 10,
        timeout: 5,
        healthyThreshold: 1,
        unhealthyThreshold: 5,
      },
      // Default autoscaling (1–25 instances; stays at 1 at Milal's traffic). A custom max-1 configuration
      // makes App Runner fail every deploy right after the image pull (verified 2026-11-24), so Redis-in-
      // container is exposed if traffic ever scales it past one instance — see infra/CLAUDE.md.
    });

    // App Runner creates these log groups itself; this only caps how long they're kept
    for (const kind of ['application', 'service']) {
      new logs.LogRetention(this, `LogRetention-${kind}`, {
        logGroupName: `/aws/apprunner/${APP_RUNNER_SERVICE_NAME}/${service.attrServiceId}/${kind}`,
        retention: logs.RetentionDays.THREE_MONTHS,
      });
    }

    // Postgres only, from anywhere: App Runner's default egress has no fixed IP. Attached to the RDS
    // instance by hand (see infra/runbook.md) because the database itself stays outside CDK.
    const vpc = ec2.Vpc.fromLookup(this, 'DbVpc', { vpcId: DB_VPC_ID });
    const dbSecurityGroup = new ec2.SecurityGroup(this, 'DbSecurityGroup', {
      vpc,
      description: 'Milal RDS: Postgres from App Runner (no fixed egress IP) and admins',
      allowAllOutbound: true,
    });
    dbSecurityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(DB_PORT), 'Postgres');

    this.serviceDomain = service.attrServiceUrl;

    new AnnouncementTrigger(this, 'AnnouncementTrigger', {
      serviceDomain: service.attrServiceUrl,
      instanceRole: props.instanceRole,
    });

    new CfnOutput(this, 'ServiceUrl', { value: `https://${service.attrServiceUrl}` });
    new CfnOutput(this, 'ServiceArn', { value: service.attrServiceArn });
    new CfnOutput(this, 'DbSecurityGroupId', { value: dbSecurityGroup.securityGroupId });
  }
}
