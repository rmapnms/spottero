import React from "react";
import { StyleSheet, TextInput, TextInputProps, View } from "react-native";
import { Search } from "lucide-react-native";
import { COLORS, RADII } from "../theme";

export function AppInput(props: TextInputProps & { search?: boolean }) {
  return (
    <View style={styles.wrap}>
      {props.search && <Search size={18} color={COLORS.muted} />}
      <TextInput
        {...props}
        placeholderTextColor={props.placeholderTextColor ?? COLORS.muted}
        style={[styles.input, props.style]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    minHeight: 52,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  input: {
    flex: 1,
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "600",
  },
});
