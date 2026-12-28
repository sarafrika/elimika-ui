// @ts-nocheck -- pre-existing @hey-api generated-client type drift (see memory: elimika-ui-typecheck)
'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, Plus, XIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  type Dispatch,
  forwardRef,
  type ReactNode,
  type RefObject,
  type SetStateAction,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { SectionError } from '@/components/data/async-section';
import { SimpleEditor } from '@/components/tiptap-templates/simple/simple-editor-lazy';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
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
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import Spinner from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { CourseDesignSummary } from './course-design-summary';

const COURSE_TYPE_OPTIONS = [
  { value: 'SHORT_COURSE', label: 'Short course' },
  { value: 'ACADEMIC', label: 'Academic' },
  { value: 'VOCATIONAL', label: 'Vocational' },
  { value: 'PROFESSIONAL_DEVELOPMENT', label: 'Professional development' },
] as const;

const VISIBILITY_OPTIONS = [
  { value: 'PRIVATE', label: 'Private' },
  { value: 'UNLISTED', label: 'Unlisted' },
  { value: 'PUBLIC', label: 'Public' },
] as const;

import { useOptionalCourseCreator } from '@/context/course-creator-context';
import { useInstructor } from '@/context/instructor-context';
import { useDifficultyLevels } from '@/hooks/use-difficultyLevels';
import { type CourseSetupDrafts, type CourseSetupSectionRef, getCreatedCourse } from '@/lib/course-setup';
import { getErrorMessage, getFieldErrorMessage } from '@/lib/error-utils';
import { createCategory } from '@/services/client';
import {
  createCourseMutation,
  getAllCategoriesOptions,
  getAllCategoriesQueryKey,
  getCourseByUuidQueryKey,
  searchCoursesQueryKey,
  updateCourseMutation as updateCourseMutationOptions,
} from '@/services/client/@tanstack/react-query.gen';
import type { Course } from '@/services/client/types.gen';
import {
  type CourseRequirementRecord,
  courseEducationRequirementsOptions,
} from '@/services/course-education-requirements';
import { allCourseTrainingRequirementsOptions } from '@/services/course-training-requirements';
import { CourseOutcomesEditor } from '@/src/features/course-outcomes/course-outcomes-editor';
import { CoursePrerequisitesEditor } from '@/src/features/course-prerequisites/course-prerequisites-editor';
import { useOptionalStepper } from '../course-management/create-course/stepper';
import {
  type CourseCreationFormValues,
  courseCreationSchema,
  emptyRequirement,
} from './course-creation-types';
import {
  createEmptyDraftsByProvider,
  type DraftsByProvider,
  type Provider,
  TrainingRequirementsSection,
} from './training-requirement-section';

type CategoryItem = { uuid?: string; name?: string; parent_uuid?: string | null };
type FormSectionProps = {
  title: string;
  description: string;
  children: ReactNode;
};

export const FormSection = ({ title, description, children }: FormSectionProps) => (
  <section className='space-y-2'>
    {/* Section heading */}
    <div className='space-y-1'>
      <h3 className='text-foreground text-sm font-semibold'>{title}</h3>
      {/*  {description && (
        <p className="text-sm leading-5 text-muted-foreground">
          {description}
        </p>
      )} */}
    </div>

    {/* Form fields */}
    <div className='grid w-full gap-4'>{children}</div>
  </section>
);

/** Which part of the form a builder step shows; 'all' is the whole form on one page. */
export type CourseFormSection = 'all' | 'details' | 'outcomes' | 'competencies';

type CourseFormProps = {
  showSubmitButton?: boolean;
  section?: CourseFormSection;
  initialValues?: Partial<CourseCreationFormValues>;
  detailsDraftRef?: RefObject<CourseCreationFormValues | undefined>;
  setupDraftRef?: RefObject<CourseSetupDrafts>;
  isLive?: boolean;
  editingCourseId?: string;
  courseId?: string;
  requirementDrafts?: DraftsByProvider;
  setRequirementDrafts?: Dispatch<SetStateAction<DraftsByProvider>>;
  activeRequirementProvider?: Provider | null;
  setActiveRequirementProvider?: Dispatch<SetStateAction<Provider | null>>;
  successResponse?: (data: Course) => void;
  postCreateRedirectHref?: string | null;
  onSaveSuccess?: () => void;
};

export type CourseFormRef = {
  submit: () => void;
};

// ── Saving overlay ────────────────────────────────────────────────────────────
type SaveStage =
  | 'course'
  | 'outcomes'
  | 'requirements'
  | 'prerequisites'
  | 'skills'
  | 'redirecting'
  | null;

function SavingOverlay({ stage, isUpdate }: { stage: SaveStage; isUpdate: boolean }) {
  if (!stage) return null;

  const steps: { key: SaveStage; label: string }[] = [
    { key: 'course', label: isUpdate ? 'Saving your course…' : 'Creating your course…' },
    { key: 'outcomes', label: 'Saving learning outcomes…' },
    { key: 'requirements', label: 'Saving training requirements…' },
    { key: 'prerequisites', label: 'Saving prerequisite courses…' },
    { key: 'skills', label: 'Saving skill tags…' },
    { key: 'redirecting', label: 'Almost there! Opening your course…' },
  ];

  const currentIndex = steps.findIndex(s => s.key === stage);

  return (
    <div
      className='bg-background/80 fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm'
      role='status'
      aria-live='polite'
      aria-label='Saving course setup'
    >
      <div className='bg-card border-border flex w-full max-w-sm flex-col items-center gap-6 rounded-2xl border p-8 shadow-2xl'>
        <div className='relative flex h-16 w-16 items-center justify-center'>
          <div className='border-primary absolute inset-0 animate-spin rounded-full border-2 border-t-transparent' />
          <Loader2 className='text-primary h-7 w-7 animate-spin' />
        </div>

        <div className='w-full space-y-3'>
          {steps.map((step, i) => {
            const isDone = i < currentIndex;
            const isActive = i === currentIndex;
            return (
              <div
                key={step.key}
                className={`flex items-center gap-3 transition-opacity duration-300 ${isActive ? 'opacity-100' : isDone ? 'opacity-60' : 'opacity-25'
                  }`}
              >
                {isDone ? (
                  <CheckCircle2 className='text-success h-4 w-4 shrink-0' />
                ) : isActive ? (
                  <Loader2 className='text-primary h-4 w-4 shrink-0 animate-spin' />
                ) : (
                  <div className='border-muted-foreground h-4 w-4 shrink-0 rounded-full border-2' />
                )}
                <span
                  className={`text-sm ${isActive ? 'text-foreground font-medium' : 'text-muted-foreground'}`}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── Requirement form ──────────────────────────────────────────────────────────
// Tracks whether we're adding a new req or editing an existing one.
type RequirementFormMode = 'add' | 'edit';

// ─────────────────────────────────────────────────────────────────────────────

export const CourseCreationForm = forwardRef<CourseFormRef, CourseFormProps>(
  function CourseCreationForm(
    {
      showSubmitButton,
      section = 'all',
      initialValues,
      detailsDraftRef,
      setupDraftRef,
      isLive = false,
      editingCourseId,
      courseId,
      requirementDrafts,
      setRequirementDrafts,
      activeRequirementProvider,
      setActiveRequirementProvider,
      successResponse,
      postCreateRedirectHref = '/dashboard/course-creator/course-management/create-course',
      onSaveSuccess,
    },
    ref
  ) {
    const qc = useQueryClient();
    const router = useRouter();
    const dialogCloseRef = useRef<HTMLButtonElement>(null);

    const [saveStage, setSaveStage] = useState<SaveStage>(null);
    const [createdCourseId, setCreatedCourseId] = useState<string>();
    const targetCourseUuid = editingCourseId || courseId || createdCourseId;
    const requirementsSaveRef = useRef<CourseSetupSectionRef>(null);
    const prerequisitesSaveRef = useRef<CourseSetupSectionRef>(null);
    const skillsSaveRef = useRef<CourseSetupSectionRef>(null);
    const outcomesSaveRef = useRef<CourseSetupSectionRef>(null);
    const savingRef = useRef(false);

    // Controls whether the inline requirement form is visible
    const [showRequirementForm, setShowRequirementForm] = useState(false);
    // null = adding new; string uuid = editing that requirement
    const [editingRequirementId, setEditingRequirementId] = useState<string | null>(null);
    const requirementMode: RequirementFormMode = editingRequirementId ? 'edit' : 'add';

    const [existingRequirements, setExistingRequirements] = useState<CourseRequirementRecord[]>(
      []
    );
    const [localRequirementDrafts, setLocalRequirementDrafts] = useState(createEmptyDraftsByProvider);
    const [localActiveProvider, setLocalActiveProvider] = useState<Provider | null>(null);
    const controlledRequirementDrafts = requirementDrafts ?? localRequirementDrafts;
    const controlledSetRequirementDrafts = setRequirementDrafts ?? setLocalRequirementDrafts;
    const controlledActiveRequirementProvider = setActiveRequirementProvider
      ? activeRequirementProvider ?? null : localActiveProvider;
    const controlledSetActiveRequirementProvider =
      setActiveRequirementProvider ?? setLocalActiveProvider;

    const form = useForm<CourseCreationFormValues>({
      resolver: zodResolver(courseCreationSchema),
      defaultValues: {
        name: '',
        course_code: '',
        description: '',
        is_free: false,
        objectives: '',
        categories: [],
        class_limit: 1,
        prerequisites: '',
        prerequisite_type: 'NONE',
        age_lower_limit: 1,
        age_upper_limit: 1,
        thumbnail_url: '',
        banner_url: '',
        intro_video_url: '',
        duration_hours: 0,
        duration_minutes: 1,
        minimum_training_fee: 0,
        creator_share_percentage: 50,
        instructor_share_percentage: 50,
        revenue_share_notes: '',
        target_audience: '',
        instructor_requirements: '',
        certification: '',
        governing_body: '',
        licensing_terms: '',
        language: '',
        learning_rules: {
          completion_rules_enabled: false,
          drip_schedule_enabled: false,
          prerequisites_required: false,
        },
        training_requirement: emptyRequirement,
        ...initialValues,
        ...detailsDraftRef?.current,
        status: initialValues?.status ?? detailsDraftRef?.current?.status ?? 'draft',
      },
      mode: 'onChange',
    });

    const { watch, getValues } = form;
    useEffect(() => {
      if (!detailsDraftRef) return;

      // The callback subscription keeps the page draft current without render-time watching.
      detailsDraftRef.current = getValues();
      const subscription = watch(() => {
        detailsDraftRef.current = getValues();
      });
      return () => subscription.unsubscribe();
    }, [detailsDraftRef, getValues, watch]);

    useEffect(() => {
      if (initialValues && Object.keys(initialValues).length > 0) {
        form.reset(
          {
            ...form.getValues(),
            ...initialValues,
            ...detailsDraftRef?.current,
            status: initialValues.status ?? detailsDraftRef?.current?.status ?? 'draft',
          },
          { keepDirtyValues: true }
        );
      }
    }, [initialValues, form, detailsDraftRef]);

    const selectCategories = (parentUuid: string, subjectUuid?: string) => {
      form.setValue(
        'categories',
        parentUuid ? [parentUuid, ...(subjectUuid ? [subjectUuid] : [])] : [],
        { shouldDirty: true, shouldValidate: true }
      );
    };

    const removeCategory = (index: number) => {
      const selected = form.getValues('categories');
      selectCategories(index === 0 ? '' : selected[0]);
    };

    const { data: trainingRequirements } = useQuery({
      ...allCourseTrainingRequirementsOptions(targetCourseUuid),
      enabled: Boolean(targetCourseUuid),
    });

    const {
      data: educationRequirements,
      error: educationRequirementsError,
      refetch: refetchEducationRequirements,
    } = useQuery({
      ...courseEducationRequirementsOptions(targetCourseUuid),
      enabled: Boolean(targetCourseUuid),
    });

    useEffect(() => {
      if (!targetCourseUuid || !trainingRequirements || !educationRequirements) return;
      const loadedRequirements = [
        ...(trainingRequirements?.data?.content ?? []),
        ...(educationRequirements ?? []),
      ];
      setExistingRequirements(previous => {
        const loadedIds = new Set(loadedRequirements.map(requirement => requirement.uuid));
        // The education API can briefly return stale/empty data after a save. Keep locally
        // confirmed education rows until that endpoint includes them in its refreshed result.
        const recentlySavedEducation = previous.filter(
          requirement =>
            requirement.requirement_type === 'education' &&
            requirement.course_uuid === targetCourseUuid &&
            requirement.uuid &&
            !loadedIds.has(requirement.uuid)
        );
        return [...loadedRequirements, ...recentlySavedEducation];
      });
    }, [targetCourseUuid, trainingRequirements, educationRequirements, setExistingRequirements]);

    const queryClient = useQueryClient();
    const instructor = useInstructor();
    const courseCreatorContext = useOptionalCourseCreator();
    const courseCreatorProfile = courseCreatorContext?.profile;

    const authorName = courseCreatorProfile?.full_name ?? instructor?.full_name ?? '';
    const authorUuid = courseCreatorProfile?.uuid ?? instructor?.uuid ?? '';
    const stepper = useOptionalStepper();
    const setActiveStep = stepper?.setActiveStep ?? (() => undefined);
    const {
      difficultyLevels,
      isLoading: difficultyIsLoading,
      error: difficultyError,
      refetch: refetchDifficulty,
    } = useDifficultyLevels();

    const { data: categories } = useQuery(
      getAllCategoriesOptions({ query: { pageable: { page: 0, size: 100 } } })
    );

    const categoriesSelected = useWatch({ control: form.control, name: 'categories' }) ?? [];
    const primaryCategory = categories?.data?.content?.find(
      (cat: CategoryItem) => cat.uuid === categoriesSelected[0]
    );
    const selectedParentCategoryUuid = primaryCategory?.parent_uuid ?? categoriesSelected[0] ?? '';
    const selectedSubjectUuid = primaryCategory?.parent_uuid
      ? categoriesSelected[0]
      : categoriesSelected[1] ?? '';
    const [newSubjectParentUuid, setNewSubjectParentUuid] = useState('');
    const [categoryInput, setCategoryInput] = useState('');

    const rootCategories = useMemo(
      () =>
        ((categories?.data?.content as CategoryItem[] | undefined) ?? []).filter(
          (cat: CategoryItem) => !cat.parent_uuid
        ),
      [categories?.data?.content]
    );

    const subjectOptions = useMemo(() => {
      if (!selectedParentCategoryUuid) return [];
      const children = ((categories?.data?.content as CategoryItem[] | undefined) ?? []).filter(
        cat => cat.parent_uuid === selectedParentCategoryUuid
      );
      return children;
    }, [categories?.data?.content, selectedParentCategoryUuid]);

    const { mutate: createCategoryMutation, isPending: createCategoryPending } = useMutation({
      mutationFn: ({ body }: { body: { name: string; parent_uuid?: string | null } }) =>
        createCategory({ body, throwOnError: true }),
      onError: error => toast.error(getErrorMessage(error, 'Failed to add category.')),
      onSuccess: ({ data, error }, variables) => {
        if (error || data?.error || data?.success === false) {
          const message = getErrorMessage(error ?? data, 'Failed to add category.');
          if (message.toLowerCase().includes('duplicate key')) {
            toast.error('Category already exists');
          } else {
            toast.error(message);
          }
          return;
        }
        const createdUuid = data?.data?.uuid;
        if (!createdUuid) {
          toast.error('The category response did not include a category ID. Please try again.');
          return;
        }

        if (variables.body.parent_uuid) {
          selectCategories(variables.body.parent_uuid, createdUuid);
        }

        toast.success(data?.message || 'Category added successfully');
        dialogCloseRef.current?.click();
        queryClient.invalidateQueries({
          queryKey: getAllCategoriesQueryKey({ query: { pageable: {} } }),
        });
        setCategoryInput('');
      },
    });

    const { mutate: createCourse, isPending: createCourseIsPending } =
      useMutation(createCourseMutation());

    const { mutate: updateCourseMutation, isPending: updateCourseIsPending } = useMutation(updateCourseMutationOptions());

    const [deletingId, setDeletingId] = useState<string | null>(null);

    const creatorShare =
      useWatch({ control: form.control, name: 'creator_share_percentage' }) ?? [];
    const instructorShare =
      useWatch({ control: form.control, name: 'instructor_share_percentage' }) ?? [];

    useEffect(() => {
      if (typeof instructorShare === 'number' && instructorShare >= 0 && instructorShare <= 100) {
        const calculated = 100 - instructorShare;
        if (form.getValues('creator_share_percentage') !== calculated) {
          form.setValue('creator_share_percentage', calculated, {
            shouldValidate: true,
            shouldDirty: true,
          });
        }
      }
    }, [instructorShare, form]);

    useEffect(() => {
      if (typeof creatorShare === 'number' && creatorShare >= 0 && creatorShare <= 100) {
        const calculated = 100 - creatorShare;
        if (form.getValues('instructor_share_percentage') !== calculated) {
          form.setValue('instructor_share_percentage', calculated, {
            shouldValidate: true,
            shouldDirty: true,
          });
        }
      }
    }, [creatorShare, form]);

    const savePendingSections = async (uuid: string) => {
      const failures: string[] = [];
      for (const section of [
        { stage: 'outcomes', ref: outcomesSaveRef },
        { stage: 'requirements', ref: requirementsSaveRef },
        { stage: 'prerequisites', ref: prerequisitesSaveRef },
        { stage: 'skills', ref: skillsSaveRef },
      ] as const) {
        setSaveStage(section.stage);
        try {
          await section.ref.current?.savePending(uuid);
        } catch (error) {
          failures.push(getErrorMessage(error, `Could not save ${section.stage}.`));
        }
      }
      if (failures.length) throw new Error(failures.join(' '));
    };

    const finishSaving = () => {
      savingRef.current = false;
      setSaveStage(null);
    };

    const showCourseError = (error: unknown, fallback: string) => {
      for (const field of Object.keys(form.getValues())) {
        const message = getFieldErrorMessage(error, field);
        if (message) form.setError(field, { type: 'server', message });
      }
      toast.error(getErrorMessage(error, fallback));
    };

    const onSubmit = (data: CourseCreationFormValues) => {
      if (savingRef.current) return;
      const resolvedCourseCreatorUuid = authorUuid;

      if (!resolvedCourseCreatorUuid) {
        toast.error('Course creator profile is missing.');
        return;
      }

      const totalShare =
        Number(data?.creator_share_percentage || 0) +
        Number(data?.instructor_share_percentage || 0);

      if (Math.abs(totalShare - 100) > 0.01) {
        toast.error('Creator and instructor shares must add up to 100%.');
        return;
      }

      const outcomesProblem = outcomesSaveRef.current?.validate?.();
      if (outcomesProblem) {
        toast.error(outcomesProblem);
        return;
      }

      // ── EDIT ──────────────────────────────────────────────────────────────
      if (targetCourseUuid) {
        const editBody = {
          total_duration_display: '',
          created_by: authorName,
          updated_by: authorName,
          course_creator_uuid: resolvedCourseCreatorUuid,
          name: data?.name,
          course_code: data.course_code?.trim().toUpperCase() || null,
          description: data?.description,
          objectives: data?.objectives,
          thumbnail_url: data?.thumbnail_url,
          banner_url: data?.banner_url,
          intro_video_url: data?.intro_video_url,
          category_uuids: data?.categories,
          difficulty_uuid: data?.difficulty,
          prerequisites: "",
          prerequisite_type: data.prerequisite_type,
          duration_hours: 0,
          status: data.status,
          duration_minutes: 0,
          class_limit: data?.class_limit,
          minimum_training_fee: data?.minimum_training_fee,
          creator_share_percentage: data?.creator_share_percentage,
          instructor_share_percentage: data?.instructor_share_percentage,
          revenue_share_notes: data?.revenue_share_notes,
          is_free: data?.is_free,
          age_lower_limit: data?.age_lower_limit,
          age_upper_limit: data?.age_upper_limit,
          course_type: data.course_type,
          target_audience: data.target_audience ?? '',
          instructor_requirements: data.instructor_requirements ?? '',
          certification: data.certification ?? '',
          governing_body: data.governing_body ?? '',
          visibility: data.visibility,
          licensing_terms: data.licensing_terms ?? '',
        };

        savingRef.current = true;
        setSaveStage('course');
        updateCourseMutation(
          { body: editBody, path: { uuid: targetCourseUuid } },
          {
            onError(error) {
              finishSaving();
              showCourseError(error, 'Could not save the course.');
            },
            async onSuccess(response) {
              try {
                if (response.error || response.success === false) {
                  showCourseError(response, 'Could not save the course.');
                  return;
                }
                await savePendingSections(targetCourseUuid);
                await queryClient.invalidateQueries({
                  queryKey: getCourseByUuidQueryKey({ path: { uuid: targetCourseUuid } }),
                });
                toast.success('Course saved successfully.');
                onSaveSuccess?.();
              } catch (error) {
                toast.error(getErrorMessage(error, 'Some changes could not be saved. Retry the remaining changes.'));
              } finally {
                finishSaving();
              }
            },
          }
        );
        return;
      }

      // ── CREATE ─────────────────────────────────────────────────────────────
      savingRef.current = true;
      setSaveStage('course');

      createCourse(
        {
          body: {
            total_duration_display: '',
            updated_by: authorName,
            created_by: authorName,
            course_creator_uuid: resolvedCourseCreatorUuid,
            name: data?.name,
            course_code: data.course_code?.trim().toUpperCase() || null,
            description: data?.description,
            objectives: data?.objectives,
            category_uuids: data?.categories,
            difficulty_uuid: data?.difficulty,
            prerequisites: "",
            prerequisite_type: data.prerequisite_type,
            duration_hours: 0,
            duration_minutes: 0,
            class_limit: data?.class_limit,
            minimum_training_fee: data?.minimum_training_fee,
            creator_share_percentage: data?.creator_share_percentage,
            instructor_share_percentage: data?.instructor_share_percentage,
            revenue_share_notes: data?.revenue_share_notes,
            thumbnail_url: '',
            banner_url: '',
            intro_video_url: '',
            status: 'draft',
            active: false,
            is_free: data?.is_free,
            is_published: false,
            is_draft: true,
            age_lower_limit: data?.age_lower_limit,
            age_upper_limit: data?.age_upper_limit,
            course_type: data.course_type,
            target_audience: data.target_audience ?? '',
            instructor_requirements: data.instructor_requirements ?? '',
            certification: data.certification ?? '',
            governing_body: data.governing_body ?? '',
            visibility: data.visibility,
            licensing_terms: data.licensing_terms ?? '',
          } as never,
        },
        {
          onError(error) {
            finishSaving();
            showCourseError(error, 'Could not create the course.');
          },
          onSuccess: async courseResponse => {
            let createdCourse: Course;
            try {
              createdCourse = getCreatedCourse(courseResponse);
            } catch (error) {
              finishSaving();
              showCourseError(error, 'Could not create the course.');
              return;
            }

            const newCourseUuid = createdCourse.uuid;
            setCreatedCourseId(newCourseUuid);
            queryClient.setQueryData(getCourseByUuidQueryKey({ path: { uuid: newCourseUuid } }), {
              success: true, data: createdCourse,
            });
            queryClient.invalidateQueries({
              queryKey: searchCoursesQueryKey({
                query: {
                  searchParams: { course_creator_uuid_eq: resolvedCourseCreatorUuid },
                  pageable: {},
                },
              }),
            });

            try {
              await savePendingSections(newCourseUuid);
              successResponse?.(createdCourse);
              onSaveSuccess?.();
              toast.success('Course created successfully.');
              setSaveStage('redirecting');
              if (postCreateRedirectHref === null) {
                router.replace(`/dashboard/course-creator/course-management/create-course?id=${newCourseUuid}`, { scroll: false });
                setActiveStep(1);
              } else {
                const separator = postCreateRedirectHref.includes('?') ? '&' : '?';
                router.replace(`${postCreateRedirectHref}${separator}id=${newCourseUuid}`);
              }
            } catch (error) {
              successResponse?.(createdCourse);
              toast.error(`Course created. ${getErrorMessage(error, 'Some changes could not be saved.')} Retry the remaining changes.`);
            } finally {
              finishSaving();
            }
          },
        }
      );
    };

    const onError = (errors: Record<string, unknown>) => {
      if (Object.keys(errors).length > 0) {
        toast.error(getErrorMessage({ errors }, 'Please review the course fields and try again.'));
      }
    };

    useImperativeHandle(ref, () => ({
      submit: () => form.handleSubmit(onSubmit, onError)(),
    }));

    const isFree = useWatch({ control: form.control, name: 'is_free' }) ?? [];
    useEffect(() => {
      if (isFree) {
        form.setValue('price', 0);
        form.setValue('sale_price', 0);
      }
    }, [isFree, form]);

    const isSaving = !!saveStage;
    const showDetails = section === 'all' || section === 'details';
    const showOutcomes = section !== 'details';

    return (
      <>
        <SavingOverlay stage={saveStage} isUpdate={Boolean(targetCourseUuid)} />

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit, onError)}
            className='m-0 flex flex-col gap-6 pt-2'
          >
            {showDetails && (
            <section className='space-y-4'>
              <CardHeader>
                <CardTitle className='text-base'>Course details</CardTitle>
                <CardDescription>
                  The essentials students see when browsing your course.
                </CardDescription>
              </CardHeader>

              <CardContent className='grid gap-4 sm:grid-cols-2'>
                <FormField
                  control={form.control}
                  name='name'
                  render={({ field }) => (
                    <FormItem className='grid gap-1.5 sm:col-span-2'>
                      <CardTitle className='text-base'>Course name</CardTitle>
                      <FormControl>
                        <Input placeholder='e.g. Data Analysis with Spreadsheets' {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name='course_code'
                  render={({ field }) => (
                    <FormItem className='grid gap-1.5'>
                      <FormLabel className='text-base font-semibold'>
                        Course code
                      </FormLabel>
                      <FormControl>
                        <Input placeholder='e.g. DATA101' maxLength={30} {...field} value={field.value ?? ''} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name='difficulty'
                  render={({ field }) => (
                    <FormItem className='grid gap-1.5'>
                      <CardTitle className='text-base'>Difficulty level</CardTitle>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value ?? ''}
                        disabled={
                          difficultyIsLoading ||
                          Boolean(difficultyError) ||
                          !difficultyLevels.length
                        }
                      >
                        <FormControl className='w-full'>
                          <SelectTrigger>
                            <SelectValue placeholder='Select difficulty level' />
                          </SelectTrigger>
                        </FormControl>
                        {difficultyIsLoading ? (
                          <SelectContent>
                            <Spinner />
                          </SelectContent>
                        ) : (
                          <SelectContent>
                            {difficultyLevels.flatMap(level =>
                              level.uuid ? (
                                <SelectItem key={level.uuid} value={level.uuid}>
                                  {level.name}
                                </SelectItem>
                              ) : (
                                []
                              )
                            )}
                          </SelectContent>
                        )}
                      </Select>
                      {difficultyError ? (
                        <EmptyState
                          variant='compact'
                          title='Unable to load difficulty levels'
                          action={
                            <Button
                              type='button'
                              variant='outline'
                              size='sm'
                              onClick={() => void refetchDifficulty()}
                            >
                              Try again
                            </Button>
                          }
                        />
                      ) : !difficultyIsLoading && !difficultyLevels.length ? (
                        <p className='text-muted-foreground text-sm' role='status'>
                          No difficulty levels are available.
                        </p>
                      ) : null}
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name='course_type'
                  render={({ field }) => (
                    <FormItem className='grid gap-1.5'>
                      <CardTitle className='text-base'>Course type</CardTitle>
                      <Select onValueChange={field.onChange} value={field.value ?? ''}>
                        <FormControl className='w-full'>
                          <SelectTrigger>
                            <SelectValue placeholder='Select course type' />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {COURSE_TYPE_OPTIONS.map(option => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name='target_audience'
                  render={({ field }) => (
                    <FormItem className='grid gap-1.5'>
                      <CardTitle className='text-base'>Target audience</CardTitle>
                      <FormControl>
                        <Input placeholder='e.g. Beginning pianists' {...field} value={field.value ?? ''} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className='space-y-5 sm:col-span-2'>
                  <div className='grid gap-4 sm:grid-cols-2'>
                    {/* Category */}
                    <div className='space-y-1.5'>
                      <CardTitle className='text-base'>Category</CardTitle>

                      <Select
                        value={selectedParentCategoryUuid}
                        onValueChange={value => selectCategories(value)}
                      >
                        <SelectTrigger id='parent-category-select' className='w-full'>
                          <SelectValue placeholder='Select category' />
                        </SelectTrigger>

                        <SelectContent>
                          {rootCategories.length ? (
                            rootCategories.map((cat: CategoryItem) => (
                              <SelectItem key={cat.uuid} value={cat.uuid as string}>
                                {cat.name}
                              </SelectItem>
                            ))
                          ) : (
                            <div className='text-muted-foreground px-2 py-2 text-sm'>
                              No parent categories yet
                            </div>
                          )}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Subject + Add Subject */}
                    <div className='space-y-1.5'>
                      <CardTitle className='text-base'>Subject/Subcategory</CardTitle>

                      <div className='flex items-center gap-2'>
                        <div className='min-w-0 flex-1'>
                          <Select
                            value={selectedSubjectUuid}
                            onValueChange={uuid => {
                              if (!uuid) return;

                              selectCategories(selectedParentCategoryUuid, uuid);
                            }}
                            disabled={!selectedParentCategoryUuid}
                          >
                            <SelectTrigger id='subject-select' className='w-full'>
                              <SelectValue
                                placeholder={
                                  selectedParentCategoryUuid
                                    ? 'Select subject'
                                    : 'Select a category first'
                                }
                              />
                            </SelectTrigger>

                            <SelectContent>
                              {subjectOptions.length ? (
                                subjectOptions.map((cat: CategoryItem) => (
                                  <SelectItem key={cat.uuid} value={cat.uuid as string}>
                                    {cat.name}
                                  </SelectItem>
                                ))
                              ) : (
                                <div className='text-muted-foreground px-2 py-2 text-sm'>
                                  No subjects available for this category
                                </div>
                              )}
                            </SelectContent>
                          </Select>
                        </div>

                        {/* Add Subject Modal Trigger */}
                        <Dialog>
                          <DialogTrigger asChild>
                            <Button
                              type='button'
                              variant='outline'
                              size='icon'
                              className='size-9 shrink-0'
                              aria-label='Add new subject'
                              title='Add new subject'
                              onClick={() => setNewSubjectParentUuid(selectedParentCategoryUuid)}
                            >
                              <Plus className='size-4' />
                            </Button>
                          </DialogTrigger>

                          <DialogContent className='w-full sm:max-w-[420px]'>
                            <DialogHeader>
                              <DialogTitle>Add new subject</DialogTitle>
                              <DialogDescription>
                                Create a subcategory under an existing parent category.
                              </DialogDescription>
                            </DialogHeader>

                            <div className='grid gap-5 py-2'>
                              <div className='space-y-1.5'>
                                <Label htmlFor='parent-category-name'>Parent category</Label>

                                <Select
                                  value={newSubjectParentUuid}
                                  onValueChange={setNewSubjectParentUuid}
                                >
                                  <SelectTrigger className='w-full' id='parent-category-name'>
                                    <SelectValue placeholder='Choose parent category' />
                                  </SelectTrigger>

                                  <SelectContent>
                                    {rootCategories.map((cat: CategoryItem) => (
                                      <SelectItem key={cat.uuid} value={cat.uuid as string}>
                                        {cat.name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>

                              <div className='space-y-1.5'>
                                <Label htmlFor='subcategory-name'>Subcategory name</Label>

                                <Input
                                  id='subcategory-name'
                                  name='subcategory'
                                  value={categoryInput}
                                  onChange={e => setCategoryInput(e.target.value)}
                                  placeholder='e.g. Web Design'
                                />
                              </div>
                            </div>

                            <DialogFooter>
                              <Button
                                type='button'
                                className='min-w-[75px]'
                                onClick={() => {
                                  if (!newSubjectParentUuid) {
                                    toast.error('Select a parent category first.');
                                    return;
                                  }

                                  if (!categoryInput.trim()) {
                                    toast.error('Enter a subcategory name.');
                                    return;
                                  }

                                  createCategoryMutation({
                                    body: {
                                      name: categoryInput.trim(),
                                      parent_uuid: newSubjectParentUuid,
                                    },
                                  });
                                }}
                                disabled={createCategoryPending || !newSubjectParentUuid}
                              >
                                {createCategoryPending ? <Spinner /> : 'Add'}
                              </Button>

                              <DialogClose asChild>
                                <button
                                  ref={dialogCloseRef}
                                  type='button'
                                  className='hidden'
                                  aria-hidden='true'
                                  tabIndex={-1}
                                />
                              </DialogClose>
                            </DialogFooter>
                          </DialogContent>
                        </Dialog>
                      </div>
                    </div>
                  </div>

                  <p className='text-muted-foreground text-sm'>
                    Select one category and one subcategory.
                  </p>

                  {/* Selected Categories */}
                  {categoriesSelected.length > 0 && (
                    <div className='space-y-2'>
                      <div className='flex items-center justify-between'>
                        <Label className='text-muted-foreground text-xs font-medium'>
                          Selected categories
                        </Label>

                        <span className='text-muted-foreground text-xs'>
                          {categoriesSelected.length}{' '}
                          {categoriesSelected.length === 1 ? 'selected' : 'selected'}
                        </span>
                      </div>

                      <div className='flex flex-wrap gap-2'>
                        {categoriesSelected.map((uuid: string, index: number) => {
                          const cat = categories?.data?.content?.find(
                            (c: CategoryItem) => c.uuid === uuid
                          );

                          if (!cat) return null;

                          return (
                            <div
                              key={uuid}
                              className='bg-muted/50 border-border/70 inline-flex max-w-full items-center gap-2 rounded-md border py-1 pr-1 pl-2.5'
                            >
                              <span className='text-foreground max-w-[240px] truncate text-xs font-medium'>
                                {cat.name}
                              </span>

                              <Button
                                type='button'
                                variant='ghost'
                                size='icon'
                                className='text-muted-foreground hover:text-destructive size-5 shrink-0 rounded-sm'
                                onClick={() => removeCategory(index)}
                                aria-label={`Remove ${cat.name}`}
                                title={`Remove ${cat.name}`}
                              >
                                <XIcon className='size-3.5' />
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <FormField
                  control={form.control}
                  name='description'
                  render={({ field }) => (
                    <FormItem className='grid gap-1.5 sm:col-span-2'>
                      <CardTitle className='text-base'>Course description</CardTitle>
                      <FormControl>
                        <SimpleEditor value={field.value} onChange={field.onChange} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {/* <FormField
                  control={form.control}
                  name='prerequisites'
                  render={({ field }) => (
                    <FormItem className='grid gap-1.5 sm:col-span-2'>
                      <CardTitle className='text-base'>Pre-requisites</CardTitle>
                      <FormControl>
                        {/<[a-z][\s\S]*>/i.test(field.value ?? '') ? (
                          <SimpleEditor value={field.value} onChange={field.onChange} />
                        ) : (
                          <Textarea
                            rows={2}
                            placeholder='What learners must already know or have completed.'
                            {...field}
                          />
                        )}
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                /> */}
              </CardContent>
            </section>
            )}

            {showOutcomes && (
            <section className='px-6'>
              <FormField
                control={form.control}
                name='objectives'
                render={({ field, fieldState }) => (
                  <CourseOutcomesEditor
                    courseUuid={targetCourseUuid}
                    creatorUuid={authorUuid}
                    objectives={field.value}
                    onObjectivesChange={field.onChange}
                    onBlur={field.onBlur}
                    error={fieldState.error?.message}
                    saveRef={outcomesSaveRef}
                    draftsRef={setupDraftRef}
                    isSaving={Boolean(saveStage)}
                    mode={section === 'all' ? 'all' : section}
                  />
                )}
              />
            </section>
            )}

            {showDetails && (
            <>
            <section className='grid gap-6 px-6'>
              {/* <CourseSkillsEditor
                courseUuid={targetCourseUuid}
                saveRef={skillsSaveRef}
                draftsRef={setupDraftRef}
                isSaving={isSaving}
              /> */}
              <FormField
                control={form.control}
                name='prerequisite_type'
                render={({ field }) => (
                  <CoursePrerequisitesEditor
                    courseUuid={targetCourseUuid}
                    isLive={isLive}
                    prerequisiteType={field.value}
                    onPrerequisiteTypeChange={field.onChange}
                    saveRef={prerequisitesSaveRef}
                    draftsRef={setupDraftRef}
                    isSaving={isSaving}
                  />
                )}
              />
            </section>

            <section className='px-6'>
              <Card>
                <CardHeader>
                  <CardTitle className='text-base'>Age limit and requirements</CardTitle>
                  <CardDescription>
                    Who the course is for, and what each party must provide.
                  </CardDescription>
                </CardHeader>
                <CardContent className='grid gap-4 sm:grid-cols-3'>
                  <FormField
                    control={form.control}
                    name='age_lower_limit'
                    render={({ field }) => (
                      <FormItem className='grid gap-1.5'>
                        <FormLabel>Minimum age</FormLabel>
                        <FormControl>
                          <Input type='number' min={0} step='1' {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name='age_upper_limit'
                    render={({ field }) => (
                      <FormItem className='grid gap-1.5'>
                        <FormLabel>Maximum age</FormLabel>
                        <FormControl>
                          <Input type='number' min={0} step='1' {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name='class_limit'
                    render={({ field }) => (
                      <FormItem className='grid gap-1.5'>
                        <FormLabel>Class size limit</FormLabel>
                        <FormControl>
                          <Input type='number' min={1} step='1' {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className='min-w-0 sm:col-span-3'>
                    {educationRequirementsError && (
                      <SectionError
                        title='Could not load education requirements'
                        error={educationRequirementsError}
                        onRetry={() => void refetchEducationRequirements()}
                      />
                    )}
                    <TrainingRequirementsSection
                      existingRequirements={existingRequirements}
                      saveRef={requirementsSaveRef}
                      isSaving={isSaving}
                      setExistingRequirements={setExistingRequirements}
                      editingCourseId={editingCourseId}
                      courseId={targetCourseUuid}
                      draftsByProvider={controlledRequirementDrafts}
                      setDraftsByProvider={controlledSetRequirementDrafts}
                      activeProvider={controlledActiveRequirementProvider}
                      setActiveProvider={controlledSetActiveRequirementProvider}
                      deletingId={deletingId}
                      setDeletingId={setDeletingId}
                      qc={qc}
                    />
                  </div>
                </CardContent>
              </Card>
            </section>

            <section className='px-6'>
              <Card>
                <CardHeader>
                  <CardTitle className='text-base'>Delivery, certification and visibility</CardTitle>
                  <CardDescription>
                    What instructors need, what the course leads to, and who it is meant for.
                  </CardDescription>
                </CardHeader>
                <CardContent className='grid gap-4 sm:grid-cols-2'>
                  <FormField
                    control={form.control}
                    name='instructor_requirements'
                    render={({ field }) => (
                      <FormItem className='grid gap-1.5 sm:col-span-2'>
                        <FormLabel>Instructor requirements</FormLabel>
                        <FormControl>
                          <Textarea
                            rows={3}
                            placeholder='e.g. Grade 5 piano or equivalent teaching experience'
                            {...field}
                            value={field.value ?? ''}
                          />
                        </FormControl>
                        <FormDescription>
                          In your words. Requirements an instructor or organisation must meet to train the course are set above.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name='certification'
                    render={({ field }) => (
                      <FormItem className='grid gap-1.5'>
                        <FormLabel>Certification</FormLabel>
                        <FormControl>
                          <Input placeholder='e.g. Certificate of completion' {...field} value={field.value ?? ''} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name='governing_body'
                    render={({ field }) => (
                      <FormItem className='grid gap-1.5'>
                        <FormLabel>Governing body</FormLabel>
                        <FormControl>
                          <Input placeholder='e.g. ABRSM' {...field} value={field.value ?? ''} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name='visibility'
                    render={({ field }) => (
                      <FormItem className='grid gap-1.5'>
                        <FormLabel>Visibility</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value ?? ''}>
                          <FormControl className='w-full'>
                            <SelectTrigger>
                              <SelectValue placeholder='Select visibility' />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {VISIBILITY_OPTIONS.map(option => (
                              <SelectItem key={option.value} value={option.value}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormDescription>
                          Recorded with the course. Who can find it is still decided by review and publishing.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name='licensing_terms'
                    render={({ field }) => (
                      <FormItem className='grid gap-1.5'>
                        <FormLabel>Licensing terms</FormLabel>
                        <FormControl>
                          <Input placeholder='e.g. All rights reserved' {...field} value={field.value ?? ''} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </CardContent>
              </Card>
            </section>

            {targetCourseUuid && (
              <section className='px-6'>
                <CourseDesignSummary courseUuid={targetCourseUuid} />
              </section>
            )}
            </>
            )}

            {showSubmitButton && (
              <div className='xxs:flex-col flex flex-col justify-center gap-4 sm:flex-row sm:justify-end'>
                <Button
                  type='submit'
                  className='min-w-32'
                  disabled={createCourseIsPending || updateCourseIsPending || isSaving}
                >
                  {isSaving ? (
                    <span className='flex items-center gap-2'>
                      <Spinner />
                      Saving…
                    </span>
                  ) : (
                    targetCourseUuid ? 'Save Course' : 'Create Course'
                  )}
                </Button>
              </div>
            )}
          </form>
        </Form>
      </>
    );
  }
);
