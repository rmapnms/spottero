import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { COLORS, SHADOWS } from "../theme";

export function PremiumMarker({
  label,
  variant = "available",
}: {
  label?: string;
  variant?: "available" | "claimed" | "destination";
}) {
  if (variant === "destination") {
    return (
      <View style={[styles.destination, SHADOWS.soft]}>
        <Text style={styles.destinationText}>⌖</Text>
      </View>
    );
  }

  const claimed = variant === "claimed";

  return (
    <View style={[styles.priceMarker, claimed && styles.claimed, SHADOWS.soft]}>
      <Text style={[styles.priceText, claimed && styles.claimedText]}>{label ?? "€"}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  priceMarker: {
    minWidth: 52,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: COLORS.ink,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: COLORS.surface,
  },
  claimed: {
    backgroundColor: COLORS.warning,
  },
  priceText: {
    color: COLORS.surface,
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: -0.2,
  },
  claimedText: {
    color: COLORS.ink,
  },
  destination: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: COLORS.ink,
  },
  destinationText: {
    color: COLORS.ink,
    fontSize: 20,
    fontWeight: "900",
  },
});
