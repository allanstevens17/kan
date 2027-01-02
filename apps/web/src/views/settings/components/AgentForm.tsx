import { t } from "@lingui/core/macro";
import { useState } from "react";
import { HiChevronDown, HiXMark } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { UpdateAgentDto } from "@kan/api-client/hooks";
import { useGetBoards, useGetForYouPeople } from "@kan/api-client/hooks";

import type { Agent, AgentAccess, AgentTool } from "~/utils/agents";
import Button from "~/components/Button";
import Checkbox from "~/components/Checkbox";
import Input from "~/components/Input";
import Toggle from "~/components/Toggle";
import { useFindArea } from "~/hooks/useForYou";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useWorkspace } from "~/providers/workspace";
import { agentToolName, agentTools } from "~/utils/agents";
import { areaName } from "~/utils/forYou";
import { usePagesArea } from "~/views/pages/usePagesArea";
import AgentRightsPicker from "./AgentRights";
import WarningDialog from "./WarningDialog";

const labelClass = "text-sm font-medium text-neutral-900 dark:text-dark-1000";
const hintClass = "text-xs text-pretty text-light-900 dark:text-dark-900";

export function DialogTitle({ children }: { children: React.ReactNode }) {
  const { closeModal } = useModal();
  return (
    <div className="flex items-center justify-between pb-4">
      <h2 className="text-sm font-semibold text-neutral-900 dark:text-dark-1000">
        {children}
      </h2>
      <button
        type="button"
        aria-label={t`Close`}
        className="rounded-md p-1 hover:bg-light-200 dark:hover:bg-dark-300"
        onClick={closeModal}
      >
        <HiXMark size={16} className="text-light-900 dark:text-dark-900" />
      </button>
    </div>
  );
}

export function ToolPicker({
  value,
  onChange,
}: {
  value: AgentTool;
  onChange: (tool: AgentTool) => void;
}) {
  return (
    <div role="radiogroup" className="flex flex-wrap gap-2">
      {agentTools.map((tool) => (
        <button
          key={tool}
          type="button"
          role="radio"
          aria-checked={tool === value}
          onClick={() => onChange(tool)}
          className={twMerge(
            "rounded-md px-3 py-1.5 text-xs font-medium text-light-900 ring-1 ring-light-600 ring-inset hover:bg-light-200 dark:text-dark-900 dark:ring-dark-600 dark:hover:bg-dark-200",
            tool === value &&
              "bg-light-200 text-neutral-900 ring-2 ring-light-900 dark:bg-dark-300 dark:text-dark-1000 dark:ring-dark-900",
          )}
        >
          {tool === "other" ? t`Something else` : agentToolName(tool)}
        </button>
      ))}
    </div>
  );
}

function AccessSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: AgentAccess;
  options: AgentAccess[];
  onChange: (access: AgentAccess) => void;
}) {
  const names = {
    all: t`All boards`,
    boards: t`Only some boards`,
    none: t`No access`,
  };
  return (
    <div className="relative shrink-0">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value as AgentAccess)}
        className={twMerge(
          "w-40 cursor-pointer appearance-none rounded-md border-0 bg-transparent bg-none py-1 pr-7 pl-2.5 text-xs text-neutral-900 ring-1 ring-light-600 ring-inset focus:ring-2 focus:ring-light-700 dark:bg-dark-100 dark:text-dark-1000 dark:ring-dark-600 dark:focus:ring-dark-700",
          value === "none" && "text-light-900 dark:text-dark-900",
        )}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {names[option]}
          </option>
        ))}
      </select>
      <HiChevronDown className="pointer-events-none absolute top-1/2 right-2 h-3.5 w-3.5 -translate-y-1/2 text-light-900 dark:text-dark-900" />
    </div>
  );
}

function BoardPicker({
  workspacePublicId,
  selected,
  onChange,
}: {
  workspacePublicId: string;
  selected: string[];
  onChange: (change: (boardPublicIds: string[]) => string[]) => void;
}) {
  const { data: boards, isError } = useGetBoards(
    workspacePublicId,
    { type: "regular" },
    { query: { select: (res) => res.data.results } },
  );
  // Yours, and as an admin everyone's.
  const { data: people } = useGetForYouPeople(workspacePublicId, {
    query: { select: (res) => res.data.results },
  });
  const findArea = useFindArea();
  const { data: pagesArea } = usePagesArea(workspacePublicId);
  const { showPopup } = usePopup();

  const option = (
    key: string,
    name: string,
    isChecked: boolean,
    toggle: (isOn: boolean) => void,
  ) => (
    <label
      key={key}
      className="flex cursor-pointer items-center gap-2 text-xs text-neutral-900 dark:text-dark-1000"
    >
      <Checkbox
        checked={isChecked}
        onChange={(e) => toggle(e.target.checked)}
      />
      <span className="truncate">{name}</span>
    </label>
  );
  const choose = (boardPublicId: string, isOn: boolean) =>
    onChange((before) => {
      const others = before.filter((id) => id !== boardPublicId);
      return isOn ? [...others, boardPublicId] : others;
    });

  if (!boards?.length && !people?.length && !pagesArea)
    return (
      <p className={hintClass}>
        {isError
          ? t`Could not load the boards. Please try again.`
          : boards
            ? t`This workspace has no boards yet.`
            : "…"}
      </p>
    );
  return (
    <>
      {(!!boards?.length || pagesArea) && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {pagesArea &&
            option(
              pagesArea.boardPublicId,
              t`Pages`,
              selected.includes(pagesArea.boardPublicId),
              (isOn) => choose(pagesArea.boardPublicId, isOn),
            )}
          {boards?.map(({ publicId, name }) =>
            option(publicId, name, selected.includes(publicId), (isOn) =>
              choose(publicId, isOn),
            ),
          )}
        </div>
      )}
      {!!people?.length && (
        <>
          <p className={twMerge("mt-3 mb-2", hintClass)}>
            {t`For you areas, to add and change pages in`}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {people.map((person) =>
              option(
                person.memberPublicId,
                areaName(person),
                !!person.boardPublicId &&
                  selected.includes(person.boardPublicId),
                (isOn) => {
                  if (person.boardPublicId)
                    return choose(person.boardPublicId, isOn);
                  // Nobody opened it yet, so it has to be made first.
                  findArea(workspacePublicId, person.memberPublicId).then(
                    (boardPublicId) => choose(boardPublicId, isOn),
                    () =>
                      showPopup({
                        header: t`Unable to open this area`,
                        message: t`Please try again.`,
                        icon: "error",
                      }),
                  );
                },
              ),
            )}
          </div>
        </>
      )}
    </>
  );
}

/** Fork addition: one agent's name, where it works and what it may do. */
export default function AgentForm({
  agent,
  isSaving,
  onSave,
}: {
  agent?: Agent;
  isSaving: boolean;
  onSave: (settings: UpdateAgentDto, tool: AgentTool) => void;
}) {
  const { availableWorkspaces } = useWorkspace();
  const [name, setName] = useState(agent?.name ?? "");
  const [tool, setTool] = useState<AgentTool>("claude-code");
  const [later, setLater] = useState(agent?.otherWorkspaces ?? "all");
  const [access, setAccess] = useState<Record<string, AgentAccess>>(() =>
    Object.fromEntries(
      availableWorkspaces.map(({ publicId }) => [
        publicId,
        agent?.workspaces.find((row) => row.publicId === publicId)?.access ??
          agent?.otherWorkspaces ??
          "all",
      ]),
    ),
  );
  const [boards, setBoards] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(
      (agent?.workspaces ?? []).map((row) => [
        row.publicId,
        row.boardPublicIds,
      ]),
    ),
  );
  const [can, setCan] = useState({
    canDelete: agent?.canDelete ?? false,
    canManagePeople: agent?.canManagePeople ?? false,
    canManageSettings: agent?.canManageSettings ?? false,
  });

  const [othersCanAssign, setOthersCanAssign] = useState(
    agent?.othersCanAssign ?? false,
  );
  const [isAskingOthers, setIsAskingOthers] = useState(false);

  const accessTo = (publicId: string) => access[publicId] ?? later;
  const setEverywhere = (value: "all" | "none") => {
    setLater(value);
    setAccess(
      Object.fromEntries(
        availableWorkspaces.map(({ publicId }) => [publicId, value]),
      ),
    );
  };
  // Nothing would happen for "only some boards" with none ticked.
  const isIncomplete = availableWorkspaces.some(
    ({ publicId }) =>
      accessTo(publicId) === "boards" && !boards[publicId]?.length,
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(
          {
            name: name.trim() || null,
            otherWorkspaces: later,
            // What matches the choice for later ones needs no row of its own.
            workspaces: availableWorkspaces
              .map(({ publicId }) => ({
                publicId,
                access: accessTo(publicId),
                boardPublicIds:
                  accessTo(publicId) === "boards"
                    ? (boards[publicId] ?? [])
                    : [],
              }))
              .filter((row) => row.access !== later),
            ...can,
            othersCanAssign,
          },
          tool,
        );
      }}
    >
      <div className="space-y-6 px-5 pt-5">
        <div>
          <DialogTitle>{agent ? t`Edit agent` : t`New agent`}</DialogTitle>
          <label htmlFor="agent-name" className={labelClass}>
            {t`Name (optional)`}
          </label>
          <p className={twMerge("mt-1 mb-2", hintClass)}>
            {t`Shown on its work, with your name. Without one, the tool's name is shown.`}
          </p>
          <Input
            id="agent-name"
            value={name}
            maxLength={40}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        {!agent && (
          <div>
            <h3 className={labelClass}>{t`Tool`}</h3>
            <p className={twMerge("mt-1 mb-2", hintClass)}>
              {t`Each tool gets a key of its own. You can connect more to the same agent later.`}
            </p>
            <ToolPicker value={tool} onChange={setTool} />
          </div>
        )}

        <div>
          <div className="flex items-baseline justify-between">
            <h3 className={labelClass}>{t`Where it works`}</h3>
            <div className="flex gap-3 text-xs text-light-900 dark:text-dark-900">
              <button
                type="button"
                className="hover:text-neutral-900 hover:underline dark:hover:text-dark-1000"
                onClick={() => setEverywhere("all")}
              >
                {t`Everywhere`}
              </button>
              <button
                type="button"
                className="hover:text-neutral-900 hover:underline dark:hover:text-dark-1000"
                onClick={() => setEverywhere("none")}
              >
                {t`Nowhere`}
              </button>
            </div>
          </div>
          <p className={twMerge("mt-1 mb-2", hintClass)}>
            {t`Never more than you can open yourself. It isn't told about the rest.`}
          </p>
          <ul className="divide-y divide-light-300 dark:divide-dark-300">
            {availableWorkspaces.map(({ publicId, name: workspaceName }) => (
              <li key={publicId} className="py-2">
                <div className="flex items-center justify-between gap-4">
                  <span className="truncate text-sm text-neutral-900 dark:text-dark-1000">
                    {workspaceName}
                  </span>
                  <AccessSelect
                    label={workspaceName}
                    value={accessTo(publicId)}
                    options={["all", "boards", "none"]}
                    onChange={(value) =>
                      setAccess((before) => ({ ...before, [publicId]: value }))
                    }
                  />
                </div>
                {accessTo(publicId) === "boards" && (
                  <div className="space-y-3 pt-3 pb-1">
                    <BoardPicker
                      workspacePublicId={publicId}
                      selected={boards[publicId] ?? []}
                      onChange={(change) =>
                        setBoards((before) => ({
                          ...before,
                          [publicId]: change(before[publicId] ?? []),
                        }))
                      }
                    />
                    <p className={hintClass}>
                      {t`It can't add boards or manage people and settings here, whatever you allow below.`}
                    </p>
                  </div>
                )}
              </li>
            ))}
            <li className="flex items-center justify-between gap-4 py-2">
              <span className="text-sm text-light-900 dark:text-dark-900">
                {t`Workspaces you join later`}
              </span>
              <AccessSelect
                label={t`Workspaces you join later`}
                value={later}
                options={["all", "none"]}
                onChange={(value) => {
                  if (value !== "boards") setLater(value);
                }}
              />
            </li>
          </ul>
        </div>

        <div>
          <h3 className={labelClass}>{t`Who can assign it cards`}</h3>
          <p className={twMerge("mt-1 mb-3", hintClass)}>
            {t`You always can, on any board it works on. An assigned card is a request to do what it says.`}
          </p>
          <div className="flex items-center justify-between gap-6">
            <p className="text-sm text-neutral-900 dark:text-dark-1000">
              {t`Let others on those boards assign it cards too`}
            </p>
            <Toggle
              label={t`Let others on those boards assign it cards too`}
              showLabel={false}
              isChecked={othersCanAssign}
              onChange={() =>
                othersCanAssign
                  ? setOthersCanAssign(false)
                  : setIsAskingOthers(true)
              }
            />
          </div>
          {isAskingOthers && (
            <WarningDialog
              question={t`Let others assign cards to this agent?`}
              warning={t`Anyone on those boards could ask it for something, and it works with the access you gave it. It might copy a thing they can't open themselves onto a card they can.`}
              onCancel={() => setIsAskingOthers(false)}
              onAllow={() => {
                setOthersCanAssign(true);
                setIsAskingOthers(false);
              }}
            />
          )}
        </div>

        <div>
          <h3 className={labelClass}>{t`What it may do`}</h3>
          <p className={twMerge("mt-1 mb-3", hintClass)}>
            {t`On those boards it can always create, edit, move, comment and archive. Anything it archives can be brought back.`}
          </p>
          <AgentRightsPicker value={can} onChange={setCan} />
        </div>
      </div>

      <div className="mt-5 flex items-center justify-end gap-3 border-t border-light-400 px-5 py-4 dark:border-dark-400">
        {isIncomplete && (
          <p className={hintClass}>{t`Choose at least one board.`}</p>
        )}
        <Button
          size="sm"
          type="submit"
          isLoading={isSaving}
          disabled={isIncomplete || isSaving}
        >
          {agent ? t`Save changes` : t`Create agent`}
        </Button>
      </div>
    </form>
  );
}
