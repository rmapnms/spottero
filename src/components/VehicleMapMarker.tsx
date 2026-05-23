import React from "react";
import { Image, StyleSheet, Text, View } from "react-native";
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
  zoomLevel?: number;
  selected?: boolean;
  label?: string;
};

function getMarkerScale(zoomLevel = 14, selected = false) {
  const base =
    zoomLevel < 12 ? 0.58 :
    zoomLevel < 13 ? 0.68 :
    zoomLevel < 14 ? 0.78 :
    zoomLevel < 15 ? 0.9 :
    zoomLevel < 16 ? 1.0 :
    1.12;

  return selected ? base * 1.18 : base;
}

export default function VehicleMapMarker({
  color = "white",
  size = "medium",
  bodyType = null,
  zoomLevel = 14,
  selected = false,
  label,
}: Props) {
  const resolvedBodyType = normalizeBodyType(bodyType, size);
  const resolvedColor = normalizeVehicleColor(color);
  const image =
    CAR_IMAGES[resolvedBodyType]?.[resolvedColor] ??
    CAR_IMAGES[resolvedBodyType]?.white ??
    CAR_IMAGES.sedan.white;

  const scale = getMarkerScale(zoomLevel, selected);

  return (
    <View style={[styles.wrap, { transform: [{ scale }] }]}>
      {label ? (
        <View style={styles.labelPill}>
          <Text style={styles.labelText}>{label}</Text>
        </View>
      ) : null}

      <View style={[styles.shadow, selected && styles.shadowSelected]} />
      <Image source={image} resizeMode="contain" style={styles.image} />
      {selected ? <View style={styles.selectedRing} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: 82,
    height: 68,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  labelPill: {
    position: "absolute",
    top: -10,
    backgroundColor: "#111111",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    zIndex: 5,
  },
  labelText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "900",
  },
  shadow: {
    position: "absolute",
    bottom: 10,
    width: 48,
    height: 10,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.18)",
    transform: [{ scaleX: 1.35 }],
  },
  shadowSelected: {
    backgroundColor: "rgba(37,99,235,0.24)",
    width: 56,
    height: 13,
  },
  image: {
    width: 78,
    height: 58,
  },
  selectedRing: {
    position: "absolute",
    bottom: 3,
    width: 66,
    height: 24,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: "rgba(37,99,235,0.45)",
  },
});
