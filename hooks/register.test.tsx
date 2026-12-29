import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

const result = (output: unknown, surface: 'terminal' | 'desktop' = 'terminal') =>
  ({
    plugin: 'terminal-inline-png',
    component: 'ToolResult',
    requestId: 'toolu_1',
    surface,
    props: { tool_use_id: 'toolu_1', tool: 'SendUserFile', output, isErrored: false },
  }) as const

const png = {
  path: '/tmp/shot #1.png',
  size: 1234,
  isImage: true,
  scaled: { width: 800, height: 500, original_width: 1600, original_height: 1000 },
}

const envOf = (on: On, env: Record<string, string>) =>
  on('env.get', ($, e) => ({ value: env[(e as { name: string }).name] }) as never)

/** What Claude Code draws beneath the plugin, in this terminal. */
const engine = (on: On, env: Record<string, string> = { TERM: 'xterm-kitty' }) => {
  envOf(on, env)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
}

test('draws a PNG inline in the terminal with its path below', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(result({ caption: 'Before and after', attachments: [png] }))

  expect(await ui.find({ type: 'Image' })).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: /Before and after/ }))?.text).toBe('Before and after')
  expect(await ui.find({ type: 'Text', text: /engine/ })).toBeFalsy()
  await ui.unmount()
})

test('leaves every other surface to the engine', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(result({ attachments: [png] }, 'desktop'))

  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('leaves downloads, other formats and failed sends to the engine', async ($, on) => {
  engine(on)
  const cases = [
    { display: 'attach', attachments: [png] },
    { attachments: [{ ...png, path: '/tmp/photo.jpg' }] },
    { attachments: [{ ...png, upload_error: 'too large' }] },
  ]

  for (const output of cases) {
    const ui = await $.ui.mount(result(output))
    expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
    await ui.unmount()
  }
})

const TINY_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAEElEQVR4nGP4z8AARwzIHABvqgf5gNwAKAAAAABJRU5ErkJggg=='

const read = (type: string) =>
  ({
    plugin: 'terminal-inline-png',
    component: 'ToolResult',
    requestId: 'toolu_2',
    surface: 'terminal',
    props: {
      tool_use_id: 'toolu_2',
      tool: 'Read',
      isErrored: false,
      output: {
        type: 'image',
        file: { base64: TINY_PNG, type, originalSize: 95, dimensions: { originalWidth: 4, originalHeight: 2 } },
      },
    },
  }) as const

test('draws a PNG that Claude read, in any session', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(read('image/png'))

  expect(await ui.find({ type: 'Image' })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /engine/ })).toBeFalsy()
  await ui.unmount()
})

/** The row of a `Read` call, drawn above its result. */
const row = (tool_use_id: string, file_path: string, tool = 'Read') =>
  ({
    plugin: 'terminal-inline-png',
    component: 'ToolUse',
    requestId: tool_use_id,
    surface: 'terminal',
    props: { tool_use_id, tool, input: { file_path }, isRunning: true, isErrored: false, isInterrupted: false },
  }) as const

const resultOf = (tool_use_id: string, type: string) => {
  const { props, ...rest } = read(type)
  return { ...rest, requestId: tool_use_id, props: { ...props, tool_use_id } } as const
}

test('a result alone takes its path from the row above it, which is left as it is', async ($, on) => {
  engine(on)
  const above = await $.ui.mount(row('toolu_row', '/tmp/large.png'))
  expect((await above.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')

  const ui = await $.ui.mount(resultOf('toolu_row', 'image/jpeg'))
  expect((await ui.find({ type: 'Image' }))?.props.source).toEqual({ file: '/tmp/large.png', format: 'png', generation: 95 })
  expect(await ui.find({ type: 'Link', text: /large\.png/ })).toBeTruthy()
  await ui.unmount()
  await above.unmount()
})

test('the row of another tool gives no path', async ($, on) => {
  engine(on)
  const above = await $.ui.mount(row('toolu_edit', '/tmp/large.png', 'Edit'))
  const ui = await $.ui.mount(resultOf('toolu_edit', 'image/jpeg'))

  expect(await ui.find({ type: 'Image' })).toBeFalsy()
  await ui.unmount()
  await above.unmount()
})

test('leaves a JPEG that Claude read to the engine', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(read('image/jpeg'))

  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

const group = (type: string, isExpanded = false, path = '/tmp/test.png') =>
  ({
    plugin: 'terminal-inline-png',
    component: 'ToolGroup',
    requestId: 'group_1',
    surface: 'terminal',
    props: {
      isActive: false,
      isExpanded,
      calls: [
        {
          tool_use_id: 'toolu_3',
          tool: 'Read',
          input: { file_path: path },
          isRunning: false,
          isErrored: false,
          isInterrupted: false,
          output: read(type).props.output,
        },
      ],
    },
  }) as const

test('keeps the grouped Read line and draws the PNG under it', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(group('image/png'))

  expect(await ui.find({ type: 'Image' })).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('an expanded group keeps its rows and its picture', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(group('image/png', true))

  expect(await ui.find({ type: 'Image' })).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('leaves a grouped JPEG read to the engine', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(group('image/jpeg', false, '/tmp/test.jpg'))

  expect(await ui.find({ type: 'Image' })).toBeFalsy()
  await ui.unmount()
})

const sized = (width: number, height: number, columns: number, rows: number) => {
  const { props, ...rest } = read('image/png')
  const file = { ...props.output.file, dimensions: { originalWidth: width, originalHeight: height } }
  return { ...rest, viewport: { columns, rows }, props: { ...props, output: { ...props.output, file } } } as const
}

const cellOf = (on: On, width: number, height: number) =>
  on('state.get', { plugin: 'engine', key: 'cellPixels' }, () => ({ value: { value: { width, height }, version: 1 } }))

test('a picture wider than the conversation shrinks to its width, in proportion', async ($, on) => {
  engine(on)
  cellOf(on, 10, 20)
  const ui = await $.ui.mount(sized(2600, 800, 204, 60))

  const image = await ui.find({ type: 'Image' })
  expect(image?.props.columns).toBe(200)
  expect(image?.props.rows).toBe(31)
  await ui.unmount()
})

test('a tall picture shrinks to the width only, past the height of the screen', async ($, on) => {
  engine(on)
  cellOf(on, 10, 20)
  const ui = await $.ui.mount(sized(1000, 3000, 54, 56))

  const image = await ui.find({ type: 'Image' })
  expect(image?.props.columns).toBe(50)
  expect(image?.props.rows).toBe(75)
  await ui.unmount()
})

test('past the 255 rows an Image can take, the picture narrows in proportion', async ($, on) => {
  engine(on)
  cellOf(on, 10, 20)
  const ui = await $.ui.mount(sized(1000, 6000, 204, 56))

  const image = await ui.find({ type: 'Image' })
  expect(image?.props.rows).toBe(255)
  expect(image?.props.columns).toBe(85)
  await ui.unmount()
})

test('uses the cell size the terminal reports', async ($, on) => {
  engine(on)
  cellOf(on, 10, 25)
  const ui = await $.ui.mount(sized(1000, 500, 104, 60))

  const image = await ui.find({ type: 'Image' })
  expect(image?.props.columns).toBe(100)
  expect(image?.props.rows).toBe(20)
  await ui.unmount()
})

test('a picture narrower than the conversation is drawn at twice its pixels', async ($, on) => {
  engine(on)
  cellOf(on, 10, 20)
  const ui = await $.ui.mount(sized(860, 2100, 204, 60))

  const image = await ui.find({ type: 'Image' })
  expect(image?.props.columns).toBe(172)
  expect(image?.props.rows).toBe(210)
  await ui.unmount()
})

const reads = (...files: { path: string; base64: string }[]) => {
  const { props, ...rest } = group('image/png')
  const calls = files.map(({ path, base64 }, index) => ({
    ...props.calls[0],
    tool_use_id: `toolu_r${index}`,
    input: { file_path: path },
    output: { type: 'image', file: { ...props.calls[0].output.file, base64 } },
  }))
  return { ...rest, props: { ...props, calls } } as const
}

const bytes = (mebibytes: number) => TINY_PNG.slice(0, 44) + 'A'.repeat((mebibytes * 1024 * 1024 * 4) / 3)

test('collapses a picture to its path and expands it again', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(reads({ path: '/tmp/a.png', base64: TINY_PNG }, { path: '/tmp/b.png', base64: TINY_PNG }))
  expect((await ui.findAll({ type: 'Image' })).length).toBe(2)

  await ui.press({ key: 'toggle-toolu_r0' })
  const left = await ui.findAll({ type: 'Image' })
  expect(left.length).toBe(1)
  expect(left[0]?.props.alt).toBe('[image] b.png')
  expect(await ui.find({ type: 'Link', text: /a\.png/ })).toBeTruthy()

  await ui.press({ key: 'toggle-toolu_r0' })
  expect((await ui.findAll({ type: 'Image' })).length).toBe(2)
  await ui.unmount()
})

test('the size in pixels is between the button and the path, also when collapsed', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(group('image/jpeg'))
  expect((await ui.find({ type: 'Text', text: /px\)/ }))?.text).toBe('(4x2px)')

  await ui.press({ key: 'toggle-toolu_3' })
  expect(await ui.find({ type: 'Image' })).toBeFalsy()
  expect((await ui.find({ type: 'Text', text: /px\)/ }))?.text).toBe('(4x2px)')
  await ui.unmount()
})

test('a long path does not break the size in two lines', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(group('image/png', false, `/tmp/${'long-folder/'.repeat(20)}a.png`))

  const boxes = await ui.findAll({ type: 'Box' })
  const holders = boxes.filter(box => box.text === '(4x2px)')
  expect(holders.map(box => box.props.flexShrink)).toEqual([0])
  await ui.unmount()
})

test('the size of a reduced image is the original one', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(mcp([block('image/jpeg'), { type: 'text', text: REDUCED }]))

  expect((await ui.find({ type: 'Text', text: /px\)/ }))?.text).toBe('(2620x820px)')
  await ui.unmount()
})

test('a size that is not known for sure is not shown', async ($, on) => {
  engine(on)
  files(on, '')
  const { props, ...rest } = read('image/png')
  for (const dimensions of [undefined, { displayWidth: 4, displayHeight: 2 }]) {
    const output = { ...props.output, file: { ...props.output.file, dimensions } }
    const ui = await $.ui.mount({ ...rest, props: { ...props, output } } as never)
    expect(await ui.find({ type: 'Image' })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /px\)/ })).toBeFalsy()
    await ui.unmount()
  }

  const ui = await $.ui.mount(mcp([block('image/jpeg'), { type: 'text', text: '[Image: source: /tmp/s/tool-results/unread.png]' }]))
  expect(await ui.find({ type: 'Image' })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /px\)/ })).toBeFalsy()
  await ui.unmount()
})

test('past 2 MiB together, the terminal reads the file of the pictures left', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(
    reads({ path: '/tmp/a.png', base64: bytes(1.5) }, { path: '/tmp/b.png', base64: bytes(1.5) }, { path: '/tmp/c.png', base64: TINY_PNG }),
  )

  const sources = (await ui.findAll({ type: 'Image' })).map(image => Object.keys(image.props.source as object)[0])
  expect(sources).toEqual(['png', 'file', 'png'])
  await ui.unmount()
})

test('without room nor a PNG file to read, only the path is drawn', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(reads({ path: '/tmp/a.webp', base64: bytes(3) }))

  expect(await ui.find({ type: 'Image' })).toBeFalsy()
  expect(await ui.find({ type: 'Button' })).toBeFalsy()
  expect(await ui.find({ type: 'Link', text: /a\.webp/ })).toBeTruthy()
  await ui.unmount()
})

test('a PNG that Read answered as a JPEG is drawn from its file, at its own size', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(group('image/jpeg'))

  const image = await ui.find({ type: 'Image' })
  expect(image?.props.source).toEqual({ file: '/tmp/test.png', format: 'png', generation: 95 })
  expect(await ui.find({ type: 'Button' })).toBeTruthy()
  await ui.unmount()
})

const SAVED = '/tmp/session/tool-results/mcp-radar-blob-1.png'

const mcp = (output: unknown) =>
  ({
    plugin: 'terminal-inline-png',
    component: 'ToolResult',
    requestId: 'toolu_9',
    surface: 'terminal',
    props: { tool_use_id: 'toolu_9', tool: 'mcp__radar__draw', isErrored: false, output },
  }) as const

const block = (media_type: string) => ({ type: 'image', source: { type: 'base64', media_type, data: TINY_PNG } })
const REDUCED = `[Image: source: ${SAVED}, original 2620x820, displayed at 2576x806. Multiply coordinates by 1.02 to map to original image.]`

test('an MCP result keeps its text and draws the saved original', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(mcp([block('image/jpeg'), { type: 'text', text: REDUCED }]))

  const image = await ui.find({ type: 'Image' })
  expect(image?.props.source).toMatchObject({ file: SAVED, format: 'png' })
  expect((image?.props.columns as number) > 2 * (image?.props.rows as number)).toBe(true)
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('an MCP result without a saved file draws the bytes of its PNG', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(mcp([block('image/png')]))

  expect((await ui.find({ type: 'Image' }))?.props.source).toEqual({ png: TINY_PNG })
  await ui.unmount()
})

test('an MCP result with a link, a JPEG alone or a path outside the saved results is the engine\'s', async ($, on) => {
  engine(on)
  const outputs = [
    [{ type: 'text', text: REDUCED }],
    [block('image/jpeg')],
    [block('image/jpeg'), { type: 'text', text: '[Image: source: /tmp/other.png]' }],
    'plain text',
  ]
  for (const output of outputs) {
    const ui = await $.ui.mount(mcp(output))
    expect(await ui.find({ type: 'Image' })).toBeFalsy()
    expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
    await ui.unmount()
  }
})

test('an MCP call folded in a group is drawn under its line', async ($, on) => {
  engine(on)
  const base = group('image/png')
  const ui = await $.ui.mount({
    ...base,
    props: {
      ...base.props,
      calls: [{ ...base.props.calls[0], tool: 'mcp__radar__draw', input: {}, output: mcp([block('image/jpeg'), { type: 'text', text: REDUCED }]).props.output }],
    },
  })

  expect((await ui.find({ type: 'Image' }))?.props.source).toMatchObject({ file: SAVED })
  await ui.unmount()
})

const boxWith = async ($: Parameters<TestBody>[0], on: On, columns: number) => {
  engine(on)
  cellOf(on, 10, 20)
  const ui = await $.ui.mount(sized(800, 400, columns, 60))
  const image = await ui.find({ type: 'Image' })
  await ui.unmount()

  return [image?.props.columns, image?.props.rows]
}

test('the maximum width holds in a wide window', { options: { maxColumns: 60 } }, async ($, on) => {
  expect(await boxWith($, on, 204)).toEqual([60, 15])
})

test('a window narrower than the maximum width still shrinks the picture', { options: { maxColumns: 100 } }, async ($, on) => {
  expect(await boxWith($, on, 44)).toEqual([40, 10])
})

test('magnification 0.5 draws half the pixels', { options: { magnification: '0.5' } }, async ($, on) => {
  expect(await boxWith($, on, 204)).toEqual([40, 10])
})

test('magnification 1.5', { options: { magnification: '1.5' } }, async ($, on) => {
  expect(await boxWith($, on, 204)).toEqual([120, 30])
})

test('without options, twice the pixels', async ($, on) => {
  expect(await boxWith($, on, 204)).toEqual([160, 40])
})

test('a maximum width of -1 is no limit', { options: { maxColumns: -1 } }, async ($, on) => {
  expect(await boxWith($, on, 104)).toEqual([100, 25])
})

test('a maximum width under 10 is drawn at 10', { options: { maxColumns: 0 } }, async ($, on) => {
  expect((await boxWith($, on, 204))[0]).toBe(10)
})

test('magnification 0.25 draws a quarter of the pixels', { options: { magnification: '0.25' } }, async ($, on) => {
  expect(await boxWith($, on, 204)).toEqual([20, 5])
})

/** Answers every file read with `base64`, and keeps what was asked. */
const files = (on: On, base64: string) => {
  const asked: { path: string; offset?: number; length?: number }[] = []
  on('fs.read', ($, e) => {
    const { path, offset, length } = e as { path: string; offset?: number; length?: number }
    asked.push({ path, offset, length })
    return { value: { base64 } }
  })

  return asked
}

test('the size of a saved MCP image comes from the first 24 bytes of its file', async ($, on) => {
  engine(on)
  cellOf(on, 10, 20)
  const asked = files(on, TINY_PNG.slice(0, 32))
  const ui = await $.ui.mount(mcp([block('image/jpeg'), { type: 'text', text: `[Image: source: ${SAVED}]` }]))

  const image = await ui.find({ type: 'Image' })
  expect(image?.props.source).toMatchObject({ file: SAVED, format: 'png' })
  expect([image?.props.columns, image?.props.rows]).toEqual([1, 1])
  expect(asked.length).toBe(1)
  expect(asked[0]?.path.endsWith(SAVED)).toBe(true)
  expect([asked[0]?.offset, asked[0]?.length]).toEqual([0, 24])
  await ui.unmount()
})

test('a sent PNG over 2 MiB is drawn from its file, reading its header alone', async ($, on) => {
  engine(on)
  const asked = files(on, TINY_PNG.slice(0, 32))
  const ui = await $.ui.mount(result({ attachments: [{ path: '/tmp/big.png', size: 9_000_000, isImage: true }] }))

  expect((await ui.find({ type: 'Image' }))?.props.source).toMatchObject({ file: '/tmp/big.png' })
  expect(asked.map(({ length }) => length)).toEqual([24])
  await ui.unmount()
})

test('an MCP line with a ".." step, a control character or no size is not taken', async ($, on) => {
  engine(on)
  const asked = files(on, TINY_PNG)
  const lines = [
    '[Image: source: /tmp/../etc/tool-results/a.png]',
    '[Image: source: /tmp/a]b/../tool-results/a.png]',
    '[Image: source: /tmp/\u001b[31m/tool-results/a.png]',
    `[Image: source: ${SAVED}, original 0x0, displayed at 0x0.]`,
  ]
  for (const text of lines) {
    const ui = await $.ui.mount(mcp([block('image/jpeg'), { type: 'text', text }]))
    expect(await ui.find({ type: 'Image' })).toBeFalsy()
    await ui.unmount()
  }
  expect(asked).toEqual([])
})

test('an MCP PNG cut short or with no size is the engine\'s', async ($, on) => {
  engine(on)
  const zero = `${TINY_PNG.slice(0, 20)}${'A'.repeat(24)}`
  for (const data of [TINY_PNG.slice(0, 16), zero]) {
    const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data } }
    const ui = await $.ui.mount(mcp([image]))
    expect(await ui.find({ type: 'Image' })).toBeFalsy()
    expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
    await ui.unmount()
  }
})

type TScene = { surfaces?: string[]; tool?: string; env?: Record<string, string> }

/** What the plugin adds to a tool's description in this scene; checks that the rest is unchanged. */
const noticeOf = async (
  $: Parameters<TestBody>[0],
  on: On,
  { surfaces = ['terminal'], tool = 'Read', env = { TERM: 'xterm-kitty' } }: TScene = {},
) => {
  envOf(on, env)
  on('session.surfaces', () => ({ value: surfaces }) as never)
  on('tool.describe', () => ({ description: 'Reads a file.' }))
  const { description } = await $.tool.describe({
    tool,
    description: 'Reads a file.',
    provider: { plugin: 'engine', tier: 'core' },
  } as never)
  expect(description.startsWith('Reads a file.')).toBe(true)

  return description.slice('Reads a file.'.length).trimStart()
}

const PLAIN =
  "With the plugin terminal-inline-png loaded, the user's terminal shows them every PNG you open with the Read tool " +
  '(the plugin draws the image below the call). To show the user a PNG, just Read it. ' +
  'Do not also run `open` or any other viewer, unless the user explicitly asks for one.'

test('in kitty the description of Read says that the user sees the PNGs', async ($, on) => {
  expect(await noticeOf($, on)).toBe(PLAIN)
})

test('Ghostty is known by TERM_PROGRAM too', async ($, on) => {
  expect(await noticeOf($, on, { env: { TERM: 'xterm-256color', TERM_PROGRAM: 'ghostty' } })).toBe(PLAIN)
})

test('no notice under claude -p, where nothing draws', async ($, on) => {
  expect(await noticeOf($, on, { surfaces: [] })).toBe('')
})

test('no notice in other apps', async ($, on) => {
  expect(await noticeOf($, on, { surfaces: ['vscode'] })).toBe('')
})

test('no notice in other terminals', async ($, on) => {
  expect(await noticeOf($, on, { env: { TERM: 'xterm-256color', TERM_PROGRAM: 'vscode' } })).toBe('')
})

test('the other tools are left as they are', async ($, on) => {
  expect(await noticeOf($, on, { tool: 'Bash' })).toBe('')
})

test('the option turns the notice off', { options: { hint: false } }, async ($, on) => {
  expect(await noticeOf($, on)).toBe('')
})

const TMUX = { TERM: 'tmux-256color', TERM_PROGRAM: 'tmux' }
const FORCED = { ...TMUX, CLAUDE_CODE_FORCE_TERMINAL_IMAGES: '1' }
const KITTY = { KITTY_WINDOW_ID: '1' }
const GHOSTTY = { GHOSTTY_RESOURCES_DIR: '/Applications/Ghostty.app' }

const IN_TMUX =
  "With the plugin terminal-inline-png loaded, the user's terminal can show them the PNGs you open with the Read tool " +
  '(the plugin draws the image below the call). ' +
  'But this session runs inside tmux without CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1, so PNGs over 2 MB are not drawn, ' +
  'and smaller ones may not be. The first time the user asks to see a PNG, suggest that they set ' +
  '`CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1` in Claude Code, and `allow-passthrough on` in tmux.'

for (const [name, outer] of [['kitty', KITTY], ['Ghostty', GHOSTTY]] as const) {
  test(`in tmux started from ${name} Claude is told to suggest the settings`, async ($, on) => {
    expect(await noticeOf($, on, { env: { ...TMUX, ...outer } })).toBe(IN_TMUX)
  })
}

test('in tmux started from another terminal there is no notice', async ($, on) => {
  expect(await noticeOf($, on, { env: TMUX })).toBe('')
})

test('nor with the variable alone', async ($, on) => {
  expect(await noticeOf($, on, { env: FORCED })).toBe('')
})

test('in tmux the terminal outside must be in the list', { options: { hintTerminals: 'ghostty' } }, async ($, on) => {
  expect(await noticeOf($, on, { env: { ...TMUX, ...KITTY } })).toBe('')
})

test('tmux in the list stands for any terminal outside', { options: { hintTerminals: 'tmux' } }, async ($, on) => {
  expect(await noticeOf($, on, { env: TMUX })).toBe(IN_TMUX)
})

test('in tmux with the variable the notice is the plain one', async ($, on) => {
  expect(await noticeOf($, on, { env: { ...FORCED, ...KITTY } })).toBe(PLAIN)
})

test('the option turns the notice off in tmux', { options: { hint: false } }, async ($, on) => {
  expect(await noticeOf($, on, { env: { ...TMUX, ...KITTY } })).toBe('')
})

test('iTerm2 gets the limit of 2 MB', async ($, on) => {
  const text = await noticeOf($, on, { env: { TERM: 'xterm-256color', TERM_PROGRAM: 'iTerm.app' } })
  expect(text.startsWith(PLAIN)).toBe(true)
  expect(text).toContain('up to 2 MB')
})

const LIST = { options: { hintTerminals: ' My-Kitty ,, $(touch /tmp/x), .* ' } }

test('a name in the list is taken in any case', LIST, async ($, on) => {
  expect(await noticeOf($, on, { env: { TERM: 'my-kitty' } })).toBe(PLAIN)
})

for (const TERM of ['xterm-kitty', 'my-kitty-2', '']) {
  test(`"${TERM}" is not in that list: names are compared whole, with no patterns`, LIST, async ($, on) => {
    expect(await noticeOf($, on, { env: { TERM } })).toBe('')
  })
}

test('an empty list of terminals is no terminal', { options: { hintTerminals: '' } }, async ($, on) => {
  expect(await noticeOf($, on, { env: {} })).toBe('')
})

/** The source of a large PNG, which Read answered as a JPEG, where its file has `size` bytes; and the reads made. */
const sourceIn = async ($: Parameters<TestBody>[0], on: On, env: Record<string, string>, size: number) => {
  engine(on, env)
  on('fs.stat', () => ({ value: { kind: 'file', size, mtimeMs: 0, isLink: false } }) as never)
  const asked = files(on, TINY_PNG)
  const ui = await $.ui.mount(group('image/jpeg'))
  const source = (await ui.find({ type: 'Image' }))?.props.source
  await ui.unmount()

  return { source, reads: asked.length }
}

const FROM_FILE = { file: '/tmp/test.png', format: 'png', generation: 95 }

test('in tmux a PNG of up to 2 MiB is drawn from its bytes', async ($, on) => {
  expect(await sourceIn($, on, TMUX, 1_500_000)).toEqual({ source: { png: TINY_PNG }, reads: 1 })
})

test('in tmux a PNG over 2 MiB is not read', async ($, on) => {
  expect(await sourceIn($, on, TMUX, 9_000_000)).toEqual({ source: FROM_FILE, reads: 0 })
})

test('in tmux with the variable the terminal reads the file', async ($, on) => {
  expect(await sourceIn($, on, FORCED, 1_500_000)).toEqual({ source: FROM_FILE, reads: 0 })
})

test('in kitty the terminal reads the file', async ($, on) => {
  expect(await sourceIn($, on, { TERM: 'xterm-kitty' }, 1_500_000)).toEqual({ source: FROM_FILE, reads: 0 })
})

const boxAt = async ($: Parameters<TestBody>[0], on: On) => {
  engine(on)
  const ui = await $.ui.mount(sized(800, 400, 204, 60))
  const image = await ui.find({ type: 'Image' })
  await ui.unmount()

  return [image?.props.columns, image?.props.rows]
}

test('the character size is used where the terminal states none', { options: { characterSize: '16x34' } }, async ($, on) => {
  expect(await boxAt($, on)).toEqual([100, 24])
})

test('the size the terminal states wins', { options: { characterSize: '16x34' } }, async ($, on) => {
  cellOf(on, 10, 20)
  expect(await boxAt($, on)).toEqual([160, 40])
})

for (const characterSize of ['', '0x20', '16', '$(id)x20', '16x34x2']) {
  test(`a character size of "${characterSize}" is 10x20`, { options: { characterSize } }, async ($, on) => {
    expect(await boxAt($, on)).toEqual([160, 40])
  })
}
