import React, { useCallback, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";

export function ProjectBindingPanel({
  onBind,
}: {
  onBind: (input: { repoPath: string; mainBranch: string }) => void;
}) {
  const [repoPath, setRepoPath] = useState("");
  const [mainBranch, setMainBranch] = useState("main");
  const handleBind = useCallback(
    () => onBind({ repoPath, mainBranch }),
    [mainBranch, onBind, repoPath],
  );
  return (
    <View style={styles.panel}>
      <Text style={styles.title}>关联本地项目</Text>
      <Text style={styles.help}>
        只需要项目目录和主线分支。运行与测试命令由 Agent 在 review.md 中提供。
      </Text>
      <TextInput
        value={repoPath}
        onChangeText={setRepoPath}
        placeholder="本地 repo path"
        style={styles.input}
      />
      <TextInput
        value={mainBranch}
        onChangeText={setMainBranch}
        placeholder="main"
        style={styles.input}
      />
      <Pressable onPress={handleBind} style={styles.button}>
        <Text style={styles.buttonText}>关联项目</Text>
      </Pressable>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  panel: {
    margin: 24,
    padding: 24,
    gap: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface1,
  },
  title: { color: theme.colors.foreground, fontSize: 18, fontWeight: theme.fontWeight.medium },
  help: { color: theme.colors.foregroundMuted },
  input: {
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.base,
    padding: 10,
  },
  button: {
    alignSelf: "flex-start",
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: theme.borderRadius.base,
  },
  buttonText: { color: theme.colors.accentForeground, fontWeight: theme.fontWeight.medium },
}));
