import { CfnOutput, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';
import { ECR_REPOSITORY_NAME, SERVER_PARAMETERS, SERVER_SECRETS } from './config';

// Deployed before MilalApp. Holds what App Runner needs to already exist when the service is created:
// - an image in the repository (App Runner can't be created without one)
// - its IAM roles: App Runner fails every deploy right after the image pull when its ECR access role was
//   created moments earlier (IAM propagation; diagnosed 2026-11-24), so the roles live here, not next to
//   the service.
export class ImageRepoStack extends Stack {
  readonly repository: ecr.Repository;
  readonly accessRole: iam.Role;
  readonly instanceRole: iam.Role;

  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    this.repository = new ecr.Repository(this, 'ServerRepository', {
      repositoryName: ECR_REPOSITORY_NAME,
      // Images are rebuildable, but keep the repo if the stack is ever deleted
      removalPolicy: RemovalPolicy.RETAIN,
      lifecycleRules: [{ description: 'Keep the last 10 images', maxImageCount: 10 }],
    });

    // Lets App Runner pull images from ECR
    this.accessRole = new iam.Role(this, 'AppRunnerEcrAccessRole', {
      assumedBy: new iam.ServicePrincipal('build.apprunner.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSAppRunnerServicePolicyForECRAccess'),
      ],
    });

    // Identity of the running server: reads its secrets and config parameters
    this.instanceRole = new iam.Role(this, 'AppRunnerInstanceRole', {
      assumedBy: new iam.ServicePrincipal('tasks.apprunner.amazonaws.com'),
    });
    this.instanceRole.addToPolicy(new iam.PolicyStatement({
      actions: ['secretsmanager:GetSecretValue'],
      resources: Object.values(SERVER_SECRETS),
    }));
    this.instanceRole.addToPolicy(new iam.PolicyStatement({
      actions: ['ssm:GetParameters'],
      resources: Object.values(SERVER_PARAMETERS),
    }));

    new CfnOutput(this, 'RepositoryUri', { value: this.repository.repositoryUri });
  }
}
