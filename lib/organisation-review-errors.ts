import { getErrorMessage } from '@/lib/error-utils';

/** Preserve actionable HTTP context: generated mutations otherwise throw only the body. */
export function organisationReviewError(error: unknown, status: number): Error {
  const guidance =
    status === 400
      ? 'Check the overall reason, document decisions and required notes, then try again.'
      : status === 403
        ? 'Only a platform admin who is not an admin of this organisation can review it.'
        : status === 409
          ? 'The application or documents have changed. Refresh and resolve outstanding document changes before trying again.'
          : 'The organisation update was not confirmed. Please try again.';
  const detail = getErrorMessage(error, '');
  return new Error(detail ? `${detail} ${guidance}` : guidance);
}

export function organisationApplicantError(error: unknown, status: number): Error {
  const guidance =
    status === 409
      ? 'Refresh your application and replace every document still marked Changes Requested before resubmitting. Approved applications cannot replace flagged documents.'
      : status === 403
        ? 'You do not have permission to update this organisation application.'
        : 'Check your file and application details, then try again.';
  const detail = getErrorMessage(error, '');
  return new Error(detail ? `${detail} ${guidance}` : guidance);
}
