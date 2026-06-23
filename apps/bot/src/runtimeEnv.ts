export function applyProjectRuntimeOverrides(
  targetEnv: NodeJS.ProcessEnv,
  projectRuntimeOverrides: Record<string, string>,
  inheritedEnv: NodeJS.ProcessEnv
) {
  Object.assign(targetEnv, projectRuntimeOverrides);
  Object.assign(targetEnv, inheritedEnv);
}

export function mergeProjectRuntimeEnv(
  currentEnv: NodeJS.ProcessEnv,
  projectRuntimeOverrides: Record<string, string>,
  inheritedEnv: NodeJS.ProcessEnv
) {
  return {
    ...currentEnv,
    ...projectRuntimeOverrides,
    ...inheritedEnv
  };
}
