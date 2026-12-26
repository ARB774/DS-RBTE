import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { generateValuePropositionMentorTurn } from '../lib/value-proposition-mentor';
import { mentorDocumentationVersion, valuePropositionEvidence } from '../lib/value-proposition-evidence';
import { reviewConfig } from '../lib/review-openai';
import { createOpenAiMentorEvaluator } from '../lib/mentor-evals/evaluator';
import { mentorEvalReportMarkdown } from '../lib/mentor-evals/report';
import { runMentorEvalSuite } from '../lib/mentor-evals/runner';
import { mentorEvalSuiteSchema, type MentorEvalConfiguration } from '../lib/mentor-evals/types';

function argument(name: string) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function usage() {
  return 'Использование: npm run mentor:eval -- --live --suite <файл.json> --out <каталог> [--evaluator-validation <ссылка-на-проверку>]';
}

function currentGitCommit() {
  const configured = process.env.RBTE_APP_COMMIT ?? process.env.GIT_COMMIT;
  if (configured) return configured;
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    throw new Error('Не удалось зафиксировать версию приложения. Задайте RBTE_APP_COMMIT.');
  }
}

async function main() {
  if (!process.argv.includes('--live')) throw new Error(`${usage()}\nФлаг --live обязателен, чтобы исключить случайные платные прогоны.`);
  const suitePath = argument('--suite');
  const outputPath = argument('--out');
  if (!suitePath || !outputPath) throw new Error(usage());

  const suite = mentorEvalSuiteSchema.parse(JSON.parse(await readFile(path.resolve(suitePath), 'utf8')));
  const tutor = reviewConfig();
  const evaluatorModel = process.env.PILOT_EVAL_OPENAI_MODEL;
  if (!evaluatorModel) throw new Error('Для независимого оценщика задайте PILOT_EVAL_OPENAI_MODEL.');
  if (evaluatorModel === tutor.model) throw new Error('Модель оценщика совпадает с моделью тьютора; задайте отдельную модель или зафиксируйте независимое основание вне этого запуска.');
  const gitCommit = currentGitCommit();
  const evaluatorValidationEvidence = argument('--evaluator-validation') ?? '';
  const configuration: MentorEvalConfiguration = {
    gitCommit,
    tutorModel: tutor.model,
    tutorInstructionVersion: `value-proposition-mentor@${gitCommit}`,
    sourceRevision: `DS-RBTE=${mentorDocumentationVersion.dsRbte}; Pack-TOC=${mentorDocumentationVersion.packToc}`,
    evaluatorModel,
    evaluatorVersion: `mentor-evaluator-v1@${gitCommit}`,
    evaluatorValidated: Boolean(evaluatorValidationEvidence),
    evaluatorValidationEvidence,
    generationSettings: { tutorMaxOutputTokens: 5200, evaluatorMaxOutputTokens: 5000 },
    tools: ['verified mentor evidence bundle', 'OpenAI Responses API'],
    routing: ['scenario → value-proposition mentor → independent evaluator → admission report'],
  };

  const report = await runMentorEvalSuite({
    suite,
    configuration,
    execute: async scenario => generateValuePropositionMentorTurn({
      ...scenario.input,
      methodEvidence: valuePropositionEvidence(scenario.input.stage).map(source => ({
        ...source,
        origin: 'verified-cache' as const,
        fetchedAt: new Date().toISOString(),
        excerptSha256: source.sha256,
      })),
    }),
    evaluate: createOpenAiMentorEvaluator({ apiKey: tutor.key, model: evaluatorModel }),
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
