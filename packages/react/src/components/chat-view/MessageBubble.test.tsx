import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MessageBubble } from './MessageBubble';

describe('v2 timeline content', () => {
  it('renders Markdown plans and plain-text notices', () => {
    render(<MessageBubble sessionId="s1" messages={[{
      id: 'm1', role: 'agent', timestamp: 0, parts: [
        { type: 'plan', plan: [], planId: 'plan', markdown: '# Implementation plan\n\n- Run tests' },
        { type: 'notice', title: 'MCP connection failed', description: 'The server is unavailable.' },
      ],
    }]} />);
    expect(screen.getByRole('heading', { name: 'Implementation plan' })).toBeDefined();
    expect(screen.getByText('Run tests')).toBeDefined();
    expect(screen.getByText('MCP connection failed')).toBeDefined();
    expect(screen.getByText('The server is unavailable.')).toBeDefined();
  });
});
