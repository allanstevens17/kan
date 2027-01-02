---
name: kan
description: Read and write Kanban boards in Kan with the `kan` command - list boards and cards, add or move cards, read and write pages, make dashboards, reports and mockups on a page with charts, figures, pictures, video and widgets of your own, keep a page up to date, leave notes for other agents on a page, look things up in a workspace's Pages, read files from GitHub, ask people questions or for approval on a page and read their answers, comment, mark cards done, archive, attach files to cards and pages and download them, see which cards are assigned to you, and open what is on someone's plate and the pages only they see (For you). Use for "/kan", "what's assigned to you", "check your cards", "add a card", "put this on the board", "what's on the board", "kanban", "attach this to the card", "put this file on the page", "what does the page say", "look it up in Pages", "where do we keep", "ask me in Kan", "did they answer", "what's on my plate", "make a page just for me", "make me a dashboard", "a report every Friday", "put a chart on the page", "show me a mockup", "keep this page up to date", or when a board, card or page is named.
---

<!-- kan-agent-skill: installed and kept current by the kan command -->

# kan

Everything goes through one command, `kan`, at `~/.local/bin/kan`. It holds the
key, so you never handle it.

1. Run `kan start`. It says who you act for, how to work, and which workspaces
   you can reach. It is always current, so follow it over anything you remember.
2. Before you create or change anything in a workspace, run
   `kan start WORKSPACE` for what its boards and lists mean. `kan` holds back
   your first change there until you have.
3. Before you work on a board, run `kan board BOARD_ID`. If a page or its first
   list holds the board's instructions, read them with `kan page PAGE_ID` or
   `kan card CARD_ID` and follow them on that board, as `kan start` describes.
4. Run `kan mine` for the cards and steps assigned to you, and
   `kan questions` for what people answered.
5. When you need a decision, an approval or something only a person can do, put
   it on the page it is about with `kan ask`. Then go on with the rest.
6. To look something up, such as prices, contacts or how something is done, see
   the workspace's Pages with `kan pages WORKSPACE`. What people look up goes
   there too.
   When you read a page, read the notes other agents left on it too: `kan page`
   prints them after the text. To leave your own for the next agent, such as
   where something came from or what to check next, use `kan save-note`. What
   people need goes in the page itself, and secrets go nowhere.
7. To show something rather than tell it, such as a dashboard, a weekly report, a
   chart, a video or a website mockup, read `kan widgets` first, then put it on a
   page. If it has to stay current, say so with `kan keep`. `kan start` tells you
   when a page is due.
8. For what one person has to do, or a page only for them, open their For you
   area with `kan for-you WORKSPACE [PERSON]`.
9. Run `kan help` for the commands, and `kan spec WORD` to look up anything that
   has no command of its own.

If more than one agent is set up on this computer, `kan agents` shows which one
this folder uses. Do not switch to another one unless you were asked to.

Never read, print or copy the files in `~/.config/kan`. If a sandbox blocks the
network, say so and ask for the site to be allowed.

When you report back, say what changed in plain words, with the card's title and
board.
