import assert from 'node:assert/strict';
import { test } from 'node:test';
import { organisationDocumentIssues } from './organisation-documents';

const required = { uuid: 'certificate', name: 'Registration certificate', is_required: true };
const payout = {
  uuid: 'supporting',
  reviewKey: 'organisation-payout-details',
  name: 'Payout details',
  is_required: false,
};
const file = new Blob(['evidence']);
const today = '2026-11-27';

test('required attachments and previously uploaded documents both satisfy submission', () => {
  assert.deepEqual(
    organisationDocumentIssues([required, payout], { certificate: { file } }, () => false, today),
    []
  );
  assert.deepEqual(
    organisationDocumentIssues([required, payout], {}, type => type.uuid === required.uuid, today),
    []
  );
});

test('missing documents identify their names and optional payout details do not block submission', () => {
  assert.deepEqual(
    organisationDocumentIssues([required, payout], {}, () => false, today),
    ['Registration certificate: attach a document.']
  );
  assert.deepEqual(
    organisationDocumentIssues([payout], {}, () => false, today),
    []
  );
});

test('invalid attachments and missing or expired dates explain how to correct them', () => {
  const expiring = { ...required, requires_expiry: true };
  for (const expiryDate of [undefined, '2026-11-26']) {
    assert.deepEqual(
      organisationDocumentIssues(
        [expiring],
        { certificate: { file, expiryDate } },
        () => false,
        today
      ),
      ['Registration certificate: enter an expiry date of today or later.']
    );
  }
  assert.deepEqual(
    organisationDocumentIssues(
      [expiring],
      { certificate: { file, expiryDate: today } },
      () => false,
      today
    ),
    []
  );
  assert.deepEqual(
    organisationDocumentIssues(
      [payout],
      {
        'organisation-payout-details': { file, validationError: 'File must be 10 MB or smaller.' },
      },
      () => false,
      today
    ),
    ['Payout details: File must be 10 MB or smaller.']
  );
});
