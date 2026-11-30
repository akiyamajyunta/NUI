import type { NearPreloadClearReason } from '@/types';

export function clearReasonLabel(reason: NearPreloadClearReason): string {
  switch (reason) {
    case 're_shutter':
      return '再撮影開始';
    case 'result_unmount':
      return '結果画面アンマウント';
    case 'home_screen':
      return 'ホーム画面表示';
    case 'superseded':
      return '新しいプリロードで上書き';
    case 'none':
      return 'なし';
    default:
      return reason;
  }
}