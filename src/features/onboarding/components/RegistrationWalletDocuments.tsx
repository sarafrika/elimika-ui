'use client';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { dayjs, localDate } from '@/lib/date';
import { documentPreviewType, documentSource } from '@/lib/document-preview';
import { getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import type { UserDocument } from '@/services/client';
import { deleteDocument, updateDocument, uploadDocument } from '@/services/client';
import {
  listDocumentsOptions,
  listDocumentTypesOptions,
  listEducationOptions,
  listExperienceOptions,
  listMembershipsOptions,
} from '@/services/client/@tanstack/react-query.gen';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Pencil, Plus, Trash2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { type FormEvent, useId, useRef, useState } from 'react';

const DocumentPreview = dynamic(
  () =>
    import('@/components/content-preview/LessonContentPreview').then(
      module => module.LessonContentPreview
    ),
  { ssr: false, loading: () => <Skeleton className='h-96 w-full' /> }
);

function documentEntries<T>(response: {
  data?: T[];
  error?: unknown;
  success?: boolean;
  message?: string;
}): T[] {
  if (response.error || response.success === false) {
    throw new Error(response.message || 'Unable to load documents or supporting records.');
  }
  return response.data ?? [];
}

export function RegistrationWalletDocuments({
  active,
  pending,
  onPendingChange,
  onDraftChange,
}: {
  active: boolean;
  pending: boolean;
  onPendingChange: (pending: boolean) => void;
  onDraftChange: (hasDraft: boolean) => void;
}) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [editingDocument, setEditingDocument] = useState<UserDocument | null>(null);
  const [hasFormDraft, setHasFormDraft] = useState(false);
  const [documentType, setDocumentType] = useState('');
  const [record, setRecord] = useState('none');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showUploadForm, setShowUploadForm] = useState(true);
  const [showDocuments, setShowDocuments] = useState(true);
  const [selectedDocument, setSelectedDocument] = useState<UserDocument | null>(null);
  const previewUrl = selectedDocument
    ? documentSource({
        file_path:
          selectedDocument.file_url ||
          selectedDocument.file_path ||
          (selectedDocument.uuid
            ? `/api/v1/me/profile/documents/${encodeURIComponent(selectedDocument.uuid)}/file`
            : undefined),
      })
    : null;
  const previewType = selectedDocument ? documentPreviewType(selectedDocument) : null;
  const queryClient = useQueryClient();
  const documents = useQuery({
    ...listDocumentsOptions(),
    enabled: active,
    staleTime: STALE_TIMES.entity,
    select: response => documentEntries(response),
  });
  const types = useQuery({
    ...listDocumentTypesOptions(),
    enabled: active,
    staleTime: STALE_TIMES.reference,
    select: response => documentEntries(response),
  });
  const education = useQuery({
    ...listEducationOptions(),
    enabled: active,
    staleTime: STALE_TIMES.entity,
    select: response => documentEntries(response),
  });
  const experience = useQuery({
    ...listExperienceOptions(),
    enabled: active,
    staleTime: STALE_TIMES.entity,
    select: response => documentEntries(response),
  });
  const memberships = useQuery({
    ...listMembershipsOptions(),
    enabled: active,
    staleTime: STALE_TIMES.entity,
    select: response => documentEntries(response),
  });
  const supportingQueries = [types, education, experience, memberships];
  const loading = supportingQueries.some(query => query.isLoading);
  const failed = supportingQueries.some(query => query.isError);
  const selectedType = types.data?.find(type => type.uuid === documentType);
  const records = [
    ...(education.data ?? []).flatMap(item =>
      item.uuid
        ? [
            {
              value: `education:${item.uuid}`,
              label: `Education: ${item.qualification} — ${item.school_name}`,
            },
          ]
        : []
    ),
    ...(experience.data ?? []).flatMap(item =>
      item.uuid
        ? [
            {
              value: `experience:${item.uuid}`,
              label: `Experience: ${item.position} — ${item.organisation_name}`,
            },
          ]
        : []
    ),
    ...(memberships.data ?? []).flatMap(item =>
      item.uuid
        ? [{ value: `membership:${item.uuid}`, label: `Membership: ${item.organisation_name}` }]
        : []
    ),
  ];

  const markDraft = () => {
    setHasFormDraft(true);
    onDraftChange(true);
  };

  const editDocument = (item: UserDocument) => {
    if (pending || hasFormDraft || editingDocument || !item.uuid) return;
    formRef.current?.reset();
    setEditingDocument(item);
    setDocumentType(item.document_type_uuid);
    setRecord(
      item.education_uuid
        ? `education:${item.education_uuid}`
        : item.experience_uuid
          ? `experience:${item.experience_uuid}`
          : item.membership_uuid
            ? `membership:${item.membership_uuid}`
            : 'none'
    );
    setShowUploadForm(true);
    setError('');
    setNotice('');
    markDraft();
  };

  const reset = () => {
    formRef.current?.reset();
    setDocumentType('');
    setRecord('none');
    setEditingDocument(null);
    setHasFormDraft(false);
    onDraftChange(false);
  };

  const upload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setError('');
    setNotice('');
    const values = new FormData(event.currentTarget);
    const file = values.get('file');
    if (!selectedType?.uuid || (!editingDocument && (!(file instanceof File) || !file.size))) {
      setError('Choose a document type and a non-empty file.');
      return;
    }
    const extensions = selectedType.allowed_extensions?.map(extension =>
      extension.replace(/^\./, '').toLowerCase()
    );
    const extension = file instanceof File ? file.name.split('.').pop()?.toLowerCase() : undefined;
    if (
      !editingDocument &&
      file instanceof File &&
      extensions?.length &&
      (!extension || !extensions.includes(extension))
    ) {
      setError(`Choose a file with one of these extensions: ${extensions.join(', ')}.`);
      return;
    }
    if (
      !editingDocument &&
      file instanceof File &&
      selectedType.max_file_size_mb &&
      file.size > selectedType.max_file_size_mb * 1024 * 1024
    ) {
      setError(`The file must be no larger than ${selectedType.max_file_size_mb} MB.`);
      return;
    }
    if (record !== 'none' && !records.some(item => item.value === record)) {
      setError('Choose an existing supporting record.');
      return;
    }
    const [category, uuid] = record.split(':');
    const title = String(values.get('title') ?? '').trim();
    const description = String(values.get('description') ?? '').trim();
    const expiry = String(values.get('expiry') ?? '');
    if (!title || (selectedType.requires_expiry && !expiry)) {
      setError('Complete the required document details.');
      return;
    }
    onPendingChange(true);
    try {
      const details = {
        document_type_uuid: selectedType.uuid,
        title,
        description: description || undefined,
        education_uuid: category === 'education' ? uuid : undefined,
        experience_uuid: category === 'experience' ? uuid : undefined,
        membership_uuid: category === 'membership' ? uuid : undefined,
        expiry_date: expiry ? localDate(expiry) : undefined,
      };
      const wasEditing = !!editingDocument;
      const response = editingDocument?.uuid
        ? await updateDocument({ path: { itemUuid: editingDocument.uuid }, body: details })
        : file instanceof File
          ? await uploadDocument({ body: { file }, query: details })
          : undefined;
      if (!response) throw new Error('Choose a file before uploading.');
      if (response.error) throw new Error('Unable to save this document. Please try again.');
      if (
        !response.data ||
        response.data.error ||
        response.data.success === false ||
        !response.data.data?.uuid
      ) {
        throw new Error(response.data?.message || 'The document was not saved.');
      }
      reset();
      setShowUploadForm(false);
      setShowDocuments(true);
      setNotice(wasEditing ? 'Document details updated.' : 'Document uploaded successfully.');
      await queryClient.invalidateQueries({ queryKey: listDocumentsOptions().queryKey });
    } catch (failure) {
      setError(getErrorMessage(failure, 'Unable to save this document. Please try again.'));
    } finally {
      onPendingChange(false);
    }
  };

  const remove = async (itemUuid: string) => {
    if (pending) return;
    onPendingChange(true);
    setError('');
    setNotice('');
    try {
      const response = await deleteDocument({ path: { itemUuid } });
      if (response.error) throw new Error('Unable to remove this document.');
      const result = response.data;
      if (
        result &&
        typeof result === 'object' &&
        (('error' in result && result.error) || ('success' in result && result.success === false))
      ) {
        throw new Error('Unable to remove this document.');
      }
      await queryClient.invalidateQueries({ queryKey: listDocumentsOptions().queryKey });
      setNotice('Document removed.');
    } catch (failure) {
      setError(getErrorMessage(failure, 'Unable to remove this document.'));
    } finally {
      onPendingChange(false);
    }
  };

  return (
    <div className='border-border space-y-4 rounded-md border p-4'>
      <h2 className='text-sm font-semibold'>Uploaded documents</h2>

      <div id={`${id}-documents`} hidden={!showDocuments} className='space-y-3'>
        {documents.isLoading ? (
          <Skeleton className='h-20 w-full' />
        ) : documents.isError ? (
          <EmptyState
            title='Unable to load documents'
            action={
              <Button type='button' variant='outline' onClick={() => void documents.refetch()}>
                Try again
              </Button>
            }
          />
        ) : documents.data?.length ? (
          documents.data.map(item => (
            <div
              key={item.uuid}
              className='border-border flex flex-wrap items-center justify-between gap-3 rounded-md border p-3'
            >
              <div className='min-w-0'>
                <p className='truncate text-sm font-medium'>
                  {item.title || item.original_filename || 'Document'}
                </p>
                <p className='text-muted-foreground text-xs'>
                  {item.original_filename} ·{' '}
                  {item.is_verified ? 'Verified' : item.status || 'Pending review'}
                </p>
              </div>
              <div className='flex shrink-0 items-center gap-1'>
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  disabled={!item.uuid}
                  onClick={() => setSelectedDocument(item)}
                  aria-label={`View ${item.title || item.original_filename || 'document'}`}
                >
                  <Eye className='size-4' />
                </Button>
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  disabled={pending || hasFormDraft || !item.uuid}
                  onClick={() => editDocument(item)}
                  aria-label={`Edit ${item.title || item.original_filename || 'document'}`}
                >
                  <Pencil className='size-4' />
                </Button>
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  disabled={pending || editingDocument?.uuid === item.uuid || !item.uuid}
                  aria-label={`Remove ${item.title || 'document'}`}
                  onClick={() => item.uuid && void remove(item.uuid)}
                >
                  <Trash2 className='size-4' />
                </Button>
              </div>
            </div>
          ))
        ) : (
          <EmptyState variant='compact' title='No supporting documents uploaded yet.' />
        )}
      </div>
      {showUploadForm ? (
        <h3 className='text-sm font-semibold'>
          {editingDocument ? 'Edit document details' : 'Upload supporting document'}
        </h3>
      ) : null}
      <p className='text-muted-foreground text-sm'>
        Upload credentials and other evidence. To support education, experience or membership, save
        the record in its tab first, then select it below.
      </p>
      {!showUploadForm ? (
        <Button
          type='button'
          variant='outline'
          disabled={pending}
          onClick={() => {
            setShowUploadForm(true);
            setNotice('');
            setError('');
          }}
        >
          <Plus className='size-4' />
          {documents.data?.length ? 'Upload another document' : 'Upload document'}
        </Button>
      ) : loading ? (
        <Skeleton className='h-24 w-full' />
      ) : failed ? (
        <EmptyState
          title='Unable to load upload options'
          action={
            <Button
              type='button'
              variant='outline'
              onClick={() =>
                void Promise.all(
                  supportingQueries.filter(query => query.isError).map(query => query.refetch())
                )
              }
            >
              Try again
            </Button>
          }
        />
      ) : !types.data?.some(type => type.uuid) ? (
        <EmptyState variant='compact' title='No document types are available.' />
      ) : (
        <form
          key={editingDocument?.uuid ?? 'upload'}
          ref={formRef}
          onSubmit={event => void upload(event)}
          onChange={markDraft}
          className='space-y-4'
        >
          <fieldset disabled={pending} className='grid gap-4 sm:grid-cols-2'>
            <legend className='sr-only'>
              {editingDocument ? 'Edit document details' : 'Upload supporting document'}
            </legend>
            <div className='space-y-2'>
              <Label htmlFor={`${id}-type`}>Document type *</Label>
              <Select
                required
                value={documentType}
                onValueChange={value => {
                  setDocumentType(value);
                  markDraft();
                }}
                disabled={pending}
              >
                <SelectTrigger id={`${id}-type`} className='w-full'>
                  <SelectValue placeholder='Select document type' />
                </SelectTrigger>
                <SelectContent className='w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-2rem)]'>
                  {types.data?.map(type =>
                    type.uuid ? (
                      <SelectItem
                        key={type.uuid}
                        value={type.uuid}
                        className='items-start whitespace-normal'
                      >
                        {type.description || type.name?.replaceAll('_', ' ') || 'Document'}
                      </SelectItem>
                    ) : null
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className='space-y-2'>
              <Label htmlFor={`${id}-record`}>Supporting record</Label>
              <Select
                value={record}
                onValueChange={value => {
                  setRecord(value);
                  markDraft();
                }}
                disabled={pending}
              >
                <SelectTrigger id={`${id}-record`} className='w-full'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className='w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-2rem)]'>
                  <SelectItem
                    value='none'
                    className='items-start whitespace-normal'
                  >
                    General credential or other evidence
                  </SelectItem>
                  {records.map(item => (
                    <SelectItem
                      key={item.value}
                      value={item.value}
                      className='items-start whitespace-normal'
                    >
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className='space-y-2'>
              <Label htmlFor={`${id}-title`}>Document title *</Label>
              <Input
                id={`${id}-title`}
                name='title'
                required
                defaultValue={editingDocument?.title || editingDocument?.original_filename || ''}
              />
            </div>
            <div className='space-y-2'>
              <Label htmlFor={`${id}-expiry`}>
                Expiry date{selectedType?.requires_expiry ? ' *' : ''}
              </Label>
              <Input
                id={`${id}-expiry`}
                name='expiry'
                defaultValue={
                  editingDocument?.expiry_date
                    ? dayjs.utc(editingDocument.expiry_date).format('YYYY-MM-DD')
                    : ''
                }
                type='date'
                required={selectedType?.requires_expiry}
              />
            </div>
            <div className='space-y-2 sm:col-span-2'>
              <Label htmlFor={`${id}-description`}>Description</Label>
              <Textarea
                id={`${id}-description`}
                name='description'
                rows={3}
                defaultValue={editingDocument?.description ?? ''}
              />
            </div>
            {!editingDocument ? (
              <div className='space-y-2 sm:col-span-2'>
                <Label htmlFor={`${id}-file`}>File *</Label>
                <Input
                  key={documentType}
                  id={`${id}-file`}
                  name='file'
                  type='file'
                  required
                  accept={
                    selectedType?.allowed_extensions
                      ?.map(extension => `.${extension.replace(/^\./, '')}`)
                      .join(',') || undefined
                  }
                />
                <p className='text-muted-foreground text-xs'>
                  {selectedType?.allowed_extensions?.join(', ')}
                  {selectedType?.max_file_size_mb
                    ? ` · Maximum ${selectedType.max_file_size_mb} MB`
                    : ''}
                </p>
              </div>
            ) : (
              <p className='text-muted-foreground text-sm sm:col-span-2'>
                The uploaded file stays attached when you edit its details.
              </p>
            )}
          </fieldset>
          <div className='flex gap-2'>
            <Button type='submit' disabled={pending || !documentType}>
              {pending ? <Spinner className='size-4' /> : null}
              {editingDocument ? 'Save changes' : 'Upload document'}
            </Button>
            <Button
              type='button'
              variant='outline'
              disabled={pending}
              onClick={() => {
                reset();
                setShowUploadForm(false);
                setError('');
                setNotice('');
              }}
            >
              {editingDocument ? 'Cancel changes' : 'Cancel upload'}
            </Button>
          </div>
        </form>
      )}
      <Dialog
        open={!!selectedDocument}
        onOpenChange={open => {
          if (!open) setSelectedDocument(null);
        }}
      >
        <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-4xl'>
          <DialogHeader>
            <DialogTitle>
              {selectedDocument?.title ||
                selectedDocument?.original_filename ||
                'Uploaded document'}
            </DialogTitle>
            <DialogDescription>
              {selectedDocument?.description || 'View your uploaded document below.'}
            </DialogDescription>
          </DialogHeader>
          {previewUrl ? (
            <>
              {previewType ? (
                <DocumentPreview
                  key={`${selectedDocument?.uuid}:${previewUrl}`}
                  content={{
                    file_url: previewUrl,
                    title:
                      selectedDocument?.original_filename || selectedDocument?.title || 'Document',
                    mime_type: selectedDocument?.mime_type,
                  }}
                  contentType={previewType}
                />
              ) : (
                <EmptyState variant='compact' title='Download this file to view it.' />
              )}
              <Button asChild variant='outline'>
                <a href={previewUrl} download={selectedDocument?.original_filename || 'document'}>
                  Download document
                </a>
              </Button>
            </>
          ) : (
            <EmptyState
              variant='compact'
              title='No accessible file URL was provided for this document.'
            />
          )}
        </DialogContent>
      </Dialog>
      {error ? (
        <p role='alert' className='text-destructive text-sm'>
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role='status' className='text-muted-foreground text-sm'>
          {notice}
        </p>
      ) : null}
    </div>
  );
}
