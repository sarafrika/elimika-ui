import type { OrganisationDocument } from '@/services/client';
import { toAuthenticatedMediaUrl } from '@/src/lib/media-url';

export interface DocumentAssessment {
  decision: 'approve' | 'reject';
  note: string;
}

export function organisationDocumentSource(document: OrganisationDocument) {
  const path = document.file_path?.trim();
  if (!path) return null;

  // Document APIs can return a canonical storage key rather than a served URL.
  // Relative keys must go through the files endpoint, never the current admin route.
  const storageKey = path.replace(/^\/(?=(?:profile_documents|organisation_documents)\/)/, '');
  if (!storageKey.startsWith('/') && !/^[a-z][a-z\d+.-]*:/i.test(storageKey)) {
    const segments = storageKey.split('/');
    if (
      segments.some(segment => !segment || segment === '.' || segment === '..') ||
      /[\\?#%\x00-\x1f]/.test(storageKey)
    )
      return null;
    return `/api/proxy/api/v1/files/${segments.map(encodeURIComponent).join('/')}`;
  }

  const source = toAuthenticatedMediaUrl(path);
  if (!source || source.startsWith('//') || /[\\\x00-\x1f]/.test(source)) return null;
  if (source.startsWith('/')) return source;
  try {
    return ['http:', 'https:'].includes(new URL(source).protocol) ? source : null;
  } catch {
    return null;
  }
}

export function organisationDocumentPreviewType(document: OrganisationDocument) {
  const mime = document.mime_type?.toLowerCase() ?? '';
  const extension = (document.original_filename || document.file_path || '')
    .split(/[?#]/)[0]
    ?.split('.')
    .pop()
    ?.toLowerCase();
  if (mime.includes('pdf') || extension === 'pdf') return 'pdf';
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(extension ?? ''))
    return 'image';
  if (mime.includes('wordprocessingml') || extension === 'docx') return 'document';
  if (
    mime.includes('spreadsheet') ||
    mime.includes('excel') ||
    ['xls', 'xlsx', 'ods'].includes(extension ?? '')
  )
    return 'spreadsheet';
  return null;
}
