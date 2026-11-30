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
  DOCUMENT_DECISION_LABELS,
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
  const [notes, setNotes] = useState<Record<string, string>>({});
  const currentDocuments = documents.filter(document => document.status !== 'Superseded');
  const selected =
    currentDocuments.find(document => document.uuid === selectedUuid) ?? currentDocuments[0];
  const source = selected ? organisationDocumentSource(selected) : null;
  const previewType = selected ? organisationDocumentPreviewType(selected) : null;
  const assessment = selected?.uuid ? assessments[selected.uuid] : undefined;
  const note = selected?.uuid
    ? (assessment?.note ?? notes[selected.uuid] ?? selected.review_note ?? '')
    : '';
  const busy = disabled;
  const title = selected?.title || selected?.original_filename || 'Document';

  return (
    <div className='min-w-0 space-y-4'>
      <ul className='space-y-2'>
        {currentDocuments.map((document, index) => {
          const draft = document.uuid ? assessments[document.uuid] : undefined;
          return (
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
                <div className='flex flex-wrap items-center gap-2'>
                  <StatusBadge status={document.status} />
                  {draft ? (
                    <StatusBadge
                      status={DOCUMENT_DECISION_LABELS[draft.decision]}
                      label={`Draft: ${DOCUMENT_DECISION_LABELS[draft.decision]}`}
                    />
                  ) : null}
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
                {document.document_type_name ||
                  documentTypes.find(type => type.uuid === document.document_type_uuid)?.name ||
                  'Supporting document'}
                {' · '}Uploaded {formatDate(document.upload_date) || '—'}
                {document.expiry_date ? ` · Expires ${formatDate(document.expiry_date)}` : ''}
              </p>
              {document.review_note ? <p className='mt-2 text-sm'>{document.review_note}</p> : null}
              {document.reviewed_at ? (
                <p className='text-muted-foreground mt-1 text-xs'>
                  Reviewed {formatDate(document.reviewed_at)}
                </p>
              ) : null}
              {document.replaces_document_uuid ? (
                <p className='text-muted-foreground mt-1 text-xs'>Replacement document</p>
              ) : null}
            </li>
          );
        })}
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
            <div className='space-y-2'>
              <Label htmlFor='organisation-document-review-note'>Document review note</Label>
              <Textarea
                id='organisation-document-review-note'
                value={note}
                disabled={busy || !selected.uuid}
                onChange={event => {
                  if (selected.uuid) {
                    const documentUuid = selected.uuid;
                    const value = event.target.value;
                    setNotes(current => ({ ...current, [documentUuid]: value }));
                    if (assessment)
                      onAssessmentChange(documentUuid, { ...assessment, note: value });
                  }
                }}
                placeholder='Enter your notes before approving, rejecting or requesting changes.'
                aria-describedby='organisation-document-review-help'
              />
              <p id='organisation-document-review-help' className='text-muted-foreground text-xs'>
                Enter your notes, then choose a draft decision. A note is required for changes
                requested. Document decisions are saved only when you confirm the final organisation
                review. Drafts are lost when you leave this page.
              </p>
            </div>
            <div className='flex flex-wrap gap-2' role='group' aria-label='Document moderation'>
              {(['approve', 'reject', 'request_changes'] as const).map(decision => (
                <Button
                  key={decision}
                  type='button'
                  variant={assessment?.decision === decision ? 'secondary' : 'outline'}
                  aria-pressed={assessment?.decision === decision}
                  disabled={
                    busy || !selected.uuid || (decision === 'request_changes' && !note.trim())
                  }
                  onClick={() => {
                    if (!selected.uuid || busy) return;
                    onAssessmentChange(selected.uuid, { decision, note });
                  }}
                >
                  {decision === 'approve' ? <Check className='size-4' /> : <X className='size-4' />}
                  {decision === 'approve'
                    ? 'Draft approval'
                    : decision === 'request_changes'
                      ? 'Draft changes requested'
                      : 'Draft rejection'}
                </Button>
              ))}
            </div>
            {assessment && selected.uuid ? (
              <div className='flex flex-wrap items-center justify-between gap-2' role='status'>
                <p className='text-muted-foreground text-xs'>
                  Unsaved draft: {DOCUMENT_DECISION_LABELS[assessment.decision]}
                </p>
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  disabled={busy}
                  onClick={() => {
                    if (!selected.uuid) return;
                    const documentUuid = selected.uuid;
                    onClearAssessment(documentUuid);
                    setNotes(current => {
                      const next = { ...current };
                      delete next[documentUuid];
                      return next;
                    });
                  }}
                >
                  Clear draft
                </Button>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
