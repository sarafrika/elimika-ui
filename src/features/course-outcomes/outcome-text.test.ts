import assert from 'node:assert/strict';
import { test } from 'node:test';
import { outcomeDraftProblem, outcomeRubricOptions, writeOutcomeLines } from './outcome-text';

test('writes the same escaped list the API writes to objectives', () => {
  assert.equal(
    writeOutcomeLines(['Play scales & arpeggios', ' Read <simple> notation ', '']),
    '<ul><li>Play scales &amp; arpeggios</li><li>Read &lt;simple&gt; notation</li></ul>'
  );
  assert.equal(writeOutcomeLines([' ']), '');
});

test('names every outcome still missing a competency', () => {
  const outcome = (description: string, skill: boolean) => ({
    key: description,
    description,
    skill: skill ? { uuid: 's', name: 'Technique' } : null,
    rubrics: [],
  });
  assert.equal(
    outcomeDraftProblem([outcome('Play', true), outcome('Read', false)]),
    'Link a competency to learning outcome 2.'
  );
  assert.equal(outcomeDraftProblem([outcome('', false), outcome('Play', true)]), null);
});

test('lists each outcome rubric once with the competencies it evidences', () => {
  const options = outcomeRubricOptions([
    { skill_name: 'Technique', rubrics: [{ uuid: 'scales', title: 'Scales' }] },
    {
      skill_name: 'Musicianship',
      rubrics: [
        { uuid: 'scales', title: 'Scales' },
        { uuid: 'recital', title: 'Recital' },
      ],
    },
  ]);
  assert.deepEqual(options, [
    { uuid: 'scales', title: 'Scales', competencies: ['Technique', 'Musicianship'] },
    { uuid: 'recital', title: 'Recital', competencies: ['Musicianship'] },
  ]);
});
