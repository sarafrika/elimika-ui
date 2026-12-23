import type { CourseOutcomesDraft } from '@/lib/course-setup';

/** Outcome lines from the course's `objectives`: the editor's `<ul>`, or older free text. */
export function readOutcomeLines(value: string | undefined | null): string[] {
  if (!value) return [];
  if (!/<[a-z][\s\S]*>/i.test(value))
    return value
      .split('\n')
      .map(text => text.trim())
      .filter(Boolean);

  const document = new DOMParser().parseFromString(value, 'text/html');
  document.querySelectorAll('br').forEach(element => element.replaceWith('\n'));
  document.querySelectorAll('li, p, div, h1, h2, h3, h4, h5, h6').forEach(element => {
    element.append('\n');
  });
  return (document.body.textContent ?? '')
    .split('\n')
    .map(text => text.trim())
    .filter(Boolean);
}

/** The `<ul>` the API also writes to `objectives` when the outcomes are saved. */
export function writeOutcomeLines(lines: readonly string[]): string {
  const items = lines.map(line => line.trim()).filter(Boolean);
  if (!items.length) return '';
  return `<ul>${items
    .map(text => {
      const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return `<li>${escaped}</li>`;
    })
    .join('')}</ul>`;
}

/**
 * Why the outcomes cannot be saved yet, or null. Every competency needs a name, serves at least one
 * outcome that still exists, and the course names each competency once. An outcome may be saved
 * without a competency; the assessment preview reports it as uncovered.
 */
export function outcomeDraftProblem(draft: CourseOutcomesDraft): string | null {
  const { outcomes, competencies } = draft;
  const keys = new Set(outcomes.map(outcome => outcome.key));
  const unassigned = competencies.filter(
    competency => !competency.outcomeKeys.some(key => keys.has(key))
  );
  if (unassigned.length) {
    return `Choose at least one outcome for ${unassigned.map(competency => competency.name).join(', ')}.`;
  }
  const seen = new Set<string>();
  for (const competency of competencies) {
    const key = competencyKey(competency.name);
    if (!key) return 'Every competency needs a name.';
    if (seen.has(key)) {
      return `${competency.name.trim()} is listed twice. A course names each competency once.`;
    }
    seen.add(key);
  }
  return null;
}

/** How a competency name is compared: trimmed, inner spaces collapsed, case ignored. */
export function competencyKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** The shape of the outcomes response as far as the master rubric needs. */
type OutcomesLike = {
  competencies?: readonly {
    name?: string | null;
    rubrics?: readonly { uuid?: string; title?: string | null }[];
  }[];
};

/**
 * The course's master rubric: every rubric a competency links, once, in competency order, with the
 * competencies it evidences. These are the rubrics an assessment component may attach.
 */
export function outcomeRubricOptions(
  data: OutcomesLike | undefined | null
): { uuid: string; title: string; competencies: string[] }[] {
  const options = new Map<string, { uuid: string; title: string; competencies: string[] }>();
  for (const competency of data?.competencies ?? []) {
    for (const rubric of competency.rubrics ?? []) {
      if (!rubric.uuid) continue;
      const option = options.get(rubric.uuid) ?? {
        uuid: rubric.uuid,
        title: rubric.title || 'Untitled rubric',
        competencies: [],
      };
      if (competency.name && !option.competencies.includes(competency.name)) {
        option.competencies.push(competency.name);
      }
      options.set(rubric.uuid, option);
    }
  }
  return [...options.values()];
}
