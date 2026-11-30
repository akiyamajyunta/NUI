import { ensureFileUriForMediaLibrary } from '@/imaging/mediaLibraryUri';

describe('ensureFileUriForMediaLibrary', () => {
  it('絶対パスを file:// に揃える', () => {
    expect(ensureFileUriForMediaLibrary('/data/user/0/x/cache/a.jpg')).toBe(
      'file:///data/user/0/x/cache/a.jpg',
    );
  });

  it('既存 file:// を正規化', () => {
    expect(ensureFileUriForMediaLibrary('file:///data/user/0/a.jpg')).toBe(
      'file:///data/user/0/a.jpg',
    );
  });
});