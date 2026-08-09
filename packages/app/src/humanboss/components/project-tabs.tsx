import React, { useCallback } from "react";
import { Pressable, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { HumanBossProject } from "../model";

export function ProjectTabs({
  projects,
  selectedId,
  onSelect,
}: {
  projects: HumanBossProject[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <View style={styles.row}>
      {projects.map((project) => (
        <ProjectTab
          key={project.id}
          project={project}
          selected={selectedId === project.id}
          onSelect={onSelect}
        />
      ))}
    </View>
  );
}
function ProjectTab({
  project,
  selected,
  onSelect,
}: {
  project: HumanBossProject;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const handlePress = useCallback(() => onSelect(project.id), [onSelect, project.id]);
  return (
    <Pressable
      testID={`project-tab-${project.id}`}
      onPress={handlePress}
      style={[styles.tab, selected && styles.active]}
    >
      <Text style={styles.text}>{project.name}</Text>
      {!project.bound ? <Text style={styles.dot}>○</Text> : null}
    </Pressable>
  );
}
const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  tab: { flexDirection: "row", gap: 6, paddingHorizontal: 16, paddingVertical: 12 },
  active: {
    backgroundColor: theme.colors.surface2,
    borderBottomWidth: 2,
    borderColor: theme.colors.accent,
  },
  text: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  dot: { color: theme.colors.statusWarning },
}));
