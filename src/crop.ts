export type Crop = { x: number; y: number; width: number; height: number };
export type Dimensions = { width: number; height: number };
export type IconId = "icon1" | "icon2";
export type CropPair = Record<IconId, Crop>;
export type CropRatios = Record<IconId, number | null>;
export type JoinedLayout = { axis: "x" | "y"; first: IconId };
export const ICON_IDS: IconId[] = ["icon1", "icon2"];
export const ASPECTS = [1, 3 / 4, 4 / 3, 9 / 16, 16 / 9];
export const ASPECT_LABELS = ["1:1", "3:4", "4:3", "9:16", "16:9"];

export function fitCrop(crop: Crop, bounds: Dimensions, ratio?: number): Crop {
  if (!bounds.width || !bounds.height) return crop;
  let width = Math.max(1, crop.width);
  let height = Math.max(1, crop.height);
  if (ratio && Number.isFinite(ratio) && ratio > 0) {
    height = width / ratio;
    const scale = Math.min(1, bounds.width / width, bounds.height / height);
    width *= scale;
    height *= scale;
  }
  width = Math.max(1, Math.min(bounds.width, Math.round(width)));
  height = Math.max(1, Math.min(bounds.height, Math.round(height)));
  return {
    width,
    height,
    x: Math.max(0, Math.min(bounds.width - width, Math.round(crop.x))),
    y: Math.max(0, Math.min(bounds.height - height, Math.round(crop.y))),
  };
}

export function cropsOverlap(a: Crop, b: Crop) {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

function fitInArea(crop: Crop, area: Crop, ratio: number | null) {
  const fitted = fitCrop(
    { ...crop, x: crop.x - area.x, y: crop.y - area.y },
    area,
    ratio ?? undefined,
  );
  return { ...fitted, x: fitted.x + area.x, y: fitted.y + area.y };
}

function edgeDistance(a: Crop, b: Crop) {
  return (
    (a.x - b.x) ** 2 +
    (a.y - b.y) ** 2 +
    (a.x + a.width - b.x - b.width) ** 2 +
    (a.y + a.height - b.y - b.height) ** 2
  );
}

export function constrainCrop(
  crop: Crop,
  previous: Crop,
  other: Crop,
  bounds: Dimensions,
  ratio: number | null,
) {
  if (!cropsOverlap(crop, other)) return crop;
  const right = other.x + other.width;
  const bottom = other.y + other.height;
  const sides = [
    { x: 0, y: 0, width: other.x, height: bounds.height },
    { x: right, y: 0, width: bounds.width - right, height: bounds.height },
    { x: 0, y: 0, width: bounds.width, height: other.y },
    { x: 0, y: bottom, width: bounds.width, height: bounds.height - bottom },
  ];
  const resizing = crop.width !== previous.width || crop.height !== previous.height;
  const target = resizing ? { ...crop, x: previous.x, y: previous.y } : crop;
  let closest = previous;
  let distance = Infinity;
  // Use only sides the crop already occupies, so it stops at the other crop's edge.
  for (const side of sides) {
    const sideRight = side.x + side.width;
    const sideBottom = side.y + side.height;
    if (
      previous.x < side.x ||
      previous.x + previous.width > sideRight ||
      previous.y < side.y ||
      previous.y + previous.height > sideBottom
    ) continue;
    const area = resizing
      ? { x: target.x, y: target.y, width: sideRight - target.x, height: sideBottom - target.y }
      : side;
    const fitted = fitInArea(target, area, ratio);
    const nextDistance = edgeDistance(fitted, target);
    if (nextDistance < distance) {
      closest = fitted;
      distance = nextDistance;
    }
  }
  return closest;
}

export function separateCrops(
  crops: CropPair,
  bounds: Dimensions,
  ratios: CropRatios,
) {
  if (!cropsOverlap(crops.icon1, crops.icon2)) return crops;
  let closest = crops;
  let distance = Infinity;
  const axes = [["x", "width"], ["y", "height"]] as const;
  for (const [position, size] of axes) {
    const length = bounds[size];
    if (length < 2) continue;
    const center = (crop: Crop) => crop[position] + crop[size] / 2;
    const [first, second] =
      center(crops.icon1) <= center(crops.icon2) ? ICON_IDS : ["icon2", "icon1"] as const;
    const a = crops[first];
    const b = crops[second];
    const combined = a[size] + b[size];
    // Keep both sizes if they fit along this axis, otherwise share the space proportionally.
    const split = combined <= length
      ? Math.max(
          a[size],
          Math.min(length - b[size], Math.round((a[position] + a[size] + b[position]) / 2)),
        )
      : Math.max(1, Math.min(length - 1, Math.round(length * a[size] / combined)));
    const area = { x: 0, y: 0, ...bounds };
    const firstCrop = fitInArea(a, { ...area, [size]: split }, ratios[first]);
    const secondCrop = fitInArea(
      b,
      { ...area, [position]: split, [size]: length - split },
      ratios[second],
    );
    const nextDistance = edgeDistance(firstCrop, a) + edgeDistance(secondCrop, b);
    if (nextDistance < distance) {
      closest = { ...crops, [first]: firstCrop, [second]: secondCrop };
      distance = nextDistance;
    }
  }
  return closest;
}

function joinedSide(side: number, bounds: Dimensions, axis: JoinedLayout["axis"]) {
  return Math.min(
    Math.max(1, Math.round(side)),
    Math.floor(bounds.width / (axis === "x" ? 2 : 1)),
    Math.floor(bounds.height / (axis === "y" ? 2 : 1)),
  );
}

export function fitJoinedCrops(
  crop: Crop,
  bounds: Dimensions,
  layout: JoinedLayout,
  active: IconId = layout.first,
): CropPair {
  const { axis, first } = layout;
  const side = joinedSide(crop.width, bounds, axis);
  const offset = active === first ? 0 : side;
  const group = fitCrop(
    {
      ...crop,
      [axis]: crop[axis] - offset,
      width: axis === "x" ? 2 * side : side,
      height: axis === "y" ? 2 * side : side,
    },
    bounds,
  );
  const lead = { ...group, width: side, height: side };
  const next = { ...lead, [axis]: lead[axis] + side };
  return first === "icon1" ? { icon1: lead, icon2: next } : { icon1: next, icon2: lead };
}

export function joinCrops(crops: CropPair, bounds: Dimensions) {
  const { icon1, icon2 } = crops;
  const midX = (icon1.x + icon1.width / 2 + icon2.x + icon2.width / 2) / 2;
  const midY = (icon1.y + icon1.height / 2 + icon2.y + icon2.height / 2) / 2;
  let best: { layout: JoinedLayout; crops: CropPair } | null = null;
  let distance = Infinity;
  const axes = [["x", "width"], ["y", "height"]] as const;
  for (const [axis, size] of axes) {
    if (bounds[size] < 2) continue;
    const side = joinedSide((icon1.width + icon2.width) / 2, bounds, axis);
    const first = icon1[axis] + icon1[size] / 2 <= icon2[axis] + icon2[size] / 2
      ? "icon1" : "icon2";
    const layout: JoinedLayout = { axis, first };
    const candidate = fitJoinedCrops(
      {
        x: midX - (axis === "x" ? side : side / 2),
        y: midY - (axis === "y" ? side : side / 2),
        width: side,
        height: side,
      },
      bounds,
      layout,
    );
    const nextDistance = edgeDistance(icon1, candidate.icon1) + edgeDistance(icon2, candidate.icon2);
    if (nextDistance < distance) {
      best = { layout, crops: candidate };
      distance = nextDistance;
    }
  }
  return best;
}

// Output size is the longest side; the selected rectangle never gets stretched.
export function outputSize(crop: Dimensions, longestSide: number): Dimensions {
  if (!longestSide) return { width: crop.width, height: crop.height };
  const scale = longestSide / Math.max(crop.width, crop.height);
  return {
    width: Math.max(1, Math.round(crop.width * scale)),
    height: Math.max(1, Math.round(crop.height * scale)),
  };
}

export function safeFilename(name: string, fallback: string) {
  return (
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || fallback
  );
}
