import type { OrganisationDocument, OrganisationDocumentReview } from '@/services/client';

export {
  documentSource as organisationDocumentSource,
  documentPreviewType as organisationDocumentPreviewType,
} from '@/lib/document-preview';

export interface DocumentAssessment {
  decision: 'approve' | 'reject' | 'request_changes';
  note: string;
}

export const DOCUMENT_DECISION_LABELS: Record<DocumentAssessment['decision'], string> = {
  approve: 'Approved',
  reject: 'Rejected',
  request_changes: 'Changes Requested',
};

/** Only explicit decisions are submitted; omitted documents retain their server status. */
export function buildDocumentReviewDecisions(
  documents: OrganisationDocument[],
  assessments: Record<string, DocumentAssessment>,
  decision: 'approve' | 'reject' | 'request_changes'
): OrganisationDocumentReview[] {
  const current = documents.filter(document => document.status !== 'Superseded');
  const decisions = Object.entries(assessments).map(([document_uuid, assessment]) => ({
    document_uuid,
    decision: assessment.decision,
    note: assessment.note.trim() || undefined,
  }));
  if (decisions.some(item => !current.some(document => document.uuid === item.document_uuid))) {
    throw new Error(
      'A reviewed document has been replaced. Refresh the documents before reviewing again.'
    );
  }
  if (decisions.some(item => item.decision === 'request_changes' && !item.note)) {
    throw new Error('Add a note to every document marked for changes.');
  }
  if (
    decision === 'request_changes' &&
    !decisions.some(item => item.decision === 'request_changes')
  ) {
    throw new Error('Mark at least one document for changes and explain what needs fixing.');
  }
  if (
    decision === 'approve' &&
    current.some(document => {
      const assessment = document.uuid ? assessments[document.uuid] : undefined;
      return (
        assessment?.decision === 'request_changes' ||
        (document.status === 'Changes Requested' && !assessment)
      );
    })
  ) {
    throw new Error('Resolve every current document change request before approving.');
  }
  return decisions;
}
