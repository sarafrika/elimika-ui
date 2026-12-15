'use client';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import Spinner from '@/components/ui/spinner';
import type { CourseSetupSectionRef } from '@/lib/course-setup';
import { getErrorMessage } from '@/lib/error-utils';
import type { GetCourseRequirementsResponse } from '@/services/client/types.gen';
import {
  getCourseRequirementsQueryKey,
  getCourseTrainingRequirementsQueryKey,
} from '@/services/client/@tanstack/react-query.gen';
import {
  type CourseRequirementRecord as RequirementRecord,
  removeCourseRequirement,
  saveCourseRequirement,
} from '@/services/course-education-requirements';
import { type QueryClient, useMutation } from '@tanstack/react-query';
import { CheckCircle2, Loader2, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { type Dispatch, type Ref, type SetStateAction, useImperativeHandle, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { providedByOptions, requirementTypes } from './course-creation-types';
import { REQUIREMENT_UNITS, TrainingRequirementFields } from './training-requirement-fields';

export type Provider = (typeof providedByOptions)[number];

const PROVIDERS: { value: Provider; label: string }[] = [
  { value: 'instructor', label: 'Instructor' },
  { value: 'organisation', label: 'Organisation' },
  { value: 'student', label: 'Student' },
];

const EDUCATION_QUANTITY = 1;
const EDUCATION_UNIT = 'license';

const INSTRUCTOR_REQUIREMENT_TYPES = ['education', ...requirementTypes] as const;

const requirementTypesForProvider = (provider?: Provider | null) =>
  provider === 'instructor' ? INSTRUCTOR_REQUIREMENT_TYPES : requirementTypes;

const UNIT_OPTIONS = REQUIREMENT_UNITS;

export type DraftRow = {
  id: string; // temp local id
  name: string;
  requirement_type: string;
  quantity: string;
  unit: string;
  is_mandatory: boolean;
  description: string;
};

const emptyDraft = (): DraftRow => ({
  id: crypto.randomUUID(),
  name: '',
  requirement_type: requirementTypes[0] ?? 'material',
  quantity: '',
  unit: 'pieces',
  is_mandatory: false,
  description: '',
});

export type DraftsByProvider = Record<Provider, DraftRow[]>;

export const createEmptyDraftsByProvider = (): DraftsByProvider => ({
  course_creator: [emptyDraft()],
  instructor: [emptyDraft()],
  organisation: [emptyDraft()],
  student: [emptyDraft()],
});

type Props = {
  saveRef?: Ref<CourseSetupSectionRef>;
  isSaving?: boolean;
  draftsByProvider: DraftsByProvider;
  setDraftsByProvider: Dispatch<SetStateAction<DraftsByProvider>>;
  activeProvider: Provider | null;
  setActiveProvider: Dispatch<SetStateAction<Provider | null>>;
  existingRequirements: RequirementRecord[];
  setExistingRequirements: React.Dispatch<React.SetStateAction<RequirementRecord[]>>;
  editingCourseId?: string;
  courseId?: string;
  deletingId: string | null;
  setDeletingId: (id: string | null) => void;
  qc: QueryClient;
};

export function TrainingRequirementsSection({
  existingRequirements,
  setExistingRequirements,
  editingCourseId,
  courseId,
  draftsByProvider,
  setDraftsByProvider,
  activeProvider,
  setActiveProvider,
  deletingId,
  setDeletingId,
  qc,
  saveRef,
  isSaving = false,
}: Props) {
  const targetCourseUuid = editingCourseId ?? courseId;
  const saveRequirementMut = useMutation({ mutationFn: saveCourseRequirement });
  const deleteRequirementMut = useMutation({ mutationFn: removeCourseRequirement });
  const invalidateRequirements = (courseUuid: string) => {
    qc.invalidateQueries({
      queryKey: getCourseTrainingRequirementsQueryKey({
        path: { courseUuid },
        query: { pageable: {} },
      }),
    });
    qc.invalidateQueries({
      queryKey: getCourseRequirementsQueryKey({
        path: { courseUuid },
        query: { pageable: {} },
      }),
    });
  };

  const removeEducationFromCache = (courseUuid: string, requirementUuid: string) => {
    const queryKey = getCourseRequirementsQueryKey({
      path: { courseUuid },
      query: { pageable: {} },
    });
    qc.setQueryData<GetCourseRequirementsResponse>(queryKey, response => {
      if (!response?.data?.content) return response;
      return {
        ...response,
        data: {
          ...response.data,
          content: response.data.content.filter(row => row.uuid !== requirementUuid),
        },
      };
    });
  };

  const [savingProvider, setSavingProvider] = useState<Provider | null>(null);

  const [editingReqId, setEditingReqId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<DraftRow>>({});

  const updateDraftRow = (provider: Provider, id: string, patch: Partial<DraftRow>) => {
    setDraftsByProvider(prev => ({
      ...prev,
      [provider]: prev[provider].map(r => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  const addDraftRow = (provider: Provider, education = false) => {
    setDraftsByProvider(prev => ({
      ...prev,
      [provider]: [
        ...prev[provider],
        {
          ...emptyDraft(),
          ...(education
            ? {
              requirement_type: 'education',
              quantity: String(EDUCATION_QUANTITY),
              unit: EDUCATION_UNIT,
            }
            : {}),
        },
      ],
    }));
  };

  const removeDraftRow = (provider: Provider, id: string) => {
    setDraftsByProvider(prev => ({
      ...prev,
      [provider]: prev[provider].filter(r => r.id !== id),
    }));
  };

  const saveDraftsForProvider = async (
    provider: Provider,
    uuid = targetCourseUuid,
    queued = false
  ) => {
    if (savingProvider) return;
    if (!uuid) return;

    const drafts = draftsByProvider[provider].filter(d => d.name.trim());

    if (drafts.length === 0) {
      toast.error('Add at least one requirement with a name.');
      return;
    }

    setSavingProvider(provider);

    try {
      // Each mutateAsync call owns its promise; consecutive mutate callbacks do not.
      const results = await Promise.allSettled(
        drafts.map(async draft => {
          const requirement = await saveRequirementMut.mutateAsync({
            courseUuid: uuid,
            requirement: {
              ...draft,
              name: draft.name.trim(),
              quantity: draft.requirement_type === 'education'
                ? EDUCATION_QUANTITY : Number(draft.quantity || 0),
              unit: draft.requirement_type === 'education' ? EDUCATION_UNIT : draft.unit,
              provided_by: provider,
              course_uuid: uuid,
            },
          });
          return { draftId: draft.id, requirement };
        })
      );

      const succeeded = results.flatMap(result =>
        result.status === 'fulfilled' ? [result.value] : []
      );
      const failed = results.length - succeeded.length;

      if (succeeded.length > 0) {
        setExistingRequirements(prev => [...prev, ...succeeded.map(item => item.requirement)]);
        invalidateRequirements(uuid);
        const savedDraftIds = new Set(succeeded.map(item => item.draftId));
        setDraftsByProvider(prev => {
          const remaining = prev[provider].filter(draft => !savedDraftIds.has(draft.id));
          return {
            ...prev,
            [provider]: remaining.length > 0 ? remaining : [emptyDraft()],
          };
        });
        if (!queued) {
          toast.success(
            `${succeeded.length} requirement${succeeded.length > 1 ? 's' : ''} saved for ${PROVIDERS.find(p => p.value === provider)?.label}.`
          );
        }
        if (failed === 0) setActiveProvider(null);
      }

      if (failed > 0) {
        const details = results.flatMap(result => result.status === 'rejected'
          ? [getErrorMessage(result.reason, 'Failed to save requirement.')] : []);
        const message = [...new Set(details)].join('\n');
        if (queued) throw new Error(message);
        toast.error(message);
      }
    } finally {
      setSavingProvider(null);
    }
  };

  useImperativeHandle(saveRef, () => ({
    savePending: async uuid => {
      const failures: string[] = [];
      for (const provider of providedByOptions) {
        if (!draftsByProvider[provider].some(draft => draft.name.trim())) continue;
        try {
          await saveDraftsForProvider(provider, uuid, true);
        } catch (error) {
          const providerName = PROVIDERS.find(item => item.value === provider)?.label ?? provider;
          failures.push(`${providerName}: ${getErrorMessage(error, 'Could not save requirements.')}`);
        }
      }
      if (failures.length) throw new Error(failures.join('\n'));
    },
  }));

  const startEdit = (req: RequirementRecord) => {
    if (!req.uuid) return;
    setEditingReqId(req.uuid);
    setEditDraft({
      name: req.name ?? '',
      requirement_type: req.requirement_type ?? requirementTypes[0],
      quantity: req.quantity?.toString() ?? '',
      unit: req.unit ?? 'pieces',
      is_mandatory: req.is_mandatory ?? false,
      description: req.description ?? '',
    });
  };

  const cancelEdit = () => {
    setEditingReqId(null);
    setEditDraft({});
  };

  const saveEdit = async (req: RequirementRecord) => {
    if (!targetCourseUuid || !req.uuid || saveRequirementMut.isPending) return;
    if (!editDraft.name?.trim()) {
      toast.error('Requirement name is required.');
      return;
    }
    try {
      const saved = await saveRequirementMut.mutateAsync({
        courseUuid: targetCourseUuid,
        existing: req,
        requirement: {
          ...req,
          ...editDraft,
          name: editDraft.name.trim(),
          quantity: Number(editDraft.quantity || 0),
        },
      });
      setExistingRequirements(prev => prev.map(row => row.uuid === req.uuid ? saved : row));
      invalidateRequirements(targetCourseUuid);
      toast.success('Requirement updated.');
      cancelEdit();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to update requirement.'));
    }
  };

  const deleteReq = async (req: RequirementRecord) => {
    if (!targetCourseUuid || !req.uuid || deleteRequirementMut.isPending) return;
    setDeletingId(req.uuid);
    try {
      await deleteRequirementMut.mutateAsync({ courseUuid: targetCourseUuid, requirement: req });
      setExistingRequirements(prev => prev.filter(row => row.uuid !== req.uuid));
      if (req.storage === 'participation') {
        removeEducationFromCache(targetCourseUuid, req.uuid);
      } else {
        invalidateRequirements(targetCourseUuid);
      }
      if (editingReqId === req.uuid) cancelEdit();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to delete requirement.'));
    } finally {
      setDeletingId(null);
    }
  };

  const draftGroups = useMemo(() => {
    if (!activeProvider) return [];
    // One list per provider: an instructor's education rows stay alongside the others, so
    // switching a row's type to education must not move it out of view.
    return [{ id: activeProvider, label: '', education: false, rows: draftsByProvider[activeProvider] }];
  }, [activeProvider, draftsByProvider]);

  const grouped = useMemo(() => {
    const trainingGroups = PROVIDERS.map(provider => ({
      ...provider,
      rows: existingRequirements.filter(
        row => row.provided_by === provider.value && row.requirement_type !== 'education'
      ),
    })).filter(group => group.rows.length > 0);
    const educationRows = existingRequirements.filter(row => row.requirement_type === 'education');

    return educationRows.length > 0
      ? [
        ...trainingGroups,
        { value: 'education', label: 'Educational Qualifications', rows: educationRows },
      ]
      : trainingGroups;
  }, [existingRequirements]);

  return (
    <div className='space-y-6'>
      {/* ── Provider tabs ── */}
      <div>
        <p className='text-muted-foreground mb-3 text-sm'>Select a provider to add requirements:</p>
        <div className='flex flex-wrap gap-2'>
          {PROVIDERS.map(p => (
            <Button
              key={p.value}
              type='button'
              disabled={isSaving || !!savingProvider}
              variant={activeProvider === p.value ? 'default' : 'outline'}
              onClick={() => setActiveProvider(prev => (prev === p.value ? null : p.value))}
              className='rounded-full'
            >
              {p.label}
            </Button>
          ))}
        </div>
      </div>

      {/* ── Draft entry table for active provider ── */}
      {activeProvider && (
        <div className='border-border animate-in fade-in-0 slide-in-from-top-2 rounded-lg border duration-200'>
          {/* Table header */}
          <div className='bg-muted/40 border-border flex items-center justify-between rounded-t-lg border-b px-4 py-3'>
            <span className='text-foreground text-sm font-semibold'>
              {PROVIDERS.find(p => p.value === activeProvider)?.label} — Requirements
            </span>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              className='h-7 w-7 p-0'
              disabled={!!savingProvider}
              onClick={() => setActiveProvider(null)}
            >
              <X className='h-4 w-4' />
            </Button>
          </div>

          {draftGroups.map(group => (
            <section key={group.id} className='border-border space-y-3 border-t py-4'>

              {group.rows.length === 0 ? (
                <EmptyState
                  variant='compact'
                  className='mx-4'
                  title={
                    group.education ? 'No new educational requirements' : 'No new requirements'
                  }
                  description={
                    group.education
                      ? 'Add the qualifications instructors need to teach this course.'
                      : undefined
                  }
                />
              ) : (
                <div className='overflow-x-auto'>
                  <table className='w-full text-sm'>
                    <thead className='border-border border-b'>
                      <tr>
                        {[
                          'Requirement Name *',
                          'Type',
                          'Quantity',
                          'Unit',
                          'Mandatory',
                          'Description',
                          '',
                        ].map(h => (
                          <th
                            key={h}
                            className='text-muted-foreground px-3 py-2 text-left text-xs font-medium tracking-wide whitespace-nowrap'
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className='divide-border divide-y'>
                      {group.rows.map(row => (
                        <tr key={row.id} className='hover:bg-muted/20 transition-colors'>
                          <TrainingRequirementFields
                            value={row}
                            disabled={!!savingProvider}
                            instructor={activeProvider === 'instructor'}
                            onChange={patch => updateDraftRow(activeProvider, row.id, patch)}
                          />

                          {/* Remove row */}
                          <td className='px-3 py-2'>
                            <Button
                              type='button'
                              variant='ghost'
                              size='sm'
                              className='h-7 w-7 p-0'
                              disabled={!!savingProvider}
                              onClick={() => removeDraftRow(activeProvider, row.id)}
                            >
                              <X className='text-muted-foreground h-3.5 w-3.5' />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className='flex flex-wrap items-center justify-between gap-3 px-4'>
                {group.label && (
                  <h4 className='text-foreground text-base font-semibold'>{group.label}</h4>
                )}
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  disabled={!!savingProvider}
                  onClick={() => addDraftRow(activeProvider, group.education)}
                >
                  <Plus className='h-3.5 w-3.5' />
                  {group.education ? 'Add new educational requirement' : 'Add requirement'}
                </Button>
              </div>
            </section>
          ))}

          {/* Table footer */}
          <div className='border-border flex justify-end border-t px-4 py-3'>
            <div className='flex gap-2'>
              <Button
                type='button'
                variant='outline'
                size='sm'
                onClick={() => setActiveProvider(null)}
                disabled={!!savingProvider}
              >
                Cancel
              </Button>
              {targetCourseUuid ? (
                <Button
                  type='button'
                  size='sm'
                  disabled={isSaving || !!savingProvider}
                  onClick={() => saveDraftsForProvider(activeProvider)}
                >
                  {savingProvider === activeProvider ? (
                    <span className='flex items-center gap-2'>
                      <Spinner className='h-3.5 w-3.5' />
                      Saving…
                    </span>
                  ) : (
                    <span className='flex items-center gap-2'>
                      <Save className='h-3.5 w-3.5' />
                      Save Requirements
                    </span>
                  )}
                </Button>
              ) : (
                <p className='text-muted-foreground flex items-center gap-2 text-sm' role='status'>
                  {isSaving ? <Spinner /> : null}
                  Requirements will be saved after the course is created.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
      <div className='flex'>
        {grouped.length > 0 && (
          <div className='space-y-6'>
            {grouped.map(group => (
              <div key={group.value}>
                <h4 className='text-foreground mb-2 text-sm font-semibold'>{group.label}</h4>
                <div className='border-border overflow-hidden rounded-lg border'>
                  <table className='w-full text-sm'>
                    <thead className='bg-muted/60 border-border border-b'>
                      <tr>
                        {[
                          'Requirement Name',
                          'Type',
                          'Quantity',
                          'Unit',
                          'Mandatory',
                          'Description',
                          '',
                        ].map(h => (
                          <th
                            key={h}
                            className='text-muted-foreground px-3 py-2 text-left text-xs font-medium tracking-wide whitespace-nowrap'
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className='divide-border divide-y'>
                      {group.rows.map(req => {
                        const isEditing = editingReqId === req.uuid;
                        const isDeleting = deletingId === req.uuid;
                        const isSavingEdit = saveRequirementMut.isPending && isEditing;
                        const isEducation =
                          (isEditing ? editDraft.requirement_type : req.requirement_type) ===
                          'education';

                        return (
                          <tr
                            key={req.uuid}
                            className={
                              isEditing ? 'bg-muted/30' : 'hover:bg-muted/20 transition-colors'
                            }
                          >
                            {/* Name */}
                            <td className='px-3 py-2'>
                              {isEditing ? (
                                <Input
                                  value={editDraft.name ?? ''}
                                  onChange={e =>
                                    setEditDraft(p => ({ ...p, name: e.target.value }))
                                  }
                                  className='h-8 min-w-[120px]'
                                />
                              ) : (
                                <span className='text-foreground font-medium'>{req.name}</span>
                              )}
                            </td>

                            {/* Type */}
                            <td className='px-3 py-2'>
                              {isEditing ? (
                                <Select
                                  value={editDraft.requirement_type ?? requirementTypes[0]}
                                  onValueChange={v =>
                                    setEditDraft(p => ({ ...p, requirement_type: v }))
                                  }
                                >
                                  <SelectTrigger className='h-8 min-w-[110px]'>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {requirementTypesForProvider(req.provided_by).map(t => (
                                      <SelectItem key={t} value={t}>
                                        {t.charAt(0).toUpperCase() + t.slice(1)}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : (
                                <span className='text-muted-foreground capitalize'>
                                  {req.requirement_type}
                                </span>
                              )}
                            </td>

                            {/* Quantity */}
                            <td className='px-3 py-2'>
                              {isEducation ? (
                                <span className='text-muted-foreground'>
                                  {isEditing
                                    ? EDUCATION_QUANTITY
                                    : (req.quantity ?? EDUCATION_QUANTITY)}
                                </span>
                              ) : isEditing ? (
                                <Input
                                  type='number'
                                  min='0'
                                  value={editDraft.quantity ?? ''}
                                  onChange={e =>
                                    setEditDraft(p => ({ ...p, quantity: e.target.value }))
                                  }
                                  className='h-8 w-20'
                                />
                              ) : (
                                <span className='text-muted-foreground'>{req.quantity || '—'}</span>
                              )}
                            </td>

                            {/* Unit */}
                            <td className='px-3 py-2'>
                              {isEducation ? (
                                <span className='text-muted-foreground'>
                                  {isEditing ? EDUCATION_UNIT : req.unit || EDUCATION_UNIT}
                                </span>
                              ) : isEditing ? (
                                <Select
                                  value={editDraft.unit ?? 'pieces'}
                                  onValueChange={v => setEditDraft(p => ({ ...p, unit: v }))}
                                >
                                  <SelectTrigger className='h-8 min-w-[100px]'>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {UNIT_OPTIONS.map(u => (
                                      <SelectItem key={u} value={u}>
                                        {u}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : (
                                <span className='text-muted-foreground'>{req.unit || '—'}</span>
                              )}
                            </td>

                            {/* Mandatory */}
                            <td className='px-3 py-2 text-center'>
                              {isEditing ? (
                                <Checkbox
                                  checked={!!editDraft.is_mandatory}
                                  onCheckedChange={v =>
                                    setEditDraft(p => ({ ...p, is_mandatory: !!v }))
                                  }
                                />
                              ) : req.is_mandatory ? (
                                <CheckCircle2 className='text-primary mx-auto h-4 w-4' />
                              ) : (
                                <span className='text-muted-foreground'>False</span>
                              )}
                            </td>

                            {/* Description */}
                            <td className='max-w-[200px] px-3 py-2'>
                              {isEditing ? (
                                <Input
                                  value={editDraft.description ?? ''}
                                  onChange={e =>
                                    setEditDraft(p => ({ ...p, description: e.target.value }))
                                  }
                                  className='h-8'
                                  placeholder='Optional'
                                />
                              ) : (
                                <span className='text-muted-foreground line-clamp-2 text-xs'>
                                  {req.description || '—'}
                                </span>
                              )}
                            </td>

                            {/* Actions */}
                            <td className='px-3 py-2'>
                              <div className='flex items-center gap-1'>
                                {isEditing ? (
                                  <>
                                    <Button
                                      type='button'
                                      size='sm'
                                      variant='ghost'
                                      className='h-7 w-7 p-0'
                                      disabled={isSavingEdit}
                                      onClick={() => saveEdit(req)}
                                    >
                                      {isSavingEdit ? (
                                        <Loader2 className='h-3.5 w-3.5 animate-spin' />
                                      ) : (
                                        <Save className='text-success h-3.5 w-3.5' />
                                      )}
                                    </Button>
                                    <Button
                                      type='button'
                                      size='sm'
                                      variant='ghost'
                                      className='h-7 w-7 p-0'
                                      onClick={cancelEdit}
                                    >
                                      <X className='text-muted-foreground h-3.5 w-3.5' />
                                    </Button>
                                  </>
                                ) : (
                                  <>
                                    <Button
                                      type='button'
                                      size='sm'
                                      variant='ghost'
                                      className='h-7 w-7 p-0'
                                      disabled={isDeleting}
                                      onClick={() => startEdit(req)}
                                    >
                                      <Pencil className='text-muted-foreground h-3.5 w-3.5' />
                                    </Button>
                                    <Button
                                      type='button'
                                      size='sm'
                                      variant='ghost'
                                      className='h-7 w-7 p-0'
                                      disabled={isDeleting}
                                      onClick={() => deleteReq(req)}
                                    >
                                      {isDeleting ? (
                                        <Loader2 className='h-3.5 w-3.5 animate-spin' />
                                      ) : (
                                        <Trash2 className='text-destructive h-3.5 w-3.5' />
                                      )}
                                    </Button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
