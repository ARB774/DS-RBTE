import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { retrieveDilemmaAssistantMethods, retrieveMentorMethods } from '../lib/mentor-method-client';
import { dilemmaAssistantEvidence, valuePropositionEvidence } from '../lib/value-proposition-evidence';
import { readPinnedSource } from './pinned-source';

test('actual MCP transport reads verified GitHub cache and returns traceable method bodies', async () => {
  const cache = await mkdtemp(join(tmpdir(), 'mentor-mcp-test-'));
  const previous = process.env.MENTOR_KNOWLEDGE_CACHE;
  process.env.MENTOR_KNOWLEDGE_CACHE = cache;
  try {
    for (const source of valuePropositionEvidence('S0')) {
      const text = await readPinnedSource(source);
      await writeFile(join(cache, source.sha256 + '.json'), JSON.stringify({ text, fetchedAt: '2026-11-09', origin: 'github' }));
    }
    const sources = await retrieveMentorMethods('S0');
    assert.ok(sources.some(s => s.id === 'DS-RBTE.S0' && s.text.includes('реалистичного')));
    assert.ok(sources.every(s => s.origin === 'verified-cache' && s.excerptSha256.length === 64));
  } finally {
    if (previous === undefined) delete process.env.MENTOR_KNOWLEDGE_CACHE;
    else process.env.MENTOR_KNOWLEDGE_CACHE = previous;
    await rm(cache, { recursive: true, force: true });
  }
});

test('knowledge MCP exposes read-only stage search and exact get; arbitrary paths are rejected', async () => {
  const client = new Client({ name: 'test', version: '1' });
  const transport = new StdioClientTransport({ command: process.execPath, args: [join(process.cwd(), 'scripts/mentor-method-mcp.mjs')], env: { NODE_ENV: 'test' }, stderr: 'pipe' });
  transport.stderr?.on('data', () => {});
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(t => t.name).sort(), ['get_mentor_method', 'search_mentor_methods']);
    assert.ok(tools.every(t => t.annotations?.readOnlyHint));
    assert.equal((await client.callTool({ name: 'get_mentor_method', arguments: { id: '../../etc/passwd' } })).isError, true);
  } finally { await client.close(); await transport.close(); }
});

test('personal dilemma reads its assistant documentation through the same verified MCP boundary', async () => {
  const cache = await mkdtemp(join(tmpdir(), 'dilemma-method-mcp-test-'));
  const previous = process.env.MENTOR_KNOWLEDGE_CACHE;
  process.env.MENTOR_KNOWLEDGE_CACHE = cache;
  try {
    const cachedSources = new Map(
      ['cloud', 'details', 'negative-branch']
        .flatMap(step => dilemmaAssistantEvidence(step))
        .map(source => [source.sha256, source]),
    );
    for (const source of cachedSources.values()) {
      const text = await readPinnedSource(source);
      await writeFile(join(cache, source.sha256 + '.json'), JSON.stringify({ text, fetchedAt: '2026-11-14', origin: 'github' }));
    }
    const sources = await retrieveDilemmaAssistantMethods('cloud');
    const detailsSources = await retrieveDilemmaAssistantMethods('details');
    const negativeBranchSources = await retrieveDilemmaAssistantMethods('negative-branch');
    assert.deepEqual(sources.map(source => source.id).sort(), ['DS-RBTE.ASSISTANT-SKILL', 'DS-RBTE.DILEMMA.ASSISTANT-SPEC', 'TOC.M.004', 'TOCT.13']);
    assert.deepEqual(detailsSources.map(source => source.id).sort(), ['DS-RBTE.ASSISTANT-SKILL', 'DS-RBTE.DILEMMA.ASSISTANT-SPEC', 'TOC.M.004', 'TOCT.13']);
    assert.deepEqual(negativeBranchSources.map(source => source.id).sort(), ['DS-RBTE.ASSISTANT-SKILL', 'DS-RBTE.DILEMMA.ASSISTANT-SPEC', 'TOC.M.004', 'TOC.WP.006', 'TOC.WP.009', 'TOCT.13', 'TOCT.9']);
    assert.ok(sources.some(s => s.id === 'TOC.M.004' && s.text.includes('исходн')));
    assert.ok(sources.some(s => s.id === 'DS-RBTE.ASSISTANT-SKILL' && s.text.includes('помощник')));
    assert.ok(sources.some(s => s.id === 'DS-RBTE.DILEMMA.ASSISTANT-SPEC' && /Для каждого принятого участником предположения активная роль помогает\s+сформулировать инъекцию `D\*`/.test(s.text)));
    assert.ok(sources.some(s => s.id === 'DS-RBTE.DILEMMA.ASSISTANT-SPEC' && /одно из двух независимых оснований:[\s\S]*делает соответствующее убеждение\s+неверным[\s\S]*оставляет его возможным или верным[\s\S]*прежнее действие необязательным/.test(s.text)));
    assert.ok(sources.some(s => s.id === 'DS-RBTE.DILEMMA.ASSISTANT-SPEC' && /Инъекция имеет право быть\s+фантастической или пока нереализуемой/.test(s.text)));
    assert.ok(sources.some(s => s.id === 'DS-RBTE.DILEMMA.ASSISTANT-SPEC' && s.text.includes('на этом этапе запрещены')));
    assert.ok(sources.some(s => s.id === 'DS-RBTE.DILEMMA.ASSISTANT-SPEC' && /почему нельзя часть задач выполнять по\s+`D`/.test(s.text)));
    assert.ok(sources.some(s => s.id === 'DS-RBTE.DILEMMA.ASSISTANT-SPEC' && s.text.includes('выбрать наилучшую инъекцию либо их комбинацию')));
    assert.ok(sources.some(s => s.id === 'DS-RBTE.DILEMMA.ASSISTANT-SPEC' && s.text.includes('Одно исходное предположение может поддерживать несколько связей Тучи')));
    assert.ok(sources.some(s => s.id === 'DS-RBTE.DILEMMA.ASSISTANT-SPEC' && s.text.includes('### 6.8. Справочный диалог с помощником')));
    assert.ok(sources.some(s => s.id === 'DS-RBTE.DILEMMA.ASSISTANT-SPEC' && s.text.includes('не запускает и не завершает проверку шага')));
    assert.ok(sources.every(s => s.origin === 'verified-cache' && s.excerptSha256.length === 64));
  } finally {
    if (previous === undefined) delete process.env.MENTOR_KNOWLEDGE_CACHE;
    else process.env.MENTOR_KNOWLEDGE_CACHE = previous;
    await rm(cache, { recursive: true, force: true });
  }
});
