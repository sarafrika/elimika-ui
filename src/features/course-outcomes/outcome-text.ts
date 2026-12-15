import type { CourseOutcomeDraft } from '@/lib/course-setup';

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

/** Why the outcomes cannot be saved yet, or null. Every outcome needs a description and a competency. */
export function outcomeDraftProblem(outcomes: readonly CourseOutcomeDraft[]): string | null {
  const missing = outcomes
    .map((outcome, index) => ({ outcome, index }))
    .filter(({ outcome }) => outcome.description.trim() && !outcome.skill);
  if (missing.length) {
    return `Link a competency to learning outcome ${missing.map(({ index }) => index + 1).join(', ')}.`;
  }
  return null;
}

/**
 * Every rubric linked to an outcome, once, in outcome order, with the competencies it evidences.
 * These are the rubrics an assessment component may attach.
 */
export function outcomeRubricOptions(
  outcomes: readonly {
    skill_name?: string | null;
    rubrics?: readonly { uuid?: string; title?: string | null }[];
  }[]
): { uuid: string; title: string; competencies: string[] }[] {
  const options = new Map<string, { uuid: string; title: string; competencies: string[] }>();
  for (const outcome of outcomes) {
    for (const rubric of outcome.rubrics ?? []) {
      if (!rubric.uuid) continue;
      const option = options.get(rubric.uuid) ?? {
        uuid: rubric.uuid,
        title: rubric.title || 'Untitled rubric',
        competencies: [],
      };
      if (outcome.skill_name && !option.competencies.includes(outcome.skill_name)) {
        option.competencies.push(outcome.skill_name);
      }
      options.set(rubric.uuid, option);
    }
  }
  return [...options.values()];
}
