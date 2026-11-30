import type { DocumentTypeOption, OrganisationDocument } from '@/services/client/types.gen';

export type ReviewDocumentType = DocumentTypeOption & {
  reviewKey?: string;
  matchTitle?: boolean;
};

type CapturedDocument = {
  file?: Blob;
  validationError?: string;
  expiryDate?: string;
};

export const getDocumentTypeKey = (type: ReviewDocumentType, index: number) =>
  type.reviewKey || type.uuid || type.name || type.description || `validation-document-${index}`;

/** Report the exact outstanding document requirements instead of silently disabling submit. */
export function organisationDocumentIssues(
  types: ReviewDocumentType[],
  captured: Record<string, CapturedDocument>,
  isUploaded: (type: ReviewDocumentType) => boolean,
  today: string
): string[] {
  return types.flatMap((type, index) => {
    const label = type.name || 'Validation document';
    const document = captured[getDocumentTypeKey(type, index)];
    if (!document?.file)
      return type.is_required && !isUploaded(type) ? [`${label}: attach a document.`] : [];
    const issues: string[] = [];
    if (!type.uuid)
      issues.push(`${label}: this document type is unavailable. Reload the checklist.`);
    if (document.validationError) issues.push(`${label}: ${document.validationError}`);
    if (type.requires_expiry && (!document.expiryDate || document.expiryDate < today)) {
      issues.push(`${label}: enter an expiry date of today or later.`);
    }
    return issues;
  });
}

/** The replacement endpoint accepts Changes Requested only; rejected files use a new upload. */
export function organisationDocumentReuploadMethod(
  document: OrganisationDocument,
  documents: OrganisationDocument[]
): 'replace' | 'upload' | null {
  if (!document.uuid) return null;
  const index = documents.findIndex(
    item => item.uuid === document.uuid && item.status === document.status
  );
  if (index < 0) return null;
  if (document.status === 'Changes Requested') return 'replace';
  if (document.status !== 'Rejected' || !document.document_type_uuid) return null;
  const hasNewUpload = documents
    .slice(index + 1)
    .some(
      item =>
        item.document_type_uuid === document.document_type_uuid &&
        item.title === document.title &&
        (item.status === 'Pending Review' || item.status === 'Approved')
    );
  return hasNewUpload ? null : 'upload';
}
