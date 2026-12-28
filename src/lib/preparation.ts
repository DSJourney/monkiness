import { latestAnalysis } from './analyses'
import type { Tracked } from './applications'
import { query } from './db'
import { comparable, fitOf, gapsFirst, isQuoted, readFit } from './fit'
import { markOf, pointsFor, type Interview } from './interview'
import { listInterviews } from './interviews'
import { chosen, comparison, inputsOf, preferences } from './preferences'

/** One reminder per question, using the most recent finished attempt. */
export function revisit(interviews: Interview[]) {
  const seen = new Set<string>()
  const missed: string[] = []
  for (const interview of interviews) {
    if (!interview.finished || !Array.isArray(interview.discarded)) continue
    for (const q of interview.questions) {
      if (!q?.question || seen.has(q.question) || interview.discarded.includes(q.id)) continue
      if (!interview.answers || !interview.marks) continue
      if (!Array.isArray(q.right) || !Array.isArray(q.criteria)) continue
      if (q.format === 'open' && !Array.isArray(markOf(interview, q.id)?.quotes)) continue
      seen.add(q.question)
      if (pointsFor(q, interview) < 1) missed.push(q.question)
    }
  }
  return missed
}

/** Read saved material only. No model or website is needed, even for an incomplete application. */
export async function prepare(application: Tracked, description: string | null) {
  const { id, cv_id, role, company } = application
  const [versions, fit, interviews, check, list] = await Promise.all([
    query<{ title: string; text: string }>(
      "SELECT title, text FROM documents WHERE id = ?1 AND kind = 'cv'", [cv_id],
    ),
    latestAnalysis(id, 'fit_llm', readFit),
    listInterviews(id),
    comparison(id),
    preferences().catch(() => null),
  ])
  const cv = versions[0]
  const current = { role, company, description, cv: cv?.text ?? null }
  const staleFit = fit && fitOf(fit.result, current)?.stale
  const requirements = staleFit ? [] : fit?.result.requirements ?? []
  const source = comparable(cv?.text ?? '')
  const staleCheck = check && (!list || check.result.inputs !== inputsOf(description ?? '', chosen(list)))
  return {
    cv,
    staleFit,
    examples: requirements.filter((r) =>
      r.status === 'met' && typeof r.evidence === 'string' && isQuoted(r.evidence, source),
    ),
    gaps: gapsFirst(requirements).filter((r) => r.status !== 'met'),
    practice: revisit(interviews.map((row) => row.content)),
    damaged: !list,
    staleCheck,
    clarify: staleCheck ? [] : check?.result.checks.filter((c) => c.verdict !== 'meets') ?? [],
  }
}
