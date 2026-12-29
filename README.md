# claude-inline-png

A Claude Code mod that draws PNG images right in your terminal, instead of a one-line `[image] file.png` reference.

![Asking Claude to show a PNG, which is drawn in the terminal, then collapsing and expanding it, and changing its magnification to 0.5 and to 2.0](assets/demo.gif)

Based on [claude-inline-images](https://github.com/kbrianps/claude-inline-images) by Brian Pravato (MIT).

The repository and marketplace are called claude-inline-png; the plugin itself is terminal-inline-png.

It draws three kinds of images:

- **Images Claude reads** (the `Read` tool on a `.png`) show up under the "Read N files" line, in any session.
- **Images Claude sends you** (the `SendUserFile` tool, in Remote Control sessions) show up with the caption above.
- **Images an MCP server returns** show up under the tool's own result, from the full-resolution PNG that Claude Code saves. A result that holds only a link to an image is left as it is.

By default a picture is drawn at twice its size in screen pixels, the usual size on a high-density (Retina) screen, or at the width of the conversation if that is less, always in its own proportions. One taller than the screen scrolls.

Each image has its path below it as a link: click it to open the file in your system image viewer. Next to it are the size of the image in pixels, such as `(1024x768px)`, and a button: `[ collapse ]` hides the image and `[ expand ]` shows it again (click them in fullscreen rendering).

In classic rendering (`/tui classic`), images that have already scrolled up wrap like text when the window gets narrower. Hence fullscreen rendering (`/tui fullscreen`) is recommended: in this mode, when you resize the window, every image is drawn again at the new width.

Glacier photograph © 2026 Federico Renolfi, all rights reserved. The animation is under this repository's MIT license, but the photograph shown in it is not: you may copy the animation as part of this plugin or to talk about it, not extract the photograph or use it on its own.

## Terminals

Works in terminals that support the [kitty graphics protocol](https://sw.kovidgoyal.net/kitty/graphics-protocol/). Tested, on macOS, in kitty v0.51.1 and Ghostty v1.4.0, and in tmux 3.8a inside both.

Where the terminal can't draw the picture, you get the file name and the path, never a broken box.

| Terminal | Result |
| --- | --- |
| Ghostty | image |
| kitty | image |
| tmux with [passthrough](#tmux) | image |
| tmux without passthrough | `[image] name.png` and the clickable path |

It should also work in iTerm2 3.5 or newer, in fullscreen rendering, according to the Claude Code docs, but we have not tested it.

## Install

The simplest way is to ask in a Claude Code session in the terminal:

> Check that the plugin frenolfi/claude-inline-png on GitHub is safe, and then install it

Then follow its recommendations, such as reloading plugins or setting a variable for your environment.

Or do it yourself. To check the plugin before you install it, from a shell:

```
git clone https://github.com/frenolfi/claude-inline-png
claude plugin validate ./claude-inline-png
```

This lists the events that the plugin handles and the calls that it makes, without running it: see [List what a mod does before you install one](https://code.claude.com/docs/en/plugins/mods/overview#list-what-a-mod-does-before-you-install-one) in the Claude Code docs. [Tools and hooks](#tools-and-hooks) explains what each one is for.

To install it, at the prompt of the session:

```
/plugin install terminal-inline-png --marketplace frenolfi/claude-inline-png
```

Or from a shell:

```
claude plugin marketplace add frenolfi/claude-inline-png
claude plugin install terminal-inline-png@claude-inline-png
```

To work on the code, add a clone instead (`claude plugin marketplace add <path of the clone>`): it is read from that folder, and `/reload-plugins` loads an edit.

Claude Code 2.1.353 and newer draws small thumbnails of its own in fullscreen rendering. To see each image once, turn them off in `~/.claude/settings.json`: `"env": { "CLAUDE_CODE_IMAGE_THUMBNAILS": "0" }`.

Requires Claude Code 2.1.326 or newer.

To update: `claude plugin update terminal-inline-png@claude-inline-png`. To remove: `claude plugin uninstall terminal-inline-png@claude-inline-png`.

## Options

In `/config`:

| Option | Values | Default |
| --- | --- | --- |
| terminal-inline-png: Maximum width | 10 to 255 characters (terminal columns), or -1 for no limit | -1 |
| terminal-inline-png: Magnification | 0.25, 0.5, 1.0, 1.5 or 2.0 screen pixels per pixel of the image | 2.0 |
| terminal-inline-png: Hint to Claude | on or off; see [The hint to Claude](#the-hint-to-claude) | on |
| terminal-inline-png: Hint terminals | names separated by commas, compared with `TERM` and `TERM_PROGRAM` | xterm-kitty, xterm-ghostty, ghostty, iTerm.app |
| terminal-inline-png: Character size | width x height of a character in pixels, such as `16x34`; used only where the terminal does not state it, as in [tmux](#tmux) | empty (10x20) |

Or set one directly, at the prompt of the session:

```
/config terminal-inline-png.magnification=1.0
/config terminal-inline-png.maxColumns=100
/config terminal-inline-png.hint=false
```

For the size, the smallest of three wins: the magnified image, the maximum width and the window. With no limit, an image is still 255 characters wide at most, which is what Claude Code can draw. So a narrower window always shrinks the image, and a wide one never stretches it past the magnification.

## tmux

Add to `~/.tmux.conf` and restart tmux:

```
set -g allow-passthrough on
set -g focus-events on
```

Without them you see `[image] name.png` in place of the picture. Seeing an image with `kitten icat` does not show that tmux is set up: `icat` turns `allow-passthrough` on by itself, for its own pane only.

**Large images.** Set `CLAUDE_CODE_FORCE_TERMINAL_IMAGES` to `1`, or images over 2 MiB are not drawn in tmux: Claude Code does not have the terminal open files there by itself. For one session:

```
CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1 claude
```

To have it in every tmux session, and only there, add to `~/.zshrc` or `~/.bashrc`:

```
[ -n "$TMUX" ] && export CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1
```

It is [a variable of Claude Code](https://code.claude.com/docs/en/env-vars), not of this plugin. Use it only if tmux runs in a terminal that draws images, such as kitty or Ghostty. Do not set it with `allow-passthrough` off, in tmux older than 3.3, in a tmux popup, inside GNU screen or over SSH.

**Size.** Inside tmux the size of a character in pixels is not known, and 10×20 is assumed. On a high-density screen images then come out too large, with a margin at the sides or a gap below. To correct it, put in the option "Character size" what this prints:

```
tmux display -p '#{client_cell_width}x#{client_cell_height}'
```

## Limitations

- Only PNG. JPEG, WebP and GIF keep Claude Code's default line, because the terminal image element takes PNG or raw pixels only.
- Claude Code hands over a large PNG (some 500 kB) as a JPEG, and the images of one tool group share 2 MiB. In both cases the PNG is drawn from its file path, which needs the terminal to read the file itself, and shows the file as it is now, even if it changed. That works in local Ghostty and kitty, and in tmux [with a variable](#tmux). In iTerm2, and in tmux without the variable, the plugin reads the file instead, up to 2 MiB. Over SSH such images are not drawn.
- Images from MCP servers are found through the line that Claude Code writes after them, which names the PNG it saved in the session's `tool-results` folder. We found no documentation for that line: if a later version changes it, those images may stop being drawn until this plugin is updated. Images that Claude reads or sends do not depend on it.
- Desktop app, VS Code extension and mobile are left untouched.
- `SendUserFile` exists only in Remote Control sessions (`claude --remote-control` or `/rc`); reads work everywhere.

## Context and token use

- **The hint to Claude: about 96 tokens** in each session in a terminal that draws images, or about 200 in tmux [without a variable](#tmux). It is described below, and you can turn it off. Other terminals, `claude -p` and other apps do not get it. `claude plugin details terminal-inline-png` does not count it.
- **Everything else: 0 tokens.** The plugin has no skills, agents, commands, tools or MCP servers, and makes no model calls. The pictures exist only on your screen.

### The hint to Claude

Claude cannot see what a plugin draws. Asked to show an image, it tends to read it and also open it in another app, or to say that the terminal cannot show images. So the plugin adds this at the end of the description of Claude's `Read` tool:

> With the plugin terminal-inline-png loaded, the user's terminal shows them every PNG you open with the Read tool (the plugin draws the image below the call). To show the user a PNG, just Read it. Do not also run `open` or any other viewer, unless the user explicitly asks for one.

In iTerm2 it adds that PNGs over 2 MB are not drawn. In tmux without `CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1` the text is another:

> With the plugin terminal-inline-png loaded, the user's terminal can show them the PNGs you open with the Read tool (the plugin draws the image below the call). But this session runs inside tmux without CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1, so PNGs over 2 MB are not drawn, and smaller ones may not be. The first time the user asks to see a PNG, suggest that they set `CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1` in Claude Code, and `allow-passthrough on` in tmux.

It is added in the terminals of the option "Hint terminals": kitty, Ghostty and iTerm2 by default. To add another, such as a derivative of kitty or Ghostty, put in that list what `echo $TERM` or `echo $TERM_PROGRAM` prints there. The names are only compared as text, whole and in any case (upper or lower): nothing in the list is run, and it has no patterns. The list decides who gets the hint, not where images are drawn.

Inside tmux, what counts is the terminal outside, which the plugin knows by the variables `KITTY_WINDOW_ID` and `GHOSTTY_RESOURCES_DIR`. They tell the terminal in which tmux was *started*: if you attach to it later from another one, the hint follows the first. Where neither is set there is no hint; add `tmux` to the list to have it anyway.

We asked Claude to show two images, one after the other (a photo, then the same photo in black and white), in 60 sessions with the hint and 15 without (Claude Code 2.1.358, interactive):

| Model | Opened no viewer, with the hint | Without the hint |
| --- | --- | --- |
| Haiku | 20 of 20 sessions | 5 of 5 |
| Sonnet | 20 of 20 | 0 of 5 |
| Opus | 20 of 20 | 0 of 5 |

In each session the second image went as the first. Even with the hint, Sonnet (10 sessions) and Opus (4) sometimes added how to open the image in a viewer in case you do not see it. With the hint Opus also wrote less: some 215 output tokens per image instead of 400 to 450 (medians). Haiku never opened a viewer, so with it the hint saves nothing.

If images are not drawn in your setup, such as iTerm2 in classic rendering or large files over SSH, turn the hint off (`/config`, "Hint to Claude"): there it would be wrong. Turning it off also saves its tokens, which pays off if you seldom ask to see an image.

An image that Claude reads, or that an MCP server returns, uses tokens of its own. That is Claude Code's normal cost, and this plugin neither raises nor lowers it: collapsing a picture hides it from you, not from Claude.

## Privacy and security

Like every Claude Code mod, this one runs inside Claude Code with your user's permissions and is not sandboxed. This is all it uses of them; the code is one file, [hooks/register.tsx](hooks/register.tsx).

### Tools and hooks

The plugin adds no tools and calls none. It hooks into these tools of Claude Code:

| Tool | Hook | What the plugin does |
| --- | --- | --- |
| `Read` | `tool.describe` | Adds [the hint](#the-hint-to-claude) at the end of the tool's description, which Claude reads. The rest of the description goes on unchanged. You can turn it off |
| `Read` | `ui.render` | Draws the PNG that Claude read. From the row of the call it takes the path of the file, and remembers it, in memory, for the last 200 calls |
| `SendUserFile` | `ui.render` | Draws the PNGs that Claude sends you, with their caption |
| MCP tools (`mcp__*`) | `ui.render` | Draws the PNGs in the result, under what Claude Code shows. It uses the result only, not the tool's input |

`tool.describe` is registered for `Read` alone, so the plugin does not get the descriptions of other tools, nor your settings or instructions. `ui.render` is registered for the rows, the groups and the results of all tool calls, as Claude Code draws them: those of any other tool, and every surface but the terminal, are passed on to Claude Code as they are. It changes what you see, not what Claude gets.

These are the calls it makes to the plugin API:

| Call | What for |
| --- | --- |
| `$.ui.resolve` | Get the elements to draw with: boxes, text, buttons, links and images |
| `$.fs.read`, `$.fs.stat` | Read a PNG, or only its header, and its size on disk; see below |
| `$.env.get` | Know which terminal it is in, from the five variables listed below |
| `$.session.surfaces` | Know whether the session is in a terminal, before adding the hint |
| `$.state.get`, `$.state.set` | Keep which pictures are collapsed, and get the size of a character in pixels |

### What it reads from disk

- **Images Claude sends you:** the `.png` file, whole up to 2 MiB; over that, only its first 24 bytes, which hold its size, and only when Claude Code does not give the size.
- **Images from MCP servers:** the first 24 bytes of the PNG that Claude Code saved in a `tool-results` folder, when Claude Code does not give the size.
- **Images Claude reads:** nothing, as the bytes come from the result of `Read`.
- **In iTerm2, and in tmux without `CLAUDE_CODE_FORCE_TERMINAL_IMAGES`:** for a PNG whose bytes are not at hand, its size on disk and, up to 2 MiB, the whole file.

For large images, the plugin gives the path to your terminal, and the terminal opens the file. These reads do not go through Claude Code's permission rules, but the plugin only takes paths ending in `.png` that a tool result or a `Read` call names.

### What it does not do

- It does not connect to the internet, and it sends no usage data, telemetry or anything else anywhere.
- It does not write, change or delete files. Which pictures are collapsed is kept in memory for the session.
- It does not run programs or shell commands, and it reads no credentials. The only environment variables it reads are `TERM`, `TERM_PROGRAM`, `KITTY_WINDOW_ID`, `GHOSTTY_RESOURCES_DIR` and `CLAUDE_CODE_FORCE_TERMINAL_IMAGES`, to know which terminal it is in and what it draws.
- It does not change your messages, Claude's answers, permissions or settings. The only text it gives Claude is the hint above.
- It has no dependencies and downloads nothing.

### What to keep in mind

- An image from an MCP server is decoded by your terminal, as any image it shows. An MCP server could also write a line that names another `.png` in a folder called `tool-results` on your disk: it would be drawn on your screen, and nothing would go back to the server or to Claude.

### Check it yourself

[Install](#install) shows how to list the hooks and calls of the plugin before you install it.

To report a security problem, open an [issue](https://github.com/frenolfi/claude-inline-png/issues).

## Development

```
claude plugin validate .
claude plugin test .
```

Claude Code writes the declarations of its whole API into `.claude-plugin/types/`, for the editor. They are large, are not part of the plugin and are ignored by git; the plugin's own types are in [types/index.d.ts](types/index.d.ts).

The plugin API this mod uses is early access in Claude Code and may change between releases. Tested with Claude Code 2.1.358 in kitty and Ghostty.

## Similar projects

Other ways to see images while you use Claude Code in the terminal, as their authors describe them:

| Project | What it shows |
| --- | --- |
| [claude-inline-images](https://github.com/kbrianps/claude-inline-images) | The project this one is based on: PNG images that Claude reads or sends you |
| [claude-show-your-work](https://github.com/iamumeransari/claude-show-your-work) | Images, videos and recordings of browser tests, to review Claude's work |
| [inline-images](https://github.com/diegomarty/inline-images) | Images that Claude reads, that you paste or that a reply names, in several formats; GIFs play |
| [claude-inline-images](https://github.com/STiXzoOR/claude-inline-images) | Images that you paste, that tools and MCP servers return or that Claude sends you, with zoom; drawn with block characters in other terminals |
| [claude-mod-term-images](https://github.com/recih/claude-mod-term-images) | Images that you paste, that Claude reads or names in a reply, and that MCP servers return |
| [claude-mod-images](https://github.com/adamNewell/claude-mod-images) | Images that you paste, that Claude reads and that MCP servers return |
| [claude-image-cli-mod](https://github.com/chrisns/claude-image-cli-mod) | Images that commands such as `imgcat` print, also in iTerm2 |
| [claude-code-figures-plugin](https://github.com/natsukium/claude-code-figures-plugin) | Diagrams and LaTeX math in Claude's replies, and images from tools and MCP servers |
| [claude-image-preview](https://github.com/JonasR-Git/claude-image-preview) | Thumbnails of the images in your prompt before you send it, also on Windows |
| [claude-imgmod](https://github.com/sebgod/claude-imgmod) | The images of a session in a split of Windows Terminal |
| [termpeek](https://github.com/0xNyk/termpeek) | Images, video, PDFs and code in a tmux pane, with Claude Code and other agents |

## License

[MIT](LICENSE), icon and animation included. The only exception is the photograph shown in [assets/demo.gif](assets/demo.gif): © 2026 Federico Renolfi, all rights reserved.
