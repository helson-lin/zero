import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { DraftId } from "~/composerDraftStore";
import { useComposerDraftStore } from "~/composerDraftStore";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentMachineKind, ScopedProjectRef } from "@t3tools/contracts/environment";
import type { ResolvedKeybindingsConfig } from "@t3tools/contracts/keybindings";
import { resolveEnvironmentMachineKind } from "@t3tools/contracts/server";
import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import { T, useGT, Var } from "gt-react";
import { ChevronLeftIcon, ChevronRightIcon, FolderPlusIcon, ListTreeIcon } from "~/lib/appIcons";
import { useAtomValue } from "@effect/atom-react";
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";

import balloonPostcardUrl from "../../assets/invention-post/balloon.webp";
import computerPostcardUrl from "../../assets/invention-post/computer.webp";
import gramophonePostcardUrl from "../../assets/invention-post/gramophone.webp";
import moonPostcardUrl from "../../assets/invention-post/moon.webp";
import planePostcardUrl from "../../assets/invention-post/plane.webp";
import trainPostcardUrl from "../../assets/invention-post/train.webp";
import { openCommandPalette } from "~/commandPaletteBus";
import {
  DRAFT_POSTCARDS,
  DRAFT_POSTCARD_YEARS,
  stepDraftPostcard,
  useDraftPostcard,
  type DraftPostcardId,
} from "~/draftPostcard";
import { cn } from "~/lib/utils";
import { shortcutLabelForCommand } from "~/keybindings";
import { primaryServerKeybindingsAtom } from "~/state/server";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useOrderWhileOpen } from "~/hooks/useOrderWhileOpen";
import { moveDraftToProject } from "~/lib/moveDraftToProject";
import { readNewThreadProject } from "~/lib/newThreadProject";
import { useProjectPin } from "~/hooks/useProjectGroupUpdate";
import { useScratchProject } from "~/hooks/useScratchProject";
import { textDirection } from "~/textDirection";
import { useClientSettings } from "~/hooks/useSettings";
import { isTriagePrompt } from "@t3tools/shared/triagePrompt";
import {
  groupIconFallbacks,
  isPickableProjectMember,
  pickableProjectGroups,
  resolveProjectDisplayTitle,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import {
  buildSidebarProjectPickerEntries,
  projectGroupsSpanEnvironments,
  type SidebarProjectPickerEntry,
  type SidebarProjectSnapshot,
} from "~/sidebarProjectGrouping";
import { useProjects } from "~/state/entities";
import { useEnvironments, usePrimaryEnvironmentId } from "~/state/environments";
import { ProjectEnvironmentBadge } from "../ProjectEnvironmentBadge";
import { ProjectFavicon } from "../ProjectFavicon";
import { isProjectPinShortcut, ProjectPinButton } from "../ProjectPinButton";
import { useSortedProjectGroups } from "../CommandPaletteLookups";
import { useVirtualizedCombobox, VirtualizedComboboxList } from "../VirtualizedComboboxList";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "../ui/combobox";
import { Tooltip, TooltipPopup, TooltipScrollDismissArea, TooltipTrigger } from "../ui/tooltip";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { InlineButton } from "../ui/button";
import { DraftProjectName } from "./DraftProjectName";
import { DraftHeroProjectHeading } from "./DraftHeroProjectHeading";
import { TriageDraftHero } from "./TriageDraftHero";

const ADD_PROJECT_VALUE = "add-project";

const EMPTY_STRING_LIST: readonly string[] = [];
const EMPTY_PICKER_ENTRY_MAP: ReadonlyMap<string, SidebarProjectPickerEntry> = new Map();

function identityKey(value: string) {
  return value;
}

const DRAFT_POSTCARD_SRC = {
  balloon: balloonPostcardUrl,
  train: trainPostcardUrl,
  gramophone: gramophonePostcardUrl,
  plane: planePostcardUrl,
  moon: moonPostcardUrl,
  computer: computerPostcardUrl,
} as const satisfies Record<DraftPostcardId, string>;

function draftPostcardTitle(name: DraftPostcardId, gt: ReturnType<typeof useGT>) {
  switch (name) {
    case "balloon":
      return gt`Ride the Wind`;
    case "train":
      return gt`Next Stop, Spring`;
    case "gramophone":
      return gt`Keep the Song`;
    case "plane":
      return gt`First Flight`;
    case "moon":
      return gt`Moonwalk`;
    case "computer":
      return gt`Pixel Nap`;
  }
}

const POSTCARD_CLICK_DELAY_MS = 190;
const COMPACT_POSTCARD_WIDTH = "min(232px, calc(100vw - 2rem))";
const EXPANDED_POSTCARD_WIDTH =
  "min(394px, calc(100vw - 1rem), max(232px, calc((100cqh - 9.5rem) * 1.74)))";

let postcardsPreloaded = false;

function preloadDraftPostcards() {
  if (postcardsPreloaded || typeof Image === "undefined") return;
  postcardsPreloaded = true;
  for (const src of Object.values(DRAFT_POSTCARD_SRC)) {
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    void img.decode?.().catch(() => undefined);
  }
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

interface PostcardFlipState {
  seq: number;
  activeAnimation: Animation | null;
  pendingCommit: (() => void) | null;
}

function cancelPostcardFlip(state: PostcardFlipState) {
  state.seq += 1;
  state.pendingCommit = null;
  state.activeAnimation?.cancel();
  state.activeAnimation = null;
}

function runPostcardFlip(
  img: HTMLImageElement | null,
  state: PostcardFlipState,
  direction: 1 | -1,
) {
  preloadDraftPostcards();
  if (img === null || prefersReducedMotion()) {
    cancelPostcardFlip(state);
    stepDraftPostcard(direction);
    return;
  }

  // Flush any in-flight midpoint swap so rapid flips never drop steps.
  const pendingCommit = state.pendingCommit;
  cancelPostcardFlip(state);
  if (pendingCommit !== null) {
    pendingCommit();
  }

  const flipId = state.seq + 1;
  state.seq = flipId;

  const commit = () => {
    if (state.pendingCommit !== commit) return;
    state.pendingCommit = null;
    stepDraftPostcard(direction);
  };
  state.pendingCommit = commit;

  const outAnimation = img.animate(
    [
      {
        transform: "perspective(900px) rotateY(0deg) translate3d(0, 0, 0) scale(1)",
        opacity: 1,
      },
      {
        transform: `perspective(900px) rotateY(${direction * 90}deg) translate3d(0, -6px, 0) scale(0.96)`,
        opacity: 0.72,
      },
    ],
    { duration: 170, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" },
  );
  state.activeAnimation = outAnimation;

  void outAnimation.finished
    .then(() => {
      if (state.seq !== flipId) return;
      commit();
      outAnimation.cancel();
      const inAnimation = img.animate(
        [
          {
            transform: `perspective(900px) rotateY(${-direction * 90}deg) translate3d(0, -6px, 0) scale(0.96)`,
            opacity: 0.72,
          },
          {
            transform: `perspective(900px) rotateY(${direction * 3}deg) translate3d(0, -1px, 0) scale(1.01)`,
            opacity: 1,
            offset: 0.76,
          },
          {
            transform: "perspective(900px) rotateY(0deg) translate3d(0, 0, 0) scale(1)",
            opacity: 1,
          },
        ],
        { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
      state.activeAnimation = inAnimation;
      void inAnimation.finished
        .then(() => {
          if (state.activeAnimation === inAnimation) {
            state.activeAnimation = null;
          }
        })
        .catch(() => undefined);
    })
    .catch(() => undefined);
}

interface PostcardPointerState {
  hovered: boolean;
  pressed: boolean;
  nx: number;
  ny: number;
}

function resetPostcardStage(stage: HTMLSpanElement | null, pointer: PostcardPointerState) {
  pointer.hovered = false;
  pointer.pressed = false;
  if (stage === null) return;
  stage.style.transitionDuration = "";
  stage.style.transitionTimingFunction = "";
  stage.style.transform = "";
  stage.style.filter = "";
}

function DraftPostcard() {
  const gt = useGT();
  const name = useDraftPostcard();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const stageRef = useRef<HTMLSpanElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const flipStateRef = useRef<PostcardFlipState>({
    seq: 0,
    activeAnimation: null,
    pendingCommit: null,
  });
  const pointerStateRef = useRef<PostcardPointerState>({
    hovered: false,
    pressed: false,
    nx: 0,
    ny: 0,
  });
  const [expanded, setExpanded] = useState(false);

  const year = DRAFT_POSTCARD_YEARS[name];
  const title = draftPostcardTitle(name, gt);
  const postcardIndex = DRAFT_POSTCARDS.indexOf(name);
  const tooltipLabel = gt`${{ year }} · ${{ title }} · Double-click for another`;

  const clearClickTimer = () => {
    if (clickTimerRef.current === null) return;
    window.clearTimeout(clickTimerRef.current);
    clickTimerRef.current = null;
  };

  const applyStagePose = (mode: "move" | "press" | "settle") => {
    const stage = stageRef.current;
    if (stage === null || prefersReducedMotion()) return;
    const { hovered, pressed, nx, ny } = pointerStateRef.current;
    if (!hovered && !pressed) {
      stage.style.transitionDuration = "";
      stage.style.transitionTimingFunction = "";
      stage.style.transform = "";
      stage.style.filter = "";
      return;
    }

    const maxX = expanded ? 4.5 : 8;
    const maxY = expanded ? 5.5 : 10;
    if (pressed) {
      const rx = (-ny * maxX * 0.55).toFixed(2);
      const ry = (nx * maxY * 0.55).toFixed(2);
      stage.style.transitionDuration = "90ms";
      stage.style.transitionTimingFunction = "cubic-bezier(0.22, 1, 0.36, 1)";
      stage.style.transform = `perspective(720px) rotateX(${rx}deg) rotateY(${ry}deg) scale(0.975)`;
      stage.style.filter = `drop-shadow(${(-nx * 2).toFixed(1)}px 3px 6px var(--postcard-shadow))`;
      return;
    }

    const rx = (-ny * maxX).toFixed(2);
    const ry = (nx * maxY).toFixed(2);
    const lift = expanded ? -2 : -3;
    const scale = expanded ? 1.015 : 1.035;
    const shadowX = (-nx * (expanded ? 7 : 5)).toFixed(1);
    const shadowY = ((expanded ? 12 : 9) - ny * 4).toFixed(1);
    const blur = expanded ? 20 : 14;
    stage.style.transitionDuration = mode === "move" ? "75ms" : "240ms";
    stage.style.transitionTimingFunction =
      mode === "move" ? "ease-out" : "cubic-bezier(0.22, 1, 0.36, 1)";
    stage.style.transform = `perspective(720px) rotateX(${rx}deg) rotateY(${ry}deg) translate3d(0, ${lift}px, 0) scale(${scale})`;
    stage.style.filter = `drop-shadow(${shadowX}px ${shadowY}px ${blur}px var(--postcard-shadow))`;
  };

  const updatePointerCoords = (event: PointerEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    pointerStateRef.current.nx = Math.max(
      -1,
      Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1),
    );
    pointerStateRef.current.ny = Math.max(
      -1,
      Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1),
    );
    return true;
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- cancels pending click timers and active Web Animations on unmount
  useEffect(
    () => () => {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
      cancelPostcardFlip(flipStateRef.current);
    },
    [],
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- handles outside-click dismiss and Escape/Arrow keyboard navigation while the postcard is expanded
  useEffect(() => {
    if (!expanded) return;

    const handlePointerDownOutside = (event: globalThis.PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && containerRef.current?.contains(target)) return;
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
      resetPostcardStage(stageRef.current, pointerStateRef.current);
      setExpanded(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        resetPostcardStage(stageRef.current, pointerStateRef.current);
        setExpanded(false);
        if (
          document.activeElement instanceof Node &&
          containerRef.current?.contains(document.activeElement)
        ) {
          buttonRef.current?.focus();
        }
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable)
      ) {
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        runPostcardFlip(imgRef.current, flipStateRef.current, -1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        runPostcardFlip(imgRef.current, flipStateRef.current, 1);
      }
    };

    window.addEventListener("pointerdown", handlePointerDownOutside, true);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDownOutside, true);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [expanded]);

  const handlePointerEnter = (event: PointerEvent<HTMLButtonElement>) => {
    preloadDraftPostcards();
    if (event.pointerType === "mouse") {
      pointerStateRef.current.hovered = true;
    }
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType !== "mouse") return;
    if (!updatePointerCoords(event)) return;
    pointerStateRef.current.hovered = true;
    applyStagePose("move");
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    preloadDraftPostcards();
    if (event.button !== 0) return;
    if (event.pointerType === "mouse") {
      updatePointerCoords(event);
    } else {
      pointerStateRef.current.nx = 0;
      pointerStateRef.current.ny = 0;
    }
    pointerStateRef.current.pressed = true;
    applyStagePose("press");
  };

  const handlePointerUp = () => {
    if (!pointerStateRef.current.pressed) return;
    pointerStateRef.current.pressed = false;
    applyStagePose("settle");
  };

  const handleResetPose = () => {
    resetPostcardStage(stageRef.current, pointerStateRef.current);
  };

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    const toggleExpanded = () => {
      resetPostcardStage(stageRef.current, pointerStateRef.current);
      setExpanded((open) => !open);
    };
    if (event.detail === 0) {
      toggleExpanded();
      return;
    }
    if (event.detail > 1) return;
    clearClickTimer();
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      toggleExpanded();
    }, POSTCARD_CLICK_DELAY_MS);
  };

  return (
    <div
      ref={containerRef}
      className="mb-3 flex flex-col items-center [--postcard-shadow:rgb(0_0_0/0.16)] dark:[--postcard-shadow:rgb(0_0_0/0.5)] [@container(height<16rem)]:hidden"
    >
      <SharedTooltipTrigger
        side="top"
        label={tooltipLabel}
        disabled={expanded}
        render={
          <button
            ref={buttonRef}
            type="button"
            aria-label={tooltipLabel}
            aria-expanded={expanded}
            className={cn(
              "block shrink-0 rounded-md select-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
              expanded ? "cursor-zoom-out" : "cursor-zoom-in",
            )}
            onPointerEnter={handlePointerEnter}
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onPointerCancel={handleResetPose}
            onPointerLeave={handleResetPose}
            onFocus={preloadDraftPostcards}
            onBlur={handleResetPose}
            onClick={handleClick}
            onDoubleClick={(event) => {
              event.preventDefault();
              clearClickTimer();
              runPostcardFlip(imgRef.current, flipStateRef.current, 1);
            }}
          />
        }
      >
        <span
          ref={stageRef}
          data-postcard-stage=""
          className="block transform-gpu drop-shadow-sm transition-[transform,filter] duration-300 ease-out motion-reduce:transition-none dark:drop-shadow-xs dark:drop-shadow-foreground/50"
        >
          <img
            ref={imgRef}
            alt=""
            draggable={false}
            style={{ width: expanded ? EXPANDED_POSTCARD_WIDTH : COMPACT_POSTCARD_WIDTH }}
            className="block aspect-[522/300] h-auto select-none transition-[width] duration-300 ease-out motion-reduce:transition-none"
            src={DRAFT_POSTCARD_SRC[name]}
          />
        </span>
      </SharedTooltipTrigger>

      <div
        inert={!expanded}
        aria-hidden={!expanded}
        className={cn(
          "grid transition-[grid-template-rows,opacity,margin] duration-300 ease-out motion-reduce:transition-none",
          expanded ? "mt-2.5 grid-rows-[1fr] opacity-100" : "mt-0 grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="overflow-hidden">
          <div className="flex items-center justify-center gap-1 text-muted-foreground text-xs select-none">
            <button
              type="button"
              aria-label={gt`Previous postcard`}
              className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground/75 transition-colors hover:bg-accent/70 hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              onClick={() => runPostcardFlip(imgRef.current, flipStateRef.current, -1)}
            >
              <ChevronLeftIcon className="size-3.5" aria-hidden="true" />
            </button>
            <span className="flex items-center gap-1.5 px-1.5">
              <span className="font-medium text-foreground/75 tabular-nums">{year}</span>
              <span aria-hidden="true" className="text-muted-foreground/45">
                ·
              </span>
              <span className="text-foreground/80">{title}</span>
              <span aria-hidden="true" className="text-muted-foreground/45">
                ·
              </span>
              <span className="text-muted-foreground/60 tabular-nums">
                {postcardIndex + 1}/{DRAFT_POSTCARDS.length}
              </span>
            </span>
            <button
              type="button"
              aria-label={gt`Next postcard`}
              className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground/75 transition-colors hover:bg-accent/70 hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              onClick={() => runPostcardFlip(imgRef.current, flipStateRef.current, 1)}
            >
              <ChevronRightIcon className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface DraftHeroHeadlineProps {
  readonly draftId: DraftId | null;
  readonly activeProjectRef: ScopedProjectRef | null;
  readonly activeProjectTitle: string | null;
}

export function DraftHeroHeadline({
  draftId,
  activeProjectRef,
  activeProjectTitle,
}: DraftHeroHeadlineProps) {
  const gt = useGT();
  const projects = useProjects();
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);
  const { environments } = useEnvironments();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  // A boolean, so typing in a draft does not re-render the hero.
  const isTriageDraftPrompt = useComposerDraftStore((store) =>
    draftId ? isTriagePrompt(store.getComposerDraft(draftId)?.prompt ?? "") : false,
  );
  const groupName = useComposerDraftStore((store) =>
    draftId ? (store.getDraftSession(draftId)?.group?.name ?? null) : null,
  );
  // A machine with Thread groups off starts the thread ungrouped, so the draft names no group.
  const sendsToGroup =
    environments.find((entry) => entry.environmentId === activeProjectRef?.environmentId)
      ?.serverConfig?.settings.threadGroupsEnabled === true;
  const openAddProject = () => openCommandPalette({ open: "add-project", draftId });
  const { scratchEnvironmentId, scratchWorkspaceRootFor, openScratchProject } = useScratchProject();
  const openProjectDraft = useNewThreadHandler();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);

  const environmentLabelById = new Map(
    environments.map((environment) => [environment.environmentId, environment.label] as const),
  );
  const projectGroups = useSortedProjectGroups(environmentLabelById);
  const pickableGroups = pickableProjectGroups(projectGroups);
  const showProjectEnvironments = projectGroupsSpanEnvironments(projectGroups);
  const environmentMachineById = new Map(
    environments.map(
      (environment) =>
        [
          environment.environmentId,
          resolveEnvironmentMachineKind(environment.serverConfig),
        ] as const,
    ),
  );
  const activeProjectGroup =
    activeProjectRef === null
      ? null
      : (projectGroups.find((group) =>
          group.memberProjectRefs.some(
            (projectRef) => scopedProjectKey(projectRef) === scopedProjectKey(activeProjectRef),
          ),
        ) ?? null);
  const activeProjectKey = activeProjectGroup?.projectKey ?? "";
  const hasResolvedProject = activeProjectTitle !== null;
  const canChooseProject = pickableGroups.some((group) =>
    group.memberProjects.some(isPickableProjectMember),
  );
  const shouldShowProjectMenu = canChooseProject;
  const activeProject =
    activeProjectRef === null
      ? null
      : (projects.find(
          (project) =>
            project.environmentId === activeProjectRef.environmentId &&
            project.id === activeProjectRef.projectId,
        ) ?? null);
  const resolvedProjectTitle = activeProject
    ? resolveProjectDisplayTitle(activeProject, projects, projectGroupingSettings)
    : activeProjectTitle;
  const scratchTargetEnvironmentId = scratchEnvironmentId(activeProjectRef?.environmentId ?? null);
  const scratchWorkspaceRoot = scratchWorkspaceRootFor(scratchTargetEnvironmentId);
  const isScratchDraft =
    activeProject !== null &&
    isScratchProject(activeProject, scratchWorkspaceRootFor(activeProject.environmentId));

  // The picker can change the draft's target while the no-project home is
  // still being opened; a stale continuation must not retarget it again. Picking
  // a project clears the pending request, and the draft session is compared
  // against the store when the scratch project arrives.
  const pendingScratchRef = useRef<symbol | null>(null);
  const draftTargetKey = () => {
    const session = draftId ? useComposerDraftStore.getState().getDraftSession(draftId) : null;
    return session
      ? `${session.environmentId}:${session.projectId}:${session.logicalProjectKey}`
      : null;
  };
  const selectProject = (project: (typeof projects)[number]) => {
    if (!draftId) {
      return;
    }
    pendingScratchRef.current = null;
    if (!moveDraftToProject(draftId, project)) {
      const projectRef = scopeProjectRef(project.environmentId, project.id);
      const group = useComposerDraftStore.getState().getDraftSession(draftId)?.group;
      return group ? openProjectDraft(projectRef, { group }) : openProjectDraft(projectRef);
    }
  };
  const startScratch = async (): Promise<boolean> => {
    if (scratchTargetEnvironmentId === null || isScratchDraft) {
      return false;
    }
    const request = Symbol("scratch");
    pendingScratchRef.current = request;
    const requestedTarget = draftTargetKey();
    const project = await openScratchProject(scratchTargetEnvironmentId);
    if (!project || pendingScratchRef.current !== request || draftTargetKey() !== requestedTarget) {
      return false;
    }
    pendingScratchRef.current = null;
    await selectProject(project);
    return true;
  };

  const projectSelector = shouldShowProjectMenu ? (
    <DraftHeroProjectPicker
      pickableGroups={pickableGroups}
      activeProjectRef={activeProjectRef}
      activeProjectKey={activeProjectKey}
      resolvedProjectTitle={resolvedProjectTitle}
      isScratchDraft={isScratchDraft}
      showProjectEnvironments={showProjectEnvironments}
      primaryEnvironmentId={primaryEnvironmentId}
      environmentMachineById={environmentMachineById}
      keybindings={keybindings}
      scratchWorkspaceRootFor={scratchWorkspaceRootFor}
      onSelectProject={selectProject}
      onOpenAddProject={openAddProject}
    />
  ) : (
    <button
      type="button"
      onClick={openAddProject}
      className="pointer-events-auto inline min-w-0 max-w-full cursor-pointer border-muted-foreground/35 border-b border-dotted text-muted-foreground/60 transition-colors hover:border-muted-foreground/60 hover:text-muted-foreground/80 focus-visible:rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <DraftProjectName value={resolvedProjectTitle ?? gt`Add a project`} singleLine />
    </button>
  );

  const noProjectShortcut = shortcutLabelForCommand(keybindings, "chat.newWithoutProject");
  const orStartWithoutProject =
    scratchWorkspaceRoot !== null && !isScratchDraft && (hasResolvedProject || canChooseProject) ? (
      <Tooltip>
        <TooltipTrigger
          render={
            <InlineButton
              tone="muted"
              className="pointer-events-auto"
              onClick={() =>
                void startScratch().then((started) => {
                  if (started) {
                    document.querySelector<HTMLElement>("[data-draft-project-trigger]")?.focus();
                  }
                })
              }
            />
          }
        >
          <T>or start without a project</T>
        </TooltipTrigger>
        {noProjectShortcut ? <TooltipPopup side="bottom">{noProjectShortcut}</TooltipPopup> : null}
      </Tooltip>
    ) : null;

  if (isScratchDraft && isTriageDraftPrompt) {
    const environment = environments.find(
      (entry) => entry.environmentId === activeProject.environmentId,
    );
    return (
      <TriageDraftHero
        machineLabel={environment?.label ?? null}
        serverVersion={environment?.serverConfig?.environment.serverVersion ?? null}
        connected={environment?.connection.phase === "connected"}
      />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col items-center">
      <DraftPostcard />
      {hasResolvedProject && !isScratchDraft ? (
        <DraftHeroProjectHeading projectName={resolvedProjectTitle ?? gt`Choose a project`}>
          {projectSelector}
        </DraftHeroProjectHeading>
      ) : (
        <h1 className="w-full text-center font-normal text-2xl text-foreground tracking-tight sm:text-3xl">
          {isScratchDraft ? (
            <T>What should we work on?</T>
          ) : canChooseProject ? (
            <T>
              <Var>{projectSelector}</Var> to start
            </T>
          ) : (
            <T>Add a project to start</T>
          )}
        </h1>
      )}
      {scratchWorkspaceRoot === null ? null : (
        <p className="mt-2 flex h-6 w-full items-center justify-center text-sm">
          {isScratchDraft ? projectSelector : orStartWithoutProject}
        </p>
      )}
      {groupName === null || !sendsToGroup ? null : (
        <p className="mt-2 flex max-w-full items-center justify-center gap-1.5 text-muted-foreground text-sm">
          <ListTreeIcon aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 truncate">{gt`In group ${{ name: groupName }}`}</span>
        </p>
      )}
    </div>
  );
}

function DraftHeroProjectPicker({
  pickableGroups,
  activeProjectRef,
  activeProjectKey,
  resolvedProjectTitle,
  isScratchDraft,
  showProjectEnvironments,
  primaryEnvironmentId,
  environmentMachineById,
  keybindings,
  scratchWorkspaceRootFor,
  onSelectProject,
  onOpenAddProject,
}: {
  readonly pickableGroups: readonly SidebarProjectSnapshot[];
  readonly activeProjectRef: ScopedProjectRef | null;
  readonly activeProjectKey: string;
  readonly resolvedProjectTitle: string | null;
  readonly isScratchDraft: boolean;
  readonly showProjectEnvironments: boolean;
  readonly primaryEnvironmentId: EnvironmentId | null;
  readonly environmentMachineById: ReadonlyMap<EnvironmentId, EnvironmentMachineKind>;
  readonly keybindings: ResolvedKeybindingsConfig;
  readonly scratchWorkspaceRootFor: (environmentId: EnvironmentId) => string | null;
  readonly onSelectProject: (project: EnvironmentProject) => void;
  readonly onOpenAddProject: () => void;
}) {
  const gt = useGT();
  const triggerLabel = isScratchDraft
    ? gt`No project`
    : (resolvedProjectTitle ?? gt`Choose a project`);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [popupMounted, setPopupMounted] = useState(false);
  const hasPopupContent = pickerOpen || popupMounted;
  const [pickerQuery, setPickerQuery] = useState("");
  const baseFilter = ComboboxPrimitive.useFilter();
  const combobox = useVirtualizedCombobox();
  const { canPinProjectGroup, toggleProjectGroupPin } = useProjectPin();

  const projectPickerEntries = hasPopupContent
    ? buildSidebarProjectPickerEntries({
        groups: pickableGroups,
        preferredProjectRef: activeProjectRef,
      })
    : [];
  const projectEntryByKey: ReadonlyMap<string, SidebarProjectPickerEntry> = hasPopupContent
    ? new Map(projectPickerEntries.map((entry) => [entry.group.projectKey, entry] as const))
    : EMPTY_PICKER_ENTRY_MAP;
  const menuEntries = hasPopupContent
    ? projectPickerEntries.filter(
        ({ targetProject }) =>
          !isScratchProject(targetProject, scratchWorkspaceRootFor(targetProject.environmentId)),
      )
    : [];
  // The active project always leads buildSidebarProjectPickerEntries, so seeding it while closed
  // lets Base UI resolve selectedIndex = 0 before open without building every picker entry.
  const baseKeys: readonly string[] = hasPopupContent
    ? [...menuEntries.map(({ group }) => group.projectKey), ADD_PROJECT_VALUE]
    : activeProjectKey.length > 0
      ? [activeProjectKey]
      : EMPTY_STRING_LIST;

  // Pinning from a row keeps rows in place while the picker is open.
  const orderedKeys = useOrderWhileOpen(baseKeys, identityKey, hasPopupContent);

  const pickerSearch = hasPopupContent ? pickerQuery.trim().normalize("NFC") : "";
  const filteredKeys =
    !hasPopupContent || pickerSearch.length === 0
      ? orderedKeys
      : orderedKeys.filter((key) => {
          if (key === ADD_PROJECT_VALUE) return false;
          const entry = projectEntryByKey.get(key);
          return (
            entry !== undefined &&
            baseFilter.contains(entry.group.displayName.normalize("NFC"), pickerSearch)
          );
        });
  const labelForKey = (key: string) =>
    key === ADD_PROJECT_VALUE
      ? gt`Add project`
      : (projectEntryByKey.get(key)?.group.displayName ?? key);
  const selectedKey =
    activeProjectKey.length > 0 && orderedKeys.includes(activeProjectKey) ? activeProjectKey : null;
  const initialSelectedIndex =
    hasPopupContent && selectedKey !== null ? orderedKeys.indexOf(selectedKey) : -1;
  const pinShortcutLabel = hasPopupContent
    ? shortcutLabelForCommand(keybindings, "thread.pin")
    : null;

  const commitSelection = (key: string) => {
    setPickerOpen(false);
    setPickerQuery("");
    combobox.clearHighlight();
    if (key === ADD_PROJECT_VALUE) {
      onOpenAddProject();
      return;
    }
    const entry = projectEntryByKey.get(key);
    if (!entry || key === activeProjectKey) {
      return;
    }
    onSelectProject(readNewThreadProject(entry.targetProject));
  };

  const listExtraData = {
    showProjectEnvironments,
    primaryEnvironmentId,
    environmentMachineById,
    pinShortcutLabel,
    pickableGroups,
  };

  return (
    <Combobox
      items={orderedKeys}
      filteredItems={filteredKeys}
      autoHighlight
      virtualized
      itemToStringLabel={labelForKey}
      open={pickerOpen}
      onItemHighlighted={(key, eventDetails) => {
        combobox.onItemHighlighted(pickerOpen, key, eventDetails);
      }}
      onOpenChange={(open) => {
        setPickerOpen(open);
        if (open) setPopupMounted(true);
        setPickerQuery("");
        if (!open) combobox.clearHighlight();
      }}
      onOpenChangeComplete={(open) => {
        if (!open) setPopupMounted(false);
      }}
      value={selectedKey}
      onValueChange={(key) => {
        if (!key) return;
        commitSelection(key);
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <ComboboxTrigger
              render={<InlineButton tone="picker" />}
              // A combobox is named only by attributes, never by the project name inside it.
              aria-label={triggerLabel}
              data-draft-project-trigger=""
              className="pointer-events-auto min-w-0 max-w-full align-baseline"
            />
          }
        >
          <DraftProjectName value={triggerLabel} singleLine />
        </TooltipTrigger>
        {resolvedProjectTitle && !isScratchDraft ? (
          <TooltipPopup side="top" dir={textDirection(resolvedProjectTitle)}>
            {resolvedProjectTitle}
          </TooltipPopup>
        ) : null}
      </Tooltip>
      <ComboboxPopup
        align="center"
        className="w-72 overflow-hidden"
        render={<TooltipScrollDismissArea holdPositionOnExit />}
      >
        <ComboboxSearchInput
          aria-label={gt`Search projects`}
          placeholder={gt`Search projects...`}
          value={pickerQuery}
          onChange={(event) => setPickerQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            const highlighted = combobox.getHighlightedKey();
            const group = highlighted ? projectEntryByKey.get(highlighted)?.group : undefined;
            if (group && canPinProjectGroup(group) && isProjectPinShortcut(event, keybindings)) {
              event.preventDefault();
              event.stopPropagation();
              toggleProjectGroupPin(group);
            }
          }}
        />
        <ComboboxEmpty>
          <T>No matching projects.</T>
        </ComboboxEmpty>
        <VirtualizedComboboxList
          items={filteredKeys}
          controller={combobox}
          extraData={listExtraData}
          initialSelectedIndex={initialSelectedIndex}
          searchQuery={pickerQuery}
          renderItem={(key, index) => {
            const label = labelForKey(key);
            const entry = projectEntryByKey.get(key);
            return (
              <ComboboxItem
                key={key}
                index={index}
                aria-posinset={index + 1}
                aria-setsize={filteredKeys.length}
                hideIndicator
                value={key}
              >
                {key === ADD_PROJECT_VALUE ? (
                  <FolderPlusIcon className="size-4 shrink-0" />
                ) : entry ? (
                  <ProjectFavicon
                    project={entry.group}
                    fallbackProjects={groupIconFallbacks(entry.group.memberProjects, entry.group)}
                    className="size-4 shrink-0"
                    defer
                  />
                ) : null}
                <SharedTooltipTrigger
                  render={<span className="min-w-0 flex-1 text-sm" />}
                  label={label}
                >
                  <DraftProjectName value={label} />
                </SharedTooltipTrigger>
                {entry && canPinProjectGroup(entry.group) ? (
                  <ProjectPinButton
                    name={entry.group.displayName}
                    pinned={entry.group.pinned}
                    shortcutLabel={pinShortcutLabel}
                    onToggle={() => toggleProjectGroupPin(entry.group)}
                  />
                ) : null}
                {entry && showProjectEnvironments ? (
                  <ProjectEnvironmentBadge
                    group={entry.group}
                    primaryEnvironmentId={primaryEnvironmentId}
                    machineByEnvironmentId={environmentMachineById}
                  />
                ) : null}
              </ComboboxItem>
            );
          }}
        />
      </ComboboxPopup>
    </Combobox>
  );
}
