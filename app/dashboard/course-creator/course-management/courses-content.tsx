'use client';

import { SearchNotice } from '@/components/search/search-notice';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useCourseCreator } from '@/context/course-creator-context';
import {
  useOfferingCounts,
  type OfferingCounts,
  type OfferingCountState,
} from '@/hooks/use-offering-counts';
import { useProgramRevenueShares } from '@/hooks/use-program-revenue-shares';
import { isSearchUnavailable } from '@/lib/api-errors';
import { matchesCategoryFilter } from '@/lib/category-filters';
import { enrollmentTotal } from '@/lib/course-creator/offering-counts';
import {
  courseRevenueShares,
  type ProgramRevenueShares,
} from '@/lib/course-creator/revenue-shares';
import { STALE_TIMES } from '@/lib/query-client';
import {
  classifySearchError,
  toSearchTerm,
  type SearchIssue,
} from '@/lib/search/query';
import { cn } from '@/lib/utils';
import type { Course, PageMetadata, TrainingProgram } from '@/services/client';
import {
  deleteCourseMutation,
  deleteTrainingProgramMutation,
  getAllCategoriesOptions,
  getClassDefinitionsForCourseOptions,
  getClassDefinitionsForProgramOptions,
  getCourseEnrollmentsOptions,
  getProgramEnrollmentsOptions,
  searchCoursesOptions,
  searchCoursesQueryKey,
  searchTrainingProgramsOptions,
  searchTrainingProgramsQueryKey,
} from '@/services/client/@tanstack/react-query.gen';
import { isAuthenticatedMediaUrl, toAuthenticatedMediaUrl } from '@/src/lib/media-url';
import { DuplicateCourseButton } from '@/src/features/course-record/DuplicateCourseButton';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { format, isValid } from 'date-fns';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Edit,
  Eye,
  Layers,
  MoreHorizontal,
  Search,
  Trash2,
  X
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ALL_CATEGORIES, CategoryTabs } from '../../../../components/category-tabs';
import { PageHeader } from '../../../../components/page-header';
import CoursesLoading from './loading';

const CatalogueWorkspace = dynamic(
  () =>
    import('@/src/features/catalogue/components/catalogue-workspace').then(
      module => module.CatalogueWorkspace
    ),
  { loading: () => <Skeleton className='h-96 w-full rounded-2xl' /> }
);

// Each page combines two bounded result sets so both types appear in the library.
const PAGE_SIZE = 10;

const STATUS_OPTIONS = [
  ['all', 'All statuses'],
  ['published', 'Published'],
  ['draft', 'Draft'],
  ['in_review', 'In review'],
  ['archived', 'Archived'],
] as const;

type Offering = { type: 'courses'; item: Course } | { type: 'programs'; item: TrainingProgram };

function categoryUuidsOf(offering: Offering): string[] {
  return offering.type === 'courses'
    ? (offering.item.category_uuids ?? []).filter(
      (uuid): uuid is string => typeof uuid === 'string' && uuid.length > 0
    )
    : offering.item.category_uuid
      ? [offering.item.category_uuid]
      : [];
}

function titleOf(offering: Offering) {
  return offering.type === 'courses' ? offering.item.name : offering.item.title;
}

function previewHref(offering: Offering) {
  return `/dashboard/course-creator/${offering.type}/${offering.item.uuid}`;
}

function editHref(offering: Offering) {
  const segment = offering.type === 'courses' ? 'create-course' : 'create-program';
  return `/dashboard/course-creator/course-management/${segment}?id=${offering.item.uuid}`;
}

function totalOf(metadata: PageMetadata | undefined, fallback: number) {
  return Number(metadata?.totalElements ?? fallback);
}

function pagesOf(metadata: PageMetadata | undefined, count: number, page: number) {
  if (metadata?.totalPages !== undefined) return metadata.totalPages;
  if (metadata?.totalElements !== undefined)
    return Math.ceil(Number(metadata.totalElements) / PAGE_SIZE);
  return page + (metadata?.hasNext || count === PAGE_SIZE ? 2 : 1);
}

type DeletionDependencies = { classCount: number; enrollmentCount: number };

// Deletion checks stay beside the page's delete handler and confirmation dialog.
function readDeletionDependencies(
  classes: { success?: boolean; error?: unknown; data?: unknown[] } | undefined,
  enrollments:
    | {
      success?: boolean;
      error?: unknown;
      data?: { content?: unknown[]; metadata?: PageMetadata };
    }
    | undefined
): DeletionDependencies {
  if (
    !classes ||
    classes.error ||
    classes.success === false ||
    !Array.isArray(classes.data) ||
    !enrollments ||
    enrollments.error ||
    enrollments.success === false ||
    !Array.isArray(enrollments.data?.content)
  )
    throw new Error('Could not verify linked classes and enrollments. Please retry.');
  const total = enrollmentTotal(enrollments.data?.metadata);
  if (total == null) throw new Error('Could not verify enrollments. Please retry.');
  return {
    classCount: classes.data.length,
    enrollmentCount: Math.max(total, enrollments.data.content.length),
  };
}

function deletionBlockReason(type: Offering['type'], dependencies: DeletionDependencies) {
  const { classCount, enrollmentCount } = dependencies;
  const links = [
    ...(classCount > 0 ? [`${classCount} linked ${classCount === 1 ? 'class' : 'classes'}`] : []),
    ...(enrollmentCount > 0
      ? [`${enrollmentCount} ${enrollmentCount === 1 ? 'enrollment' : 'enrollments'}`]
      : []),
  ];
  return links.length > 0
    ? `This ${type === 'courses' ? 'course' : 'program'} has ${links.join(' and ')} and cannot be deleted.`
    : null;
}

async function checkOfferingDeletion(target: Offering, uuid: string, queryClient: QueryClient) {
  const fresh = { staleTime: 0, retry: false } as const;
  const [classes, enrollments] = await Promise.all([
    target.type === 'courses'
      ? queryClient.fetchQuery({
        ...getClassDefinitionsForCourseOptions({
          path: { courseUuid: uuid },
          query: { activeOnly: false },
        }),
        ...fresh,
      })
      : queryClient.fetchQuery({
        ...getClassDefinitionsForProgramOptions({
          path: { programUuid: uuid },
          query: { activeOnly: false },
        }),
        ...fresh,
      }),
    target.type === 'courses'
      ? queryClient.fetchQuery({
        ...getCourseEnrollmentsOptions({
          path: { courseUuid: uuid },
          query: { pageable: { page: 0, size: 1 } },
        }),
        ...fresh,
      })
      : queryClient.fetchQuery({
        ...getProgramEnrollmentsOptions({
          path: { programUuid: uuid },
          query: { pageable: { page: 0, size: 1 } },
        }),
        ...fresh,
      }),
  ]);
  return deletionBlockReason(target.type, readDeletionDependencies(classes, enrollments));
}

export default function CourseCreatorCoursesContent() {
  const creator = useCourseCreator();
  const creatorUuid = creator.profile?.uuid;
  const [contentType, setContentType] = useState<'all' | 'courses' | 'programs' | 'drafts'>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timeout);
  }, [search]);
  const deferredSearch = useDeferredValue(debouncedSearch);
  const [status, setStatus] = useState('all');
  const isDrafts = contentType === 'drafts';
  const effectiveStatus = isDrafts ? 'draft' : status;
  const [activeCategory, setActiveCategory] = useState(ALL_CATEGORIES);
  const [subjectByCategory, setSubjectByCategory] = useState<Record<string, string>>({});
  const hasFilters =
    !!search || (!isDrafts && status !== 'all') || activeCategory !== ALL_CATEGORIES;
  const [catalogueOpen, setCatalogueOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Offering | null>(null);
  const [pagination, setPagination] = useState({ key: '', page: 0 });
  const filterKey = JSON.stringify([
    creatorUuid,
    contentType,
    deferredSearch,
    effectiveStatus,
  ]);
  const page = pagination.key === filterKey ? pagination.page : 0;
  const setPage = (nextPage: number) => setPagination({ key: filterKey, page: nextPage });
  const qc = useQueryClient();

  const sharedFilters = {
    course_creator_uuid_eq: creatorUuid,
    ...(effectiveStatus !== 'all' ? { status_eq: effectiveStatus } : {}),
  };
  // Free text goes as `q` (relevance-ranked by the search index). When the index is down
  // the term is dropped for that search so the library still lists.
  const searchTerm = toSearchTerm(deferredSearch);
  const [unavailableTerm, setUnavailableTerm] = useState<string>();
  const sentTerm = searchTerm && searchTerm !== unavailableTerm ? searchTerm : undefined;
  const courseOptions = searchCoursesOptions({
    query: {
      searchParams: {
        ...sharedFilters,
        ...(sentTerm ? { q: sentTerm } : {}),
        // Category filtering is applied client-side below using the fetched records.
      },
      pageable: { page, size: PAGE_SIZE },
    },
  });
  const programOptions = searchTrainingProgramsOptions({
    query: {
      searchParams: {
        ...sharedFilters,
        ...(sentTerm ? { q: sentTerm } : {}),
        // Category filtering is applied client-side below using the fetched records.
      },
      pageable: { page, size: PAGE_SIZE },
    },
  });
  const coursesQuery = useQuery({
    ...courseOptions,
    enabled: !!creatorUuid,
    staleTime: STALE_TIMES.entity,
  });
  const programsQuery = useQuery({
    ...programOptions,
    enabled: !!creatorUuid,
    staleTime: STALE_TIMES.entity,
  });
  const searchError = sentTerm ? (coursesQuery.error ?? programsQuery.error) : null;
  const searchIssue: SearchIssue =
    searchTerm && searchTerm === unavailableTerm
      ? 'unavailable'
      : classifySearchError(searchError, sentTerm);
  useEffect(() => {
    if (sentTerm && isSearchUnavailable(searchError)) setUnavailableTerm(sentTerm);
  }, [sentTerm, searchError]);
  const categoriesQuery = useQuery({
    ...getAllCategoriesOptions({ query: { pageable: { page: 0, size: 100 } } }),
    enabled: !!creatorUuid,
    staleTime: STALE_TIMES.reference,
  });
  const coursesData =
    coursesQuery.data?.error || coursesQuery.data?.success === false
      ? undefined
      : coursesQuery.data?.data;
  const programsData =
    programsQuery.data?.error || programsQuery.data?.success === false
      ? undefined
      : programsQuery.data?.data;
  const coursesTotal = totalOf(coursesData?.metadata, coursesData?.content?.length ?? 0);
  const programsTotal = totalOf(programsData?.metadata, programsData?.content?.length ?? 0);
  const total =
    (contentType !== 'programs' ? coursesTotal : 0) +
    (contentType !== 'courses' ? programsTotal : 0);
  const totalPages = Math.max(
    contentType !== 'programs'
      ? pagesOf(coursesData?.metadata, coursesData?.content?.length ?? 0, page)
      : 0,
    contentType !== 'courses'
      ? pagesOf(programsData?.metadata, programsData?.content?.length ?? 0, page)
      : 0,
    1
  );

  const categories = useMemo(() => {
    if (categoriesQuery.data?.error || categoriesQuery.data?.success === false) return [];
    return [...(categoriesQuery.data?.data?.content ?? [])].sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }, [categoriesQuery.data]);

  const offerings = useMemo(() => {
    const items: Offering[] = [];
    if (contentType !== 'programs')
      coursesData?.content?.forEach(item => items.push({ type: 'courses', item }));
    if (contentType !== 'courses')
      programsData?.content?.forEach(item => items.push({ type: 'programs', item }));

    // With a search term each list arrives in relevance order; keep it.
    if (sentTerm) return items;
    return items.sort((a, b) => {
      const aDate = a.item.updated_date ? new Date(a.item.updated_date).getTime() : 0;
      const bDate = b.item.updated_date ? new Date(b.item.updated_date).getTime() : 0;
      return bDate - aDate || titleOf(a).localeCompare(titleOf(b));
    });
  }, [contentType, coursesData, programsData, sentTerm]);

  const categoriesById = useMemo(
    () => new Map(categories.map(category => [category.uuid ?? category.name, category])),
    [categories]
  );
  const creatorCategories = useMemo(() => {
    const usedCategoryUuids = new Set<string>();
    for (const offering of offerings) {
      for (const categoryUuid of categoryUuidsOf(offering)) {
        let currentUuid: string | undefined = categoryUuid;
        // Keep ancestors so assigned subjects retain their category tab and labels.
        while (currentUuid && !usedCategoryUuids.has(currentUuid)) {
          usedCategoryUuids.add(currentUuid);
          currentUuid = categoriesById.get(currentUuid)?.parent_uuid ?? undefined;
        }
      }
    }
    return categories.filter(category => category.uuid && usedCategoryUuids.has(category.uuid));
  }, [categories, categoriesById, offerings]);

  useEffect(() => {
    if (
      !coursesData ||
      !programsData ||
      !categoriesQuery.data?.data ||
      categoriesQuery.data.error ||
      categoriesQuery.data.success === false
    )
      return;

    const availableUuids = new Set(creatorCategories.map(category => category.uuid));
    if (activeCategory !== ALL_CATEGORIES && !availableUuids.has(activeCategory)) {
      setActiveCategory(ALL_CATEGORIES);
    }
    setSubjectByCategory(current => {
      const entries = Object.entries(current).filter(
        ([category, subject]) => availableUuids.has(category) && availableUuids.has(subject)
      );
      return entries.length === Object.keys(current).length ? current : Object.fromEntries(entries);
    });
  }, [activeCategory, creatorCategories, coursesData, programsData, categoriesQuery.data]);

  const filteredOfferings = useMemo(() => {
    if (activeCategory === ALL_CATEGORIES) {
      return offerings;
    }

    const selectedSubject = subjectByCategory[activeCategory];

    return offerings.filter(offering =>
      matchesCategoryFilter(
        { categoryUuids: categoryUuidsOf(offering), categoryLabels: [] },
        selectedSubject || activeCategory,
        categories,
        categoriesById
      )
    );
  }, [activeCategory, categories, categoriesById, offerings, subjectByCategory]);
  const countReferences = useMemo(
    () =>
      !creatorUuid || catalogueOpen
        ? []
        : offerings.flatMap(offering =>
          offering.item.uuid ? [{ type: offering.type, uuid: offering.item.uuid }] : []
        ),
    [offerings, creatorUuid, catalogueOpen]
  );
  const offeringCounts = useOfferingCounts(countReferences);
  const revenueProgramIds = useMemo(
    () =>
      !creatorUuid || catalogueOpen
        ? []
        : filteredOfferings.flatMap(offering =>
          offering.type === 'programs' && offering.item.uuid ? [offering.item.uuid] : []
        ),
    [creatorUuid, catalogueOpen, filteredOfferings]
  );
  const programShares = useProgramRevenueShares(revenueProgramIds);

  const loading =
    creator.isLoading || (!!creatorUuid && (coursesQuery.isPending || programsQuery.isPending));
  const failed =
    coursesQuery.isError ||
    programsQuery.isError ||
    coursesQuery.data?.error ||
    programsQuery.data?.error ||
    coursesQuery.data?.success === false ||
    programsQuery.data?.success === false;
  const deleteCourse = useMutation(deleteCourseMutation());
  const deleteProgram = useMutation(deleteTrainingProgramMutation());
  const [checkingDelete, setCheckingDelete] = useState(false);
  const deleting = checkingDelete || deleteCourse.isPending || deleteProgram.isPending;

  useEffect(() => {
    if (!loading && !failed && page >= totalPages)
      setPagination({ key: filterKey, page: totalPages - 1 });
  }, [loading, failed, page, totalPages, filterKey]);

  const handleDelete = async () => {
    if (!deleteTarget?.item.uuid || deleting) return;
    setCheckingDelete(true);
    try {
      // Recheck immediately before deleting, even if the dialog already loaded empty counts.
      const blocked = await checkOfferingDeletion(deleteTarget, deleteTarget.item.uuid, qc);
      if (blocked) {
        toast.error(blocked);
        return;
      }
      const variables = { path: { uuid: deleteTarget.item.uuid } };
      const result =
        deleteTarget.type === 'courses'
          ? await deleteCourse.mutateAsync(variables)
          : await deleteProgram.mutateAsync(variables);
      if (result?.error || result?.success === false)
        throw new Error(result.message || 'Unable to delete this offering.');
      const kind = deleteTarget.type === 'courses' ? 'Course' : 'Program';
      setDeleteTarget(null);
      await Promise.all([
        qc.invalidateQueries({
          queryKey: searchCoursesQueryKey({
            query: { searchParams: { course_creator_uuid_eq: creatorUuid }, pageable: {} },
          }),
          exact: false,
        }),
        qc.invalidateQueries({
          queryKey: searchTrainingProgramsQueryKey({
            query: { searchParams: { course_creator_uuid_eq: creatorUuid }, pageable: {} },
          }),
          exact: false,
        }),
      ]);
      toast.success(`${kind} deleted successfully`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Unable to delete this offering. Please try again.'
      );
    } finally {
      setCheckingDelete(false);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setStatus('all');
    setActiveCategory(ALL_CATEGORIES);
    setSubjectByCategory({});
  };
  // A shorter stream may finish before the other; clamp its consumed rows independently.
  const consumed =
    (contentType !== 'programs' ? Math.min(page * PAGE_SIZE, coursesTotal) : 0) +
    (contentType !== 'courses' ? Math.min(page * PAGE_SIZE, programsTotal) : 0);

  return (
    <div className='mx-auto w-full px-4 pt-4 pb-12 sm:px-6 lg:px-8'>
      <PageHeader
        eyebrow='COURSES &amp; PROGRAMS'
        title='Courses &amp; programs'
        description=' Manage your courses, build learning pathways, and track publishing and pricing from one place.'
        actions={<></>}
      />

      <div className='mb-6 mt-4 flex flex-col justify-between gap-4 xl:flex-row xl:items-center'>
        <div
          className='bg-muted inline-flex w-full rounded-sm border p-1 sm:w-fit'
          role='group'
          aria-label='Content type'
        >
          {(
            [
              ['all', 'All content'],
              ['courses', 'Courses'],
              ['programs', 'Programs'],
              ['drafts', 'Drafts'],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              variant='ghost'
              size='sm'
              aria-pressed={contentType === value}
              onClick={() => setContentType(value)}
              className={cn(
                'flex-1 rounded-md px-4 text-sm sm:flex-none',
                contentType === value && 'bg-card text-foreground hover:bg-card shadow-sm'
              )}
            >
              {label}
            </Button>
          ))}
        </div>

        {/* <div className='grid grid-cols-2 gap-2 sm:flex sm:flex-wrap'>
          <Button variant='outline' className='rounded-sm text-sm' asChild>
            <Link href='/dashboard/course-creator/course-management/create-course'>
              <Plus className='size-4' />
              Create course
            </Link>
          </Button>
          <Button className='rounded-sm text-sm' asChild>
            <Link href='/dashboard/course-creator/course-management/create-program'>
              <Plus className='size-4' />
              Create program
            </Link>
          </Button>
        </div> */}
      </div>

      <Card className='shadow-primary/5 gap-0 overflow-hidden rounded-2xl py-0 shadow-lg'>
        <div className='flex flex-col gap-3 border-b p-4 sm:flex-row'>
          <div className='relative flex-1'>
            <Search className='text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2' />
            <Input
              type='search'
              aria-label='Search courses and programs by title'
              placeholder='Search courses and programs by title'
              value={search}
              onChange={event => setSearch(event.target.value)}
              className='bg-muted/30 h-10 rounded-sm pl-10 text-sm'
            />
          </div>
          <Select value={effectiveStatus} onValueChange={setStatus} disabled={isDrafts}>
            <SelectTrigger
              aria-label='Filter by status'
              className='bg-muted/30 h-10 w-full rounded-sm text-sm sm:w-40'
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <CategoryTabs
          categories={creatorCategories}
          activeCategory={activeCategory}
          onCategoryChange={setActiveCategory}
          subjectByCategory={subjectByCategory}
          onSubjectChange={setSubjectByCategory}
        />

        {hasFilters && (
          <div className='border-b px-4 py-3 text-right'>
            <Button variant='ghost' size='sm' onClick={resetFilters} className='h-7 text-xs'>
              <X className='size-3' />
              Clear filters
            </Button>
          </div>
        )}

        <SearchNotice
          issue={searchIssue}
          className='rounded-none border-x-0 border-t-0'
          onReset={() => {
            setSearch('');
            setDebouncedSearch('');
          }}
        />

        <CardContent className='p-0' aria-busy={loading || search.trim() !== deferredSearch}>
          {loading ? (
            <CoursesLoading />
          ) : !creatorUuid ? (
            <EmptyState
              variant='plain'
              icon={BookOpen}
              title='Creator profile unavailable'
              description='Complete your course creator profile to manage your learning library.'
            />
          ) : failed ? (
            <EmptyState
              variant='plain'
              title='Unable to load your library'
              description='Please try again to load your courses and programs.'
              action={
                <Button
                  variant='outline'
                  onClick={() => {
                    void coursesQuery.refetch();
                    void programsQuery.refetch();
                  }}
                >
                  Try again
                </Button>
              }
            />
          ) : offerings.length === 0 ? (
            <EmptyState
              variant='plain'
              icon={BookOpen}
              title={
                hasFilters
                  ? 'No matching content'
                  : isDrafts
                    ? 'No drafts yet'
                    : 'Your library starts here'
              }
              description={
                hasFilters
                  ? 'Try a different title or remove a filter.'
                  : isDrafts
                    ? 'Your draft courses and programs will appear here.'
                    : 'Create a course or bundle courses into a learning program.'
              }
              action={
                hasFilters ? (
                  <Button variant='outline' onClick={resetFilters}>
                    Clear filters
                  </Button>
                ) : (
                  <Button asChild>
                    <Link href='/dashboard/course-creator/course-management/create-course'>
                      Create course
                    </Link>
                  </Button>
                )
              }
            />
          ) : (
            <Table className='min-w-[1080px]'>
              <TableHeader>
                <TableRow className='hover:bg-transparent [&>th]:h-12 [&>th]:px-3 [&>th]:text-sm [&>th]:font-medium'>
                  <TableHead className='w-[34%] !pl-5'>
                    Course or program
                  </TableHead>
                  <TableHead>Pricing</TableHead>
                  <TableHead>Revenue split</TableHead>
                  <TableHead>Instructors</TableHead>
                  <TableHead>Students</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Updated</TableHead>
                  <TableHead>
                    <span className='sr-only'>Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {filteredOfferings.length ? (
                  filteredOfferings.map(offering => (
                    <OfferingRow
                      key={`${offering.type}-${offering.item.uuid ?? titleOf(offering)}`}
                      offering={offering}
                      creatorUuid={creatorUuid}
                      revenueShares={
                        offering.type === 'courses'
                          ? courseRevenueShares(offering.item)
                          : programShares.shares.get(offering.item.uuid ?? '')
                      }
                      revenueSharesPending={offering.type === 'programs' && programShares.pending}
                      onRetryRevenueShares={
                        offering.type === 'programs'
                          ? programShares.retry
                          : () => void coursesQuery.refetch()
                      }
                      counts={offeringCounts.get(
                        `${offering.type}-${offering.item.uuid}`
                      )}
                      onDelete={() => setDeleteTarget(offering)}
                    />
                  ))
                ) : (
                  <TableRow>
                    <TableCell
                      colSpan={8}
                      className='text-muted-foreground h-32 text-center'
                    >
                      No results found matching your search or filter criteria.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
        {!loading && !failed && creatorUuid && (
          <div className='text-muted-foreground flex items-center justify-between gap-3 border-t px-4 py-3 text-xs'>
            <span aria-live='polite'>
              {total === 0
                ? '0 offerings'
                : `Showing ${consumed + 1}–${consumed + offerings.length} of ${total} offerings`}
            </span>
            <nav className='flex shrink-0 items-center gap-1' aria-label='Library pagination'>
              <Button
                variant='outline'
                size='icon'
                className='size-8 rounded-md'
                aria-label='Previous page'
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              >
                <ChevronLeft className='size-4' />
              </Button>
              <span
                aria-current='page'
                className='bg-foreground text-background flex h-8 min-w-8 items-center justify-center rounded-md px-2 font-mono'
              >
                {page + 1}
              </span>
              <span className='px-1'>of {totalPages}</span>
              <Button
                variant='outline'
                size='icon'
                className='size-8 rounded-md'
                aria-label='Next page'
                disabled={page + 1 >= totalPages}
                onClick={() => setPage(page + 1)}
              >
                <ChevronRight className='size-4' />
              </Button>
            </nav>
          </div>
        )}
      </Card>

      {deleteTarget?.item.uuid && (
        <OfferingDeletionDialog
          key={`${deleteTarget.type}-${deleteTarget.item.uuid}`}
          target={deleteTarget}
          uuid={deleteTarget.item.uuid}
          deleting={deleting}
          onDelete={handleDelete}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}

function OfferingDeletionDialog({
  target,
  uuid,
  deleting,
  onDelete,
  onClose,
}: {
  target: Offering;
  uuid: string;
  deleting: boolean;
  onDelete: () => Promise<void>;
  onClose: () => void;
}) {
  const courseClassesQuery = useQuery({
    ...getClassDefinitionsForCourseOptions({
      path: { courseUuid: uuid },
      query: { activeOnly: false },
    }),
    enabled: Boolean(uuid) && target.type === 'courses',
    staleTime: 0,
    retry: false,
  });
  const programClassesQuery = useQuery({
    ...getClassDefinitionsForProgramOptions({
      path: { programUuid: uuid },
      query: { activeOnly: false },
    }),
    enabled: Boolean(uuid) && target.type === 'programs',
    staleTime: 0,
    retry: false,
  });
  const classesQuery = target.type === 'courses' ? courseClassesQuery : programClassesQuery;
  const courseEnrollmentsQuery = useQuery({
    ...getCourseEnrollmentsOptions({
      path: { courseUuid: uuid },
      query: { pageable: { page: 0, size: 1 } },
    }),
    enabled: Boolean(uuid) && target.type === 'courses',
    staleTime: 0,
    retry: false,
  });
  const programEnrollmentsQuery = useQuery({
    ...getProgramEnrollmentsOptions({
      path: { programUuid: uuid },
      query: { pageable: { page: 0, size: 1 } },
    }),
    enabled: Boolean(uuid) && target.type === 'programs',
    staleTime: 0,
    retry: false,
  });
  const enrollmentsQuery =
    target.type === 'courses' ? courseEnrollmentsQuery : programEnrollmentsQuery;
  const checking =
    classesQuery.isPending ||
    enrollmentsQuery.isPending ||
    classesQuery.isFetching ||
    enrollmentsQuery.isFetching;
  let checkFailed = classesQuery.isError || enrollmentsQuery.isError;
  let blocked: string | null = null;
  if (!checking && !checkFailed) {
    try {
      blocked = deletionBlockReason(
        target.type,
        readDeletionDependencies(classesQuery.data, enrollmentsQuery.data)
      );
    } catch {
      checkFailed = true;
    }
  }
  const kind = target.type === 'courses' ? 'course' : 'program';

  return (
    <AlertDialog
      open
      onOpenChange={open => {
        if (!open && !deleting) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {blocked ? `Cannot delete ${kind}` : `Delete ${kind}?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {checking
              ? 'Checking linked classes and enrollments…'
              : checkFailed
                ? 'Could not verify linked classes and enrollments. Retry before deleting.'
                : (blocked ?? (
                  <>
                    This will permanently delete <strong>{titleOf(target)}</strong>. This action
                    cannot be undone.
                  </>
                ))}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant='outline' disabled={deleting} onClick={onClose}>
            {blocked ? 'Close' : 'Cancel'}
          </Button>
          {checkFailed && (
            <Button
              variant='outline'
              disabled={checking || deleting}
              onClick={() => {
                void classesQuery.refetch();
                void enrollmentsQuery.refetch();
              }}
            >
              Retry checks
            </Button>
          )}
          <Button
            variant='destructive'
            disabled={checking || checkFailed || Boolean(blocked) || deleting}
            onClick={onDelete}
          >
            {(checking || deleting) && <Spinner />}
            {deleting ? 'Deleting…' : checking ? 'Checking…' : 'Delete'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function OfferingCount({ count }: { count?: OfferingCountState }) {
  if (count?.pending) {
    return (
      <span role='status' aria-label='Loading count'>
        <Skeleton className='h-6 w-12' />
      </span>
    );
  }
  if (count?.value === undefined) {
    return (
      <div className='text-muted-foreground flex items-center gap-1 text-xs'>
        <span>Unavailable</span>
        {count && (
          <Button
            variant='ghost'
            size='sm'
            className='relative z-20 h-7 px-2 text-xs'
            onClick={count.retry}
          >
            Retry
          </Button>
        )}
      </div>
    );
  }
  return (
    <span
      className='font-mono tabular-nums'
      title={count.description}
      aria-label={`${count.value}: ${count.description}`}
    >
      {count.value.toLocaleString()}
    </span>
  );
}

function OfferingRow({
  offering,
  creatorUuid,
  revenueShares,
  revenueSharesPending,
  onRetryRevenueShares,
  counts,
  onDelete,
}: {
  offering: Offering;
  creatorUuid?: string;
  revenueShares?: ProgramRevenueShares;
  revenueSharesPending: boolean;
  onRetryRevenueShares: () => void;
  counts?: OfferingCounts;
  onDelete: () => void;
}) {
  const { item } = offering;
  const title = titleOf(offering);
  const status = item.status.toLowerCase();
  const updated = item.updated_date ? new Date(item.updated_date) : null;
  const thumbnail = toAuthenticatedMediaUrl(offering.item.thumbnail_url);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const description = item.description
    ?.replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  const statusLabel =
    STATUS_OPTIONS.find(([value]) => value === status)?.[1] ?? status.replaceAll('_', ' ');
  const Icon = offering.type === 'courses' ? BookOpen : Layers;

  return (
    <TableRow className={cn(
      'hover:bg-primary/[0.025] relative [&>td]:px-3 [&>td]:py-4 [&>td]:text-sm',
      offering.type === 'programs' && 'bg-success/5 hover:bg-success/10'
    )}>
      <TableCell className='!pl-2'>
        <div className='flex w-full items-center gap-3'>
          <div
            className={cn(
              'relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md',
              offering.type === 'courses'
                ? 'bg-primary/15 text-primary'
                : 'bg-success/15 text-success'
            )}
          >
            {thumbnail && failedImage !== thumbnail ? (
              <Image
                src={thumbnail}
                alt=''
                fill
                unoptimized={!isAuthenticatedMediaUrl(thumbnail)}
                sizes='64px'
                className='object-cover'
                onError={() => setFailedImage(thumbnail)}
              />
            ) : (
              <>
                <div className='absolute -top-4 -right-1 h-24 w-5 rotate-[28deg] bg-current opacity-20' />
                <Icon className='size-5' />
              </>
            )}
          </div>

          {/* flex-1 is important */}
          <div className='w-full min-w-0 flex-1'>
            {/* Stretch the details link across the row; action controls sit above it. */}
            {item.uuid ? (
              <Link
                href={previewHref(offering)}
                className='hover:text-primary focus-visible:after:ring-ring line-clamp-2 block text-sm leading-6 font-semibold after:absolute after:inset-0 after:z-10 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset'
                title={title}
              >
                {title}
              </Link>
            ) : (
              <span className='line-clamp-2 block font-semibold' title={title}>
                {title}
              </span>
            )}

            <p
              className='text-muted-foreground mt-0.5 max-w-100 truncate text-sm'
              title={description || 'No description added yet.'}
            >
              {description || 'No description added yet.'}
            </p>

            {/* <div className='mt-1 flex min-w-0 items-center gap-2'>
              <span
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold',
                  offering.type === 'courses'
                    ? 'bg-muted text-muted-foreground'
                    : 'bg-primary/10 text-primary'
                )}
              >
                <Icon className='size-3' />
                {offering.type === 'courses' ? 'Course' : 'Program'}
              </span>
            </div> */}
          </div>
        </div>
      </TableCell>
      <TableCell>
        <span className='font-medium whitespace-nowrap'>
          {formatCurrency(
            offering.type === 'courses' ? offering.item.minimum_training_fee : offering.item.price
          )}
        </span>
        <span className='text-muted-foreground mt-1 block text-xs whitespace-nowrap'>
          {offering.type === 'courses' ? 'min. per learner, any basis' : 'min. per learner, any basis'}
        </span>
      </TableCell>
      <TableCell>
        {revenueSharesPending ? (
          <span role='status' aria-label='Calculating revenue split'>
            <Skeleton className='h-9 w-28' />
          </span>
        ) : revenueShares ? (
          <div className='space-y-1 text-xs whitespace-nowrap'>
            <p>
              <span className='font-mono tabular-nums'>{revenueShares.instructorShare}%</span>{' '}
              instructor
            </p>
            <p className='text-muted-foreground'>
              <span className='font-mono tabular-nums'>{revenueShares.creatorShare}%</span> creator
            </p>
          </div>
        ) : (
          <div className='text-muted-foreground flex items-center gap-1 text-xs'>
            <span>Unavailable</span>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              className='relative z-20 h-7 px-2 text-xs'
              aria-label={`Retry revenue split for ${title}`}
              onClick={onRetryRevenueShares}
            >
              Retry
            </Button>
          </div>
        )}
      </TableCell>
      <TableCell>
        <OfferingCount count={counts?.trainers} />
      </TableCell>
      <TableCell>
        <OfferingCount count={counts?.students} />
      </TableCell>
      <TableCell>
        <div className='flex flex-col items-start gap-1.5'>
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap',
              status === 'published'
                ? 'bg-success/15 text-success'
                : status === 'in_review'
                  ? 'bg-warning/15 text-warning'
                  : 'bg-muted text-muted-foreground'
            )}
          >
            <span className='size-1.5 rounded-full bg-current' />
            {statusLabel}
          </span>

          {status === "published" &&
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap',
                item.admin_approved === true
                  ? 'bg-success/15 text-success'
                  : item.admin_approved === false
                    ? 'bg-warning/15 text-warning'
                    : 'bg-muted text-muted-foreground'
              )}
            >
              <span className='size-1.5 rounded-full bg-current' />
              {item.admin_approved === true
                ? 'Admin approved'
                : item.admin_approved === false
                  ? 'Pending admin approval'
                  : 'Unavailable'}
            </span>}
        </div>
      </TableCell>
      <TableCell className='text-muted-foreground whitespace-nowrap'>
        {updated && isValid(updated) ? format(updated, 'dd MMM yyyy') : '—'}
      </TableCell>
      <TableCell className='!pr-4'>
        <div className='flex items-center justify-end gap-1'>
          {item.uuid && (
            <>
              <Button
                variant='ghost'
                size='icon'
                className='text-muted-foreground relative z-20 size-8 rounded-md'
                asChild
              >
                <Link href={editHref(offering)} aria-label={`Edit ${title}`}>
                  <Edit className='size-4' />
                </Link>
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant='ghost'
                    size='icon'
                    className='text-muted-foreground relative z-20 size-8 rounded-md'
                    aria-label={`More actions for ${title}`}
                  >
                    <MoreHorizontal className='size-4' />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align='end'>
                  <DropdownMenuItem asChild>
                    <Link href={previewHref(offering)}>
                      <Eye className='size-4' />
                      Preview {offering.type === 'courses' ? 'course' : 'program'}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href={editHref(offering)}>
                      <Edit className='size-4' />
                      Edit
                    </Link>
                  </DropdownMenuItem>
                  {offering.type === 'courses' && (
                    <DuplicateCourseButton
                      courseUuid={item.uuid}
                      courseName={title}
                      creatorUuid={creatorUuid}
                      menuItem
                    />
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className='text-destructive focus:text-destructive'
                    onSelect={onDelete}
                  >
                    <Trash2 className='size-4' />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

function formatCurrency(value?: number | null) {
  if (value == null) return 'Not set';
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: 'KES',
    maximumFractionDigits: 0,
  }).format(value);
}
