import { timingSafeEqual } from 'node:crypto';

export const minimumEvalRunnerTokenLength = 32;

function equalSecrets(actual: string, expected: string) {
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

export function authorizeEvalRunner(authorization: string | null, configuredToken: string | undefined) {
  if (!configuredToken || configuredToken.length < minimumEvalRunnerTokenLength) return 'unavailable' as const;
  const prefix = 'Bearer ';
  if (!authorization?.startsWith(prefix)) return 'unauthorized' as const;
  const suppliedToken = authorization.slice(prefix.length);
  return equalSecrets(suppliedToken, configuredToken) ? 'authorized' as const : 'unauthorized' as const;
}
