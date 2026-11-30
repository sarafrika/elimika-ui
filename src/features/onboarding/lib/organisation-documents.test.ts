import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  organisationDocumentIssues,
  organisationDocumentReuploadMethod,
} from './organisation-documents';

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

test('changes requested use replacement while rejected documents use a new upload', () => {
  const flagged = { uuid: 'flagged', status: 'Changes Requested' as const };
  const rejected = {
    uuid: 'rejected',
    document_type_uuid: 'certificate',
    status: 'Rejected' as const,
  };
  assert.equal(organisationDocumentReuploadMethod(flagged, [flagged]), 'replace');
  assert.equal(organisationDocumentReuploadMethod(rejected, [rejected]), 'upload');
  assert.equal(
    organisationDocumentReuploadMethod({ ...rejected, document_type_uuid: undefined }, [rejected]),
    null
  );
  assert.equal(organisationDocumentReuploadMethod(flagged, []), null);
});

test('a fresh uploaded version removes the re-upload action from the rejected record', () => {
  const rejected = {
    uuid: 'old',
    title: 'Registration',
    document_type_uuid: 'certificate',
    status: 'Rejected' as const,
  };
  const pending = { ...rejected, uuid: 'new', status: 'Pending Review' as const };
  assert.equal(organisationDocumentReuploadMethod(rejected, [rejected, pending]), null);
  assert.equal(
    organisationDocumentReuploadMethod(rejected, [
      rejected,
      { ...pending, title: 'Payout details' },
    ]),
    'upload'
  );
  assert.equal(organisationDocumentReuploadMethod(pending, [pending]), null);
  assert.equal(
    organisationDocumentReuploadMethod({ ...rejected, status: 'Superseded' }, [rejected]),
    null
  );
});
