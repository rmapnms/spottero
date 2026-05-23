import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { COLORS, RADII } from "../theme";

export function EmptyState({ title, body }: { title: string; body?: string }) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.icon}>⌁</Text>
      <Text style={styles.title}>{title}</Text>
      {body ? <Text style={styles.body}>{body}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    padding: 22,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  icon: {
    fontSize: 28,
    color: COLORS.muted,
    marginBottom: 8,
  },
  title: {
    color: COLORS.ink,
    fontSize: 17,
    fontWeight: "900",
    textAlign: "center",
  },
  body: {
    color: COLORS.muted,
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 6,
    lineHeight: 20,
  },
});
