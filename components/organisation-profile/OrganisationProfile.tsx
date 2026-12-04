'use client';

import {
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  GraduationCap,
  Layers,
  MapPin,
  Monitor,
  Share2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { ImageWithFallback } from '@/components/data/image-with-fallback';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { dayjs } from '@/lib/date';
import { cellKey, DEFAULT_CURRENCY, offeredMethods, RATE_BASES } from '@/lib/rate-card';
import type { CourseTrainingRateCard } from '@/services/client';
import { stripHtml } from '@/src/features/dashboard/courses/shared/_components/courses-data';
import { toAuthenticatedMediaUrl } from '@/src/lib/media-url';
import { OrganisationProfileSkeleton } from './OrganisationProfileSkeleton';
import {
  PROFILE_PAGE_SIZE,
  useOrganisationProfile,
  useProfileInstructors,
} from './useOrganisationProfile';

function label(value?: string | null) {
  return (
    value
      ?.toLowerCase()
      .replaceAll('_', ' ')
      .replace(/\b\w/g, letter => letter.toUpperCase()) ?? 'Not provided'
  );
}

function Section({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Card>
      <CardHeader className='flex flex-row flex-wrap items-center justify-between gap-3'>
        <CardTitle className='text-lg'>{title}</CardTitle>
        {action}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Pagination({
  page,
  totalPages,
  onChange,
  disabled = false,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  disabled?: boolean;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className='flex items-center justify-center gap-3 pt-4'>
      <Button
        size='sm'
        variant='outline'
        disabled={disabled || page === 0}
        onClick={() => onChange(page - 1)}
        aria-label='Previous page'
      >
        <ChevronLeft className='size-4' />
      </Button>
      <span className='text-muted-foreground text-sm' aria-live='polite'>
        Page {page + 1} of {totalPages}
      </span>
      <Button
        size='sm'
        variant='outline'
        disabled={disabled || page + 1 >= totalPages}
        onClick={() => onChange(page + 1)}
        aria-label='Next page'
      >
        <ChevronRight className='size-4' />
      </Button>
    </div>
  );
}

function Unavailable({ title, retry }: { title: string; retry: () => void }) {
  return (
    <EmptyState
      variant='compact'
      title={title}
      description='This information could not be loaded or is unavailable to your account.'
      action={
        <Button variant='outline' size='sm' onClick={retry}>
          Retry
        </Button>
      }
    />
  );
}

function Rates({ card }: { card?: CourseTrainingRateCard }) {
  const methods = offeredMethods(card);
  if (!methods.length)
    return (
      <p className='text-muted-foreground bg-muted/40 rounded-lg p-3 text-xs'>
        Training rates are not shared with your account.
      </p>
    );
  return (
    <div className='bg-muted/40 overflow-x-auto rounded-lg p-3'>
      <table className='w-full text-left text-xs'>
        <caption className='mb-2 text-left font-semibold'>
          Training rates per learner ({card?.currency || DEFAULT_CURRENCY})
        </caption>
        <thead>
          <tr>
            <th scope='col' className='pb-2'>
              Format
            </th>
            {RATE_BASES.map(basis => (
              <th scope='col' key={basis.value} className='pb-2 text-right'>
                {basis.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {methods.map(method => (
            <tr key={method.prefix} className='border-border border-t'>
              <th scope='row' className='py-1.5 font-normal'>
                {method.label}
              </th>
              {RATE_BASES.map(basis => (
                <td key={basis.value} className='py-1.5 pl-2 text-right tabular-nums'>
                  {card?.[cellKey(method, basis)]?.toLocaleString() ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ShareProfile({ organisationUuid, name }: { organisationUuid: string; name: string }) {
  const [shareUrl, setShareUrl] = useState('');
  const [copied, setCopied] = useState(false);
  return (
    <Dialog
      onOpenChange={open => {
        if (open) {
          setShareUrl(
            `${window.location.origin}/full-shared-profile?organisationUuid=${encodeURIComponent(organisationUuid)}`
          );
          setCopied(false);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant='outline'>
          <Share2 className='size-4' />
          Share profile
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share {name}</DialogTitle>
          <DialogDescription>
            Anyone with this link can open the profile. The platform controls which details their
            account can view.
          </DialogDescription>
        </DialogHeader>
        <Input
          aria-label='Organisation profile link'
          readOnly
          value={shareUrl}
          onFocus={event => event.currentTarget.select()}
        />
        <Button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(shareUrl);
              setCopied(true);
            } catch {
              toast.error('Could not copy the link. Select and copy it from the field above.');
            }
          }}
        >
          {copied ? <Check className='size-4' /> : <Copy className='size-4' />}
          {copied ? 'Copied' : 'Copy link'}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

/** Role-independent, read-only organisation profile. Embed with an organisation UUID. */
export function OrganisationProfile({ organisationUuid }: { organisationUuid: string }) {
  const [tab, setTab] = useState('overview');
  const [coursePage, setCoursePage] = useState(0);
  const [branchPage, setBranchPage] = useState(0);
  const [instructorPage, setInstructorPage] = useState(0);
  const [classPage, setClassPage] = useState(0);
  const [search, setSearch] = useState('');
  const [format, setFormat] = useState('all');
  const deferredSearch = useDeferredValue(search.trim().toLowerCase());
  const {
    profileQuery,
    classesQuery,
    coursesQuery,
    branchesQuery,
    applications,
    classes,
    courses,
    instructorIds,
  } = useOrganisationProfile(organisationUuid, coursePage, branchPage);
  const instructors = useProfileInstructors(instructorIds, instructorPage);
  const organisation = profileQuery?.data;
  const branches = useMemo(
    () =>
      (branchesQuery?.data?.content ?? []).filter(
        branch => branch.organisation_uuid === organisationUuid && branch.active
      ),
    [branchesQuery?.data, organisationUuid]
  );
  const filteredApplications = useMemo(
    () =>
      applications.filter(application => {
        const course = courses.courseMap[application.course_uuid ?? ''];
        const matchesText =
          !deferredSearch ||
          `${course?.name ?? ''} ${stripHtml(course?.description)}`
            .toLowerCase()
            .includes(deferredSearch);
        const matchesFormat =
          format === 'all' ||
          classes.some(
            item => item.course_uuid === application.course_uuid && item.location_type === format
          );
        return matchesText && matchesFormat;
      }),
    [applications, courses.courseMap, deferredSearch, classes, format]
  );
  const formats = useMemo(
    () => Array.from(new Set(classes.map(item => item.location_type))),
    [classes]
  );
  const sessionFormats = useMemo(
    () => Array.from(new Set(classes.map(item => item.session_format))),
    [classes]
  );
  const facilities = useMemo(
    () =>
      Array.from(
        new Set(classes.flatMap(item => (item.location_name ? [item.location_name] : [])))
      ),
    [classes]
  );

  if (profileQuery?.isLoading) return <OrganisationProfileSkeleton />;
  if (!organisationUuid)
    return (
      <EmptyState
        icon={Building2}
        title='No organisation selected'
        description='Open an organisation’s shared profile link to view its details.'
      />
    );
  if (!organisation)
    return (
      <Unavailable
        title='Organisation profile unavailable'
        retry={() => {
          void profileQuery?.refetch();
        }}
      />
    );

  const location = [organisation.location, organisation.country].filter(Boolean).join(', ');
  const coursePages = Math.max(1, coursesQuery?.data?.metadata?.totalPages ?? 1);
  const courseCount = coursesQuery?.data?.metadata?.totalElements;
  const visibleClasses = classes.slice(
    classPage * PROFILE_PAGE_SIZE,
    (classPage + 1) * PROFILE_PAGE_SIZE
  );
  const directions =
    organisation.latitude != null && organisation.longitude != null
      ? `${organisation.latitude},${organisation.longitude}`
      : location;

  const catalogue = (
    <Section title='Course catalogue' action={<Badge variant='outline'>Approved training</Badge>}>
      <div className='mb-5 flex flex-col gap-3 sm:flex-row'>
        <Input
          aria-label='Search courses on this page'
          placeholder='Search courses on this page…'
          value={search}
          onChange={event => setSearch(event.target.value)}
          className='sm:max-w-sm'
        />
        <Select value={format} onValueChange={setFormat}>
          <SelectTrigger className='sm:w-48' aria-label='Filter courses by delivery format'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value='all'>All formats</SelectItem>
            {formats.map(value => (
              <SelectItem key={value} value={value}>
                {label(value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {coursesQuery?.isError ? (
        <Unavailable
          title='Course catalogue unavailable'
          retry={() => {
            void coursesQuery.refetch();
          }}
        />
      ) : coursesQuery?.isLoading || courses.isLoading ? (
        <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-3'>
          {['a', 'b', 'c'].map(key => (
            <Skeleton key={key} className='h-80 w-full' />
          ))}
        </div>
      ) : courses.isError ? (
        <Unavailable
          title='Course details unavailable'
          retry={() => {
            void courses.refetch();
          }}
        />
      ) : !filteredApplications.length ? (
        <EmptyState
          variant='compact'
          icon={BookOpen}
          title={
            applications.length
              ? 'No matching courses on this page'
              : 'No approved courses to display'
          }
          description={
            applications.length
              ? 'Try another search, format or catalogue page.'
              : 'Approved training courses will appear here when available.'
          }
        />
      ) : (
        <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-3'>
          {filteredApplications.map(application => {
            const course = courses.courseMap[application.course_uuid ?? ''];
            const courseClasses = classes.filter(
              item => item.course_uuid === application.course_uuid
            );
            return (
              <Card
                key={application.uuid ?? application.course_uuid}
                className='overflow-hidden py-0'
              >
                <ImageWithFallback
                  src={toAuthenticatedMediaUrl(course?.thumbnail_url ?? course?.banner_url)}
                  alt={course?.name ?? 'Course'}
                  width={560}
                  height={240}
                  sizes='(min-width: 1280px) 25vw, (min-width: 640px) 50vw, 100vw'
                  className='h-36 w-full object-cover'
                  fallback={
                    <div className='from-primary/20 to-primary/5 flex h-36 items-center justify-center bg-gradient-to-br'>
                      <BookOpen className='text-primary size-10' />
                    </div>
                  }
                />
                <CardContent className='space-y-3 p-4 pt-0'>
                  <div>
                    <h3 className='font-semibold'>
                      {course?.name || 'Course details unavailable'}
                    </h3>
                    <p className='text-muted-foreground mt-1 line-clamp-3 text-sm'>
                      {stripHtml(course?.description) || 'No description provided.'}
                    </p>
                  </div>
                  {course?.category_names?.length ? (
                    <div className='flex flex-wrap gap-1'>
                      {course.category_names.map(category => (
                        <Badge key={category} variant='secondary'>
                          {category}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                  <p className='text-muted-foreground flex items-center gap-2 text-xs'>
                    <CalendarDays className='size-4' />
                    {courseClasses.length
                      ? `${courseClasses.length} public ${courseClasses.length === 1 ? 'class' : 'classes'}`
                      : 'No public classes listed'}
                  </p>
                  <Rates card={application.rate_card} />
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      <Pagination
        page={coursePage}
        totalPages={coursePages}
        onChange={setCoursePage}
        disabled={coursesQuery?.isFetching}
      />
    </Section>
  );

  const instructorSection = (
    <Section title='Instructors'>
      {classesQuery?.isError ? (
        <Unavailable
          title='Instructor assignments unavailable'
          retry={() => {
            void classesQuery.refetch();
          }}
        />
      ) : classesQuery?.isLoading || instructors.isLoading ? (
        <Skeleton className='h-36 w-full' />
      ) : instructors.isError ? (
        <Unavailable
          title='Instructor profiles unavailable'
          retry={() => {
            void instructors.refetch();
          }}
        />
      ) : !instructorIds.length ? (
        <EmptyState
          variant='compact'
          icon={Users}
          title='No public instructors listed'
          description='Instructors appear when assigned to an active public class.'
        />
      ) : (
        <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-3'>
          {instructors.visibleIds.map(id => {
            const instructor = instructors.instructorMap[id];
            return (
              <div key={id} className='rounded-xl border p-4'>
                <div className='flex items-center gap-3'>
                  <Avatar className='size-12'>
                    <AvatarFallback className='bg-primary/10 text-primary'>
                      {instructor?.full_name
                        ?.split(/\s+/)
                        .slice(0, 2)
                        .map(part => part[0])
                        .join('') || <GraduationCap className='size-5' />}
                    </AvatarFallback>
                  </Avatar>
                  <div className='min-w-0'>
                    <h3 className='font-semibold break-words'>
                      {instructor?.full_name || 'Instructor profile unavailable'}
                    </h3>
                    {instructor?.admin_verified && (
                      <Badge variant='secondary'>
                        <ShieldCheck className='mr-1 size-3' />
                        Verified
                      </Badge>
                    )}
                  </div>
                </div>
                <p className='mt-3 text-sm'>
                  {instructor?.professional_headline || 'Assigned instructor'}
                </p>
                <p className='text-muted-foreground mt-2 line-clamp-4 text-sm'>
                  {stripHtml(instructor?.bio) || 'No biography provided.'}
                </p>
              </div>
            );
          })}
        </div>
      )}
      <Pagination
        page={instructorPage}
        totalPages={Math.ceil(instructorIds.length / PROFILE_PAGE_SIZE)}
        onChange={setInstructorPage}
        disabled={instructors.isLoading}
      />
    </Section>
  );

  const facilitiesSection = (
    <Section title='Facilities & locations'>
      {facilities.length > 0 && (
        <div className='mb-5 space-y-2'>
          <h3 className='text-sm font-medium'>Public class locations</h3>
          {facilities.map(name => (
            <p key={name} className='text-muted-foreground flex items-center gap-2 text-sm'>
              <Check className='text-success size-4 shrink-0' />
              {name}
            </p>
          ))}
        </div>
      )}
      {branchesQuery?.isLoading ? (
        <Skeleton className='h-32 w-full' />
      ) : branchesQuery?.isError ? (
        <Unavailable
          title='Branch details unavailable'
          retry={() => {
            void branchesQuery.refetch();
          }}
        />
      ) : !branches.length ? (
        <EmptyState variant='compact' icon={Building2} title='No active branches on this page' />
      ) : (
        <div className='grid gap-4 sm:grid-cols-2'>
          {branches.map(branch => (
            <div key={branch.uuid} className='space-y-2 rounded-xl border p-4'>
              <h3 className='flex items-center gap-2 font-semibold'>
                <Building2 className='text-primary size-4' />
                {branch.branch_name}
              </h3>
              {branch.address && <p className='text-muted-foreground text-sm'>{branch.address}</p>}
              <dl className='space-y-2 text-sm'>
                <div>
                  <dt className='text-muted-foreground text-xs'>Branch contact</dt>
                  <dd>{branch.poc_name}</dd>
                </div>
                {branch.poc_telephone && (
                  <div>
                    <dt className='text-muted-foreground text-xs'>Telephone</dt>
                    <dd>
                      <a
                        className='text-primary break-all hover:underline'
                        href={`tel:${branch.poc_telephone}`}
                      >
                        {branch.poc_telephone}
                      </a>
                    </dd>
                  </div>
                )}
                {branch.poc_email && (
                  <div>
                    <dt className='text-muted-foreground text-xs'>Email</dt>
                    <dd>
                      <a
                        className='text-primary break-all hover:underline'
                        href={`mailto:${branch.poc_email}`}
                      >
                        {branch.poc_email}
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          ))}
        </div>
      )}
      <Pagination
        page={branchPage}
        totalPages={branchesQuery?.data?.metadata?.totalPages ?? 1}
        onChange={setBranchPage}
        disabled={branchesQuery?.isFetching}
      />
    </Section>
  );

  return (
    <article className='text-foreground space-y-6'>
      <header className='border-primary/15 from-primary/15 via-primary/5 to-card relative overflow-hidden rounded-2xl border bg-gradient-to-r p-6 sm:p-8'>
        <Building2
          aria-hidden
          className='text-primary/5 pointer-events-none absolute -right-8 -bottom-12 size-80 -rotate-12'
        />
        <div className='relative flex flex-col gap-6 md:flex-row md:items-center'>
          <div className='border-primary/15 bg-card text-primary flex size-28 shrink-0 items-center justify-center rounded-2xl border text-3xl font-bold shadow-sm sm:size-36'>
            {organisation.name
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 3)
              .map(part => part[0])
              .join('')
              .toUpperCase()}
          </div>
          <div className='min-w-0 flex-1 space-y-3'>
            <div className='flex flex-wrap items-center gap-3'>
              <h1 className='text-2xl font-bold tracking-tight break-words sm:text-3xl'>
                {organisation.name}
              </h1>
              {organisation.admin_verified && (
                <Badge variant='outline' className='border-success/30 bg-success/10 text-success'>
                  <ShieldCheck className='mr-1 size-4' />
                  Verified organisation
                </Badge>
              )}
            </div>
            <div className='text-muted-foreground flex flex-wrap gap-x-5 gap-y-2 text-sm'>
              {location && (
                <span className='flex items-center gap-1.5'>
                  <MapPin className='size-4 shrink-0' />
                  {location}
                </span>
              )}
              {organisation.organisation_type && (
                <span className='flex items-center gap-1.5'>
                  <Building2 className='size-4' />
                  {label(organisation.organisation_type)}
                </span>
              )}
            </div>
            <p className='text-muted-foreground line-clamp-2 max-w-3xl text-sm leading-relaxed'>
              {stripHtml(organisation.description) ||
                'Organisation profile and training opportunities.'}
            </p>
          </div>
          <div className='self-start md:self-center'>
            <ShareProfile organisationUuid={organisationUuid} name={organisation.name} />
          </div>
        </div>
      </header>
      <Tabs value={tab} onValueChange={setTab} className='gap-6'>
        <div className='overflow-x-auto border-b'>
          <TabsList className='h-auto justify-start gap-2 rounded-none bg-transparent p-0 pb-2'>
            {[
              { value: 'overview', name: 'Overview', icon: Building2 },
              { value: 'courses', name: 'Courses', icon: GraduationCap },
              { value: 'classes', name: 'Classes & schedule', icon: CalendarDays },
              { value: 'instructors', name: 'Instructors', icon: Users },
              { value: 'facilities', name: 'Facilities', icon: Layers },
            ].map(item => (
              <TabsTrigger
                key={item.value}
                value={item.value}
                className='data-[state=active]:bg-primary/10 data-[state=active]:text-primary gap-2 px-4 py-3'
              >
                <item.icon className='size-4' />
                {item.name}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <div className='grid items-start gap-6 lg:grid-cols-[270px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)]'>
          <aside className='space-y-5'>
            <Section title='At a glance'>
              <div className='grid grid-cols-3 gap-2'>
                {[
                  {
                    title: 'Courses',
                    value: coursesQuery?.isError || courseCount == null ? '—' : String(courseCount),
                    icon: GraduationCap,
                  },
                  {
                    title: 'Instructors',
                    value:
                      classesQuery?.isError || classesQuery?.isLoading ? '—' : instructorIds.length,
                    icon: Users,
                  },
                  {
                    title: 'Public classes',
                    value: classesQuery?.isError || classesQuery?.isLoading ? '—' : classes.length,
                    icon: CalendarDays,
                  },
                ].map(item => (
                  <div
                    key={item.title}
                    className='bg-primary/5 flex flex-col items-center gap-1 rounded-lg px-1 py-3 text-center'
                  >
                    <item.icon className='text-primary mb-1 size-5' />
                    <span className='font-bold tabular-nums'>{item.value}</span>
                    <span className='text-muted-foreground text-[10px]'>{item.title}</span>
                  </div>
                ))}
              </div>
              <dl className='mt-5 space-y-4 text-sm'>
                <div>
                  <dt className='text-muted-foreground text-xs'>Location</dt>
                  <dd className='mt-1'>{location || 'Not provided'}</dd>
                  {directions && (
                    <dd className='mt-1'>
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(directions)}`}
                        target='_blank'
                        rel='noopener noreferrer'
                        className='text-primary text-xs hover:underline'
                      >
                        Get directions ↗
                      </a>
                    </dd>
                  )}
                </div>
                <div>
                  <dt className='text-muted-foreground text-xs'>Organisation type</dt>
                  <dd className='mt-1'>{label(organisation.organisation_type)}</dd>
                </div>
                <div>
                  <dt className='text-muted-foreground text-xs'>Registration / licence</dt>
                  <dd className='mt-1 break-words'>{organisation.licence_no || 'Not provided'}</dd>
                </div>
                <div>
                  <dt className='text-muted-foreground text-xs'>Status</dt>
                  <dd className='mt-1'>
                    <Badge variant={organisation.active ? 'secondary' : 'outline'}>
                      {organisation.active ? 'Active' : 'Inactive'}
                    </Badge>
                  </dd>
                </div>
              </dl>
            </Section>
            <Card className={organisation.admin_verified ? 'border-success/20 bg-success/5' : ''}>
              <CardContent className='flex gap-3 p-5'>
                <ShieldCheck className='text-primary size-8 shrink-0' />
                <div>
                  <h2 className='font-semibold'>
                    {organisation.admin_verified ? 'Verified organisation' : 'Not verified'}
                  </h2>
                  <p className='text-muted-foreground mt-1 text-xs leading-relaxed'>
                    {organisation.admin_verified
                      ? 'This organisation has been verified by the platform.'
                      : 'This organisation has not yet been verified by the platform.'}
                  </p>
                </div>
              </CardContent>
            </Card>
          </aside>
          <div className='min-w-0'>
            <TabsContent value='overview' className='space-y-6'>
              <Section title={`About ${organisation.name}`}>
                <p className='text-muted-foreground text-sm leading-relaxed whitespace-pre-line'>
                  {stripHtml(organisation.description) || 'No description has been provided.'}
                </p>
                {organisation.capabilities?.length ? (
                  <div className='mt-4 flex flex-wrap gap-2'>
                    {organisation.capabilities.map(value => (
                      <Badge key={value} variant='secondary'>
                        {label(value)}
                      </Badge>
                    ))}
                  </div>
                ) : null}
                <div className='mt-6 grid gap-4 sm:grid-cols-3'>
                  <div className='rounded-xl border p-4'>
                    <Building2 className='text-primary mb-2 size-5' />
                    <h3 className='text-sm font-semibold'>Facilities</h3>
                    <p className='text-muted-foreground mt-1 text-xs'>
                      {facilities.slice(0, 3).join(' · ') ||
                        'Explore training branches and locations.'}
                    </p>
                    <Button
                      variant='link'
                      className='h-auto px-0 pt-3 text-xs'
                      onClick={() => setTab('facilities')}
                    >
                      View facilities →
                    </Button>
                  </div>
                  <div className='rounded-xl border p-4'>
                    <Users className='text-primary mb-2 size-5' />
                    <h3 className='text-sm font-semibold'>Instructors</h3>
                    <p className='text-muted-foreground mt-1 text-xs'>
                      Meet the instructors assigned to public classes.
                    </p>
                    <Button
                      variant='link'
                      className='h-auto px-0 pt-3 text-xs'
                      onClick={() => setTab('instructors')}
                    >
                      View instructors →
                    </Button>
                  </div>
                  <div className='rounded-xl border p-4'>
                    <Monitor className='text-primary mb-2 size-5' />
                    <h3 className='text-sm font-semibold'>Class formats</h3>
                    <div className='mt-2 flex flex-wrap gap-1'>
                      {[...sessionFormats, ...formats].map(value => (
                        <Badge key={value} variant='outline'>
                          {value === 'INDIVIDUAL' ? 'Private (1-to-1)' : label(value)}
                        </Badge>
                      ))}
                    </div>
                    {!classes.length && (
                      <p className='text-muted-foreground mt-1 text-xs'>
                        No public class formats listed.
                      </p>
                    )}
                  </div>
                </div>
              </Section>
              {catalogue}
            </TabsContent>
            <TabsContent value='courses'>{catalogue}</TabsContent>
            <TabsContent value='instructors'>{instructorSection}</TabsContent>
            <TabsContent value='facilities'>{facilitiesSection}</TabsContent>
            <TabsContent value='classes'>
              <Section title='Public classes & schedule'>
                <p className='text-muted-foreground mb-5 text-sm'>
                  Active public classes and their default session times. These times describe the
                  class template; they do not confirm a bookable session. Times are shown in UTC.
                </p>
                {classesQuery?.isLoading ? (
                  <Skeleton className='h-48 w-full' />
                ) : classesQuery?.isError ? (
                  <Unavailable
                    title='Public classes unavailable'
                    retry={() => {
                      void classesQuery.refetch();
                    }}
                  />
                ) : !classes.length ? (
                  <EmptyState
                    variant='compact'
                    icon={CalendarDays}
                    title='No active public classes'
                    description='Published public classes will appear here when available.'
                  />
                ) : (
                  <div className='grid gap-4 sm:grid-cols-2'>
                    {visibleClasses.map(item => (
                      <div key={item.uuid} className='space-y-3 rounded-xl border p-4'>
                        <h3 className='font-semibold'>{item.title}</h3>
                        <p className='text-muted-foreground line-clamp-3 text-sm'>
                          {stripHtml(item.description)}
                        </p>
                        <div className='flex flex-wrap gap-2'>
                          <Badge variant='secondary'>
                            {item.session_format === 'INDIVIDUAL'
                              ? 'Private (1-to-1)'
                              : label(item.session_format)}
                          </Badge>
                          <Badge variant='outline'>{label(item.location_type)}</Badge>
                        </div>
                        <p className='text-muted-foreground flex items-center gap-2 text-xs'>
                          <Clock className='size-4' />
                          {dayjs(item.default_start_time).utc().format('DD MMM YYYY, HH:mm')} –{' '}
                          {dayjs(item.default_end_time).utc().format('DD MMM YYYY, HH:mm')} UTC
                        </p>
                        {item.duration_formatted && (
                          <p className='text-muted-foreground text-xs'>
                            Duration: {item.duration_formatted}
                          </p>
                        )}
                        {item.location_name && (
                          <p className='text-muted-foreground flex items-center gap-2 text-xs'>
                            <MapPin className='size-4 shrink-0' />
                            {item.location_name}
                          </p>
                        )}
                        {item.capacity_info && (
                          <p className='text-muted-foreground text-xs'>{item.capacity_info}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                <Pagination
                  page={classPage}
                  totalPages={Math.ceil(classes.length / PROFILE_PAGE_SIZE)}
                  onChange={setClassPage}
                />
              </Section>
            </TabsContent>
          </div>
        </div>
      </Tabs>
    </article>
  );
}
