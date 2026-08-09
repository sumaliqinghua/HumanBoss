import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { WorkspaceScreen } from "@/screens/workspace/workspace-screen";
import { HttpHumanBossApi, type HumanBossApi } from "./api";
import type { HumanBossSnapshot } from "./model";
import { useHumanBossSnapshot } from "./store";
import { ProjectTabs } from "./components/project-tabs";
import { ProjectBindingPanel } from "./components/project-binding-panel";
import { TaskTable } from "./components/task-table";
import { TaskDetail } from "./components/task-detail";
import { TaskActions } from "./components/task-actions";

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
    <HumanBossLoadedScreen
      serverId={serverId}
      snapshot={snapshot}
      api={api}
      reload={reload}
      error={error}
    />
  );
}

function HumanBossLoadedScreen({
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
  const [projectId, setProjectId] = useState<string | null>(null);
  const [newGoalTitle, setNewGoalTitle] = useState("");
  const [selectedByProject, setSelectedByProject] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!projectId && snapshot.projects[0]) setProjectId(snapshot.projects[0].id);
  }, [projectId, snapshot.projects]);
  const project = snapshot.projects.find((item) => item.id === projectId) ?? null;
  const tasks = useMemo(
    () => snapshot.tasks.filter((task) => task.planeProjectId === projectId),
    [snapshot.tasks, projectId],
  );
  const selectedId = projectId ? (selectedByProject[projectId] ?? tasks[0]?.id ?? null) : null;
  const task = tasks.find((item) => item.id === selectedId) ?? null;
  const handleCreateGoal = useCallback(() => {
    if (!project) return;
    void api
      .createGoal({
        projectId: project.id,
        title: newGoalTitle,
        startPolicy: { kind: "immediate" },
      })
      .then(() => {
        setNewGoalTitle("");
        return reload();
      });
  }, [api, newGoalTitle, project, reload]);
  const handleBind = useCallback(
    (input: { repoPath: string; mainBranch: string }) => {
      if (!project) return;
      void api.bindProject(project.id, { ...input, paseoServerId: serverId }).then(reload);
    },
    [api, project, reload, serverId],
  );
  const handleTaskSelect = useCallback(
    (id: string) => {
      if (projectId) setSelectedByProject((current) => ({ ...current, [projectId]: id }));
    },
    [projectId],
  );
  const handleChanged = useCallback(() => {
    void reload();
  }, [reload]);
  return (
    <View style={styles.root}>
      <View style={styles.topbar}>
        {error ? <Text style={styles.connectionError}>{error}</Text> : null}
        <View style={styles.tabs}>
          <ProjectTabs
            projects={snapshot.projects}
            selectedId={projectId}
            onSelect={setProjectId}
          />
        </View>
        {project?.bound ? (
          <>
            <TextInput
              value={newGoalTitle}
              onChangeText={setNewGoalTitle}
              placeholder="描述一个新目标"
              style={styles.goalInput}
            />
            <Pressable style={styles.goalButton} onPress={handleCreateGoal}>
              <Text style={styles.goalButtonText}>＋ 新目标</Text>
            </Pressable>
          </>
        ) : null}
      </View>
      <View style={styles.body}>
        <View style={styles.left}>
          {project && !project.bound ? (
            <ProjectBindingPanel onBind={handleBind} />
          ) : (
            <>
              <View style={styles.tablePane}>
                <TaskTable tasks={tasks} selectedId={selectedId} onSelect={handleTaskSelect} />
              </View>
              <View style={styles.detailPane}>
                <TaskDetail task={task} />
                {task ? <TaskActions task={task} api={api} onChanged={handleChanged} /> : null}
              </View>
            </>
          )}
        </View>
        <View style={styles.right}>
          {task?.workspaceId ? (
            <WorkspaceScreen serverId={serverId} workspaceId={task.workspaceId} isRouteFocused />
          ) : (
            <View style={styles.center}>
              <Text style={styles.muted}>
                {task?.phase === "waiting_dependency"
                  ? "等待前置任务成功合入主线"
                  : "选择任务或开始讨论"}
              </Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, backgroundColor: theme.colors.surface0 },
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  tabs: { flex: 1 },
  goalInput: {
    width: 220,
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.base,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  goalButton: {
    marginHorizontal: 10,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.borderRadius.base,
  },
  goalButtonText: { color: theme.colors.accentForeground, fontWeight: theme.fontWeight.medium },
  body: { flex: 1, flexDirection: "row" },
  left: { flex: 58, borderRightWidth: 1, borderColor: theme.colors.border },
  right: { flex: 42, backgroundColor: theme.colors.surface0 },
  tablePane: { maxHeight: "46%" },
  detailPane: { flex: 1, backgroundColor: theme.colors.surface1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  muted: { color: theme.colors.foregroundMuted },
  error: { color: theme.colors.statusDanger },
  connectionError: { color: theme.colors.statusDanger, paddingHorizontal: 10 },
}));
