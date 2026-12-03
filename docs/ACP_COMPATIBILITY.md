# ACP SDK compatibility

Core and the demo pin `@agentclientprotocol/sdk` to 2.12.0. Core negotiates ACP
v2 first and opens a fresh connection for ACP v1 when the peer requires it.
SDK 2.12.0 includes ACP v1.35 and the ACP v2 beta.4 schema. The v2 wire protocol
is still experimental. Core uses the unstable entrypoint for each version to
retain features such as session forking and setup-time configuration options.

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
updates on this connection. Use `onSessionUpdate()` for stop reasons and errors.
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

Use `AgentConfig.v2.configureApp` to register typed host handlers before the
connection opens and `AgentConfig.v2.capabilities` to advertise features the host
implements. For example, a host with elicitation UI can register
`methods.client.elicitation.create` and declare its supported elicitation modes.
The bundled workbench has no elicitation dialog and does not advertise it.
MCP stdio and HTTP declarations are checked against the agent's capabilities.
The `acp` MCP transport also requires the host to register an MCP-over-ACP
provider. The workbench does not create one automatically. MCP SSE declarations
are only supported when talking to an ACP v1 peer that advertises SSE.

See the [SDK 2.12.0 release](https://github.com/agentclientprotocol/typescript-sdk/releases/tag/v2.12.0)
and the [SDK entrypoint migration guide](https://github.com/agentclientprotocol/typescript-sdk/blob/v2.12.0/MIGRATION_STABLE_UNSTABLE.md).
