import { NextResponse } from 'next/server';
import { authorizeEvalRunner } from '@/lib/mentor-evals/app-auth';
import { mentorEvalApplicationConfiguration, performMentorEvaluation } from '@/lib/mentor-evals/application';
import { mentorEvalApplicationRequestSchema } from '@/lib/mentor-evals/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };
const maximumBodyBytes = 1_000_000;

function authorize(request: Request) {
  return authorizeEvalRunner(request.headers.get('authorization'), process.env.PILOT_EVAL_RUNNER_TOKEN);
}

function authFailure(status: ReturnType<typeof authorize>) {
  if (status === 'unavailable') {
    return NextResponse.json({ error: 'Испытательный API не настроен.' }, { status: 503, headers });
  }
  return NextResponse.json({ error: 'Недействительные данные доступа.' }, { status: 401, headers });
}

export async function GET(request: Request) {
  const auth = authorize(request);
  if (auth !== 'authorized') return authFailure(auth);
  try {
    return NextResponse.json(mentorEvalApplicationConfiguration(), { headers });
  } catch {
    return NextResponse.json({ error: 'Конфигурация испытаний недоступна.' }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  const auth = authorize(request);
  if (auth !== 'authorized') return authFailure(auth);
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maximumBodyBytes) {
    return NextResponse.json({ error: 'Запрос слишком велик.' }, { status: 413, headers });
  }
  try {
    const body = await request.text();
    if (Buffer.byteLength(body, 'utf8') > maximumBodyBytes) {
      return NextResponse.json({ error: 'Запрос слишком велик.' }, { status: 413, headers });
    }
    const input = mentorEvalApplicationRequestSchema.parse(JSON.parse(body));
    return NextResponse.json(await performMentorEvaluation(input), { headers });
  } catch (error) {
    if (error instanceof SyntaxError || (error && typeof error === 'object' && 'issues' in error)) {
      return NextResponse.json({ error: 'Недействительный сценарий испытания.' }, { status: 400, headers });
    }
    return NextResponse.json({ error: 'Испытание не выполнено.' }, { status: 502, headers });
  }
}
