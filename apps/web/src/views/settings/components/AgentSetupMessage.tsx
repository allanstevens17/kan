import { t } from "@lingui/core/macro";

import type { AgentTool } from "~/utils/agents";
import Button from "~/components/Button";
import { useClipboard } from "~/hooks/useClipboard";
import { useModal } from "~/providers/modal";
import { agentToolName } from "~/utils/agents";
import { useSiteUrl } from "~/utils/siteUrl";
import { DialogTitle } from "./AgentForm";

export interface AgentSetup {
  code: string;
  tool: AgentTool;
}

/** Fork addition: what to send a tool so it sets itself up. No key in it. */
export default function AgentSetupMessage({ setup }: { setup?: AgentSetup }) {
  const { closeModal } = useModal();
  const { copied, copy } = useClipboard({ timeout: 2000 });
  const siteUrl = useSiteUrl();
  if (!setup) return null;

  const command = `curl -fsSL ${siteUrl}/agent/install.sh | bash -s -- ${siteUrl} --code ${setup.code}`;
  const message = [
    t`Set yourself up to work my Kan boards. This is my own Kan site. Run this on the computer you work on:`,
    command,
    t`The code works once, within an hour. When it is done, run "kan start" and follow what it says.`,
  ].join("\n\n");
  const toolName = agentToolName(setup.tool);

  return (
    <div className="p-5">
      <DialogTitle>{t`Send this to ${toolName}`}</DialogTitle>
      <p className="mb-3 text-xs text-pretty text-light-900 dark:text-dark-900">
        {t`Paste it as a message. It holds a one-time code, not a key, so it is worth nothing once used. It works on Mac and Linux.`}
      </p>
      <pre className="rounded-md bg-light-100 px-3 py-2.5 font-mono text-xs leading-5 break-words whitespace-pre-wrap text-neutral-900 dark:bg-dark-200 dark:text-dark-1000">
        {message}
      </pre>
      <div className="mt-5 flex justify-end gap-2">
        <Button size="sm" variant="secondary" onClick={closeModal}>
          {t`Done`}
        </Button>
        <Button size="sm" onClick={() => copy(message)}>
          {copied ? t`Copied` : t`Copy message`}
        </Button>
      </div>
    </div>
  );
}
