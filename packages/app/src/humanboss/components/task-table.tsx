import React, { useCallback, useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { HumanBossTask } from "../model";

export function TaskTable({
  tasks,
  selectedId,
  onSelect,
}: {
  tasks: HumanBossTask[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <View style={styles.table}>
      <View style={styles.header}>
        <Text style={styles.task}>任务</Text>
        <Text style={styles.cell}>Phase</Text>
        <Text style={styles.cell}>Plan</Text>
        <Text style={styles.cell}>Writer</Text>
        <Text style={styles.branch}>Branch</Text>
      </View>
      {tasks.map((task) => (
        <TaskRow key={task.id} task={task} selected={selectedId === task.id} onSelect={onSelect} />
      ))}
    </View>
  );
}
function TaskRow({
  task,
  selected,
  onSelect,
}: {
  task: HumanBossTask;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const handlePress = useCallback(() => onSelect(task.id), [onSelect, task.id]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      aria-pressed={selected}
      testID={`task-row-${task.id}`}
      onPress={handlePress}
      style={[styles.row, selected && styles.selected]}
    >
      <Text style={styles.task}>{task.title}</Text>
      <Text style={styles.cell}>{task.phase}</Text>
      <Text style={styles.cell}>
        {task.checklist.completed}/{task.checklist.total}
      </Text>
      <Text style={styles.cell}>{task.activeWriterAgentId ?? "—"}</Text>
      <Text style={styles.branch}>{task.branch ?? "—"}</Text>
    </Pressable>
  );
}
const styles = StyleSheet.create((theme) => ({
  table: { borderBottomWidth: 1, borderColor: theme.colors.border },
  header: { flexDirection: "row", padding: 10, backgroundColor: theme.colors.surface2 },
  row: { flexDirection: "row", padding: 11, borderTopWidth: 1, borderColor: theme.colors.border },
  selected: { backgroundColor: theme.colors.surface2 },
  task: { flex: 2, color: theme.colors.foreground },
  cell: { flex: 1, color: theme.colors.foregroundMuted },
  branch: { flex: 1.5, color: theme.colors.foregroundMuted },
}));
