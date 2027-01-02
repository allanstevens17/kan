import type { NodeViewProps } from "@tiptap/react";
import { NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";

import QuestionBlock from "~/components/Questions/QuestionBlock";

function QuestionView({ node, editor, deleteNode }: NodeViewProps) {
  return (
    <NodeViewWrapper contentEditable={false}>
      <QuestionBlock
        publicId={String(node.attrs.publicId)}
        onRemove={editor.isEditable ? deleteNode : undefined}
      />
    </NodeViewWrapper>
  );
}

/** Shows a question in the text as people see it. */
export const questionView = ReactNodeViewRenderer(QuestionView, {
  // Typing and clicking in it is its own business, not the text's.
  stopEvent: () => true,
  ignoreMutation: () => true,
});
