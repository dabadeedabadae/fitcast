export type WearerSide = 'left' | 'right';
export type ImageSide = 'image_left' | 'image_right';
export type GarmentView = 'front' | 'back';

export const WEARER_SIDE_X_SIGN: Record<WearerSide, 1 | -1> = { left: 1, right: -1 };

export function wearerSideFromX(x: number): WearerSide | null {
  if (x > 0) return 'left';
  if (x < 0) return 'right';
  return null;
}

export function oppositeSide(s: WearerSide): WearerSide {
  return s === 'left' ? 'right' : 'left';
}

export function imageSideToWearerSide(side: ImageSide, view: GarmentView, mirrored = false): WearerSide {
  let flip = view === 'front';
  if (mirrored) flip = !flip;
  const asIs: WearerSide = side === 'image_left' ? 'left' : 'right';
  return flip ? oppositeSide(asIs) : asIs;
}

export function wearerSideToImageSide(side: WearerSide, view: GarmentView, mirrored = false): ImageSide {
  const l = imageSideToWearerSide('image_left', view, mirrored);
  return l === side ? 'image_left' : 'image_right';
}

export function sideName<B extends string>(base: B, side: WearerSide): `${B}_${WearerSide}` {
  return `${base}_${side}`;
}
