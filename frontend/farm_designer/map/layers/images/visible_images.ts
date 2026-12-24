import { TaggedImage } from "farmbot";
import type { TaggedImagePlus } from "./image_layer";
import {
  attachmentInfo, cropAmount, imageSizeCheck, isRotated, largeCrop,
  mapImageSize, rotated90degrees,
} from "./map_image";

export const CIRCLE_MASK_SIZE = 64;

interface Placement {
  centerX: number;
  centerY: number;
  imageScale: number;
  imageRotation: number;
  crop: boolean;
  turn?: boolean;
  svgSwap?: boolean;
  mirrored: boolean;
}

interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

// Subtract each overlapping rectangle, checking only the strips left exposed.
// A photo can be entirely covered by several others with no single full cover.
const covered = (area: Rect, covers: Rect[], start = 0): boolean => {
  const { left, right, top, bottom } = area;
  for (let i = start; i < covers.length; i++) {
    const c = covers[i];
    if (c.left >= right || c.right <= left ||
      c.top >= bottom || c.bottom <= top) { continue; }
    const band = { left: Math.max(left, c.left), right: Math.min(right, c.right) };
    return (c.left <= left || covered({ ...area, right: c.left }, covers, i + 1))
      && (c.right >= right || covered({ ...area, left: c.right }, covers, i + 1))
      && (c.top <= top || covered({ ...band, top, bottom: c.top }, covers, i + 1))
      && (c.bottom >= bottom ||
        covered({ ...band, top: c.bottom, bottom }, covers, i + 1));
  }
  return false;
};

const rect = (x: number, y: number, w: number, h: number): Rect => ({
  left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2,
});

// Before attachment dimensions were recorded, calibration only guaranteed
// either orientation within five pixels of the expected center on each axis.
const calibratedBounds = (x: number, y: number, p: Placement) => {
  const { centerX, centerY, imageScale } = p;
  if (!centerX || !centerY || p.imageRotation || p.svgSwap) { return; }
  const min = (Math.min(centerX, centerY) * 2 - 10) * imageScale - 2;
  const max = (Math.max(centerX, centerY) * 2 + 10) * imageScale + 2;
  if (min > 0) {
    return { group: "", outer: rect(x, y, max, max), inner: rect(x, y, min, min) };
  }
};

const bounds = (image: TaggedImage, p: Placement) => {
  const { x, y, name } = image.body.meta;
  if (x == undefined || y == undefined ||
    !Number.isFinite(x) || !Number.isFinite(y)) { return; }
  const info = attachmentInfo(image);
  if (!info?.width || !info.height) { return calibratedBounds(x, y, p); }
  const { width, height } = info;
  if (!(width > 0 && height > 0) || !imageSizeCheck({ width, height },
    { x: String(p.centerX), y: String(p.centerY) })) { return; }
  const angle = isRotated(name) ? 0 : p.imageRotation;
  return photoBounds(x, y, width, height, angle, p);
};

// The SVG clip rotates back to the map axes. For extreme aspect ratios
// the source can fall short of a corner. Only identical clips then match.
const svgCrop = (x: number, y: number, width: number, height: number,
  angle: number, crop: number, group: string) => {
  const trim = cropAmount(crop, { width, height });
  const w = Math.round(width - trim);
  const h = Math.round(height - trim);
  if (w <= 0 || h <= 0) { return; }
  const turn = rotated90degrees(angle);
  const residual = angle - (turn ? 90 : 0);
  const radians = residual * Math.PI / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  // Allow one unit per edge for rounding the pivot and half for the clip.
  const fits = !(residual % 360) && w <= width && h <= height ||
    w * cos + h * sin + 3 <= width && w * sin + h * cos + 3 <= height;
  const area = turn ? rect(x, y, h, w) : rect(x, y, w, h);
  return { group: fits ? group : [group, x, y].join(), inner: area, outer: area };
};

const photoBounds = (x: number, y: number, width: number, height: number,
  angle: number, p: Placement) => {
  const crop = p.crop ? p.imageRotation : 0;
  // The SVG transform origin rounds to whole units, so only compare photos
  // that share the same pivot and orientation.
  const group = p.svgSwap != undefined ? [width, height, angle].join() : "";
  if (largeCrop(crop)) {
    // Allow for the rotated mask's border texels and SVG pivot rounding.
    const side = Math.min(width, height) * p.imageScale;
    const texel = side / CIRCLE_MASK_SIZE;
    const outer = side + Math.SQRT2 * texel + 4;
    const inner = (side - 4 * texel) / Math.SQRT2 - 4;
    return { group, outer: rect(x, y, outer, outer),
      inner: inner > 0 && rect(x, y, inner, inner) };
  }
  const trim = cropAmount(crop, { width, height });
  const { x: w, y: h } = group
    ? mapImageSize(width, height, p.imageScale)
    : {
      x: Math.max(1, width - trim) * p.imageScale,
      y: Math.max(1, height - trim) * p.imageScale,
    };
  if (group && crop) { return svgCrop(x, y, w, h, angle, crop, group); }
  // Work in camera coordinates so equally rotated photos remain rectangles.
  const turn = !!(angle % 180) != !!p.turn;
  if (!(angle % 90)) {
    const area = turn ? rect(x, y, h, w) : rect(x, y, w, h);
    return { group, outer: area, inner: area };
  }
  const radians = (p.mirrored ? -angle : angle) * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const area = rect(x * cos + y * sin, y * cos - x * sin,
    p.turn ? h : w, p.turn ? w : h);
  return { group: group + "rotated", inner: area, outer: area };
};

// Input and output are in paint order. Only opaque photos above a placement
// can hide it. Recalculate from the filtered stack on every visibility change.
export const visibleImages = (images: TaggedImagePlus[], placement: Placement,
  failed: ReadonlySet<string>, hovered?: number) => {
  if (!(placement.imageScale > 0)) { return images; }
  const groups = new Map<string, Rect[]>();
  const visible: TaggedImagePlus[] = [];
  for (let i = images.length - 1; i >= 0; i--) {
    const image = images[i];
    const box = bounds(image, placement);
    if (box) {
      const covers = groups.get(box.group) ?? [];
      if (!image.highlighted && covered(box.outer, covers)) { continue; }
      if (box.inner && (!hovered || hovered == image.body.id)
        && attachmentInfo(image)?.content_type == "image/jpeg"
        && !failed.has(image.body.attachment_url)) {
        covers.push(box.inner);
        groups.set(box.group, covers);
      }
    }
    visible.push(image);
  }
  return visible.reverse();
};
