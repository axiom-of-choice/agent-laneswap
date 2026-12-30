import type { ResolvedAccount, ResolvedLane } from "../compile/types.js";

export type Launch = { cmd: string; args: string[]; env: Record<string, string> };

export function buildLaunch(o: {
  lane: ResolvedLane | undefined;
  agent: "claude" | "opencode" | "codex";
  account: ResolvedAccount;
  passthrough: string[];
  agentShimBin: string;
  waitForPool?: boolean;
  // Config dir of the pinned identity. Set, claude runs directly, without agent-shim's proxy.
  pinnedDir?: string;
}): Launch {
  const { lane, agent, account, passthrough, agentShimBin, waitForPool, pinnedDir } = o;

  if (agent === "opencode") {
    if (!lane) throw new Error("no lane for this folder");
    if (!lane.opencodeConfig) throw new Error(`lane ${lane.lane} does not enable opencode`);
    return { cmd: "opencode", args: passthrough, env: { OPENCODE_CONFIG: lane.opencodeConfig } };
  }

  if (agent === "codex") {
    if (!lane) throw new Error("no lane for this folder");
    if (!lane.codexHome) throw new Error(`lane ${lane.lane} does not enable codex`);
    return { cmd: "codex", args: passthrough, env: { CODEX_HOME: lane.codexHome } };
  }

  const settings =
    lane?.mcpApprove === "all"
      ? ["--settings", JSON.stringify({ enableAllProjectMcpServers: true })]
      : lane?.mcpApprove
        ? ["--settings", JSON.stringify({ enabledMcpjsonServers: lane.mcpApprove })]
        : [];

  if (account.kind === "subscription" && pinnedDir !== undefined) {
    return { cmd: "claude", args: [...settings, ...passthrough], env: { CLAUDE_CONFIG_DIR: pinnedDir } };
  }
  if (account.kind === "subscription") {
    if (!lane) throw new Error("no lane for this folder");
    if (!lane.pool) throw new Error(`lane ${lane.lane} has no pool`);
    return {
      cmd: agentShimBin,
      args: ["run", "@pool:" + lane.pool, "--no-pause", ...(waitForPool ? ["--wait"] : []), ...settings, ...passthrough],
      env: {},
    };
  }
  return {
    cmd: "claude",
    args: [...settings, ...passthrough],
    env: { CLAUDE_CONFIG_DIR: account.configDir },
  };
}

// A claude started from inside an agent-shim session would inherit that session's proxy.
// Without the marker the proxy is the user's own, so it stays.
export function directEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  if (env.AGENT_SHIM_INJECTED === undefined) return env;
  const {
    HTTPS_PROXY: _proxy,
    ANTHROPIC_CUSTOM_HEADERS: _headers,
    CLAUDE_CODE_GATEWAY_HINT_HEADERS: _hints,
    AGENT_SHIM_INJECTED: _marker,
    ...rest
  } = env;
  return rest;
}
