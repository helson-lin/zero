import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import type {
  SidebarProjectGroupMember,
  SidebarProjectSnapshot,
} from "../../sidebarProjectGrouping";
import type { IssueListPreferences } from "../issue/issueListPreferences";
import type { PullRequestListPreferences } from "../pullRequest/pullRequestListPreferences";
import {
  buildSidebarIssuesSearch,
  buildSidebarPullRequestsSearch,
  groupSupportsIssues,
  resolvePrimaryPullRequestProjectMember,
  resolveProjectScopeTriggerLabel,
} from "./sidebarWorkspaceNavigation.logic";

function makeMember(input: {
  environmentId: string;
  id: string;
  title?: string;
  isScratch?: true;
}): SidebarProjectGroupMember {
  const environmentId = EnvironmentId.make(input.environmentId);
  const id = ProjectId.make(input.id);
  const title = input.title ?? input.id;
  return {
    id,
    environmentId,
    title,
    workspaceRoot: `/projects/${input.id}`,
    repositoryIdentity: null,
    defaultModelSelection: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    scripts: [],
    physicalProjectKey: `${input.environmentId}:${input.id}`,
    environmentLabel: input.environmentId,
    ...(input.isScratch ? { isScratch: true as const } : {}),
  };
}

function makeGroup(input: {
  projectKey: string;
  displayName: string;
  primaryEnvironmentId: string;
  primaryProjectId: string;
  members: readonly SidebarProjectGroupMember[];
  isScratch?: true;
}): SidebarProjectSnapshot {
  const primary =
    input.members.find(
      (m) => m.environmentId === input.primaryEnvironmentId && m.id === input.primaryProjectId,
    ) ?? input.members[0]!;
  return {
    ...primary,
    projectKey: input.projectKey,
    displayName: input.displayName,
    groupedProjectCount: input.members.length,
    environmentPresence: "local-only",
    allRemoteMembersAreDesktopLocal: false,
    allRemoteMembersAreWsl: false,
    memberProjects: input.members,
    memberProjectRefs: input.members.map((m) => ({
      environmentId: m.environmentId,
      projectId: m.id,
    })),
    remoteEnvironmentLabels: [],
    pinned: false,
    archived: false,
    ...(input.isScratch ? { isScratch: true as const } : {}),
  };
}

describe("resolvePrimaryPullRequestProjectMember", () => {
  it("prefers the group primary non-scratch capable member", () => {
    const envA = EnvironmentId.make("env-a");
    const envB = EnvironmentId.make("env-b");
    const mA = makeMember({ environmentId: "env-a", id: "proj-a" });
    const mB = makeMember({ environmentId: "env-b", id: "proj-b" });
    const group = makeGroup({
      projectKey: "repo",
      displayName: "zero",
      primaryEnvironmentId: "env-b",
      primaryProjectId: "proj-b",
      members: [mA, mB],
    });

    expect(resolvePrimaryPullRequestProjectMember(group, new Set([envA, envB]))).toBe(mB);
    expect(resolvePrimaryPullRequestProjectMember(group, new Set([envA]))).toBe(mA);
  });

  it("falls back to another capable non-scratch member or null for scratch-only groups", () => {
    const envA = EnvironmentId.make("env-a");
    const scratch = makeMember({ environmentId: "env-a", id: "scratch", isScratch: true });
    const real = makeMember({ environmentId: "env-a", id: "real" });
    const mixed = makeGroup({
      projectKey: "mixed",
      displayName: "mixed",
      primaryEnvironmentId: "env-a",
      primaryProjectId: "scratch",
      members: [scratch, real],
    });
    const scratchOnly = makeGroup({
      projectKey: "scratch",
      displayName: "Scratch",
      primaryEnvironmentId: "env-a",
      primaryProjectId: "scratch",
      members: [scratch],
      isScratch: true,
    });

    expect(resolvePrimaryPullRequestProjectMember(mixed, new Set([envA]))).toBe(real);
    expect(resolvePrimaryPullRequestProjectMember(scratchOnly, new Set([envA]))).toBeNull();
  });
});

describe("groupSupportsIssues", () => {
  it("checks whether any member belongs to an issue-capable environment", () => {
    const envA = EnvironmentId.make("env-a");
    const envB = EnvironmentId.make("env-b");
    const group = makeGroup({
      projectKey: "zero",
      displayName: "zero",
      primaryEnvironmentId: "env-a",
      primaryProjectId: "proj-a",
      members: [makeMember({ environmentId: "env-a", id: "proj-a" })],
    });

    expect(groupSupportsIssues(group, new Set([envA]))).toBe(true);
    expect(groupSupportsIssues(group, new Set([envB]))).toBe(false);
  });
});

describe("buildSidebarPullRequestsSearch", () => {
  const envA = EnvironmentId.make("env-a");
  const base: PullRequestListPreferences = {
    involvement: "all",
    state: "open",
    projectId: ProjectId.make("old"),
    environmentId: envA,
  };

  it("scopes to a single capable project group", () => {
    const member = makeMember({ environmentId: "env-a", id: "zero" });
    const group = makeGroup({
      projectKey: "zero",
      displayName: "zero",
      primaryEnvironmentId: "env-a",
      primaryProjectId: "zero",
      members: [member],
    });

    expect(
      buildSidebarPullRequestsSearch({
        base,
        targetGroups: [group],
        capableEnvironmentIds: new Set([envA]),
      }),
    ).toEqual({
      involvement: "all",
      state: "open",
      environmentId: envA,
      projectId: member.id,
    });
  });

  it("clears project scope only when unscoped and clearWhenUnscoped is set", () => {
    expect(
      buildSidebarPullRequestsSearch({
        base,
        targetGroups: [],
      }),
    ).toEqual(base);

    expect(
      buildSidebarPullRequestsSearch({
        base,
        targetGroups: [],
        clearWhenUnscoped: true,
      }),
    ).toEqual({
      involvement: "all",
      state: "open",
      environmentId: undefined,
      projectId: undefined,
    });
  });

  it("preserves base when multiple groups or no capable member exist", () => {
    const g1 = makeGroup({
      projectKey: "g1",
      displayName: "g1",
      primaryEnvironmentId: "env-a",
      primaryProjectId: "g1",
      members: [makeMember({ environmentId: "env-a", id: "g1" })],
    });
    const g2 = makeGroup({
      projectKey: "g2",
      displayName: "g2",
      primaryEnvironmentId: "env-a",
      primaryProjectId: "g2",
      members: [makeMember({ environmentId: "env-a", id: "g2" })],
    });
    const scratchOnly = makeGroup({
      projectKey: "scratch",
      displayName: "Scratch",
      primaryEnvironmentId: "env-a",
      primaryProjectId: "scratch",
      members: [makeMember({ environmentId: "env-a", id: "scratch", isScratch: true })],
      isScratch: true,
    });

    expect(buildSidebarPullRequestsSearch({ base, targetGroups: [g1, g2] })).toEqual(base);
    expect(
      buildSidebarPullRequestsSearch({
        base,
        targetGroups: [scratchOnly],
        capableEnvironmentIds: new Set([envA]),
      }),
    ).toEqual(base);
  });
});

describe("buildSidebarIssuesSearch", () => {
  const envA = EnvironmentId.make("env-a");
  const p1 = makeMember({ environmentId: "env-a", id: "p1" });
  const p2 = makeMember({ environmentId: "env-a", id: "p2" });
  const p3 = makeMember({ environmentId: "env-a", id: "p3" });
  const g1 = makeGroup({
    projectKey: "g1",
    displayName: "g1",
    primaryEnvironmentId: "env-a",
    primaryProjectId: "p1",
    members: [p1],
  });
  const g2 = makeGroup({
    projectKey: "g2",
    displayName: "g2",
    primaryEnvironmentId: "env-a",
    primaryProjectId: "p2",
    members: [p2],
  });
  const base: IssueListPreferences = {
    who: "all",
    status: "open",
    hideProjects: [[envA, p3.id]],
  };

  it("excludes all other capable projects when scoped to one or more groups", () => {
    expect(
      buildSidebarIssuesSearch({
        base,
        targetGroups: [g1],
        allCapableProjects: [p1, p2, p3],
      }),
    ).toEqual({
      who: "all",
      status: "open",
      hideProjects: [
        [envA, p2.id],
        [envA, p3.id],
      ],
    });

    expect(
      buildSidebarIssuesSearch({
        base,
        targetGroups: [g1, g2],
        allCapableProjects: [p1, p2],
      }),
    ).toEqual({
      who: "all",
      status: "open",
      hideProjects: undefined,
    });
  });

  it("avoids hiding every project when targetGroups match no capable project", () => {
    const unsupported = makeGroup({
      projectKey: "unsupported",
      displayName: "unsupported",
      primaryEnvironmentId: "env-b",
      primaryProjectId: "p9",
      members: [makeMember({ environmentId: "env-b", id: "p9" })],
    });

    expect(
      buildSidebarIssuesSearch({
        base,
        targetGroups: [unsupported],
        allCapableProjects: [p1, p2],
      }),
    ).toEqual(base);
  });

  it("clears hideProjects when unscoped and clearWhenUnscoped is set", () => {
    expect(
      buildSidebarIssuesSearch({
        base,
        targetGroups: [],
        allCapableProjects: [p1, p2],
      }),
    ).toEqual(base);

    expect(
      buildSidebarIssuesSearch({
        base,
        targetGroups: [],
        allCapableProjects: [p1, p2],
        clearWhenUnscoped: true,
      }),
    ).toEqual({
      who: "all",
      status: "open",
      hideProjects: undefined,
    });
  });
});

describe("resolveProjectScopeTriggerLabel", () => {
  it("formats zero, one, and multiple selected projects", () => {
    expect(resolveProjectScopeTriggerLabel([])).toBe("All projects");
    expect(resolveProjectScopeTriggerLabel([{ displayName: "zero" }])).toBe("zero");
    expect(
      resolveProjectScopeTriggerLabel([{ displayName: "zero" }, { displayName: "mobile" }]),
    ).toBe("zero +1");
    expect(
      resolveProjectScopeTriggerLabel([
        { displayName: "zero" },
        { displayName: "mobile" },
        { displayName: "docs" },
      ]),
    ).toBe("zero +2");
  });
});
