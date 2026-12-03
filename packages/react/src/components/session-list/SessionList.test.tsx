import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { acpStore, sessionStore } from '@acp-components/core';
import type { AcpClient, ConnectionStatus } from '@acp-components/core';
import { AcpContext } from '../../context/AcpContext';
import { SessionList } from './SessionList';

vi.mock('../../i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('../../context/PlatformContext', () => ({ usePlatform: () => ({}) }));

const CWD = '/workspace';
beforeEach(() => {
  acpStore.setState({ agents: new Map(), workspaces: new Map(), activeSessionId: null, pendingAuth: null });
  sessionStore.setState({ sessions: new Map() });
  acpStore.getState().addWorkspace(CWD);
});

function addAgent(id: string, status: ConnectionStatus = 'connected') {
  acpStore.getState().addAgent({ id, name: id, status, agentInfo: null, capabilities: null, authMethods: [] });
}

function renderList(clients: Record<string, AcpClient> = {}) {
  return render(<AcpContext.Provider value={{ getClient: (id) => clients[id] ?? null,
    agents: [], addAgent: async () => {}, removeAgent: async () => {}, builtinAgentIds: new Set(), isReady: true }}>
    <SessionList />
  </AcpContext.Provider>);
}

describe('session list pagination', () => {
  it('hides load more for an empty workspace even with a stored cursor', () => {
    addAgent('a');
    acpStore.getState().appendSessions([], 'a', CWD, 'stale');
    renderList();
    expect(screen.getByText('sessionList.workspaceEmpty')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'sessionList.loadMore' })).toBeNull();
  });

  it.each(['disconnected', 'missing'] as const)('ignores a cursor owned by a %s agent', (status) => {
    addAgent('active');
    acpStore.getState().addSession({ id: 's', title: 'Existing', cwd: CWD, agentId: 'active', loaded: false });
    if (status === 'disconnected') addAgent('old', 'disconnected');
    acpStore.getState().appendSessions([], 'old', CWD, 'stale');
    renderList();
    expect(screen.queryByRole('button', { name: 'sessionList.loadMore' })).toBeNull();
  });

  it('loads the next page with an empty cursor and hides the button at the end', async () => {
    addAgent('a');
    acpStore.getState().appendSessions([{ sessionId: 'first', title: 'First', cwd: CWD }], 'a', CWD, '');
    const listSessions = vi.fn().mockResolvedValue({ sessions: [{ sessionId: 'second', title: 'Second', cwd: CWD }] });
    renderList({ a: { listSessions } as unknown as AcpClient });
    fireEvent.click(screen.getByRole('button', { name: 'sessionList.loadMore' }));
    await waitFor(() => expect(screen.getByText('Second')).toBeDefined());
    expect(listSessions).toHaveBeenCalledWith('', CWD);
    expect(screen.getByText('First')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'sessionList.loadMore' })).toBeNull();
  });

  it('hides the button immediately when the final session or its agent is removed', () => {
    addAgent('a');
    acpStore.getState().appendSessions([{ sessionId: 's', title: 'Session', cwd: CWD }], 'a', CWD, 'next');
    renderList();
    expect(screen.getByRole('button', { name: 'sessionList.loadMore' })).toBeDefined();
    act(() => acpStore.getState().removeSession('s'));
    expect(screen.queryByRole('button', { name: 'sessionList.loadMore' })).toBeNull();
    act(() => acpStore.getState().removeAgent('a'));
    expect(acpStore.getState().workspaces.get(CWD)!.sessionListCursors.size).toBe(0);
  });

  it('waits for all agent requests, allows retry, and does not duplicate an in-flight load', async () => {
    addAgent('a'); addAgent('b');
    acpStore.getState().appendSessions([{ sessionId: 'a1', title: 'A', cwd: CWD }], 'a', CWD, 'next-a');
    acpStore.getState().appendSessions([{ sessionId: 'b1', title: 'B', cwd: CWD }], 'b', CWD, 'next-b');
    let finish!: (value: { sessions: [] }) => void;
    const a = vi.fn().mockRejectedValueOnce(new Error('failed')).mockResolvedValue({ sessions: [] });
    const b = vi.fn(() => new Promise<{ sessions: [] }>((resolve) => { finish = resolve; }));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      renderList({ a: { listSessions: a } as unknown as AcpClient, b: { listSessions: b } as unknown as AcpClient });
      const button = screen.getByRole('button', { name: 'sessionList.loadMore' });
      fireEvent.click(button);
      fireEvent.click(button);
      await waitFor(() => expect(b).toHaveBeenCalledOnce());
      expect((button as HTMLButtonElement).disabled).toBe(true);
      expect(a).toHaveBeenCalledOnce();
      await act(async () => { finish({ sessions: [] }); });
      await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
      fireEvent.click(button);
      await waitFor(() => expect(a).toHaveBeenCalledTimes(2));
      expect(b).toHaveBeenCalledOnce();
      await waitFor(() => expect(screen.queryByRole('button', { name: 'sessionList.loadMore' })).toBeNull());
    } finally { error.mockRestore(); }
  });
});
