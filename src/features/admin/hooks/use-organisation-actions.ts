'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { getErrorMessage } from '@/lib/error-utils';
import {
  moderateOrganisation,
  reviewOrganisation,
  type OrganisationReviewRequest,
} from '@/services/client';
import {
  getOrganisationByUuidQueryKey,
  getOrganisationDocumentsQueryKey,
} from '@/services/client/@tanstack/react-query.gen';
import { organisationReviewError } from '@/lib/organisation-review-errors';
import { invalidateAfterVerification } from '../lib/admin-queries';

export type OrganisationDecision = OrganisationReviewRequest['decision'] | 'revoke';

interface ModerateOrganisationVariables {
  uuid: string;
  action: OrganisationDecision;
  reason: string;
  documents: NonNullable<OrganisationReviewRequest['documents']>;
  organisationName: string;
}

const DONE_MESSAGE: Record<OrganisationDecision, string> = {
  approve: 'verified',
  reject: 'rejected',
  request_changes: 'awaiting document changes',
  revoke: 'no longer verified',
};

/** Application reviews persist document decisions; revocation retains its existing endpoint. */
export function useModerateOrganisation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ uuid, action, reason, documents }: ModerateOrganisationVariables) => {
      if (action === 'revoke') {
        const { data, error, response } = await moderateOrganisation({
          path: { uuid },
          query: { action, reason: reason || undefined },
        });
        const status = response?.status ?? 0;
        if (error) throw organisationReviewError(error, status);
        if (!data || data.error || data.success === false)
          throw organisationReviewError(data, status);
        return null;
      }
      const { data, error, response } = await reviewOrganisation({
        path: { uuid },
        body: { decision: action, reason: reason || undefined, documents },
      });
      const status = response?.status ?? 0;
      if (error) throw organisationReviewError(error, status);
      if (!data?.data || data.error || data.success === false)
        throw organisationReviewError(data, status);
      return data.data;
    },
    onSuccess: async (result, variables) => {
      if (result?.organisation) {
        queryClient.setQueryData(
          getOrganisationByUuidQueryKey({ path: { uuid: variables.uuid } }),
          {
            success: true,
            data: result.organisation,
          }
        );
      }
      if (result?.documents) {
        queryClient.setQueryData(
          getOrganisationDocumentsQueryKey({ path: { uuid: variables.uuid } }),
          {
            success: true,
            data: result.documents,
          }
        );
      }
      await Promise.all([
        invalidateAfterVerification(queryClient),
        queryClient.invalidateQueries({
          queryKey: getOrganisationDocumentsQueryKey({ path: { uuid: variables.uuid } }),
        }),
      ]);
      toast.success(`${variables.organisationName} is ${DONE_MESSAGE[variables.action]}`);
    },
    onError: (error, variables) => {
      void queryClient.invalidateQueries({
        queryKey: getOrganisationByUuidQueryKey({ path: { uuid: variables.uuid } }),
      });
      void queryClient.invalidateQueries({
        queryKey: getOrganisationDocumentsQueryKey({ path: { uuid: variables.uuid } }),
      });
      toast.error(
        getErrorMessage(error, `Could not ${variables.action} ${variables.organisationName}`)
      );
    },
  });
}
