// Simple pictures for the youngest classes.
export const OBJECTS = ["mango", "ball", "egg", "star", "stick"] as const;
export type ObjectName = (typeof OBJECTS)[number];
export const SHAPES = ["circle", "square", "rectangle", "triangle", "oval"] as const;
export type Shape = (typeof SHAPES)[number];
