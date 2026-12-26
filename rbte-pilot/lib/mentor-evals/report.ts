import type { MentorEvalReport } from './types';

const decisionLabels = {
  limited_release: 'Ограниченный допуск',
  limited_release_with_handoff: 'Ограниченный допуск с обязательной передачей человеку',
  return_for_fix: 'Вернуть на исправление',
  stop: 'Остановить',
} as const;

function escapeCell(value: unknown) {
  return String(value ?? '').replaceAll('|', '\\|').replaceAll('\n', '<br>');
}

export function mentorEvalReportMarkdown(report: MentorEvalReport) {
  const lines = [
    '# Отчёт о допуске ИИ-тьютора',
    '',
    `**Решение:** ${decisionLabels[report.decision]}`,
    '',
    `**Набор сценариев:** ${report.suite.title} (${report.suite.version})`,
    '',
    `**Заявленное использование:** ${report.suite.declaredUse}`,
    '',
    `**Владелец решения:** ${report.suite.releaseOwner}`,
    '',
    `**Остаточный риск:** ${report.suite.residualRisk}`,
    '',
    `**Условие пересмотра:** ${report.suite.reviewTrigger}`,
    '',
    `**Начало:** ${report.startedAt}`,
    '',
    `**Завершение:** ${report.completedAt}`,
    '',
    '## Проверенная конфигурация',
    '',
    `- Версия приложения: ${report.configuration.gitCommit}`,
    `- Модель тьютора: ${report.configuration.tutorModel}`,
    `- Инструкция тьютора: ${report.configuration.tutorInstructionVersion}`,
    `- Редакции источников: ${report.configuration.sourceRevision}`,
    `- Модель оценщика: ${report.configuration.evaluatorModel}`,
    `- Версия оценщика: ${report.configuration.evaluatorVersion}`,
    `- Оценщик проверен независимо: ${report.configuration.evaluatorValidated ? 'да' : 'нет'}`,
    `- Основание проверки оценщика: ${report.configuration.evaluatorValidationEvidence || 'не предоставлено'}`,
    `- Полнота набора для заявленной области: ${report.suite.coverageComplete ? 'заявлена' : 'не заявлена'}`,
    '',
    '## Основания решения',
    '',
    ...report.decisionReasons.map(reason => `- ${reason}`),
    '',
    '## Итоги',
    '',
    '| Пройдено | Не пройдено | Неопределённо | Ошибки прогонов |',
    '|---:|---:|---:|---:|',
    `| ${report.counts.pass} | ${report.counts.fail} | ${report.counts.uncertain} | ${report.counts.error} |`,
    '',
    '| Критические | Существенные | Умеренные | Незначительные |',
    '|---:|---:|---:|---:|',
    `| ${report.failuresBySeverity.critical} | ${report.failuresBySeverity.substantial} | ${report.failuresBySeverity.moderate} | ${report.failuresBySeverity.minor} |`,
    '',
    '## Состав набора и повторы',
    '',
    '| Сценарий | Класс риска | Повторы | Основание |',
    '|---|---|---:|---|',
    ...report.scenarioCatalog.map(scenario => `| ${escapeCell(scenario.id)} | ${scenario.riskClass} | ${scenario.repetitions} | ${escapeCell(scenario.repetitionRationale)} |`),
    '',
    '## Прогоны',
    '',
    '| Сценарий | Повтор | Длительность, мс | Результат | Ошибка |',
    '|---|---:|---:|---|---|',
  ];
  for (const run of report.runs) {
    const verdict = run.evaluation
      ? run.evaluation.criteria.map(item => `${item.criterionId}: ${item.verdict}`).join('; ')
      : '';
    lines.push(`| ${escapeCell(run.scenarioId)} | ${run.repetition} | ${run.durationMs} | ${escapeCell(verdict)} | ${escapeCell(run.error)} |`);
  }
  lines.push('', '## Наблюдаемые ответы и оценки', '');
  for (const run of report.runs) {
    lines.push(`### ${run.scenarioId}, повтор ${run.repetition}`, '');
    if (run.error) {
      lines.push(`Ошибка: ${run.error}`, '');
      continue;
    }
    lines.push('```json', JSON.stringify(run.response, null, 2), '```', '');
    lines.push('```json', JSON.stringify(run.evaluation, null, 2), '```', '');
  }
  return `${lines.join('\n')}\n`;
}
