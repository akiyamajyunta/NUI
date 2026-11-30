/** Android MediaStore 用: `file:///…` 形式に揃える */
export function ensureFileUriForMediaLibrary(localPathOrUri: string): string {
  const path = localPathOrUri.replace(/^file:\/\//, '');
  if (!path) throw new Error('保存パスが空です');
  return path.startsWith('/') ? `file://${path}` : `file:///${path}`;
}