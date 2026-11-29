'use client';

import { Check, Download, Eye, FileText, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';

import { StatusBadge } from '@/components/data-display';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { formatDate } from '@/lib/date';
import type { DocumentTypeOption, OrganisationDocument } from '@/services/client';
import {
  type DocumentAssessment,
  organisationDocumentPreviewType,
  organisationDocumentSource,
} from '../lib/organisation-document-review';

const DocumentPreview = dynamic(
  () =>
    import('@/components/content-preview/LessonContentPreview').then(
      module => module.LessonContentPreview
    ),
  { ssr: false, loading: () => <Skeleton className='h-96 w-full' /> }
);

export function OrganisationDocumentReview({
  documents,
  documentTypes,
  assessments,
  onAssessmentChange,
  onClearAssessment,
  disabled,
}: {
  documents: OrganisationDocument[];
  documentTypes: DocumentTypeOption[];
  assessments: Record<string, DocumentAssessment>;
  onAssessmentChange: (uuid: string, assessment: DocumentAssessment) => void;
  onClearAssessment: (uuid: string) => void;
  disabled: boolean;
}) {
  const [selectedUuid, setSelectedUuid] = useState<string>();
  const selected = documents.find(document => document.uuid === selectedUuid) ?? documents[0];
  const source = selected ? organisationDocumentSource(selected) : null;
  const previewType = selected ? organisationDocumentPreviewType(selected) : null;
  const assessment = selected?.uuid ? assessments[selected.uuid] : undefined;
  const title = selected?.title || selected?.original_filename || 'Document';

  return (
    <div className='min-w-0 space-y-4'>
      <ul className='space-y-2'>
        {documents.map((document, index) => (
          <li key={document.uuid ?? index} className='border-border rounded-md border p-3'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <Button
                type='button'
                variant={document === selected ? 'secondary' : 'ghost'}
                className='h-auto min-w-0 justify-start text-left whitespace-normal'
                onClick={() => setSelectedUuid(document.uuid)}
                aria-pressed={document === selected}
              >
                <FileText className='size-4 shrink-0' />
                <span className='break-words'>
                  {document.title || document.original_filename || 'Untitled document'}
                </span>
              </Button>
              <div className='flex items-center gap-2'>
                <StatusBadge status={document.status} />
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  onClick={() => setSelectedUuid(document.uuid)}
                  aria-label={`View document: ${document.title || document.original_filename || 'Untitled document'}`}
                >
                  <Eye className='size-4' /> View document
                </Button>
              </div>
            </div>
            <p className='text-muted-foreground mt-2 text-xs'>
              {documentTypes.find(type => type.uuid === document.document_type_uuid)?.name ||
                'Supporting document'}
              {' · '}Uploaded {formatDate(document.upload_date) || '—'}
              {document.expiry_date ? ` · Expires ${formatDate(document.expiry_date)}` : ''}
            </p>
            {document.uuid && assessments[document.uuid] ? (
              <div className='mt-2 flex items-center gap-2' role='status'>
                <StatusBadge
                  status={
                    assessments[document.uuid]?.decision === 'approve' ? 'Approved' : 'Rejected'
                  }
                />
                <span className='text-muted-foreground text-xs'>Unsaved draft</span>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {selected ? (
        <section
          aria-label={`Preview and review: ${title}`}
          className='border-border min-w-0 space-y-4 rounded-md border p-4'
        >
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h3 className='min-w-0 text-sm font-semibold break-words'>{title}</h3>
            {source ? (
              <Button variant='outline' size='sm' asChild>
                <a href={source} download={selected.original_filename || true}>
                  <Download className='size-4' /> Download
                </a>
              </Button>
            ) : null}
          </div>
          {source && previewType ? (
            <DocumentPreview
              key={`${selected.uuid}:${source}`}
              content={{
                file_url: source,
                title: selected.original_filename || title,
                mime_type: selected.mime_type,
              }}
              contentType={previewType}
            />
          ) : (
            <EmptyState
              variant='compact'
              title={
                source
                  ? 'Download this file to inspect it.'
                  : 'No accessible file URL was provided for this document.'
              }
            />
          )}
          <div className='space-y-3'>
            <p className='text-muted-foreground text-xs'>
              Document approval and rejection are not connected yet. Status changes and review notes
              are unsaved drafts and will be lost when you leave. Final organisation verification
              does not save document statuses.
            </p>
            <div className='flex flex-wrap gap-2' role='group' aria-label='Document assessment'>
              {(['approve', 'reject'] as const).map(decision => (
                <Button
                  key={decision}
                  type='button'
                  variant={assessment?.decision === decision ? 'secondary' : 'outline'}
                  aria-pressed={assessment?.decision === decision}
                  disabled={disabled || !selected.uuid}
                  onClick={() => {
                    if (selected.uuid)
                      onAssessmentChange(selected.uuid, { decision, note: assessment?.note ?? '' });
                  }}
                >
                  {decision === 'approve' ? <Check className='size-4' /> : <X className='size-4' />}
                  {decision === 'approve' ? 'Approve document' : 'Reject document'}
                </Button>
              ))}
            </div>
            {assessment && selected.uuid ? (
              <div className='space-y-2'>
                <div className='flex flex-wrap items-center justify-between gap-2'>
                  <div className='flex items-center gap-2' role='status'>
                    <StatusBadge
                      status={assessment.decision === 'approve' ? 'Approved' : 'Rejected'}
                    />
                    <span className='text-muted-foreground text-xs'>Unsaved draft</span>
                  </div>
                  <Button
                    type='button'
                    variant='ghost'
                    size='sm'
                    disabled={disabled}
                    onClick={() => {
                      if (selected.uuid) onClearAssessment(selected.uuid);
                    }}
                  >
                    Clear draft
                  </Button>
                </div>
                <Label htmlFor='organisation-document-review-note'>Document review note</Label>
                <Textarea
                  id='organisation-document-review-note'
                  value={assessment.note}
                  disabled={disabled}
                  onChange={event => {
                    if (selected.uuid)
                      onAssessmentChange(selected.uuid, {
                        ...assessment,
                        note: event.target.value,
                      });
                  }}
                  placeholder='Explain what you checked or what needs correction.'
                />
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
