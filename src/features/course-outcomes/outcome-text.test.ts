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

test('names what still blocks saving: unassigned, blank or repeated competencies', () => {
  const outcome = (key: string, description = key) => ({
    key,
    description,
    domain: null,
    conditions: '',
    standard: '',
  });
  const competency = (name: string, outcomeKeys: string[]) => ({
    key: `${name}-${outcomeKeys.join('+')}`,
    outcomeKeys,
    name,
    description: '',
    level: '',
    rubrics: [],
    rules: DEFAULT_COMPETENCY_RULES,
  });
  const outcomes = [outcome('play', 'Play'), outcome('read', 'Read'), outcome('blank', '')];

  assert.equal(
    outcomeDraftProblem({
      outcomes,
      competencies: [competency('Technique', ['play']), competency('Pulse', [])],
    }),
    'Choose at least one outcome for Pulse.'
  );
  assert.equal(
    outcomeDraftProblem({
      outcomes,
      competencies: [competency('Technique', ['play']), competency(' technique ', ['read'])],
    }),
    'technique is listed twice. A course names each competency once.'
  );
  // A competency whose only outcome was removed counts as unassigned; an outcome without a competency
  // may be saved, and one competency may serve two outcomes.
  assert.equal(
    outcomeDraftProblem({ outcomes, competencies: [competency('Technique', ['gone'])] }),
    'Choose at least one outcome for Technique.'
  );
  assert.equal(
    outcomeDraftProblem({ outcomes, competencies: [competency('Technique', ['play', 'read'])] }),
    null
  );
});

test('lists each rubric of the master rubric once with the competencies it evidences', () => {
  const options = outcomeRubricOptions({
    competencies: [
      { name: 'Technique', rubrics: [{ uuid: 'scales', title: 'Scales' }] },
      { name: 'Pulse control', rubrics: [{ uuid: 'scales', title: 'Scales' }] },
      {
        name: 'Musicianship',
        rubrics: [
          { uuid: 'scales', title: 'Scales' },
          { uuid: 'recital', title: '' },
        ],
      },
    ],
  });
  assert.deepEqual(options, [
    {
      uuid: 'scales',
      title: 'Scales',
      competencies: ['Technique', 'Pulse control', 'Musicianship'],
    },
    { uuid: 'recital', title: 'Untitled rubric', competencies: ['Musicianship'] },
  ]);
});
