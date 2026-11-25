import { Duration, SecretValue, Stack } from 'aws-cdk-lib';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as scheduler from 'aws-cdk-lib/aws-scheduler';
import { Construct } from 'constructs';
import { ANNOUNCEMENT_SCHEDULE, SERVER_SECRETS } from './config';

const EVENT_SOURCE = 'milal.announcements';
const EVENT_DETAIL_TYPE = 'Weekly announcement due';

interface AnnouncementTriggerProps {
  // App Runner service domain (no scheme)
  serviceDomain: string;
  // The server's role: allowed to move the schedule when the send time changes on the Email page
  instanceRole: iam.IRole;
}

/**
 * Weekly POST to the server's announcement trigger:
 *   Scheduler (New York time) → default event bus → rule → API destination (+ token header)
 * Scheduler can't call a URL itself, hence the bus hop. The rule target retries for up to 24 hours on errors,
 * and the server answers with an error until it has sent (or decided not to), so a failed send keeps retrying.
 */
export class AnnouncementTrigger extends Construct {
  constructor(scope: Construct, id: string, props: AnnouncementTriggerProps) {
    super(scope, id);
    const stack = Stack.of(this);

    const connection = new events.Connection(this, 'Connection', {
      description: 'Milal announcement trigger token',
      authorization: events.Authorization.apiKey(
        'X-Milal-Trigger-Token',
        SecretValue.secretsManager(SERVER_SECRETS.ANNOUNCEMENT_TRIGGER_TOKEN),
      ),
    });
    const destination = new events.ApiDestination(this, 'Destination', {
      connection,
      endpoint: `https://${props.serviceDomain}/api/announcements/trigger`,
      httpMethod: events.HttpMethod.POST,
      rateLimitPerSecond: 1,
    });

    const bus = events.EventBus.fromEventBusName(this, 'DefaultBus', 'default');
    new events.Rule(this, 'Rule', {
      description: 'Weekly announcement schedule → server trigger',
      eventBus: bus,
      eventPattern: { source: [EVENT_SOURCE], detailType: [EVENT_DETAIL_TYPE] },
      targets: [
        new targets.ApiDestination(destination, {
          event: events.RuleTargetInput.fromObject({}),
          retryAttempts: 185, // the maximum; maxEventAge is the real limit
          maxEventAge: Duration.hours(24),
        }),
      ],
    });

    const schedulerRole = new iam.Role(this, 'SchedulerRole', {
      assumedBy: new iam.ServicePrincipal('scheduler.amazonaws.com'),
    });
    bus.grantPutEventsTo(schedulerRole);

    new scheduler.CfnSchedule(this, 'Schedule', {
      name: ANNOUNCEMENT_SCHEDULE.name,
      groupName: 'default',
      description: 'Weekly Milal announcement. Time is moved by the server from the Email page settings.',
      scheduleExpression: ANNOUNCEMENT_SCHEDULE.expression,
      scheduleExpressionTimezone: ANNOUNCEMENT_SCHEDULE.timezone,
      flexibleTimeWindow: { mode: 'OFF' },
      state: 'ENABLED',
      target: {
        arn: bus.eventBusArn,
        roleArn: schedulerRole.roleArn,
        eventBridgeParameters: { source: EVENT_SOURCE, detailType: EVENT_DETAIL_TYPE },
        input: '{}',
        retryPolicy: { maximumEventAgeInSeconds: 3600, maximumRetryAttempts: 10 },
      },
    });

    // Defined here rather than on the role (MilalImageRepo) to avoid a cross-stack cycle
    new iam.Policy(this, 'ServerCanMoveSchedule', {
      roles: [props.instanceRole],
      statements: [
        new iam.PolicyStatement({
          actions: ['scheduler:GetSchedule', 'scheduler:UpdateSchedule'],
          resources: [stack.formatArn({ service: 'scheduler', resource: 'schedule', resourceName: `default/${ANNOUNCEMENT_SCHEDULE.name}` })],
        }),
        // UpdateSchedule re-submits the target, which includes passing the scheduler's role
        new iam.PolicyStatement({ actions: ['iam:PassRole'], resources: [schedulerRole.roleArn] }),
      ],
    });
  }
}
