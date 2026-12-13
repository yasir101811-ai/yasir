export const MAX_PROJECT_CHARACTERS = 500;

/**
 * Calculate the project-wide character total inside the save transaction.
 * The persisted counter and the currently loaded roster are both considered,
 * so a stale or under-counted counter cannot bypass the project limit.
 */
export function getProjectCharacterCountAfterAdd(
  storedCount: unknown,
  existingCharacterCount: number,
  additions: number
): number {
  if (!Number.isSafeInteger(existingCharacterCount) || existingCharacterCount < 0) {
    throw new Error('The existing project character count is invalid. No analysis changes were saved.');
  }
  if (!Number.isSafeInteger(additions) || additions < 0) {
    throw new Error('The number of new characters is invalid. No analysis changes were saved.');
  }

  const parsedStoredCount = Number(storedCount) || 0;
  const currentCount = Math.max(parsedStoredCount, existingCharacterCount);
  if (!Number.isSafeInteger(currentCount) || currentCount < 0 || currentCount + additions > MAX_PROJECT_CHARACTERS) {
    throw new Error(
      `This project can contain at most ${MAX_PROJECT_CHARACTERS} characters. It currently has ${currentCount}, and this analysis would add ${additions}. No analysis changes were saved.`
    );
  }
  return currentCount + additions;
}
