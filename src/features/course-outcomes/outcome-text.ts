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
 * Why the outcomes cannot be saved yet, or null. Every outcome with a description needs a competency,
 * every competency needs an outcome, and an outcome names each competency once.
 */
export function outcomeDraftProblem(draft: CourseOutcomesDraft): string | null {
  const { outcomes, competencies } = draft;
  const indexOf = (key: string | null) => outcomes.findIndex(outcome => outcome.key === key);
  const unassigned = competencies.filter(competency => indexOf(competency.outcomeKey) < 0);
  if (unassigned.length) {
    return `Choose the outcome that ${unassigned.map(competency => competency.name).join(', ')} belongs to.`;
  }
  const seen = new Set<string>();
  for (const competency of competencies) {
    const pair = `${competency.outcomeKey}:${competencyKey(competency.name)}`;
    if (seen.has(pair)) {
      return `${competency.name} is linked to learning outcome ${indexOf(competency.outcomeKey) + 1} twice.`;
    }
    seen.add(pair);
  }
  const missing = outcomes
    .map((outcome, index) => ({ outcome, index }))
    .filter(
      ({ outcome }) =>
        outcome.description.trim() &&
        !competencies.some(competency => competency.outcomeKey === outcome.key)
    );
  if (missing.length) {
    return `Add a competency to learning outcome ${missing.map(({ index }) => index + 1).join(', ')}.`;
  }
  return null;
}

/** How a competency name is compared: trimmed, inner spaces collapsed, case ignored. */
export function competencyKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** The shape of an outcome as the API returns it, as far as the master rubric needs. */
type OutcomeLike = {
  competencies?: readonly {
    name?: string | null;
    rubrics?: readonly { uuid?: string; title?: string | null }[];
  }[];
};

/**
 * The course's master rubric: every rubric a competency of an outcome links, once, in outcome and
 * competency order, with the competencies it evidences. These are the rubrics an assessment component
 * may attach.
 */
export function outcomeRubricOptions(
  outcomes: readonly OutcomeLike[]
): { uuid: string; title: string; competencies: string[] }[] {
  const options = new Map<string, { uuid: string; title: string; competencies: string[] }>();
  for (const outcome of outcomes) {
    for (const competency of outcome.competencies ?? []) {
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
  }
  return [...options.values()];
}
