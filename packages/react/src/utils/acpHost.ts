import type { AcpHost } from '@acp-components/core';
import type { Platform } from '../context/PlatformContext';

/** Expose only ACP services, keeping Platform and its UI-only slices in React. */
export function createAcpHost(platform: Platform): AcpHost {
  const { fs, terminal, dialogs } = platform;
  const host: AcpHost = {};
  if (fs) {
    host.fs = { readFileContent: (path, context) => fs.readFileContent(path, context) };
    if (fs.writeFileContent) host.fs.writeFileContent = (path, content, context) => fs.writeFileContent!(path, content, context);
  }
  if (terminal) host.terminal = { create: (options, context) => terminal.create(options, context) };
  if (dialogs?.elicitForm || dialogs?.elicitUrl) {
    host.dialogs = {};
    if (dialogs.elicitForm) host.dialogs.elicitForm = (request, context) => dialogs.elicitForm!(request, context);
    if (dialogs.elicitUrl) host.dialogs.elicitUrl = (request, context) => dialogs.elicitUrl!(request, context);
    if (dialogs.completeElicitation) host.dialogs.completeElicitation = (id, context) => dialogs.completeElicitation!(id, context);
  }
  return host;
}
