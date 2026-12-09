// @ts-nocheck -- pre-existing @hey-api generated-client type drift (see memory: elimika-ui-typecheck)
'use client';

import { WatchedText } from '@/components/form/watched-value';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { localDate } from '@/lib/date';
import { asRecord, getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import { cn } from '@/lib/utils';
import {
  createOrganisationMutation,
  getOrganisationByUuidQueryKey,
  getOrganisationDocumentsOptions,
  getOrganisationDocumentsQueryKey,
  listDocumentTypesOptions,
  requestOrganisationVerificationMutation,
  updateOrganisationMutation,
  uploadOrganisationDocumentMutation,
} from '@/services/client/@tanstack/react-query.gen';
import type { DocumentTypeOption } from '@/services/client/types.gen';
import { OrganisationApplicationDocuments } from '@/src/features/onboarding/components/OrganisationApplicationDocuments';
import { resubmitOrganisationApplication } from '@/src/features/onboarding/lib/resubmit-organisation-application';
import { ApplicationSubmissionDate } from '@/src/features/onboarding/components/ApplicationSubmissionDate';
import { useApplicationDraft } from '@/src/features/onboarding/hooks/use-application-draft';
import { acceptedProfileUuid } from '@/src/features/onboarding/lib/application-draft';
import { getValidationMessages } from '@/src/features/onboarding/lib/validation-messages';
import { routeAfterDomainOnboarding } from '@/src/features/onboarding/lib/after-domain-onboarding';
import {
  ORGANISATION_CAPABILITIES,
  ORGANISATION_CATEGORIES,
} from '@/src/features/onboarding/lib/organisation-onboarding';
import { requireApiData, requireApiSuccess } from '@/src/features/onboarding/lib/user-onboarding';
import {
  OrganisationCountryField,
  OrganisationLocationField,
} from '@/src/features/organisation/forms/shared/components/OrganisationFields';
import {
  buildOrganisationRegistrationPayload,
  normalizeCoordinateValue,
  type OrganisationRegistrationFormData,
  organisationRegistrationSchema,
} from '@/src/features/organisation/forms/shared/organisation-profile';
import { useUserProfile } from '@/src/features/profile/context/profile-context';
import { UserInfoCard } from '@/src/features/profile/forms/shared/components/UserInfoCard';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  type QueryKey,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  FileCheck2,
  FileText,
  Paperclip,
  UploadCloud,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ChangeEvent, type DragEvent, type ReactNode, useMemo, useRef, useState } from 'react';
import { type Control, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';

import {
  getDocumentTypeKey,
  organisationDocumentIssues,
  organisationDocumentReuploadMethod,
  type ReviewDocumentType,
} from '@/src/features/onboarding/lib/organisation-documents';

const PAYOUT_DOCUMENT_KEY = 'organisation-payout-details';

type CapturedValidationDocument = {
  file: File;
  title: string;
  description?: string;
  expiryDate?: string;
  validationError?: string;
};

type CapturedValidationDocuments = Record<string, CapturedValidationDocument>;

const DEFAULT_MAX_FILE_SIZE_MB = 10;
const DEFAULT_ALLOWED_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg'];

const getContextCountryName = (context: unknown): string | undefined => {
  const contextRecord = asRecord(context);
  if (!contextRecord) {
    return undefined;
  }

  return (
    (typeof contextRecord.country_name === 'string' ? contextRecord.country_name : undefined) ??
    (typeof asRecord(contextRecord.country)?.name === 'string'
      ? asRecord(contextRecord.country)?.name
      : undefined)
  );
};

const normalizeExtension = (extension: string) => extension.replace(/^\./, '').toLowerCase();

const getDocumentTypeLabel = (documentType: DocumentTypeOption) =>
  documentType.name || 'Validation document';

const getAllowedExtensions = (documentType: DocumentTypeOption) => {
  const extensions = documentType.allowed_extensions
    ?.map(normalizeExtension)
    .filter(extension => extension.length > 0);

  return extensions?.length ? extensions : DEFAULT_ALLOWED_EXTENSIONS;
};

const getAcceptValue = (documentType: DocumentTypeOption) =>
  getAllowedExtensions(documentType)
    .map(extension => `.${extension}`)
    .join(',');

const formatFileSize = (size: number) => {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};

const validateDocumentFile = (documentType: DocumentTypeOption, file: File) => {
  const allowedExtensions = getAllowedExtensions(documentType);
  const extension = normalizeExtension(file.name.split('.').pop() ?? '');

  if (!allowedExtensions.includes(extension)) {
    return `Upload ${allowedExtensions.map(item => `.${item}`).join(', ')} files only.`;
  }

  const maxFileSizeMb = documentType.max_file_size_mb ?? DEFAULT_MAX_FILE_SIZE_MB;
  const maxFileSizeBytes = maxFileSizeMb * 1024 * 1024;
  if (file.size > maxFileSizeBytes) {
    return `File must be ${maxFileSizeMb} MB or smaller.`;
  }

  return undefined;
};

const isGeneratedOrganisationQueryKey = (queryKey: QueryKey) => {
  const firstKeyPart = asRecord(queryKey[0]);
  const id = firstKeyPart?._id;

  return id === 'getAllOrganisations' || id === 'getOrganisationByUuid';
};

type ValidationDocumentRowProps = {
  capturedDocument?: CapturedValidationDocument;
  documentKey: string;
  documentType: DocumentTypeOption;
  onCapture: (key: string, document: CapturedValidationDocument) => void;
  onRemove: (key: string) => void;
  onUpload?: (key: string) => void;
  uploadingKey?: string;
};

/** The file input is uncontrolled, so anything that clears the captured document must
 *  also blank `fileInputRef` — otherwise the field keeps showing a removed filename and
 *  re-picking that same file fires no change event, stranding the user. */
function ValidationDocumentRow({
  capturedDocument,
  documentKey,
  documentType,
  onCapture,
  onRemove,
  onUpload,
  uploadingKey,
}: ValidationDocumentRowProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const label = getDocumentTypeLabel(documentType);
  const allowedExtensions = getAllowedExtensions(documentType);
  const maxFileSizeMb = documentType.max_file_size_mb ?? DEFAULT_MAX_FILE_SIZE_MB;
  const inputId = `validation-document-${documentKey}`;
  const expiryId = `validation-document-expiry-${documentKey}`;
  const acceptedCopy = `Accepted: ${allowedExtensions.map(item => `.${item}`).join(', ')}. Max ${maxFileSizeMb} MB.`;
  const hasValidationError = Boolean(capturedDocument?.validationError);

  const captureFile = (file: File | null | undefined) => {
    if (!file) return;

    onCapture(documentKey, {
      file,
      title: label,
      description: documentType.description,
      expiryDate: capturedDocument?.expiryDate,
      validationError: validateDocumentFile(documentType, file),
    });
  };

  const clearFileInput = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  /** Blanking before the picker opens keeps every selection a value change, so
   *  re-picking the file already attached still fires `change` and re-validates. */
  const openFilePicker = () => {
    clearFileInput();
    fileInputRef.current?.click();
  };

  const handleRemove = () => {
    clearFileInput();
    onRemove(documentKey);
  };

  const dragHandlers = {
    onDragOver: (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      setIsDragging(true);
    },
    onDragLeave: () => setIsDragging(false),
    onDrop: (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      setIsDragging(false);
      captureFile(event.dataTransfer.files?.[0]);
    },
  };

  return (
    <div className='border-border bg-background rounded-lg border p-4'>
      <div className='min-w-0 space-y-2'>
        <div className='flex flex-wrap items-center gap-2'>
          <FileText className='text-primary h-4 w-4' />
          <h3 className='text-foreground text-sm font-semibold'>{label}</h3>
          <Badge variant='outline'>
            {documentType.is_required ? 'Required' : 'Supporting evidence'}
          </Badge>
          {capturedDocument?.file && !hasValidationError ? (
            <Badge variant='secondary' className='gap-1.5'>
              <CheckCircle2 className='h-3 w-3' />
              Ready
            </Badge>
          ) : null}
        </div>
        {documentType.description ? (
          <p className='text-muted-foreground text-sm'>{documentType.description}</p>
        ) : null}
      </div>

      <Separator className='my-4' />

      <div className='grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(180px,0.6fr)]'>
        <div className='space-y-2'>
          <Label htmlFor={inputId}>
            Attach document
            {documentType.is_required ? <span className='text-destructive'> *</span> : null}
          </Label>

          <Input
            ref={fileInputRef}
            id={inputId}
            type='file'
            className='hidden'
            accept={getAcceptValue(documentType)}
            aria-invalid={hasValidationError}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              captureFile(event.target.files?.[0])
            }
          />

          {capturedDocument?.file ? (
            <div
              {...dragHandlers}
              className={cn(
                'flex flex-wrap items-center gap-3 rounded-lg border p-3',
                hasValidationError ? 'border-destructive' : 'border-border',
                isDragging ? 'border-primary bg-primary/5' : 'bg-muted/40'
              )}
            >
              <Paperclip className='text-primary h-4 w-4 shrink-0' />
              <div className='min-w-0 flex-1'>
                <p className='text-foreground truncate text-sm font-medium'>
                  {capturedDocument.file.name}
                </p>
                <p className='text-muted-foreground text-xs'>
                  {formatFileSize(capturedDocument.file.size)}
                </p>
              </div>
              {onUpload && (
                <Button
                  type='button'
                  size='sm'
                  disabled={
                    hasValidationError ||
                    uploadingKey === documentKey ||
                    (documentType.requires_expiry &&
                      (!capturedDocument.expiryDate ||
                        capturedDocument.expiryDate < String(localDate(new Date()))))
                  }
                  onClick={() => onUpload(documentKey)}
                >
                  {uploadingKey === documentKey && <Spinner />}
                  {uploadingKey === documentKey ? 'Uploading…' : 'Upload document'}
                </Button>
              )}
              <Button type='button' variant='outline' size='sm' onClick={openFilePicker}>
                Replace
              </Button>
              <Button type='button' variant='ghost' size='sm' onClick={handleRemove}>
                <X className='h-4 w-4' />
                Remove
              </Button>
            </div>
          ) : (
            <div
              role='button'
              tabIndex={0}
              aria-describedby={`${inputId}-hint`}
              onClick={openFilePicker}
              onKeyDown={event => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                openFilePicker();
              }}
              {...dragHandlers}
              className={cn(
                'focus-visible:ring-ring/50 flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors outline-none focus-visible:ring-[3px]',
                isDragging
                  ? 'border-primary bg-primary/5'
                  : 'border-border bg-muted/40 hover:bg-muted'
              )}
            >
              <UploadCloud className='text-primary h-6 w-6' />
              <p className='text-foreground text-sm font-medium'>Choose a file</p>
              <p className='text-muted-foreground text-xs'>
                Drag and drop here, or click to browse.
              </p>
            </div>
          )}

          <p id={`${inputId}-hint`} className='text-muted-foreground text-xs'>
            {acceptedCopy}
          </p>

          {capturedDocument?.validationError ? (
            <p className='text-destructive text-xs'>{capturedDocument.validationError}</p>
          ) : null}
        </div>

        <div className='space-y-2'>
          {documentType.requires_expiry ? (
            <>
              <Label htmlFor={expiryId}>Expiry date</Label>
              <Input
                id={expiryId}
                type='date'
                min={String(localDate(new Date()))}
                value={capturedDocument?.expiryDate ?? ''}
                onChange={event => {
                  if (!capturedDocument) return;
                  onCapture(documentKey, {
                    ...capturedDocument,
                    expiryDate: event.target.value || undefined,
                  });
                }}
                disabled={!capturedDocument?.file}
              />
              <p className='text-muted-foreground text-xs'>
                Required: select an expiry date today or later.
              </p>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

type ValidationDocumentsStepProps = {
  capturedDocuments: CapturedValidationDocuments;
  isLoading: boolean;
  documentTypesQueryError: boolean;
  onRetryDocumentTypes: () => void;
  onCapture: (key: string, document: CapturedValidationDocument) => void;
  onRemove: (key: string) => void;
  onUpload?: (key: string) => void;
  uploadingKey?: string;
  requiredTypes: DocumentTypeOption[];
  reuploads?: ReactNode;
};

function ValidationDocumentsStep({
  capturedDocuments,
  isLoading,
  documentTypesQueryError,
  onRetryDocumentTypes,
  onCapture,
  onRemove,
  onUpload,
  uploadingKey,
  requiredTypes,
  reuploads,
}: ValidationDocumentsStepProps) {
  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Validation documents</CardTitle>
          <CardDescription>Loading required document checklist</CardDescription>
        </CardHeader>
        <CardContent className='space-y-3'>
          {[0, 1, 2].map(item => (
            <Skeleton key={item} className='h-24 w-full rounded-lg' />
          ))}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className='flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between'>
          <div>
            <CardTitle>Verification checklist</CardTitle>
            <CardDescription>
              Attach the required documents before submitting for platform review.
            </CardDescription>
          </div>
          <Badge variant='secondary' className='w-fit gap-1.5'>
            <FileCheck2 className='h-3.5 w-3.5' />
            {requiredTypes.filter(type => type.is_required).length} required
          </Badge>
        </div>
      </CardHeader>
      <CardContent className='space-y-4'>
        {documentTypesQueryError ? (
          <Alert variant='destructive'>
            <AlertCircle className='h-4 w-4' />
            <AlertTitle>Could not load the document checklist</AlertTitle>
            <AlertDescription className='flex flex-col items-start gap-2'>
              <span>
                We could not reach the document catalogue, so we cannot tell you what to attach.
                Everything else on this form still works.
              </span>
              <Button type='button' variant='outline' size='sm' onClick={onRetryDocumentTypes}>
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}

        {reuploads}
        {!documentTypesQueryError && requiredTypes.length === 0 && !reuploads ? (
          <p className='text-muted-foreground text-sm'>
            There are no outstanding documents in this checklist.
          </p>
        ) : null}
        <div className='space-y-4'>
          {requiredTypes.map((documentType, index) => {
            const key = getDocumentTypeKey(documentType, index);

            return (
              <ValidationDocumentRow
                key={key}
                capturedDocument={capturedDocuments[key]}
                documentKey={key}
                documentType={documentType}
                onCapture={onCapture}
                onRemove={onRemove}
                onUpload={onUpload}
                uploadingKey={uploadingKey}
              />
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function OrganisationContinueButton({
  control,
  step,
  disabled,
  onContinue,
}: {
  control: Control<OrganisationRegistrationFormData>;
  step: number;
  disabled: boolean;
  onContinue: () => Promise<void>;
}) {
  const values = useWatch({ control });
  const canContinue =
    step === 1
      ? organisationRegistrationSchema.safeParse(values).success &&
        ORGANISATION_CATEGORIES.some(category => category === values.category) &&
        values.is_representative === true
      : Boolean(values.capabilities?.length);
  const validation = organisationRegistrationSchema.safeParse(values);
  const messages =
    step === 1
      ? [
          ...(validation.success ? [] : getValidationMessages(validation.error.issues)),
          ...(!ORGANISATION_CATEGORIES.some(category => category === values.category)
            ? ['Select an organisation category.']
            : []),
          ...(values.is_representative !== true
            ? ['Confirm that you are authorised to represent this organisation.']
            : []),
        ]
      : values.capabilities?.length
        ? []
        : ['Select at least one organisation capability.'];

  return (
    <div className='space-y-2'>
      {!disabled && messages.length > 0 && (
        <ul role='status' aria-live='polite' className='text-destructive list-inside list-disc text-sm'>
          {messages.map(message => <li key={message}>{message}</li>)}
        </ul>
      )}
      <Button type='button' disabled={disabled || !canContinue} onClick={onContinue}>
        Continue <ArrowRight className='size-4' />
      </Button>
    </div>
  );
}

export function OrganizationOnboardingForm({ initialStep = 1 }: { initialStep?: 1 | 2 | 3 }) {
  const router = useRouter();
  const user = useUserProfile();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(initialStep);
  const [submissionError, setSubmissionError] = useState('');
  const [uploadingKey, setUploadingKey] = useState<string>();
  const [capturedDocuments, setCapturedDocuments] = useState<CapturedValidationDocuments>({});
  const requestVerification = useMutation(requestOrganisationVerificationMutation());
  const createOrganisation = useMutation(createOrganisationMutation());
  const updateOrganisation = useMutation(updateOrganisationMutation());
  const uploadOrganisationDocument = useMutation(uploadOrganisationDocumentMutation());

  const documentTypesQuery = useQuery({
    ...listDocumentTypesOptions({ query: { applies_to: 'ORGANISATION' } }),
    enabled: !!user?.uuid,
    staleTime: STALE_TIMES.reference,
    select: response => requireApiData(response),
  });

  const documentTypes = useMemo(() => documentTypesQuery.data ?? [], [documentTypesQuery.data]);

  const form = useForm<OrganisationRegistrationFormData>({
    resolver: zodResolver(organisationRegistrationSchema),
    defaultValues: {
      name: '',
      category: '',
      capabilities: [],
      is_representative: false,
      description: '',
      active: true,
      licence_no: '',
      location: '',
      country: '',
    },
  });

  const capabilities = useWatch({ control: form.control, name: 'capabilities' }) ?? [];
  const needsPayout = capabilities.includes('train') || capabilities.includes('fund');
  const payoutDocumentType = useMemo<ReviewDocumentType | undefined>(() => {
    const payoutType = documentTypes.find(type =>
      /bank|payout|paybill|m[- ]?pesa/i.test(`${type.name ?? ''} ${type.description ?? ''}`)
    );
    const supportingType = documentTypes.find(type =>
      /other|supporting|additional/i.test(type.name ?? '')
    );
    const type = payoutType ?? supportingType;
    return type
      ? {
          ...type,
          reviewKey: PAYOUT_DOCUMENT_KEY,
          name: 'Payout details',
          description: 'Bank or M-Pesa paybill in the organisation’s name.',
          is_required: payoutType?.is_required ?? false,
          matchTitle: !payoutType,
        }
      : undefined;
  }, [documentTypes]);
  const reviewDocumentTypes = useMemo<ReviewDocumentType[]>(
    () =>
      !payoutDocumentType
        ? documentTypes
        : payoutDocumentType.matchTitle
          ? [...documentTypes, payoutDocumentType]
          : documentTypes.map(type =>
              type.uuid === payoutDocumentType.uuid ? payoutDocumentType : type
            ),
    [documentTypes, payoutDocumentType]
  );
  const requiredDocumentTypes = useMemo(
    () => reviewDocumentTypes.filter(documentType => documentType.is_required),
    [reviewDocumentTypes]
  );

  const application = useApplicationDraft({
    userUuid: user?.uuid,
    role: 'organisation',
    form,
    schema: organisationRegistrationSchema,
  });
  const [savedDocuments] = useQueries({
    queries: application.profileUuid
      ? [
          {
            ...getOrganisationDocumentsOptions({ path: { uuid: application.profileUuid } }),
            enabled: !!user?.uuid,
            staleTime: STALE_TIMES.entity,
            select: response => requireApiData(response),
            retry: false,
          },
        ]
      : [],
  });
  const hasFlaggedDocuments = (savedDocuments?.data ?? []).some(
    document => document.status === 'Changes Requested'
  );
  const reuploadDocuments = useMemo(() => {
    const documents = (savedDocuments?.data ?? []).filter(
      document => document.status !== 'Superseded'
    );
    return documents.filter(document => organisationDocumentReuploadMethod(document, documents));
  }, [savedDocuments?.data]);
  const needsReupload = (documentType: ReviewDocumentType) =>
    reuploadDocuments.some(
      document =>
        document.document_type_uuid === documentType.uuid &&
        (!documentType.matchTitle || document.title === documentType.name)
    );
  const validSavedDocuments = useMemo(
    () =>
      (savedDocuments?.data ?? []).filter(
        document =>
          document.status !== 'Changes Requested' &&
          document.status !== 'Superseded' &&
          document.status !== 'Rejected' &&
          document.status !== 'Expired' &&
          (!document.expiry_date ||
            String(localDate(document.expiry_date)) >= String(localDate(new Date())))
      ),
    [savedDocuments?.data]
  );
  const uploadedTypeIds = useMemo(
    () => new Set(validSavedDocuments.map(document => document.document_type_uuid).filter(Boolean)),
    [validSavedDocuments]
  );
  const isDocumentUploaded = (documentType: ReviewDocumentType) =>
    documentType.matchTitle
      ? validSavedDocuments.some(
          document =>
            document.document_type_uuid === documentType.uuid &&
            document.title === documentType.name
        )
      : uploadedTypeIds.has(documentType.uuid);
  const documentIssues = organisationDocumentIssues(
    reviewDocumentTypes,
    capturedDocuments,
    isDocumentUploaded,
    String(localDate(new Date()))
  );

  const latitudeWatch = useWatch({ control: form.control, name: 'latitude' });
  const longitudeWatch = useWatch({ control: form.control, name: 'longitude' });

  const watchedCoordinates = {
    latitude: normalizeCoordinateValue(latitudeWatch),
    longitude: normalizeCoordinateValue(longitudeWatch),
  };

  const uploadCapturedDocument = async (
    organisationUuid: string,
    documentType: ReviewDocumentType,
    key: string
  ) => {
    const document = capturedDocuments[key];
    if (!documentType.uuid || !document?.file || document.validationError)
      throw new Error('Select a valid document before uploading.');
    if (
      documentType.requires_expiry &&
      (!document.expiryDate || document.expiryDate < String(localDate(new Date())))
    )
      throw new Error('Enter a current expiry date before uploading.');
    const uploaded = requireApiData(
      await uploadOrganisationDocument.mutateAsync({
        path: { uuid: organisationUuid },
        body: { file: document.file },
        query: {
          document_type_uuid: documentType.uuid,
          title: document.title,
          description: document.description,
          expiry_date: document.expiryDate ? localDate(document.expiryDate) : undefined,
        },
      })
    );
    if (!uploaded.uuid)
      throw new Error(
        'The document upload was not confirmed. Reload your saved documents before trying again.'
      );
    setCapturedDocuments(current => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    await queryClient.invalidateQueries({
      queryKey: getOrganisationDocumentsQueryKey({ path: { uuid: organisationUuid } }),
    });
  };

  const uploadDocumentNow = async (key: string) => {
    if (!application.profileUuid || uploadingKey) return;
    const documentType = reviewDocumentTypes.find(
      (type, index) => getDocumentTypeKey(type, index) === key
    );
    if (!documentType) return;
    setUploadingKey(key);
    try {
      await uploadCapturedDocument(application.profileUuid, documentType, key);
      toast.success(`${getDocumentTypeLabel(documentType)} uploaded.`);
    } catch (error) {
      toast.error(
        getErrorMessage(
          error,
          'Unable to upload this document. Your file is still selected; please try again.'
        )
      );
    } finally {
      setUploadingKey(undefined);
    }
  };

  const uploadCapturedDocuments = async (organisationUuid: string) => {
    const failedLabels: string[] = [];
    for (const [index, documentType] of reviewDocumentTypes.entries()) {
      const key = getDocumentTypeKey(documentType, index);
      if (!capturedDocuments[key]?.file) continue;
      try {
        await uploadCapturedDocument(organisationUuid, documentType, key);
      } catch (error) {
        failedLabels.push(
          `${getDocumentTypeLabel(documentType)}: ${getErrorMessage(error, 'Upload failed')}`
        );
      }
    }
    return failedLabels;
  };

  const persistOrganisation = async (data: OrganisationRegistrationFormData) => {
    const body = buildOrganisationRegistrationPayload(data);
    const response = application.profileUuid
      ? await updateOrganisation.mutateAsync({ path: { uuid: application.profileUuid }, body })
      : await createOrganisation.mutateAsync({ body });
    requireApiSuccess(response);
    const uuid = acceptedProfileUuid({ data: response }) ?? application.profileUuid;
    if (!uuid) throw new Error('The organisation could not be saved. Please try again.');
    application.save(data, uuid, { submitted: false });
    queryClient.setQueryData(getOrganisationByUuidQueryKey({ path: { uuid } }), response);
    return uuid;
  };

  const continueStep = async () => {
    if (busy || unavailable) return;
    if (step === 1 ? !(await validateStepOne()) : !validateCapabilities()) return;
    try {
      await persistOrganisation(form.getValues());
      setStep(step === 1 ? 2 : 3);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Unable to save your organisation. Please try again.'));
    }
  };

  const handleSubmit = async (data: OrganisationRegistrationFormData) => {
    setSubmissionError('');
    if (
      application.isLoading ||
      application.isError ||
      savedDocuments?.isLoading ||
      savedDocuments?.isError
    ) {
      toast.error('Your saved application could not be loaded. Refresh to try again.');
      return;
    }
    if (!user?.uuid) {
      toast.error('User not found. Please try again.');
      return;
    }

    if (step !== 3) return;
    if (!(await validateStepOne())) {
      setStep(1);
      return;
    }
    if (!validateCapabilities()) {
      setStep(2);
      return;
    }
    if (documentTypesQuery.isError || documentTypesQuery.isPending) {
      toast.error('Load the verification checklist before submitting.');
      return;
    }
    if (hasFlaggedDocuments) {
      setSubmissionError(
        'Re-upload every document marked Changes Requested, including optional documents, before resubmitting.'
      );
      return;
    }
    if (documentIssues.length) {
      setSubmissionError('Complete the document requirements listed below, then submit again.');
      return;
    }

    try {
      const organisationUuid = await persistOrganisation(data);
      const failedLabels = await uploadCapturedDocuments(organisationUuid);

      await queryClient.invalidateQueries({
        predicate: query => isGeneratedOrganisationQueryKey(query.queryKey),
      });
      await queryClient.invalidateQueries({ queryKey: ['organization'] });
      await queryClient.invalidateQueries({ queryKey: ['profile'] });
      if (user.invalidateQuery) {
        await user.invalidateQuery();
      }

      await queryClient.invalidateQueries({
        queryKey: getOrganisationDocumentsQueryKey({ path: { uuid: organisationUuid } }),
      });
      if (failedLabels.length) {
        toast.error(
          `Could not upload ${failedLabels.join(', ')}. Your details are saved. Retry the remaining uploads to submit for review.`
        );
        return;
      }
      const verification =
        application.reviewStatus === 'changes_requested' || application.reviewStatus === 'rejected'
          ? await resubmitOrganisationApplication()
          : await requestVerification.mutateAsync({ path: { uuid: organisationUuid } });
      requireApiSuccess(verification);
      application.save(data, organisationUuid);
      await routeAfterDomainOnboarding(
        'organisation_user',
        'Organisation',
        path => router.replace(path),
        queryClient
      );
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to register organization. Please try again.');
      setSubmissionError(message);
      toast.error(message);
    }
  };

  const validateStepOne = async () => {
    const valid = await form.trigger([
      'name',
      'licence_no',
      'location',
      'description',
      'country',
      'latitude',
      'longitude',
    ]);
    const categoryValid = ORGANISATION_CATEGORIES.some(
      category => category === form.getValues('category')
    );
    if (!categoryValid)
      form.setError('category', { message: 'Select your organisation category.' });
    if (!form.getValues('is_representative'))
      form.setError('is_representative', {
        message: 'Confirm that you are an authorised representative.',
      });
    return valid && categoryValid && form.getValues('is_representative');
  };
  const validateCapabilities = () => {
    if (!form.getValues('capabilities').length) {
      form.setError('capabilities', { message: 'Select at least one activity.' });
      return false;
    }
    return true;
  };
  const busy =
    Boolean(uploadingKey) ||
    form.formState.isSubmitting ||
    createOrganisation.isPending ||
    updateOrganisation.isPending ||
    uploadOrganisationDocument.isPending ||
    requestVerification.isPending;
  const unavailable =
    application.isLoading ||
    application.isError ||
    savedDocuments?.isLoading ||
    savedDocuments?.isError;

  return (
    <div className='border-border/60 bg-card/80 mx-auto w-full max-w-4xl space-y-8 rounded-3xl border p-6 shadow-sm backdrop-blur-sm sm:p-8'>
      <ApplicationSubmissionDate
        submittedAt={application.submittedAt}
        isLoading={application.isLoading || savedDocuments?.isLoading}
        isError={application.isError || savedDocuments?.isError}
      />
      <div className='text-center'>
        <div className='bg-primary/10 text-primary ring-primary/20 mx-auto mb-4 flex size-16 items-center justify-center rounded-full ring-1'>
          <Building2 className='size-8' />
        </div>
        <h1 className='text-foreground mb-2 text-3xl font-bold'>Organisation registration</h1>
        <p className='text-muted-foreground'>
          Tell us about your organisation and submit its documents for review.
        </p>
      </div>

      {step === 3 && application.profileUuid ? (
        <div className='space-y-4'>
          {application.reviewReason ? (
            <p className='border-warning/30 bg-warning/5 rounded-md border p-4 text-sm'>
              {application.reviewReason}
            </p>
          ) : null}
          <OrganisationApplicationDocuments
            organisationUuid={application.profileUuid}
            mode='summary'
            disabled={busy || unavailable || application.reviewStatus === 'approved'}
          />
        </div>
      ) : null}
      <Form {...form}>
        <form
          onSubmit={event => {
            if (step !== 3) {
              event.preventDefault();
              void continueStep();
              return;
            }
            void form.handleSubmit(handleSubmit, errors => {
              setSubmissionError('Please correct the highlighted fields before submitting.');
              setStep(errors.capabilities ? 2 : 1);
            })(event);
          }}
          className='space-y-6'
          noValidate
        >
          {unavailable && (
            <Alert
              variant={application.isError || savedDocuments?.isError ? 'destructive' : 'default'}
            >
              <AlertTitle>
                {application.isError || savedDocuments?.isError
                  ? 'Unable to load your saved application'
                  : 'Loading your saved application…'}
              </AlertTitle>
              <AlertDescription>
                <p>
                  {application.isError || savedDocuments?.isError
                    ? 'Your entries are still here. Retry loading your saved details and documents before submitting.'
                    : 'Please wait while your saved details and documents are loaded.'}
                </p>
                {(application.isError || savedDocuments?.isError) && (
                  <Button
                    type='button'
                    variant='outline'
                    className='mt-2'
                    onClick={() => {
                      void application.refetch();
                      if (savedDocuments) void savedDocuments.refetch();
                    }}
                  >
                    Try again
                  </Button>
                )}
              </AlertDescription>
            </Alert>
          )}
          {submissionError && (
            <Alert variant='destructive'>
              <AlertTitle>Application not submitted</AlertTitle>
              <AlertDescription className='whitespace-pre-line'>{submissionError}</AlertDescription>
            </Alert>
          )}
          <fieldset disabled={busy || unavailable} className='min-w-0 space-y-6'>
            <div hidden={step !== 1} className='space-y-6'>
              <UserInfoCard user={user} />
              <Card>
                <CardHeader>
                  <CardTitle>Organisation information</CardTitle>
                  <CardDescription>Basic information about your organisation</CardDescription>
                </CardHeader>
                <CardContent className='space-y-4'>
                  <div className='grid gap-4 sm:grid-cols-2'>
                    <FormField
                      control={form.control}
                      name='name'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Registered organisation name *</FormLabel>
                          <FormControl>
                            <Input
                              {...field}
                              placeholder='Elimika Training Institute'
                              autoComplete='organization'
                            />
                          </FormControl>
                          <FormDescription>Official name of your organisation</FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name='licence_no'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>License number (optional)</FormLabel>
                          <FormControl>
                            <Input {...field} placeholder='REG-123456' />
                          </FormControl>
                          <FormDescription>Official license or registration number</FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name='category'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Organisation category *</FormLabel>
                          <Select
                            value={field.value}
                            onValueChange={value => {
                              field.onChange(value);
                              form.clearErrors('category');
                            }}
                          >
                            <FormControl>
                              <SelectTrigger className='w-full'>
                                <SelectValue placeholder='Select a category' />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {ORGANISATION_CATEGORIES.map(category => (
                                <SelectItem key={category} value={category}>
                                  {category}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <OrganisationCountryField
                      form={form}
                      label='Country of registration (optional)'
                      placeholder='Select country'
                    />
                  </div>
                  <FormField
                    control={form.control}
                    name='description'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Description</FormLabel>
                        <FormControl>
                          <Textarea
                            {...field}
                            rows={4}
                            placeholder='Describe your organisation, its mission, and its activities...'
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <OrganisationLocationField
                    form={form}
                    coordinates={watchedCoordinates}
                    label='Location (optional)'
                    description='Physical location or address of your organisation'
                    onSuggest={result => {
                      const feature = result.features[0];
                      const coordinates = feature?.properties?.coordinates;
                      const contextCountry = getContextCountryName(feature?.properties?.context);
                      if (
                        typeof coordinates?.latitude === 'number' &&
                        typeof coordinates?.longitude === 'number'
                      ) {
                        form.setValue('latitude', coordinates.latitude);
                        form.setValue('longitude', coordinates.longitude);
                      }
                      if (contextCountry) form.setValue('country', contextCountry);
                    }}
                  />

                  <FormField
                    control={form.control}
                    name='is_representative'
                    render={({ field }) => (
                      <FormItem className='bg-muted/60 rounded-lg p-4'>
                        <div className='flex items-start gap-3'>
                          <FormControl>
                            <Checkbox
                              checked={field.value}
                              onCheckedChange={checked => {
                                field.onChange(checked === true);
                                form.clearErrors('is_representative');
                              }}
                              className='mt-0.5'
                            />
                          </FormControl>
                          <FormLabel className='text-sm leading-6'>
                            I am an authorised representative of this organisation. Joining as staff
                            does not make you its legal owner.
                          </FormLabel>
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </CardContent>
              </Card>
            </div>
            <div hidden={step !== 2}>
              <Card>
                <CardHeader>
                  <CardTitle>
                    What will{' '}
                    <WatchedText control={form.control} name='name' fallback='your organisation' />{' '}
                    do on Sarafrika?
                  </CardTitle>
                  <CardDescription>
                    Organisation category describes what you are. Select the activities you want to
                    offer; access is subject to review.
                  </CardDescription>
                </CardHeader>
                <CardContent className='space-y-4'>
                  <FormField
                    control={form.control}
                    name='capabilities'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Select at least one activity *</FormLabel>
                        <div className='grid gap-3 sm:grid-cols-2'>
                          {ORGANISATION_CAPABILITIES.map(capability => {
                            const selected = field.value.includes(capability.id);
                            return (
                              <Button
                                key={capability.id}
                                type='button'
                                variant='outline'
                                aria-pressed={selected}
                                className={cn(
                                  'text-foreground hover:bg-muted/50 hover:text-foreground h-auto min-h-24 justify-start gap-3 p-4 text-left whitespace-normal transition-colors',
                                  selected && 'border-primary bg-primary/5 hover:bg-primary/10'
                                )}
                                onClick={() => {
                                  field.onChange(
                                    selected
                                      ? field.value.filter(value => value !== capability.id)
                                      : [...field.value, capability.id]
                                  );
                                  form.clearErrors('capabilities');
                                }}
                              >
                                <span className='bg-primary/10 text-primary grid size-10 shrink-0 place-items-center rounded-lg'>
                                  {capability.code}
                                </span>
                                <span className='flex-1'>
                                  <span className='block font-semibold'>{capability.title}</span>
                                  <span className='text-muted-foreground block text-sm font-normal'>
                                    {capability.description}
                                  </span>
                                </span>
                                {selected ? (
                                  <Check className='text-primary size-4 shrink-0' />
                                ) : null}
                              </Button>
                            );
                          })}
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {capabilities.includes('hire') ? (
                    <p className='bg-primary/5 text-primary rounded-lg p-3 text-sm'>
                      Hiring uses the Eneza employer experience with your Sarafrika identity.
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            </div>
            <div hidden={step !== 3} className='space-y-6'>
              <Card>
                <CardHeader>
                  <CardTitle>Evidence to prepare</CardTitle>
                  <CardDescription>
                    Attach the applicable evidence using the document upload controls below.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className='text-foreground list-disc space-y-3 pl-5 text-sm'>
                    <li>
                      <strong>Registration details:</strong> Certificate of incorporation or
                      registration.
                    </li>
                    <li>
                      <strong>Authorised representative:</strong> ID and letter of authority or
                      board resolution.
                    </li>
                    {needsPayout ? (
                      <li>
                        <strong>Payout details:</strong> Bank or M-Pesa paybill in the
                        organisation’s name.
                      </li>
                    ) : null}
                  </ul>
                </CardContent>
              </Card>
              {uploadedTypeIds.size > 0 ? (
                <Alert>
                  <FileCheck2 className='size-4' />
                  <AlertTitle>Previously uploaded documents retained</AlertTitle>
                  <AlertDescription>
                    Only missing, rejected or expired documents need to be uploaded again.
                    <ul className='mt-2 list-disc pl-5'>
                      {validSavedDocuments.map(document => (
                        <li key={document.uuid}>
                          {document.title || document.original_filename || 'Uploaded document'}
                        </li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              ) : null}
              {!documentTypesQuery.isPending &&
              !documentTypesQuery.isError &&
              !documentTypes.length ? (
                <Alert>
                  <AlertTitle>No documents requested</AlertTitle>
                  <AlertDescription>
                    There are no document uploads in your current verification checklist.
                  </AlertDescription>
                </Alert>
              ) : null}
              <ValidationDocumentsStep
                reuploads={
                  step === 3 && application.profileUuid && reuploadDocuments.length > 0 ? (
                    <OrganisationApplicationDocuments
                      organisationUuid={application.profileUuid}
                      mode='reuploads'
                      disabled={busy || unavailable || application.reviewStatus === 'approved'}
                    />
                  ) : null
                }
                capturedDocuments={capturedDocuments}
                isLoading={documentTypesQuery.isPending}
                documentTypesQueryError={documentTypesQuery.isError}
                onRetryDocumentTypes={() => documentTypesQuery.refetch()}
                onUpload={application.profileUuid ? key => void uploadDocumentNow(key) : undefined}
                uploadingKey={uploadingKey}
                requiredTypes={reviewDocumentTypes.filter(
                  documentType =>
                    documentType.reviewKey !== PAYOUT_DOCUMENT_KEY &&
                    !isDocumentUploaded(documentType) &&
                    !needsReupload(documentType)
                )}
                onCapture={(key, document) =>
                  setCapturedDocuments(current => ({ ...current, [key]: document }))
                }
                onRemove={key =>
                  setCapturedDocuments(current => {
                    const next = { ...current };
                    delete next[key];
                    return next;
                  })
                }
              />
              <Card>
                <CardHeader>
                  <CardTitle>Payout details</CardTitle>
                  <CardDescription>
                    Bank or M-Pesa paybill in the organisation’s name.
                  </CardDescription>
                </CardHeader>
                <CardContent className='space-y-4'>
                  {documentTypesQuery.isPending ? (
                    <Skeleton className='h-40 w-full' />
                  ) : !payoutDocumentType ? (
                    <p className='text-muted-foreground text-sm'>
                      Payout uploads will be available when a payout or supporting document type is
                      configured.
                    </p>
                  ) : needsReupload(payoutDocumentType) ? (
                    <p className='text-muted-foreground text-sm'>
                      Re-upload your payout details in the Verification checklist above.
                    </p>
                  ) : isDocumentUploaded(payoutDocumentType) ? (
                    <p className='text-success flex items-center gap-2 text-sm'>
                      <FileCheck2 className='size-4' /> Your previously uploaded payout details are
                      attached to this application.
                    </p>
                  ) : (
                    <ValidationDocumentRow
                      onUpload={
                        application.profileUuid ? key => void uploadDocumentNow(key) : undefined
                      }
                      uploadingKey={uploadingKey}
                      documentKey={PAYOUT_DOCUMENT_KEY}
                      documentType={payoutDocumentType}
                      capturedDocument={capturedDocuments[PAYOUT_DOCUMENT_KEY]}
                      onCapture={(key, document) =>
                        setCapturedDocuments(current => ({ ...current, [key]: document }))
                      }
                      onRemove={key =>
                        setCapturedDocuments(current => {
                          const next = { ...current };
                          delete next[key];
                          return next;
                        })
                      }
                    />
                  )}
                </CardContent>
              </Card>
              {requiredDocumentTypes.some(type => type.requires_expiry) ? (
                <p className='text-muted-foreground text-sm'>
                  Documents that expire must include a current expiry date before submission.
                </p>
              ) : null}
              {!!documentIssues.length && (
                <Card
                  role='alert'
                  className='border-destructive/50 bg-destructive/10 text-destructive rounded-lg border p-4'
                >
                  <CardTitle className='mb-1 leading-none font-medium tracking-tight'>
                    Documents to complete before submitting
                  </CardTitle>
                  <div className='text-sm'>
                    <ul className='list-disc space-y-1 pl-5'>
                      {documentIssues.map(issue => (
                        <li key={issue}>{issue}</li>
                      ))}
                    </ul>
                  </div>
                </Card>
              )}
              <p className='text-muted-foreground text-sm'>
                After submission, your application stays on the awaiting approval page while the
                team verifies your information and documents. Your workspace opens after approval.
              </p>
            </div>
            <div className='flex justify-between gap-3'>
              {step > 1 ? (
                <Button
                  type='button'
                  variant='outline'
                  onClick={() => {
                    setStep(current => (current === 3 ? 2 : 1));
                  }}
                >
                  <ArrowLeft className='size-4' /> Back
                </Button>
              ) : (
                <Button asChild variant='outline'>
                  <Link href='/onboarding'>
                    <ArrowLeft className='size-4' /> Profile selection
                  </Link>
                </Button>
              )}
              {step < 3 ? (
                <OrganisationContinueButton
                  control={form.control}
                  step={step}
                  disabled={busy || unavailable}
                  onContinue={continueStep}
                />
              ) : (
                <Button type='submit' disabled={busy || hasFlaggedDocuments}>
                  {busy ? <Spinner /> : <UploadCloud className='size-4' />}
                  {busy ? 'Submitting for review...' : 'Submit for review'}
                </Button>
              )}
            </div>
          </fieldset>
        </form>
      </Form>
    </div>
  );
}
