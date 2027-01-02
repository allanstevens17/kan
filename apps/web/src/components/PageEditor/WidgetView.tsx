import type { NodeViewProps } from "@tiptap/react";
import { t } from "@lingui/core/macro";
import { NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import {
  HiEllipsisHorizontal,
  HiOutlineArrowDown,
  HiOutlineArrowUp,
  HiOutlinePencil,
  HiOutlinePencilSquare,
  HiOutlineTrash,
} from "react-icons/hi2";

import Dropdown from "~/components/Dropdown";
import WidgetBlock from "~/components/Widgets/WidgetBlock";
import { useWidgetsPage } from "~/components/Widgets/WidgetsContext";
import { moveBlock } from "./widgetNode";

function WidgetView({
  node,
  editor,
  getPos,
  deleteNode,
  updateAttributes,
}: NodeViewProps) {
  const source = String(node.attrs.source);
  const onEdit = useWidgetsPage()?.onEdit;
  const move = (way: "up" | "down") => {
    const position = getPos();
    if (position !== undefined) moveBlock(editor, position, way);
  };
  // Between two widgets there is no line to put the cursor on.
  const writeUnder = () => {
    const position = getPos();
    if (position === undefined) return;
    const under = position + node.nodeSize;
    editor
      .chain()
      .insertContentAt(under, { type: "paragraph" })
      .focus(under + 1)
      .run();
  };
  return (
    <NodeViewWrapper
      contentEditable={false}
      className="group/block not-prose relative my-4"
    >
      <WidgetBlock source={source} />
      {editor.isEditable && (
        // Over the edge, so that it covers nothing.
        <div className="absolute -top-3.5 right-3 z-10 rounded-md border border-light-500 bg-light-50 opacity-0 shadow-sm transition-opacity group-hover/block:opacity-100 focus-within:opacity-100 has-data-[state=open]:opacity-100 dark:border-dark-500 dark:bg-dark-200">
          <Dropdown
            ariaLabel={t`Widget options`}
            buttonClassName="h-6 w-8"
            items={[
              [
                ...(onEdit
                  ? [
                      {
                        label: t`Edit`,
                        icon: <HiOutlinePencil />,
                        action: () =>
                          onEdit(source, (changed) =>
                            updateAttributes({ source: changed }),
                          ),
                      },
                    ]
                  : []),
                {
                  label: t`Write under it`,
                  icon: <HiOutlinePencilSquare />,
                  action: writeUnder,
                },
                {
                  label: t`Move up`,
                  icon: <HiOutlineArrowUp />,
                  action: () => move("up"),
                },
                {
                  label: t`Move down`,
                  icon: <HiOutlineArrowDown />,
                  action: () => move("down"),
                },
              ],
              [
                {
                  label: t`Remove`,
                  icon: <HiOutlineTrash />,
                  isDanger: true,
                  action: deleteNode,
                },
              ],
            ]}
          >
            <HiEllipsisHorizontal className="h-4 w-4 text-light-950 dark:text-dark-950" />
          </Dropdown>
        </div>
      )}
    </NodeViewWrapper>
  );
}

/** Shows a widget in the text as people see it. */
export const widgetView = ReactNodeViewRenderer(WidgetView, {
  // Typing and clicking in it is its own business, not the text's.
  stopEvent: () => true,
  ignoreMutation: () => true,
});
