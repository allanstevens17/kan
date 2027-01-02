export function getBoardReturnUrl(
  returnUrl: string | string[] | undefined,
  boardUrl: string,
  /** Where else it may go back to. */
  otherUrls: string[] = [],
) {
  if (
    typeof returnUrl !== "string" ||
    !returnUrl.startsWith("/") ||
    returnUrl.startsWith("//")
  ) {
    return boardUrl;
  }

  try {
    const url = new URL(returnUrl, "http://localhost");
    if (
      url.origin !== "http://localhost" ||
      ![boardUrl, ...otherUrls].includes(url.pathname)
    ) {
      return boardUrl;
    }

    return `${url.pathname}${url.search}`;
  } catch {
    return boardUrl;
  }
}

// Fork addition: a board shows the card named in ?card= in a panel beside it.
const withCard = (boardPath: string, cardPublicId: string | null) => {
  const url = new URL(boardPath, "http://localhost");
  url.searchParams.delete("card");
  if (cardPublicId) url.searchParams.set("card", cardPublicId);
  return `${url.pathname}${url.search}`;
};

export const boardUrlWithCard = (boardPath: string, cardPublicId: string) =>
  withCard(boardPath, cardPublicId);

export const boardUrlWithoutCard = (boardPath: string) =>
  withCard(boardPath, null);
