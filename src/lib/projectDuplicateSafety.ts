export interface ProjectDuplicateMediaCheck {
  assetCount: number;
  hasCharacterMediaRefs: boolean;
  hasSceneMediaRefs: boolean;
  hasStorySourceAsset: boolean;
}

export function assertProjectMediaCanBeDuplicated(check: ProjectDuplicateMediaCheck): void {
  if (!Number.isSafeInteger(check.assetCount) || check.assetCount < 0) {
    throw new Error('Project asset count is invalid.');
  }
  if (
    check.assetCount > 0 ||
    check.hasCharacterMediaRefs ||
    check.hasSceneMediaRefs ||
    check.hasStorySourceAsset
  ) {
    throw new Error(
      'This project contains media files or saved media references. Duplicate is paused to prevent broken links; use verified ZIP Export and Restore to make a complete media copy.'
    );
  }
}
