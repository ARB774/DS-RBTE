import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { createMentorEvalApplicationClient } from '../lib/mentor-evals/client';
import { mentorEvalReportMarkdown } from '../lib/mentor-evals/report';
import { runMentorEvalSuite } from '../lib/mentor-evals/runner';
import { mentorEvalSuiteSchema } from '../lib/mentor-evals/types';

function argument(name: string) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function usage() {
  return 'Использование: PILOT_EVAL_APP_URL=<адрес> PILOT_EVAL_RUNNER_TOKEN=<токен> npm run mentor:eval -- --live --suite <файл.json> --out <каталог>';
}

async function main() {
  if (!process.argv.includes('--live')) throw new Error(`${usage()}\nФлаг --live обязателен, чтобы исключить случайные платные прогоны.`);
  const suitePath = argument('--suite');
  const outputPath = argument('--out');
  if (!suitePath || !outputPath) throw new Error(usage());

  const suite = mentorEvalSuiteSchema.parse(JSON.parse(await readFile(path.resolve(suitePath), 'utf8')));
  const baseUrl = process.env.PILOT_EVAL_APP_URL;
  const token = process.env.PILOT_EVAL_RUNNER_TOKEN;
  if (!baseUrl || !token) throw new Error(usage());
  const client = createMentorEvalApplicationClient({ baseUrl, token });
  const configuration = await client.configuration();

  const report = await runMentorEvalSuite({
    suite,
    configuration,
    perform: ({ scenario, repetition }) => client.perform({ scenario, repetition }, configuration),
  });

  const outputDirectory = path.resolve(outputPath);
  await mkdir(outputDirectory, { recursive: true });
  await writeFile(path.join(outputDirectory, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  await writeFile(path.join(outputDirectory, 'report.md'), mentorEvalReportMarkdown(report), { encoding: 'utf8', flag: 'wx' });
  process.stdout.write(`${mentorEvalReportMarkdown(report)}\nJSON: ${path.join(outputDirectory, 'report.json')}\n`);
  if (report.decision === 'stop' || report.decision === 'return_for_fix') process.exitCode = 2;
}

main().catch(error => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
