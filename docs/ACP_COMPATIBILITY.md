# ACP SDK compatibility

Core and the demo pin `@agentclientprotocol/sdk` to 2.12.0. Every `AgentConfig`
must explicitly set `protocol: 'v1'` or `protocol: 'v2'`. `ProtocolConnection`
creates exactly that adapter. There is no probing, `auto` mode, retry with a
different adapter, or implicit downgrade. A mismatched agent returns its
initialization error so the host can correct the configuration. Reconnection
preserves the selected version.

For direct clients the required second argument selects the protocol:
`client.connect(transport, 'v2')`.
The Add Agent form offers an ACP version selector and persists that selection.
Older cached agents without this field are migrated once to explicit `v1`
configurations; entries with invalid versions are not restored. Host-supplied
configurations without a version are rejected instead of being guessed.

SDK 2.12.0 includes ACP v1.35 and the ACP v2 beta.4 schema. The v2 wire protocol
is still experimental. Core uses the unstable entrypoint for each version to
retain features such as session forking and setup-time configuration options.

## Domain models and native protocol access

The public data models are owned by core in `types/domain.ts`, not aliases of the
v1 SDK schema. Both adapters map capabilities, session setup and incoming updates
to these models. Capability markers are booleans (for example
`capabilities.sessionCapabilities.fork === true`), and string statuses and stop
reasons also accept future protocol values. `ContentBlock` includes skills and
an explicit `unknown` variant containing the original type and payload.

`initialize()` returns `InitializeResult` with `agentInfo`, `capabilities`,
`authMethods` and a version-tagged `raw` source. It no longer returns a fabricated
v1 `InitializeResponse` for v2 connections. The latest result is also available
as `client.initialization`. Session setup results retain their native response in
`raw`; unknown configuration variants remain there even though they do not get
rendered as select or boolean controls.

Use `client.onSessionEvent()` for the typed, version-independent event stream.
Use `client.onSessionUpdate()` for the original version-discriminated SDK
notification; it is not narrowed to v1. Each domain event retains that original
notification in `raw` too. Core stores foreground activity (including structured
errors, usage and background work) in `SessionData.foreground`, child session
patches in `subagents`, and terminal size/cancellation in `terminals`. Unhandled
informational updates are retained by kind in `protocolUpdates` (up to 64 kinds),
not interpreted as a v1 event or an unbounded history. Subscribe to the native
stream for complete histories such as compaction chunks.

## Platform services

`AgentConfig` is connection data only: it does not contain `clientCapabilities`,
`v1`, `v2` or `configureApp`. React projects implement host operations in
`Platform`. The React layer projects only the ACP-facing methods into an
`AcpHost`; it never passes the complete Platform object into core. The adapter
automatically registers handlers and advertises only the implemented services.

- ACP v1 file requests call `Platform.fs.readFileContent` / `writeFileContent`.
  The adapter applies optional one-based line and line-count limits to reads.
- ACP v1 terminal requests call `Platform.terminal.create` and its returned
  handle's `output`, `waitForExit`, `kill` and `release` methods. Handles are scoped
  to their session and released on disconnect.
- Both protocol versions call `Platform.dialogs.elicitForm` / `elicitUrl` for
  supported interactions and `completeElicitation` for completion notifications.
  Unsupported modes are not advertised. Host dialogs must dismiss on abort.
- Terminal authentication uses `Platform.process.runTerminalAuth` and is
  advertised only when available for a stdio agent.

ACP v2 files and terminals are agent-owned: the v1 client filesystem/terminal
RPCs are not registered or advertised on v2 connections.

Requests include `HostRequestContext` (agent/session identity and an AbortSignal)
so the host can enforce workspace permissions, sandbox policy and cancellation.
Implementations must validate file access and process execution before invoking
native APIs. File-viewer reads without ACP context keep their existing behavior.

Framework-agnostic consumers provide these services as `new AcpClient(host,
agentId)` or the fourth argument of `createAcpProvider(options, stdioFactory,
terminalAuthFactory, host)`. Core does not import React or Platform types.

Agent persistence stores only connection data (`id`, `name`, `protocol`,
`transport`, and `clientInfo`). Host capability declarations and `v1`/`v2`
handler configuration are omitted together, both when saving and when restoring
older caches. Restored agents use the current Platform services, just like
built-in agents; no handler functions or capability declarations are persisted.
Custom transports remain excluded from persistence entirely.

Storage validates connection fields before restoring an agent: stdio requires a
command and string arguments/environment, HTTP requires an HTTP(S) URL, and
WebSocket requires a WS(S) URL. Malformed cached entries are skipped; duplicate
IDs restore only the first valid entry. Sanitized legacy entries are written
back once. Saving invalid or duplicate configurations fails before overwriting
the existing cache. Commands, arguments, environment values and HTTP headers
are preserved as supplied; storage is not a credential vault.

Foreground reports are complete snapshots, including their `_meta`; they are
not metadata patches. Direct child reports and parent `subagent_update.state`
mirrors update the same activity in the child store and the parent association.
An omitted mirrored state is unchanged; `null` clears it to unconfirmed activity.
V1 child outcomes preserve stop reasons, structured errors and token usage.

The built-in v2 flow handles session creation, listing, replay from the start,
closing, deletion and capability-gated forking. It applies configuration and
slash-command lists from session setup responses and subsequent updates. The
chat handles message and thought snapshots and chunks, tool calls, transcript
output, structured and Markdown plans, notices and permission requests. A
cancelled permission request is removed independently of any other open request.
Without a registered permission handler, `AcpClient` returns `cancelled`.

`AcpClient.prompt()` returns a `PromptResult`: a completion response with
`stopReason` on v1, or an insertion receipt with `messageId` on v2. This changes
the previous v2 wait-for-turn behavior. The v2 workbench displays pending
submissions separately and reconciles them with confirmed user messages by ID.
Follow-up submissions go to the v2 agent immediately. V1 retains its local FIFO.
Use `waitUntilIdle(sessionId)` to observe current v2 foreground activity separately.
It resolves immediately if the session is already idle or has sent no activity
updates on this connection. Use `onSessionEvent()` for normalized stop reasons
and errors, or `onSessionUpdate()` for the native notifications.
Calling it after a receipt is not a guarantee that the work caused by that
submission has finished: foreground state and insertion are independent.
V2 `cancel()` resolves when the notification is sent, not when work stops.
Disconnected pending submissions have unknown acceptance; confirmed receipts are
retained if their user-message echo was not observed. The workbench does not retry
either case automatically. React exposes `useSessionSubmissions()`,
`useSessionForegroundState()` and `useSessionForegroundError()` separately.

Hosts can use `AcpClient.v2` and `AcpClient.v2Capabilities` for typed requests
and capability checks. For example, session title, archive, status and options,
provider configuration and individual tool or terminal cancellation are available
through the SDK context. The workbench does not provide controls for those methods.
`AcpClient.onSessionUpdate()` exposes native notifications for hosts implementing
subagent navigation, background work, compaction, cursors or prompt suggestions.

The bundled workbench has no default elicitation dialog. Implement the optional
Platform dialog methods to enable the corresponding modes automatically.
MCP stdio and HTTP declarations are checked against the agent's capabilities.
The workbench does not currently provide an MCP-over-ACP provider. MCP SSE declarations
are only supported when talking to an ACP v1 peer that advertises SSE.

See the [SDK 2.12.0 release](https://github.com/agentclientprotocol/typescript-sdk/releases/tag/v2.12.0)
and the [SDK entrypoint migration guide](https://github.com/agentclientprotocol/typescript-sdk/blob/v2.12.0/MIGRATION_STABLE_UNSTABLE.md).
