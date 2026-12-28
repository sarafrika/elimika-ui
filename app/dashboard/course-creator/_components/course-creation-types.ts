import z from 'zod';
import { coursePrerequisiteTypes } from '@/lib/course-setup';
import { CourseStatus } from '@/lib/course-status';
export const MAX_VIDEO_SIZE_MB = 150; // Adjust according to your backend limit
export const MAX_VIDEO_SIZE_BYTES = MAX_VIDEO_SIZE_MB * 1024 * 1024;

export const requirementTypes = ['material', 'equipment', 'facility', 'other'] as const;
export const providedByOptions = [
  'course_creator',
  'instructor',
  'organisation',
  'student',
] as const;
export const courseCreationSchema = z.object({
  name: z.string().min(1, 'Course name is required'),
  course_code: z.string().trim().refine(
    value => value === '' || /^[A-Za-z0-9-]{2,30}$/.test(value),
    'Course code must be 2-30 letters, digits or hyphens'
  ).optional(),
  status: z.nativeEnum(CourseStatus).default(CourseStatus.DRAFT),
  description: z.string().min(10, 'Course description is required'),
  objectives: z
    .string()
    .min(10, 'Course objectives is required')
    .max(999, 'Objectives must not exceed 1000 characters'),
  thumbnail_url: z.unknown().optional(),
  banner_url: z.unknown().optional(),
  intro_video_url: z.unknown().optional(),
  is_free: z.boolean().default(false),
  currency: z.string().optional(),
  prerequisites: z.string().max(999, 'Objectives must not exceed 1000 characters'),
  prerequisite_type: z.enum(coursePrerequisiteTypes).default('NONE'),
  categories: z.string().array(),
  difficulty: z.string().min(1, 'Please select a difficulty level'),
  class_limit: z.coerce.number().min(1, 'Class limit must be at least 1'),
  age_lower_limit: z.coerce.number().optional(),
  age_upper_limit: z.coerce.number().optional(),
  // The studio's descriptive course details (item 6 of the client's feedback of 25 December).
  course_type: z.enum(['SHORT_COURSE', 'ACADEMIC', 'VOCATIONAL', 'PROFESSIONAL_DEVELOPMENT']).optional(),
  target_audience: z.string().max(500, 'Target audience must not exceed 500 characters').optional(),
  instructor_requirements: z.string().max(4000, 'Instructor requirements must not exceed 4000 characters').optional(),
  certification: z.string().max(255, 'Certification must not exceed 255 characters').optional(),
  governing_body: z.string().max(255, 'Governing body must not exceed 255 characters').optional(),
  visibility: z.enum(['PRIVATE', 'UNLISTED', 'PUBLIC']).optional(),
  licensing_terms: z.string().max(1000, 'Licensing terms must not exceed 1000 characters').optional(),
  duration_hours: z.coerce.number().optional(),
  duration_minutes: z.coerce.number().min(0, 'minutes must be between 0 and 59'),
  minimum_training_fee: z.coerce.number().min(0, 'Minimum training fee must be zero or greater'),
  creator_share_percentage: z.coerce
    .number()
    .min(0, 'Creator share must be at least 0%')
    .max(100, 'Creator share cannot exceed 100%'),
  instructor_share_percentage: z.coerce
    .number()
    .min(0, 'Instructor share must be at least 0%')
    .max(100, 'Instructor share cannot exceed 100%'),
  revenue_share_notes: z.string().max(500).optional(),
  training_requirement: z
    .object({
      name: z.string().optional(),
      description: z.string().optional(),
      requirement_type: z.string().optional(),
      quantity: z.number().optional(),
      unit: z.string().optional(),
      provided_by: z.string().optional(),
      is_mandatory: z.boolean().optional(),
    })
    .optional(),
  welcome_message: z.string().max(300).optional(),
  theme_color: z.string().optional(),
  coupon_code: z.string().optional(),
  access_duration: z.string().optional(),
  org_access: z
    .object({
      educational: z.boolean().optional(),
      corporate: z.boolean().optional(),
      non_profit: z.boolean().optional(),
      individual: z.boolean().optional(),
    })
    .optional(),
  learning_rules: z
    .object({
      completion_rules_enabled: z.boolean().default(false),
      drip_schedule_enabled: z.boolean().default(false),
      prerequisites_required: z.boolean().default(false),
    })
    .default({
      completion_rules_enabled: false,
      drip_schedule_enabled: false,
      prerequisites_required: false,
    }),
  compliance: z
    .object({
      copyright_confirmed: z.boolean().default(false),
      accessibility_captions: z.boolean().default(false),
      certificate_enabled: z.boolean().default(false),
    })
    .default({
      copyright_confirmed: false,
      accessibility_captions: false,
      certificate_enabled: false,
    }),
  language: z.string().optional(),
});

export const emptyRequirement = {
  uuid: '',
  requirement_type: requirementTypes[0] || '',
  name: '',
  description: '',
  quantity: 0,
  unit: '',
  provided_by: providedByOptions[0] || '',
  is_mandatory: false,
};

export type CourseCreationFormValues = z.infer<typeof courseCreationSchema> & {
  [key: string]: unknown;
};

export const CURRENCIES = {
  KES: 'KES',
} as const;
