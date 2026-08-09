import React from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { HumanBossTask } from "../model";
import { PlanChecklist } from "./plan-checklist";
export function TaskDetail({ task }: { task: HumanBossTask | null }) {
  if (!task)
    return (
      <View style={styles.empty}>
        <Text style={styles.muted}>选择一个任务查看 PRD、Plan 和审阅说明</Text>
      </View>
    );
  return (
    <View style={styles.detail}>
      <View style={styles.heading}>
        <Text style={styles.title}>{task.title}</Text>
        <Text style={styles.meta}>
          {task.phase} · {task.checklist.completed}/{task.checklist.total}
        </Text>
      </View>
      <PlanChecklist items={task.checklist.items} />
      {task.artifacts.review ? (
        <Text style={styles.review}>{task.artifacts.review.content}</Text>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  detail: { flex: 1, padding: 16, gap: 12 },
  empty: { padding: 24 },
  muted: { color: theme.colors.foregroundMuted },
  heading: { gap: 4 },
  title: { color: theme.colors.foreground, fontSize: 18, fontWeight: theme.fontWeight.medium },
  meta: { color: theme.colors.foregroundMuted },
  review: {
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface2,
    padding: 12,
    borderRadius: theme.borderRadius.base,
  },
}));
