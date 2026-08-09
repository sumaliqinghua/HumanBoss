import React from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { PlanChecklistItem } from "../model";
export function PlanChecklist({
  items,
  depth = 0,
}: {
  items: PlanChecklistItem[];
  depth?: number;
}) {
  return (
    <View>
      {items.map((item) => (
        <View key={`${depth}-${item.text}`}>
          <Text style={[styles.item, { paddingLeft: depth * 16 }]}>
            {item.checked ? "✓" : "○"} {item.text}
          </Text>
          {item.children.length ? <PlanChecklist items={item.children} depth={depth + 1} /> : null}
        </View>
      ))}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  item: { color: theme.colors.foreground, paddingVertical: 4 },
}));
