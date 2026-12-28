/** The pictures the person collapsed, by their id: the tool call's, and the path for a sent file. */
export type Collapsed = Record<string, true>

declare module 'claude-code' {
  interface PluginState {
    'terminal-inline-png': { collapsed: Collapsed }
  }
}
