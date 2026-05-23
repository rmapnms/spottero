import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { Car, CircleDot, MapPin, Plus, User } from "lucide-react-native";
import { COLORS, RADII, SHADOWS } from "../theme";
import type { Screen } from "../types";

type Item = {
  key: Screen;
  label: string;
  icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
};

const ITEMS: Item[] = [
  { key: "market", label: "Market", icon: MapPin },
  { key: "active", label: "Active", icon: CircleDot },
  { key: "list", label: "List", icon: Plus },
  { key: "cars", label: "Cars", icon: Car },
  { key: "account", label: "Account", icon: User },
];

export function BottomNav({
  current,
  onNavigate,
}: {
  current: Screen;
  onNavigate: (screen: Screen) => void;
}) {
  return (
    <View style={styles.outer}>
      <BlurView intensity={42} tint="light" style={styles.blur}>
        {ITEMS.map((item) => {
          const active = current === item.key;
          const Icon = item.icon;

          return (
            <Pressable
              key={item.key}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                onNavigate(item.key);
              }}
              style={[styles.item, active && styles.itemActive]}
            >
              <Icon
                size={20}
                color={active ? COLORS.surface : COLORS.ink}
                strokeWidth={active ? 2.8 : 2.1}
              />
              <Text style={[styles.label, active && styles.labelActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </BlurView>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 18,
    borderRadius: RADII.xl,
    overflow: "hidden",
    ...SHADOWS.floating,
  },
  blur: {
    backgroundColor: "rgba(255,255,255,0.86)",
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.7)",
    padding: 8,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  item: {
    flex: 1,
    minHeight: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  itemActive: {
    backgroundColor: COLORS.ink,
  },
  label: {
    fontSize: 10,
    fontWeight: "800",
    color: COLORS.ink,
    letterSpacing: -0.1,
  },
  labelActive: {
    color: COLORS.surface,
  },
});
