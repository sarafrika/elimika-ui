import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildDocumentReviewDecisions,
  organisationDocumentSource,
} from './organisation-document-review';

test('API evidence uses authenticated media and unsafe URLs cannot be opened', () => {
  assert.equal(
    organisationDocumentSource({
      file_path: 'https://api.elimika.sarafrika.com/api/v1/files/example.pdf',
    }),
    '/api/proxy/api/v1/files/example.pdf'
  );
  for (const file_path of [
    'javascript:alert(1)',
    'data:text/html,test',
    '//example.com/file',
    '../storage/example.pdf',
    'profile_documents/../private.pdf',
    'profile_documents/%2e%2e/private.pdf',
    '',
  ]) {
    assert.equal(organisationDocumentSource({ file_path }), null);
  }
});

test('storage keys returned by document APIs resolve through the authenticated files endpoint', () => {
  for (const file_path of [
    'profile_documents/org/certificate.pdf',
    '/profile_documents/org/certificate.pdf',
    'organisation_documents/org/certificate.pdf',
    'storage/example.pdf',
  ]) {
    assert.equal(
      organisationDocumentSource({ file_path }),
      `/api/proxy/api/v1/files/${file_path.replace(/^\//, '')}`
    );
  }
  assert.equal(
    organisationDocumentSource({ file_path: 'profile_documents/org/registration certificate.pdf' }),
    '/api/proxy/api/v1/files/profile_documents/org/registration%20certificate.pdf'
  );
});

test('review requires a flagged current document and a nonempty note for changes requested', () => {
  const documents = [{ uuid: 'current' }];
  assert.throws(
    () => buildDocumentReviewDecisions(documents, {}, 'request_changes'),
    /at least one/
  );
  assert.throws(
    () =>
      buildDocumentReviewDecisions(
        documents,
        {
          current: { decision: 'request_changes', note: '   ' },
        },
        'request_changes'
      ),
    /Add a note/
  );
  assert.deepEqual(
    buildDocumentReviewDecisions(
      documents,
      {
        current: { decision: 'request_changes', note: ' Renew certificate. ' },
      },
      'request_changes'
    ),
    [{ document_uuid: 'current', decision: 'request_changes', note: 'Renew certificate.' }]
  );
});

test('review never submits unknown or superseded documents and omits untouched ones', () => {
  assert.deepEqual(buildDocumentReviewDecisions([{ uuid: 'current' }], {}, 'approve'), []);
  assert.throws(
    () =>
      buildDocumentReviewDecisions(
        [{ uuid: 'current' }],
        {
          unknown: { decision: 'approve', note: '' },
        },
        'approve'
      ),
    /replaced/
  );
  assert.throws(
    () =>
      buildDocumentReviewDecisions(
        [{ uuid: 'old', status: 'Superseded' }],
        {
          old: { decision: 'approve', note: '' },
        },
        'approve'
      ),
    /replaced/
  );
});

test('approval blocks unresolved current changes but allows an explicit new document decision', () => {
  const documents = [{ uuid: 'current', status: 'Changes Requested' as const }];
  assert.throws(() => buildDocumentReviewDecisions(documents, {}, 'approve'), /Resolve every/);
  assert.throws(
    () =>
      buildDocumentReviewDecisions(
        documents,
        {
          current: { decision: 'request_changes', note: 'Renew it.' },
        },
        'approve'
      ),
    /Resolve every/
  );
  assert.deepEqual(
    buildDocumentReviewDecisions(
      documents,
      {
        current: { decision: 'approve', note: '' },
      },
      'approve'
    ),
    [{ document_uuid: 'current', decision: 'approve', note: undefined }]
  );
});

test('canonical document view URLs take priority and use the authenticated proxy', () => {
  assert.equal(
    organisationDocumentSource({
      view_url: 'https://api.elimika.sarafrika.com/api/v1/organisations/org/documents/doc/view',
      file_path: 'organisation_documents/org/certificate.pdf',
    }),
    '/api/proxy/api/v1/organisations/org/documents/doc/view'
  );
  assert.equal(organisationDocumentSource({ view_url: 'javascript:alert(1)' }), null);
});

test('final organisation review includes all draft decisions and their latest notes', () => {
  const documents = [
    { uuid: 'approve' },
    { uuid: 'reject' },
    { uuid: 'changes' },
    { uuid: 'untouched' },
  ];
  const decisions = buildDocumentReviewDecisions(
    documents,
    {
      approve: { decision: 'approve', note: '  Registration checked.  ' },
      reject: { decision: 'reject', note: 'Incorrect document.' },
      changes: { decision: 'request_changes', note: '  Upload a current certificate. ' },
    },
    'request_changes'
  );
  assert.deepEqual(decisions, [
    { document_uuid: 'approve', decision: 'approve', note: 'Registration checked.' },
    { document_uuid: 'reject', decision: 'reject', note: 'Incorrect document.' },
    {
      document_uuid: 'changes',
      decision: 'request_changes',
      note: 'Upload a current certificate.',
    },
  ]);
  assert.equal(new Set(decisions.map(document => document.document_uuid)).size, decisions.length);
  assert.deepEqual(documents, [
    { uuid: 'approve' },
    { uuid: 'reject' },
    { uuid: 'changes' },
    { uuid: 'untouched' },
  ]);
});
