export interface AnchorRectLike {
  left: number;
  top: number;
  bottom: number;
  width?: number;
}

export interface AnchoredPopoverBoundsInput {
  anchorRect: AnchorRectLike | null;
  viewportWidth: number;
  viewportHeight: number;
  preferredWidth: number;
  preferredMaxHeight: number;
  margin?: number;
  gap?: number;
  preferPlacement?: 'above' | 'below';
  alignOffsetRatio?: number;
}

export interface AnchoredPopoverBounds {
  left: number;
  top?: number;
  bottom?: number;
  maxWidth: number;
  maxHeight: number;
  placement: 'above' | 'below';
}

export function computeAnchoredPopoverBounds({
  anchorRect,
  viewportWidth,
  viewportHeight,
  preferredWidth,
  preferredMaxHeight,
  margin = 12,
  gap = 8,
  preferPlacement = 'above',
  alignOffsetRatio = 0.22,
}: AnchoredPopoverBoundsInput): AnchoredPopoverBounds {
  const safeVw = Math.max(240, Math.round(viewportWidth));
  const safeVh = Math.max(240, Math.round(viewportHeight));
  const maxWidth = Math.max(180, safeVw - margin * 2);
  const effectiveWidth = Math.min(preferredWidth, maxWidth);

  const rawLeft = anchorRect
    ? anchorRect.left - Math.round(effectiveWidth * alignOffsetRatio)
    : Math.round((safeVw - effectiveWidth) / 2);

  const left = Math.max(margin, Math.min(safeVw - effectiveWidth - margin, Math.round(rawLeft)));

  if (!anchorRect) {
    const maxHeight = Math.max(140, Math.min(preferredMaxHeight, safeVh - margin * 2));
    if (preferPlacement === 'below') {
      return { left, top: margin, maxWidth, maxHeight, placement: 'below' };
    }
    return { left, bottom: margin, maxWidth, maxHeight, placement: 'above' };
  }

  const spaceAbove = Math.max(0, Math.floor(anchorRect.top - gap - margin));
  const spaceBelow = Math.max(0, Math.floor(safeVh - anchorRect.bottom - gap - margin));
  const threshold = Math.min(240, preferredMaxHeight);

  const placeBelow =
    preferPlacement === 'below'
      ? spaceBelow >= threshold || spaceBelow >= spaceAbove
      : spaceAbove < threshold && spaceBelow > spaceAbove;

  if (placeBelow) {
    const rawTop = Math.round(anchorRect.bottom + gap);
    const maxHeight = Math.max(140, Math.min(preferredMaxHeight, spaceBelow));
    const top = Math.max(margin, Math.min(safeVh - margin - maxHeight, rawTop));
    return { left, top, maxWidth, maxHeight, placement: 'below' };
  }

  const rawBottom = Math.round(safeVh - anchorRect.top + gap);
  const maxHeight = Math.max(140, Math.min(preferredMaxHeight, spaceAbove));
  const bottom = Math.max(margin, Math.min(safeVh - margin - maxHeight, rawBottom));
  return { left, bottom, maxWidth, maxHeight, placement: 'above' };
}
