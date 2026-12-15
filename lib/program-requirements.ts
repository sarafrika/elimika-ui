import type { ProvidedByEnum } from '@/services/client/types.gen';

export function writeRequirementText(resource: {
  name: string;
  requirement_type: string;
  quantity: string;
  unit: string;
  description?: string;
}) {
  const description = resource.description?.trim();
  return `Name: ${resource.name.trim()}\nType: ${resource.requirement_type}\nQuantity: ${resource.quantity || '0'}\nUnit: ${resource.unit}${description ? `\nDescription: ${description}` : ''}`;
}

/** Program requirement types identify the provider, rather than the resource type. */
export function programRequirementProvider(value: string | null | undefined): ProvidedByEnum | undefined {
  switch (value?.trim().toUpperCase()) {
    case 'TRAINING_CENTER':
      return 'organisation';
    case 'INSTRUCTOR':
      return 'instructor';
    case 'STUDENT':
      return 'student';
    default:
      return undefined;
  }
}

export function readProgramRequirementText(text: string) {
  const match = /^Name:\s*([\s\S]*?)\r?\nType:\s*([^\r\n]+)\r?\nQuantity:\s*([^\r\n]+)\r?\nUnit:\s*([^\r\n]+)(?:\r?\nDescription:\s?([\s\S]*))?$/i.exec(
    text.trim()
  );
  return {
    name: match?.[1] ?? text,
    requirement_type: match?.[2]?.trim().toLowerCase() ?? 'material',
    quantity: match?.[3] ?? '0',
    unit: match?.[4] ?? 'pieces',
    description: match?.[5] ?? '',
    is_mandatory: true,
  };
}

