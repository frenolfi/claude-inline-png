import { atom, read, update } from 'claude-code'
import type { BuiltinToolResults, Elements, EngineInterface, ImageSource, PluginOptions, Register, RenderViewport } from 'claude-code'

type TOutput = BuiltinToolResults['SendUserFile']
type TReadOutput = BuiltinToolResults['Read']
type TAttachment = TOutput['attachments'][number]
type TSize = { width: number; height: number }
/** The person's options: the widest a picture is drawn, in columns, its screen pixels per pixel, and the cell where the terminal states none. */
type TLimits = { columns: number; zoom: number; cell: TSize }
type TPicture = { size: TSize | null; png: string | null }

/** What an Image takes at most, each way. */
const MAX_CELLS = 255
const MIN_COLUMNS = 10
/** Screen pixels per pixel of the picture: 2 is its usual size on a high-density screen. */
const DEFAULT_ZOOM = 2
/** The conversation's width and the cell's size, where the terminal does not say. */
const FALLBACK_COLUMNS = 84
const FALLBACK_CELL: TSize = { width: 10, height: 20 }
const READ_PATHS_LIMIT = 200
const MARGIN = 4
/** The start of a PNG file, up to its width and height. */
const HEADER_BYTES = 24
/** The bytes one drawing's pictures may hold together; past it the terminal reads the file. */
const MAX_INLINE_BYTES = 2 * 1024 * 1024
const CACHE_LIMIT = 24
const FALLBACK_SIZE: TSize = { width: 1600, height: 1000 }

const pictures = new Map<string, TPicture>()
const readPaths = new Map<string, string>()

const collapsed = atom({ plugin: 'terminal-inline-png', key: 'collapsed' } as const, {})

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

const decodeBase64 = (text: string) => {
  const bytes: number[] = []
  let buffer = 0
  let bits = 0

  for (const char of text) {
    const value = ALPHABET.indexOf(char)
    if (value < 0) continue
    buffer = (buffer << 6) | value
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes.push((buffer >> bits) & 0xff)
    }
  }

  return new Uint8Array(bytes)
}

/** The size a PNG's header states; null where the bytes are no PNG, are cut short or state no size. */
const pngSize = (base64: string): TSize | null => {
  const header = decodeBase64(base64.slice(0, 44))
  if (header.length < HEADER_BYTES) return null

  const isSignature = header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47
  if (!isSignature) return null

  const view = new DataView(header.buffer)
  const size = { width: view.getUint32(16), height: view.getUint32(20) }
  return size.width > 0 && size.height > 0 ? size : null
}

const isDrawable = (file: TAttachment) =>
  file.isImage &&
  file.path.startsWith('/') &&
  /\.png$/i.test(file.path) &&
  file.pathValidated !== false

const hasError = (file: TAttachment) => Boolean(file.upload_error || file.partial_error)

const cacheKey = (file: TAttachment) => `${file.path}:${file.size}`

const remember = (key: string, picture: TPicture) => {
  pictures.delete(key)
  pictures.set(key, picture)
  if (pictures.size > CACHE_LIMIT) {
    const oldest = pictures.keys().next().value
    if (oldest !== undefined) pictures.delete(oldest)
  }
}

const fileUrl = (path: string) => `file://${path.split('/').map(encodeURIComponent).join('/')}`

/** `options` as limits. A negative width is no limit; another out of range is brought into it; what is no number is the default. */
const limitsOf = (options: PluginOptions): TLimits => {
  const columns = Number(options.maxColumns ?? -1)
  const zoom = Number(options.magnification ?? DEFAULT_ZOOM)
  const [, width, height] = /^\s*([1-9]\d{0,2})\s*x\s*([1-9]\d{0,2})\s*$/i.exec(String(options.characterSize ?? '')) ?? []

  return {
    columns: columns >= 0 ? Math.min(MAX_CELLS, Math.max(MIN_COLUMNS, Math.floor(columns))) : MAX_CELLS,
    zoom: zoom > 0 && Number.isFinite(zoom) ? zoom : DEFAULT_ZOOM,
    cell: width && height ? { width: Number(width), height: Number(height) } : FALLBACK_CELL,
  }
}

/** The box of cells in the picture's proportions: magnified, or as wide as the limit or the conversation if less. A tall one scrolls. */
const boxFor = ({ width, height }: TSize, viewport: RenderViewport | undefined, cell: TSize, limits: TLimits) => {
  const maxColumns = Math.min(limits.columns, Math.max(MIN_COLUMNS, (viewport?.columns ?? FALLBACK_COLUMNS) - MARGIN))
  const zoom = Math.min(limits.zoom, (maxColumns * cell.width) / width, (MAX_CELLS * cell.height) / height)

  return {
    columns: Math.min(maxColumns, Math.max(1, Math.round((width * zoom) / cell.width))),
    rows: Math.min(MAX_CELLS, Math.max(1, Math.round((height * zoom) / cell.height))),
  }
}

/** One cell in pixels; reading it while drawing draws again when the font size changes. */
const cellSize = async ($: EngineInterface, { cell }: TLimits): Promise<TSize> =>
  (await read($, { plugin: 'engine', key: 'cellPixels' })) ?? cell

/** One picture to draw. `png` is absent when its bytes are not at hand: then `path` is a PNG file. `isReduced`: `size` may not be the original's. */
type TShown = { id: string; name: string; size: TSize; isReduced?: boolean; png?: string | null; path?: string; generation?: number }

const isPngFile = (path?: string): path is string => path !== undefined && path.startsWith('/') && /\.png$/i.test(path)

/** A picture Read answered. A PNG over some 500 kB comes back as a JPEG, which an Image does not take: its file is drawn. */
const readImage = (id: string, output: unknown, path?: string): TShown | null => {
  const result = output as TReadOutput | undefined
  if (!result || result.type !== 'image') return null

  const { base64, dimensions, originalSize, type } = result.file
  const png = type === 'image/png' ? base64 : undefined
  if (!png && !isPngFile(path)) return null

  const width = dimensions?.originalWidth ?? dimensions?.displayWidth
  const height = dimensions?.originalHeight ?? dimensions?.displayHeight
  const size = width && height ? { width, height } : png ? pngSize(png) : FALLBACK_SIZE

  const isReduced = !dimensions?.originalWidth || !dimensions.originalHeight

  return size ? { id, name: path?.split('/').pop() ?? 'image.png', size, isReduced, png, path, generation: originalSize } : null
}

type TBlock = { type?: string; text?: string; source?: { media_type?: string; data?: string } }

/**
 * The line Claude Code writes after an image of an MCP result: the file it saved, and its size when it was reduced.
 * A server can write such a line too, so a path with control characters or a `..` step is not taken.
 */
const SAVED_IMAGE =
  /^\[Image: source: ((?!.*\/\.\.\/)\/[^\x00-\x1f\x7f]+?\/tool-results\/[^/\x00-\x1f\x7f]+?\.png)(?:, original ([1-9]\d*)x([1-9]\d*)[^\]]*)?\]/

/** The size of a PNG file, from its first bytes alone; null where it cannot be read. */
const headerSize = async ($: EngineInterface, path: string): Promise<TSize | null> => {
  try {
    return pngSize((await $.fs.read(path, { as: 'bytes', offset: 0, length: HEADER_BYTES })).base64)
  } catch {
    return null
  }
}

/** A PNG file's bytes; null where it is over 2 MiB, is no PNG or cannot be read. */
const smallFile = async ($: EngineInterface, path: string): Promise<string | null> => {
  try {
    if ((await $.fs.stat(path)).size > MAX_INLINE_BYTES) return null
    const { base64 } = await $.fs.read(path, { as: 'bytes' })
    return pngSize(base64) ? base64 : null
  } catch {
    return null
  }
}

/** The size of a saved MCP picture; kept, since a saved result does not change. */
const fileSize = async ($: EngineInterface, path: string): Promise<TSize> => {
  const known = pictures.get(path)
  if (known) return known.size ?? FALLBACK_SIZE

  const size = await headerSize($, path)
  remember(path, { size, png: null })

  return size ?? FALLBACK_SIZE
}

/** The pictures of an MCP tool's result: the saved original where there is one, else a PNG's own bytes. */
const mcpImages = async ($: EngineInterface, id: string, output: unknown): Promise<TShown[]> => {
  const blocks = (Array.isArray(output) ? output : (output as { content?: unknown } | undefined)?.content) as unknown
  if (!Array.isArray(blocks)) return []

  const images: TShown[] = []
  for (const [index, block] of (blocks as TBlock[]).entries()) {
    if (block?.type !== 'image') continue

    const key = `${id}:${index}`
    const saved = SAVED_IMAGE.exec((blocks[index + 1] as TBlock | undefined)?.text ?? '')
    if (saved?.[1]) {
      const path = saved[1]
      const size = saved[2] ? { width: Number(saved[2]), height: Number(saved[3]) } : await fileSize($, path)
      images.push({ id: key, name: path.split('/').pop() ?? path, size, path })
      continue
    }

    const png = block.source?.media_type === 'image/png' ? block.source.data : undefined
    const size = png ? pngSize(png) : null
    if (png && size) images.push({ id: key, name: 'image.png', size, png })
  }

  return images
}

const isMcp = (tool: string) => tool.startsWith('mcp__')

/** Each picture's source: its bytes while they fit together, else its file, else none. */
const sourcesOf = (images: TShown[]) => {
  let room = MAX_INLINE_BYTES

  return images.map((image): ImageSource | null => {
    const bytes = image.png ? (image.png.length * 3) / 4 : Infinity
    if (image.png && bytes <= room) {
      room -= bytes
      return { png: image.png }
    }

    return isPngFile(image.path) ? { file: image.path, format: 'png', generation: image.generation } : null
  })
}

/** TERM and TERM_PROGRAM, in lower case, and whether Claude Code draws files where it would not by itself. */
const terminalOf = async ($: EngineInterface) => ({
  term: ((await $.env.get('TERM')) ?? '').toLowerCase(),
  program: ((await $.env.get('TERM_PROGRAM')) ?? '').toLowerCase(),
  isForced: (await $.env.get('CLAUDE_CODE_FORCE_TERMINAL_IMAGES')) === '1',
})

/** Whether a picture is drawn here from its bytes alone, never from its file. */
const isBytesOnly = async ($: EngineInterface) => {
  const { program, isForced } = await terminalOf($)
  return program === 'iterm.app' || (program === 'tmux' && !isForced)
}

/** The pictures, with the bytes of those up to 2 MiB that are known by their file alone, where the terminal draws no file. */
const withBytes = async ($: EngineInterface, images: TShown[]): Promise<TShown[]> => {
  const isMissing = ({ png, path }: TShown) => !png && isPngFile(path)
  if (!images.some(isMissing) || !(await isBytesOnly($))) return images

  return Promise.all(
    images.map(async image => {
      if (!isMissing(image) || !image.path) return image

      const key = `bytes:${image.path}:${image.generation ?? ''}`
      if (!pictures.has(key)) remember(key, { size: null, png: await smallFile($, image.path) })

      return { ...image, png: pictures.get(key)?.png }
    }),
  )
}

/** The picture's own size, such as `(1024x768px)`; null where it is not known for sure. */
const sizeLabel = ({ size, isReduced }: TShown) =>
  isReduced || size === FALLBACK_SIZE ? null : `(${size.width}x${size.height}px)`

/** The pictures one under another, each with its button, its size in pixels and its path below. */
const draw = async (
  $: EngineInterface,
  { Box, Button, Image, Link, Text }: Elements['terminal'],
  images: TShown[],
  viewport: RenderViewport | undefined,
  limits: TLimits,
) => {
  const cell = await cellSize($, limits)
  const hidden = await read($, collapsed)
  const open = images.filter(image => !hidden[image.id])
  const sources = sourcesOf(await withBytes($, open))

  return images.map(image => {
    const source = sources[open.indexOf(image)]
    const isHidden = hidden[image.id] === true
    const label = sizeLabel(image)
    const toggle = () =>
      update($, collapsed, ({ [image.id]: was, ...others }) => (was ? others : { ...others, [image.id]: true as const }))

    return (
      <Box key={image.id} flexDirection="column">
        {source ? <Image source={source} {...boxFor(image.size, viewport, cell, limits)} alt={`[image] ${image.name}`} /> : null}
        <Box flexDirection="row" columnGap={1}>
          {source || isHidden ? (
            <Button key={`toggle-${image.id}`} label={isHidden ? 'expand' : 'collapse'} dimColor onPress={toggle} />
          ) : null}
          {label ? (
            <Box flexShrink={0}>
              <Text dimColor>{label}</Text>
            </Box>
          ) : null}
          <Text dimColor>{image.path ? <Link href={fileUrl(image.path)} label={image.path} /> : `[image] ${image.name}`}</Text>
        </Box>
      </Box>
    )
  })
}

const NAME = 'terminal-inline-png'

/** What the description of the Read tool says where the pictures are drawn, so that it does not open them elsewhere too. */
const NOTICE =
  `With the plugin ${NAME} loaded, the user's terminal shows them every PNG you open with the Read tool ` +
  '(the plugin draws the image below the call). To show the user a PNG, just Read it. ' +
  'Do not also run `open` or any other viewer, unless the user explicitly asks for one.'

const SMALL_ONLY =
  ' In this terminal that holds only for PNGs up to 2 MB: larger ones are not drawn, so open those in a viewer if the user asks to see them.'

const TMUX_NOTICE =
  `With the plugin ${NAME} loaded, the user's terminal can show them the PNGs you open with the Read tool ` +
  '(the plugin draws the image below the call). But this session runs inside tmux without CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1, ' +
  'so PNGs over 2 MB are not drawn, and smaller ones may not be. The first time the user asks to see a PNG, suggest that they ' +
  'set `CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1` in Claude Code, and `allow-passthrough on` in tmux.'

const DEFAULT_TERMINALS = 'xterm-kitty, xterm-ghostty, ghostty, iTerm.app'

/** The names in a list with commas, in lower case. They are only ever compared, whole, with the terminal's name. */
const namesOf = (list: PluginOptions[string] | undefined) =>
  String(list ?? DEFAULT_TERMINALS)
    .split(',')
    .map(name => name.trim().toLowerCase())
    .filter(name => name !== '')

/**
 * The names of the terminal tmux runs in, from variables of its own that tmux hands on; none where there are none.
 * They tell the terminal tmux was started from: one attached to it later is not seen.
 */
const outerNames = async ($: EngineInterface) => [
  ...((await $.env.get('KITTY_WINDOW_ID')) ? ['xterm-kitty'] : []),
  ...((await $.env.get('GHOSTTY_RESOURCES_DIR')) ? ['xterm-ghostty', 'ghostty'] : []),
]

/** What Claude is told in this terminal; null where it is not one of `terminals`. */
const noticeFor = async ($: EngineInterface, terminals: string[]) => {
  const { term, program, isForced } = await terminalOf($)
  const isTmux = program === 'tmux'
  const names = isTmux ? [program, ...(await outerNames($))] : [term, program]
  if (!names.some(name => terminals.includes(name))) return null
  if (isTmux) return isForced ? NOTICE : TMUX_NOTICE

  return program === 'iterm.app' ? NOTICE + SMALL_ONLY : NOTICE
}

export const register: Register = (on, options) => {
  const limits = limitsOf(options)
  const isHintOn = options.hint !== false
  const terminals = namesOf(options.hintTerminals)

  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)

    const images: TShown[] = []
    for (const [index, call] of e.props.calls.entries()) {
      if (call.isRunning || call.isErrored || call.isInterrupted) continue
      const id = call.tool_use_id ?? `${e.requestId}:${index}`
      if (isMcp(call.tool)) images.push(...(await mcpImages($, id, call.output)))
      if (call.tool !== 'Read') continue
      const image = readImage(id, call.output, (call.input as { file_path?: string } | undefined)?.file_path)
      if (image) images.push(image)
    }
    if (images.length === 0) return next(e)

    const line = await next(e)
    const elements = $.ui.resolve(e)
    const { Box } = elements

    return (
      <Box flexDirection="column" gap={1}>
        {line}
        <Box flexDirection="column" gap={1} marginLeft={2}>
          {await draw($, elements, images, e.viewport, limits)}
        </Box>
      </Box>
    )
  })

  // The row of a call holds its path, which the result drawn under it does not. The row itself is left as it is.
  on('ui.render', { component: 'ToolUse' }, ($, e, next) => {
    const path = (e.props.input as { file_path?: unknown } | undefined)?.file_path
    if (e.surface === 'terminal' && e.props.tool === 'Read' && typeof path === 'string') {
      readPaths.delete(e.props.tool_use_id)
      readPaths.set(e.props.tool_use_id, path)
      if (readPaths.size > READ_PATHS_LIMIT) {
        const oldest = readPaths.keys().next().value
        if (oldest !== undefined) readPaths.delete(oldest)
      }
    }

    return next(e)
  })

  on('tool.describe', { tool: 'Read' }, async ($, e, next) => {
    const answer = await next(e)
    if (!isHintOn || !(await $.session.surfaces()).includes('terminal')) return answer

    const text = await noticeFor($, terminals)
    return text ? { ...answer, description: `${answer.description}\n\n${text}` } : answer
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.tool !== 'Read' || e.props.isErrored) {
      return next(e)
    }

    const image = readImage(e.props.tool_use_id, e.props.output, readPaths.get(e.props.tool_use_id))
    if (!image) return next(e)

    const elements = $.ui.resolve(e)
    const { Box } = elements

    return (
      <Box flexDirection="column" marginBottom={1}>
        {await draw($, elements, [image], e.viewport, limits)}
      </Box>
    )
  })

  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || !isMcp(e.props.tool) || e.props.isErrored) return next(e)

    const images = await mcpImages($, e.props.tool_use_id, e.props.output)
    if (images.length === 0) return next(e)

    const line = await next(e)
    const elements = $.ui.resolve(e)
    const { Box } = elements

    return (
      <Box flexDirection="column" marginBottom={1}>
        {line}
        {await draw($, elements, images, e.viewport, limits)}
      </Box>
    )
  })

  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.tool !== 'SendUserFile' || e.props.isErrored) {
      return next(e)
    }

    const output = e.props.output as TOutput | undefined
    const attachments = output?.attachments ?? []
    if (!output || output.display === 'attach' || attachments.some(hasError)) return next(e)

    const images = attachments.filter(isDrawable)
    if (images.length === 0) return next(e)

    for (const image of images) {
      const key = cacheKey(image)
      if (pictures.has(key)) continue

      const original = image.scaled
        ? { width: image.scaled.original_width, height: image.scaled.original_height }
        : null

      if (image.size > MAX_INLINE_BYTES) {
        remember(key, { size: original ?? (await headerSize($, image.path)), png: null })
        continue
      }

      try {
        const { base64 } = await $.fs.read(image.path, { as: 'bytes' })
        const size = pngSize(base64)
        remember(key, { size: size ?? original, png: size ? base64 : null })
      } catch {
        remember(key, { size: original, png: null })
      }
    }

    const others = attachments.filter(file => !images.includes(file))
    const elements = $.ui.resolve(e)
    const { Box, Text } = elements
    const shown = images.map((image): TShown => {
      const picture = pictures.get(cacheKey(image))
      return {
        id: `${e.props.tool_use_id}:${image.path}`,
        name: image.path.split('/').pop() ?? image.path,
        size: picture?.size ?? FALLBACK_SIZE,
        png: picture?.png,
        path: image.path,
        generation: image.size,
      }
    })

    return (
      <Box flexDirection="column" gap={1} marginTop={1} marginBottom={1}>
        {output.caption ? <Text dimColor>{output.caption}</Text> : null}
        {await draw($, elements, shown, e.viewport, limits)}
        {others.map(file => (
          <Text key={file.path} dimColor>
            {file.path}
          </Text>
        ))}
      </Box>
    )
  })
}
