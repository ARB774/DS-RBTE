import {
  mentorEvalApplicationResponseSchema,
  mentorEvalConfigurationSchema,
  type MentorEvalApplicationRequest,
  type MentorEvalApplicationResponse,
  type MentorEvalConfiguration,
} from './types';

type Transport = typeof fetch;

function endpointFrom(baseUrl: string) {
  const base = new URL(baseUrl);
  const localHttp = base.protocol === 'http:' && ['localhost', '127.0.0.1', '::1'].includes(base.hostname);
  if (base.protocol !== 'https:' && !localHttp) throw new Error('PILOT_EVAL_APP_URL должен использовать HTTPS, кроме локального приложения.');
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  return new URL('api/internal/mentor-evals', base).toString();
}

function sameConfiguration(left: MentorEvalConfiguration, right: MentorEvalConfiguration) {
  return JSON.stringify(left) === JSON.stringify(right);
}

async function responseJson(response: Response) {
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`API приложения недоступен (${response.status}).`);
  }
  return response.json();
}

export function createMentorEvalApplicationClient(options: {
  baseUrl: string;
  token: string;
  transport?: Transport;
}) {
  if (options.token.length < 32) throw new Error('PILOT_EVAL_RUNNER_TOKEN должен содержать не менее 32 символов.');
  const endpoint = endpointFrom(options.baseUrl);
  const transport = options.transport ?? fetch;
  const headers = { Authorization: `Bearer ${options.token}` };

  return {
    async configuration() {
      const response = await transport(endpoint, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
        headers,
      });
      return mentorEvalConfigurationSchema.parse(await responseJson(response));
    },
    async perform(input: MentorEvalApplicationRequest, expectedConfiguration: MentorEvalConfiguration) {
      const response = await transport(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(240000),
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const result: MentorEvalApplicationResponse = mentorEvalApplicationResponseSchema.parse(await responseJson(response));
      if (!sameConfiguration(result.configuration, expectedConfiguration)) {
        throw new Error('Конфигурация приложения изменилась во время испытания; отчёт недействителен.');
      }
      return { response: result.response, evaluation: result.evaluation };
    },
  };
}
