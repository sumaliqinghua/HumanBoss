import React from "react";
import { Pressable, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { HumanBossTask } from "../model";

const phaseLabels: Record<HumanBossTask["phase"], string> = {
  planning: "规划中",
  executing: "执行中",
  paused_or_waiting: "已暂停/等待",
  reviewable: "待老板验收",
  completed: "已完成",
  needs_attention: "需处理",
  waiting_dependency: "等待前置合入",
};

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
        <Text style={styles.cell}>阶段</Text>
        <Text style={styles.cell}>Plan</Text>
        <Text style={styles.cell}>验收</Text>
        <Text style={styles.cell}>Workspace</Text>
        <Text style={styles.cell}>会话</Text>
        <Text style={styles.cell}>依赖</Text>
      </View>
      {tasks.map((task) => (
        <TaskRow key={task.id} task={task} selected={selectedId === task.id} onSelect={onSelect} />
      ))}
      {tasks.length === 0 ? (
        <Text style={styles.empty}>这个项目还没有 Task，点击右上角新目标开始。</Text>
      ) : null}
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
  const select = React.useCallback(() => onSelect(task.id), [onSelect, task.id]);
  return (
    <Pressable
      testID={`task-row-${task.id}`}
      onPress={select}
      style={[styles.row, selected && styles.selected]}
    >
      <Text style={styles.task} numberOfLines={1}>
        {task.title}
      </Text>
      <Text style={styles.cell}>{phaseLabels[task.phase]}</Text>
      <Text style={styles.cell}>
        {task.progress.completed}/{task.progress.total}
      </Text>
      <Text style={styles.cell}>{task.waitingBoss ? "待验收" : "—"}</Text>
      <Text style={styles.cell}>{task.workspaces.length}</Text>
      <Text style={styles.cell}>
        {task.sessions.filter((session) => session.status === "running").length}/
        {task.sessions.length}
      </Text>
      <Text style={styles.cell}>
        {task.startPolicy.kind === "afterTaskMerged" ? "前置合入" : "—"}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  table: { borderBottomWidth: 1, borderColor: theme.colors.border },
  header: { flexDirection: "row", padding: 10, backgroundColor: theme.colors.surface2 },
  row: { flexDirection: "row", padding: 12, borderTopWidth: 1, borderColor: theme.colors.border },
  selected: { backgroundColor: theme.colors.surface2 },
  task: { flex: 2.2, color: theme.colors.foreground },
  cell: { flex: 1, color: theme.colors.foregroundMuted },
  empty: { color: theme.colors.foregroundMuted, padding: 24 },
}));
