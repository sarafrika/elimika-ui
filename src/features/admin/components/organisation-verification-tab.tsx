'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, Check, MapPin, X } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { toast } from 'sonner';

import { SectionCard, StatusBadge, surfaceTheme } from '@/components/data-display';
import { Button } from '@/components/ui/button';
import Spinner from '@/components/ui/spinner';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { toNumber } from '@/lib/metrics';
import type {
  DocumentTypeOption,
  Organisation,
  OrganisationDashboardStats,
  OrganisationDocument,
  TrainingBranch,
} from '@/services/client';
import { NoteField, noteToPlainText } from './note-field';
import { OrganisationDocumentReview } from './organisation-document-review';
import {
  buildDocumentReviewDecisions,
  DOCUMENT_DECISION_LABELS,
  type DocumentAssessment,
} from '../lib/organisation-document-review';
import { ConfirmDialog } from './confirm-dialog';
import { SectionBoundary } from './section-boundary';
import {
  type OrganisationDecision,
  useModerateOrganisation,
} from '../hooks/use-organisation-actions';

const decisionSchema = z.object({ reason: z.string() });

type DecisionValues = z.infer<typeof decisionSchema>;

interface OrganisationVerificationTabProps {
  organisation: Organisation;
  documents: OrganisationDocument[];
  documentTypes: DocumentTypeOption[];
  branches: TrainingBranch[];
  statistics: OrganisationDashboardStats | null;
  documentsQuery: { isLoading: boolean; error: unknown; refetch: () => void };
  branchesQuery: { isLoading: boolean; error: unknown; refetch: () => void };
}

/**
 * The decision is taken here, with the licence, the locations and the membership in
 * view — never from a queue row.
 */
export function OrganisationVerificationTab({
  organisation,
  documents,
  documentTypes,
  branches,
  statistics,
  documentsQuery,
  branchesQuery,
}: OrganisationVerificationTabProps) {
  const [pendingDecision, setPendingDecision] = useState<OrganisationDecision | null>(null);
  const moderate = useModerateOrganisation();
  const [assessments, setAssessments] = useState<Record<string, DocumentAssessment>>({});
  const [reviewRevision, setReviewRevision] = useState(0);
  const [pendingComment, setPendingComment] = useState('');
  const [pendingDocuments, setPendingDocuments] = useState<
    { document_uuid: string; decision: DocumentAssessment['decision']; note?: string }[]
  >([]);

  const form = useForm<DecisionValues>({
    resolver: zodResolver(decisionSchema),
    defaultValues: { reason: '' },
    mode: 'onChange',
  });

  const organisationName = organisation.name;
  const uuid = organisation.uuid ?? '';
  const isVerified = Boolean(organisation.admin_verified);
  const hasPin = organisation.latitude !== null && organisation.longitude !== null;
  const branchesWithoutPin = branches.filter(
    branch => branch.latitude === null || branch.longitude === null
  );

  const askFor = (action: OrganisationDecision) => {
    if (!uuid || moderate.isPending) return;
    if (isVerified && action !== 'revoke') return;
    const reason = noteToPlainText(form.getValues('reason')).trim();
    if (action !== 'approve' && !reason) {
      form.setError('reason', { message: 'Provide an overall reason for this decision.' });
      return;
    }
    form.clearErrors('reason');
    try {
      setPendingDocuments(
        action === 'revoke' ? [] : buildDocumentReviewDecisions(documents, assessments, action)
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Check your document decisions.');
      return;
    }
    setPendingComment(reason);
    setPendingDecision(action);
  };

  const confirmAction =
    pendingDecision === 'approve'
      ? 'approveOrganisation'
      : pendingDecision === 'reject'
        ? 'rejectOrganisation'
        : pendingDecision === 'request_changes'
          ? 'requestOrganisationChanges'
          : 'revokeOrganisation';

  const requiredTypes = documentTypes.filter(type => type.is_required);
  const uploadedTypeUuids = new Set(documents.map(document => document.document_type_uuid));
  const missingTypes = requiredTypes.filter(type => !uploadedTypeUuids.has(type.uuid));

  return (
    <div className='grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]'>
      <div className='flex flex-col gap-4'>
        <SectionCard
          title='Evidence on file'
          description='What the organisation uploaded to support its registration.'
        >
          <SectionBoundary
            label='the uploaded evidence'
            loading={documentsQuery.isLoading}
            error={documentsQuery.error}
            empty={documents.length === 0}
            onRetry={documentsQuery.refetch}
            emptyTitle='Nothing uploaded yet'
            emptyDescription='This organisation has not uploaded any supporting documents.'
          >
            <OrganisationDocumentReview
              key={`${uuid}:${reviewRevision}`}
              assessments={assessments}
              onAssessmentChange={(documentUuid, assessment) =>
                setAssessments(current => ({ ...current, [documentUuid]: assessment }))
              }
              onClearAssessment={documentUuid =>
                setAssessments(current => {
                  const next = { ...current };
                  delete next[documentUuid];
                  return next;
                })
              }
              documents={documents}
              documentTypes={documentTypes}
              disabled={
                isVerified ||
                !uuid ||
                moderate.isPending ||
                pendingDecision !== null ||
                Boolean(documentsQuery.error)
              }
            />
          </SectionBoundary>

          {missingTypes.length ? (
            <div className='border-warning/40 bg-warning/5 mt-3 flex gap-2 rounded-md border p-3'>
              <AlertTriangle className='text-warning mt-0.5 size-4 shrink-0' />
              <p className='text-foreground text-xs'>
                Still missing: {missingTypes.map(type => type.name).join(', ')}
              </p>
            </div>
          ) : null}
        </SectionCard>

        <SectionCard
          title='Check against the record'
          description='What Elimika already holds for this organisation.'
        >
          <ul className='flex flex-col gap-2 text-sm'>
            <CheckRow
              ok={Boolean(organisation.licence_no)}
              label='Licence number on file'
              value={organisation.licence_no || 'Not provided'}
            />
            <CheckRow
              ok={Boolean(organisation.location)}
              label='Location given'
              value={
                [organisation.location, organisation.country].filter(Boolean).join(', ') ||
                'Not provided'
              }
            />
            <CheckRow
              ok={hasPin}
              label='Map pin set'
              value={
                hasPin
                  ? `${organisation.latitude}, ${organisation.longitude}`
                  : 'No coordinates recorded'
              }
            />
            <SectionBoundary
              label='the branches'
              loading={branchesQuery.isLoading}
              error={branchesQuery.error}
              onRetry={branchesQuery.refetch}
            >
              <CheckRow
                ok={branches.length > 0 && branchesWithoutPin.length === 0}
                label={`Branches (${branches.length})`}
                value={
                  branches.length === 0
                    ? 'No branches registered'
                    : branchesWithoutPin.length === 0
                      ? branches.map(branch => branch.branch_name).join(', ')
                      : `${branchesWithoutPin.length} of ${branches.length} have no map pin`
                }
              />
            </SectionBoundary>
            <CheckRow
              ok={toNumber(statistics?.total_members) > 0}
              label='Members'
              value={
                statistics
                  ? `${toNumber(statistics.total_members)} total · ${toNumber(
                      statistics.total_admins
                    )} admins · ${toNumber(statistics.total_instructors)} instructors`
                  : 'Counts load on the Overview tab — that query is expensive, so it is not repeated here'
              }
            />
          </ul>
        </SectionCard>
      </div>

      <SectionCard
        title='Final comment and verification'
        description='Review the uploaded evidence, then submit the organisation decision.'
        className='h-fit'
      >
        <Form {...form}>
          <form className='flex flex-col gap-4' onSubmit={event => event.preventDefault()}>
            <FormField
              control={form.control}
              name='reason'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Final review comment</FormLabel>
                  <FormControl>
                    <NoteField
                      id='organisation-decision-reason'
                      label=''
                      value={field.value}
                      onChange={field.onChange}
                    />
                  </FormControl>
                  <FormDescription>
                    A reason is required for rejection, changes requested and revocation. All
                    document drafts and notes are saved together when you confirm the organisation
                    decision.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {Object.keys(assessments).length > 0 ? (
              <div className='space-y-2'>
                <p className='text-muted-foreground text-sm' role='status'>
                  {Object.keys(assessments).length} document review drafts will be included in the
                  final decision.
                </p>
                <Button
                  type='button'
                  variant='ghost'
                  disabled={moderate.isPending || pendingDecision !== null}
                  onClick={() => {
                    setAssessments({});
                    setReviewRevision(current => current + 1);
                  }}
                >
                  Clear document drafts
                </Button>
              </div>
            ) : null}
            <div className='flex flex-col gap-2'>
              {isVerified ? (
                <Button
                  type='button'
                  variant='outline'
                  className='border-destructive/40 text-destructive rounded-md'
                  disabled={!uuid || moderate.isPending}
                  onClick={() => askFor('revoke')}
                >
                  {moderate.isPending ? (
                    <Spinner className='mr-2' />
                  ) : (
                    <X className='mr-2 size-4' />
                  )}
                  Revoke verification
                </Button>
              ) : (
                <>
                  <Button
                    type='button'
                    disabled={
                      !uuid ||
                      moderate.isPending ||
                      documentsQuery.isLoading ||
                      Boolean(documentsQuery.error)
                    }
                    className='rounded-md'
                    onClick={() => askFor('approve')}
                  >
                    {moderate.isPending ? (
                      <Spinner className='mr-2' />
                    ) : (
                      <Check className='mr-2 size-4' />
                    )}
                    Verify organisation
                  </Button>
                  <Button
                    type='button'
                    variant='outline'
                    disabled={
                      !uuid ||
                      moderate.isPending ||
                      documentsQuery.isLoading ||
                      Boolean(documentsQuery.error)
                    }
                    onClick={() => askFor('request_changes')}
                  >
                    {moderate.isPending ? <Spinner className='mr-2' /> : null}
                    Request changes
                  </Button>
                  <Button
                    type='button'
                    variant='outline'
                    className='rounded-md'
                    disabled={
                      !uuid ||
                      moderate.isPending ||
                      documentsQuery.isLoading ||
                      Boolean(documentsQuery.error)
                    }
                    onClick={() => askFor('reject')}
                  >
                    {moderate.isPending ? <Spinner className='mr-2' /> : null}
                    Reject registration
                  </Button>
                </>
              )}
            </div>

            <p className={surfaceTheme.sectionLabel}>
              {isVerified
                ? 'Verified organisations keep their members, classes and branches if you revoke.'
                : 'Members, classes and branches are unaffected by this decision.'}
            </p>
          </form>
        </Form>
      </SectionCard>

      <ConfirmDialog
        open={pendingDecision !== null}
        onOpenChange={open => {
          if (!open) setPendingDecision(null);
        }}
        action={confirmAction}
        subject={{ name: organisationName, confirmValue: organisationName }}
        note={pendingComment}
        isPending={moderate.isPending}
        onConfirm={() => {
          if (!pendingDecision || (isVerified && pendingDecision !== 'revoke')) return;
          try {
            if (pendingDecision !== 'revoke')
              buildDocumentReviewDecisions(documents, assessments, pendingDecision);
          } catch (error) {
            setPendingDecision(null);
            toast.error(error instanceof Error ? error.message : 'Refresh the document review.');
            return;
          }
          moderate.mutate(
            {
              uuid,
              action: pendingDecision,
              reason: pendingComment,
              documents: pendingDocuments,
              organisationName,
            },
            {
              onSuccess: () => {
                setPendingDecision(null);
                form.reset({ reason: '' });
                setPendingComment('');
                setPendingDocuments([]);
                setAssessments({});
                setReviewRevision(current => current + 1);
              },
            }
          );
        }}
      >
        {pendingDocuments.length > 0 ? (
          <div className='space-y-2'>
            <h3 className='text-sm font-semibold'>Document decisions to submit</h3>
            <ul className='max-h-60 space-y-2 overflow-y-auto pr-1'>
              {pendingDocuments.map(document => (
                <li
                  key={document.document_uuid}
                  className='border-border space-y-1 rounded-md border p-3 text-sm'
                >
                  <p>
                    {documents.find(item => item.uuid === document.document_uuid)?.title ||
                      documents.find(item => item.uuid === document.document_uuid)
                        ?.original_filename ||
                      'Supporting document'}
                  </p>
                  <StatusBadge status={DOCUMENT_DECISION_LABELS[document.decision]} />
                  {document.note ? (
                    <p className='text-muted-foreground whitespace-pre-wrap'>{document.note}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}

function CheckRow({ ok, label, value }: { ok: boolean; label: string; value: string }) {
  return (
    <li className='border-border/60 flex items-start gap-3 rounded-md border px-3 py-2.5'>
      <span
        className={
          ok
            ? 'border-success/30 bg-success/10 text-success mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-sm border'
            : 'border-warning/30 bg-warning/10 text-warning mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-sm border'
        }
      >
        {ok ? <Check className='size-3' /> : <MapPin className='size-3' />}
      </span>
      <span className='min-w-0'>
        <span className='text-foreground block font-medium'>{label}</span>
        <span className='text-muted-foreground block text-xs'>{value}</span>
      </span>
    </li>
  );
}
