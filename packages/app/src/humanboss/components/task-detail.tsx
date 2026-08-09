import React from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { HumanBossTask } from "../model";

export function TaskDetail({
  task,
  onOpenWorkspace,
}: {
  task: HumanBossTask | null;
  onOpenWorkspace: (workspaceId: string) => void;
}) {
  if (!task)
    return (
      <View style={styles.empty}>
        <Text style={styles.muted}>选择一个 Task 查看计划和会话汇总。</Text>
      </View>
    );
  return (
    <View style={styles.detail}>
      <Text style={styles.title}>{task.title}</Text>
      <Text style={styles.meta}>
        {task.phase} · Plan {task.progress.completed}/{task.progress.total} · {task.sessions.length}{" "}
        个会话
      </Text>
      {task.planError ? <Text style={styles.error}>{task.planError}</Text> : null}
      {task.description ? <Text style={styles.description}>{task.description}</Text> : null}
      {task.plan?.milestones.map((milestone) => (
        <View key={milestone.id} style={styles.milestone}>
          <Text style={styles.milestoneTitle}>{milestone.title}</Text>
          {milestone.items.map((item) => (
            <View key={item.id} style={styles.item}>
              <Text style={styles.itemText}>
                {statusIcon(item.status)} {item.title}
              </Text>
              {item.status === "waiting_boss" ? (
                <Text style={styles.acceptance}>{item.description ?? "等待老板验收"}</Text>
              ) : null}
              {item.commands?.map((command) => (
                <Text key={command} style={styles.command}>
                  $ {command}
                </Text>
              ))}
            </View>
          ))}
        </View>
      ))}
      <Text style={styles.sectionTitle}>关联 Workspace</Text>
      {task.workspaces.map((workspace) => (
        <WorkspaceLink key={workspace.id} workspace={workspace} onOpenWorkspace={onOpenWorkspace} />
      ))}
      {task.workspaces.length === 0 ? (
        <Text style={styles.muted}>尚未创建执行 Workspace（可能处于规划或等待前置阶段）。</Text>
      ) : null}
      <Text style={styles.sectionTitle}>当前会话</Text>
      {task.sessions.map((session) => (
        <Text key={session.id} style={styles.session}>
          {session.status === "running" ? "●" : "○"} {session.title ?? session.id} ·{" "}
          {session.status}
        </Text>
      ))}
    </View>
  );
}

function statusIcon(status: string): string {
  if (status === "done") return "✓";
  if (status === "waiting_boss") return "!";
  return "○";
}

function WorkspaceLink({
  workspace,
  onOpenWorkspace,
}: {
  workspace: HumanBossTask["workspaces"][number];
  onOpenWorkspace: (id: string) => void;
}) {
  const open = React.useCallback(
    () => onOpenWorkspace(workspace.id),
    [onOpenWorkspace, workspace.id],
  );
  return (
    <Text onPress={open} style={styles.link}>
      ↗ {workspace.title} · {workspace.agents.length} 个会话
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  detail: { padding: 18, gap: 8 },
  empty: { flex: 1, padding: 24 },
  title: { color: theme.colors.foreground, fontSize: 18, fontWeight: theme.fontWeight.medium },
  meta: { color: theme.colors.foregroundMuted },
  description: { color: theme.colors.foreground, paddingVertical: 4 },
  error: { color: theme.colors.statusDanger },
  milestone: {
    marginTop: 8,
    padding: 12,
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.base,
  },
  milestoneTitle: {
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.medium,
    marginBottom: 5,
  },
  item: { paddingVertical: 4 },
  itemText: { color: theme.colors.foreground },
  acceptance: { color: theme.colors.statusWarning, paddingLeft: 18, paddingTop: 2 },
  command: { color: theme.colors.foregroundMuted, paddingLeft: 18, fontFamily: "monospace" },
  sectionTitle: {
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.medium,
    marginTop: 10,
  },
  link: { color: theme.colors.accent, paddingVertical: 4 },
  session: { color: theme.colors.foregroundMuted, paddingVertical: 2 },
  muted: { color: theme.colors.foregroundMuted },
}));
