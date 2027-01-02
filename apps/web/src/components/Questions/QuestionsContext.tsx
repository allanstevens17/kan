import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useMemo } from "react";

import type { getPageQuestions } from "@kan/api-client/hooks";
import {
  getGetPageQuestionsQueryKey,
  useAddQuestionNote,
  useGetPageQuestions,
  useRespondToQuestion,
} from "@kan/api-client/hooks";

import type { Question } from "./questionText";

type Response = Awaited<ReturnType<typeof getPageQuestions>>;

export interface QuestionsBoard {
  publicId: string;
  workspace: { publicId: string };
}

interface QuestionsOnPage {
  pagePublicId: string;
  board: QuestionsBoard;
  /** Undefined until they are loaded. */
  questions?: Question[];
  isError: boolean;
  /** Opens the form to change one. Not there without the right to. */
  onEdit?: (questionPublicId: string) => void;
}

const QuestionsContext = createContext<QuestionsOnPage | null>(null);

/** Null where there is a page's text, but not the page itself. */
export const useQuestionsOnPage = () => useContext(QuestionsContext);

/** Fork addition. The questions on a page, for the blocks in its text. */
export function QuestionsProvider({
  pagePublicId,
  board,
  onEdit,
  children,
}: Pick<QuestionsOnPage, "pagePublicId" | "board" | "onEdit"> & {
  children: ReactNode;
}) {
  const { data: questions, isError } = useGetPageQuestions(pagePublicId, {
    query: { select: (res) => res.data.results },
  });
  const value = useMemo(
    () => ({ pagePublicId, board, questions, isError, onEdit }),
    [pagePublicId, board, questions, isError, onEdit],
  );
  return (
    <QuestionsContext.Provider value={value}>
      {children}
    </QuestionsContext.Provider>
  );
}

/** Puts a question as it is now among the others of its page. */
export function useKeepQuestion(pagePublicId: string) {
  const queryClient = useQueryClient();
  const queryKey = getGetPageQuestionsQueryKey(pagePublicId);

  return {
    keep: ({ data }: { data: Omit<Question, "isOnPage"> }) => {
      queryClient.setQueryData<Response>(queryKey, (old) => {
        if (!old) return old;
        const { results } = old.data;
        const isNew = !results.some((q) => q.publicId === data.publicId);
        return {
          ...old,
          data: {
            results: isNew
              ? [...results, { ...data, isOnPage: true }]
              : results.map((question) =>
                  question.publicId === data.publicId
                    ? { ...question, ...data }
                    : question,
                ),
          },
        };
      });
      void queryClient.invalidateQueries({
        predicate: ({ queryKey: [url] }) =>
          typeof url === "string" && url.endsWith("/decisions"),
      });
    },
    reload: () => queryClient.invalidateQueries({ queryKey }),
  };
}

export function useQuestionActions(pagePublicId: string) {
  const { keep, reload } = useKeepQuestion(pagePublicId);
  const mutation = {
    onSuccess: keep,
    // Most likely it isn't what it was when it was read.
    onError: () => void reload(),
  };
  return {
    respond: useRespondToQuestion({ mutation }),
    addNote: useAddQuestionNote({ mutation }),
  };
}
