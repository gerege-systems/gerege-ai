/**
 * The plan-first toggle stages the Gerege Work `plan-first` skill for the next
 * message on the same queue as the `$` command, and is hidden wherever the
 * server would silently skip that skill.
 */
import React from 'react';
import { getDefaultStore } from 'jotai';
import userEvent from '@testing-library/user-event';
import { SkillsScope } from 'librechat-data-provider';
import { render, screen } from '@testing-library/react';
import { pendingManualSkillsByConvoId } from '@librechat/chat/react';
import type { TSkillSummary } from 'librechat-data-provider';

const CONVO_ID = 'convo-plan';

const mockSetEphemeralAgent = jest.fn();
jest.mock('recoil', () => ({
  ...jest.requireActual('recoil'),
  useSetRecoilState: () => mockSetEphemeralAgent,
}));

jest.mock('~/store', () => ({
  __esModule: true,
  ephemeralAgentByConvoId: () => 'ephemeral-agent',
}));

const mockQuery = jest.fn();
jest.mock('~/data-provider', () => ({
  useSkillsInfiniteQuery: (...args: unknown[]) => mockQuery(...args),
}));

const mockAgentsMap = jest.fn();
jest.mock('~/Providers', () => ({
  useAgentsMapContext: () => mockAgentsMap(),
  useBadgeRowContext: () => undefined,
}));

const mockHasAccess = jest.fn();
jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
  useHasAccess: () => mockHasAccess(),
  useAgentCapabilities: () => ({ skillsEnabled: true }),
  useSkillActiveState: () => ({ isActive: () => true }),
}));

import PlanFirst, { PLAN_FIRST_SKILL } from '../PlanFirst';

const skill = (name: string): TSkillSummary =>
  ({
    _id: `id-${name}`,
    name,
    description: '',
    author: 'system',
    authorName: 'System',
    version: 1,
    source: 'deployment',
    fileCount: 0,
    createdAt: '',
    updatedAt: '',
  }) as TSkillSummary;

const found = (...names: string[]) => ({
  data: { pages: [{ skills: names.map(skill), has_more: false }] },
});

const staged = () => getDefaultStore().get(pendingManualSkillsByConvoId(CONVO_ID));

beforeEach(() => {
  jest.clearAllMocks();
  getDefaultStore().set(pendingManualSkillsByConvoId(CONVO_ID), []);
  mockHasAccess.mockReturnValue(true);
  mockAgentsMap.mockReturnValue({});
  mockQuery.mockReturnValue(found(PLAN_FIRST_SKILL));
});

describe('PlanFirst', () => {
  it('toggles plan-first on the next message and equips an ephemeral agent', async () => {
    render(<PlanFirst conversationId={CONVO_ID} />);
    const button = screen.getByRole('button', { name: 'com_ui_plan_first' });
    expect(button).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(button);
    expect(staged()).toEqual([PLAN_FIRST_SKILL]);
    const update = mockSetEphemeralAgent.mock.calls[0][0];
    expect(update({ web_search: true })).toEqual({
      web_search: true,
      skills: true,
      ask_user_question: true,
    });
    const on = screen.getByRole('button', { name: 'com_ui_plan_first_on' });
    expect(on).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(on);
    expect(staged()).toEqual([]);
  });

  it('keeps other staged skills when toggled', async () => {
    getDefaultStore().set(pendingManualSkillsByConvoId(CONVO_ID), ['other']);
    render(<PlanFirst conversationId={CONVO_ID} />);
    await userEvent.click(screen.getByRole('button', { name: 'com_ui_plan_first' }));
    expect(staged()).toEqual(['other', PLAN_FIRST_SKILL]);
  });

  it('searches for the skill only when skills are usable', () => {
    mockHasAccess.mockReturnValue(false);
    mockQuery.mockReturnValue({ data: undefined });
    const { container } = render(<PlanFirst conversationId={CONVO_ID} />);
    expect(mockQuery).toHaveBeenCalledWith(
      { search: PLAN_FIRST_SKILL, limit: 10 },
      { enabled: false },
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('is hidden while loading or when the catalog has no plan-first skill', () => {
    mockQuery.mockReturnValue({ data: undefined });
    const { container, rerender } = render(<PlanFirst conversationId={CONVO_ID} />);
    expect(container).toBeEmptyDOMElement();
    mockQuery.mockReturnValue(found('plan-first-extra'));
    rerender(<PlanFirst conversationId={CONVO_ID} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('follows a saved agent skill scope and leaves its tools alone', async () => {
    mockAgentsMap.mockReturnValue({
      agent_off: { id: 'agent_off', skills_enabled: false },
      agent_other: { id: 'agent_other', skills_enabled: true, skills: ['id-x'] },
      agent_all: { id: 'agent_all', skills_enabled: true, skills_scope: SkillsScope.all },
    });
    const { container, rerender } = render(
      <PlanFirst conversationId={CONVO_ID} agentId="agent_off" />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<PlanFirst conversationId={CONVO_ID} agentId="agent_other" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<PlanFirst conversationId={CONVO_ID} agentId="agent_missing" />);
    expect(container).toBeEmptyDOMElement();

    rerender(<PlanFirst conversationId={CONVO_ID} agentId="agent_all" />);
    await userEvent.click(screen.getByRole('button', { name: 'com_ui_plan_first' }));
    expect(mockSetEphemeralAgent.mock.calls[0][0](undefined)).toEqual({ skills: true });
    expect(staged()).toEqual([PLAN_FIRST_SKILL]);
  });

  it('is disabled with the composer', () => {
    render(<PlanFirst conversationId={CONVO_ID} disabled />);
    expect(screen.getByRole('button', { name: 'com_ui_plan_first' })).toBeDisabled();
  });
});
