export {
  documentSource as organisationDocumentSource,
  documentPreviewType as organisationDocumentPreviewType,
} from '@/lib/document-preview';

export interface DocumentAssessment {
  decision: 'approve' | 'reject';
  note: string;
}
