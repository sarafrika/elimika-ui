export type RubricGradeSelections = Record<string, string>;

/** A task's share per criterion (percent); criteria absent from it are not marked on this task. */
export type RubricCriteriaWeights = Record<string, number>;

type ScoringMatrix = {
  criteria: ReadonlyArray<{ uuid?: string }>;
  scoring_levels: ReadonlyArray<{ uuid?: string; points: number }>;
};

/**
 * The workbook rule: each criterion adds its selected level's points, out of the rubric's own maximum
 * (top level x criteria). Never scaled to another maximum; the server keeps the same plain sum.
 *
 * With `weights` (a task-specific selection), only the weighted criteria count and each contributes
 * `weight/100 × points` out of `weight/100 × top points`, so the percentage is the weighted average of
 * the ratings, as the server computes it.
 */
export function calculateRubricGrade(
  matrix: ScoringMatrix,
  selections: RubricGradeSelections,
  weights?: RubricCriteriaWeights
) {
  const { scoring_levels: levels } = matrix;
  const criteria = weights
    ? matrix.criteria.filter(criterion => criterion.uuid && weights[criterion.uuid] != null)
    : matrix.criteria;
  const validLevels = levels.filter(level => Number.isFinite(level.points) && level.points >= 0);
  const highestPoints = validLevels.reduce((highest, level) => Math.max(highest, level.points), 0);
  const share = (criterion: { uuid?: string }) =>
    weights && criterion.uuid ? (weights[criterion.uuid] ?? 0) / 100 : 1;
  const rawMaximum = criteria.reduce((sum, criterion) => sum + share(criterion) * highestPoints, 0);
  const isValid =
    criteria.length > 0 &&
    criteria.every(criterion => Boolean(criterion.uuid)) &&
    new Set(criteria.map(criterion => criterion.uuid)).size === criteria.length &&
    levels.length > 0 &&
    levels.length === validLevels.length &&
    levels.every(level => Boolean(level.uuid)) &&
    new Set(levels.map(level => level.uuid)).size === levels.length &&
    Number.isFinite(rawMaximum) &&
    rawMaximum > 0;
  let rawScore = 0;
  let gradedCriteria = 0;
  for (const criterion of criteria) {
    const levelId = criterion.uuid ? selections[criterion.uuid] : undefined;
    const level = levelId ? validLevels.find(item => item.uuid === levelId) : undefined;
    if (level) {
      rawScore += share(criterion) * level.points;
      gradedCriteria += 1;
    }
  }
  const ratio = isValid ? rawScore / rawMaximum : 0;
  return {
    isValid,
    rawScore,
    rawMaximum,
    maxScore: rawMaximum,
    // Keep floating-point artifacts out of saved grades.
    totalScore: isValid ? Math.round(rawScore * 100) / 100 : 0,
    percentage: Math.round(ratio * 100),
    gradedCriteria,
    allRowsGraded: isValid && gradedCriteria === criteria.length,
    /** The criteria this task is marked on, in matrix order. */
    criteria,
  };
}
