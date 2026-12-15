'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { getErrorMessage } from '@/lib/error-utils';
import {
  duplicateCourseMutation,
  searchCoursesQueryKey,
} from '@/services/client/@tanstack/react-query.gen';

function uuidFromResponse(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.uuid === 'string' && record.uuid) return record.uuid;
  return uuidFromResponse(record.data);
}

export function DuplicateCourseButton({
  courseUuid,
  courseName,
  creatorUuid,
  variant = 'outline',
  size = 'sm',
  menuItem = false,
}: {
  courseUuid: string;
  courseName: string;
  creatorUuid?: string;
  variant?: 'default' | 'outline' | 'ghost';
  size?: 'default' | 'sm' | 'lg' | 'icon';
  menuItem?: boolean;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [duplicatedCourseUuid, setDuplicatedCourseUuid] = useState<string | null>(null);
  const duplicate = useMutation(duplicateCourseMutation());
  const duplicateCourse = () => {
    duplicate.mutate(
      { path: { uuid: courseUuid } },
      {
        onSuccess: async course => {
          const copiedUuid = uuidFromResponse(course);
          await queryClient.invalidateQueries({
            queryKey: searchCoursesQueryKey({
              query: {
                searchParams: creatorUuid ? { course_creator_uuid_eq: creatorUuid } : {},
                pageable: {},
              },
            }),
            exact: false,
          });
          if (!copiedUuid) {
            toast.error('The course was duplicated, but the new course ID was missing.');
            return;
          }
          toast.success('Course duplicated. Add a thumbnail and re-upload any lesson files.');
          setDuplicatedCourseUuid(copiedUuid);
        },
        onError: error => toast.error(getErrorMessage(error, `Could not duplicate ${courseName}`)),
      }
    );
  };

  const trigger = menuItem ? (
      <DropdownMenuItem
        disabled={duplicate.isPending}
        onSelect={event => {
          event.preventDefault();
          duplicateCourse();
        }}
      >
        <Copy className='size-4' />
        Duplicate
      </DropdownMenuItem>
    ) : (
      <Button
        type='button'
        variant={variant}
        size={size}
        disabled={duplicate.isPending}
        onClick={duplicateCourse}
      >
        <Copy className='size-4' />
        Duplicate
      </Button>
    );

  return (
    <>
      {trigger}
      <Dialog
        open={duplicatedCourseUuid !== null}
        onOpenChange={open => {
          if (open) return;
        }}
      >
        <DialogContent
          onEscapeKeyDown={event => event.preventDefault()}
          onInteractOutside={event => event.preventDefault()}
          showCloseButton={false}
        >
          <DialogHeader>
            <DialogTitle>Course duplicated</DialogTitle>
            <DialogDescription>
              A new draft has been created from “{courseName}”. Review these details before
              publishing:
            </DialogDescription>
          </DialogHeader>
          <ul className='text-muted-foreground list-disc space-y-2 pl-5 text-sm'>
            <li>Add a thumbnail and check the course name, code, description, and objectives.</li>
            <li>Re-upload lesson files and other attachments for the copied course.</li>
            <li>Review prerequisites, requirements, skills, pricing, and branding.</li>
            <li>Check lessons, quizzes, assignments, and practice activities before publishing.</li>
            <li>The copy is a draft and needs to go through publishing and approval.</li>
          </ul>
          <DialogFooter>
            <Button variant='outline' onClick={() => setDuplicatedCourseUuid(null)}>
              Close
            </Button>
            <Button
              onClick={() => {
                if (!duplicatedCourseUuid) return;
                router.push(
                  `/dashboard/course-creator/course-management/create-course?id=${duplicatedCourseUuid}`
                );
              }}
            >
              Edit copied course
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
