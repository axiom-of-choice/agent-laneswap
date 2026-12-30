import { describe, expect, it } from "vitest";
import { buildLaunch, directEnv } from "../src/launch/build.js";
import type { ResolvedLane } from "../src/compile/types.js";

const base: ResolvedLane = {
  lane: "acme",
  dirs: ["/h/acme"],
  accounts: [],
  pool: "laneswap-acme",
  agents: ["claude", "opencode"],
  opencodeConfig: "/s/acme/opencode.json",
};
const sub = { kind: "subscription", identity: "i1" } as const;
const prof = { kind: "profile", configDir: "/p/acme" } as const;
const common = { passthrough: ["-p", "hi"], agentShimBin: "/bin/agent-shim" };

describe("buildLaunch", () => {
  it("claude + subscription goes through the pool", () => {
    expect(buildLaunch({ ...common, lane: base, agent: "claude", account: sub })).toEqual({
      cmd: "/bin/agent-shim",
      args: ["run", "@pool:laneswap-acme", "--no-pause", "-p", "hi"],
      env: {},
    });
  });

  it("pinned subscription runs claude directly in its identity folder", () => {
    for (const lane of [base, undefined]) {
      expect(buildLaunch({ ...common, lane, agent: "claude", account: sub, pinnedDir: "/ids/i1" })).toEqual({
        cmd: "claude",
        args: ["-p", "hi"],
        env: { CLAUDE_CONFIG_DIR: "/ids/i1" },
      });
    }
  });

  it("pinned subscription keeps --settings for approved MCP servers", () => {
    const lane = { ...base, mcpApprove: "all" as const };
    expect(buildLaunch({ ...common, lane, agent: "claude", account: sub, pinnedDir: "/ids/i1" }).args).toEqual([
      "--settings", '{"enableAllProjectMcpServers":true}', "-p", "hi",
    ]);
  });

  it("pool launch without a lane throws", () => {
    expect(() => buildLaunch({ ...common, lane: undefined, agent: "claude", account: sub })).toThrow(
      "no lane for this folder",
    );
  });

  it("pinned profile still uses CLAUDE_CONFIG_DIR", () => {
    expect(buildLaunch({ ...common, lane: base, agent: "claude", account: prof, pinnedDir: "/ids/i1" }).env).toEqual({
      CLAUDE_CONFIG_DIR: "/p/acme",
    });
  });

  it("waitForPool adds --wait right after --no-pause, only for a subscription", () => {
    expect(buildLaunch({ ...common, lane: base, agent: "claude", account: sub, waitForPool: true }).args).toEqual([
      "run", "@pool:laneswap-acme", "--no-pause", "--wait", "-p", "hi",
    ]);
    expect(buildLaunch({ ...common, lane: base, agent: "claude", account: prof, waitForPool: true }).args).toEqual([
      "-p", "hi",
    ]);
  });

  it("claude + profile sets CLAUDE_CONFIG_DIR", () => {
    expect(buildLaunch({ ...common, lane: base, agent: "claude", account: prof })).toEqual({
      cmd: "claude",
      args: ["-p", "hi"],
      env: { CLAUDE_CONFIG_DIR: "/p/acme" },
    });
  });

  it("mcpApprove all passes --settings (subscription and profile)", () => {
    const lane = { ...base, mcpApprove: "all" as const };
    const json = '{"enableAllProjectMcpServers":true}';
    expect(buildLaunch({ ...common, lane, agent: "claude", account: sub }).args).toEqual([
      "run", "@pool:laneswap-acme", "--no-pause", "--settings", json, "-p", "hi",
    ]);
    expect(buildLaunch({ ...common, lane, agent: "claude", account: prof }).args).toEqual([
      "--settings", json, "-p", "hi",
    ]);
  });

  it("mcpApprove list passes enabledMcpjsonServers", () => {
    const lane = { ...base, mcpApprove: ["a", "b"] };
    expect(buildLaunch({ ...common, lane, agent: "claude", account: prof }).args).toEqual([
      "--settings", '{"enabledMcpjsonServers":["a","b"]}', "-p", "hi",
    ]);
  });

  it("no mcp means no --settings", () => {
    const l = buildLaunch({ ...common, lane: base, agent: "claude", account: sub });
    expect(l.args).not.toContain("--settings");
  });

  it("opencode uses OPENCODE_CONFIG for any account", () => {
    for (const account of [sub, prof]) {
      expect(buildLaunch({ ...common, lane: base, agent: "opencode", account })).toEqual({
        cmd: "opencode",
        args: ["-p", "hi"],
        env: { OPENCODE_CONFIG: "/s/acme/opencode.json" },
      });
    }
  });

  it("opencode without opencodeConfig throws", () => {
    const lane = { ...base, opencodeConfig: undefined };
    expect(() => buildLaunch({ ...common, lane, agent: "opencode", account: sub })).toThrow(
      "lane acme does not enable opencode",
    );
  });

  it("claude + subscription without a pool throws", () => {
    const lane = { ...base, pool: undefined };
    expect(() => buildLaunch({ ...common, lane, agent: "claude", account: sub })).toThrow(
      "lane acme has no pool",
    );
  });
});

describe("directEnv", () => {
  const inherited = {
    PATH: "/bin",
    HTTPS_PROXY: "http://127.0.0.1:1",
    ANTHROPIC_CUSTOM_HEADERS: "x: 1",
    CLAUDE_CODE_GATEWAY_HINT_HEADERS: "1",
  };

  it("drops agent-shim's proxy variables inside an agent-shim session", () => {
    const env = { ...inherited, AGENT_SHIM_INJECTED: "1" };
    expect(directEnv(env)).toEqual({ PATH: "/bin" });
    expect(env.HTTPS_PROXY).toBe("http://127.0.0.1:1");
  });

  it("keeps the user's own proxy outside agent-shim", () => {
    expect(directEnv(inherited)).toEqual(inherited);
  });
});
