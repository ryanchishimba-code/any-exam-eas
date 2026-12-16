/**
 * A locked full exam hides coaching lines and content-area names.
 * Those lines tell the student how they are doing, or name the area of the item.
 */
export function examHeaderShowsStudyHints(config: {
  liveAdaptive?: boolean;
  nclexExamMode?: boolean;
}): boolean {
  return !(config.liveAdaptive || config.nclexExamMode);
}
