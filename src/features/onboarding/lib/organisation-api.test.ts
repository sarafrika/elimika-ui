import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { localDate } from '@/lib/date';
import { client } from '@/services/client/client.gen';
import {
  createOrganisation,
  updateOrganisation,
  getOrganisationDocuments,
  uploadOrganisationDocument,
  requestOrganisationVerification,
} from '@/services/client/sdk.gen';
import {
  buildOrganisationRegistrationPayload,
  organisationRegistrationSchema,
} from '@/src/features/organisation/forms/shared/organisation-profile';
import { acceptedProfileUuid } from './application-draft';
import { requireApiData, requireApiSuccess } from './user-onboarding';

const originalConfig = client.getConfig();
after(() => client.setConfig(originalConfig));

test('organisation onboarding saves profile and capabilities, uploads multipart evidence, then requests review', async () => {
  const requests: string[] = [];
  client.setConfig({
    baseUrl: 'https://organisation.example.test',
    auth: () => 'signed-in-user',
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      assert.equal(request.headers.get('authorization'), 'Bearer signed-in-user');
      requests.push(`${request.method} ${url.pathname}`);
      if (request.method === 'POST' && url.pathname.endsWith('/documents/upload')) {
        assert.equal(url.searchParams.get('document_type_uuid'), 'registration-document');
        assert.equal(url.searchParams.get('expiry_date'), '2028-05-12');
        assert.match(request.headers.get('content-type') ?? '', /^multipart\/form-data; boundary=/);
        const uploaded = (await request.formData()).get('file');
        assert.ok(uploaded instanceof File);
        assert.equal(uploaded.name, 'certificate.pdf');
        assert.equal(await uploaded.text(), 'registration certificate');
        return Response.json(
          {
            success: true,
            data: {
              uuid: 'uploaded-document',
              document_type_uuid: 'registration-document',
              organisation_uuid: 'organisation-id',
            },
          },
          { status: 201 }
        );
      }
      if (request.method === 'GET') return Response.json({ success: true, data: [] });
      if (!url.pathname.endsWith('/request-verification')) {
        const body = await request.json();
        assert.equal(body.organisation_type, 'SCHOOL_OR_TRAINING_INSTITUTION');
        assert.equal(body.description, 'Community classes.');
        assert.deepEqual(body.capabilities, request.method === 'POST' ? [] : ['TRAIN', 'PUBLISH']);
        return Response.json(
          { success: true, data: { uuid: 'organisation-id', ...body } },
          { status: request.method === 'POST' ? 201 : 200 }
        );
      }
      return Response.json({
        success: true,
        data: { uuid: 'organisation-id', name: 'Academy', active: true },
      });
    },
  });
  const values = organisationRegistrationSchema.parse({
    name: 'Academy',
    category: 'School / Training institution',
    description: 'Community classes.',
    is_representative: true,
  });
  const created = await createOrganisation({ body: buildOrganisationRegistrationPayload(values) });
  if (created.error) throw created.error;
  const uuid = acceptedProfileUuid(created);
  assert.equal(uuid, 'organisation-id');
  assert.ok(uuid);
  const updated = await updateOrganisation({
    path: { uuid },
    body: buildOrganisationRegistrationPayload({ ...values, capabilities: ['train', 'publish'] }),
  });
  if (updated.error) throw updated.error;
  const documents = await getOrganisationDocuments({ path: { uuid } });
  if (documents.error) throw documents.error;
  assert.deepEqual(requireApiData(documents.data!), []);
  const uploaded = await uploadOrganisationDocument({
    path: { uuid },
    body: {
      file: new File(['registration certificate'], 'certificate.pdf', { type: 'application/pdf' }),
    },
    query: {
      document_type_uuid: 'registration-document',
      title: 'Registration certificate',
      expiry_date: localDate('2028-05-12'),
    },
  });
  if (uploaded.error) throw uploaded.error;
  assert.equal(requireApiData(uploaded.data!).uuid, 'uploaded-document');
  const submitted = await requestOrganisationVerification({ path: { uuid } });
  if (submitted.error) throw submitted.error;
  requireApiSuccess(submitted.data!);
  assert.deepEqual(requests, [
    'POST /api/v1/organisations',
    'PUT /api/v1/organisations/organisation-id',
    'GET /api/v1/organisations/organisation-id/documents',
    'POST /api/v1/organisations/organisation-id/documents/upload',
    'POST /api/v1/organisations/organisation-id/request-verification',
  ]);
});

test('a rejected document upload exposes the backend error for retry', async () => {
  client.setConfig({
    baseUrl: 'https://organisation.example.test',
    auth: undefined,
    fetch: async () =>
      Response.json(
        { success: false, message: 'This document type requires a future expiry date.' },
        { status: 400 }
      ),
  });
  const response = await uploadOrganisationDocument({
    path: { uuid: 'organisation-id' },
    body: { file: new File(['certificate'], 'certificate.pdf') },
    query: { document_type_uuid: 'registration-document' },
  });
  assert.equal(response.data, undefined);
  assert.ok(response.error);
});
