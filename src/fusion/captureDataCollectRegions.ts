import {
  computeSubjectCropRect,
  type SubjectCropRect,
} from '@/imaging/diagnosticSubjectCropCore';
import type { NormalizedPoint } from '@/types';

export type CaptureCollectRegionId = 'face' | 'rightEar' | 'headPeriphery';

export type CaptureCollectRegion = {
  id: CaptureCollectRegionId;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

function clampRect(rect: SubjectCropRect, imgW: number, imgH: number): SubjectCropRect {
  let { x, y, width, height } = rect;
  width = Math.max(1, Math.min(width, imgW));
  height = Math.max(1, Math.min(height, imgH));
  x = Math.min(imgW - width, Math.max(0, Math.round(x)));
  y = Math.min(imgH - height, Math.max(0, Math.round(y)));
  return { x, y, width, height };
}

function faceRegion(imgW: number, imgH: number, point: NormalizedPoint): CaptureCollectRegion {
  const rect = computeSubjectCropRect(imgW, imgH, point);
  return { id: 'face', label: '顔窓', ...rect };
}

/** 被写体点の右外側（診断用・固定比率） */
function rightEarRegion(imgW: number, imgH: number, point: NormalizedPoint): CaptureCollectRegion {
  const side = Math.round(Math.min(imgW, imgH) * 0.16);
  const cx = point.x * (imgW - 1);
  const cy = point.y * (imgH - 1);
  const rect = clampRect(
    {
      x: Math.round(cx + side * 0.45),
      y: Math.round(cy - side * 0.35),
      width: side,
      height: side,
    },
    imgW,
    imgH,
  );
  return { id: 'rightEar', label: '右耳', ...rect };
}

/** 頭頂〜外周（診断用・固定比率） */
function headPeripheryRegion(imgW: number, imgH: number, point: NormalizedPoint): CaptureCollectRegion {
  const side = Math.round(Math.min(imgW, imgH) * 0.22);
  const cx = point.x * (imgW - 1);
  const cy = point.y * (imgH - 1);
  const rect = clampRect(
    {
      x: Math.round(cx - side * 0.35),
      y: Math.round(cy - side * 1.05),
      width: side,
      height: side,
    },
    imgW,
    imgH,
  );
  return { id: 'headPeriphery', label: '頭の外周', ...rect };
}

export function planCaptureDataCollectRegions(
  imgW: number,
  imgH: number,
  subjectPoint: NormalizedPoint,
): CaptureCollectRegion[] {
  return [
    faceRegion(imgW, imgH, subjectPoint),
    rightEarRegion(imgW, imgH, subjectPoint),
    headPeripheryRegion(imgW, imgH, subjectPoint),
  ];
}