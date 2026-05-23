import { ImageSourcePropType } from "react-native";

export type VehicleBodyType = "hatchback" | "sedan" | "suv";
export type VehicleColor =
  | "white"
  | "black"
  | "silver"
  | "blue"
  | "red"
  | "green"
  | "brown"
  | "beige"
  | "orange"
  | "yellow";

export const BODY_TYPES: VehicleBodyType[] = ["hatchback", "sedan", "suv"];

export const VEHICLE_COLORS: VehicleColor[] = [
  "white",
  "black",
  "silver",
  "blue",
  "red",
  "green",
  "brown",
  "beige",
  "orange",
  "yellow",
];

export function normalizeVehicleColor(color?: string | null): VehicleColor {
  const value = String(color ?? "white").trim().toLowerCase();

  if (value === "gray" || value === "grey") return "silver";

  if ((VEHICLE_COLORS as string[]).includes(value)) {
    return value as VehicleColor;
  }

  return "white";
}

export function normalizeBodyType(
  bodyType?: string | null,
  size?: "small" | "medium" | "large" | null
): VehicleBodyType {
  const value = String(bodyType ?? "").trim().toLowerCase();

  if (value === "saloon") return "sedan";
  if (value === "compact") return "hatchback";
  if ((BODY_TYPES as string[]).includes(value)) return value as VehicleBodyType;

  if (size === "small") return "hatchback";
  if (size === "large") return "suv";

  return "sedan";
}

/**
 * These files must exist exactly:
 * assets/cars/hatchback/white.png ... yellow.png
 * assets/cars/sedan/white.png ... yellow.png
 * assets/cars/suv/white.png ... yellow.png
 */
export const CAR_IMAGES: Record<VehicleBodyType, Record<VehicleColor, ImageSourcePropType>> = {
  hatchback: {
    white: require("../../assets/cars/hatchback/white.png"),
    black: require("../../assets/cars/hatchback/black.png"),
    silver: require("../../assets/cars/hatchback/silver.png"),
    blue: require("../../assets/cars/hatchback/blue.png"),
    red: require("../../assets/cars/hatchback/red.png"),
    green: require("../../assets/cars/hatchback/green.png"),
    brown: require("../../assets/cars/hatchback/brown.png"),
    beige: require("../../assets/cars/hatchback/beige.png"),
    orange: require("../../assets/cars/hatchback/orange.png"),
    yellow: require("../../assets/cars/hatchback/yellow.png"),
  },
  sedan: {
    white: require("../../assets/cars/sedan/white.png"),
    black: require("../../assets/cars/sedan/black.png"),
    silver: require("../../assets/cars/sedan/silver.png"),
    blue: require("../../assets/cars/sedan/blue.png"),
    red: require("../../assets/cars/sedan/red.png"),
    green: require("../../assets/cars/sedan/green.png"),
    brown: require("../../assets/cars/sedan/brown.png"),
    beige: require("../../assets/cars/sedan/beige.png"),
    orange: require("../../assets/cars/sedan/orange.png"),
    yellow: require("../../assets/cars/sedan/yellow.png"),
  },
  suv: {
    white: require("../../assets/cars/suv/white.png"),
    black: require("../../assets/cars/suv/black.png"),
    silver: require("../../assets/cars/suv/silver.png"),
    blue: require("../../assets/cars/suv/blue.png"),
    red: require("../../assets/cars/suv/red.png"),
    green: require("../../assets/cars/suv/green.png"),
    brown: require("../../assets/cars/suv/brown.png"),
    beige: require("../../assets/cars/suv/beige.png"),
    orange: require("../../assets/cars/suv/orange.png"),
    yellow: require("../../assets/cars/suv/yellow.png"),
  },
};
