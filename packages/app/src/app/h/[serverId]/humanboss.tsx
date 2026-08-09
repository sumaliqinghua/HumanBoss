import React from "react";
import { useLocalSearchParams } from "expo-router";
import { HumanBossScreen } from "@/humanboss/humanboss-screen";

export default function HumanBossRoute() {
  const params = useLocalSearchParams<{ serverId?: string | string[] }>();
  const serverId = typeof params.serverId === "string" ? params.serverId : "";
  return <HumanBossScreen serverId={serverId} />;
}
