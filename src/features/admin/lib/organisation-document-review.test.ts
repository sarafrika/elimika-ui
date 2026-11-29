import assert from 'node:assert/strict';
import { test } from 'node:test';
import { organisationDocumentSource } from './organisation-document-review';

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
