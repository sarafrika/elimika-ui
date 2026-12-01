'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Download, Eye, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { StatusBadge } from '@/components/data-display';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import { documentSource, documentPreviewType } from '@/lib/document-preview';
import { organisationDocumentReuploadMethod } from '../lib/organisation-documents';
import { formatDate, localDate } from '@/lib/date';
import { getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import {
  type OrganisationDocument,
  deleteOrganisationDocument,
  replaceOrganisationDocument,
  uploadOrganisationDocument,
} from '@/services/client';
import {
  getDomainOnboardingQueryKey,
  getOrganisationDocumentsOptions,
  getOrganisationDocumentsQueryKey,
} from '@/services/client/@tanstack/react-query.gen';
import { requireApiData } from '../lib/user-onboarding';
import { organisationApplicantError } from '@/lib/organisation-review-errors';
import { resubmitOrganisationApplication } from '../lib/resubmit-organisation-application';

const DocumentPreview = dynamic(
  () =>
    import('@/components/content-preview/LessonContentPreview').then(
      module => module.LessonContentPreview
    ),
  { ssr: false, loading: () => <Skeleton className='h-96 w-full' /> }
);

/** Uses the full current document list so optional flagged documents also block submission. */
export function OrganisationApplicationDocuments({
  organisationUuid,
  allowResubmit = false,
  onSubmitted,
  disabled = false,
  mode = 'full',
}: {
  organisationUuid: string;
  allowResubmit?: boolean;
  onSubmitted?: () => void;
  disabled?: boolean;
  mode?: 'full' | 'summary' | 'reuploads';
}) {
  const queryClient = useQueryClient();
  const [selectedDocumentUuid, setSelectedDocumentUuid] = useState<string>();
  const [removalTarget, setRemovalTarget] = useState<OrganisationDocument | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const query = useQuery({
    ...getOrganisationDocumentsOptions({ path: { uuid: organisationUuid } }),
    enabled: Boolean(organisationUuid),
    staleTime: STALE_TIMES.live,
    select: response => requireApiData(response),
    retry: false,
  });
  const history = useQuery({
    ...getOrganisationDocumentsOptions({
      path: { uuid: organisationUuid },
      query: { include_superseded: true },
    }),
    enabled: showHistory && Boolean(organisationUuid),
    staleTime: STALE_TIMES.live,
    select: response => requireApiData(response),
    retry: false,
  });
  const resubmit = useMutation({
    mutationFn: resubmitOrganisationApplication,
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: getDomainOnboardingQueryKey({ path: { domain: 'organisation_user' } }),
      });
      toast.success('Your organisation application is pending admin review.');
      onSubmitted?.();
    },
    onError: (error: Error) => {
      toast.error(error.message);
      void query.refetch();
    },
  });
  const remove = useMutation({
    mutationFn: async (documentUuid: string) => {
      if (
        disabled ||
        !organisationUuid ||
        !query.data?.some(
          document => document.uuid === documentUuid && document.status === 'Rejected'
        )
      ) {
        throw new Error(
          'Only current rejected documents can be removed. Refresh the document list and try again.'
        );
      }
      const { data, error } = await deleteOrganisationDocument({
        path: { uuid: organisationUuid, documentUuid },
      });
      if (error)
        throw new Error(
          getErrorMessage(error, 'Unable to remove the rejected document. Please try again.')
        );
      if (!data || data.error || data.success === false)
        throw new Error(
          getErrorMessage(data, 'Document removal was not confirmed. Please try again.')
        );
    },
    onSuccess: async (_data, documentUuid) => {
      for (const queryKey of [
        getOrganisationDocumentsQueryKey({ path: { uuid: organisationUuid } }),
        getOrganisationDocumentsQueryKey({
          path: { uuid: organisationUuid },
          query: { include_superseded: true },
        }),
      ]) {
        queryClient.setQueryData(
          queryKey,
          (previous: { data?: OrganisationDocument[] } | undefined) =>
            previous
              ? {
                  ...previous,
                  data: previous.data?.filter(document => document.uuid !== documentUuid),
                }
              : previous
        );
      }
      if (selectedDocumentUuid === documentUuid) setSelectedDocumentUuid(undefined);
      setRemovalTarget(null);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: getOrganisationDocumentsQueryKey({ path: { uuid: organisationUuid } }),
        }),
        queryClient.invalidateQueries({
          queryKey: getOrganisationDocumentsQueryKey({
            path: { uuid: organisationUuid },
            query: { include_superseded: true },
          }),
        }),
        queryClient.invalidateQueries({
          queryKey: getDomainOnboardingQueryKey({ path: { domain: 'organisation_user' } }),
        }),
      ]);
      toast.success('Rejected document removed.');
    },
    onError: (error: Error) => {
      toast.error(error.message);
      void query.refetch();
    },
  });
  if (query.isPending) return <Skeleton className='h-40 w-full' />;
  if (query.isError)
    return (
      <EmptyState
        title='Unable to load organisation documents'
        description='Reload the documents before replacing files or resubmitting.'
        action={
          <Button type='button' variant='outline' onClick={() => void query.refetch()}>
            Try again
          </Button>
        }
      />
    );
  const currentDocuments = query.data.filter(document => document.status !== 'Superseded');
  const outstanding = currentDocuments.filter(document => document.status === 'Changes Requested');
  const documents =
    mode === 'reuploads'
      ? currentDocuments.filter(document =>
          organisationDocumentReuploadMethod(document, currentDocuments)
        )
      : showHistory
        ? (history?.data ?? query.data)
        : currentDocuments;
  const selectedDocument = documents.find(document => document.uuid === selectedDocumentUuid);
  const selectedSource = selectedDocument ? documentSource(selectedDocument) : null;
  const selectedPreviewType = selectedDocument ? documentPreviewType(selectedDocument) : null;

  return (
    <section className='space-y-4 text-left' aria-label='Organisation document feedback'>
      {mode !== 'reuploads' ? (
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <h2 className='text-lg font-semibold'>Organisation documents</h2>
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={() => setShowHistory(current => !current)}
          >
            {showHistory ? 'Hide replacement history' : 'Show replacement history'}
          </Button>
        </div>
      ) : null}
      {showHistory && history?.isLoading ? <Skeleton className='h-16 w-full' /> : null}
      {showHistory && history?.isError ? (
        <EmptyState
          title='Unable to load replacement history'
          action={
            <Button type='button' variant='outline' onClick={() => void history.refetch()}>
              Try again
            </Button>
          }
        />
      ) : null}
      {documents.length ? (
        <ul className='space-y-3'>
          {documents.map((document, index) => (
            <li
              key={document.uuid ?? index}
              className='border-border space-y-2 rounded-md border p-4'
            >
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <h3 className='font-medium'>
                  {document.title || document.original_filename || 'Supporting document'}
                </h3>
                <div className='flex flex-wrap items-center gap-2'>
                  <StatusBadge status={document.status} />
                  {mode === 'full' &&
                  document.status === 'Rejected' &&
                  document.uuid &&
                  currentDocuments.some(
                    current => current.uuid === document.uuid && current.status === 'Rejected'
                  ) ? (
                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      className='text-destructive'
                      disabled={disabled || resubmit.isPending || remove.isPending}
                      onClick={() => setRemovalTarget(document)}
                    >
                      <Trash2 className='size-4' /> Remove
                    </Button>
                  ) : null}
                  {documentSource(document) ? (
                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      onClick={() => setSelectedDocumentUuid(document.uuid)}
                      disabled={!document.uuid}
                    >
                      <Eye className='size-4' /> View document
                    </Button>
                  ) : null}
                </div>
              </div>
              <p className='text-muted-foreground text-xs'>
                {document.document_type_name || 'Supporting document'}
                {document.reviewed_at ? ` · Reviewed ${formatDate(document.reviewed_at)}` : ''}
              </p>
              {document.review_note ? (
                <p className='text-sm whitespace-pre-wrap'>{document.review_note}</p>
              ) : null}
              {document.replaces_document_uuid ? (
                <p className='text-muted-foreground text-xs'>
                  Replaces document {document.replaces_document_uuid}
                </p>
              ) : null}
              {mode !== 'summary' &&
              document.uuid &&
              organisationDocumentReuploadMethod(document, currentDocuments) ? (
                <ReplaceDocument
                  key={document.uuid}
                  organisationUuid={organisationUuid}
                  documentUuid={document.uuid}
                  document={document}
                  disabled={disabled || resubmit.isPending || remove.isPending}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title={
            mode === 'reuploads'
              ? 'No documents need re-uploading'
              : 'No organisation documents found'
          }
        />
      )}
      {selectedDocument && selectedSource ? (
        <section
          className='border-border min-w-0 space-y-4 rounded-md border p-4'
          aria-label='Uploaded document preview'
        >
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h3 className='min-w-0 font-medium break-words'>
              {selectedDocument.title || selectedDocument.original_filename || 'Document'}
            </h3>
            <div className='flex items-center gap-2'>
              <Button type='button' variant='outline' size='sm' asChild>
                <a
                  href={selectedSource}
                  download={selectedDocument.original_filename || true}
                  target='_blank'
                  rel='noreferrer'
                >
                  <Download className='size-4' /> Download
                </a>
              </Button>
              <Button
                type='button'
                variant='ghost'
                size='sm'
                onClick={() => setSelectedDocumentUuid(undefined)}
                aria-label='Close document preview'
              >
                <X className='size-4' /> Close
              </Button>
            </div>
          </div>
          {selectedPreviewType ? (
            <DocumentPreview
              key={`${selectedDocument.uuid}:${selectedSource}`}
              content={{
                file_url: selectedSource,
                title: selectedDocument.original_filename || selectedDocument.title,
                mime_type: selectedDocument.mime_type,
              }}
              contentType={selectedPreviewType}
            />
          ) : (
            <EmptyState title='Preview is unavailable for this file type. Download the document to view it.' />
          )}
        </section>
      ) : null}
      {allowResubmit && mode === 'full' ? (
        <div className='space-y-2'>
          <p className='text-muted-foreground text-sm' role='status'>
            {outstanding.length
              ? `Replace all ${outstanding.length} flagged documents before resubmitting, including optional documents.`
              : 'All document change requests are resolved. You can resubmit for review.'}
          </p>
          <Button
            type='button'
            disabled={
              disabled ||
              remove.isPending ||
              removalTarget !== null ||
              outstanding.length > 0 ||
              query.isFetching ||
              resubmit.isPending ||
              resubmit.isSuccess
            }
            onClick={async () => {
              // Recheck the server immediately before submission; still handle a stale-state 409.
              const latest = await query.refetch();
              if (
                latest.isError ||
                !latest.data ||
                latest.data.some(document => document.status === 'Changes Requested')
              ) {
                toast.error(
                  'Reload the documents and replace every flagged file before resubmitting.'
                );
                return;
              }
              resubmit.mutate();
            }}
          >
            {resubmit.isPending ? <Spinner /> : null} Resubmit application
          </Button>
        </div>
      ) : null}
      <AlertDialog
        open={removalTarget !== null}
        onOpenChange={open => {
          if (!open && !remove.isPending) setRemovalTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove rejected document?</AlertDialogTitle>
            <AlertDialogDescription>
              Remove “{removalTarget?.title || removalTarget?.original_filename || 'this document'}”
              from your organisation uploads? If this document is required, upload a replacement
              before resubmitting.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              type='button'
              variant='outline'
              disabled={remove.isPending}
              onClick={() => setRemovalTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type='button'
              variant='destructive'
              disabled={disabled || remove.isPending || resubmit.isPending || !removalTarget?.uuid}
              onClick={() => {
                if (removalTarget?.uuid) remove.mutate(removalTarget.uuid);
              }}
            >
              {remove.isPending ? <Spinner /> : <Trash2 className='size-4' />}
              {remove.isPending ? 'Removing…' : 'Remove document'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function ReplaceDocument({
  organisationUuid,
  documentUuid,
  document,
  disabled,
}: {
  organisationUuid: string;
  documentUuid: string;
  document: OrganisationDocument;
  disabled: boolean;
}) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File>();
  const [expiryDate, setExpiryDate] = useState('');
  const replace = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Select a replacement file.');
      const metadata = {
        title: document.title,
        description: document.description,
        expiry_date: expiryDate ? localDate(expiryDate) : undefined,
      };
      const upload = () => {
        if (!document.document_type_uuid)
          throw new Error(
            'The document type is missing. Refresh the documents before re-uploading.'
          );
        return uploadOrganisationDocument({
          path: { uuid: organisationUuid },
          body: { file },
          query: { ...metadata, document_type_uuid: document.document_type_uuid },
        });
      };
      const { data, error, response } =
        document.status === 'Rejected'
          ? await upload()
          : await replaceOrganisationDocument({
              path: { uuid: organisationUuid, documentUuid },
              body: { file },
              query: metadata,
            });
      const status = response?.status ?? 0;
      if (error) throw organisationApplicantError(error, status);
      if (!data || data.error || data.success === false || !data.data?.uuid)
        throw organisationApplicantError(data, status);
      return data.data;
    },
    onSuccess: async replacement => {
      // Apply the returned pending document immediately; then fetch the authoritative list/history.
      queryClient.setQueryData(
        getOrganisationDocumentsQueryKey({ path: { uuid: organisationUuid } }),
        (previous: { data?: OrganisationDocument[] } | undefined) => ({
          ...previous,
          data: [
            ...(previous?.data ?? []).filter(
              item => document.status === 'Rejected' || item.uuid !== documentUuid
            ),
            replacement,
          ],
        })
      );
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: getOrganisationDocumentsQueryKey({ path: { uuid: organisationUuid } }),
        }),
        queryClient.invalidateQueries({
          queryKey: getOrganisationDocumentsQueryKey({
            path: { uuid: organisationUuid },
            query: { include_superseded: true },
          }),
        }),
        queryClient.invalidateQueries({
          queryKey: getDomainOnboardingQueryKey({ path: { domain: 'organisation_user' } }),
        }),
      ]);
      toast.success('Replacement uploaded and pending review.');
    },
    onError: (error: Error) => {
      toast.error(error.message);
      void queryClient.invalidateQueries({
        queryKey: getOrganisationDocumentsQueryKey({ path: { uuid: organisationUuid } }),
      });
    },
  });
  return (
    <div className='space-y-3 pt-2'>
      <div className='space-y-1'>
        <Label htmlFor={`replacement-file-${documentUuid}`}>Replacement file</Label>
        <Input
          id={`replacement-file-${documentUuid}`}
          type='file'
          disabled={disabled || replace.isPending}
          onChange={event => setFile(event.target.files?.[0])}
        />
      </div>
      <div className='space-y-1'>
        <Label htmlFor={`replacement-expiry-${documentUuid}`}>Expiry date (if applicable)</Label>
        <Input
          id={`replacement-expiry-${documentUuid}`}
          type='date'
          value={expiryDate}
          disabled={disabled || replace.isPending}
          onChange={event => setExpiryDate(event.target.value)}
        />
      </div>
      <Button
        type='button'
        variant='outline'
        disabled={disabled || !file || replace.isPending}
        onClick={() => replace.mutate()}
      >
        {replace.isPending ? <Spinner /> : null} Re-upload
      </Button>
    </div>
  );
}
