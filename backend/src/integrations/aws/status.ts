import { config } from '../../config.js';

export type AwsConnectionStatus = {
  connected: boolean;
  region: string;
  profile: string | null;
  accountId?: string;
  arn?: string;
  userId?: string;
  error?: string;
};

export async function getAwsConnectionStatus(
  opts: { region?: string; profile?: string } = {},
): Promise<AwsConnectionStatus> {
  const region = opts.region ?? config.aws.region;
  const profile = opts.profile ?? config.aws.profile;

  if (!profile) {
    return {
      connected: false,
      region,
      profile: null,
      error: 'AWS_PROFILE is not configured',
    };
  }

  try {
    const { GetCallerIdentityCommand, STSClient } = await import('@aws-sdk/client-sts');
    const client = new STSClient({ region, profile });
    const identity = await client.send(new GetCallerIdentityCommand({}));
    return {
      connected: Boolean(identity.Account),
      region,
      profile,
      accountId: identity.Account,
      arn: identity.Arn,
      userId: identity.UserId,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to reach AWS STS';
    return {
      connected: false,
      region,
      profile,
      error: message,
    };
  }
}
