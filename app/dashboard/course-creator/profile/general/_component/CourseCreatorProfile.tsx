'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { CalendarIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import * as z from 'zod';
import HTMLTextPreview from '@/components/editors/html-text-preview';
import ImageSelector, { type ImageType } from '@/components/image-selector';
import { ProfileFormSection, ProfileFormShell } from '@/components/profile/profile-form-layout';
import { ProfileViewField, ProfileViewGrid } from '@/components/profile/profile-view-field';
import { SimpleEditor } from '@/components/tiptap-templates/simple/simple-editor-lazy';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/ui/phone-input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import Spinner from '@/components/ui/spinner';
import { useBreadcrumb } from '@/context/breadcrumb-provider';
import { cn, profilePicSvg } from '@/lib/utils';
import { zCourseCreator, zUser } from '@/services/client/zod.gen';
import LocationInput from '../../../../../../components/locationInput';
import { useUserProfile } from '../../../../../../context/profile-context';
import { useProfileFormMode } from '../../../../../../context/profile-form-mode-context';
import {
  createCourseCreator,
  updateCourseCreator,
  updateUser,
  uploadProfileImage,
} from '../../../../../../services/client';
import type { UpdateUserData, User } from '../../../../../../services/client';

const generalProfileSchema = z.object({
  user: zUser
    .omit({
      created_date: true,
      updated_date: true,
      updated_by: true,
      user_domain: true,
      organisation_affiliations: true,
    })
    .merge(z.object({ dob: z.date() })),
  courseCreator: zCourseCreator
    .merge(
      z.object({
        location: z.string().optional(),
        latitude: z.number().optional(),
        longitude: z.number().optional(),
        formatted_location: z.string().optional(),
        professional_headline: z
          .string()
          .trim()
          .min(1, 'Enter a professional headline.')
          .max(150, 'Use 150 characters or fewer.'),
        website: z.union([
          z.string().url('Enter a full web address, such as https://example.com.'),
          z.literal(''),
          z.null(),
          z.undefined(),
        ]),
      })
    )
    .omit({
      created_date: true,
      updated_date: true,
      updated_by: true,
    }),
});

type GeneralProfileFormValues = z.infer<typeof generalProfileSchema>;

const hasOwnKey = <T extends object>(value: T, key: string): key is Extract<keyof T, string> =>
  Object.prototype.hasOwnProperty.call(value, key);

export default function CourseCreatorProfile() {
  const queryClient = useQueryClient();
  const { replaceBreadcrumbs } = useBreadcrumb();
  const { disableEditing, isEditing, requestConfirmation, isConfirming } = useProfileFormMode();

  useEffect(() => {
    replaceBreadcrumbs([
      { id: 'profile', title: 'Profile', url: '/dashboard/course-creator/profile' },
      {
        id: 'general',
        title: 'General',
        url: '/dashboard/course-creator/profile/general',
        isLast: true,
      },
    ]);
  }, [replaceBreadcrumbs]);

  const user = useUserProfile();
  const { courseCreator, invalidateQuery } = user!;
  const courseCreatorProfile = courseCreator as
    | GeneralProfileFormValues['courseCreator']
    | undefined;

  /** For handling profile picture preview */
  const fileElmentRef = useRef<HTMLInputElement>(null);
  const [profilePic, setProfilePic] = useState<ImageType>({
    url: user?.profile_image_url ?? profilePicSvg,
  });

  const domainBadges =
    (user?.user_domain as string[] | undefined)?.map(domain =>
      domain
        .split('_')
        .map(part => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
    ) ?? [];

  const form = useForm<GeneralProfileFormValues>({
    resolver: zodResolver(generalProfileSchema),
    defaultValues: {
      user: {
        ...user,
        dob: new Date(user?.dob ?? Date.now()),
        profile_image_url: user?.profile_image_url ?? 'https://profilepic.jpg',
      },
      courseCreator: {
        ...courseCreatorProfile,
        latitude: -1.2921,
        longitude: 36.8219,
        full_name: `${user?.first_name} ${user?.last_name}`,
        user_uuid: user?.uuid,
        formatted_location: '-1.292100, 36.821900',
      },
    },
  });

  const courseCreatorLatitude = useWatch({ control: form.control, name: 'courseCreator.latitude' });
  const courseCreatorLongitude = useWatch({
    control: form.control,
    name: 'courseCreator.longitude',
  });

  const normalizeCoordinate = (value: unknown) => {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim() !== '') {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : undefined;
    }
    return undefined;
  };

  const courseCreatorCoordinates = {
    latitude: normalizeCoordinate(courseCreatorLatitude),
    longitude: normalizeCoordinate(courseCreatorLongitude),
  };

  const [submitting, setSubmitting] = useState(false);

  const formatGender = (gender?: string | null) => {
    if (!gender) return undefined;
    return gender
      .split('_')
      .map(word => word.charAt(0) + word.slice(1).toLowerCase())
      .join(' ');
  };

  const onSubmit = (updatedProfileData: GeneralProfileFormValues) => {
    requestConfirmation({
      title: 'Save course creator profile changes?',
      description:
        'These updates will be visible to learners, instructors, and organizations across the platform.',
      confirmLabel: 'Save changes',
      cancelLabel: 'Keep editing',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          let uploadProfilePicResp;
          if (profilePic.file) {
            uploadProfilePicResp = await uploadProfileImage({
              path: {
                userUuid: user?.uuid!,
              },
              body: {
                profileImage: profilePic.file,
              },
            });
          }

          const manageCourseCreator = () =>
            courseCreator
              ? updateCourseCreator({
                  path: {
                    uuid: courseCreator.uuid!,
                  },
                  body: {
                    ...updatedProfileData.courseCreator,
                    website: updatedProfileData.courseCreator.website?.trim() || null,
                  },
                })
              : createCourseCreator({
                  body: updatedProfileData.courseCreator,
                });

          const userBody: UpdateUserData['body'] & Pick<User, 'profile_image_url'> = {
            ...updatedProfileData.user,
            profile_image_url:
              uploadProfilePicResp && !uploadProfilePicResp.error
                ? uploadProfilePicResp.data?.profile_image_url
                : user?.profile_image_url,
          };
          const response = await Promise.all([
            updateUser({
              path: {
                uuid: user?.uuid!,
              },
              body: userBody,
            }),
            manageCourseCreator(),
          ]);

          let hasErrors = false;
          const userValues = form.getValues('user');
          const courseCreatorValues = form.getValues('courseCreator');

          response.forEach((resp, i) => {
            if (resp.error) {
              const { error } = resp.error as { error: Record<string, string> };
              Object.entries(error).forEach(([key, message]) => {
                if (i === 0) {
                  if (!hasOwnKey(userValues, key)) {
                    return;
                  }

                  form.setError(`user.${key}`, {
                    type: 'server',
                    message,
                  });
                  return;
                }

                if (!hasOwnKey(courseCreatorValues, key)) {
                  return;
                }

                form.setError(`courseCreator.${key}`, {
                  type: 'server',
                  message,
                });
              });
              hasErrors = true;
            }
          });

          if (hasErrors) {
            return;
          }

          toast.success('Profile updated successfully');
          disableEditing();
          await queryClient.invalidateQueries({ queryKey: ['profile', user?.email] });
        } catch (_error) {
          toast.error('Unable to update your profile right now. Please try again.');
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  return (
    <ProfileFormShell
      eyebrow='Course Creator'
      title='General information'
      description='Keep your course creator profile up to date so learners and organizations know who you are.'
      badges={domainBadges}
    >
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className='space-y-6'>
          <ProfileFormSection
            title='Personal profile'
            description='Basic details that appear wherever your course creator profile is shown.'
            viewContent={
              <div className='space-y-6'>
                <div className='flex items-center gap-6'>
                  <Avatar className='ring-background shadow-primary/5 h-24 w-24 shadow-lg ring-4'>
                    <AvatarImage
                      src={user?.profile_image_url ?? profilePicSvg}
                      alt={`${user?.first_name} ${user?.last_name}`}
                    />
                    <AvatarFallback className='bg-primary/10 text-primary text-base font-semibold'>
                      {`${user?.first_name?.length ? user.first_name[0]?.toUpperCase() : ''}${user?.last_name?.length ? user.last_name[0]?.toUpperCase() : ''}` ||
                        'CC'}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <h3 className='text-foreground text-xl font-semibold'>
                      {user?.first_name} {user?.middle_name} {user?.last_name}
                    </h3>
                    <p className='text-muted-foreground text-sm'>{user?.email}</p>
                  </div>
                </div>

                <ProfileViewGrid>
                  <ProfileViewField label='First name' value={user?.first_name} />
                  <ProfileViewField label='Last name' value={user?.last_name} />
                  <ProfileViewField label='Middle name' value={user?.middle_name} />
                  <ProfileViewField label='Phone number' value={user?.phone_number} />
                  <ProfileViewField
                    label='Date of birth'
                    value={user?.dob ? format(new Date(user.dob), 'PPP') : undefined}
                  />
                  <ProfileViewField label='Gender' value={formatGender(user?.gender)} />
                </ProfileViewGrid>
              </div>
            }
          >
            <div className='space-y-6'>
              <div className='flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:gap-8'>
                <Avatar className='ring-background shadow-primary/5 h-24 w-24 shadow-lg ring-4'>
                  <AvatarImage
                    src={user?.profile_image_url ?? profilePic.url}
                    alt={`${user?.first_name} ${user?.last_name}`}
                  />
                  <AvatarFallback className='bg-primary/10 text-primary text-base font-semibold'>
                    {`${user?.first_name?.length ? user.first_name[0]?.toUpperCase() : ''}${user?.last_name?.length ? user.last_name[0]?.toUpperCase() : ''}` ||
                      'CC'}
                  </AvatarFallback>
                </Avatar>
                <div className='space-y-3'>
                  <p className='text-muted-foreground text-sm'>
                    Square images work best. Maximum size is 5MB.
                  </p>
                  <div className='flex flex-wrap gap-3'>
                    <ImageSelector onSelect={setProfilePic} {...{ fileElmentRef }}>
                      <Button
                        variant='outline'
                        size='sm'
                        type='button'
                        onClick={() => fileElmentRef.current?.click()}
                      >
                        Change photo
                      </Button>
                    </ImageSelector>
                    <Button
                      variant='ghost'
                      size='sm'
                      type='button'
                      onClick={() => {
                        setProfilePic({ url: profilePicSvg });
                        form.setValue('user.profile_image_url', '');
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              </div>

              <div className='grid gap-6 sm:grid-cols-2'>
                <FormField
                  control={form.control}
                  name='user.first_name'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>First name</FormLabel>
                      <FormControl>
                        <Input placeholder='Oliver' {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name='user.last_name'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Last name</FormLabel>
                      <FormControl>
                        <Input placeholder='Mwangi' {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name='user.middle_name'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Middle name</FormLabel>
                    <FormControl>
                      <Input placeholder='Kimani' {...field} value={field.value ?? ''} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className='grid gap-6 sm:grid-cols-2'>
                <FormField
                  control={form.control}
                  name='user.phone_number'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Phone number</FormLabel>
                      <FormControl>
                        <PhoneInput {...field} placeholder='+254 712 345678' />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name='user.dob'
                  render={({ field }) => (
                    <FormItem className='flex flex-col'>
                      <FormLabel>Date of birth</FormLabel>
                      <Popover>
                        <PopoverTrigger asChild>
                          <FormControl>
                            <Button
                              variant='outline'
                              className={cn(
                                'w-full justify-between text-left font-normal',
                                !field.value && 'text-muted-foreground'
                              )}
                            >
                              {field.value ? format(field.value, 'PPP') : 'Select date'}
                              <CalendarIcon className='ml-2 h-4 w-4 opacity-50' />
                            </Button>
                          </FormControl>
                        </PopoverTrigger>
                        <PopoverContent className='w-auto p-0' align='start'>
                          <Calendar
                            mode='single'
                            selected={field.value}
                            onSelect={field.onChange}
                            captionLayout='dropdown'
                            fromYear={1900}
                            toYear={new Date().getFullYear()}
                            disabled={date => date > new Date() || date < new Date('1900-01-01')}
                            initialFocus
                          />
                        </PopoverContent>
                      </Popover>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className='grid gap-6 sm:grid-cols-2'>
                <FormField
                  control={form.control}
                  name='user.gender'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Gender</FormLabel>
                      <Select onValueChange={field.onChange} defaultValue={field.value || ''}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder='Select gender' />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value='MALE'>Male</SelectItem>
                          <SelectItem value='FEMALE'>Female</SelectItem>
                          <SelectItem value='OTHER'>Other</SelectItem>
                          <SelectItem value='PREFER_NOT_TO_SAY'>Prefer not to say</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name='user.email'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email address</FormLabel>
                      <FormControl>
                        <Input readOnly disabled {...field} />
                      </FormControl>
                      <p className='text-muted-foreground text-xs'>
                        Contact support to change your email address.
                      </p>
                    </FormItem>
                  )}
                />
              </div>
            </div>
          </ProfileFormSection>

          <ProfileFormSection
            title='Professional summary'
            description='Share your expertise and help learners understand your background.'
            viewContent={
              <div className='space-y-6'>
                <ProfileViewGrid>
                  <ProfileViewField
                    label='Primary location'
                    value={
                      courseCreatorProfile?.formatted_location || courseCreatorProfile?.location
                    }
                  />
                  <ProfileViewField
                    label='Professional headline'
                    value={courseCreatorProfile?.professional_headline}
                  />
                  <ProfileViewField
                    label='Website or portfolio'
                    value={
                      courseCreatorProfile?.website ? (
                        <a
                          href={courseCreatorProfile.website}
                          target='_blank'
                          rel='noopener noreferrer'
                          className='text-primary hover:underline'
                        >
                          {courseCreatorProfile.website}
                        </a>
                      ) : undefined
                    }
                  />
                </ProfileViewGrid>

                <div className='space-y-2'>
                  <h4 className='text-muted-foreground text-sm font-medium'>About you</h4>
                  {courseCreatorProfile?.bio ? (
                    <HTMLTextPreview
                      htmlContent={courseCreatorProfile.bio}
                      className='prose prose-sm dark:prose-invert max-w-none'
                    />
                  ) : (
                    <p className='text-muted-foreground text-sm italic'>No biography provided</p>
                  )}
                </div>
              </div>
            }
            footer={
              <Button
                type='submit'
                className='min-w-40'
                disabled={!isEditing || submitting || isConfirming}
              >
                {submitting || isConfirming ? (
                  <span className='flex items-center gap-2'>
                    <Spinner className='h-4 w-4' />
                    Saving…
                  </span>
                ) : (
                  'Save changes'
                )}
              </Button>
            }
          >
            <FormField
              control={form.control}
              name='courseCreator.location'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Primary location</FormLabel>
                  <FormControl>
                    <LocationInput
                      {...field}
                      coordinates={courseCreatorCoordinates}
                      onSuggest={loc => {
                        const feature = loc.features[0];
                        const coords = feature?.properties?.coordinates;
                        if (
                          typeof coords?.latitude === 'number' &&
                          typeof coords?.longitude === 'number'
                        ) {
                          form.setValue('courseCreator.latitude', coords.latitude);
                          form.setValue('courseCreator.longitude', coords.longitude);
                        }
                      }}
                    />
                  </FormControl>
                  <FormDescription>Search by town, city, or neighbourhood.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className='grid gap-6 sm:grid-cols-2'>
              <FormField
                control={form.control}
                name='courseCreator.professional_headline'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Professional headline *</FormLabel>
                    <FormControl>
                      <Input
                        placeholder='Expert curriculum developer with 15+ years experience'
                        {...field}
                        value={field.value ?? ''}
                      />
                    </FormControl>
                    <FormDescription className='text-xs'>
                      Appears underneath your name across Elimika.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='courseCreator.website'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Website or portfolio</FormLabel>
                    <FormControl>
                      <Input
                        placeholder='https://yourwebsite.com'
                        {...field}
                        value={field.value ?? ''}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name='courseCreator.bio'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>About you</FormLabel>
                  <FormControl>
                    <SimpleEditor
                      value={field.value ?? ''}
                      onChange={field.onChange}
                      isEditable={isEditing}
                      showToolbar={isEditing}
                    />
                  </FormControl>
                  <FormDescription className='text-xs'>
                    This appears on your course creator profile and course listings.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </ProfileFormSection>
        </form>
      </Form>
    </ProfileFormShell>
  );
}
