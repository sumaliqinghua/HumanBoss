import React, { useCallback, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { HumanBossApi } from "../api";
import type { HumanBossTask } from "../model";
export function TaskActions({
  task,
  api,
  onChanged,
}: {
  task: HumanBossTask;
  api: HumanBossApi;
  onChanged: () => void;
}) {
  const [inquiry, setInquiry] = useState("");
  const [takeover, setTakeover] = useState("");
  const candidate = task.agentIds.find((id) => id !== task.activeWriterAgentId) ?? null;
  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      await action();
      onChanged();
    },
    [onChanged],
  );
  const handleStart = useCallback(() => run(() => api.startTask(task.id)), [api, run, task.id]);
  const handlePause = useCallback(() => run(() => api.pauseTask(task.id)), [api, run, task.id]);
  const handleResume = useCallback(() => run(() => api.resumeTask(task.id)), [api, run, task.id]);
  const handleAutoMerge = useCallback(
    () => run(() => api.updatePolicy(task.id, { autoMerge: !task.autoMerge })),
    [api, run, task.autoMerge, task.id],
  );
  const handleIntegrate = useCallback(
    () => run(() => api.integrateTask(task.id)),
    [api, run, task.id],
  );
  const handleInquiry = useCallback(
    () => run(() => api.createInquiry(task.id, inquiry)),
    [api, inquiry, run, task.id],
  );
  const handleTakeover = useCallback(() => {
    if (!candidate || !task.activeWriterAgentId) return;
    return run(() =>
      api.takeOver({
        taskId: task.id,
        fromAgentId: task.activeWriterAgentId!,
        toAgentId: candidate,
        prompt: takeover,
      }),
    );
  }, [api, candidate, run, takeover, task.activeWriterAgentId, task.id]);
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Action label="开始" onPress={handleStart} />
        <Action label="暂停" onPress={handlePause} />
        <Action label="恢复" onPress={handleResume} />
        <Action label={task.autoMerge ? "关闭自动合入" : "自动合入"} onPress={handleAutoMerge} />
        <Action label="合入主线" onPress={handleIntegrate} />
      </View>
      <View style={styles.row}>
        <TextInput
          testID="inquiry-input"
          value={inquiry}
          onChangeText={setInquiry}
          placeholder="问当前实现一个问题"
          style={styles.input}
        />
        <Action testID="create-inquiry" label="新建问询" onPress={handleInquiry} />
      </View>
      <View style={styles.row}>
        <TextInput
          testID="takeover-input"
          value={takeover}
          onChangeText={setTakeover}
          placeholder="修改指令"
          style={styles.input}
        />
        <Action
          testID="takeover-task"
          label="停止 A 并在此继续"
          disabled={!candidate || !task.activeWriterAgentId}
          onPress={handleTakeover}
        />
      </View>
    </View>
  );
}
function Action({
  label,
  onPress,
  testID,
  disabled,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, disabled && styles.disabled]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}
const styles = StyleSheet.create((theme) => ({
  wrap: { gap: 8, padding: 12, borderTopWidth: 1, borderColor: theme.colors.border },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  input: {
    flex: 1,
    minWidth: 140,
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.base,
    padding: 9,
  },
  button: {
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.base,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  disabled: { opacity: 0.4 },
  buttonText: { color: theme.colors.foreground, fontWeight: theme.fontWeight.medium },
}));
