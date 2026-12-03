import { client } from '@/services/client/client.gen';
import type { ApiResponseChildSignIn, ChildSignIn } from '@/services/client/types.gen';
import { asRecord, getErrorMessage } from '@/lib/error-utils';

export function getChildSignInConflictMessage(failure: unknown): string {
  const message = getErrorMessage(failure, 'Unable to create your child’s sign-in.');
  const record = asRecord(failure);
  const details = `${message} ${record?.code ?? ''} ${asRecord(record?.error)?.code ?? ''}`;
  if (/gender/i.test(details)) {
    return 'Your child’s details need to be updated before sign-in can be created because their gender is missing. Child details cannot be edited here yet. Contact support to arrange a data correction, then retry sign-in setup.';
  }
  if (/phone|mobile/i.test(details)) {
    return 'Add a phone number to your own profile, save it, then return here and retry sign-in setup. Your profile phone number is used for your child’s Sarafrika ID.';
  }
  return `${message} If your child’s gender is missing, contact support to correct their details; child details cannot be edited here yet. If your own profile has no phone number, add one and save it, then retry sign-in setup. Otherwise, refresh the child’s record and check whether they already have a Sarafrika ID or the email is in use.`;
}

// The password endpoint is not yet included in the generated API contract.
// Use the shared client to retain authentication and session/error interceptors.
export async function resetChildSignInPassword(studentUuid: string, password: string) {
  if (!studentUuid) throw new Error('Select a child before resetting their password.');
  const response = await client.put<
    { 200: ChildSignIn },
    { 400: ApiResponseChildSignIn; 403: ApiResponseChildSignIn; 409: ApiResponseChildSignIn }
  >({
    url: '/api/v1/guardians/me/students/{studentUuid}/sign-in/password',
    path: { studentUuid },
    body: { password },
    headers: { 'Content-Type': 'application/json' },
    security: [{ scheme: 'bearer', type: 'http' }],
  });
  if (response.error) throw response.error;
  return response.data;
}
