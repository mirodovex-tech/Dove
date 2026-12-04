import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts';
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

let cachedClient: STSClient | null = null;
let cachedKey: string | null = null;

function getStsClient(region: string, profile?: string): STSClient {
  const key = `${region}:${profile ?? ''}`;
  if (!cachedClient || cachedKey !== key) {
    cachedClient = new STSClient({
      region,
      ...(profile ? { profile } : {}),
    });
    cachedKey = key;
  }
  return cachedClient;
}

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
    const client = getStsClient(region, profile);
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
