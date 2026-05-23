import React from "react";
import { Image, StyleSheet, View } from "react-native";
import { CarSize } from "../types";
import {
  CAR_IMAGES,
  normalizeBodyType,
  normalizeVehicleColor,
  VehicleBodyType,
} from "../constants/carAssets";

type Props = {
  color?: string | null;
  size?: CarSize | null;
  bodyType?: VehicleBodyType | string | null;
  compact?: boolean;
};

function CarAvatarBase({
  color = "white",
  size = "medium",
  bodyType = null,
  compact = false,
}: Props) {
  const resolvedBodyType = normalizeBodyType(bodyType, size);
  const resolvedColor = normalizeVehicleColor(color);
  const image =
    CAR_IMAGES[resolvedBodyType]?.[resolvedColor] ??
    CAR_IMAGES[resolvedBodyType]?.white ??
    CAR_IMAGES.sedan.white;

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <View style={[styles.shadow, compact && styles.shadowCompact]} />
      <Image
        source={image}
        resizeMode="contain"
        style={[styles.image, compact && styles.imageCompact]}
      />
    </View>
  );
}

export const CarAvatar = CarAvatarBase;
export default CarAvatarBase;

const styles = StyleSheet.create({
  wrap: {
    width: 126,
    height: 92,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  wrapCompact: {
    width: 84,
    height: 62,
  },
  shadow: {
    position: "absolute",
    bottom: 11,
    width: "68%",
    height: 15,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.16)",
    transform: [{ scaleX: 1.2 }],
  },
  shadowCompact: {
    bottom: 7,
    height: 9,
  },
  image: {
    width: "100%",
    height: "100%",
  },
  imageCompact: {
    width: "100%",
    height: "100%",
  },
});
