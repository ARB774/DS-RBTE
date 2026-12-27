import Link from 'next/link';
import { notFound } from 'next/navigation';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { ImmunityWorkspace } from '@/app/components/immunity-workspace';
import { db } from '@/lib/db';
import { situations, stepDrafts } from '@/db/schema';
import { requireUser } from '@/lib/session';
import { immunityAssumptionSchema, immunityCommitmentSchema, immunityFieldOrder, normalizeImmunityDraft } from '@/lib/immunity-route';

export default async function ImmunityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const user = await requireUser();
  const [situation] = await db.select().from(situations).where(and(eq(situations.id, id), eq(situations.creatorId, user.id))).limit(1);
  if (!situation || situation.profile !== 'IMMUNITY') notFound();
  const [draft] = await db.select().from(stepDrafts).where(and(eq(stepDrafts.situationId, id), eq(stepDrafts.step, 'immunity'))).limit(1);
  const stored = Object.fromEntries(Object.entries(draft?.fields || {}).filter(([key, value]) => (key === '__routeCursor' || key === '__assumptionSchema' || key === '__commitmentSchema' || !key.startsWith('__')) && typeof value === 'string')) as Record<string, string>;
  const legacyCommitment = stored.__commitmentSchema !== immunityCommitmentSchema && !stored.threatBeforeC?.trim() && Boolean(stored.commitmentC?.trim());
  const legacyAssumption = stored.__assumptionSchema !== immunityAssumptionSchema && !stored.assumptionDC?.trim() && Boolean(stored.bigAssumption?.trim());
  const initial = normalizeImmunityDraft(stored);
  if (legacyCommitment) initial.__routeCursor = String(immunityFieldOrder.indexOf('commitmentC'));
  else if (legacyAssumption) initial.__routeCursor = String(immunityFieldOrder.indexOf('bigAssumption'));

  return <main className="container-x py-10">
    <Link href="/dashboard">← Мои ситуации</Link>
    <h1 className="text-2xl font-bold my-3">{situation.title}</h1>
    <ImmunityWorkspace id={id} initial={initial} initialVersion={draft?.version || 0} />
  </main>;
}
