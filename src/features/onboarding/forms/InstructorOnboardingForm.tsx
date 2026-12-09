'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form } from '@/components/ui/form';
import Spinner from '@/components/ui/spinner';
import { getErrorMessage } from '@/lib/error-utils';
import { createInstructor, updateInstructor } from '@/services/client';
import { ApplicationSubmissionDate } from '@/src/features/onboarding/components/ApplicationSubmissionDate';
import { useApplicationDraft } from '@/src/features/onboarding/hooks/use-application-draft';
import { routeAfterDomainOnboarding } from '@/src/features/onboarding/lib/after-domain-onboarding';
import { acceptedProfileUuid } from '@/src/features/onboarding/lib/application-draft';
import { getValidationMessages } from '@/src/features/onboarding/lib/validation-messages';
import { useUserProfile } from '@/src/features/profile/context/profile-context';
import { InstructorLocationFields } from '@/src/features/profile/forms/shared/components/InstructorLocationFields';
import { InstructorProfessionalFields } from '@/src/features/profile/forms/shared/components/InstructorProfessionalFields';
import {
  type InstructorProfileFormData,
  instructorProfileSchema,
  normalizeInstructorProfileData,
} from '@/src/features/profile/forms/shared/instructor-profile';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { BookOpen } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { type Control, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';

const instructorOnboardingSchema = instructorProfileSchema.extend({
  bio: instructorProfileSchema.shape.bio.refine(
    value =>
      (value ?? '')
        .replace(/<[^>]*>/g, '')
        .replace(/&(?:nbsp|#(?:160|xA0));/gi, ' ')
        .trim().length > 0,
    'Bio is required'
  ),
  professional_headline: instructorProfileSchema.shape.professional_headline.refine(
    value => Boolean(value?.trim()),
    'Professional headline is required'
  ),
});

function InstructorSubmitButton({
  control,
  disabled,
  isSubmitting,
}: {
  control: Control<InstructorProfileFormData>;
  disabled: boolean;
  isSubmitting: boolean;
}) {
  const values = useWatch({ control });
  const result = instructorOnboardingSchema.safeParse(values);
  const messages = result.success ? [] : getValidationMessages(result.error.issues);

  return (
    <div className='space-y-2'>
      {messages.length > 0 && (
        <ul role='status' aria-live='polite' className='text-destructive list-inside list-disc text-sm'>
          {messages.map(message => <li key={message}>{message}</li>)}
        </ul>
      )}
      <Button type='submit' className='w-full' disabled={disabled || !result.success}>
        {isSubmitting ? (
          <>
            <Spinner />
            Creating account…
          </>
        ) : (
          'Complete Instructor Registration'
        )}
      </Button>
    </div>
  );
}

export function InstructorOnboardingForm() {
  const router = useRouter();
  const user = useUserProfile();
  const queryClient = useQueryClient();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<InstructorProfileFormData>({
    resolver: zodResolver(instructorOnboardingSchema),
    defaultValues: {
      user_uuid: '',
      latitude: undefined,
      longitude: undefined,
      website: '',
      bio: '',
      professional_headline: '',
    },
  });

  const application = useApplicationDraft({
    userUuid: user?.uuid,
    role: 'instructor',
    form,
    schema: instructorProfileSchema,
  });

  // Update user_uuid when user profile loads
  useEffect(() => {
    if (user?.uuid && !form.getValues('user_uuid')) {
      form.setValue('user_uuid', user.uuid);
    }
  }, [user?.uuid, form]);

  const handleSubmit = async (data: InstructorProfileFormData) => {
    if (application.isLoading || application.isError) {
      toast.error('Please wait for your saved application to load, or refresh to try again.');
      return;
    }
    if (!user?.uuid) {
      toast.error('User not found. Please try again.');
      return;
    }

    // Ensure user_uuid is set
    if (!data.user_uuid) {
      data.user_uuid = user.uuid;
    }

    // Clean up optional fields - remove empty strings
    const cleanedData = normalizeInstructorProfileData(data);

    setIsSubmitting(true);
    try {
      const response = application.profileUuid
        ? await updateInstructor({ path: { uuid: application.profileUuid }, body: cleanedData })
        : await createInstructor({ body: cleanedData });
      const profileUuid = acceptedProfileUuid(response);
      application.save(data, profileUuid);

      // Invalidate instructor-related queries
      await queryClient.invalidateQueries({ queryKey: ['instructors'] });
      await queryClient.invalidateQueries({ queryKey: ['searchInstructors'] });

      // Invalidate and refetch user profile to get updated user_domain
      await queryClient.invalidateQueries({ queryKey: ['profile'] });
      if (user.invalidateQuery) {
        await user.invalidateQuery();
      }

      await routeAfterDomainOnboarding(
        'instructor',
        'Instructor',
        path => router.replace(path),
        queryClient
      );
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to create instructor account. Please try again.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGetCurrentLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        position => {
          form.setValue('latitude', position.coords.latitude);
          form.setValue('longitude', position.coords.longitude);
          toast.success('Location detected successfully!');
        },
        _error => {
          toast.error('Failed to get current location. Please enter manually.');
        }
      );
    } else {
      toast.error('Geolocation is not supported by this browser.');
    }
  };

  // Show loading state while user profile is loading
  if (user?.isLoading) {
    return (
      <div className='border-border/60 bg-card/80 mx-auto max-w-3xl rounded-2xl border p-4 shadow-sm backdrop-blur-sm sm:rounded-3xl sm:p-8'>
        <div className='flex h-64 items-center justify-center'>
          <div className='flex animate-pulse flex-col items-center gap-3'>
            <div className='bg-muted h-12 w-12 rounded-full' />
            <div className='bg-muted h-4 w-32 rounded' />
          </div>
        </div>
      </div>
    );
  }

  // Show error state if no user
  if (!user?.uuid) {
    return (
      <div className='border-border/60 bg-card/80 mx-auto max-w-3xl rounded-2xl border p-4 shadow-sm backdrop-blur-sm sm:rounded-3xl sm:p-8'>
        <div className='flex h-64 flex-col items-center justify-center text-center'>
          <div className='text-destructive mb-4'>
          <BookOpen className='size-12 sm:size-16' />
          </div>
          <h2 className='text-foreground mb-2 text-xl font-semibold'>Unable to Load Profile</h2>
          <p className='text-muted-foreground'>
            Please refresh the page or contact support if the issue persists.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className='border-border/60 bg-card/80 mx-auto max-w-3xl space-y-5 rounded-2xl border p-3 shadow-sm backdrop-blur-sm sm:space-y-8 sm:rounded-3xl sm:p-8'>
      <ApplicationSubmissionDate
        submittedAt={application.submittedAt}
        isLoading={application.isLoading}
        isError={application.isError}
      />
      <div className='text-center'>
        <div className='bg-primary/10 text-primary ring-primary/20 mx-auto mb-3 flex size-12 items-center justify-center rounded-full ring-1 sm:mb-4 sm:size-16'>
          <BookOpen className='size-6 sm:size-8' />
        </div>
        <h1 className='text-foreground mb-2 text-2xl font-bold sm:text-3xl'>Instructor Registration</h1>
        <p className='text-muted-foreground text-sm sm:text-base'>Complete your instructor profile to start teaching</p>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(handleSubmit)} className='space-y-4 sm:space-y-6'>
          {/* Professional Information */}
          <Card>
            <CardHeader className='px-4 sm:px-5'>
              <CardTitle>Professional Information</CardTitle>
              <CardDescription>
                Tell students about your expertise and teaching background
              </CardDescription>
            </CardHeader>
            <CardContent className='space-y-4 px-4 sm:px-5'>
              <InstructorProfessionalFields
                form={form}
                professionalHeadlinePlaceholder='e.g. Software Engineer & Python Expert'
                bioDescription='Share your background, expertise, and teaching philosophy. Rich text is supported.'
                websitePlaceholder='https://your-portfolio.com'
                websiteDescription='Professional website or portfolio URL'
              />
            </CardContent>
          </Card>

          {/* Location Information */}
          <Card>
            <CardHeader className='px-4 sm:px-5'>
              <CardTitle>Teaching Location (Optional)</CardTitle>
              <CardDescription>
                Provide your primary teaching location to help students find you
              </CardDescription>
            </CardHeader>
            <CardContent className='space-y-4 px-4 sm:px-5'>
              <InstructorLocationFields
                form={form}
                onUseCurrentLocation={handleGetCurrentLocation}
                buttonLabel='Use Current Location'
                fieldsWrapperClassName='grid grid-cols-1 gap-4 md:grid-cols-2'
                buttonClassName='mx-auto flex'
              />
            </CardContent>
          </Card>

          <Card className='bg-muted/40'>
            <CardContent className='space-y-1 px-4 sm:px-5'>
              <h3 className='text-foreground font-medium'>What&apos;s Next?</h3>
              <p className='text-muted-foreground text-sm'>
                After registration, you can add your education, experience, skills, and professional
                memberships in your instructor profile to attract more students.
              </p>
            </CardContent>
          </Card>

          <InstructorSubmitButton
            control={form.control}
            disabled={isSubmitting || application.isLoading || application.isError}
            isSubmitting={isSubmitting}
          />
        </form>
      </Form>
    </div>
  );
}
