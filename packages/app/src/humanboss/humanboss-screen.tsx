import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { navigateToHostWorkspaceRoute } from "@/navigation/workspace-route-navigation";
import { encodeWorkspaceIdForPathSegment } from "@/utils/host-routes";
import { HttpHumanBossApi, type HumanBossApi } from "./api";
import type { HumanBossSnapshot } from "./model";
import { useHumanBossSnapshot } from "./store";
import { TaskTable } from "./components/task-table";
import { TaskDetail } from "./components/task-detail";
import { getCreateTaskBlockMessage, getCreateTaskBlockReason } from "./create-task-state";

const defaultApi = new HttpHumanBossApi();

export function HumanBossScreen({
  serverId,
  initialSnapshot,
  api = defaultApi,
}: {
  serverId: string;
  initialSnapshot?: HumanBossSnapshot;
  api?: HumanBossApi;
}) {
  const { snapshot, error, reload } = useHumanBossSnapshot(api, initialSnapshot);
  if (error && !snapshot)
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
      </View>
    );
  if (!snapshot)
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>连接 HumanBoss sidecar…</Text>
      </View>
    );
  return (
    <LoadedScreen serverId={serverId} snapshot={snapshot} api={api} reload={reload} error={error} />
  );
}

function LoadedScreen({
  serverId,
  snapshot,
  api,
  reload,
  error,
}: {
  serverId: string;
  snapshot: HumanBossSnapshot;
  api: HumanBossApi;
  reload: () => Promise<void>;
  error: string | null;
}) {
  const [projectId, setProjectId] = useState<string | null>(snapshot.projects[0]?.id ?? null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [view, setView] = useState<"table" | "gantt">("table");
  const [actionError, setActionError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  useEffect(() => {
    if (!projectId && snapshot.projects[0]) setProjectId(snapshot.projects[0].id);
    if (selectedId && !snapshot.tasks.some((task) => task.id === selectedId)) setSelectedId(null);
  }, [projectId, selectedId, snapshot.projects, snapshot.tasks]);
  useEffect(() => {
    if (actionError) setActionError(null);
  }, [actionError, projectId, title]);
  const tasks = useMemo(
    () => snapshot.tasks.filter((task) => task.projectId === projectId),
    [projectId, snapshot.tasks],
  );
  const task = tasks.find((candidate) => candidate.id === selectedId) ?? tasks[0] ?? null;
  const project = snapshot.projects.find((candidate) => candidate.id === projectId) ?? null;
  const createTask = useCallback(async () => {
    const blockReason = getCreateTaskBlockReason({ projectId: project?.id ?? null, title });
    if (blockReason) {
      setActionError(getCreateTaskBlockMessage(blockReason));
      return;
    }
    setIsCreating(true);
    setActionError(null);
    try {
      await api.createTask({
        projectId: project!.id,
        title: title.trim(),
        startPolicy: { kind: "immediate" },
      });
      setTitle("");
      await reload();
    } catch (createError) {
      setActionError(
        createError instanceof Error
          ? createError.message
          : "创建 Task 失败，请确认 HumanBoss sidecar 正在运行",
      );
    } finally {
      setIsCreating(false);
    }
  }, [api, project, reload, title]);
  const openWorkspace = useCallback(
    (workspaceId: string) => {
      navigateToHostWorkspaceRoute(
        `/h/${encodeURIComponent(serverId)}/workspace/${encodeWorkspaceIdForPathSegment(workspaceId)}`,
      );
    },
    [serverId],
  );
  const selectProject = useCallback((id: string) => setProjectId(id), []);
  const submitTask = useCallback(() => void createTask(), [createTask]);
  const showTable = useCallback(() => setView("table"), []);
  const showGantt = useCallback(() => setView("gantt"), []);
  return (
    <View style={styles.root}>
      <View style={styles.topbar}>
        <Text style={styles.heading}>Tasks</Text>
        <ScrollView horizontal style={styles.tabs} contentContainerStyle={styles.tabsContent}>
          {snapshot.projects.map((candidate) => (
            <ProjectTab
              key={candidate.id}
              project={candidate}
              active={projectId === candidate.id}
              onSelect={selectProject}
            />
          ))}
        </ScrollView>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="输入一个新目标"
          style={styles.input}
        />
        <Pressable
          disabled={isCreating}
          onPress={submitTask}
          style={[styles.primary, isCreating && styles.primaryDisabled]}
        >
          <Text style={styles.primaryText}>{isCreating ? "创建中…" : "＋ 新目标"}</Text>
        </Pressable>
      </View>
      <View style={styles.toolbar}>
        <Text style={styles.summary}>
          {project?.name ?? "未选择项目"} · {tasks.length} 个 Task · revision {snapshot.revision}
        </Text>
        <View style={styles.viewSwitch}>
          <Pressable
            onPress={showTable}
            style={[styles.switch, view === "table" && styles.switchActive]}
          >
            <Text style={styles.switchText}>表格</Text>
          </Pressable>
          <Pressable
            onPress={showGantt}
            style={[styles.switch, view === "gantt" && styles.switchActive]}
          >
            <Text style={styles.switchText}>甘特</Text>
          </Pressable>
        </View>
        {actionError ? <Text style={styles.error}>{actionError}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      {view === "table" ? (
        <ScrollView style={styles.content}>
          <TaskTable tasks={tasks} selectedId={task?.id ?? null} onSelect={setSelectedId} />
          <TaskDetail task={task} onOpenWorkspace={openWorkspace} />
        </ScrollView>
      ) : (
        <Gantt tasks={tasks} onSelect={setSelectedId} />
      )}
    </View>
  );
}

function ProjectTab({
  project,
  active,
  onSelect,
}: {
  project: HumanBossSnapshot["projects"][number];
  active: boolean;
  onSelect: (id: string) => void;
}) {
  const select = useCallback(() => onSelect(project.id), [onSelect, project.id]);
  return (
    <Pressable onPress={select} style={[styles.tab, active && styles.activeTab]}>
      <Text style={styles.tabText}>{project.name}</Text>
    </Pressable>
  );
}

function Gantt({
  tasks,
  onSelect,
}: {
  tasks: HumanBossSnapshot["tasks"];
  onSelect: (id: string) => void;
}) {
  return (
    <ScrollView style={styles.content}>
      <Text style={styles.ganttTitle}>Task 计划时间</Text>
      {tasks.map((task) => (
        <GanttRow key={task.id} task={task} onSelect={onSelect} />
      ))}
    </ScrollView>
  );
}

function GanttRow({
  task,
  onSelect,
}: {
  task: HumanBossSnapshot["tasks"][number];
  onSelect: (id: string) => void;
}) {
  const select = useCallback(() => onSelect(task.id), [onSelect, task.id]);
  return (
    <Pressable onPress={select} style={styles.ganttRow}>
      <Text style={styles.ganttTask}>{task.title}</Text>
      <View style={styles.ganttTrack}>
        <View
          style={[
            styles.ganttBar,
            {
              width: `${Math.max(8, task.progress.total ? (task.progress.completed / task.progress.total) * 100 : 8)}%`,
            },
          ]}
        />
      </View>
      <Text style={styles.ganttMeta}>
        {task.progress.completed}/{task.progress.total}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, backgroundColor: theme.colors.surface0 },
  topbar: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
    paddingHorizontal: 12,
    gap: 10,
  },
  heading: { color: theme.colors.foreground, fontSize: 18, fontWeight: theme.fontWeight.medium },
  tabs: { flex: 1 },
  tabsContent: { alignItems: "center", gap: 4 },
  tab: { paddingHorizontal: 10, paddingVertical: 8 },
  activeTab: { borderBottomWidth: 2, borderColor: theme.colors.accent },
  tabText: { color: theme.colors.foreground },
  input: {
    width: 220,
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.base,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  primary: {
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.borderRadius.base,
  },
  primaryDisabled: { opacity: 0.55 },
  primaryText: { color: theme.colors.accentForeground, fontWeight: theme.fontWeight.medium },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    gap: 12,
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
  summary: { flex: 1, color: theme.colors.foregroundMuted },
  viewSwitch: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.base,
  },
  switch: { paddingHorizontal: 10, paddingVertical: 5 },
  switchActive: { backgroundColor: theme.colors.surface2 },
  switchText: { color: theme.colors.foreground },
  content: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  muted: { color: theme.colors.foregroundMuted },
  error: { color: theme.colors.statusDanger },
  ganttTitle: { color: theme.colors.foreground, fontSize: 16, padding: 16 },
  ganttRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
  ganttTask: { width: 220, color: theme.colors.foreground },
  ganttTrack: {
    flex: 1,
    height: 14,
    backgroundColor: theme.colors.surface2,
    borderRadius: 8,
    overflow: "hidden",
  },
  ganttBar: { height: "100%", backgroundColor: theme.colors.accent },
  ganttMeta: { width: 48, color: theme.colors.foregroundMuted },
}));
