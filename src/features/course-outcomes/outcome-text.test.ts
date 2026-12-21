import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_COMPETENCY_RULES } from '@/lib/course-setup';
import { outcomeDraftProblem, outcomeRubricOptions, writeOutcomeLines } from './outcome-text';

test('writes the same escaped list the API writes to objectives', () => {
  assert.equal(
    writeOutcomeLines(['Play scales & arpeggios', ' Read <simple> notation ', '']),
    '<ul><li>Play scales &amp; arpeggios</li><li>Read &lt;simple&gt; notation</li></ul>'
  );
  assert.equal(writeOutcomeLines([' ']), '');
});

test('names what still blocks saving: unassigned, repeated or missing competencies', () => {
  const outcome = (key: string, description = key) => ({ key, description });
  const competency = (name: string, outcomeKey: string | null) => ({
    key: `${name}-${outcomeKey}`,
    outcomeKey,
    name,
    rubrics: [],
    rules: DEFAULT_COMPETENCY_RULES,
  });
  const outcomes = [outcome('play', 'Play'), outcome('read', 'Read'), outcome('blank', '')];

  assert.equal(
    outcomeDraftProblem({
      outcomes,
      competencies: [competency('Technique', 'play'), competency('Pulse', null)],
    }),
    'Choose the outcome that Pulse belongs to.'
  );
  assert.equal(
    outcomeDraftProblem({
      outcomes,
      competencies: [competency('Technique', 'play'), competency(' technique ', 'play')],
    }),
    ' technique  is linked to learning outcome 1 twice.'
  );
  assert.equal(
    outcomeDraftProblem({ outcomes, competencies: [competency('Technique', 'play')] }),
    'Add a competency to learning outcome 2.'
  );
  // A competency whose outcome was removed counts as unassigned; the same skill may serve two outcomes.
  assert.equal(
    outcomeDraftProblem({ outcomes, competencies: [competency('Technique', 'gone')] }),
    'Choose the outcome that Technique belongs to.'
  );
  assert.equal(
    outcomeDraftProblem({
      outcomes,
      competencies: [competency('Technique', 'play'), competency('Technique', 'read')],
    }),
    null
  );
});

test('lists each rubric of the master rubric once with the competencies it evidences', () => {
  const options = outcomeRubricOptions([
    {
      competencies: [
        { name: 'Technique', rubrics: [{ uuid: 'scales', title: 'Scales' }] },
        { name: 'Pulse control', rubrics: [{ uuid: 'scales', title: 'Scales' }] },
      ],
    },
    {
      competencies: [
        {
          name: 'Musicianship',
          rubrics: [
            { uuid: 'scales', title: 'Scales' },
            { uuid: 'recital', title: '' },
          ],
        },
      ],
    },
    { competencies: [] },
  ]);
  assert.deepEqual(options, [
    {
      uuid: 'scales',
      title: 'Scales',
      competencies: ['Technique', 'Pulse control', 'Musicianship'],
    },
    { uuid: 'recital', title: 'Untitled rubric', competencies: ['Musicianship'] },
  ]);
});
