#!/usr/bin/env node
import { App, Tags } from 'aws-cdk-lib';
import { AppStack } from '../lib/app-stack';
import { ACCOUNT, REGION } from '../lib/config';
import { EdgeStack } from '../lib/edge-stack';
import { ImageRepoStack } from '../lib/image-repo-stack';

const app = new App();
const env = { account: ACCOUNT, region: REGION };

// `cdk deploy -c attachDomain=false` serves CloudFront only on its *.cloudfront.net address
const attachDomain = app.node.tryGetContext('attachDomain') !== 'false';

const imageRepo = new ImageRepoStack(app, 'MilalImageRepo', { env });
const appStack = new AppStack(app, 'MilalApp', {
  env,
  repository: imageRepo.repository,
  accessRole: imageRepo.accessRole,
  instanceRole: imageRepo.instanceRole,
});
new EdgeStack(app, 'MilalEdge', { env, apiDomain: appStack.serviceDomain, attachDomain });

Tags.of(app).add('project', 'milal-app');
