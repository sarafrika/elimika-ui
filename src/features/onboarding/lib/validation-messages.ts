type ValidationIssue = { path: (string | number)[]; message: string };

const FIELD_LABELS: Record<string, string> = {
  user_uuid: 'User profile',
  full_name: 'Full name',
  professional_headline: 'Professional headline',
  bio: 'Bio',
  website: 'Website',
  name: 'Organisation name',
  category: 'Organisation category',
  is_representative: 'Authorised representative confirmation',
  capabilities: 'Organisation capabilities',
};

export function getValidationMessages(issues: ValidationIssue[]) {
  return issues
    .filter(issue => issue.path[0] !== 'user_uuid')
    .map(issue => {
      const key = issue.path.map(String).join('.');
      const label =
        FIELD_LABELS[key] ?? key.replaceAll('_', ' ').replace(/^./, letter => letter.toUpperCase());
      if (issue.message === 'Required') return `${label} is required.`;
      if (issue.message.toLowerCase().startsWith(`${label.toLowerCase()} `)) return issue.message;
      return `${label}: ${issue.message}`;
    });
}
