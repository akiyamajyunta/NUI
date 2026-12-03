import { formatSharpFarAlignCompareReport } from '@/fusion/sharpFarAlignCompareReport';

import { formatSharpFarAlignCompareClipboard } from '@/fusion/sharpFarAlignCompareReport';

describe('formatSharpFarAlignCompareReport', () => {
  it('短縮診断風にフラグと totalMs を列挙', () => {
    const text = formatSharpFarAlignCompareReport(3, [
      { sharpFarAfterAlign: false, totalMs: 2100.4 },
      { sharpFarAfterAlign: true, totalMs: 2350.9 },
    ]);
    expect(text).toContain('=== FAR鮮鋭度 本番比較 ===');
    expect(text).toContain('#03');
    expect(text).toContain('sharpFarAfterAlign OFF / 合成 total 2100ms');
    expect(text).toContain('sharpFarAfterAlign ON / 合成 total 2351ms');
  });

  it('クリップボード用に短縮診断と領域座標を連結', () => {
    const out = formatSharpFarAlignCompareClipboard(
      '=== 診断（短縮） ===\n撮影 900ms',
      3,
      [
        { sharpFarAfterAlign: false, totalMs: 1000 },
        { sharpFarAfterAlign: true, totalMs: 1100 },
      ],
      [{ id: 'face', label: '顔窓', x: 10, y: 20, width: 100, height: 120 }],
    );
    expect(out).toContain('=== 診断（短縮） ===');
    expect(out).toContain('顔窓 x=10 y=20 w=100 h=120');
    expect(out).toContain('OFF / 合成 total 1000ms');
  });
});